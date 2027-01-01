#!/usr/bin/env bash
# The clock of the backup container: the backups at the times of BACKUP_AT and the alert check every ALERT_EVERY_MINUTES.
# No cron daemon, so the container runs as the unprivileged postgres user; the loop itself never stops.
#
# A dump is started when a time of BACKUP_AT has passed and no good dump was made since (BACKUP_DIR/.last-dump, written
# by backup.sh), so a long round or a restart at that minute does not skip it; a failed dump is tried again after
# BACKUP_RETRY_MINUTES. A dump whose copy off the server failed waits: after BACKUP_RETRY_MINUTES it is sent again
# (backup.sh --resend), and a new dump comes only at the next time of BACKUP_AT (schedule.sh backup_action, tested by
# ci/test-schedule.sh on a faked clock).
#
# For the tests only: SCHEDULER_NOW fakes the clock (epoch seconds), SCHEDULER_ONCE=1 runs one round, BACKUP_SCRIPT and
# ALERT_SCRIPT replace the two scripts.
set -uo pipefail
HERE="$(dirname "$0")"
# shellcheck source=schedule.sh
. "${HERE}/schedule.sh"
ALERT_EVERY_MINUTES="${ALERT_EVERY_MINUTES:-5}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_SCRIPT="${BACKUP_SCRIPT:-${HERE}/backup.sh}"
ALERT_SCRIPT="${ALERT_SCRIPT:-${HERE}/alert-check.sh}"
TICK_SECONDS="${TICK_SECONDS:-30}"
slot_seconds > /dev/null || exit 1
mkdir -p "${BACKUP_DIR}"

clock() { echo "${SCHEDULER_NOW:-$(date -u +%s)}"; }
read_mark() { if [ -s "$1" ]; then head -1 "$1"; else echo 0; fi; }

echo "[scheduler] backups at ${BACKUP_AT} UTC (retry after ${BACKUP_RETRY_MINUTES} min), alert check every ${ALERT_EVERY_MINUTES} min"
LAST_ALERT=0
while true; do
  touch "${BACKUP_DIR}/.scheduler-alive"
  NOW="$(clock)"
  # A server upgraded from the first version has .last-success and no .last-dump yet.
  LAST_DUMP="$(read_mark "${BACKUP_DIR}/.last-dump")"
  [ "${LAST_DUMP}" != 0 ] || LAST_DUMP="$(read_mark "${BACKUP_DIR}/.last-success")"
  WAITING=0
  [ -z "$(waiting_file "${BACKUP_DIR}")" ] || WAITING=1
  ACTION="$(backup_action "${NOW}" "${LAST_DUMP}" "$(read_mark "${BACKUP_DIR}/.last-attempt")" "${WAITING}")"
  case "${ACTION}" in
    dump)
      echo "${NOW}" > "${BACKUP_DIR}/.last-attempt"
      echo "[scheduler] dump due (the time of $(date -u -d "@$(latest_slot "${NOW}")" '+%F %H:%M' 2> /dev/null || latest_slot "${NOW}") has passed)"
      "${BACKUP_SCRIPT}" || echo "[scheduler] the backup failed; tried again in ${BACKUP_RETRY_MINUTES} min" >&2
      ;;
    resend)
      echo "${NOW}" > "${BACKUP_DIR}/.last-attempt"
      echo "[scheduler] a dump waits for its copy: sending it again"
      "${BACKUP_SCRIPT}" --resend || echo "[scheduler] the copy failed again; tried again in ${BACKUP_RETRY_MINUTES} min" >&2
      ;;
  esac
  if [ "$((NOW - LAST_ALERT))" -ge "$((ALERT_EVERY_MINUTES * 60))" ]; then
    LAST_ALERT="${NOW}"
    "${ALERT_SCRIPT}" || true
  fi
  [ "${SCHEDULER_ONCE:-0}" = 1 ] && break
  sleep "${TICK_SECONDS}"
done
