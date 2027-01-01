#!/usr/bin/env bash
# The health and alert check (RUNBOOK.md "Health and alerts"). The scheduler of the backup container runs it every
# ALERT_EVERY_MINUTES; by hand: docker compose exec backup /deploy/alert-check.sh
#
# Checks: the API is ready (database, a role bound by row security, every shop table forced, the PDF renderer), the front
# answers over TLS, the last good backup and its copy off the server are younger than BACKUP_MAX_AGE_HOURS, and no disk is
# fuller than DISK_PERCENT. Prints one line, exits 0 when all is well and 1 when not.
#
# The alert transport is a port: ALERT_COMMAND gets the message on its standard input (mail, a webhook, a pager). Unset,
# the FAKE transport writes the message to ALERT_FAKE_FILE, which is what the test site and the CI job read. A message is
# sent when the problems change, and again every REPEAT_HOURS while they last.
set -uo pipefail
LOG_TAG=alert
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

READY_URL="${READY_URL:-http://api:4000/ready}"
FRONT_URL="${FRONT_URL:-}"
FRONT_CA="${FRONT_CA:-}"
# host:port:address, when the front must be reached at another address than its name resolves to (curl --resolve).
FRONT_RESOLVE="${FRONT_RESOLVE:-}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_MAX_AGE_HOURS="${BACKUP_MAX_AGE_HOURS:-8}"
DISK_PERCENT="${DISK_PERCENT:-85}"
DISK_PATHS="${DISK_PATHS:-/ ${BACKUP_DIR}}"
REPEAT_HOURS="${REPEAT_HOURS:-6}"
STATE_FILE="${STATE_FILE:-${BACKUP_DIR}/.alert-state}"
ALERT_FAKE_FILE="${ALERT_FAKE_FILE:-${BACKUP_DIR}/alerts.fake.log}"

PROBLEMS=()
problem() { PROBLEMS+=("$1"); }

curl -fsS --max-time 20 -o /dev/null "${READY_URL}" 2> /dev/null || problem "the API is not ready (${READY_URL})"

if [ -n "${FRONT_URL}" ]; then
  CA_ARGS=()
  [ -z "${FRONT_CA}" ] || CA_ARGS+=(--cacert "${FRONT_CA}")
  [ -z "${FRONT_RESOLVE}" ] || CA_ARGS+=(--resolve "${FRONT_RESOLVE}")
  curl -fsS --max-time 20 -o /dev/null ${CA_ARGS[@]+"${CA_ARGS[@]}"} "${FRONT_URL}" 2> /dev/null ||
    problem "the TLS front does not answer or its certificate is not trusted (${FRONT_URL})"
fi

MAX_MIN="$((BACKUP_MAX_AGE_HOURS * 60))"
if [ -z "$(find "${BACKUP_DIR}" -maxdepth 1 -name "datacare-*.dump.$(cipher_suffix)" -mmin "-${MAX_MIN}" 2> /dev/null | head -1)" ]; then
  problem "no backup younger than ${BACKUP_MAX_AGE_HOURS} hours on this server (${BACKUP_DIR})"
fi
# The copy off the server is judged by its own mark, written by backup.sh only after BACKUP_COPY_COMMAND succeeded: a
# production server has no folder of the far copy to look into.
LAST_COPY="$(head -1 "${BACKUP_DIR}/.last-copy" 2> /dev/null || echo 0)"
[[ "${LAST_COPY}" =~ ^[0-9]+$ ]] || LAST_COPY=0
if [ "$(($(date -u +%s) - LAST_COPY))" -ge "$((MAX_MIN * 60))" ]; then
  problem "no copy off the server in the last ${BACKUP_MAX_AGE_HOURS} hours (${BACKUP_DIR}/.last-copy)"
fi

for PLACE in ${DISK_PATHS}; do
  USED="$(df -P "${PLACE}" 2> /dev/null | awk 'NR == 2 { sub("%", "", $5); print $5 }')"
  [ -z "${USED}" ] || [ "${USED}" -lt "${DISK_PERCENT}" ] || problem "the disk of ${PLACE} is ${USED}% full (limit ${DISK_PERCENT}%)"
done

TEXT="$(printf '%s\n' ${PROBLEMS[@]+"${PROBLEMS[@]}"})"
NOW="$(date +%s)"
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

send() {
  if [ -n "${ALERT_COMMAND:-}" ]; then
    bash -c "${ALERT_COMMAND}"
  else
    { printf -- '--- %s\n' "$(date -u '+%F %TZ')"; cat; } >> "${ALERT_FAKE_FILE}"
  fi
}

STATUS=0
[ -z "${TEXT}" ] || STATUS=1
log "$(date -u '+%F %TZ') $(printf '%s' "${TEXT:-ok}" | tr '\n' ';')"
if [ -n "${MESSAGE}" ]; then
  if printf 'DataCare SaaS on %s\n%s\n' "$(hostname)" "${MESSAGE}" | send; then
    printf '%s\n%s\n' "${NOW}" "${TEXT}" > "${STATE_FILE}" 2> /dev/null || true
  else
    echo '[alert] the message could not be sent; the next check tries again' >&2
    STATUS=1
  fi
fi
exit "${STATUS}"
