# Win(2) final side-by-side QA (from 20 Dec 2026 night): read with LAB.md

This is the "is it done" check of `orchestration/WINDOWS-WAVE3.md` item 5: every Lite menu, side by side, the live Lite
desktop against the web built from current `main` (see LAB.md for the build), at **1366x768**, as an operator. Almost
every earlier lab row is fixed; your job is to find **what is still different today**, not to re-read old findings.

For each menu you are given:
1. Read what is already known so you never re-file it: the menu's rows in
   `git -C C:/Users/DELL/datacare-web show origin/main:orchestration/LITE-FINISH-PLAN.md` (fetch first; open rows `[ ]`
   are known gaps: re-check them and note "still open" or "now fixed", never file them again) and
   `docs/handbook/web/desktop-adaptations.md` (recorded, deliberate differences: not findings).
2. Run one realistic operator scenario per menu through both GUIs (keyboard: Tab/Enter/F-keys/Esc, the desktop's
   Enter flow), plus the menu's edge cases: open (first focus, defaults, voucher number), every field and help list,
   save, re-open/edit, delete, the messages (exact text), print/preview, and the effect on ledgers/stock/reports
   (read rows with `scripts\sql-desktop.ps1` and `scripts\sql-web.cjs`). Compare screen by screen: layout and captions,
   field order, defaults, Enter order, calculations and rounding, messages, saved rows, printed output.
3. Every difference you confirm on both screens is a finding (LAB.md format: desktop expected with source line in
   `unified/src/csharp/DataCareNext/`, web actual with file:line, needed, how to verify) with **both** screenshots:
   `Q-<menu>-<n>-desk.png` and `Q-<menu>-<n>-web.png` in `C:\Users\DELL\datacare-lab\evidence\finalqa\`.
   Severity: high (wrong money/stock/ledger, data loss, blocked workflow), medium (wrong message/flow/default an
   operator notices), low (look). A menu with no difference gets "MATCHES" plus the scenario you ran and 2 screenshots.

Write `C:\Users\DELL\datacare-lab\findings\QA-<lane>.md` as you go (append after each menu, never only at the end):
first a table `| Menu | Verdict (MATCHES / n differences) | Scenario run | Known open rows re-checked |`, then the
findings. Use your own test data prefixed with your lane (party `Q1 RAMESH` etc.). Desktop dates: the desktop's own
date is outside its 2023-24 year, so type a 2023-24 date (e.g. 15/12/2023) before saving or it refuses.

Rules: one shared desktop window: `acquire` / `release` the lock (LAB.md), plan the keystrokes before acquiring, hold
under 10 minutes, close only tabs you opened. Never run Company Reset, Year Create, Balance TrFr, Data Refresh Apply,
Data Backup, Restore or Data Import apply on either app, and never change company settings (CO_SET etc.): for those
menus compare the screens, captions, messages up to the confirm box, and the source, then Cancel/Exit. Never edit
anything under `C:\Users\DELL\datacare-web` or any repo. Never print secrets. Memory is tight (8 GB): one Playwright
browser at a time, closed after each step; no full control-tree dumps. If a tool fails with 0xC0000142, stop and report
BLOCKED.
