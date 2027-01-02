# Runbook: the SaaS hosting package

`web/deploy/saas` runs DataCare with `APP_MODE=saas`: many shops in one PostgreSQL database, kept apart by forced row
security, behind a TLS front. The single-shop stack (`web/docker-compose.yml`, `web/DEPLOY.md`) stays as it is; nothing
here changes a figure, a posting or a screen of a single installation.

| Service         | What it does                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `postgres`      | PostgreSQL 16, volume `pgdata`; no published port                                                              |
| `migrate`       | one-shot: `prisma migrate deploy` as the owner, then exits                                                     |
| `migrate-roles` | one-shot: `rls.sql`, the roles `app_user` and `platform_user`, `verify_runtime.sql`, then exits                |
| `api`           | the API as `app_user`, `APP_MODE=saas`; starts only after both migration services succeeded                    |
| `web`           | the web app, `APP_MODE=saas` and `SIGNUP_MODE` (its sign-in and public pages read them per request)            |
| `console`       | our own console as `platform_user`; only when asked for, and only on the server's own 127.0.0.1                |
| `caddy`         | the TLS front, the only published ports (80, 443); a local CA for the test site, ACME for production           |
| `backup`        | the encrypted dump every six hours copied off the server, and the alert check every 5 minutes (`scheduler.sh`) |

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
- **The server or its disk is lost:** the file of the whole database, every six hours, below. A jeweller who loses a
  day of bills cannot type it in again, so one backup a night is not enough.

`backup.sh` streams `pg_dump` into the cipher, so the dump never lies on the disk unencrypted. It reads the file back
through `pg_restore` to its end, and only then gives it its name and a `.sha256` and writes the mark `.last-dump`. It
then copies both files off the server with `BACKUP_COPY_COMMAND`. On success it marks the dump with `<file>.copied` and
writes `.last-copy` (and `.last-success`). Every run, a failed one included, ends with the clean-up. It prints the
times and the sizes.

- **When:** `BACKUP_AT` is a list of UTC times, by default `00:00,06:00,12:00,18:00`. The scheduler starts a dump as
  soon as one of those times has passed and no good dump has been made since (`.last-dump`). A round that runs long, or
  a container that was down at that minute, therefore catches up instead of skipping a time. A dump that failed is
  tried again after `BACKUP_RETRY_MINUTES` (30).
- **A failed copy:** the dump is kept and waits. After `BACKUP_RETRY_MINUTES` the scheduler sends the waiting file again
  (`backup.sh --resend`: the newest dump not yet copied, after its checksum is checked), without a new dump. A new dump
  comes only when the next time of `BACKUP_AT` has passed. A far side that is down for a day therefore costs four files,
  not one every half hour. When the far side is back, the waiting file goes off and is marked. Older waiting files are
  then covered by it and fall under the normal rule below.
- **Which files are kept:** every file of the last `KEEP_ALL_DAYS` (3) days, then the newest of each day up to
  `RETENTION_DAYS` (14), and nothing older. The age is read from the file's name, not its date. The same rule applies to
  the test site's `offsite` volume; a real far copy keeps its own retention.
- **A file that waits for its copy is never deleted**, even when it is older than the rule allows. The one exception:
  when the disk of `BACKUP_DIR` is at `DISK_PERCENT` (85) or fuller, only the newest waiting file is spared.
- `ci/test-schedule.sh` tests all of this on a faked clock, including a far side that is down for 24 hours.

- **The cipher** is `gpg --symmetric` (AES256) by default, or `openssl` (`BACKUP_CIPHER`). The key goes in through a file
  descriptor, never on a command line.
- **The key** is never in git, in `.env` or in a log. `.env` holds only its NAME: `BACKUP_KEY_PATH`, the file compose
  mounts as the secret `backup_key`. The scripts also take `BACKUP_KEY_VAR`, the name of an environment variable that
  holds it, for a secret store that injects variables. Keep the key's folder private (`chmod 700`); the file itself must
  be readable by the backup container's user.
- **Off the server:** with `BACKUP_COPY_COMMAND` empty, files go to the `offsite` volume, which is on the same server:
  right for the test site only. Production sets a command (placeholders for rclone, S3 and rsync are in `.env.example`;
  the tool and its credentials are added to `Dockerfile.tools` and as secrets). The target keeps its own retention. The
  copy's success is the mark `.last-copy`, written only after the command succeeded. The alert check reads that mark,
  because a production server has no folder of the far copy to look into.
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

It fetches the newest dump and its `.sha256` back from the far copy with `BACKUP_FETCH_COMMAND`, the counterpart of the
copy command (default: from the `offsite` volume; placeholders in `.env.example`). A drill that reads the file still on
this server proves nothing about the copy that survives the server. It then checks the `.sha256`, proves that the file is no plain dump and that a wrong key cannot open it, restores it into the scratch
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

