#!/usr/bin/env bash
# Watches the installation and tells a person when something is wrong (DEPLOY.md §10). Every 5 minutes from cron, from web/:
#   */5 * * * *  cd /path/to/web && deploy/check.sh >> /var/log/datacare-check.log 2>&1
#
# deploy/check.env (not in git; see check.env.example) says how to send a message. One is sent when a problem starts, when the
# problems change, every REPEAT_HOURS while they last, and when all is well again. A server that is switched off cannot
# send anything: HEARTBEAT_URL is asked after every good check, and that service reports when the requests stop.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck disable=SC1091
[ -f "${CHECK_ENV:-${HERE}/check.env}" ] && . "${CHECK_ENV:-${HERE}/check.env}"

APP_URL="${APP_URL:-http://127.0.0.1:4001}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/datacare}"
BACKUP_HOURS="${BACKUP_HOURS:-26}"
DISK_PERCENT="${DISK_PERCENT:-85}"
ERROR_LIMIT="${ERROR_LIMIT:-5}"
CERT_DAYS="${CERT_DAYS:-14}"
REPEAT_HOURS="${REPEAT_HOURS:-6}"
STATE_FILE="${STATE_FILE:-${HERE}/.check-state}"
LOG_COMMAND="${LOG_COMMAND:-docker compose logs --no-log-prefix --since 5m api}"

PROBLEMS=()
problem() { PROBLEMS+=("$1"); }

# One question goes through the web server, the API, the database, the rules that keep the shops apart and the PDF renderer.
curl -fsS --max-time 20 -o /dev/null "${APP_URL}/api/ready" 2> /dev/null ||
  problem "The application does not answer or is not ready (${APP_URL}/api/ready)."

if ERRORS="$(bash -c "${LOG_COMMAND}" 2> /dev/null)"; then
  COUNT="$(grep -cE '"level":(50|60)' <<< "${ERRORS}")"
  [ "${COUNT}" -lt "${ERROR_LIMIT}" ] || problem "The API logged many errors in the last 5 minutes."
else
  problem "The log of the API cannot be read."
fi

if [ -z "$(find "${BACKUP_DIR}" -name 'datacare-*.dump' -mmin "-$((BACKUP_HOURS * 60))" 2> /dev/null | head -1)" ]; then
  problem "No good backup in the last ${BACKUP_HOURS} hours (${BACKUP_DIR})."
fi

for PLACE in / "${BACKUP_DIR}"; do
  USED="$(df -P "${PLACE}" 2> /dev/null | awk 'NR==2 { sub("%", "", $5); print $5 }')"
  [ -z "${USED}" ] || [ "${USED}" -lt "${DISK_PERCENT}" ] || problem "The disk of ${PLACE} is over ${DISK_PERCENT}% full."
done

if [ -n "${PUBLIC_HOST:-}" ]; then
  openssl s_client -connect "${PUBLIC_HOST}:443" -servername "${PUBLIC_HOST}" < /dev/null 2> /dev/null |
    openssl x509 -noout -checkend "$((CERT_DAYS * 86400))" > /dev/null 2>&1 ||
    problem "The certificate of ${PUBLIC_HOST} cannot be read or ends within ${CERT_DAYS} days."
fi

NOW="$(date +%s)"
TEXT="$(printf '%s\n' ${PROBLEMS[@]+"${PROBLEMS[@]}"})"
SENT_AT=0
SENT_TEXT=''
if [ -f "${STATE_FILE}" ]; then
  SENT_AT="$(head -1 "${STATE_FILE}")"
  SENT_TEXT="$(tail -n +2 "${STATE_FILE}")"
fi

MESSAGE=''
if [ "${TEXT}" != "${SENT_TEXT}" ]; then
  MESSAGE="${TEXT:-All is well again.}"
elif [ -n "${TEXT}" ] && [ "$((NOW - SENT_AT))" -ge "$((REPEAT_HOURS * 3600))" ]; then
  MESSAGE="Still: ${TEXT}"
fi

STATUS=0
[ -z "${TEXT}" ] || STATUS=1
echo "$(date '+%F %T') ${TEXT:-ok}"
if [ -n "${MESSAGE}" ]; then
  if [ -z "${ALERT_COMMAND:-}" ]; then
    echo "ALERT_COMMAND is not set in deploy/check.env: nobody was told." >&2
    STATUS=1
  elif printf 'DataCare on %s\n%s\n' "$(hostname)" "${MESSAGE}" | bash -c "${ALERT_COMMAND}" > /dev/null; then
    printf '%s\n%s\n' "${NOW}" "${TEXT}" > "${STATE_FILE}"
  else
    # Not remembered as sent, so the next check tries again.
    echo 'the message could not be sent' >&2
    STATUS=1
  fi
fi
if [ -z "${TEXT}" ] && [ -n "${HEARTBEAT_URL:-}" ]; then
  curl -fsS --max-time 20 -o /dev/null "${HEARTBEAT_URL}" || echo 'the heartbeat was not taken' >&2
fi
exit "${STATUS}"
