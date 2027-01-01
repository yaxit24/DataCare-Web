# Runbook: the SaaS hosting package

`web/deploy/saas` runs DataCare with `APP_MODE=saas`: many shops in one PostgreSQL database, kept apart by forced row
security, behind a TLS front. The single-shop stack (`web/docker-compose.yml`, `web/DEPLOY.md`) stays as it is; nothing
here changes a figure, a posting or a screen of a single installation.

| Service         | What it does                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `postgres`      | PostgreSQL 16, volume `pgdata`; no published port                                                      |
| `migrate`       | one-shot: `prisma migrate deploy` as the owner, then exits                                             |
| `migrate-roles` | one-shot: `rls.sql`, the roles `app_user` and `platform_user`, `verify_runtime.sql`, then exits        |
| `api`           | the API as `app_user`, `APP_MODE=saas`; starts only after both migration services succeeded            |
| `web`           | the web app, `APP_MODE=saas` and `SIGNUP_MODE` (its sign-in and public pages read them per request)    |
| `caddy`         | the TLS front, the only published ports (80, 443); a local CA for the test site, ACME for production   |
| `backup`        | the nightly encrypted dump copied off the server, and the alert check every 5 minutes (`scheduler.sh`) |

## Start

On an empty Linux machine with Docker Engine and Compose v2, from `web/deploy/saas`:

```bash
./up.sh --test-site   # the test site: throwaway secrets, local CA, https://localhost:8443/
./up.sh               # production: needs .env and the backup key file (below)
```

`up.sh` builds the images, starts the database, runs the migration step on its own (a failure stops there), then starts
everything and waits until every service is healthy. The test site makes its secrets itself, once, in `.env.test` and
`secrets/test-backup.key` (both git-ignored). Production never gets a generated secret: copy `.env.example` to `.env`,
fill it in (`openssl rand -hex 32` for each password, letters and digits only), and put the backup key in the file that
`BACKUP_KEY_PATH` names.

To trust the test site's certificate from the machine that runs it:

```bash
docker compose --env-file .env.test -f compose.yaml cp caddy:/data/caddy/pki/authorities/local/root.crt local-root.crt
curl --cacert local-root.crt https://localhost:8443/api/ready
```

## Stop

```bash
./up.sh --down                 # production; volumes stay
./up.sh --test-site --down     # the test site
docker compose --env-file .env.test -f compose.yaml down -v   # the test site with its volumes: everything is gone
```

Never run `down -v` on production: `pgdata` is the database.

## Upgrade

1. Make a backup and check it: `docker compose exec backup /deploy/backup.sh`.
2. `git pull`, then `./up.sh`. The migration step runs before the new API starts: `prisma migrate deploy` (never
   `db push`), then `rls.sql`, the roles and the proof of the separation of the shops. If it fails, the old API is still
   running and nothing new starts; read `docker compose logs migrate migrate-roles`, fix, run `./up.sh` again.
3. A migration is not undone by starting the old image. To go back: restore the backup of step 1 into a new database
   (below) and start the old version on it.

## Backup

Two kinds, for two kinds of loss:

- **A shop spoiled its own data:** its administrator downloads and restores the company in the app (Company → Data
  Backup, `docs/handbook/web/data-backup.md`). The other shops are not touched.
- **The server or its disk is lost:** the nightly file of the whole database, below.

At `BACKUP_AT` (UTC) `backup.sh` streams `pg_dump` into the cipher, so the dump never lies on the disk unencrypted; reads
the file back through `pg_restore` to its end; only then gives it its name and a `.sha256`; copies both off the server
with `BACKUP_COPY_COMMAND`; and deletes local files older than `RETENTION_DAYS`. It prints the times and the sizes.

- **The cipher** is `gpg --symmetric` (AES256) by default, or `openssl` (`BACKUP_CIPHER`). The key goes in through a file
  descriptor, never on a command line.
- **The key** is never in git, in `.env` or in a log. `.env` holds only its NAME: `BACKUP_KEY_PATH`, the file compose
  mounts as the secret `backup_key`. The scripts also take `BACKUP_KEY_VAR`, the name of an environment variable that
  holds it, for a secret store that injects variables. Keep the key's folder private (`chmod 700`); the file itself must
  be readable by the backup container's user.
- **Off the server:** with `BACKUP_COPY_COMMAND` empty, files go to the `offsite` volume, which is on the same server:
  right for the test site only. Production sets a command (placeholders for rclone, S3 and rsync are in `.env.example`;
  the tool and its credentials are added to `Dockerfile.tools` and as secrets). The target keeps its own retention.
- **Keep a second copy of the key** away from the server, where the owner can reach it without the server: a password
  manager, or a printed copy in a safe.

### If the key is lost

