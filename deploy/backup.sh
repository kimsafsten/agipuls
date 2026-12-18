# Backs up the database to ~/backups/agipuls. Run by cron on the server.
set -euo pipefail
umask 077

dir="$HOME/backups/agipuls"
file="agipuls-$(date -u +%Y%m%dT%H%M%SZ).dump"

mkdir -p "$dir"
trap 'rm -f "$dir/$file.tmp"' EXIT
# Puts a time on failures in the log, after the error message.
trap 'echo "$(date -u +%FT%TZ) FAILED"' ERR

# pg_dump must not be older than the server (PostgreSQL 17).
docker run --rm --env-file "$dir/backup.env" postgres:17-alpine \
  pg_dump --format=custom > "$dir/$file.tmp"

# Reads the whole dump, so a damaged or cut off file fails here.
docker run --rm -i postgres:17-alpine pg_restore -f /dev/null < "$dir/$file.tmp"
mv "$dir/$file.tmp" "$dir/$file"

# Remove old backups only after a new one is in place.
find "$dir" -name 'agipuls-*.dump' -mtime +30 -delete

echo "$(date -u +%FT%TZ) Saved $file ($(du -h "$dir/$file" | cut -f1))"
