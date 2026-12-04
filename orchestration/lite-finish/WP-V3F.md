# WP-V3F — Approval Isu / Rtn follow-up (after WP-V3, PR #371)

Split from WP-V3 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v3f-approval-follow-up` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=56030`, `PARITY_API_PORT=56031`, `PARITY_WEB_PORT=56032`, `PARITY_TEST_PROJECT=wp-v3f` |
| Files you own | `modules/approval*`, `modules/tour/approval*`, `ApprovalVoucherForm.tsx`, `ApprovalGrid.tsx`, `ApprovalReturnSource.tsx`, their tests |
| Closes | B215, U224, U225, U226 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

Start from main after PR #371 merged (WP-V3 asked for these to be a follow-up PR). B215 is a calculation change (Net Wt, Fine, labour amount, default L Type on the Approval Isu row): port the desktop row arithmetic line by line and prove it with DB and browser cases.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] B215 | **Approval Isu: the row does no Net Wt, Fine, Labour amount or default L Type arithmetic; typed edits and tag-less lines save fine 0 and amount 0.** Desktop `CommPassTotal` runs on every cell left: NetWt = GrWt - LsWt (when Gross changed or Ls and Gr are set, `TR_APR_ISU.cs:3955-3992`), Fine = (Net + GhtWt) x (Touch + West%)/100 or Net + GhtWt when both are 0 (`:4008-4067`), ItAmt by rate type (`:4184-4196`), LbrAmt by L Type: P pcs x rate, N net (+ ght unless `MsLbrWithGht` N) x rate, K (net + ght) x rate/1000, else gross x rate, `Math.Round(x, 0)` half to even (`:4228-4270`), NetAmt = ItAmt + LbrAmt + OthAmt + Mrp - LDisc, 1 decimal (`:3942`); L Type of a new row = the company setting `MsLbrType` (`:3413`); KrNwt = GrWt - KrLs (`:3979`). Desktop 018/00001: Gr 5.25, Ls 0.25, Lbr 450 G gives Net 5.000, Fine 5.000, LbrAmt 2362, NetAmt 2462 (with Oth 100), saved in APR_DETL and MAIN_STOCK. Web: `ApprovalGrid.tsx:281-296` recomputes only NetAmt from the amounts already in the row, `approvalFine` keeps a non-empty Fine (`:228-233`), L Type starts blank, and `approvalRows.ts:361-375` saves what is in the row (KR_NET_WT, KR_FINE as typed). A tag made by the fixed Tag Opening (B33) carries worked values, so the tag pick is right; a typed Gross / Less / Rate / Lbr rate change, an item-picked line and a tag made before B33 give ITM_FINE 0, LBR_AMT 0, NET_AMT 0 (web TUR/00003, `C4-ai-fullgrid-web.png`). Add the row calculation on blur/Enter and save the worked columns; default L Type from the setting. Verify: tag Gr 5.25 Ls 0.25 Lbr 450 G: row Net 5.000, Fine 5.000, LbrAmt 2362.00; APR_DETL / MAIN_STOCK ITM_FINE 5, LBR_AMT 2362, KR_NET_WT 5; print Net Amount 2362.00. Details: [WIN2-BATCH-4 #b215](compare/findings/WIN2-BATCH-4.md#b215) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) | C4-02 (Win(2) compare 2 Dec) | M | WP-V3 |
- | [ ] U224 | **Approval Isu / Rtn: after Save the desktop clears the form and opens the copies dialog; the web keeps the voucher with a "Saved" banner.** Desktop: no message; `CLEAR_DATA()` (next Vch No, empty party and grid) then the print choice Original / Duplicate / Triplicate with View / Print / Exit (`TR_APR_ISU.cs:6430-6445`; when opened from another form it closes instead). Web: `Saved — Approval Issue #3`, the voucher stays, the button becomes `Update #00003`, Print is a separate popup (`ApprovalVoucherForm.tsx:215-218, :243-249, :501`), so a second Save edits the saved voucher. Clear to a new voucher after Save and open the shared print choice as Sales does (D8: same content). Verify: Save an issue: new Vch No and empty lines, print choice shown. Details: [WIN2-BATCH-4 #u224](compare/findings/WIN2-BATCH-4.md#u224) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) | C4-03 (Win(2) compare 2 Dec) | M | WP-V3 |
- | [ ] U225 | **Approval Isu: TagNo help differs: blank Enter does not open it, no `N` untagged row, `Duplicate Tag No` only at Save, no message for a tag not in stock.** Desktop: Enter on an empty TagNo opens the help (TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt) with a first row `N` per item for untagged stock; a tag chosen twice shows `Duplicate Tag No` at once (`TR_APR_ISU.cs:4795-4823, :5005`). Web: the modal help opens on F1 / unknown code since WP-X2F (`lib/lookupHelp.ts:95-105`) but `ApprovalGrid.tsx:431-438` does not make the picker `required`, so blank Enter moves on (`LookupPicker.tsx:52-54`); the list has no `N` row (`lookup.ts:323-400`); a repeated tag is refused only by the API at Save; an unknown tag stays in the cell silently. Verify: Enter on an empty TagNo shows the list with design, weights and `N`; picking a tag twice shows `Duplicate Tag No`. Details: [WIN2-BATCH-4 #u225](compare/findings/WIN2-BATCH-4.md#u225) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) | C4-04 (Win(2) compare 2 Dec) | S | WP-V3 |
- | [ ] U226 | **Approval Isu / Rtn: Enter order differs: Employee and Vch Desc come before the lines on the web, after them on the desktop; read-only boxes are tab stops.** Desktop: Vch No (Enter loads a saved number; F1 list, Up/Down last/first) -> Date -> (Isu No on the return) -> Party -> grid -> Esc -> Employee -> Vch Desc -> Save (`TR_APR_ISU.cs:7188-7212, :7222-7240, :7355, :7467, :7504-7512, :6694-6710`); time and day are display only. Web: Vch No, Load, Book, Date, Hidden Vch No, Time, Day, Year, Location, Party Code, Party Name, Employee Code, Employee Name, Vch Desc, then the grid: about 45 Tab stops (`ApprovalVoucherForm.tsx:279-445`, read-only inputs `:328-352`). Make Enter go Vch No -> Date -> Party -> first line, put Employee / Vch Desc after the lines (Esc from the grid), and skip the read-only boxes. Verify: from Vch No, two Enters reach Party and three the first TagNo. Details: [WIN2-BATCH-4 #u226](compare/findings/WIN2-BATCH-4.md#u226) Spec: [spec C4-approval-isu.md](compare/findings/specs/C4-approval-isu.md) | C4-05 (Win(2) compare 2 Dec) | S | WP-V3 |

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
You are implementing WP-V3F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V3F.md (this brief) first.
Work only in this worktree on branch agent/wp-v3f-approval-follow-up.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
