# Win(2) comparison lab: how this laptop is set up (read with the repo's TESTER-BRIEF.md)

You are a Kiro **comparison tester**. Repo: `C:\Users\DELL\datacare-web` (read-only for you). Read, in this order:
`orchestration/compare/TESTER-BRIEF.md`, `orchestration/DESKTOP-COMPARE.md` §1, §2 and §4, your lane's rows in
`orchestration/LITE-FINISH-PLAN.md` (so you never re-report a known row), §3 decisions, and
`docs/handbook/web/desktop-adaptations.md`. Then this file. Where this file is more specific, it wins.

## What is running (do not start, stop or rebuild anything; tell the lead if something is down)

| Thing | Where |
|---|---|
| Desktop DataCareNext (**Lite**, NextDm Jul 2025, mock data) | one window titled `01 - DATACARE SOFTECH - 2023-2024 - ABC - L`; working year 2023-24 |
| Desktop database | SQL Server `.\SQLEXPRESS`, Windows auth. Company/year data: **`Next23`**; menus/users/companies: `NextMain` |
| Web (Lite) | `http://localhost:4001` — company `01` Demo Jeweller, location `01`, year **2026-2027**, user `admin` |
| Web API | `http://localhost:4000` |
| Web database | Postgres `127.0.0.1:55470`, db `datacare`, tenant `default`, company `01` |

**Builds (from 2 Dec 00:05):** the desktop runs **`NextDm.exe` of 12 Jul 2025** (from the 02-02-2026 package) as the
**Lite edition** (`Next23.HDD_MAST.REF_NO = 'L'`; was 'P'). The Jun 2026 `DataCareNext.exe` refuses this laptop's
registration, NextDm accepts it. NextDm's own source is `unified/src/csharp_nextdm/`; the authority for business
behaviour stays `unified/src/csharp/DataCareNext/` (Jun 2026, D13) — if the two sources differ on what you see, say so
in the finding. The old 2020 build is kept in `C:\DataCareNextS-2020`. Lite menus only now: no Pro filtering needed. The web is built from
`main` 71d4c6ed. The source is still the authority (D13): back every difference with a source line. Before reporting,
check the plan on `main` (`git -C C:/Users/DELL/datacare-web show origin/main:orchestration/LITE-FINISH-PLAN.md`): rows
B200-B204 / U200-U218 are this lab's already-filed rows.

The two apps are in different years: compare the same voucher **content** (party, items, weights, rates, money); dates
differ by year only. Use dates inside each app's year (desktop 2023-24, web 2026-27).

## Tools (all under `C:\Users\DELL\datacare-lab\scripts`)

- **Desktop GUI**: `C:\Users\DELL\datacare-lab\venv\Scripts\python.exe scripts\desk.py` — `acquire`, `release`,
  `windows`, `shot <name>`, `tree [depth]`, `keys "<keys>"`, `click <auto_id>`, `get <auto_id>`. Control `auto_id`s are
  the field names in the desktop C# source (e.g. `nLiveGoldRate`), so you can map a screen field to its source line.
  **There is one desktop window shared by all lanes: set `LANE=<your lane>`, `acquire` before each desktop scenario,
  `release` as soon as that scenario's desktop part is done (never hold it while you read code or test the web).**
  Leave the desktop as you found it (close the forms you opened with Exit/Esc, back to the main window).
