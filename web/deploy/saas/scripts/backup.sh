#!/usr/bin/env bash
# The backup of the whole database (every shop, the service's own schema, password hashes), encrypted, then copied off the
# server (RUNBOOK.md "Backup"). The scheduler of the backup container runs it at the times of BACKUP_AT; by hand:
#   docker compose exec backup /deploy/backup.sh
#
# The dump never touches the disk unencrypted: pg_dump streams into the cipher. A file gets its name only after it was
# decrypted again and read through to its end by pg_restore, so a full disk, a stopped server or a wrong key never leaves
# a file that looks like a backup. Old files go only after a good new one. Any failure ends with a status other than 0.
#
#   BACKUP_DIR           where the files are made and kept: all of KEEP_ALL_DAYS (3), then one a day up to RETENTION_DAYS
#                        (14) (schedule.sh)
#   BACKUP_COPY_COMMAND  how one file goes off the server: a shell command that gets the file as "$1". Default: a copy to
#                        OFFSITE_DIR (in the test site a volume of its own), which is then kept the same way. Production:
#                        see .env.example; the far side keeps its own retention.
#
# Marks, in BACKUP_DIR: .last-copy is the time the copy off the server last succeeded (the alert check reads it, because a
# production server has no offsite folder to look into); .last-success the time a whole run last succeeded (the scheduler
# reads it). A run whose copy fails is no success, and is tried again.
set -euo pipefail
LOG_TAG=backup
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"
# shellcheck source=schedule.sh
. "$(dirname "$0")/schedule.sh"

BACKUP_DIR="${BACKUP_DIR:-/backups}"
OFFSITE_DIR="${OFFSITE_DIR:-/offsite}"
PGDATABASE="${PGDATABASE:-datacare}"
export PGDATABASE
# shellcheck disable=SC2016 # expanded by the inner shell, with the file as $1
DEFAULT_COPY='mkdir -p "$OFFSITE_DIR" && cp "$1" "$OFFSITE_DIR/.copy.partial" && mv "$OFFSITE_DIR/.copy.partial" "$OFFSITE_DIR/$(basename "$1")"'
COPY_IS_DEFAULT=0
[ -n "${BACKUP_COPY_COMMAND:-}" ] || COPY_IS_DEFAULT=1
BACKUP_COPY_COMMAND="${BACKUP_COPY_COMMAND:-${DEFAULT_COPY}}"
export OFFSITE_DIR

require_key
umask 077
mkdir -p "${BACKUP_DIR}"
SUFFIX="$(cipher_suffix)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${BACKUP_DIR}/datacare-${STAMP}.dump.${SUFFIX}"
PART="${OUT}.partial"
trap 'rm -f "${PART}"; gpg_cleanup' EXIT

log "database ${PGDATABASE} -> ${OUT} (${BACKUP_CIPHER})"
T0="$(now_ms)"
pg_dump -Fc -d "${PGDATABASE}" | encrypt_stream > "${PART}"
DUMP_TIME="$(elapsed "${T0}")"
ENC_SIZE="$(size_of "${PART}")"

# Read back: decrypt and let pg_restore read every entry to the end; count the plain bytes on the way.
T1="$(now_ms)"
decrypt_stream < "${PART}" | pg_restore -f /dev/null || die "the file does not read back"
PLAIN_SIZE="$(decrypt_stream < "${PART}" | wc -c | tr -d ' ')"
[ "${PLAIN_SIZE}" -gt 0 ] || die "the file reads back empty"
CHECK_TIME="$(elapsed "${T1}")"

mv "${PART}" "${OUT}"
printf '%s  %s\n' "$(sha256_of "${OUT}")" "$(basename "${OUT}")" > "${OUT}.sha256"

T2="$(now_ms)"
for FILE in "${OUT}" "${OUT}.sha256"; do
  bash -c "${BACKUP_COPY_COMMAND}" copy "${FILE}" || die "the copy off the server failed for $(basename "${FILE}")"
done
COPY_TIME="$(elapsed "${T2}")"
date -u +%s > "${BACKUP_DIR}/.last-copy"
date -u +%s > "${BACKUP_DIR}/.last-success"

# Old files go only now, after a good new one is here and off the server.
prune() {
  local dir="$1" victim n=0
  while IFS= read -r victim; do
    rm -f "${victim}" "${victim}.sha256"
    n="$((n + 1))"
  done < <(find "${dir}" -maxdepth 1 -type f -name 'datacare-*.dump.*' ! -name '*.sha256' ! -name '*.partial' |
    retention_victims "$(date -u +%s)")
  log "${dir}: ${n} old file(s) deleted (all of ${KEEP_ALL_DAYS} days kept, then one a day up to ${RETENTION_DAYS})"
}
prune "${BACKUP_DIR}"
[ "${COPY_IS_DEFAULT}" = 0 ] || prune "${OFFSITE_DIR}"
log "dump+encrypt ${DUMP_TIME}, read back ${CHECK_TIME}, copy off ${COPY_TIME}"
log "size: dump $(human "${PLAIN_SIZE}"), encrypted $(human "${ENC_SIZE}")"
log "done"
