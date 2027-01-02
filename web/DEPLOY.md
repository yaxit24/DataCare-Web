# Deploy — DataCareNext Web (Docker Compose)

Right-sized single-host deployment (ADR-0002): **PostgreSQL + API + Web** on one Docker
network, built from the pnpm + turbo monorepo.

| Service    | Image source         | Port (host:container) | Notes                                                     |
| ---------- | -------------------- | --------------------- | --------------------------------------------------------- |
| `postgres` | `postgres:16-alpine` | `127.0.0.1:5433:5432` | healthcheck + `pgdata` volume                             |
| `api`      | `Dockerfile.api`     | `127.0.0.1:4000:4000` | Fastify, `/health` liveness + `/ready` security readiness |
| `web`      | `Dockerfile.web`     | `4001:4001`           | `@datacare/web` (Next.js 15)                              |

The web app proxies `/api/:path*` → `http://api:4000` (same-origin, so the httpOnly auth
cookies work). That origin is **baked into the web image at build time** (see _Web ↔ API_ below).

---

## 1. Prerequisites

- Docker Engine + Docker Compose v2 (`docker compose version`).
- This repo checked out; run all commands from `web/` (the directory holding `docker-compose.yml`).

## 2. Configure environment

```bash
cp .env.example .env
# edit .env and set, at minimum:
#   POSTGRES_PASSWORD   – Postgres superuser password
#   APP_DB_PASSWORD     – app_user (runtime) password
#   JWT_SECRET          – long random string:  openssl rand -hex 48
#   APP_TENANT_ID       – the migrated customer's tenant_id (1–24 safe characters)
#   APP_MODE            – optional, default single (this one shop). saas = many shops in one database, found by the
#                         username alone; APP_TENANT_ID and APP_EDITION then have no effect
#   APP_EDITION         – optional desktop edition, default L (Lite, D33); APP_EDITION_BETA=1 opens the
#                         higher editions' screens as labelled Beta for internal use (N171)
```

`docker-compose.yml` reads `.env` automatically. The DB/JWT vars are marked required and
compose will refuse to start until they are set. Integration creds (GSP / WhatsApp / SMS)
can stay blank — the API falls back to built-in Fake/no-op senders until they are filled.

## 3. Build the images

```bash
docker compose build
```

## 4. First-run database bootstrap

The runtime API connects as the non-superuser **`app_user`** so Postgres Row-Level Security
is enforced. Schema DDL, RLS policies and the `app_user` role must be created first, using the
**superuser** role. Do this once on a fresh volume (and after any new Prisma migration).

```bash
# 4a. Start only the database and wait for it to become healthy.
docker compose up -d postgres
docker compose ps                       # wait until postgres is "healthy"

# 4b. Apply Prisma migrations as the OWNER/superuser (override DATABASE_URL for this one-off).
#     Uses the prisma CLI already present in the api image; no pnpm needed.
docker compose run --rm --workdir /repo/packages/db \
  -e DATABASE_URL="postgresql://datacare:<POSTGRES_PASSWORD>@postgres:5432/datacare?schema=public" \
  api ./node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma

# 4c. Reapply the repeatable RLS safety script, then create/configure app_user with the
#     exact runtime password. setup_roles.sql rejects missing or short values.
docker compose exec -T postgres \
  psql -U datacare -d datacare -v ON_ERROR_STOP=1 -f - \
  < packages/db/prisma/rls.sql

export APP_DB_PASSWORD='<same value configured in .env>'
docker compose exec -T postgres \
  psql -U datacare -d datacare -v ON_ERROR_STOP=1 \
  -v app_password="$APP_DB_PASSWORD" -f - \
  < packages/db/setup_roles.sql

# 4d. Prove the actual app_user is non-bypass, every tenant table has ENABLE+FORCE RLS,
#     and tenant A/B reads and writes are isolated. All probe rows are rolled back.
docker compose exec -T postgres env PGPASSWORD="$APP_DB_PASSWORD" \
  psql -U app_user -d datacare -v ON_ERROR_STOP=1 -f - \
  < packages/db/test/verify_runtime.sql
```

> **`prisma migrate deploy` is mandatory, including for throwaway environments.** Do not replace step 4b
> with `prisma db push`: `db push` creates Prisma tables but does not execute committed raw-SQL migration
> assets such as `datacare_advance_owned_sequence`, so step 4c would fail closed and logical-restore
> sequence safety would be absent. Use a disposable database with the normal migration chain instead.

> If you ran `docker compose up -d` (all services) before bootstrapping, the `api` container
> will crash-loop until `app_user` exists — that is expected; it recovers automatically once
> step 4 completes (`restart: unless-stopped`).

## 5. Start the stack

```bash
docker compose up -d
docker compose ps          # api + web should report "healthy"
```

