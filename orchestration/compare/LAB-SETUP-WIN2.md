# Win(2) desktop-vs-web comparison lab: how it was set up and how to rebuild it

Status: the lab ran on Win(2) (Windows 10 Pro, 8 GB RAM) from 1 Dec 2026. It puts the **Lite desktop DataCareNext** and
the **web Lite edition** side by side on one laptop so that Kiro testers can drive both screens as operators, read what
each app saved, and report every difference against the desktop source. This file is enough to rebuild the lab on
another Windows machine; the tools are in [`lab/`](lab/). Findings: [`findings/`](findings/); coverage:
[`findings/COVERAGE.md`](findings/COVERAGE.md); roles: [`../DESKTOP-COMPARE.md`](../DESKTOP-COMPARE.md).

## 1. Layout

| Piece | Where on Win(2) | Notes |
|---|---|---|
| Repo base clone | `C:\Users\DELL\datacare-web` | read-only for testers; web built from it |
| Lead worktree | `C:\Users\DELL\wt\win2-compare-1` | docs-only PR branches |
| Lab folder (outside the repo) | `C:\Users\DELL\datacare-lab` | `scripts\`, `lanes\<lane>\`, `findings\`, `evidence\<lane>\`, `secrets\`, `pgsql\`, `pgdata\`, `venv\` |
| Desktop app | `C:\DataCareNextS\NextDm.exe` (12 Jul 2025, from the 02-02-2026 package) | run as **Lite** (see §3) |
| Desktop DB | SQL Server Express `.\SQLEXPRESS`, Windows auth | `NextMain` (menus, users, companies), `Next23` (company 01, year 2023-24), `Next21` |
| Web DB | portable PostgreSQL 16.16, `127.0.0.1:55470`, db `datacare` | data dir `datacare-lab\pgdata` |
| Web API / web | `http://localhost:4000` / `http://localhost:4001` | company `01` Demo Jeweller, location `01`, year 2026-27, user `admin` |

Toolchain: Node 26.13, pnpm 9.15.4, Python 3.11 (venv with `pywinauto mss pillow`), Git with LFS
(`core.longpaths true`, `core.symlinks true`, `core.autocrlf false`), `gh`, `kiro-cli`.

## 2. Web stack

1. Clone `yaxit24/DataCare-Web` (Git LFS on). In `web\`: `pnpm install --frozen-lockfile`,
   `pnpm --filter @datacare/web exec playwright install chromium`.
2. PostgreSQL 16 from the EDB binaries zip into `datacare-lab\pgsql`; `initdb -D pgdata -U datacare` (owner password in
   `secrets\compare.env`); start with [`lab/start-pg.sh`](lab/start-pg.sh) (port 55470, `TimeZone=UTC`). Start it as
   its own process (PowerShell `Start-Process`), not as a child of an agent's background shell (§6).
3. `secrets\compare.env` (never in the repo) holds: `PARITY_OWNER_PASSWORD`, `PARITY_APP_PASSWORD`, `PARITY_TEST_PORT`,
   `DATABASE_URL` (app_user), `MIGRATE_DATABASE_URL` (owner), `JWT_SECRET`, `DEMO_PASSWORD`. Generate fresh random
   values; never reuse the legacy credentials in the repo.
4. Database: `node lab/db-sql.cjs <env> createdb`, then `pnpm --filter @datacare/db db:generate`,
   `DATABASE_URL=<MIGRATE_DATABASE_URL> pnpm --filter @datacare/db exec prisma migrate deploy --schema prisma/schema.prisma`,
   then `node lab/db-sql.cjs <env> rls`, `roles`, `verify` (with `WEB=<repo>\web`). `db-sql.cjs` replaces
   `setup_roles.sql`, whose psql-only syntax (`\if`, `:'var'`, `\gexec`) does not run without psql.
5. Build: `pnpm exec turbo run build --filter=@datacare/api...` and
   `API_ORIGIN=http://127.0.0.1:4000 pnpm --filter @datacare/web build`.
6. Run: [`lab/start-servers.ps1`](lab/start-servers.ps1) starts the API (`node apps/api/dist/server.js`,
   `NODE_ENV=development SEED_DEMO=1 PORT=4000 DEMO_TENANT=default`, env from `compare.env`) and the web
   (`node node_modules\next\dist\bin\next start -p 4001` from `apps\web`) as hidden detached PowerShell processes; logs
   `api.log`, `web.log`. The demo seed creates company 01; the web login password is in `secrets\web-login.txt`.
7. Rebuild for a newer `main`: pull the base clone, repeat 4 (migrate) and 5, restart 6. Record the commit in `LAB.md`.

## 3. Desktop as the Lite edition

- The edition comes from `Next23.HDD_MAST.REF_NO` (`MsSoftType`): when it is one letter and the machine is whitelisted
  (`MembReg`, C: volume serial or baseboard serial), that letter is the edition. Set `REF_NO = 'L'` for Lite (it was
  `P`). The window title then ends in ` - L` and the sidebar shows the Lite menus.
- The Jun 2026 `DataCareNext.exe` (= the decompiled source, D13) refuses this laptop's registration
  (`Yor Regester Id Is Not Valid…`, `MS_OPNCOMP.cs:1995-2006`) and exits; **`NextDm.exe` (Jul 2025)** accepts it, so
  the lab runs NextDm. Its source is `unified/src/csharp_nextdm/`. The business authority stays
  `unified/src/csharp/DataCareNext/`; testers state when the two sources differ.
