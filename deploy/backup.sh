# Backs up the database to ~/backups/agipuls. Run by cron on the server.
set -euo pipefail
umask 077

dir="$HOME/backups/agipuls"
file="agipuls-$(date -u +%Y%m%dT%H%M%SZ).dump"

mkdir -p "$dir"
trap 'rm -f "$dir/$file.tmp"' EXIT

# pg_dump must not be older than the server (PostgreSQL 17).
docker run --rm --env-file "$dir/backup.env" postgres:17-alpine \
  pg_dump --format=custom > "$dir/$file.tmp"

# Fails if the file is not a readable dump.
docker run --rm -i postgres:17-alpine pg_restore --list < "$dir/$file.tmp" > /dev/null
mv "$dir/$file.tmp" "$dir/$file"

# Remove old backups only after a new one is in place.
find "$dir" -name 'agipuls-*.dump' -mtime +30 -delete

echo "$(date -u +%FT%TZ) Saved $file ($(du -h "$dir/$file" | cut -f1))"
