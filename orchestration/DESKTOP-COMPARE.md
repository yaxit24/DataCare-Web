# Desktop vs web comparison lab (the third machine, "Win(2)")

Written 1 December 2026. The owner has a Windows laptop with the **real desktop DataCareNext installed and running
(Pro edition)**. Pro contains every Lite menu, so the desktop can be used side by side with the web Lite edition:
same input on both, then compare what each one shows and writes. This replaces the blocker K04 ("desktop runtime
for side-by-side checks") and is the strongest test we have, so run it in depth.

| Machine | Role |
|---|---|
| Windows (64 GB) | builds: wave packages, merges code PRs ([`TWO-MACHINES.md`](TWO-MACHINES.md)) |
| Mac | QA lead + Kiro testers on the web only; reviews PRs; Mac-claimed packages |
| **Win(2)** (this guide) | **comparison lab**: the running desktop next to a local web install; Kiro testers drive both and record every difference |

Win(2) never changes code under `web/` and never merges code. It produces findings (plan rows) through docs-only
pull requests, in its own ID range: **B200–B299, U200–U299, G200–G299, X200–X299**.

## 1. Data on this machine (owner, 1 December 2026)

The desktop on Win(2) holds **only mock data or none** — no real customer data. So:

- Test in **any company and every menu**, including the company utilities (Data Refresh, Balance TrFr, Year Create,
  Company Reset, Data Backup, Data Import). Creating, editing and deleting companies, masters and vouchers is fine.
- Desktop database queries may read and compare everything; findings may quote the rows, amounts and screenshots.
- Still never print or commit **passwords or keys** (SQL Server login, the web login, JWT secret); keep them in files
  outside the repository.
- Keep large outputs (screenshots, logs, row dumps) in an output folder outside the repository; findings files and
  short evidence summaries go into the plan PRs.

The goal is the **most detailed side-by-side comparison possible**: every Lite menu, every field, keystroke, message,
calculation, saved row, print and report, on both apps with the same input.

## 2. Pro on the desktop, Lite on the web

- Test only the **49 Lite menus** (`web/apps/web/lib/liteMenus.ts` lists each with its desktop menu path).
- Pro shows extra fields, menus and settings. Ignore the menus; for a field or behaviour that exists on the desktop
  screen but not in the web Lite screen, check the desktop source: if it is shown only for a non-Lite software type
  or registration (`MsSoftType`, `DC_Main.SSRegSrNo`, `MsAdvance…` branches, e.g. `MS_ACCT.cs:5964-5973`), it is
  **not** a finding; otherwise it is.
- Align the **company settings** of the two companies before comparing (labour type, tax code, round-off,
  rate type, negative stock, counter stock, data type A/B/C, print settings). Read the desktop's `CO_SET` /
  `CO_SET_NEW` rows of the desktop company you compare and set the same values in the web tenant (the disposable database may
  be written directly; record what you set). Every difference you then see is a real difference.

## 3. Install the web app on Win(2)

Follow [`SETUP-WINDOWS.md`](SETUP-WINDOWS.md) §1–§3 (tools, configuration, clone and install). Then start one local
stack for the comparison (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PROJECT='compare'; $env:PARITY_TEST_PORT='55470'
node scripts/parity-test-env.mjs            # disposable Postgres with migrations, RLS, app_user — left running
# credentials: %USERPROFILE%\.cache\datacare-parity-test\compare.env (never print them)
pnpm --filter @datacare/db db:generate; pnpm exec turbo run build --filter=@datacare/api...
# API on 4000 with a demo company and an admin login (choose DEMO_PASSWORD yourself, keep it in a file)
$env:NODE_ENV='development'; $env:SEED_DEMO='1'; $env:PORT='4000'; $env:DEMO_TENANT='default'
#   set DATABASE_URL / MIGRATE_DATABASE_URL from compare.env, DEMO_PASSWORD and a 32+ char JWT_SECRET, then:
node apps/api/dist/server.js
# web on 4001 (second window)
$env:API_ORIGIN='http://127.0.0.1:4000'; pnpm --filter @datacare/web build; pnpm --filter @datacare/web start
```

Open `http://localhost:4001`, log in to company `01`, and use the **Lite** edition sidebar. Rebuild after each
`git pull` of `main` (new merges arrive all day; compare against current `main`).

Desktop database for the scripts: find the SQL Server instance and database the desktop uses (its connection
settings / the installer's SQL instance, usually a local `SQLEXPRESS`), and a login with read access. If the desktop
data are in the bundled backups instead, attach them as in `SETUP-WINDOWS.md` §5.

## 4. Two ways to compare (use both)

### A. Data parity — "the same voucher writes the same rows"

1. Enter vouchers **on the desktop** (by hand or by a driver script, see B), covering every Lite
   voucher family and the awkward cases: discounts, kasar, round-off, old gold, order advance, approval import,
   inter-state, edit after save, delete, returns, year end.
2. Run the **replay oracle** against the desktop database, for the company and families you entered: `web/apps/api/integration/replay-desktop.mjs` (its header lists the options; outputs to `ORACLE_OUT_DIR`
   **outside the repository**). It rebuilds each desktop voucher into the request the web page posts, saves it
   through the real web API, and compares every row the web wrote with the desktop's rows
   (`modules/parity/bundleDiff.ts`).
3. Every remaining difference is a finding unless it is a recorded decision (plan §3, e.g. D1 round-off, D10 leg
   numbering) or a recorded adaptation (`docs/handbook/web/desktop-adaptations.md`).
4. Families without a request builder yet (Rate Cut, G59) are compared by hand as in B.

### B. Operator parity — "the same keystrokes give the same screen, messages, prints and reports"

For each Lite menu, a tester runs the same scenario on both apps and compares:

- **Screens:** fields present, order, defaults on open (date, next voucher number, focus), Enter flow cell by cell,
  F1/F-key behaviour, what is read-only, what clears after save, the confirmation and error **texts**.
- **Results:** the rows written (desktop SQL Server vs web Postgres, same voucher), the totals panel, the ledger and
  stock effects.
- **Prints and reports:** the same report on both, same filters and dates; compare columns, order, totals and
  wording (owner decision D8: same content, web layout).

Driving the apps:

- **Web:** Playwright (headless or headed Chromium, viewport 1366×768), keyboard like an operator.
- **Desktop:** `pywinauto` (UIA backend) or PowerShell UI Automation to focus the window and send keystrokes; take
  screenshots of the desktop window for each step. The MSFlexGrid grids are ActiveX and may not expose cells to UI
  Automation: read results from the database and from report exports instead of the grid. When automation is not
  reliable for a step, do that step by hand and record it.
- Keep each scenario as a pair of scripts (desktop and web) with the same input data, so a later `main` can be
  re-checked by re-running the pair.

## 5. Kiro lanes (Claude Code on Win(2) leads, Kiro does the testing)

Claude Code on Win(2) is the **comparison lead**: it sets up the machine, writes the scenario list, launches and
monitors Kiro testers, checks each reported difference against the desktop source, and files confirmed findings into
the plan. Kiro sessions do the testing (`kiro-cli chat --no-interactive --trust-all-tools`, one lane each, brief:
[`compare/TESTER-BRIEF.md`](compare/TESTER-BRIEF.md)). How the Win(2) lab was built, its tools and pitfalls:
[`compare/LAB-SETUP-WIN2.md`](compare/LAB-SETUP-WIN2.md). Suggested lanes (the plan's menu groups):

| Lane | Menus |
|---|---|
| C1 | Sales, Sales Return, Sales Order, Order Cancel (incl. old gold, order advance, approval import) |
| C2 | Purchase, Purchase Rtn, Wh Sales |
| C3 | Cash Received/Payment, Bank Received/Payment, Contra, Fine Jv Entry |
| C4 | Tag Opening, Only Tag Entry, Tag Cancel, Tag Print, Stock Adjust, Item Opening, Approval Isu/Rtn |
| C5 | Masters (Party, Address, Product, Group, Item, AutoItem, Employee, Tax), Party Opening, Daily Rate |
| C6 | Company utilities (Company, Year Create, Balance TrFr, Books, User Create, Data Backup, Data Refresh, Data Import, Company Reset) |
| C7 | Reports: Ledger, Stock, Tag Stock, Sales, Purchase, Approval, Order, Cash Bank, Gst, HuId |
| C8 | Data parity runs (method A) across all families after C1–C4 have entered their vouchers |

The Kiro rate limit is per account and shared with the other machines: run **3–4 testers at a time** and queue the
rest; a tester stopped by "rate limit" or a network error is resumed with `--resume`, not restarted.

## 6. Turning results into plan rows

1. Testers write `findings/<lane>.md` **outside the repository** (e.g. `D:\datacare\compare\findings\`), in the
   brief's format with desktop file:line citations and evidence paths.
2. The lead re-checks every high/medium finding against the desktop source, drops duplicates of rows already in
   `LITE-FINISH-PLAN.md`, and assigns IDs from the Win(2) range.
3. One docs-only PR per batch (`docs(plan): desktop compare — …`) appends the rows, adds their IDs to the owning
   packages' Closes lists (a merged package gets a `(follow-up)` owner), adds a §2 line with what was compared, and
   regenerates the briefs (`python orchestration/tools/gen-lite-briefs.py .`). Run `docs/tools/docs_check.py` and
   `docs/master-parity-plan-2026-09-29/validate_plan.py` before pushing. Merge it when green.
4. When a fix for a Win(2) finding merges, re-run that scenario pair on current `main` and record pass/fail in §2.

## 7. Starting Claude Code on Win(2)

Paste this as the first message:

```
You are the comparison lead on Win(2), the laptop with the desktop DataCareNext (Pro) installed; its data is mock
data only. Read START-HERE.md, then orchestration/DESKTOP-COMPARE.md and follow it: install and start the local web
stack, set up matching companies and settings on both apps, then run the Kiro testing lanes C1-C8 (3-4 at a time)
with orchestration/compare/TESTER-BRIEF.md — the most detailed side-by-side comparison possible, every Lite menu,
field, keystroke, message, calculation, saved row, print and report. Check every finding against the desktop source
and file confirmed ones as plan rows (IDs B200+/U200+/G200+/X200+) through docs-only PRs. Never change code under
web/ and never print passwords or keys. Use Claude Code to lead and verify; let Kiro do the testing.
```
