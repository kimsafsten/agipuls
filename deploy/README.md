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

| File               | Purpose                                                    |
|--------------------|------------------------------------------------------------|
| `compose.yaml`     | The two containers, `web` and `api`                        |
| `agipuls.caddy`    | The block for the shared Caddyfile                         |
| `remote-deploy.sh` | What runs on the server at each deploy                     |
| `.env.example`     | Template for `.env`, which holds the secrets               |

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
