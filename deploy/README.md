# deploy

Runs AgiPuls on the VPS with Docker Compose. The server already has a shared
Caddy that owns ports 80 and 443 and serves several sites. This app joins its
Docker network, `proxy`.

```text
Internet --443--> shared Caddy --+-- /api/* --> api (C#) --> Neon
                                 +-- rest ----> web (Next.js)
```

The site and the API share the address `https://agipuls.se`, so the browser
makes no cross-origin requests.

| File                 | Purpose                                                         |
|----------------------|-----------------------------------------------------------------|
| `compose.yaml`       | The two containers, `web` and `api`                             |
| `agipuls.caddy`      | The block for the shared Caddyfile                              |
| `remote-deploy.sh`   | What runs on the server at each deploy                          |
| `.env.example`       | Template for `.env`, which holds the secrets                    |
| `backup.sh`          | Saves an encrypted dump and copies it off the server, by cron   |
| `backup.env.example` | Template for the settings file of the two backup scripts        |
| `restore-test.sh`    | Decrypts and restores the newest dump, compares with live data  |
| `rebuild.sh`         | Rebuilds with newer base images, weekly by cron                 |

The images are built on the server from `backend/Dockerfile` and
`frontend/Dockerfile`.

## First setup on the server

The server needs Docker, the `proxy` network and the shared Caddy, and the DNS
record for `agipuls.se` must point to it.

1. Check that the server has free memory and disk space. The Next.js build is
   the heaviest step:

   ```bash
   ssh <user>@<server> "free -h; df -h /"
   ```

2. Send the code to the server. From the repository root on your computer, in
   Git Bash:

   ```bash
   git archive HEAD backend frontend deploy | ssh <user>@<server> "mkdir -p ~/apps/agipuls && tar -x -C ~/apps/agipuls"
   ```

3. On the server, create `~/apps/agipuls/deploy/.env` from `.env.example` and
   restrict it with `chmod 600`. Use the Neon connection string of the existing
   database. Set `REGISTRATION_INVITE_CODE` if new organizers should be able to
   register.
4. Start the app:

   ```bash
   cd ~/apps/agipuls/deploy && docker compose up --build -d
   ```

5. In the shared Caddyfile, replace the existing block for `agipuls.se` with the
   one in `agipuls.caddy`. Edit the file in place rather than moving a new file
   over it, since it is mounted into the container as a single file. Then check
   and reload:

   ```bash
   docker exec caddy-caddy-1 caddy validate --config /etc/caddy/Caddyfile
   ```

   ```bash
   docker exec caddy-caddy-1 caddy reload --config /etc/caddy/Caddyfile
   ```

6. Open <https://agipuls.se>, log in and check the public results.

## Automatic deployment

The `deploy` job in `.github/workflows/ci.yml` runs when a version tag such as
`v1.2.0` is pushed. A merge to `main` does not deploy. The job waits for the backend
tests, frontend build and end-to-end tests, which run again on the tagged commit.
Before it sends anything it checks that the tag has the form `vMAJOR.MINOR.PATCH`
and that the tagged commit is on `main`. It then sends the code to the server, runs
`remote-deploy.sh` and checks that the site and the API answer.

This guards against a mistaken push. It does not stop anyone who can write to the
repository, since they can push a tag or change `ci.yml`.

It needs these settings under **Settings > Secrets and variables > Actions**.
Add them after the first setup above, and before the first release:

| Name                 | Kind     | Value                                    |
|----------------------|----------|------------------------------------------|
| `DEPLOY_SSH_KEY`     | Secret   | Private key used only for deployment     |
| `DEPLOY_HOST`        | Variable | The server's IP address                  |
| `DEPLOY_USER`        | Variable | The user on the server                   |
| `DEPLOY_KNOWN_HOSTS` | Variable | The server's public host key line        |

The matching public key goes in the user's `~/.ssh/authorized_keys` on the
server, prefixed with `restrict`. The user can run Docker, so treat the private
key as full access to the server.

Database migrations are applied by the API when it starts. If a migration fails
the API does not start, and the check turns the deployment red.

### Releasing

Merge what should go out to `main` first and wait for its checks. Then tag the
commit and push the tag:

```bash
git switch main
git pull
git tag -a v1.2.0 -m "Release v1.2.0"
```

```bash
git push origin v1.2.0
```

Follow the run under **Actions**. If the deploy fails for a reason outside the
code, such as the server being unreachable, run the failed run again from there.
To go back to an earlier version, tag the earlier commit on `main` with a new
version number. A tag is never moved or reused. Take care that the database
migrations of the newer version have not already been applied.

## Email