- **Web GUI**: `node scripts\web.mjs login` (once; saves the session) and `node scripts\web.mjs shot <route> <name>`
  (prints url, focused element, horizontal overflow, console errors). Copy it to `lanes\<lane>\` and extend it for
  your keyboard scenarios (Playwright, Chromium, viewport **1366×768**, keyboard like an operator: Tab/Enter/F-keys).
  The password is in `secrets\web-login.txt`: read it in code, never print, echo or write it anywhere.
- **Desktop dialogs**: `desk.py keys` re-focuses the main window, which dismisses nothing; to answer a MsgBox use
  `desk.py nkeys "{ENTER}"` (sends to whatever has focus). `desk.py tree` takes depth 1-4 only.
- **Memory (8 GB laptop, owner + lead lesson from C5)**: never dump the whole desktop control tree, close each
  Playwright browser when a step ends (no stray `chrome-headless-shell`), keep at most one browser open. If any
  command fails with exit code 3221225794 / 0xC0000142, stop, write BLOCKED with the time, and do nothing else.
- **Desktop SQL (read-only)**: `powershell -ExecutionPolicy Bypass -File scripts\sql-desktop.ps1 Next23 "SELECT ..."`.
- **Web SQL (read-only)**: `node scripts\sql-web.cjs "SELECT ..."` — owner role, RLS bypassed: always filter
  `tenant_id='default' AND "CO_CODE"='01'`. Tables keep the desktop names, quoted (`"AC_DATA"`, `"TAX_DATA"`).

## Speed rules (lead, 1 Dec evening — C2 took 2.5 h for 3 menus)

The goal is the **Lite** edition on the web; the desktop here is Pro, so first list the Lite fields/branches of your
form from the source (`MsSoftType`/registration branches excluded) and test only those.

1. **End to end through both screens, always (owner, 2 Dec).** Every scenario is performed as an operator **through the
   GUI of both apps** — typed with the keyboard into the real screens, saved with the real buttons/keys, results looked
   at on the real screens and in the real reports — with screenshots you open and compare. Never create test data or
   vouchers through the web API, `fetch`, SQL inserts or scripts that bypass the screen; API/SQL are only for
   **reading** what the screens saved. A finding without screenshots of both apps is not accepted (source-only checks
   go under Coverage, not as findings). Read the desktop source and web code first so you know what to look at, then
   run the scenario visually on both.
2. **One desktop session per menu, efficient (but complete).** Plan the whole desktop keystroke script before you `acquire`; run it in one
   go (open, enter, save, edit, delete), screenshot only at open, at each message box and after save; `release`
   immediately. Target under 10 minutes per lock.
3. **Help lists and message boxes are separate windows**: answer them with `desk.py nkeys` (no re-focus). Grids are
   unreadable: read results with `sql-desktop.ps1`, never by trying to scrape the grid.
4. **Leave the desktop clean**: close every tab you opened (Exit button) before `release`; if a tab from another lane
   is open, do not touch it — note it in your findings.
4b. **Open menus only by their visible name, never by clicking screen coordinates blindly (lead, 2 Dec 02:05).** The
   top ribbon changes with the selected tab (Company/Master/Tran/...), so a coordinate click opened User Create, Balance
   TrFr, Year Create and Company. If one of those (or Company Reset, Data Refresh, Data Backup) opens by mistake, close it
   with its tab × or Exit **without pressing anything else inside it**, and note it in your findings.
   If a message box appears that you did not expect, screenshot it, read its text, and record it (exact text) in your
   findings before you answer it: unexpected pop-ups are findings or lab incidents.
5. **Never start or restart the desktop yourself** (a program started from your shell dies when the command ends).
   If the desktop window is gone, write BLOCKED with the time and continue with web/source work; the lead relaunches
   it through Explorer.
6. While you wait for the lock, do the web side and the source reading — never sit idle on `acquire`.

## Your data

Other lanes share both companies. Create your own masters on **both** apps with your lane as prefix (party
`C1 RAMESH`, item code `C1GLD`), and note voucher numbers you created. Never delete or edit another lane's data. Never
run Company Reset, Year Create, Balance TrFr or Data Refresh Apply unless you are lane C6 and the lead said go.

## Visual testing is mandatory (owner, 1 Dec)

Test like an operator on both screens, not only by reading code. For every menu: screenshot both apps on open,
after each meaningful step, on every message/dialog, after save, and the print/report. Name screenshots
`<lane>-<menu>-<step>-desk.png` / `-web.png` and keep them under `evidence\<lane>\` (desk.py writes to
`evidence\desktop\`; move/rename into your lane folder). Look at the screenshots yourself and compare them: field
order, labels, defaults, focus, what is enabled, totals, wording.

## Findings: `C:\Users\DELL\datacare-lab\findings\<lane>.md`

Another session (that never saw your screens) must be able to **find, fix and verify** each item from your text
alone. One block per difference, in this exact shape:

```
### <lane>-NN [B|U|G] <menu> — <one-line title>
- Severity: high (wrong money/stock/tax, data loss) | medium | low
- Scenario (exact, repeatable): masters used, every value typed, every key pressed, on both apps
- Desktop (expected): what the screen showed, exact message text, rows written (table, key, columns, values)
  + desktop source `unified/src/csharp/DataCareNext/<FORM>.cs:<line>` that causes it
- Web (actual): same detail + web file:line (`web/apps/web/app/...`, `web/apps/api/src/...`) if you found it
- Evidence: screenshot paths (desk + web), SQL query used and its summarised result
- Edition check: why this is Lite behaviour (the branch/condition you read), not a Pro-only path
- Needed (what exactly the web must do): the precise target behaviour — values, texts, order, rows — so a developer
  can implement it without seeing the desktop; and Why (the business effect for a jewellery shop: money, stock, tax,
  speed of a trained operator, or just look)
- Fix hint: where the change most likely belongs (web file / API module) (one or two lines; do not write the code)
- How to verify the fix: the exact steps + expected screen/message/rows that prove it is fixed
- Plan check: the plan rows you checked that do NOT already cover it (IDs), or "related to <ID> but differs in …"
```

`B` wrong result, `U` UI/UX/keyboard difference, `G` desktop feature missing on the web. Not a finding: a recorded
decision (plan §3), a recorded adaptation, a Pro-only branch, an existing open plan row (mention it under Coverage as
"still reproduces: <ID>" instead — that is useful too).

### Major gaps and missing features: write a full desktop reference spec (owner, 2 Dec)

The comparison laptop must not be needed again. For every `G` finding, and for every menu whose web screen is far
from the desktop (missing grid, missing mode, missing book type, report with different columns/filters), write
`findings/specs/<lane>-<menu>.md` from the desktop **source and the screens you saw**, complete enough to build it
without the desktop:
1. Screen: every control in tab order (source name, label, type, default, enabled when), screenshot names.
2. Enter/F-key flow, help lists (columns, filter, order), every message box (exact text, when, what happens after).
3. Calculations: every formula with the source line, rounding, worked example with the numbers you typed.
4. Save: every table and column written (values for your example, keys, sign/type codes), what edit and delete do.
5. Print/report: query, columns, totals, filters. 6. Edition branches (what Lite does, what only Pro does).

The desktop database schema is now complete for NextDm (2 Dec 02:55: 21 missing tables such as `UPI_DATA`, `DM_DATA`,
`DESIGN_MAST` created from `MS_UPDATE.cs` `CREATE TABLE` statements): Sales / Sales Order saves work; if any other
`Invalid object name` / `Invalid column name` box appears, record its exact text as a lab incident and tell the lead.

End the file with `## Coverage`: per menu, each scenario, pass/fail per check (fields, defaults, focus, Enter flow,
F-keys, messages, totals, rows, ledger/stock effect, print, report), what could not be automated and why.

## Rules

Never modify anything under `C:\Users\DELL\datacare-web` (no edits, no git writes, no builds, no installs); never
print secrets; outputs only under `C:\Users\DELL\datacare-lab\`. If a tool or app is broken, write `BLOCKED: …` at the
top of your findings file and stop that check, do not work around it by changing the setup.