- **Schema upgrade.** The mock databases came from an older build and lacked what NextDm expects: 196 columns
  (`Invalid column name 'USER_EMP_CODE'` on the first screen) and 21 tables (`Invalid object name 'UPI_DATA'` on every
  Sales / Sales Order save, which left half-saved vouchers). The desktop's own Data Refresh → Old Field closed without
  changes, so [`lab/desk_schema_update.py`](lab/desk_schema_update.py) applies NextDm's `MS_UPDATE.cs` the same way:
  every literal `CREATE TABLE` (missing tables) and every `ALTER TABLE … ADD` column definition (missing columns),
  `ExeQuteDc` → `Next23`, `ExeQuteMc` → `NextMain`. Dry run first, then `--apply`. Final state (2 Dec 02:55): 81
  `CREATE TABLE` statements, 0 missing; 1,305 column definitions, 0 missing. Back up first (the lab kept
  `*-pre2026-20261201-2230.bak`). Tables `MS_UPDATE` builds dynamically (e.g. `KR_DATA` copied from another table)
  are not covered; if a new `Invalid object name` box appears, check those.
- **Launch:** `Start-Process explorer.exe -ArgumentList '"C:\DataCareNextS\NextDm.exe"'`, then log in and pick company
  01, year 2023-24. A program started directly from an agent's shell is killed when that command ends.
- Crystal Reports printing fails on this laptop (`0x800A5036` print, `0x800A5023` View): desktop print layouts are
  compared from the source (report query + `.rpt` fields), on-screen reports from the screens.

## 4. Tester tools ([`lab/`](lab/))

| Tool | Use |
|---|---|
| `desk.py` | pywinauto UIA driver of the one desktop window: `acquire` / `release` / `holder` (lock file `desk.lock`, `lane\|time`, stale after 25 min), `windows`, `shot <name>`, `tree <1-4>`, `keys`, `nkeys` (no re-focus, for message boxes), `click <auto_id>`, `get <auto_id>`. `auto_id` = the control name in the C# source. `keys`/`nkeys`/`click` need `LANE` set and the lock held. |
| `web.mjs` | Playwright, Chromium, 1366×768: `login` (Company 01, admin, password read from `secrets\web-login.txt`, session saved), `shot <route> <name>` (prints focus, overflow, console errors). Testers copy and extend it per scenario, keyboard only. |
| `sql-desktop.ps1` | read-only SELECT on `Next23` / `NextMain` |
| `sql-web.cjs` | read-only SELECT on the web DB (owner role, RLS bypassed: always filter `tenant_id='default'` and `"CO_CODE"='01'`) |
| `run-lane.ps1 -Lane Cx -Menus "…" [-Extra "…"]` | starts one Kiro tester (`kiro-cli chat --no-interactive --trust-all-tools --agent dc-compare-tester --model claude-sonnet-5.5`) in its own minimized window; restarts it with a resume note after a rate-limit stop (up to 6 attempts) |
| `LAB.md` | the tester brief: services, tools, speed rules, visual end-to-end rule, finding format, major-gap spec format |
| `dc-compare-tester.kiro.json` | the Kiro agent (copy to `%USERPROFILE%\.kiro\agents\dc-compare-tester.json`): read-only on the repo, no git writes, no installs |

## 5. How a lane runs

1. The lead gives each lane a menu list (lanes C1-C8: Sales family; Purchase/Wh Sales; Cash/Bank/Contra/Fine Jv;
   tags/stock/approval; masters; company utilities; reports; data-parity replays). At most **two** lanes at a time.
2. The tester reads the repo brief, `LAB.md`, the desktop source of its forms and the web code, then runs each scenario
   **through both GUIs** with the keyboard, screenshots both apps at every step (`evidence\<lane>\`), reads the saved
   rows with the two SQL tools, and appends each finding to `findings\<lane>.md` at once. Missing features and major
   gaps also get a full desktop reference spec in `findings\specs\` (screen, flow, messages, formulas, rows, reports).
3. The lead (Claude) verifies each finding against the desktop source and the screenshots of both apps, files it as a
   plan row (B200+/U200+/G200+/X200+) with a detailed section in `findings/WIN2-BATCH-*.md`, updates
   `COVERAGE.md`, publishes the screenshots the doc cites with [`lab/publish_evidence.py`](lab/publish_evidence.py)
   (into [`evidence/<lane>/`](evidence/README.md), each cited name becomes a link), and merges a docs-only PR.

## 6. Pitfalls met (and the fix)

- **0xC0000142 / desktop-heap exhaustion**: children of the agent's background shell run on a non-interactive desktop
  and fail after ~30 min (testers and PostgreSQL crashed). Start long-lived processes with `Start-Process` in their own
  windows.
- **Memory (8 GB)**: one Playwright browser at a time, no full UIA tree dumps, two lanes at most; close MSPCManager and
  SearchApp.
- **Git Bash path conversion** turns `/txn/...` into a Windows path: `web.mjs` strips the leading slash.
- **One desktop window for all lanes**: the lock file; never hold it while reading code; close every tab you opened.
  Never open menus by clicking screen coordinates: the ribbon changes with the selected tab, and a blind click opened
  User Create, Balance TrFr, Year Create and Company (nothing was run).
- **Kiro limits**: a throttle or monthly limit ends a run; findings must be appended as they are confirmed.
- Kiro started from the repo rewrote `.kiro/agents/datacare.json` to its V3 format: start testers from the lab folder.
- The two apps are in different years (desktop 2023-24, web 2026-27): compare content, not dates.
