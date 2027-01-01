#!/usr/bin/env bash
# The backup of the whole database (every shop, the service's own schema, password hashes), encrypted, then copied off the
# server (RUNBOOK.md "Backup"). The scheduler of the backup container runs it; by hand:
#   docker compose exec backup /deploy/backup.sh            a new dump, then its copy off the server
#   docker compose exec backup /deploy/backup.sh --resend   no dump: the newest dump still waiting for its copy is sent
#
# The dump never touches the disk unencrypted: pg_dump streams into the cipher. A file gets its name only after it was
# decrypted again and read through to its end by pg_restore, so a full disk, a stopped server or a wrong key never leaves
# a file that looks like a backup. Any failure ends with a status other than 0.
#
# A failed copy keeps its file: it waits (no <file>.copied yet), and the scheduler sends it again after
# BACKUP_RETRY_MINUTES with --resend, without a new dump. A new dump is made only when the next time of BACKUP_AT has
# passed (schedule.sh backup_action).
#
#   BACKUP_DIR           where the files are made and kept: all of KEEP_ALL_DAYS (3), then one a day up to RETENTION_DAYS
#                        (14). The clean-up runs at the end of every run, a failed one too, so a far side that is down
#                        cannot fill the disk; it never deletes a file that waits for its copy (waiting_files), unless
#                        the disk of BACKUP_DIR is at DISK_PERCENT (85) or fuller: then only the newest waiting file is
#                        spared.
#   BACKUP_COPY_COMMAND  how one file goes off the server: a shell command that gets the file as "$1". Default: a copy to
#                        OFFSITE_DIR (in the test site a volume of its own), which is then kept the same way. Production:
#                        see .env.example; the far side keeps its own retention.
#
# Marks, in BACKUP_DIR: .last-dump is the time of the last good local dump (the scheduler reads it); .last-copy the time a
# copy off the server last succeeded (the alert check reads it: a production server has no offsite folder to look into);
# .last-success the time a run last ended with its file off the server; <file>.copied marks each dump that is off.
#
# For the tests only: SCHEDULER_NOW fakes the clock (epoch seconds), BACKUP_DISK_USED fakes the disk's percentage.
set -euo pipefail
LOG_TAG=backup
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"
# shellcheck source=schedule.sh
. "$(dirname "$0")/schedule.sh"

MODE=dump
case "${1:-}" in
  '') ;;
  --resend) MODE=resend ;;
  *) die "usage: backup.sh [--resend]" ;;
esac

BACKUP_DIR="${BACKUP_DIR:-/backups}"
OFFSITE_DIR="${OFFSITE_DIR:-/offsite}"
DISK_PERCENT="${DISK_PERCENT:-85}"
PGDATABASE="${PGDATABASE:-datacare}"
export PGDATABASE
# shellcheck disable=SC2016 # expanded by the inner shell, with the file as $1
DEFAULT_COPY='mkdir -p "$OFFSITE_DIR" && cp "$1" "$OFFSITE_DIR/.copy.partial" && mv "$OFFSITE_DIR/.copy.partial" "$OFFSITE_DIR/$(basename "$1")"'
COPY_IS_DEFAULT=0
[ -n "${BACKUP_COPY_COMMAND:-}" ] || COPY_IS_DEFAULT=1
BACKUP_COPY_COMMAND="${BACKUP_COPY_COMMAND:-${DEFAULT_COPY}}"
export OFFSITE_DIR

now_epoch() { echo "${SCHEDULER_NOW:-$(date -u +%s)}"; }

disk_used() {
  if [ -n "${BACKUP_DISK_USED:-}" ]; then
    echo "${BACKUP_DISK_USED}"
  else
    df -P "${BACKUP_DIR}" 2> /dev/null | awk 'NR == 2 { sub("%", "", $5); print $5 + 0 }'
  fi
}

# The file and its .sha256 off the server; on success the file is marked copied and the marks are written.
copy_off() {
  local file="$1" f t0
  t0="$(now_ms)"
  for f in "${file}" "${file}.sha256"; do
    bash -c "${BACKUP_COPY_COMMAND}" copy "${f}" || return 1
  done
  : > "${file}.copied"
  now_epoch > "${BACKUP_DIR}/.last-copy"
  now_epoch > "${BACKUP_DIR}/.last-success"
  log "copied off the server: $(basename "${file}") in $(elapsed "${t0}")"
}

# The clean-up, at the end of every run. Files that wait for their copy are spared; with a full disk only the newest.
prune() {
  local dir="$1" protect="$2" victim n=0 spared=0 keep=''
  if [ "${protect}" = 1 ]; then
    if [ "$(disk_used)" -ge "${DISK_PERCENT}" ]; then
      keep="$(waiting_file "${dir}")"
      log "the disk of ${dir} is at $(disk_used)% (limit ${DISK_PERCENT}%): only the newest waiting file is spared"
    else
      keep="$(waiting_files "${dir}")"
    fi
  fi
  while IFS= read -r victim; do
    if [ -n "${keep}" ] && grep -qxF "${victim}" <<< "${keep}"; then
      spared="$((spared + 1))"
      continue
    fi
    rm -f "${victim}" "${victim}.sha256" "${victim}.copied"
    n="$((n + 1))"
  done < <(local_dumps "${dir}" | retention_victims "$(now_epoch)")
  log "${dir}: ${n} old file(s) deleted, ${spared} spared because they wait for their copy (all of ${KEEP_ALL_DAYS} days kept, then one a day up to ${RETENTION_DAYS})"
}

clean_up() {
  prune "${BACKUP_DIR}" 1
  [ "${COPY_IS_DEFAULT}" = 0 ] || prune "${OFFSITE_DIR}" 0
}

require_key
trap 'gpg_cleanup' EXIT
umask 077
mkdir -p "${BACKUP_DIR}"

if [ "${MODE}" = resend ]; then
  WAITING="$(waiting_file "${BACKUP_DIR}")"
  if [ -z "${WAITING}" ]; then
    log "no file waits for its copy"
    clean_up
    exit 0
  fi
  [ -f "${WAITING}.sha256" ] && [ "$(cut -d' ' -f1 < "${WAITING}.sha256")" = "$(sha256_of "${WAITING}")" ] ||
    die "the waiting file $(basename "${WAITING}") does not match its checksum; the next time of BACKUP_AT makes a new dump"
  log "sending again, without a new dump: $(basename "${WAITING}")"
  if ! copy_off "${WAITING}"; then
    clean_up
    die "the copy off the server failed again; the file keeps waiting"
  fi
  clean_up
  log "done"
  exit 0
fi

SUFFIX="$(cipher_suffix)"
STAMP="$(date -u -d "@$(now_epoch)" +%Y%m%dT%H%M%SZ)"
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
now_epoch > "${BACKUP_DIR}/.last-dump"
log "dump+encrypt ${DUMP_TIME}, read back ${CHECK_TIME}; size: dump $(human "${PLAIN_SIZE}"), encrypted $(human "${ENC_SIZE}")"

if ! copy_off "${OUT}"; then
  clean_up
  die "the copy off the server failed; the file waits and is sent again in ${BACKUP_RETRY_MINUTES} min, without a new dump"
fi
clean_up
log "done"
