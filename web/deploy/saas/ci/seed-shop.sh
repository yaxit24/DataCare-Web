#!/usr/bin/env bash
# Test site only (the CI job `SaaS stack`): makes a shop until the sign-up (S2) is in.
#   ci/seed-shop.sh <env-file> <tenant> <shop name>
# 1. the shop's books and its user admin, through the demo seed, as app_user (seed-shop.mjs);
# 2. the shop's row in platform.shop, as the owner. Its trigger takes the shop's users into platform.login; a name another
#    shop has already gets a free one (app.login_clash=rename), as when a single installation moves in.
# Prints the sign-in name of the shop's admin. The password is SEED_PASSWORD from the environment.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="$1"
TENANT="$2"
SHOP_NAME="$3"
: "${SEED_PASSWORD:?set SEED_PASSWORD}"
[[ "${TENANT}" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$ ]] || {
  echo "bad tenant" >&2
  exit 1
}
DC=(docker compose --env-file "${ENV_FILE}" -f compose.yaml)
APP_DB_PASSWORD="$(sed -n 's/^APP_DB_PASSWORD=//p' "${ENV_FILE}" | tail -1)"

"${DC[@]}" run --rm -T --no-deps -w /repo/apps/api \
  -e NODE_ENV=development \
  -e "DATABASE_URL=postgresql://app_user:${APP_DB_PASSWORD}@postgres:5432/datacare?schema=public" \
  -e "SEED_TENANT=${TENANT}" -e SEED_PASSWORD \
  api node --input-type=module < ci/seed-shop.mjs >&2

"${DC[@]}" exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U datacare -d datacare \
  -v tenant="${TENANT}" -v shop="${SHOP_NAME}" > /dev/null <<'SQL'
BEGIN;
SET LOCAL app.login_clash = 'rename';
INSERT INTO platform.shop (tenant_id, shop_name, status) VALUES (:'tenant', :'shop', 'active')
ON CONFLICT (tenant_id) DO NOTHING;
COMMIT;
SQL

"${DC[@]}" exec -T postgres psql -X -A -t -v ON_ERROR_STOP=1 -U datacare -d datacare -v tenant="${TENANT}" <<'SQL'
SELECT login FROM platform.login WHERE tenant_id = :'tenant' AND upper(login_name) = 'ADMIN' AND released_at IS NULL;
SQL