- Web UI: http://localhost:4001
- API liveness: http://localhost:4000/health — process-only status, suitable for diagnostics.
- API readiness: http://localhost:4000/ready — HTTP 200 only when the database is reachable,
  the current role is neither superuser nor `BYPASSRLS`, and every tenant table has
  ENABLE+FORCE RLS. Compose uses this probe before starting the web tier. It answers `{"ready":true|false}`;
  which part failed is in the API log and, for an administrator, in `GET /ops/invariants` (`readiness`).

## 6. Seeding & data import

- **Demo seed** (a demo company + `admin` login) runs automatically **only when
  `NODE_ENV != production`** — so it is off in this stack by design. To create a demo
  environment, run the API with `NODE_ENV=development` (and `SEED_DEMO=1`).
- **Real customer data** is loaded per tenant via the migration/ETL flow (SQL Server →
  Postgres) described in `docs/runbooks/migration.md`. Each customer is one `tenant_id`;
  every row carries it and RLS isolates it. Run the ETL against the same Postgres instance
  (host port `5433`) using the **superuser** connection, then re-run the parity sign-off
  before go-live.

## 7. Web ↔ API origin (build-time!)

`apps/web/next.config.mjs` serializes the `/api` rewrite destination into
`.next/routes-manifest.json` **at build time**. `docker-compose.yml` therefore passes
`API_ORIGIN=http://api:4000` as a **build arg** to `Dockerfile.web` (and again as a runtime
env as a safety net). If you deploy the web image somewhere the API is not reachable at
`http://api:4000`, **rebuild** the web image with the correct `API_ORIGIN`:

```bash
docker compose build --build-arg API_ORIGIN=https://api.example.com web
```

## 8. HTTPS / reverse proxy

Terminate TLS at a reverse proxy (nginx or Caddy) in front of the `web` service; proxy
public 443 → `web:4001`. The API stays private: both compose files publish its port on this host's loopback address
only. `API_BIND` selects another address, for a web app on a second machine; use a private one.

**Secure cookies.** With `NODE_ENV=production`, the API itself sets authentication cookies
`HttpOnly`, `SameSite=Strict`, and `Secure`; startup also rejects missing/default JWT secrets.
The reverse proxy must terminate TLS and preserve `X-Forwarded-Proto`, but it does not need to
rewrite cookie attributes. Development keeps `Secure` off so the local HTTP harness remains usable.

nginx:

```nginx
server {
  listen 443 ssl;
  server_name app.example.com;
  # ssl_certificate / ssl_certificate_key ...

  location / {
    proxy_pass         http://127.0.0.1:4001;
    proxy_set_header   Host $host;
    proxy_set_header   X-Forwarded-Proto $scheme;   # tells upstreams the edge is HTTPS
    proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

Caddy (auto-HTTPS):

```caddy
app.example.com {
    reverse_proxy 127.0.0.1:4001 {
        header_up X-Forwarded-Proto {scheme}
    }
}
```

**`TRUSTED_PROXIES`** (web service, default empty): the web takes the caller's address from its own connection. With a
TLS proxy in front, set it to that proxy's address as the web container sees it (a comma list of addresses or ranges;
for a proxy on the same host, the Docker network's gateway, `172.31.250.1`), so the web takes the caller's address from
the proxy's `X-Forwarded-For`.

## 9. Backups

Two kinds, for two kinds of loss:

- **A shop spoiled its own data:** its administrator downloads and restores the company in the app (Company → Data
  Backup, `docs/handbook/web/data-backup.md`). The other shops are not touched.
- **The server or its disk is lost:** the nightly file of the whole database, below.

```bash
# nightly at 01:00, on the host; the files go to /var/backups/datacare, 14 days are kept
0 1 * * *  cd /path/to/web && deploy/backup.sh >> /var/log/datacare-backup.log 2>&1
```

A file gets its name only after it was read back to its end, old files go only after a good new one, and a failure ends
with a status other than 0. **Copy the folder to another place every night**: a backup on the lost server is lost with
it. The files hold every shop's data and password hashes, so keep them encrypted there and let nobody else read them.

Recovery on a new server, after steps 1 to 3 (with the same `.env`; steps 4b to 4d are part of the file and the script):

```bash
docker compose up -d postgres
APP_DB_PASSWORD='<same value configured in .env>' deploy/restore.sh /var/backups/datacare/datacare-<time>.dump
docker compose up -d
```

`restore.sh` refuses a database that already has tables, writes everything in one transaction, creates `app_user`, which
no dump contains, and lets `app_user` prove that one shop cannot see another. To go back to an older file on the same
server, first make a new backup, then stop the stack and start it on a new, empty `pgdata` volume; keep the old volume
until the shops have looked at their last vouchers.

The full-year test does both recoveries on a whole year of a busy shop and compares every row
(`docs/handbook/web/data-backup.md`, "Recovery drill"). Run it before a release that changes the database.

## 10. Operations

**Monitoring.** `deploy/check.sh` asks every 5 minutes whether the web server, the API, the database, the separation of the
shops and the PDF renderer work, and looks at the API's error log, the age of the last backup, the disk and the
certificate. It tells a person when a problem starts, every 6 hours while it lasts, and when it is over.

```bash
cp deploy/check.env.example deploy/check.env && chmod 600 deploy/check.env   # say how a message is sent
*/5 * * * *  cd /path/to/web && deploy/check.sh >> /var/log/datacare-check.log 2>&1
```

Set `HEARTBEAT_URL` too: a server that is off cannot report itself. Try it once by stopping the API
(`docker compose stop api`) and waiting for the message.

```bash
docker compose logs -f api          # tail API logs
docker compose logs -f web          # tail web logs
docker compose restart api          # restart a service
docker compose pull && docker compose up -d   # if using a registry

