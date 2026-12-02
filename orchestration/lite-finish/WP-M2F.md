# WP-M2F — Tag Cancel / Stock Adjust / Tag Opening follow-up (after merged WP-M2)

Split from WP-M2 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m2f-tag-cancel-stock-adjust-follow-up` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=56000`, `PARITY_API_PORT=56001`, `PARITY_WEB_PORT=56002`, `PARITY_TEST_PROJECT=wp-m2f` |
| Files you own | `modules/stock/*` (Tag Cancel, Stock Adjust, Tag Opening, Only Tag Entry), their pages and tests |
| Closes | B143, U227, U228, U229, U230, U231, U233 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

WP-M2 merged on 2 December (#359). These rows came from the Mac QA and the Win(2) desktop comparison after it. Keep the business clock rule (fixtures/businessClock.mjs) in every browser case.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] B143 | F1 help that still answers one page: the Stock Adjust and Tag Cancel lot boxes (`TagCancelForm.tsx:714` → `modules/stock/stockAdjustLots.ts:72`, at most 100 rows, 50 by default) and the repair screens' open lines (`routes/txn.ts:3149`, `:3254`, `:3363`, `Number(q.limit ?? 50)`) do not read `help=Y`, so their help lists the first 50 rows while the desktop help lists its whole query (MS_HELP.cs:1745-1852; U125). | WP-X2F 2 Dec | S | WP-M2 (follow-up) |
- | [ ] U227 | **Tag Opening / Only Tag Entry: the Enter order starts at Tag No then Item and has no LCode / LType cells; the desktop starts at ItCode and defaults L Type from the company setting.** Desktop order: ItCode (Enter opens the item list ItemName, ItCode, Group) -> TagNo (filled) -> Counter -> Design -> Size -> HuId -> Pcs -> GrWt (then stones) -> LsWt -> NetWt -> LCode -> LType (default `MsLbrType`, G on the demo company) -> LbrRate -> LbrAmt -> OthAmt ..., columns hidden per company setup (`TR_TAG_OPBL.cs:5060-5230, :5555`). Web on main (after WP-M2): Tag No (auto) -> Item -> Ctr -> Design -> Size -> Pcs -> Gross -> Ls Wt -> Net -> Touch% -> Fine -> Lbr% -> LbrRate -> OthAmt -> MRP; L Type / LCode / LbrAmt only in the "desktop fields" panel with a blank L Type default (`tag-opening/page.tsx:1131-1200`, `blank()` `:317`); the save button reads `Load Opening Stock`. Put ItCode first, add LCode / LType (default from the setting) / LbrAmt to the visible row, hide Touch / West / Fine by the company column setup, and name the button `Save`. Verify: with the listed keystrokes the cursor visits the cells in that order. Details: [WIN2-BATCH-4 #u227](compare/findings/WIN2-BATCH-4.md#u227) Spec: [spec C4-tag-opening.md](compare/findings/specs/C4-tag-opening.md) | C4-07 (Win(2) compare 2 Dec) | S | WP-M2 (follow-up) |
- | [ ] U228 | **Tag Cancel / Stock Adjust, Vch No box: Enter on the new number shows "voucher not found: 00002" and stays; the F1 list is mouse-only.** Desktop: Vch No is read-only (`TR_TAG_CAN.cs:1509, :4676`); Enter runs `DISPLAY_DATA` (`:5667-5688`), and a number with no voucher goes quietly to Vch Date (`:4906-4910`); Enter in the date puts the cursor on TagNo row 1 (`:5707-5719`); F1 opens the modal MS_HELP list VchNo, VchDate, PartyName, VchDesc, User, Up/Down choose, Enter loads and puts the cursor on Vch Date (`BtnF1_Click :5475-5504`); Up / Down in the box step to the next / previous voucher (`:5726-5790`). Web: the box is editable (`TagCancelForm.tsx:826-829`), Enter calls `load()` (`:830-833`) and the red line `voucher not found: 00002` appears with the cursor still in the box; the date is a native date input with no Enter handler (`:878-884`); F1 opens an inline table with a `Lines` column whose rows take a mouse click only (`:928-960`). Make the box read-only; Enter on a number with no voucher moves to Vch Date with no message or request; Enter in the date goes to the first TagNo cell; F1 opens the shared `HelpDialog` (modal, type-ahead, Up/Down, Enter) with the five desktop columns and no `Lines`. Related: U08 (typed date), B143. Verify: open Tag Cancel, Enter, Enter: no red text, no 400 in the network log, cursor in TagNo row 1; F1, Down, Enter loads the second voucher without the mouse. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-08 (`C4-tc2-open-desk.png`, `C4-tc2-f1list-desk.png`, `C4-tc3-enterwalk-web.png`, `C4-sa3-vchno-enter-web.png`, `C4-tc3-f1list-web.png`) | M | WP-M2 (follow-up) |
- | [ ] U229 | **Tag Cancel / Stock Adjust: after Save or Update the desktop clears to the next voucher and opens the copies dialog; the web keeps the voucher loaded as `Update`, with the "Saved" line below the fold.** Desktop: no message; `CLEAR_DATA()` (next Vch No, date back to today, empty grid) then the print choice Original / Duplicate / Triplicate with View / Print / Exit (`TR_TAG_CAN.cs:5296-5306`, `BtnPrint_Click :5386-5440`); the edit path does the same. Web: `save()` reloads the saved voucher (`TagCancelForm.tsx:470-500`), the button reads `Update`, Delete is red, Print is a link that opens a tab (`:1088-1100`), `Saved voucher 00002` is drawn under the action bar (`:1112-1121`), off screen at 1366x768, and a second Save edits the voucher. After a successful Save or Update clear to the next number and open the shared print choice (`SaleReturnPrintMenu.tsx` / `VoucherChrome.tsx`, D8: same content); show the saved line where it is seen. Same pattern as U224 and U218. Delete already clears. Verify: save a Tag Cancel: next Vch No, empty grid, print choice shown, a second Save makes a second voucher. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-09 (`C4-tc2-save-desk.png`, `C4-sa2-save-desk.png`, `C4-tc3-saved-web.png`, `C4-sa3-saved-web.png`) | M | WP-M2 (follow-up) |
- | [ ] U230 | **Tag Cancel / Stock Adjust: the grid shows BagWt, Ght% and GhtWt and stops on them; the desktop walks Sign -> Pcs -> GrWt.** Desktop builds every column and hides, by width 0, each column whose company column setup row (`COL_MAST`, BOOK_NAME `TAG_CAN_DETL`) says `YES_NO = 'N'`, and renames captions (`TR_TAG_CAN.cs:2710-2728`); the lab company hides BagWt, Ght% and GhtWt, so Enter goes Size -> Sign -> Pcs -> GrWt (stones) -> LsWt -> NetWt -> Touch ... Web: fixed column lists with BagWt, Ght% and GhtWt (`TagCancelForm.tsx:81-104`, Stock Adjust `:130-160`); no voucher grid reads `COL_MAST`. Following the desktop keys on the web put `1` into BagWt and `0.500` into Pcs and saved Gross 0.000 (`C4-sa3-row-web.png`). Drive the visible columns (and captions) of both grids from the company column setup as the desktop does, shared with the column part of U227; the demo company must carry the same rows or the Enter order still differs. Verify: Stock Adjust row typed `ORG`, Enter x5, `-` Enter, `1` Enter, `0.500` Enter gives Pcs 1, GrWt 0.500, Net 0.500, Fine 0.500. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-11 (`C4-sa2-rowdone-desk.png`, `C4-tc2-picked-desk.png`, `C4-sa3-row-web.png`, `C4-sa3-walk-web.png`) | M | WP-M2 (follow-up) |
- | [ ] U231 | **Tag Cancel / Stock Adjust cells: Enter on a blank ItCode opens no help, the Counter cell has no lookup, an unknown tag opens no help and its message sits off screen, and `Duplicate Tag No` is a bottom banner.** Desktop: Enter on a blank or unknown ItCode opens the item help ItemName, ItCode, Group (`TR_TAG_CAN.cs:4191-4228`); a typed Counter that is not in `TABLE_MAST` opens the counter help of the location (`:4234-4258`; a blank Counter just moves on, `:4229-4233`); a typed tag with no stock opens the modal stocked-tag help (`:3866-3935`); a tag already in the grid shows the box `Duplicate Tag No` and the cursor stays (`:3933`). Web: the ItCode picker is not `required`, so blank Enter moves on (`TagCancelForm.tsx:596-612`); Counter is a plain text input (`:614-632`); an unknown typed tag moves on and only sets `tag not available for issue: ZZZ999` (`:332`) in the page-bottom banner (`:1112`), off screen; the duplicate reads `Duplicate Tag No: ORG000001` in the same banner (`:289`). Make ItCode `required` (help on blank Enter, as WP-X2F does for Purchase), add a counter lookup that opens its help for an unknown code, open the stocked-tag help for an unknown typed tag, show the messages in a box or at the top (U100 pins refusals there) and use the desktop text `Duplicate Tag No`. (The `N` first row in the desktop tag help of the C4 run is data: Stock Adjust lines without a tag are saved with TAG_NO `N`, `:5127-5130`.) Verify: Stock Adjust, Enter on blank ItCode shows the item list; type `ZZZ999` Enter in a Tag Cancel TagNo: the tag help opens; the same tag in two rows: `Duplicate Tag No`. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-12 (`C4-sa2-itemhelp-desk.png`, `C4-sa3-walk-web.png`, `C4-tc2-unknown-desk.png`, `C4-tc2-dup-desk.png`, `C4-tc3-unknowntag-web.png`, `C4-tc3-duptag-web.png`) | M | WP-M2 (follow-up) |
- | [ ] U233 | **Tag Cancel / Stock Adjust: the page shows developer wording: a `Desktop TR_TAG_CAN on a ... book` sentence, `TR_TAG_CAN / MSG_IDTL` in the stones panel title, and a keys hint under the grid.** Desktop: only the title (`C4-tc2-open-desk.png`). Web: `TagCancelForm.tsx:790-799`, `desktopSource="TR_TAG_CAN / MSG_IDTL"` (`:1045`), `Enter adds a row · Ctrl+D removes one · a tag fills its row from stock` (`:1015`). Remove the sentence and the source name from the panel title; keep the title and the form. Same as U31 (WP-T1), which does not list these screens. Verify: both pages show only the title and the form. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-15 (`C4-tc2-open-desk.png`, `C4-tc3-open-web.png`, `C4-sa3-open-web.png`) | S | WP-M2 (follow-up) |

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55730'; $env:PARITY_API_PORT='55731'; $env:PARITY_WEB_PORT='55732'; $env:PARITY_TEST_PROJECT='wp-m2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55731"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M2F.md (this brief) first.
Work only in this worktree on branch agent/wp-m2f-tag-cancel-stock-adjust-follow-up.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
