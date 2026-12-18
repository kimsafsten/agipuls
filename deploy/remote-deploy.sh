# Runs on the server. The code arrives as a tar stream on standard input.
set -euo pipefail

app="$HOME/apps/agipuls"
mkdir -p "$app/deploy"
cd "$app"

# Remove the old code, so that deleted files do not linger. Keep the secrets.
rm -rf backend frontend
find deploy -mindepth 1 ! -name .env -delete
tar -x

cd deploy
docker compose up --build --detach < /dev/null
# Remove this app's old, unused images so the disk does not fill up.
docker image prune --force --filter label=com.docker.compose.project=agipuls < /dev/null
# Drop build cache older than a week. The cache is shared by every app on the
# server, so another app's next build may take a little longer.
docker builder prune --force --filter until=168h < /dev/null
