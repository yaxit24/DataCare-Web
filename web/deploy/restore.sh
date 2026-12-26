#!/usr/bin/env bash
# Brings a file of deploy/backup.sh back into an EMPTY database, for instance on a new server (DEPLOY.md §9). From web/:
#   docker compose up -d postgres
#   APP_DB_PASSWORD='<as in .env>' deploy/restore.sh /var/backups/datacare/datacare-<time>.dump
#
# It never writes over data: a database that has tables is refused. Everything comes back in one transaction or not at all.
# The dump holds no logins of the database server, so app_user, which the application signs in with, is made first; at the end
# app_user itself proves that one shop cannot see another.
set -euo pipefail

DUMP="${1:?usage: deploy/restore.sh <dump-file>}"
: "${APP_DB_PASSWORD:?set APP_DB_PASSWORD to the value in .env}"
PGUSER="${PGUSER:-datacare}"
PGDATABASE="${PGDATABASE:-datacare}"
read -r -a PG_EXEC <<< "${PG_EXEC:-docker compose exec -T postgres}"
WEB="$(cd "$(dirname "$0")/.." && pwd)"
sql() { "${PG_EXEC[@]}" psql -X -U "${PGUSER}" -d "${PGDATABASE}" -v ON_ERROR_STOP=1 "$@"; }

[ -s "${DUMP}" ] || { echo "[restore] no such file, or it is empty: ${DUMP}" >&2; exit 1; }
"${PG_EXEC[@]}" pg_restore -f /dev/null < "${DUMP}"
TABLES="$(sql -At -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'" < /dev/null)"
if [ "${TABLES}" != 0 ]; then
  echo "[restore] refused: ${PGDATABASE} already has ${TABLES} tables. Restore into an empty database." >&2
  exit 1
fi

sql -q -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='app_user') THEN CREATE ROLE app_user NOLOGIN; END IF; END \$\$" < /dev/null
echo "[restore] ${DUMP}"
"${PG_EXEC[@]}" pg_restore -U "${PGUSER}" -d "${PGDATABASE}" --single-transaction --exit-on-error < "${DUMP}"
# The password goes in through standard input, not as an argument that `ps` shows.
{
  printf "\\\\set app_password '%s'\n" "$(printf '%s' "${APP_DB_PASSWORD}" | sed "s/\\\\/\\\\\\\\/g; s/'/''/g")"
  cat "${WEB}/packages/db/setup_roles.sql"
} | sql -q -o /dev/null -f -
sql -q -c 'ANALYZE' < /dev/null
{
  echo 'SET SESSION AUTHORIZATION app_user;'
  cat "${WEB}/packages/db/test/verify_runtime.sql"
} | sql -q -o /dev/null -f -
echo "[restore] done. Start the application and look at the last voucher of each shop."
