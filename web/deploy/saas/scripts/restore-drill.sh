#!/usr/bin/env bash
# The restore drill (RUNBOOK.md "Restore drill"). Fetches the newest encrypted dump back from the FAR copy, proves it
# cannot be opened without the key, restores it into a scratch database on the same server, lets app_user prove there
# that one shop cannot see another (verify_runtime.sql), and compares the rows of every shop in every table with the live
# database. The live database is only read. By hand:
#   docker compose exec backup /deploy/restore-drill.sh
#
#   BACKUP_FETCH_COMMAND  how the newest dump and its .sha256 come back from the far copy: a shell command that gets an
#                     empty folder as "$1" and puts the two files there. Default: from OFFSITE_DIR (the test site's
#                     offsite volume). Production: the counterpart of BACKUP_COPY_COMMAND (.env.example); a drill that
#                     reads the file still on this server proves nothing about the copy that survives it.
#   DRILL_DATABASE    the scratch database (default datacare_drill; its name must contain "drill"); dropped at the end
#                     unless DRILL_KEEP=1
#   DRILL_ALLOW_NEWER 1: a shop may have MORE rows live than in the dump (written since the backup). Default 0: every
#                     count must be equal, which holds when nothing was written after the backup (the CI test site).
set -euo pipefail
LOG_TAG=drill
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

PGDATABASE="${PGDATABASE:-datacare}"
export PGDATABASE
OFFSITE_DIR="${OFFSITE_DIR:-/offsite}"
export OFFSITE_DIR
# shellcheck disable=SC2016 # expanded by the inner shell, with the folder as $1
DEFAULT_FETCH='f="$(find "$OFFSITE_DIR" -maxdepth 1 -name "datacare-*.dump.*" ! -name "*.sha256" ! -name "*.partial" -printf "%f\n" | sort | tail -1)" && [ -n "$f" ] && cp "$OFFSITE_DIR/$f" "$OFFSITE_DIR/$f.sha256" "$1/"'
BACKUP_FETCH_COMMAND="${BACKUP_FETCH_COMMAND:-${DEFAULT_FETCH}}"
DRILL_DATABASE="${DRILL_DATABASE:-datacare_drill}"
DRILL_ALLOW_NEWER="${DRILL_ALLOW_NEWER:-0}"
VERIFY_SQL="${VERIFY_SQL:-$(dirname "$0")/../../../packages/db/test/verify_runtime.sql}"
# The safety checks come before anything is set up: the clean-up at the end drops the scratch database, and may only ever
# see a name that passed them.
case "${DRILL_DATABASE}" in
  *drill*) ;;
  *) die "DRILL_DATABASE must contain the word drill, so that the drill can never drop a real database" ;;
esac
[ "${DRILL_DATABASE}" != "${PGDATABASE}" ] || die "the scratch database cannot be the live one"
require_key
WORK="$(mktemp -d)"
DRILL_MADE=0
cleanup() {
  gpg_cleanup
  rm -rf "${WORK}"
  if [ "${DRILL_MADE}" = 1 ] && [ "${DRILL_KEEP:-0}" != 1 ]; then
    psql -X -q -d postgres -c "DROP DATABASE IF EXISTS \"${DRILL_DATABASE}\" WITH (FORCE)" > /dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
[ -r "${VERIFY_SQL}" ] || die "verify_runtime.sql not found (VERIFY_SQL)"

mkdir -p "${WORK}/far"
TF="$(now_ms)"
bash -c "${BACKUP_FETCH_COMMAND}" fetch "${WORK}/far" || die "the newest dump could not be fetched back from the far copy"
DUMP="$(latest_dump "${WORK}/far")"
[ -n "${DUMP}" ] && [ -s "${DUMP}" ] || die "the fetch brought no encrypted dump back"
log "fetched back: $(basename "${DUMP}") ($(human "$(size_of "${DUMP}")")) in $(elapsed "${TF}")"

# 1. The copy is the file that was made.
if [ -f "${DUMP}.sha256" ]; then
  [ "$(cut -d' ' -f1 < "${DUMP}.sha256")" = "$(sha256_of "${DUMP}")" ] || die "the checksum of the copy does not match"
  log "checksum matches"
else
  die "no checksum next to the copy (${DUMP}.sha256)"
fi

# 2. Without the key the file is no dump and cannot be opened.
[ "$(head -c 5 "${DUMP}")" != PGDMP ] || die "the file is an unencrypted dump"
# A wrong key must either be refused by the cipher or give bytes that pg_restore cannot read as a dump.
if decrypt_stream wrong < "${DUMP}" 2> /dev/null | pg_restore -l > /dev/null 2>&1; then
  die "the file opened with a wrong key"
fi
log "a wrong key is refused, the file holds no readable dump"

# 3. Restore into the scratch database.
T0="$(now_ms)"
DRILL_MADE=1
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE IF EXISTS \"${DRILL_DATABASE}\" WITH (FORCE)" > /dev/null
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE \"${DRILL_DATABASE}\"" > /dev/null
decrypt_stream < "${DUMP}" | pg_restore -d "${DRILL_DATABASE}" --single-transaction --exit-on-error
psql -X -q -v ON_ERROR_STOP=1 -d "${DRILL_DATABASE}" -c 'ANALYZE' > /dev/null
RESTORE_TIME="$(elapsed "${T0}")"
log "restored into ${DRILL_DATABASE} in ${RESTORE_TIME}"

# 4. app_user, the role the application runs as, proves in the restored copy that row security is on and holds.
{
  echo 'SET SESSION AUTHORIZATION app_user;'
  cat "${VERIFY_SQL}"
} | psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -d "${DRILL_DATABASE}" -f -
log "verify_runtime: app_user is bound by row security in the restored copy"

# 5. The rows of every shop, live against restored.
T1="$(now_ms)"
count_rows "${PGDATABASE}" > "${WORK}/live"
count_rows "${DRILL_DATABASE}" > "${WORK}/restored"
COMPARE_TIME="$(elapsed "${T1}")"
BAD="$(awk -F'|' -v newer="${DRILL_ALLOW_NEWER}" '
  NR == FNR { live[$1 "|" $2] = $3; next }
  { key = $1 "|" $2; seen[key] = 1
    if (!(key in live)) { print "only in the restore: " key " " $3; next }
    if (live[key] != $3 && !(newer == 1 && live[key] > $3)) print "differs: " key " live " live[key] " restored " $3 }
  END { for (k in live) if (!(k in seen) && newer != 1) print "missing in the restore: " k " " live[k] }
' "${WORK}/live" "${WORK}/restored")"

echo "[drill] rows per shop (live = restored):"
awk -F'|' '{ rows[$2] += $3; tables[$2]++ } END { for (s in rows) printf "  %-24s %6d tables %10d rows\n", s, tables[s], rows[s] }' \
  "${WORK}/restored" | LC_ALL=C sort
if [ -n "${BAD}" ]; then
  printf '%s\n' "${BAD}" | head -50 >&2
  die "the restored rows differ from the live ones ($(printf '%s\n' "${BAD}" | wc -l | tr -d ' ') lines)"
fi
log "$(wc -l < "${WORK}/restored" | tr -d ' ') table/shop counts equal; compared in ${COMPARE_TIME}"
log "done: restore ${RESTORE_TIME}, dump $(human "$(size_of "${DUMP}")")"
