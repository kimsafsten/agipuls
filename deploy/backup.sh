# Backs up the database to ~/backups/agipuls, encrypts the dump and copies it to
# storage outside the server. Run by cron on the server.
set -euo pipefail
umask 077

# The age release from deploy/README.md lives in ~/bin, which cron and a shell opened
# before ~/bin was made do not look in. It goes first, so it wins over an older age
# from the package manager.
PATH="$HOME/bin:$PATH"

dir="$HOME/backups/agipuls"
file="agipuls-$(date -u +%Y%m%dT%H%M%SZ).dump.age"

# Reads one setting from backup.env. The file is read as text, not run as a
# script, since it is also given to Docker as an env file.
setting() { sed -n "s/^$1=//p" "$dir/backup.env" | tail -n 1; }

# Puts a time on failures in the log, after the error message.
die() { echo "$1" >&2; echo "$(date -u +%FT%TZ) FAILED"; exit 1; }

mkdir -p "$dir"
trap 'rm -f "$dir/$file.plain" "$dir/$file.tmp"' EXIT
trap 'echo "$(date -u +%FT%TZ) FAILED"' ERR

recipient="$(setting AGE_RECIPIENT)"
offsite="$(setting OFFSITE_PATH)"

# Stop before the dump is made, so that nothing is ever saved unencrypted or
# left only on this server.
command -v age > /dev/null || die "age is not installed."
case "$recipient" in
  age1*) ;;
  *) die "AGE_RECIPIENT in backup.env must be a public key, starting with age1." ;;
esac
# Encrypts a few bytes to the key, so that a key this age cannot use stops the
# script here. A post-quantum key (age1pq1...) needs a newer age than the one in
# most package managers, see deploy/README.md.
echo check | age --recipient "$recipient" > /dev/null \
  || die "age cannot encrypt to AGE_RECIPIENT. Check the key and that age is version 1.4.0 or newer."
[ -n "$offsite" ] || die "OFFSITE_PATH is not set in backup.env."
[ -f "$dir/rclone.conf" ] || die "$dir/rclone.conf is missing."

# pg_dump must not be older than the server (PostgreSQL 17).
docker run --rm --env-file "$dir/backup.env" postgres:17-alpine \
  pg_dump --format=custom > "$dir/$file.plain"

# Reads the whole dump, so a damaged or cut off file fails here, before it is
# encrypted. Only the public key is on this server, so the encrypted file cannot
# be checked here.
docker run --rm -i postgres:17-alpine pg_restore -f /dev/null < "$dir/$file.plain"

age --recipient "$recipient" --output "$dir/$file.tmp" "$dir/$file.plain"
rm -f "$dir/$file.plain"
mv "$dir/$file.tmp" "$dir/$file"

# Remove old backups only after a new one is in place. The copy outside the
# server is removed by a rule on the bucket, see deploy/README.md.
find "$dir" -name 'agipuls-*.dump.age' -mtime +30 -delete

# Copies, never syncs and never deletes: the key for the bucket needs no right
# to delete. Files from the last 7 days are included, so that a copy that failed
# is tried again by the next run. The limits keep a bucket that does not answer
# from holding the script for minutes, since rclone tries 10 times by default.
docker run --rm \
  -v "$dir/rclone.conf:/config/rclone/rclone.conf:ro" \
  -v "$dir:/backups:ro" \
  rclone/rclone copy /backups "$offsite" \
  --include 'agipuls-*.dump.age' --max-age 7d --size-only \
  --retries 2 --low-level-retries 3 --contimeout 15s --timeout 120s

if compgen -G "$dir/agipuls-*.dump" > /dev/null; then
  echo "WARNING: unencrypted dumps from before the encryption are still in $dir. Delete them."
fi

echo "$(date -u +%FT%TZ) Saved $file ($(du -h "$dir/$file" | cut -f1)) and copied it to the bucket"
