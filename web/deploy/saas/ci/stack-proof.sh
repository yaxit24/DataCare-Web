#!/usr/bin/env bash
# The proof of the hosting package on an empty Linux machine with Docker (the CI job `SaaS stack`; runs the same on any
# such machine). From web/deploy/saas:  ci/stack-proof.sh     Leaves the stack up; ./up.sh --test-site --down, or
# `docker compose --env-file .env.test -f compose.yaml down -v`, removes it.
#
# 1. one command: ./up.sh --test-site (throwaway secrets made in the run)
# 2. /ready through the TLS front, with the local CA trusted, and refused without it
# 3. two shops (seeded until the sign-up S2 is in), each signs in by username alone through TLS (APP_MODE=saas, S1)
# 4. the client's address through the front: a forged X-Forwarded-For is braked, a second caller is counted apart
# 5. the backup, encrypted, copied off and marked; the restore drill fetches it back and compares the rows per shop
# 6. the alert check: all well, then the API stopped and the fake transport told
# Prints the times and sizes.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=.env.test
OUT="${PROOF_OUT:-ci-out}"
mkdir -p "${OUT}"
DC=(docker compose --env-file "${ENV_FILE}" -f compose.yaml)
TIMES=()
step() {
  echo
  echo "=== $* ==="
  STEP_T0="$(date +%s)"
  STEP_NAME="$*"
}
done_step() { TIMES+=("$(printf '%-44s %4d s' "${STEP_NAME}" "$(($(date +%s) - STEP_T0))")"); }

step "up (build, migrate, start, healthy)"
./up.sh --test-site
done_step

PORT="$(sed -n 's/^HTTPS_PORT=//p' "${ENV_FILE}" | tail -1)"
BASE="https://localhost:${PORT}"
CA="${OUT}/local-root.crt"

step "TLS front: /ready with the local CA"
"${DC[@]}" cp caddy:/data/caddy/pki/authorities/local/root.crt "${CA}"
for _ in $(seq 1 60); do
  curl -fsS --cacert "${CA}" -o /dev/null "${BASE}/api/ready" && break
  sleep 2
done
curl -fsS --cacert "${CA}" "${BASE}/api/ready"
echo
if curl -fsS -o /dev/null "${BASE}/api/ready" 2> /dev/null; then
  echo "the front was trusted without the local CA" >&2
  exit 1
fi
echo "without the local CA the certificate is refused, as it should be"
done_step

step "two shops (seeded; TODO(S2): by the sign-up)"
SEED_PASSWORD="$(openssl rand -hex 12)"
export SEED_PASSWORD
LOGIN_A="$(ci/seed-shop.sh "${ENV_FILE}" shop-a 'Test Shop A' | tr -d '[:space:]')"
LOGIN_B="$(ci/seed-shop.sh "${ENV_FILE}" shop-b 'Test Shop B' | tr -d '[:space:]')"
[ -n "${LOGIN_A}" ] && [ -n "${LOGIN_B}" ] && [ "${LOGIN_A}" != "${LOGIN_B}" ] || {
  echo "the shops did not get two sign-in names (${LOGIN_A:-none}, ${LOGIN_B:-none})" >&2
  exit 1
}
echo "sign-in names: shop-a ${LOGIN_A}, shop-b ${LOGIN_B}"
done_step

step "sign in by username alone through TLS (saas)"
sign_in() {
  local login="$1" password="$2" jar="$3"
  curl -sS --cacert "${CA}" -c "${jar}" -b "${jar}" -o "${jar}.body" -w '%{http_code}' \
    -H 'Content-Type: application/json' -H "Origin: ${BASE}" \
    --data "{\"loginName\":\"${login}\",\"password\":\"${password}\"}" "${BASE}/api/auth/login"
}
for LOGIN in "${LOGIN_A}" "${LOGIN_B}"; do
  JAR="${OUT}/jar-${LOGIN}"
  CODE="$(sign_in "${LOGIN}" "${SEED_PASSWORD}" "${JAR}")"
  [ "${CODE}" = 200 ] || {
    echo "sign-in of ${LOGIN}: HTTP ${CODE}" >&2
    head -c 400 "${JAR}.body" >&2
    exit 1
  }
  ME="$(curl -sS --cacert "${CA}" -b "${JAR}" -o /dev/null -w '%{http_code}' "${BASE}/api/me")"
  [ "${ME}" = 200 ] || {
    echo "/me after the sign-in of ${LOGIN}: HTTP ${ME}" >&2
    exit 1
  }
  # Netscape cookie file: column 4 is "secure"; the API's cookies are HttpOnly (#HttpOnly_ prefix) and Secure.
  awk -F'\t' '$1 ~ /^#HttpOnly_/ && $4 == "TRUE" && $6 == "access" { ok = 1 } END { exit !ok }' "${JAR}" || {
    echo "no HttpOnly Secure access cookie for ${LOGIN}" >&2
    exit 1
  }
  echo "${LOGIN}: signed in, /me 200"
done
CODE="$(sign_in "${LOGIN_A}" "not-the-password" "${OUT}/jar-wrong")"
[ "${CODE}" = 401 ] || {
  echo "a wrong password answered HTTP ${CODE}" >&2
  exit 1
}
echo "a wrong password is refused (401)"
done_step