# upgrade after code changes:
docker compose build && docker compose up -d
# after a NEW prisma migration is added, re-run step 4b (migrate deploy).
```

**Data Refresh, for us only.** The desktop's Data Refresh is not a screen of the web (owner decision, 2 Jan 2027): a voucher
saves whole or not at all, and the updates mend old rows themselves. Its checks and repairs stay as a command on the
server, one shop and company at a time, with the same preview, the same record of the run (`data_repair_run`) and the same
undo. No route reaches it from the network.

```bash
docker compose exec api node dist/data-refresh.js list
# check: every operation of the former screen (or one with --area); exit 2 when something is found
docker compose exec api node dist/data-refresh.js check --tenant <shop> --company 01 [--location 01] [--year 2026-2027]
# apply one operation: a reason, the login's own password (environment only), a backup checksum of the last 24 hours
# (GET /backup shows it), and --yes for a repair that rewrites postings
docker compose exec -e DATACARE_OPERATOR_PASSWORD api node dist/data-refresh.js apply --tenant <shop> --company 01 \
  --area data-refresh-remarks --user <login> --reason "remarks of vouchers saved before 2 Jan 2027" --backup <checksum> --yes
docker compose exec api node dist/data-refresh.js runs --tenant <shop> --company 01
docker compose exec -e DATACARE_OPERATOR_PASSWORD api node dist/data-refresh.js undo --tenant <shop> --company 01 \
  --run <id> --user <login> --reason "why" --backup <checksum> --yes
```

The location defaults to the company's only one and the year to its latest. Operations and what they repair:
`docs/handbook/web/data-refresh.md`.

Who may `apply` and `undo`. The command asks for a login of the shop (`--user`) and that login's own password
(`DATACARE_OPERATOR_PASSWORD`), as the screen did. With `APP_MODE=single` (one shop on its own server) that is the shop's
administrator and works as now. With `APP_MODE=saas` it is **not yet usable as is**: the service never knows a shop's
passwords, and setting a new one for a repair would lock the owner out. `check` and `runs` read only and work in both. The
plan for later: in saas the authority is an operator of our console (`platform.operator`, #810), who signs in there and is
recorded by name in `data_repair_run`; until then, no repair is applied to a saas shop.

## 11. Assumptions & notes

- **This `docker-compose.yml` replaces the previous dev-only compose** (which ran Postgres +
  Redis). **Redis is omitted** because the API reads no `REDIS_URL` today; re-add it when a
  queue/cache is actually wired.
- Postgres keeps the established **host port `5433`** (prior dev convention; container was
  `web-postgres-1`). Internal service-to-service traffic uses container port `5432`.
- The API listens on **4000** and the web on **4001**, matching `next.config.mjs`'s default
  API origin and the `@datacare/web` `start` script (`node server.mjs -p 4001`, which runs `next start`).
- **`/health` is liveness-only.** The Compose healthcheck and deployment readiness gate use
  **`/ready`**, which is wired by the API and must return HTTP 200 before the web tier starts. It verifies
  database connectivity, a non-superuser/non-`BYPASSRLS` runtime role, complete ENABLE+FORCE RLS coverage,
  and renderer availability; do not replace it with the weaker `/health` probe.
- Images are built from the full workspace and **do not prune dev dependencies**, which keeps
  pnpm's symlinked `node_modules` (and the generated Prisma client) intact — a deliberate
  simplicity/correctness trade-off for a right-sized deploy.
- No app source was modified to produce these files.

## 12. Many shops (`APP_MODE=saas`)

The hosting package for many shops in one database is `deploy/saas/` (its [RUNBOOK](deploy/saas/RUNBOOK.md)): a TLS
front (Caddy; a local CA for the test site, ACME for production), the migration step as services of its own, a
`pg_dump` every six hours (missed times caught up) encrypted and copied off the server, the restore drill by script, the health and alert checks, and a separate
test site. One command on an empty Linux machine: `deploy/saas/up.sh --test-site`. The CI workflow `SaaS stack` proves
it in Docker. This file's single-shop stack is unchanged.
