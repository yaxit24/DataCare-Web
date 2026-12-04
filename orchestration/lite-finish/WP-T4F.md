# WP-T4F — **(Mac)** Follow-up of merged WP-T4: Tour Sale link regression, approval book 018 and quotation book 434 rules, the leftover date default

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t4f-mac-follow-up-of-merged-wp-t4-tour-sale` (own worktree, from `origin/main`) |
| Port slot | 33 — `PARITY_TEST_PORT=55930`, `PARITY_API_PORT=55931`, `PARITY_WEB_PORT=55932`, `PARITY_TEST_PROJECT=wp-t4f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/rateCut.ts` (links condition), `modules/sales/wholesaleLinks.ts`, `rateCutBookingDrawDown.ts` (the employee-issue exemption), `routes/wholesaleSaleLinks.ts` (quotation import); for U221, the Wh Sales screen WP-T4 owned: `components/WholesaleVoucherForm.tsx`, `useWholesalePartyNav.ts`, `test/features/modules/wholesaleSale*.mjs`, and the walk-in flag of `modules/masters/lookup.ts` (`walkInParty.ts`) |
| Closes | B129, U221, B219, U237 |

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
|  [x] B129 | WP-T4 follow-up (#360 merged with the review open): **Tour Sale now runs the Wh Sales approval/order link updates** — `rateCut.ts:1997-1999` sets `links` for every non-bullion workflow including bookGuard 'tour-sale' (`tourSale.ts:19,27`); limit it to 'wholesale-sale'. Also: the approval import changes approval rows for any APR ISU book (desktop only book 018, TR_WH_SALE.cs:13343, :13573) and the quotation import lists any book (desktop 434, :17436-17441); `rateCut.ts:2001` still defaults the date with `new Date()`. Rows B05, G11, G13 are partly done (see the review on #360). Done (WP-T4F): `saleLinkKind` in `wholesaleLinks.ts` picks the statements a workflow runs. Wh Sales and Rate Cut, the same form (`MDI_FORM.cs:8113-8116`), run the order, approval and tag statements of `TR_WH_SALE` on save, edit and delete (`:13341-13346`, `:13571-13577`); Tour Sales runs its own (`TR_TOUR_SALE.cs:11242-11249`, `:11381-11390`: the order line, the `APR_DETL` line of BOOK_NAME 'EMP ISU' closed with `EMP_SALE` and the sale as its return reference, `BAR_DETL.EMP_ISU`) and never `APR_ISU` or an Approval Issue line; the quotation document and the bullion sale run none. **Books 018 and 434:** the one book is the company's, resolved in `BOOK_DATA` as the URD purchase book resolves 043 / 044: the desktop's number when the company has that book of the class (`APR ISU`, `WH QUOT`), else its first book of the class (`resolveStandardBookTx`; web companies number their own books, `seedCompany.ts` TUR / WHQ, and the standards forbid literal codes). A second Approval Issue book's lines are not billed or reopened (its approval can still be imported, as in the desktop); a second Wh Quotation book's quotations are not listed, imported or consumed. **The date:** `rateCut.ts` has defaulted it through the business clock since WP-X3 (`voucherDate`), pinned now by a test on a frozen clock in a fixed zone; the form's default is the operator's day, the desktop's `MsSysDate` (the PC's clock, `MS_OPNCOMP.cs:1366`), pinned by a browser case. Also fixed, found by the write-set tests: the order link names the bill's location, a Tour Sale line naming an employee issue is no longer refused as a missing bullion booking, and an edit no longer writes `APP_TRFR`, so an unchanged save changes nothing. Tests: `tourSaleLinks`, `rateCutLinks` (Wh Sales and Rate Cut) and `wholesaleLinks` (`*.routes.db.test.ts`: create, reopen, unchanged save, edit, delete, same-number sentinels, broken links). Differences: desktop-adaptations.md. **Left open:** the other points of the #360 review are B144. | Mac QA 1 Dec | S | WP-T4 (follow-up) |
|  [x] U221 | **Wh Sales: Enter on Party goes to Party Name, which has no Enter handler** (dead end). The desktop goes from Party to grid cell 1 and enters the name box only for the walk-in `00045` (`TR_WH_SALE.cs:14683-14703`; web `WholesaleVoucherForm.tsx:994-999`). From source only (desktop Wh Sales not run yet). Verify: Party 100206 Enter → TagNo, Issue line 1. Medium. Done (WP-T4F): Enter on a party goes to the TagNo cell of issue line 1, typed code or code taken from the list; the walk-in party goes to Party name first and Enter there goes to the same cell (`WholesaleVoucherForm.tsx`, `useWholesalePartyNav.ts`). The walk-in comes from the account lookup (`isWalkIn`, `masters/walkInParty.ts`: `00045`, or `WALKIN` in a provisioned company), not from a code in the screen. The desktop's "Creat New Addres ?" question on Party name is not asked (desktop-adaptations.md). Rate Cut, Wh Quotation and Tour Sales share the form and the rule (`TR_TOUR_SALE.cs:12362`). | Win(2) compare 1 Dec (C2-08) | S | WP-T4 (follow-up) |
|  [x] B219 | **Wh Sales: the web opens with Employee and Conv % empty, so `EMP_CODE` and `CONV_PRC` are not saved; the desktop opens with Employee 001 and Conv % 99.50.** Desktop: every new voucher sets Conv % `99.50` and Employee `001` (blank when `MsEmpCodeMendetry = 'Y'`; the user's employee when `MsEmpAsUser = 'Y'`) (`TR_WH_SALE.cs:12013-12020, :12146-12150`), and save writes `RATE_CUT_DATA.EMP_CODE`, `CONV_PRC`, `RATE_CUT_ISU.EMP_CODE`, `MAIN_STOCK.EMP_CODE` (`:12973, :13027, :13154, :13325`): Lite desktop 034/00001 EMP_CODE 001, CONV_PRC 99.5 (`r2-wh-esc2-desk.png`). Web: the initial header has `empCode: ''` and `convPct: ''` (`lib/wholesaleVoucher.ts:338, :343`), so WHS/00003 has no EMP_CODE and no CONV_PRC (the writers `rateCut.ts:1204, :1260` take what the form sends). Money and stock rows are equal on both. Open the form with the same defaults (Conv % 99.50; Employee from the company settings: 001, blank when employee is mandatory, the user's employee when employee-as-user is on), and send them. Verify: new Wh Sales shows Employee 001 and Conv % 99.50; after Save `RATE_CUT_DATA.EMP_CODE = 001`, `CONV_PRC = 99.5`. Evidence: [WIN2-BATCH-6 #c2](compare/findings/WIN2-BATCH-6.md#c2)-15 (`r2-wh-esc2-desk.png`, `r2-wh-saved-desk.png`, `r2-wh2-before-save-web.png`, `r2-wh2-saved-web.png`)  Done (WP-T4G): the blank voucher opens with Conv % 99.50 (`lib/wholesaleVoucher.ts` blankVoucher, TR_WH_SALE.cs:12013; it is the shared form's, so Rate Cut, Wh Quotation and Tour Sales open with 99.50 too, as their desktop forms do, `TR_TOUR_SALE.cs:9926`) and, on Wh Sales, the Employee from `GET /wholesale-sales/entry-helps` — 001, nothing when `CO_SET.EMP_CODE_MANDATORY` is Y, the user's employee when `CO_SET_NEW.EMP_AS_USER` is Y (`wholesaleEntryHelps.ts`; applied only while the box is blank and again on every New; Rate Cut, Wh Quotation and Tour Sales keep their blank Employee box, a recorded adaptation and an open follow-up); the save sends them, so `RATE_CUT_DATA.EMP_CODE = 001`, `CONV_PRC = 99.5`, and the `RATE_CUT_ISU` lines and `MAIN_STOCK` carry 001 (`:12973`, `:13027`, `:13154`; `Ac_Stock.cs:146`). Tests: `wholesaleEntryDefaults.routes.db.test.ts`, the two `defaults.*` wholesale-sale browser cases (`wholesaleSaleHeader.mjs`) and `wholesaleVoucher.test.ts`. | S | WP-T4F |
|  [x] U237 | **Wh Sales header: Enter on Date stops, no West % box, and the Enter order differs (desktop Date, Item Type, West %, Ref No, Ac Code, TagNo).** Desktop: Enter on Vch No and Vch Date moves on (`SetDate`, then `SendKeys {TAB}`, `TR_WH_SALE.cs:14426-14449`; the order is the designer TabIndex: Vch No 0, Date 1, Ref No 3, Ac Code 4, `:4696, :4669, :5091, :4976`) through Item Type and the header West % to Ref No and Ac Code, then TagNo of line 1 (`:14683-14703`); the header West % is copied into each new line's West % (`:8372-8374, :10686-10689`). Web: the Date is the page's own native date input (`WholesaleVoucherForm.tsx:943-947`) and Enter in it does nothing (B121 covers the shared header only, not screens with their own date box); there is no West % box in the header (West % is only a grid column); Bill No and Item Type come in another order. Make Enter on Date move to Item Type, add the header West % after Item Type and let new lines take it, order Item Type, West %, Bill No, Party. Verify: Vch No Enter, Enter, Enter, Enter, Enter, type party Enter lands on TagNo Issue line 1; West % 1.5 in the header gives West % 1.50 on a new line. Evidence: [WIN2-BATCH-6 #c2](compare/findings/WIN2-BATCH-6.md#c2)-16 (`r2-wh-esc2-desk.png`, `r2-wh-open-web.png`, `r2-wh-party-desk.png`, `r2-wh-party-web.png`)  Done (WP-T4G): the header order is Vch No, Date, Item Type, West %, Bill No, Party (`WholesaleVoucherForm.tsx`): Enter on the date moves to Item Type (`:14440-14449`), on Item Type to the new West % box (`:16145-16157`), on West % the box formats 0.00, fills the issue grid's last row and moves to Bill No (`:17335-17355`), on Bill No to Party (`:15764-15772`), and Party's Enter still goes to TagNo of issue line 1 (U221); every new issue row takes the header West % (`seededWestPct`, `:8372-8374`) and the West % of a picked or typed tag is overridden, its fine recomputed (`lineFromTag`, `:10686-10692`); the box is never saved and a New empties it (a recorded adaptation). Not built: the box's F1 in edit mode, "Update All Item Westage Adjust" (`:17275-17334`). Tests: three wholesale-sale browser cases at 1366x768 (`wholesaleSaleHeader.mjs`) and `wholesaleVoucher.test.ts`. | S | WP-T4F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55930'; $env:PARITY_API_PORT='55931'; $env:PARITY_WEB_PORT='55932'; $env:PARITY_TEST_PROJECT='wp-t4f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55931"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T4F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T4F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T4F.md (this brief) first.
Work only in this worktree on branch agent/wp-t4f-mac-follow-up-of-merged-wp-t4-tour-sale; use port slot 33 (PARITY_TEST_PORT=55930, API 55931, web 55932).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
