#!/usr/bin/env bash
# The one command (RUNBOOK.md "Start"). On an empty Linux machine with Docker, from this folder:
#
#   ./up.sh --test-site   the test site: throwaway secrets made here if absent (.env.test, secrets/test-backup.key),
#                         Caddy's local CA, HTTPS on port 8443, project datacare-saas-test
#   ./up.sh               production: reads .env (copied from .env.example and filled by hand) and the backup key file;
#                         refuses to make any secret itself
#   ./up.sh --down        stops the stack and keeps its volumes (add --test-site for the test site)
#
# Steps: build the images, start the database, run the migration step on its own (migrate, then migrate-roles; a failure
# stops here and the running API, if any, is not touched), then start everything and wait until each service is healthy.
set -euo pipefail
cd "$(dirname "$0")"

TEST_SITE=0
DOWN=0
for ARG in "$@"; do
  case "${ARG}" in
    --test-site) TEST_SITE=1 ;;
    --down) DOWN=1 ;;
    *)
      echo "usage: ./up.sh [--test-site] [--down]" >&2
      exit 2
      ;;
  esac
done

rand() { openssl rand -hex "$1"; }

if [ "${TEST_SITE}" = 1 ]; then
  ENV_FILE=.env.test
  KEY_FILE=secrets/test-backup.key
  umask 077
  mkdir -p secrets
  if [ ! -f "${ENV_FILE}" ]; then
    echo "[up] test site: making throwaway secrets in ${ENV_FILE}"
    {
      echo "# Made by ./up.sh --test-site on $(date -u +%F). Throwaway values for the test site only."
      echo "POSTGRES_PASSWORD=$(rand 24)"
      echo "APP_DB_PASSWORD=$(rand 24)"
      echo "PLATFORM_DB_PASSWORD=$(rand 24)"
      echo "JWT_SECRET=$(rand 48)"
      echo "BACKUP_KEY_PATH=./${KEY_FILE}"
      echo "SITE_ADDRESS=localhost"
      echo "CADDY_TLS=internal"
      echo "HTTP_PORT=${HTTP_PORT:-8080}"
      echo "HTTPS_PORT=${HTTPS_PORT:-8443}"
      echo "COMPOSE_PROJECT_NAME=datacare-saas-test"
      echo "SAAS_SUBNET_PREFIX=172.31.253"
      echo "SIGNUP_MODE=${SIGNUP_MODE:-closed}"
    } > "${ENV_FILE}"
  fi
  [ -f "${KEY_FILE}" ] || rand 32 > "${KEY_FILE}"
else
  ENV_FILE=.env
  [ -f "${ENV_FILE}" ] || {
    echo "[up] no .env: copy .env.example to .env and fill it in (production never gets generated secrets)" >&2
    exit 1
  }
  KEY_FILE="$(sed -n 's/^BACKUP_KEY_PATH=//p' "${ENV_FILE}" | tail -1)"
  KEY_FILE="${KEY_FILE:-./secrets/backup.key}"
  [ -s "${KEY_FILE}" ] || {
    echo "[up] no backup key at ${KEY_FILE} (BACKUP_KEY_PATH); see RUNBOOK.md \"Backup\"" >&2
    exit 1
  }
fi
# The secret file is bind-mounted as it is: the backup container's user must read it. The folder stays private.
chmod 700 "$(dirname "${KEY_FILE}")"
chmod 644 "${KEY_FILE}"

DC=(docker compose --env-file "${ENV_FILE}" -f compose.yaml)

if [ "${DOWN}" = 1 ]; then
  "${DC[@]}" down
  exit 0
fi

T0="$(date +%s)"
echo "[up] build"
"${DC[@]}" build
echo "[up] database"
"${DC[@]}" up -d --wait postgres
echo "[up] migration step"
"${DC[@]}" run --rm migrate
"${DC[@]}" run --rm migrate-roles
echo "[up] start and wait for health"
"${DC[@]}" up -d --wait --wait-timeout "${WAIT_TIMEOUT:-600}"
"${DC[@]}" ps
echo "[up] ready in $(($(date +%s) - T0)) s: https://$(sed -n 's/^SITE_ADDRESS=//p' "${ENV_FILE}" | tail -1):$(sed -n 's/^HTTPS_PORT=//p' "${ENV_FILE}" | tail -1)/"
