# WP-M1G — **(Mac)** Follow-up of merged WP-M1 (K5): master keyboard, focus, validation texts, Party action bar

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m1g-mac-follow-up-of-merged-wp-m1-k5-master` (own worktree, from `origin/main`) |
| Port slot | 34 — `PARITY_TEST_PORT=55940`, `PARITY_API_PORT=55941`, `PARITY_WEB_PORT=55942`, `PARITY_TEST_PROJECT=wp-m1g` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `masters/*` pages, `modules/masters/*`; as the follow-up of merged WP-M1 and WP-M1F (which owned them), also the files of the Win(2) rows it closes: `txn/daily-rate/dailyRateCells.ts` (U206), `txn/ac-opbl/openingList.ts` and `finance/partyOpening.ts` (the list's `billDate`, U207), the B200 migration in `packages/db/prisma/migrations` with `schema.prisma` and `ops/migrationManifest.ts`, and the `decimalCellTextIN` helper in `packages/core/src/money.ts` |
| Closes | B137, B138, B139, U130, U131, U132, U133, U134, B200, B201, B202, U205, U206, U207, U208 |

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
|  [x] B137 | Group — Save adds an undocumented account-existence refusal. Web: Save is refused with developer wording `sales account K5BAD is not in the account master`; focus remains at Hsn Code. No K5X row is written. Desktop: Save checks only that both account boxes are nonblank, then writes their values directly to `SALE_AC` and `PURC_AC` (`MS_GROUP.cs:1849-1853,1857-1889`). The typed account's Enter help would normally prevent this, but keyboard Tab can bypass it and desktop Save has no second existence check or this message. Done (WP-M1G): Save checks only that both account boxes are not blank and writes what they hold, as the desktop does (MS_GROUP.cs:1849-1889); a code over the column's 10 characters is still refused, recorded in desktop-adaptations.md as a storage boundary. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] B138 | Employee — Alt+S adds a blank-name refusal absent from desktop Save. Web: It refuses with `Please Insert Employee Name ...` and writes no row. Desktop: `CLEAR_DATA` always generates the next code and focuses Employee Name (`MS_EMP.cs:1260-1271`). Save refuses only when code **and** name are both blank; with the generated code present, it writes the row even if name is blank (`MS_EMP.cs:1487-1517`). The desktop name-box Enter validation is separate from Save. Done (WP-M1G): Save with the generated code and a blank name writes the row (MS_EMP.cs:1487-1517); the name-taken check still refuses a second nameless employee. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] B139 | AutoItem — exact typed Group Code carries HSN that the desktop exact-code path leaves blank. Web: Exact Enter fills Hsn Code with 711319. The created K5K5G test item consequently stored `HSN_CODE=711319`. Desktop: An unknown code followed by a help selection copies `HsnCodeL` (`MS_AUTO_ITEM.cs:3434-3459`), but the exact-existing-code branch copies only name, group type and trade type and never assigns HSN (`MS_AUTO_ITEM.cs:3474-3490`). Save copies whatever is in the HSN box into the generated item (`MS_AUTO_ITEM.cs:2876-2914`), so an exact-code entry after Clear stores blank HSN. Done (WP-M1G): a group code typed in full leaves Hsn Code as it was (blank after Clear) and the help brings the group's HSN, as the desktop does (MS_AUTO_ITEM.cs:3452-3490). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] U130 | Party — required-detail Save refusal leaves focus on the wrong field. Web: It shows the correct text `Enter Party Name and Account group Detail`, but focus remains in Ac Group. Desktop: The same refusal explicitly focuses Ac Name before returning (`MS_ACCT.cs:7710-7714`). Done (WP-M1G): a refused Party Save puts the cursor in Ac Name. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] U131 | Party — the action bar is below the 1366×768 viewport. Web: None of the action buttons is visible. The measured button Y position is 846 in a 768-high viewport, and the page's work area is 877 px tall, so even the primary Save action requires scrolling. Alt+S works, but the visible keyboard workflow gives no action target. Desktop: Print, Save, Cancel, Delete and Exit are kept together in `PnlBotam`, the form's bottom action panel (`MS_ACCT.cs:5175-5185,5551`). Done (WP-M1G): the shared fixed action bar (`masters/MasterActionBar.tsx`); see desktop-adaptations.md. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] U132 | Masters — validation errors remain after the operator corrects the field. Web: The old red banner remains while focus advances through valid fields. For example, after changing Address mobile from the duplicate `9876500303` to unique `9876555599`, focus moves to Phone No but `This Mobile No = K3 ADDRESS  With this Account .....` stays visible. Group still says `Please Insert G Desktop: These validations are modal `MsgBox` calls; after the operator dismisses the message and corrects the value, the old message no longer occupies the form. The duplicate-mobile path returns only while the duplicate exists and otherwise tabs onward (`MS_ADD_MAST.cs:3867-3886`). Product code, Group name, Item name, Employee name and Tax name likewise use one modal message at `MS_PRODUCT.cs:2588-2603`, `MS_GROUP.cs:2094-2 Done (WP-M1G): the first key after a refusal is its OK, as the desktop's modal MsgBox takes the key: the banner goes and the key does nothing else (Escape does not leave, Alt+S does not save), except a character typed into a text box, which goes on into it (`masters/refusal.ts`, `MasterBanner` on the Address, Auto Item, Employee, Group, Item, Party, Product and Tax masters). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] U133 | Item — Tab bypasses the mandatory Item Name validation. Web: Focus moves to Safe Name with no message. The mandatory-name text appears only if Save is attempted (or Enter is pressed while the name is blank). Desktop: `tItName_Validating` runs when focus leaves Item Name, shows `Please Insert Item Name`, and returns focus to Item Name (`MS_ITEM.cs:3603-3611`). Done (WP-M1G): Tab out of a blank Item Name says `Please Insert Item Name` and keeps the cursor in the name. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] U134 | Item — keyboard edit opens a row differently and locks a field the desktop leaves editable. Web: Enter opens K3K3G and focuses Item Name. Item Code is read-only; selecting it and typing `K5Z` leaves `K3K3G` unchanged. Desktop: The keyboard row handler assigns column 0 (`IT_CODE`) to Product Code, calls `DISPLAY_DATA` with the existing Item Code and focuses Group; only double-click copies the row value into Item Code and opens it (`MS_ITEM.cs:2826-2835,3366-3395`). After an item is opened, the desktop marks only Product Code read-only, not Item Code (`MS_ITEM.cs:3040-3044`). Done (WP-M1G): Enter on a list row and the double click follow DGV_KeyDown and DGV_DoubleClick, the Item Code stays editable and a changed code saves a copy that carries the opened item's MAIN_USER, Unicode name, Ac Item, flags and employee commission (the screen sends `copyOf`: the opened code and version); see desktop-adaptations.md. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [x] B200 | **Masters save NULL where the desktop tables write defaults (systemic).** Prisma columns are nullable with no default and the writers leave them unset; the desktop tables have defaults (`sys.default_constraints`, Next23). Seen: GROUP_MAST from the Group screen (GR_RATE, AVG_FINE/NWT/TOUCH, DAY_CL/OP_PCS/WT, OP_FINE, OP_TOUCH, DATA_TRFR; desktop 0/'N'); ITEM_MAST from the Item writer, the AutoItem writer (`autoItem.ts:197-219`) and the seed rows (BULK_SALE, MIN_STK, AVG_*, OP_*, IT_TOUCH, IT_WEST, OTH_RATE_TYPE, DATA_TRFR; desktop 0/'N'/'Y'/'W'; the `itemMaster.ts:32-34` comment saying the desktop writes NULL is wrong); RATE_MAST.CASH_AMT (desktop ((0))). Also check OP_DATA, OP_DETL, EMP_MAST, AC_MAST, TAX_MAST. Fix once: the desktop defaults in a migration plus a backfill. Verify: save a group, an item, an AutoItem batch and a Daily Rate on both apps; rows differ only in MAIN_USER and codes. Low (no web reader today; desktop-side `BULK_SALE <> 'N'` filters would drop NULL rows). Done (WP-M1G): migration `20261202100000_masters_desktop_column_defaults` gives GROUP_MAST, ITEM_MAST, EMP_MAST, RATE_MAST.CASH_AMT and AC_MAST.APP_TRFR the desktop's defaults (49 columns) and backfills their NULLs; every value is read from the capture of the real desktop database (`project-memory/catalogs/realdb-schema-full.json`) by `mastersDesktopDefaults.db.test.ts`; OP_DATA, OP_DETL and TAX_MAST were checked and need none; the `itemMaster.ts` comment is corrected. | Win(2) compare 1 Dec (C5-04, -07, -17, -20): SQL both sides | S–M | WP-M1 (follow-up) |
|  [x] B201 | **Item: a new item is saved with a blank Unit Name.** Desktop preselects the company's first unit (GMS) on open and after save (`MS_ITEM.cs:2861, :3647`); web starts blank (`items/page.tsx:140`) and saves `''` (AutoItem hard-codes 'GMS'). Verify: create an item without touching Unit Name; ITEM_MAST.UNIT_NAME = GMS on both. Low–medium (the unit drives rate-per and prints). Done (WP-M1G): Unit Name starts on index 0 of the company's units (AddCboItem's list, a blank one first when an item has no unit) on open, after Cancel and after Save. | Win(2) compare 1 Dec (C5-06) Win(2) 2 Dec Lite re-check (web 1b7f9b08): Unit Name was still blank on the web item form, but only because the web company has items with a blank UNIT_NAME (GOLD, SILVR) that sort first, as the desktop's ORDER BY would; the code follows AddCboItem. Clean those rows (UNIT_NAME GMS) before closing the lab check. | S | WP-M1 (follow-up) |
|  [x] B202 | **Address: Email is saved in upper case.** Desktop Email box has CharacterCasing Lower (`MS_ADD_MAST.cs:2790`); the web's shared `typed()` upper-cases every box (`addresses/page.tsx:128`). Verify: type `Abc@Mail.com`; saved `abc@mail.com` on both. Low. Done (WP-M1G): the Address email box lower-cases what is typed and the API stores it so. | Win(2) compare 1 Dec (C5-16) Win(2) 2 Dec Lite re-check (web 1b7f9b08): typing C5@Lite.Com in the Address Email box shows c5@lite.com and saves with Data Are Saved.; fixed on the screen (saved row not queried). | S | WP-M1 (follow-up) |
|  [x] U205 | **Item: the form is taller than 1366×768**: the button bar is below the fold and the Trade Type box is too narrow to show its value. Verify: at 1366×768 the whole Item form and its buttons are visible without scrolling. Low. Done (WP-M1G): Item Type, Trade Type and Stk Display are drawn on the rows of Item Code, Group and Safe Name, and the form and the fixed bar fit 1366×768. | Win(2) compare 1 Dec (C5-08) Win(2) 2 Dec Lite re-check (web 1b7f9b08): fixed, the Item form and the fixed button bar fit 1366x768 (l2-items-open-web). | S | WP-M1 (follow-up) |
|  [x] U206 | **Daily Rate grid shows raw numbers and blanks for zero.** Desktop formats `0.00` (`MS_RATE.cs:1489-1525`); web `f2()` returns '' for zero (`daily-rate/page.tsx:49`). Display only. Verify: cells read `0.00` / two decimals. Low. Done (WP-M1G): every figure reads 0.00 (`daily-rate/dailyRateCells.ts`) and a typed decimal point is kept. | Win(2) compare 1 Dec (C5-12) | S | WP-M1 (follow-up) |
|  [x] U207 | **Party Opening: the balance summary table differs.** Desktop: Sr / AcGr / Account Name / Dr Balance / Cr Balance plus a `Differenc :` row (`TR_AC_OPBL.cs:2331-2409`); web: Code / Name / Cr / Dr and a Total row only (`ac-opbl/page.tsx:425-448`); the row-1 date default also differs. Verify: same columns, order and Difference row. Low. Done (WP-M1G): the list has Sr., AcGr, Account Name, Dr Balance and Cr Balance, then a blank row, `Total :` and `Differenc :`, and row 1 carries the day before the year starts; an empty list shows the desktop's row `{ 1, "", 0, 0 }`. | Win(2) compare 1 Dec (C5-15) Win(2) 2 Dec Lite re-check (web 1b7f9b08): fixed on the web (Sr., AcGr, Account Name, Dr Balance, Cr Balance, Total, Differenc, row 1 dated 31/03/2026, l2-popen-open-web); the desktop Party Opening was not re-run on Lite. | S | WP-M1 (follow-up) |
|  [x] U208 | **Party: the form is taller than 1366×768 and the action bar is below the fold.** Use the fixed bar U111 gave Address; keep all boxes. Verify: Save/Cancel/Exit visible at 1366×768 without scrolling. Low. Done (WP-M1G): the shared fixed action bar. | Win(2) compare 1 Dec (C5-19) Win(2) 2 Dec Lite re-check (web 1b7f9b08): fixed, the fixed action bar is visible at 1366x768 (l2-party-open-web). | S | WP-M1 (follow-up) |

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
$env:PARITY_TEST_PORT='55940'; $env:PARITY_API_PORT='55941'; $env:PARITY_WEB_PORT='55942'; $env:PARITY_TEST_PROJECT='wp-m1g'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55941"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M1G)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M1G of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M1G.md (this brief) first.
Work only in this worktree on branch agent/wp-m1g-mac-follow-up-of-merged-wp-m1-k5-master; use port slot 34 (PARITY_TEST_PORT=55940, API 55941, web 55942).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
