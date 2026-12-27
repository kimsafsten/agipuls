# Decrypts the newest backup, restores it into an empty, temporary database and
# compares every table with the live database. Run it on the server.
#
#   bash restore-test.sh <private key file> [--offsite]
#
# The private key is not kept on the server. Copy it there for the test, and delete
# it afterwards. With --offsite the newest backup is fetched from the bucket, to test
# the copy outside the server as well.
set -euo pipefail
umask 077

# Uses the age from ~/bin, see backup.sh.
PATH="$HOME/bin:$PATH"

key="${1:-}"
mode="${2:-}"
[ -f "$key" ] || { echo "Usage: bash restore-test.sh <private key file> [--offsite]" >&2; exit 2; }

dir="$HOME/backups/agipuls"
db=agipuls-restore-test
image=postgres:17-alpine
tmp=""

# Reads one setting from backup.env, see backup.sh.
setting() { sed -n "s/^$1=//p" "$dir/backup.env" | tail -n 1; }

cleanup() {
  docker rm --force --volumes "$db" > /dev/null 2>&1 || true
  [ -z "$tmp" ] || rm -rf "$tmp"
}
trap cleanup EXIT

if [ "$mode" = "--offsite" ]; then
  offsite="$(setting OFFSITE_PATH)"
  rclone() {
    docker run --rm -v "$dir/rclone.conf:/config/rclone/rclone.conf:ro" \
      -v "$tmp:/restore" rclone/rclone "$@"
  }
  tmp="$(mktemp -d)"
  name="$(rclone lsf "$offsite" --include 'agipuls-*.dump.age' | sort | tail -n 1)"
  [ -n "$name" ] || { echo "The bucket holds no backup." >&2; exit 1; }
  rclone copyto "$offsite/$name" "/restore/$name"
  latest="$tmp/$name"
  echo "Fetched $name from the bucket"
elif [ -n "$mode" ]; then
  echo "Unknown option $mode" >&2; exit 2
else
  latest="$(ls "$dir"/agipuls-*.dump.age | tail -n 1)"
fi
echo "Restoring $(basename "$latest")"

# No network: the restored personal data cannot be reached from outside.
docker run -d --name "$db" --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$image" > /dev/null
timeout 60 sh -c "until docker exec $db pg_isready -h 127.0.0.1 -q; do sleep 1; done"

# Decrypted on the way in, so no plain copy is written to disk.
age --decrypt --identity "$key" "$latest" \
  | docker exec -i "$db" pg_restore -U postgres -d postgres \
      --no-owner --no-privileges --exit-on-error

# Table name, number of rows and a checksum of the content, for every table.
query="
select table_name, (xpath('/row/n/text()', x))[1]::text, (xpath('/row/h/text()', x))[1]::text
from (
  select table_name, query_to_xml(format(
    'select count(*) as n, md5(coalesce(string_agg(r::text, %L order by r::text collate \"C\"), %L)) as h from public.%I as r',
    ',', '', table_name), false, true, '') as x
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
) as tables
order by table_name collate \"C\""

# Same time zone on both sides, so timestamps are written the same way.
restored="$(docker exec -e PGTZ=UTC "$db" psql -U postgres -At -v ON_ERROR_STOP=1 -c "$query")"
live="$(docker run --rm --env-file "$dir/backup.env" -e PGTZ=UTC "$image" \
  psql -At -v ON_ERROR_STOP=1 -c "$query")"

awk -F'|' '{ printf "%-24s %6s rows\n", $1, $2 }' <<< "$restored"

if [ -n "$restored" ] && [ "$restored" = "$live" ]; then
  echo "OK: the restored data matches the live database."
else
  echo "MISMATCH (< live, > restored):"
  diff <(echo "$live") <(echo "$restored") || true
  exit 1
fi
