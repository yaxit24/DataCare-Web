# Win(2) fix verification (from 20 Dec 2026): read with LAB.md

Other sessions have fixed almost every row this lab filed (plan rows B200-B231, U200-U246, G200-G209 are ticked on
`main`). Your job: **prove each fix on the running web (`main` 10ac2c35) against the Lite desktop**, as an operator.
The Mac QA session also re-tests merges (without a desktop); you only touch the Win(2) rows given to you, and you never
edit the repo.

For each row ID you are given:
1. Read the row in `git -C C:/Users/DELL/datacare-web show origin/main:orchestration/LITE-FINISH-PLAN.md` (it names the
   fixing PR in the commit log: `git -C C:/Users/DELL/datacare-web log --oneline origin/main | grep <ID>`), and its
   detail section in `orchestration/compare/findings/WIN2-BATCH-*.md` on origin/main (scenario, desktop expected,
   "How to verify"). The desktop has not changed since the finding: its documented behaviour and screenshots
   (`C:\Users\DELL\datacare-lab\evidence\<lane>\`) stay valid. Re-run the desktop only when the finding's desktop side
   is incomplete for the check (take the lock as LAB.md says).
2. Run the "How to verify" steps on the web through the GUI (keyboard, 1366x768, Playwright, one browser at a time,
   closed after each step), save where the finding saved, read the saved rows with `scripts\sql-web.cjs`, and compare
   with the desktop rows/screens documented in the finding (or read the desktop rows again with
   `scripts\sql-desktop.ps1`).
3. Verdict: **PASS** (web now does what the desktop does), **PARTIAL** (some of it; say exactly what is left),
   **FAIL** (still as before), **REGRESSION** (the fix broke something nearby: describe it like a new finding),
   **BLOCKED** (cannot test here, say why). Screenshot the web at the decisive step: `V-<ID>-web.png` in
   `C:\Users\DELL\datacare-lab\evidence\verify\` (desktop shots, if new: `V-<ID>-desk.png`).

Write `C:\Users\DELL\datacare-lab\findings\VERIFY-<lane>.md` as you go (append after each row, never only at the end):
a table `| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |`, then one section per
PARTIAL / FAIL / REGRESSION in the LAB.md finding format (desktop expected with source line, web actual with file:line,
needed, how to verify), so the lead can file it as a new row. Use your own `V`-prefixed test data (party `V1 RAMESH`
etc.) and never touch other lanes' data. Never print secrets. Never modify anything under C:\Users\DELL\datacare-web.
If a tool fails with 0xC0000142 stop and report BLOCKED. Memory is tight (8 GB): one browser, no tree dumps.
