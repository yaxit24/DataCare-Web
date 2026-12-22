# WP-A2F — **(Mac)** Follow-up of merged WP-A2: Enter on the shared voucher Date box advances, save refusals shown at the top, F-key strip fits

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-a2f-mac-follow-up-of-merged-wp-a2-enter-on-t` (own worktree, from `origin/main`) |
| Port slot | 29 — `PARITY_TEST_PORT=55890`, `PARITY_API_PORT=55891`, `PARITY_WEB_PORT=55892`, `PARITY_TEST_PROJECT=wp-a2f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/VoucherChrome.tsx`, `DesktopDateInput.tsx`, the shell message area, `FormKeys.tsx` strip |
| Closes | B121, U100, U101 |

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
|  [x] B121 | *(WP-A2F: Enter in the shared header follows each desktop form: Date → Ref No → the party on Sales, Purchase, both quotations, Consi Purc and the four repair forms (TR_SALE.cs:17136-17160, :19450-19457; TR_PURC.cs:14441-14473; TR_REP_REC.cs:5242-5266, :6165-6172); Date → the tag entry on Physical Stock and Stone/Dm-Cf (TR_PHYSTK.cs:4379-4390); Employe → Bank → Vch Desc → Save focused (TR_REP_REC.cs:5496-5543); never onto the action bar. Browser cases for all eleven VoucherChrome screens (voucher-shell module). Screens with their own date box, Hallmark Purchase included, take the shared box in their lanes (U08).)* **Enter on the shared voucher Date box does nothing**, so keyboard entry stops at the date on Sales, Purchase and the other screens using the shell: `VoucherChrome.tsx:108` renders DesktopDateInput without `onAdvance` (DesktopDateInput.tsx:51, :135). Desktop moves on from the date (TR_SALE.cs:17136-17160). **High.** | Mac QA 1 Dec | S | WP-A2 (follow-up) |
|  [x] U100 | *(WP-S5, 20 Dec: also fixed: Purchase Rtn, Wh Sales Return and Tag Cancel say "Duplicate Tag No" (TR_KR_ISU.cs:3363, TR_TAG_CAN.cs:3933), Fine Jv with fewer than two accounts says the Contra Dr/Cr text (TR_CONTRA.cs:2694).)* *(WP-M1, 20 Dec: re-audit of every Lite writer done by comparing each `MsgBox("...")` literal in the NextDm `TR_*.cs` of the Lite menus with the web texts; every literal is now in the web except cell prompts, "Record is Deleted", "Please Save This Voucher Then Effect...." and the single-client branches (`SSRegSrNo` XX000XXXX, XX000XXXX, XX000XXXX, XX000XXXX, XX000XXXX, XX000XXXX, XX000XXXX). Fixed here, each with an API DB test and, where the text shows on a screen, a browser case: Sales blank item code with a weight/labour/MRP says "Please Select Item Code In Row N and Try......" (TR_SALE.cs:14848-14852 NextDm, `assertSaleItemCodes`; the item master lookup moved from `sales.ts` into `saleItemMasters.ts`, behaviour unchanged; the Sales page now sends such a row so the server can refuse it; browser `sales-invoice.refusal.blank-item-code`); Stock In/Out mandatory employee, outside-year text and "Please Select Transfer Loction An Try  ...." (TR_INOUT.cs:7445, :7464, :7494); Order Cancel company type B on a new voucher (TR_SL_ORD_ADJ.cs:3448; browser `order-cancel.refusal.company-type-b`); Wh Sales Return company type B and the outside-year text (TR_WH_SALE_RTN.cs:7137, :7149); Tag Opening "Duplicate Entry" for the same Mfg No + Mfg Srno on two rows (TR_TAG_OPBL.cs:8196 NextDm = :8305 main; browser `tag-opening.refusal.duplicate-entry`). Not changed, with the reason: "Duplicate Design No" (:8663, :8672) runs only for client XX000XXXX; Item Opening has no date refusal in the desktop (TR_ITM_OPBL.cs has no date MsgBox) and none in the web (stock date is the day before the year opens, `itemOpening.test` STOCK_DATE), so nothing to copy. Still open: Party Opening data types (TR_AC_OPBL.cs:2644 "Please Select Data Type = A or Data Type = B and try You Cant Change in Data Type = C ...." on a save in data type C; :2525 "Plese Select Data Type A or B then Try..." when no type): the web session reports 'C' whenever the data-types feature is off (`sessionDataType`, dataTypeAccess.ts) and the writers read C as A, so refusing C would block every tenant without the feature; needs the feature flag at the writer (owner decision: refuse C only when the feature is on). Not ticked for that reason.)* *(Left (20 Dec): wording done and tested for Sales Order, Bullion Sale, Card Receipt, Dhrn issue/interest (`partyRefusalText.test.ts`), also in code for Sales/Hallmark (`sales.ts:608`), Wh Sales rate cut, Purchase, Purchase Rtn, Repair receipt, Dhrn receipt. Not proven: that every other Lite writer's refusal text equals its desktop MsgBox (no audit list; e.g. Wh Sales normal save TR_WH_SALE.cs:12854 has no named web test). Check: list each Lite screen's save-refusal strings against its TR_*.cs MsgBoxes and add a case per mismatch; top-of-screen placement is the shell's (WP-A2F).)* *(WP-S4B: "Please Insert Party and try" now on Sales Order (TR_SALE_ORD.cs:9040), Wh Sales rate cut (TR_WH_SALE.cs:12854), Purchase Rtn (TR_KR_ISU.cs:4992), Bullion Sale (TR_BUL_SALE.cs:8773), Card Receipt (TR_CARD_REC.cs:3234), Dhrn issue / receipt (TR_DHRN_ISU.cs:5118, TR_DHRN_REC.cs:6084), Dhrn interest (TR_DHRN_INTREC.cs:4669), Repair receipt (TR_REP_REC.cs:4619); test `partyRefusalText.test.ts`. Open: the top-of-screen placement for the remaining writers is the shell's (WP-A2F), the other desktop party texts belong to screens outside the Lite menus.)* *(WP-S1 sweep: left open. The other writers' wording and Sales Order ("Please Insert Party and try", TR_SALE_ORD.cs:9040) stay open: Sales Order files are Windows-owned (G07) and PR #372 changes salesOrder.ts.)* *(WP-A2F: after a save the shell pins the screen's refusal box to the top of the work area on every screen, visual only (no MsgBox modality, no focus move, desktop-adaptations.md); Sales and Purchase refuse an empty bill with the desktop texts "Please Insert Party and try", "Please Insert Item Value Nat Amount  = 0 and try" and "Please Insert Party Entry And Try....." (TR_SALE.cs:15076-15094, TR_PURC.cs:12845-12851, :12897-12904). Open: the other writers' wording. Sales Return: done in WP-S1 (an empty form is told "Please Insert Item Value and try" first, TR_SALE_RTN.cs:12398-12405; a bill with a value and no party is refused with "Please Insert Party and try" after it, a web guard because the desktop save has no party check; `saleReturnResiduals.db.test.ts` red then green and browser case `sales-return.refusal.empty-form`). Tag Opening: not a gap, the desktop has no message for an empty grid (TR_TAG_OPBL.cs:10735-10990 saves nothing and clears), so the web guard "tag opening requires at least one tag line" has no text to copy; it stays and is recorded in desktop-adaptations.md. Sales Order says "Customer is required" where TR_SALE_ORD.cs:9040 says "Please Insert Party and try", WP-T3: still open, `salesOrder.ts` is changed by open PR #372.)* Save refusals appear below the fold: Sales ("at least one line item is required"), Sales Return and others render the message under the items grid, off screen at 1366×768, with nothing at the top where the operator is. Desktop shows a MsgBox in front of the form. Show it in the shared shell (and use the desktop texts). | Mac QA 1 Dec *(Win(2) verify round 2, 20 Dec: Purchase Rtn matches. Still open: Sales Order shows Customer is required (client check lib/tourOrderForm.ts:371) where the desktop shows Please Insert Party and try (TR_SALE_ORD.cs:9040); Wh Sales keeps Save disabled until a party is typed (WholesaleVoucherForm.tsx:549 canSave) where the desktop Save is live and shows the same box (TR_WH_SALE.cs:12854); Sales Return shows the browser bubble on Orig Book where the desktop shows Please Insert Item Value and try (TR_SALE_RTN.cs:12398-12405). Evidence V-U100-salesorder-desk.png, V-U100-whsales-desk.png; detail WIN2-VERIFY-2 V7-02.)* *(Win(2) verify round 3, main ad98fa0c with #470 and #474: the three round-2 leftovers are unchanged: Sales Order Customer is required (lib/tourOrderForm.ts:371 still on main), Wh Sales Save disabled until a party is picked, Sales Return browser bubble on Orig Book instead of Please Insert Item Value and try. Evidence V10-U100-*-web.png; detail WIN2-VERIFY-3 V10-03..05.)* *(WP-S7, 20 Dec: round-3 leftovers fixed. Sales Order and Tour Order say "Please Insert Party and try" (`tourOrderPayload`, TR_SALE_ORD.cs:9040, TR_TOUR_ORD.cs:7220; browser `sales-order.refusal.no-party-desktop-text`); Wh Sales Save is always live and the API refuses with the same text, focus back to Party (TR_WH_SALE.cs:12854-12858; `wholesale-sale.u100.save-live-party-refusal`); Sales Return Orig Book is no longer a required control, so an empty Save reads "Please Insert Item Value and try" (TR_SALE_RTN.cs:12398-12405; `sales-return.refusal.empty-form-no-browser-bubble`). Left with Windows: Party Opening data type C.)* *(Win(2) round 4: the three round-2 leftovers now show the desktop texts (V11). DESKTOP ANSWER: the Party Opening data type C refusal (TR_AC_OPBL.cs:2652-2655, NextDm :2644) is never reachable on Lite: it fires only on an empty hidden tDataType box, which Lite always fills with A (:2499-2520); Ctrl+A/B/C is A/E only (MDI_FORM.cs:12721-12745); a desktop opening saved Data Are Saved. with DATA_TYPE A.)* | S | WP-A2 (follow-up) |
|  [x] U101 | *(WP-A2F: the strip keeps one row fitted to the width on every Lite screen that shows it, at 1366 and 1512 px; what does not fit is under More, and all 18 accelerators the desktop binds stay reachable, MDI_FORM.cs:12458-12530.)* The compact F-key strip (WP-A2) overflows to the right and is clipped ("Ctrl+F5 Bill-") on Sales, Books and others at 1512 px; more at 1366. | Mac QA 1 Dec | S | WP-A2 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55890'; $env:PARITY_API_PORT='55891'; $env:PARITY_WEB_PORT='55892'; $env:PARITY_TEST_PROJECT='wp-a2f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55891"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-A2F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-A2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-A2F.md (this brief) first.
Work only in this worktree on branch agent/wp-a2f-mac-follow-up-of-merged-wp-a2-enter-on-t; use port slot 29 (PARITY_TEST_PORT=55890, API 55891, web 55892).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
