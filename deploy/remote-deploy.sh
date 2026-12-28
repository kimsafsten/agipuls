# Runs on the server. The code arrives as a tar stream on standard input.
set -euo pipefail

app="$HOME/apps/agipuls"
mkdir -p "$app/deploy"
cd "$app"

# Wait for a weekly rebuild (rebuild.sh) that is running, since it uses the code.
exec 9> .deploy.lock
flock 9

# Remove the old code, so that deleted files do not linger. Keep the secrets.
rm -rf backend frontend
find deploy -mindepth 1 ! -name .env -delete
tar -x

cd deploy
# --pull asks the registries for newer base images, so that a rebuild brings
# their security patches. If a registry does not answer the build fails, and the
# old containers keep running.
docker compose build --pull < /dev/null
docker compose up --detach < /dev/null
# Remove this app's old, unused images so the disk does not fill up.
docker image prune --force --filter label=com.docker.compose.project=agipuls < /dev/null
# Drop build cache older than a week. The cache is shared by every app on the
# server, so another app's next build may take a little longer.
docker builder prune --force --filter until=168h < /dev/null
