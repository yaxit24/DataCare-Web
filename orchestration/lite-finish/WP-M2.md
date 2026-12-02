# WP-M2 — Tag Opening / Only Tag Entry / Tag Cancel / Stock Adjust

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m2-tag-opening-only-tag-entry-tag-cancel-st` (own worktree, from `origin/main`) |
| Port slot | 13 — `PARITY_TEST_PORT=55730`, `PARITY_API_PORT=55731`, `PARITY_WEB_PORT=55732`, `PARITY_TEST_PROJECT=wp-m2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/stock/*`, their pages |
| Closes | B18, U13 (tag), U17, U18, U21, G34, G35, B20, B33, B34, U29, B112, U110, G103, B123, B124, U227 |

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
|  [x] B18 | Tag Opening: web refuses any edit save when a tag is sold; desktop only guards row removal (with its two messages). Web row removal has neither the message nor the sold check.                                                                                   | TR_TAG_OPBL.cs:7675-7682, :10724-10870; stockVoucherLifecycle.ts:1275    | M    | WP-M2 |
|  [ ] U13 | *(Tag Cancel part done in WP-M2: the no-tag-id edit refusal, TR_TAG_CAN.cs:5002, and the stone-row "Record is Deleted....", :2014.)* Desktop message texts missing in several places: Tag Cancel edit refusal "This TagNo Has No Tag Id…" and stone-row "Record is Deleted....", Purchase delete wording, Party Opening Data Type C refusal.                                                                                                                                                                                                                   | TR_TAG_CAN.cs:5002, :2014; TR_PURC.cs:13849; TR_AC_OPBL.cs:2652 | S                               | lanes                 |
|  [x] U17 | Only Tag Entry header should show stock item, name, pcs, net, gross (desktop :10303-10326).                                                                                                                                                                                                                                                                                                                               | page.tsx:698-701                                                | S                               | WP-M2                 |
|  [x] U18 | Tag Opening Enter on the last cell should auto-save / auto-print the row when the settings say so (`autoSave`, `autoRowPrint` declared but unused).                                                                                                                                                                                                                                                                       | TR_TAG_OPBL.cs:9105-9114; page.tsx:59-60                        | S–M                             | WP-M2                 |
|  [x] U21 | Item Type combo (Gold/Silver/All print type) missing on Tag Opening (TR_TAG_OPBL.cs:10137). (Tag Print's Print Type/RFID are registration-specific, not Lite — not a gap.)                                                                                                                                                                                                                                                | audit                                                           | S                               | WP-M2                 |
|  [x] G34 | Tag Opening / Only Tag Entry         | Employee and Narration (BAR_DATA.EMP_CODE, VCH_DESC)                                                                                                             | M            | WP-M2         |
|  [x] G35 | Tag Opening / Only Tag Entry         | Save refusals: invalid VchNo, company type B, employee mandatory (VchNo, type-B and after-closing refusals done in WP-X1; the employee check waits for G34's field, and the web still refuses a date before the year opening, which TR_TAG_OPBL.cs:10767 allows)                                                                                                 | S            | WP-M2 / WP-X1 |
|  [x] B20 | **Tag Opening never sets SL_ORD_DETL.TAG_GEN**: desktop sets 'Y' on save through the BAR_DETL order link and resets 'N' on delete (TR_TAG_OPBL.cs:11303, :11312, :11404, :11413); nothing under `modules/stock` touches SL_ORD_DETL.                              | verified 30 Nov                                                          | S    | WP-M2 |
|  [x] B33 | **Tag Opening grid does no cell arithmetic.** Net stays blank after Gross 5.250 / Ls Wt 0.250; desktop sets NetWt = GrWt − LsWt and KrNwt = GrWt − KrOthWt on leaving the cells (TR_TAG_OPBL.cs:4939-4952, :6520-6546). Blank Touch shows Fine = Net (treated as 100). The item's labour rate (ITEM_MAST 450) is not proposed; BAR_DETL.LBR_AMT saved 0. | business test 1 Dec | M | WP-M2 |
|  [x] B34 | **Tag Opening: generated tag numbers are not shown after save.** The grid keeps showing `auto` although RNG000001/RNG000002 were written, so the operator cannot mark the pieces. Desktop shows the number in the grid after save (and prints the label). | business test 1 Dec | S | WP-M2 |
|  [x] U29 | Fine column formats inconsistently on Tag Opening (4.6 vs 3.496); desktop uses `0.000` for weights and fine everywhere. | business test 1 Dec | S | WP-M2 |
|  [x] B112 | **Tag Opening / Only Tag Entry write a fake component row for every tag**: one BAR_IDTL row copying the tag's own item, pieces and gross weight (`stockVoucherLifecycle.ts:636`), which then flows into BAR_CAN_IDTL, APR_IDTL and the Tag Cancel / Stock Adjust / Approval prints as an extra line. Desktop writes BAR_IDTL only from the operator's component grid rows with non-zero Pcs/Weight/KrWt/NetAmt (TR_TAG_OPBL.cs:11188-11287); a blank grid writes none. **High.** | Mac QA 1 Dec | S | WP-M2 |
|  [x] U110 | Only Tag Entry blank Save says "tag opening requires at least one tag line" before the desktop's "Stock item code Insert First..." (TR_TAG_OPBL.cs:10813-10819); the line message is not a desktop text. | Mac QA 1 Dec | S | WP-M2 |
|  [x] G103 | Only Tag Entry / Tag Opening | No stones/components grid (MSG_IDTL, 41 columns, TR_TAG_OPBL.cs:3303-3308, :3980-4472) — the operator cannot enter the diamond/stone/labour rows that belong in BAR_IDTL (:11188-11287). Fix together with B112. | M | WP-M2 |
|  [x] B123 | Tag Opening: Enter on the Book box submits a save (five POSTs, a 400) instead of moving on (desktop TR_TAG_OPBL.cs:11913-11930). | Mac QA 1 Dec | S | WP-M2 |
|  [x] B124 | Tag Opening: generated tag numbers use the first letters of the item code (`stockVoucherLifecycle.ts:520`), e.g. Q5G000015 instead of the desktop's product-based prefix; BAR_DETL PR_CODE, TAG_TYPE, RATE_TYPE stay blank and TAG_SRNO 0. Desktop: TR_TAG_OPBL.cs:9777-9784, :11066-11070. | Mac QA 1 Dec | S | WP-M2 |
|  [ ] U227 | **Tag Opening / Only Tag Entry: the Enter order starts at Tag No then Item and has no LCode / LType cells; the desktop starts at ItCode and defaults L Type from the company setting.** Desktop order: ItCode (Enter opens the item list ItemName, ItCode, Group) -> TagNo (filled) -> Counter -> Design -> Size -> HuId -> Pcs -> GrWt (then stones) -> LsWt -> NetWt -> LCode -> LType (default `MsLbrType`, G on the demo company) -> LbrRate -> LbrAmt -> OthAmt ..., columns hidden per company setup (`TR_TAG_OPBL.cs:5060-5230, :5555`). Web on main (after WP-M2): Tag No (auto) -> Item -> Ctr -> Design -> Size -> Pcs -> Gross -> Ls Wt -> Net -> Touch% -> Fine -> Lbr% -> LbrRate -> OthAmt -> MRP; L Type / LCode / LbrAmt only in the "desktop fields" panel with a blank L Type default (`tag-opening/page.tsx:1131-1200`, `blank()` `:317`); the save button reads `Load Opening Stock`. Put ItCode first, add LCode / LType (default from the setting) / LbrAmt to the visible row, hide Touch / West / Fine by the company column setup, and name the button `Save`. Verify: with the listed keystrokes the cursor visits the cells in that order. Details: [WIN2-BATCH-4 #u227](compare/findings/WIN2-BATCH-4.md#u227) Spec: [spec C4-tag-opening.md](compare/findings/specs/C4-tag-opening.md) | C4-07 (Win(2) compare 2 Dec) | S | WP-M2 (follow-up) |

Shared items: `U13`: only the messages of your screens.

Items marked `[x]` are already settled (kept for context). Ignore them.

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
You are implementing WP-M2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M2.md (this brief) first.
Work only in this worktree on branch agent/wp-m2-tag-opening-only-tag-entry-tag-cancel-st; use port slot 13 (PARITY_TEST_PORT=55730, API 55731, web 55732).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
