#!/usr/bin/env bash
# The second half of the migration step (RUNBOOK.md "Upgrade"), after `prisma migrate deploy` of the migrate service:
# re-applies the row security script, sets the runtime role app_user and the service's role platform_user with their
# passwords, and lets app_user prove that it is bound by row security and that one shop cannot see another. Runs as the
# owner, once, then exits; the API starts only after it succeeded.
set -euo pipefail
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is not set}"
PLATFORM_DB_PASSWORD="${PLATFORM_DB_PASSWORD:-}"
SQL="${SQL_DIR:-/deploy/sql}"
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
# A psql literal: backslashes and quotes doubled. Goes in on standard input, never as an argument.
literal() { printf '%s' "$1" | sed "s/\\\\/\\\\\\\\/g; s/'/''/g"; }

echo "[migrate] row security"
sql -o /dev/null -f "${SQL}/rls.sql"
echo "[migrate] roles"
{
  printf "\\\\set app_password '%s'\n" "$(literal "${APP_DB_PASSWORD}")"
  printf "\\\\set platform_password '%s'\n" "$(literal "${PLATFORM_DB_PASSWORD}")"
  cat "${SQL}/setup_roles.sql"
} | sql -o /dev/null -f -
echo "[migrate] app_user proves the separation of the shops"
{
  echo 'SET SESSION AUTHORIZATION app_user;'
  cat "${SQL}/verify_runtime.sql"
} | sql -o /dev/null -f -
echo "[migrate] done"
