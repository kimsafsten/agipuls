# Restores the newest backup into an empty, temporary database and compares every
# table with the live database. Run it on the server.
set -euo pipefail

dir="$HOME/backups/agipuls"
db=agipuls-restore-test
image=postgres:17-alpine

latest="$(ls "$dir"/agipuls-*.dump | tail -n 1)"
echo "Restoring $(basename "$latest")"

# No network: the restored personal data cannot be reached from outside.
docker run -d --name "$db" --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$image" > /dev/null
trap 'docker rm --force --volumes "$db" > /dev/null' EXIT
timeout 60 sh -c "until docker exec $db pg_isready -h 127.0.0.1 -q; do sleep 1; done"

docker exec -i "$db" pg_restore -U postgres -d postgres \
  --no-owner --no-privileges --exit-on-error < "$latest"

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
