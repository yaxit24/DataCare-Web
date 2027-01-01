#!/usr/bin/env bash
# The clock of the backup container: the backups at the times of BACKUP_AT and the alert check every ALERT_EVERY_MINUTES.
# No cron daemon, so the container runs as the unprivileged postgres user; the loop itself never stops.
#
# A backup is started when a time of BACKUP_AT has passed and no good backup was made since (BACKUP_DIR/.last-success,
# written by backup.sh), so a long round or a restart at that minute does not skip it; a failed one is tried again after
# BACKUP_RETRY_MINUTES (schedule.sh, tested by ci/test-schedule.sh on a faked clock).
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
  STATE="$(backup_due "${NOW}" "$(read_mark "${BACKUP_DIR}/.last-success")" "$(read_mark "${BACKUP_DIR}/.last-attempt")")"
  if [ "${STATE}" = due ]; then
    echo "${NOW}" > "${BACKUP_DIR}/.last-attempt"
    echo "[scheduler] backup due (the time of $(date -u -d "@$(latest_slot "${NOW}")" '+%F %H:%M' 2> /dev/null || latest_slot "${NOW}") has passed)"
    "${BACKUP_SCRIPT}" || echo "[scheduler] the backup failed; tried again in ${BACKUP_RETRY_MINUTES} min" >&2
  fi
  if [ "$((NOW - LAST_ALERT))" -ge "$((ALERT_EVERY_MINUTES * 60))" ]; then
    LAST_ALERT="${NOW}"
    "${ALERT_SCRIPT}" || true
  fi
  [ "${SCHEDULER_ONCE:-0}" = 1 ] && break
  sleep "${TICK_SECONDS}"
done
