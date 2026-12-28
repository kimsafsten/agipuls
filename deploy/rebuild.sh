# Rebuilds the images with newer base images and restarts what changed. Run weekly
# by cron on the server, see deploy/README.md. It builds the code that was last
# deployed, so it only picks up security patches in the base images.
set -euo pipefail

app="$HOME/apps/agipuls"

# Puts a time on failures in the log, after the error message.
die() { echo "$1" >&2; echo "$(date -u +%FT%TZ) FAILED"; exit 1; }
trap 'echo "$(date -u +%FT%TZ) FAILED"' ERR

# A deploy replaces the code while it runs, so never build at the same time.
# remote-deploy.sh holds the same lock. Skip this week if a deploy is running.
exec 9> "$app/.deploy.lock"
flock --nonblock 9 || { echo "$(date -u +%FT%TZ) Skipped, a deploy is running"; exit 0; }

cd "$app/deploy"
[ -f compose.yaml ] || die "No code found in $app/deploy."

# If the build fails, the old containers keep running. Quiet, so that the log
# holds the error and not every build step, once a week.
docker compose build --pull --quiet < /dev/null
# Recreates only the containers whose image changed, so most weeks nothing restarts.
docker compose up --detach < /dev/null
docker image prune --force --filter label=com.docker.compose.project=agipuls < /dev/null
docker builder prune --force --filter until=168h < /dev/null

# The same check as the deploy job in .github/workflows/ci.yml.
for url in https://agipuls.se/ https://agipuls.se/api/public/competitions; do
  curl --fail --silent --show-error --retry 10 --retry-delay 3 --retry-all-errors "$url" > /dev/null
done

echo "$(date -u +%FT%TZ) Rebuilt with the newest base images, and the site answers"
