#!/usr/bin/env bash
# The clock of the backup container: the nightly backup at BACKUP_AT (HH:MM, UTC) and the alert check every
# ALERT_EVERY_MINUTES. No cron daemon, so the container runs as the unprivileged postgres user. A failed run is logged and
# the alert check reports the missing backup; the loop itself never stops.
set -uo pipefail
HERE="$(dirname "$0")"
BACKUP_AT="${BACKUP_AT:-01:30}"
ALERT_EVERY_MINUTES="${ALERT_EVERY_MINUTES:-5}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
[[ "${BACKUP_AT}" =~ ^[0-2][0-9]:[0-5][0-9]$ ]] || {
  echo "[scheduler] BACKUP_AT must be HH:MM" >&2
  exit 1
}
echo "[scheduler] backup daily at ${BACKUP_AT} UTC, alert check every ${ALERT_EVERY_MINUTES} min"
LAST_BACKUP_DAY=''
LAST_ALERT=0
while true; do
  touch "${BACKUP_DIR}/.scheduler-alive"
  NOW="$(date -u +%s)"
  if [ "$(date -u +%H:%M)" = "${BACKUP_AT}" ] && [ "${LAST_BACKUP_DAY}" != "$(date -u +%F)" ]; then
    LAST_BACKUP_DAY="$(date -u +%F)"
    "${HERE}/backup.sh" || echo "[scheduler] the backup failed" >&2
  fi
  if [ "$((NOW - LAST_ALERT))" -ge "$((ALERT_EVERY_MINUTES * 60))" ]; then
    LAST_ALERT="${NOW}"
    "${HERE}/alert-check.sh" || true
  fi
  sleep 30
done