A shop's own company backup made before a schema change is a different case. It is restored in the app when the bridge
list explains every difference: see [Data Backup](../../../docs/handbook/web/data-backup.md#restore-b12), "Restoring
across a schema change (S7)".

## Our console

The list of the shops with their use, suspend and open again, a new password for an administrator who is locked out.
Every step goes into `platform.event`. It needs `PLATFORM_DB_PASSWORD` in `.env` and is not started by `./up.sh`:

```bash
docker compose --profile console up -d console
# an operator (or a new password for one); at least 14 characters, typed and not shown:
read -rs PW && printf '%s\n' "$PW" | docker compose exec -T console node dist/consoleServer.js operator "First Last"; unset PW
docker compose exec console node dist/consoleServer.js operator-off "First Last"
```

It listens on 127.0.0.1 of the server and has no name in the front. From one's own computer:
`ssh -L 4100:127.0.0.1:4100 <server>`, then open `http://localhost:4100/`
in Chrome or Edge (tried with both; the sign-in cookie is a Secure one, which they keep for `localhost` without https). A session
lasts eight hours.
Before giving a new password, call the number the shop signed up with.

## Health and alerts

`/ready` of the API answers 200 only when the database answers, the role is bound by row security, every shop table is
forced and the PDF renderer works; the compose health checks use it. `alert-check.sh` runs every `ALERT_EVERY_MINUTES`
in the backup container and checks `/ready`, the TLS front (`FRONT_URL`, `FRONT_CA`), the age of the newest backup
on this server and the age of the last copy off it (`.last-copy`), both against `BACKUP_MAX_AGE_HOURS` (default 8: one
time of six hours plus a retry), and the disks (`DISK_PERCENT`, default 85). It exits 1
on a problem and sends a message when the problems change, again every 6 hours while they last, and when all is well.
`ALERT_COMMAND` is the transport (mail, a webhook); empty, the fake transport writes to `/backups/alerts.fake.log`. A
server that is off sends nothing: add an outside heartbeat as `web/DEPLOY.md` §10 describes.

## The client's address

The brake on wrong passwords counts per address, and S2's brake on new shops will too. So the API must see the
caller's own address. The chain is: the caller, then Caddy, then the web, then the API.

- Caddy trusts no proxy in front of it. It sets `X-Forwarded-For` to the address the connection came from and drops any
  value the caller sent (`header_up X-Forwarded-For {remote_host}` in the `Caddyfile`).
- The web takes that header only from Caddy (`TRUSTED_PROXIES`, Caddy's fixed address) and passes on the caller's
  address alone. From any other peer it uses the connection's address.
- The API trusts only the web container (`TRUST_PROXY`, its fixed address).
- The web publishes no port, so Caddy is the only way in. Keep it that way. A second proxy in front of Caddy (a load
  balancer) must be named in Caddy's `trusted_proxies`, or every caller gets the balancer's address.

`ci/stack-proof.sh` proves both halves. Twelve wrong passwords, each with a different forged `X-Forwarded-For`, are
braked. A second caller with its own address is counted apart, so the API sees neither Caddy's address nor the web's.

## The test site and production

|                 | Test site (`./up.sh --test-site`)         | Production (`./up.sh`)                               |
| --------------- | ----------------------------------------- | ---------------------------------------------------- |
| Secrets         | throwaway, made by `up.sh`                | `.env` and the key file, by hand                     |
| Certificate     | Caddy's local CA (`CADDY_TLS=internal`)   | ACME: `SITE_ADDRESS` a real name, `CADDY_TLS` e-mail |
| Ports           | 8080 and 8443                             | 80 and 443                                           |
| Off-server copy | the `offsite` volume (same server)        | `BACKUP_COPY_COMMAND` / `BACKUP_FETCH_COMMAND`       |
| Alerts          | the fake transport                        | `ALERT_COMMAND`                                      |
| Project, subnet | `datacare-saas-test`, `172.31.253.0/24`   | `datacare-saas`, `172.31.252.0/24`                   |
| Shops           | seeded by `ci/seed-shop.sh` until sign-up | made by the sign-up (S2), no seed                    |
| `SIGNUP_MODE`   | `closed`; `open` once S2 is in            | the owner decides; `closed` by default               |

The two can run on one machine. Production is not started by anybody but the owner (`CLAUDE.md`, "Stop and ask").

## The proof in CI

The workflow `SaaS stack` (`.github/workflows/saas-stack.yml`) first runs `ci/test-schedule.sh` (the scheduler and the
retention on a faked clock), then `ci/stack-proof.sh` on a GitHub runner, an empty
Linux machine with Docker: the test site with one command, `/ready` through the front with its local CA (and refused
without it), two shops seeded and each signed in by username alone through TLS, the client's address (forged headers
braked, a second caller counted apart), the backup and its copy mark, the restore drill fetching the file back and
comparing the rows per shop, the alert check green and then red with the API stopped, and the times and sizes. It runs on changes
under `web/deploy`, the Dockerfiles and the migrations, and by hand. It is not a required check until it has been steady
for a day.

## Open

- **Sign-up (S2):** the CI job seeds its shops (`ci/seed-shop.sh`, the demo seed as `app_user`, then the row in
  `platform.shop`). When the sign-up is in, the job makes its shop through it and the seed goes. `SIGNUP_MODE` is passed
  to the API and the web. It stays `closed` by default; the test site runs `open` once S2 is in, and in production the
  owner decides.
- **Statistics:** in saas `datacare_refresh_statistics()` runs at most once in ten minutes over all shops
  (`platform.take_turn`, migration `20270101190000_platform_sign_in`); the stack needs nothing for it.
- **No connection pooler** for now: the API's connection options (`-c jit=off`) are refused by a transaction pooler.