step "the client's address through the front"
# The brake on wrong passwords counts per address (and login name). Two things must hold: the API sees the caller's own
# address, not Caddy's or the web container's (else every caller shares one count), and an X-Forwarded-For the caller
# sends does not reach it (else a caller rotates the header and is never braked).
PROBE="xff-probe-$(openssl rand -hex 4)"
attempt() { # [extra curl args...] -> HTTP code of one wrong-password sign-in of PROBE from this machine
  curl -sS --cacert "${CA}" -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -H "Origin: ${BASE}" "$@" \
    --data "{\"loginName\":\"${PROBE}\",\"password\":\"wrong\"}" "${BASE}/api/auth/login"
}
CODES=''
for i in $(seq 1 12); do CODES="${CODES} $(attempt -H "X-Forwarded-For: 198.51.100.${i}, 203.0.113.${i}" -H "X-Real-IP: 192.0.2.${i}")"; done
echo "12 wrong passwords, each with another forged X-Forwarded-For:${CODES}"
case "${CODES}" in
  *429*) echo "braked: the forged header did not get through" ;;
  *)
    echo "a rotating forged X-Forwarded-For escaped the brake" >&2
    exit 1
    ;;
esac
# This machine is braked now for PROBE. A second caller with its own address (the backup container, inside the stack, going
# through the same front) must have its own count: were the API to see Caddy's or the web's address, it would be braked too.
PROJECT_NET="$(sed -n 's/^COMPOSE_PROJECT_NAME=//p' "${ENV_FILE}" | tail -1)_saas"
addr() { docker inspect -f "{{(index .NetworkSettings.Networks \"${PROJECT_NET}\").IPAddress}}" "$("${DC[@]}" ps -q "$1")"; }
echo "addresses: caddy $(addr caddy), web $(addr web), second caller (backup) $(addr backup); this machine reaches the front through the Docker host"
SECOND="$("${DC[@]}" exec -T backup sh -c 'cat > /tmp/ca.crt && curl -sS --cacert /tmp/ca.crt --resolve "localhost:443:$(getent hosts caddy | cut -d" " -f1)" \
  -o /dev/null -w "%{http_code}" -H "Content-Type: application/json" -H "Origin: https://localhost" \
  --data "{\"loginName\":\"'"${PROBE}"'\",\"password\":\"wrong\"}" https://localhost/api/auth/login' < "${CA}")"
echo "the second caller, same login name: ${SECOND}"
[ "${SECOND}" = 401 ] || {
  echo "the second caller was braked with the first (HTTP ${SECOND}): the API does not see the caller's own address" >&2
  exit 1
}
[ "$(attempt)" = 429 ] || {
  echo "the first caller is no longer braked" >&2
  exit 1
}
echo "the API counts per caller: this machine braked, the second caller not"
done_step

step "backup (encrypted, copied off, marked)"
"${DC[@]}" exec -T backup /deploy/backup.sh
# The copy's own mark, which the alert check reads (a production server has no offsite folder).
"${DC[@]}" exec -T backup sh -c 'test "$(( $(date -u +%s) - $(cat /backups/.last-copy) ))" -lt 300' || {
  echo "no fresh copy mark after the backup" >&2
  exit 1
}
done_step

step "restore drill (scratch database, rows per shop)"
"${DC[@]}" exec -T backup /deploy/restore-drill.sh | tee "${OUT}/drill.txt"
if ! grep -q 'shop-a' "${OUT}/drill.txt" || ! grep -q 'shop-b' "${OUT}/drill.txt"; then
  echo "the drill did not count both shops" >&2
  exit 1
fi
done_step

step "alert check (well, then the API stopped)"
# From inside the stack, the name localhost is sent to the front (its certificate is for SITE_ADDRESS=localhost).
"${DC[@]}" exec -T -e "FRONT_URL=https://localhost/api/ready" -e FRONT_CA=/tmp/ca.crt backup \
  sh -c 'cat > /tmp/ca.crt && FRONT_RESOLVE="localhost:443:$(getent hosts caddy | cut -d" " -f1)" /deploy/alert-check.sh' \
  < "${CA}" || {
  echo "the alert check is not green on a healthy stack" >&2
  exit 1
}
# Only what the fake transport receives from here on counts (the check at the container's start may have alerted too).
SEEN="$("${DC[@]}" exec -T backup sh -c 'cat /backups/alerts.fake.log 2>/dev/null | wc -l')"
"${DC[@]}" stop api
if "${DC[@]}" exec -T backup /deploy/alert-check.sh; then
  echo "the alert check stayed green with the API stopped" >&2
  exit 1
fi
"${DC[@]}" exec -T backup tail -n "+$((SEEN + 1))" /backups/alerts.fake.log | tee "${OUT}/alerts.txt"
grep -q 'not ready' "${OUT}/alerts.txt" || {
  echo "the fake transport got no alert" >&2
  exit 1
}
"${DC[@]}" start api
done_step

echo
echo "=== times ==="
printf '  %s\n' "${TIMES[@]}"
echo "=== sizes ==="
"${DC[@]}" exec -T postgres psql -X -A -t -U datacare -d datacare \
  -c "SELECT 'database ' || pg_size_pretty(pg_database_size('datacare'))"
"${DC[@]}" exec -T backup sh -c 'ls -l /backups/*.dump.* /offsite/*.dump.* 2>/dev/null; du -sh /backups /offsite'
docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep datacare-saas || true