The API sends email through the server's own relay, `relay.hostup.se`, on port 587
with TLS. The relay needs no user name or password and is included with the VPS
(15,000 emails a month for the whole account). Set `SMTP_HOST` and `SMTP_FROM` in
`deploy/.env`, then recreate the API with `docker compose up -d`. With `SMTP_HOST`
empty the API sends no email, which is also how it runs on a developer's machine. Outside development the API
then logs a warning at the start, since "Glömt lösenord?" would say that a link was sent when none was.
`App__PublicUrl` in `compose.yaml` must stay set: the API refuses to start without it.

The relay stops email from a domain that has not been set up. On the domain in
`SMTP_FROM` (`agipuls.se`) add these DNS records:

| Type | Name       | Value                                                                  |
|------|------------|------------------------------------------------------------------------|
| TXT  | `_hostup`  | Copy it from the **E-postutskick** card under the VPS's **Inställningar** |
| TXT  | `@`        | `v=spf1 include:spf.hostup.se ~all`                                    |

If the domain later gets other SPF senders, put their `include:` in the same SPF
record: a domain may have only one.

## Backups and restore

Neon's Free plan can only restore 6 hours back. `backup.sh` therefore runs on the
server every 6 hours. It encrypts each dump with a public key, keeps about 30 days of
them in `~/backups/agipuls`, and copies them to a private Cloudflare R2 bucket
outside both the server and Neon. A rule on the bucket deletes files 30 days after
they were uploaded. The dumps contain personal data, which is why they are encrypted.

Only the public key (`age1...`) is on the server, so someone who gets into the
server or the bucket cannot read the backups. The private key is on your own
computer and in your password manager. **Without the private key no backup can be
restored.** Keep a second copy of it somewhere else, never in this repository.

A restored dump brings back data that has since been erased by hand, see
[docs/erasure-requests.md](../docs/erasure-requests.md).

### Setup, once

