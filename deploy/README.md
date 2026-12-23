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
| `backup.sh`          | Saves a dump of the database, run by cron                       |
| `backup.env.example` | Template for the settings file of the two backup scripts        |
| `restore-test.sh`    | Restores the newest dump and compares it with the live database |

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
   restrict it with `chmod 600`. Use the same Neon connection string as the API
   on Render, so the data carries over. Set `REGISTRATION_INVITE_CODE` if new
   organizers should be able to register.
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

The `deploy` job in `.github/workflows/ci.yml` runs when something is merged to
`main` and the backend tests, frontend tests and frontend build have passed. It sends the code to
the server, runs `remote-deploy.sh` and checks that the site and the API answer.

It needs these settings under **Settings > Secrets and variables > Actions**.
Add them after the first setup above, and before the first merge:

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
server every 6 hours and keeps about 30 days of dumps in `~/backups/agipuls`,
outside both Neon and this repository. The dumps contain personal data.

A restored dump brings back data that has since been erased by hand, see
[docs/erasure-requests.md](../docs/erasure-requests.md).

### Setup, once

1. Create the folder and the settings file:

   ```bash
   mkdir -p ~/backups/agipuls && chmod 700 ~/backups/agipuls
   cp ~/apps/agipuls/deploy/backup.env.example ~/backups/agipuls/backup.env
   chmod 600 ~/backups/agipuls/backup.env
   ```

2. Fill in `backup.env` from Neon's **Connect** dialog, with **Connection
   pooling** turned off.
3. Add this line with `crontab -e`:

   ```text
   0 */6 * * * bash $HOME/apps/agipuls/deploy/backup.sh >> $HOME/backups/agipuls/backup.log 2>&1
   ```

### Check that it works

Nothing warns when a backup fails, so check before and after each competition:

```bash
tail -n 3 ~/backups/agipuls/backup.log
```

The last line should say `Saved` and be less than 6 hours old. A backup that
failed ends with `FAILED`.

To restore the newest dump into a temporary database and compare it with the
live one, run this right after a backup, while nobody uses the app:

```bash
bash ~/apps/agipuls/deploy/backup.sh && bash ~/apps/agipuls/deploy/restore-test.sh
```

### Restore after data loss

If the mistake is less than 6 hours old, use **Backup & Restore** in the Neon
console. Otherwise restore a dump:

1. Create a new, empty database in Neon. Do not start the API against it first,
   or its migrations create the tables and the restore fails.
2. Stop the API, so that nothing more is written to the old database:

   ```bash
   cd ~/apps/agipuls/deploy && docker compose stop api
   ```

   The old API on Render used the same database. It is paused; if it is ever
   resumed, point it to the new database first.
3. Copy `backup.env` to `restore.env` in the same folder, and change it to point
   to the new database.
4. Restore the newest dump taken before the mistake. The time in the file name
   is UTC, and everything entered after it is lost:

   ```bash
   cd ~/backups/agipuls
   docker run --rm -i --env-file restore.env postgres:17-alpine \
     sh -c 'pg_restore -d "$PGDATABASE" --no-owner --no-privileges --single-transaction' \
     < agipuls-<timestamp>.dump
   ```

   If the restore fails, nothing is kept, so it can be run again.

5. Point `DB_CONNECTION_STRING` in `deploy/.env` to the new database and start
   the API:

   ```bash
   cd ~/apps/agipuls/deploy && docker compose up -d
   ```

6. Replace `backup.env` with `restore.env`, so that backups follow the new
   database.