Every encrypted backup made with it is unreadable, by us and by anybody: that is what the encryption is for. Nothing
can bring it back. While the server still runs, nothing is lost yet: make a new key, put it in the key file, run
`backup.sh` at once, and keep the new key in both places. If the server is lost too, the shops' data since their last
own company backup (Data Backup) is lost. Each shop can still restore its own company backup file, made in the app, on a
new server.

## Restore drill

```bash
docker compose exec backup /deploy/restore-drill.sh
```

It takes the newest dump from the off-server copy (`DRILL_SOURCE`, default the `offsite` volume), checks its
`.sha256`, proves that the file is no plain dump and that a wrong key cannot open it, restores it into the scratch
database `datacare_drill` on the same server (the live database is only read), lets `app_user` run
`verify_runtime.sql` there, and compares the rows of every shop in every table (and the shop's own rows in the schema
`platform`) with the live database. It drops the scratch database at the end (`DRILL_KEEP=1` keeps it). The name of the
scratch database must contain `drill`, and may not be the live one. On a live server shops keep writing after the
backup: `DRILL_ALLOW_NEWER=1` accepts more rows live than in the file, never fewer. Run it once a month and after every
upgrade.

**A real recovery** on a new server, with the same `.env` and key, from `web/deploy/saas`:

```bash
docker compose -f compose.yaml up -d --wait postgres          # the empty database only, no migration yet
gpg --decrypt --output /root/restore.dump datacare-<time>.dump.gpg   # asks for the key; a private folder
PG_EXEC="docker compose -f compose.yaml exec -T postgres" APP_DB_PASSWORD='<as in .env>' ../restore.sh /root/restore.dump
shred -u /root/restore.dump
./up.sh                                                          # migration step, roles, proof, then the stack
```

`../restore.sh` (`web/deploy/restore.sh`) refuses a database that has tables and restores in one transaction. Then let
each shop look at its last voucher.

## Health and alerts

`/ready` of the API answers 200 only when the database answers, the role is bound by row security, every shop table is
forced and the PDF renderer works; the compose health checks use it. `alert-check.sh` runs every `ALERT_EVERY_MINUTES`
in the backup container and checks `/ready`, the TLS front (`FRONT_URL`, `FRONT_CA`), the age of the newest backup
locally and off the server (`BACKUP_MAX_AGE_HOURS`, default 26) and the disks (`DISK_PERCENT`, default 85). It exits 1
on a problem and sends a message when the problems change, again every 6 hours while they last, and when all is well.
`ALERT_COMMAND` is the transport (mail, a webhook); empty, the fake transport writes to `/backups/alerts.fake.log`. A
server that is off sends nothing: add an outside heartbeat as `web/DEPLOY.md` §10 describes.

## The test site and production

|                 | Test site (`./up.sh --test-site`)         | Production (`./up.sh`)                               |
| --------------- | ----------------------------------------- | ---------------------------------------------------- |
| Secrets         | throwaway, made by `up.sh`                | `.env` and the key file, by hand                     |
| Certificate     | Caddy's local CA (`CADDY_TLS=internal`)   | ACME: `SITE_ADDRESS` a real name, `CADDY_TLS` e-mail |
| Ports           | 8080 and 8443                             | 80 and 443                                           |
| Off-server copy | the `offsite` volume (same server)        | `BACKUP_COPY_COMMAND` to another place               |
| Alerts          | the fake transport                        | `ALERT_COMMAND`                                      |
| Project, subnet | `datacare-saas-test`, `172.31.253.0/24`   | `datacare-saas`, `172.31.252.0/24`                   |
| Shops           | seeded by `ci/seed-shop.sh` until sign-up | made by the sign-up (S2), no seed                    |

The two can run on one machine. Production is not started by anybody but the owner (`CLAUDE.md`, "Stop and ask").

## The proof in CI

The workflow `SaaS stack` (`.github/workflows/saas-stack.yml`) runs `ci/stack-proof.sh` on a GitHub runner, an empty
Linux machine with Docker: the test site with one command, `/ready` through the front with its local CA (and refused
without it), two shops seeded and each signed in by username alone through TLS, the backup, the restore drill with the
rows per shop, the alert check green and then red with the API stopped, and the times and sizes. It runs on changes
under `web/deploy`, the Dockerfiles and the migrations, and by hand. It is not a required check until it has been steady
for a day.

## Open

- **Sign-up (S2):** the CI job seeds its shops (`ci/seed-shop.sh`, the demo seed as `app_user`, then the row in
  `platform.shop`). When the sign-up is in, the job makes its shop through it and the seed goes. `SIGNUP_MODE` is passed
  to the API and the web; S2 defines its values.
- **Statistics:** in saas `datacare_refresh_statistics()` runs at most once in ten minutes over all shops
  (`platform.take_turn`, migration `20270101190000_platform_sign_in`); the stack needs nothing for it.
- **No connection pooler** for now: the API's connection options (`-c jit=off`) are refused by a transaction pooler.