1. On your own computer, make the key pair with [age](https://github.com/FiloSottile/age).
   On Windows, `winget install FiloSottile.age`, then:

   ```bash
   age-keygen -o agipuls-backup.key
   ```

   The command prints `Public key: age1...`. Save the file in your password manager,
   and a second copy somewhere else. Then delete it from the computer if you wish.
2. In Cloudflare, create a private R2 bucket in the EU. Under **Settings > Object
   lifecycle rules**, add a rule that deletes objects 30 days after upload. Create an
   API token with **Object Read & Write**, limited to that bucket.
3. On the server, install age and create the folder and the settings files. Use the
   release from GitHub, not the package from `apt`: `age-keygen` makes post-quantum
   keys (`age1pq1...`, about 2000 characters) by default, and the packaged age is too
   old to encrypt to them. The commands assume an x86-64 server. On an ARM server
   (`uname -m` prints `aarch64`), use `linux-arm64` instead of `linux-amd64` in the
   file name, and `2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436`
   as the checksum.

   ```bash
   mkdir -p ~/bin
   curl -fsSL -o /tmp/age.tar.gz https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz
   echo "63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  /tmp/age.tar.gz" | sha256sum -c -
   tar -xzf /tmp/age.tar.gz -C ~/bin --strip-components=1 age/age && rm /tmp/age.tar.gz
   ~/bin/age --version
   mkdir -p ~/backups/agipuls && chmod 700 ~/backups/agipuls
   cp ~/apps/agipuls/deploy/backup.env.example ~/backups/agipuls/backup.env
   chmod 600 ~/backups/agipuls/backup.env
   install -m 600 /dev/null ~/backups/agipuls/rclone.conf
   ```

4. Fill in `backup.env` from Neon's **Connect** dialog, with **Connection
   pooling** turned off. Set `AGE_RECIPIENT` to the public key and `OFFSITE_PATH`
   to the bucket.
5. Put this in `rclone.conf`, with the values from the API token. The endpoint ends
   with `.r2.cloudflarestorage.com` and has no bucket name:

   ```ini
   [agipuls-offsite]
   type = s3
   provider = Cloudflare
   access_key_id = <Access Key ID>
   secret_access_key = <Secret Access Key>
   endpoint = <endpoint>
   acl = private
   no_check_bucket = true
   ```

   Edit the file in an editor and do not paste it into the terminal, since the
   keys would end up in the shell history.
6. Run the first backup, and check that the file is in the bucket:

   ```bash
   bash ~/apps/agipuls/deploy/backup.sh
   docker run --rm -v ~/backups/agipuls/rclone.conf:/config/rclone/rclone.conf:ro rclone/rclone ls agipuls-offsite:<bucket>
   ```

7. Delete the unencrypted `agipuls-*.dump` files that earlier versions of
   `backup.sh` left in `~/backups/agipuls`. The script warns about them in the log
   for as long as they exist.
8. Add this line with `crontab -e`:

   ```text
   0 */6 * * * bash $HOME/apps/agipuls/deploy/backup.sh >> $HOME/backups/agipuls/backup.log 2>&1
   ```

### Check that it works

Nothing warns when a backup fails, so check before and after each competition:

```bash
tail -n 3 ~/backups/agipuls/backup.log
```

The last line should say `Saved` and be less than 6 hours old. A backup that
failed ends with `FAILED`, and the line above it says why. A failed copy to the
bucket is tried again by the next run, as long as the file is less than 7 days old.

To decrypt the newest dump, restore it into a temporary database and compare it
with the live one, run this right after a backup, while nobody uses the app. Copy the
private key to the server first, and delete it again afterwards:

```bash
scp agipuls-backup.key <user>@<server>:~/agipuls-backup.key
ssh <user>@<server>
bash ~/apps/agipuls/deploy/backup.sh && bash ~/apps/agipuls/deploy/restore-test.sh ~/agipuls-backup.key
rm ~/agipuls-backup.key
```

Add `--offsite` after the key to fetch the newest dump from the bucket instead of
using the one on the server, which tests the copy as well.

### Restore after data loss

If the mistake is less than 6 hours old, use **Backup & Restore** in the Neon
console. Otherwise restore a dump:

1. Create a new, empty database in Neon. Do not start the API against it first,
   or its migrations create the tables and the restore fails.
2. Stop the API, so that nothing more is written to the old database:

   ```bash
   cd ~/apps/agipuls/deploy && docker compose stop api
   ```
3. Copy `backup.env` to `restore.env` in the same folder, and change it to point
   to the new database.
4. Copy the private key to the server. Restore the newest dump taken before the
   mistake. The time in the file name is UTC, and everything entered after it is
   lost:

   ```bash
   cd ~/backups/agipuls
   ~/bin/age --decrypt --identity ~/agipuls-backup.key agipuls-<timestamp>.dump.age \
     | docker run --rm -i --env-file restore.env postgres:17-alpine \
       sh -c 'pg_restore -d "$PGDATABASE" --no-owner --no-privileges --single-transaction'
   ```

   If the restore fails, nothing is kept, so it can be run again. Delete the
   private key from the server afterwards.
5. Point `DB_CONNECTION_STRING` in `deploy/.env` to the new database and start
   the API:

   ```bash
   cd ~/apps/agipuls/deploy && docker compose up -d
   ```

6. Replace `backup.env` with `restore.env`, so that backups follow the new
   database. Keep `AGE_RECIPIENT` and `OFFSITE_PATH` in it.

If the server itself is lost, download the newest file from the bucket in the
Cloudflare dashboard, and decrypt and restore it from your own computer in the same
way, with `age` and `pg_restore` from PostgreSQL 17.

### Changing the key

Make a new key pair, put its public key in `AGE_RECIPIENT`, and keep the old private
key until the last dump made with it is 30 days old.

## Newer base images

The base images (`dotnet/sdk`, `dotnet/aspnet`, `node`) get security patches under
the same tag, so an image built a month ago may lack them. Every deploy runs
`docker compose build --pull`, which asks the registries for newer base images.
Between deploys, `rebuild.sh` does the same once a week from the code on the
server. It restarts a container only if its image changed, and ends by checking that
the site answers, like the deploy job. If the build fails, the running containers
are left as they are. It skips the week if a deploy is running.

Add this line with `crontab -e`. It runs on Tuesday at 03:30 server time, away from
the weekend competitions and the backups, which run on the hour:

```text
30 3 * * 2 bash $HOME/apps/agipuls/deploy/rebuild.sh >> $HOME/apps/agipuls/rebuild.log 2>&1
```

Nothing warns when it fails, so check the log now and then, and before a competition:

```bash
tail -n 3 ~/apps/agipuls/rebuild.log
```

The last line should say `Rebuilt` or `Skipped` and be less than a week old. A
rebuild that failed ends with `FAILED`, and the lines above it say why. The build
output is left out of the log. To see it, run `docker compose build --pull` by
hand in `~/apps/agipuls/deploy`.

Run the script once by hand after adding the line, and watch it, so that a mistake
shows now and not on a Tuesday at 03:30:

```bash
bash ~/apps/agipuls/deploy/rebuild.sh
```

### If the site does not answer after a rebuild

A new base image can break the app. The containers are then already replaced, and
there is nothing to go back to: `rebuild.sh` removes the old images when it is done,
and a new deploy fetches the same base image again. Start with the logs of the
container that fails:

```bash
cd ~/apps/agipuls/deploy && docker compose logs --tail 50 api web
```

The fix is then in the code, or in pinning the failing base image to the last
version that worked in `backend/Dockerfile` or `frontend/Dockerfile`, which is a
change that goes out with a new release.

A rebuild is heavy: if the base image changed, the whole Next.js build runs, at
03:30 on a server shared with other sites. Check free memory first, as in step 1 of
the first setup.
