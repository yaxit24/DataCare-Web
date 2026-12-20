# WP-V3 — Approval Isu + Rtn

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v3-approval-isu-rtn` (own worktree, from `origin/main`) |
| Port slot | 11 — `PARITY_TEST_PORT=55710`, `PARITY_API_PORT=55711`, `PARITY_WEB_PORT=55712`, `PARITY_TEST_PROJECT=wp-v3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/approval*`, `ApprovalVoucherForm.tsx`, `ApprovalGrid.tsx` |
| Closes | U06, U15, G25, G26, G27, G28, B115, B215, U224, U225, U226 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

| ID | Item | Evidence | Size | Lane |
|---|---|---|---|---|
|  [x] U06 | Approval Isu/Rtn header: Book box overlaps the date, inline labels ("LOCATION") break the label-above pattern.                                                                                                                                                                                                                                                                                                            | screenshot 07                                                   | S                               | WP-V3                 |
|  [x] U15 | Approval Isu/Rtn: no voucher navigation (F1 list, Up/Down, First/Last) and no approval list API.                                                                                                                                                                                                                                                                                                                          | TR_APR_ISU.cs:6906, :7188                                       | S–M                             | WP-V3                 |
|  [x] G25 | Approval Isu/Rtn                   | Image capture panel (save/capture/delete with messages)                                                                                                                              | M    | WP-V3 |
|  [x] G26 | Approval Isu                       | Excel export (btnExel)                                                                                                                                                               | S    | WP-V3 |
|  [x] G27 | Approval Rtn                       | Pending-issue picker with Issued / Adjusted / Balance                                                                                                                                | M    | WP-V3 |
|  [x] G28 | Approval Rtn                       | Tag-scan return across a party's issues; "All Item In This Voucher Import?" Yes/No                                                                                                   | M–L  | WP-V3 |
|  [x] B115 | Approval Rtn: "Load lines" does not take the party from the issue; Save is refused "Please Insert Party and try" until it is typed (`ApprovalVoucherForm.tsx:158-184`). Desktop sets the party from APR_DETL.AC_CODE (TR_APR_ISU.cs:7622-7628). | Mac QA scenarios 1 Dec | S | WP-V3 |
|  [x] B215 | **Approval Isu: the row does no Net Wt, Fine, Labour amount or default L Type arithmetic; typed edits and tag-less lines save fine 0 and amount 0.** Desktop `CommPassTotal` runs on every cell left: NetWt = GrWt - LsWt (when Gross changed or Ls and Gr are set, `TR_APR_ISU.cs:3955-3992`), Fine = (Net + GhtWt) x (Touch + West%)/100 or Net + GhtWt when both are 0 (`:4008-4067`), ItAmt by rate type (`:4184-4196`), LbrAmt by L Type: P pcs x rate, N net (+ ght unless `MsLbrWithGht` N) x rate, K (net + ght) x rate/1000, else gross x rate, `Math.Round(x, 0)` half to even (`:4228-4270`), NetAmt = ItAmt + LbrAmt + OthAmt + Mrp - LDisc, 1 decimal (`:3942`); L Type of a new row = the company setting `MsLbrType` (`:3413`); KrNwt = GrWt - KrLs (`:3979`). Desktop 018/00001: Gr 5.25, Ls 0.25, Lbr 450 G gives Net 5.000, Fine 5.000, LbrAmt 2362, NetAmt 2462 (with Oth 100), saved in APR_DETL and MAIN_STOCK. Web: `ApprovalGrid.tsx:281-296` recomputes only NetAmt from the amounts already in the row, `approvalFine` keeps a non-empty Fine (`:228-233`), L Type starts blank, and `approvalRows.ts:361-375` saves what is in the row (KR_NET_WT, KR_FINE as typed). A tag made by the fixed Tag Opening (B33) carries worked values, so the tag pick is right; a typed Gross / Less / Rate / Lbr rate change, an item-picked line and a tag made before B33 give ITM_FINE 0, LBR_AMT 0, NET_AMT 0 (web TUR/00003, `C4-ai-fullgrid-web.png`). Add the row calculation on blur/Enter and save the worked columns; default L Type from the setting. Verify: tag Gr 5.25 Ls 0.25 Lbr 450 G: row Net 5.000, Fine 5.000, LbrAmt 2362.00; APR_DETL / MAIN_STOCK ITM_FINE 5, LBR_AMT 2362, KR_NET_WT 5; print Net Amount 2362.00. Details: [WIN2-BATCH-4 #b215](compare/findings/WIN2-BATCH-4.md#b215) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) Done (WP-V3F): row arithmetic in `lib/approvalRow.ts` (test `approvalRow.test.ts`, browser `approval-issue.row.arithmetic`); the tag-pick rate/amount fill stays B35. | C4-02 (Win(2) compare 2 Dec) Win(2) 2 Dec C8 data parity: the row arithmetic is now there on the web (Fine 10, LbrAmt 4,500) but the tag pick leaves ItRate and ItAmt at 0 (see B35), so APR_DETL NET_AMT is 4,500 against the desktop's 81,043 and the Approval Rpt Bill Amt differs; ITM_RATE, ITM_AMT and NET_AMT must be equal after the day-rate fill. Evidence: compare/findings/WIN2-BATCH-12.md#c8-04. | M | WP-V3F (Windows) |
|  [x] U224 | **Approval Isu / Rtn: after Save the desktop clears the form and opens the copies dialog; the web keeps the voucher with a "Saved" banner.** Desktop: no message; `CLEAR_DATA()` (next Vch No, empty party and grid) then the print choice Original / Duplicate / Triplicate with View / Print / Exit (`TR_APR_ISU.cs:6430-6445`; when opened from another form it closes instead). Web: `Saved — Approval Issue #3`, the voucher stays, the button becomes `Update #00003`, Print is a separate popup (`ApprovalVoucherForm.tsx:215-218, :243-249, :501`), so a second Save edits the saved voucher. Clear to a new voucher after Save and open the shared print choice as Sales does (D8: same content). Verify: Save an issue: new Vch No and empty lines, print choice shown. Details: [WIN2-BATCH-4 #u224](compare/findings/WIN2-BATCH-4.md#u224) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) Done (WP-V3F): Save clears and opens the Print Menu (browser `approval-issue.save.clears-and-print-menu`). | C4-03 (Win(2) compare 2 Dec) | M | WP-V3F (Windows) |
|  [ ] U225 | *(Left (20 Dec, owner/Windows lane): only the `N` untagged row of the TagNo help; needs the lab's MAIN_STOCK / BAR_DETL row of the tag-less Stock Adjust line (`C4-ai-taghelp-desk.png`) to decide what the web writes or lists (`lookup.ts:323-400`); blank Enter and `Duplicate Tag No` are done and tested (`approval-issue.tag.help-and-duplicate`).)* **Approval Isu: TagNo help differs: blank Enter does not open it, no `N` untagged row, `Duplicate Tag No` only at Save, no message for a tag not in stock.** Desktop: Enter on an empty TagNo opens the help (TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt) with a first row `N` per item for untagged stock; a tag chosen twice shows `Duplicate Tag No` at once (`TR_APR_ISU.cs:4795-4823, :5005`). Web: the modal help opens on F1 / unknown code since WP-X2F (`lib/lookupHelp.ts:95-105`) but `ApprovalGrid.tsx:431-438` does not make the picker `required`, so blank Enter moves on (`LookupPicker.tsx:52-54`); the list has no `N` row (`lookup.ts:323-400`); a repeated tag is refused only by the API at Save; an unknown tag stays in the cell silently. Verify: Enter on an empty TagNo shows the list with design, weights and `N`; picking a tag twice shows `Duplicate Tag No`. Details: [WIN2-BATCH-4 #u225](compare/findings/WIN2-BATCH-4.md#u225) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) Partly done (WP-V3F): blank Enter opens the help and `Duplicate Tag No` shows at once (browser `approval-issue.tag.help-and-duplicate`). OPEN: the first `N` row. Searched: the Lite and 2026 `TR_APR_ISU.cs` TagNo help queries (`:4756-4760`, `:4949-4953`, `:5012`: MAIN_STOCK LEFT JOIN BAR_DETL LEFT JOIN ITEM_MAST, `HAVING SUM(sign x VCH_SRNO) > 0`, no UNION or literal `N`); `MS_HELP` only displays `RsDg`. The `N` row is data, not a built row: a tag-less line is saved with `TAG_NO = 'N'` (`TR_APR_ISU.cs:6194`, `TR_TAG_CAN.cs:5127-5130`), so the lab's tag-less Stock Adjust "+" line (weights 2.000, `C4-ai-taghelp-desk.png`) listed as `N`. The web query (`lookup.ts:323-400`) lists any BAR_DETL row with a positive balance, so it shows an `N` row when the same data exists; no per-item synthetic row is wanted. Re-check with a tag-less Stock Adjust on the web, then close. *(WP-V3F round 2: browser check done with a tag-less Stock Adjust '+' line saved on the web: the TagNo help does NOT list an `N` row. The web writer posts that line to MAIN_STOCK with TAG_NO N and VCH_SRNO 0 and no BAR_DETL row, and `lookupAvailableTags` (`lookup.ts:323-400`, `barTagAvailableSql`) needs a BAR_DETL row with a positive VCH_SRNO balance; the desktop help query sums `sign x VCH_SRNO` over MAIN_STOCK, so its `N` row only exists when the lab's tag-less stock row carries a non-zero VCH_SRNO. Needs the lab row (MAIN_STOCK / BAR_DETL of the `N` line in `C4-ai-taghelp-desk.png`) to decide what the web must write or list.)* *(WP-S4B: re-read TR_TAG_CAN.cs:5115-5200 and TR_APR_ISU.cs:4750-4762: a tag-less line is written with TAG_NO 'N' and VCH_SRNO from grid column 40 (blank, so 0), which the help sum `sign x VCH_SRNO > 0` would not list; whether the lab's `N` row exists therefore depends on data the sources do not show. Still OPEN, needs the lab's MAIN_STOCK row of the tag-less Stock Adjust line.)* | C4-04 (Win(2) compare 2 Dec) *(Win(2) verify round 2, 20 Dec, main 853daa9e: DESKTOP CONFIRMED: the Approval Isu TagNo help lists TagNo N rows first, from the ordinary query, not a literal (TR_APR_ISU.cs:4949-4953 HAVING SUM(signed VCH_SRNO) > 0, ORDER BY TAG_NO; Next23 MAIN_STOCK + BAR_DETL 046/00001 and 046/00003 SR 2, TAG_NO N, non-zero VCH_SRNO, EMP_ISU N, written by Sales Return restocking an untagged piece; tag-less Stock Adjust and opening lines have VCH_SRNO 0 and do not show). Web still lists no N row although it holds the same shape (MAIN_STOCK + BAR_DETL SRT/00005 TAG_NO N, VCH_SRNO 14): lookupAvailableTags / barTagAvailableSql skip it; the web help also has Mrp where the desktop has DesignNoL. Evidence V-U225-desk.png, V-U225-web.png; detail WIN2-VERIFY-2 V6-01.)* | S | WP-V3F (Windows) |
|  [x] U226 | **Approval Isu / Rtn: Enter order differs: Employee and Vch Desc come before the lines on the web, after them on the desktop; read-only boxes are tab stops.** Desktop: Vch No (Enter loads a saved number; F1 list, Up/Down last/first) -> Date -> (Isu No on the return) -> Party -> grid -> Esc -> Employee -> Vch Desc -> Save (`TR_APR_ISU.cs:7188-7212, :7222-7240, :7355, :7467, :7504-7512, :6694-6710`); time and day are display only. Web: Vch No, Load, Book, Date, Hidden Vch No, Time, Day, Year, Location, Party Code, Party Name, Employee Code, Employee Name, Vch Desc, then the grid: about 45 Tab stops (`ApprovalVoucherForm.tsx:279-445`, read-only inputs `:328-352`). Make Enter go Vch No -> Date -> Party -> first line, put Employee / Vch Desc after the lines (Esc from the grid), and skip the read-only boxes. Verify: from Vch No, two Enters reach Party and three the first TagNo. Details: [WIN2-BATCH-4 #u226](compare/findings/WIN2-BATCH-4.md#u226) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) Done (WP-V3F): Enter order (browser `approval-issue.enter.order`). | C4-05 (Win(2) compare 2 Dec) | S | WP-V3F (Windows) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55710'; $env:PARITY_API_PORT='55711'; $env:PARITY_WEB_PORT='55712'; $env:PARITY_TEST_PROJECT='wp-v3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55711"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V3.md (this brief) first.
Work only in this worktree on branch agent/wp-v3-approval-isu-rtn; use port slot 11 (PARITY_TEST_PORT=55710, API 55711, web 55712).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
