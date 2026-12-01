# WP-M1 — Masters + Party Opening + Daily Rate

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m1-masters-party-opening-daily-rate` (own worktree, from `origin/main`) |
| Port slot | 12 — `PARITY_TEST_PORT=55720`, `PARITY_API_PORT=55721`, `PARITY_WEB_PORT=55722`, `PARITY_TEST_PROJECT=wp-m1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/masters/*`, `finance/partyOpening.ts`, master pages, daily-rate page |
| Closes | B19, U12, U22, G31, G32, G33, G38, G39, B31, U104, B137, B138, B139, U130, U131, U132, U133, U134 |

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
|  [x] B19 | Stale code comment in autoItem.ts says TAX_FREE_ITEM / EMP_COM_PRC are missing (they are written).                                                                                                                                                                | modules/masters/autoItem.ts                                              | S    | WP-M1 |
|  [x] U12 | Daily Rate: no "You Have No Print Rights....." text (generic 403); no "Error Found: … Click Ok to Exit." on save failure.                                                                                                                                                                                                                                                                                                 | MS_RATE.cs:1839, :2024                                          | S                               | WP-M1                 |
|  [x] U22 | Party Opening has no Print button (desktop Print only checks rights and shows the no-rights message).                                                                                                                                                                                                                                                                                                                     | TR_AC_OPBL.cs:2631                                              | S                               | WP-M1                 |
|  [x] G31 | Party                                | Not a gap: City/Mobile checks are for named registrations only (MS_ACCT.cs:7668, :7680); the general mobile rule is ported.                                      | —            | —             |
|  [x] G32 | Employee                             | F1 account help can create a new account (Q13)                                                                                                                   | S            | WP-M1         |
|  [x] G33 | Group, Tax                           | N58: company setup seeds no tax/group help accounts (seeding, not the screens)                                                                                   | M            | WP-M1         |
|  [x] G38 | Item Opening                         | Record the "this year's book 000 only" read in desktop-adaptations.md                                                                                            | S            | WP-M1         |
|  [x] G39 | Party Opening (D15)                  | Location-wise contra opening (OpStk_Val, TR_AC_OPBL.cs:2246, :3314-3360): CONTRA_DATA book 017 JV + Contra_Ledr, run on every form load (:2246), with the confirmation when LOCT_MAST has >1 row. Done (WP-M1); see desktop-adaptations.md | M            | WP-M1         |
|  [ ] B31 | **Daily Rate: Enter on Gold Rate does not move to Silver Rate.** It formats the value and keeps focus, so the silver rate is typed into the gold box (typing `76500` Enter `92000` left Gold = 76500.01, Silver empty). Desktop sends TAB on Enter from the date, gold, purchase and oz rates (MS_RATE.cs:2298, :2303-2310, :2466-2504) and focuses the grid after the silver rate (:2366). **Win(2) 1 Dec: still reproduces** (C5-11); the web F1 button also takes the first Enter stop after Vch Date. | business test 1 Dec | S | WP-M1 |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [ ] B137 | Group — Save adds an undocumented account-existence refusal. Web: Save is refused with developer wording `sales account K5BAD is not in the account master`; focus remains at Hsn Code. No K5X row is written. Desktop: Save checks only that both account boxes are nonblank, then writes their values directly to `SALE_AC` and `PURC_AC` (`MS_GROUP.cs:1849-1853,1857-1889`). The typed account's Enter help would normally prevent this, but keyboard Tab can bypass it and desktop Save has no second existence check or this message. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] B138 | Employee — Alt+S adds a blank-name refusal absent from desktop Save. Web: It refuses with `Please Insert Employee Name ...` and writes no row. Desktop: `CLEAR_DATA` always generates the next code and focuses Employee Name (`MS_EMP.cs:1260-1271`). Save refuses only when code **and** name are both blank; with the generated code present, it writes the row even if name is blank (`MS_EMP.cs:1487-1517`). The desktop name-box Enter validation is separate from Save. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] B139 | AutoItem — exact typed Group Code carries HSN that the desktop exact-code path leaves blank. Web: Exact Enter fills Hsn Code with 711319. The created K5K5G test item consequently stored `HSN_CODE=711319`. Desktop: An unknown code followed by a help selection copies `HsnCodeL` (`MS_AUTO_ITEM.cs:3434-3459`), but the exact-existing-code branch copies only name, group type and trade type and never assigns HSN (`MS_AUTO_ITEM.cs:3474-3490`). Save copies whatever is in the HSN box into the generated item (`MS_AUTO_ITEM.cs:2876-2914`), so an exact-code entry after Clear stores blank HSN. | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U130 | Party — required-detail Save refusal leaves focus on the wrong field. Web: It shows the correct text `Enter Party Name and Account group Detail`, but focus remains in Ac Group. Desktop: The same refusal explicitly focuses Ac Name before returning (`MS_ACCT.cs:7710-7714`). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U131 | Party — the action bar is below the 1366×768 viewport. Web: None of the action buttons is visible. The measured button Y position is 846 in a 768-high viewport, and the page's work area is 877 px tall, so even the primary Save action requires scrolling. Alt+S works, but the visible keyboard workflow gives no action target. Desktop: Print, Save, Cancel, Delete and Exit are kept together in `PnlBotam`, the form's bottom action panel (`MS_ACCT.cs:5175-5185,5551`). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U132 | Masters — validation errors remain after the operator corrects the field. Web: The old red banner remains while focus advances through valid fields. For example, after changing Address mobile from the duplicate `9876500303` to unique `9876555599`, focus moves to Phone No but `This Mobile No = K3 ADDRESS  With this Account .....` stays visible. Group still says `Please Insert G Desktop: These validations are modal `MsgBox` calls; after the operator dismisses the message and corrects the value, the old message no longer occupies the form. The duplicate-mobile path returns only while the duplicate exists and otherwise tabs onward (`MS_ADD_MAST.cs:3867-3886`). Product code, Group name, Item name, Employee name and Tax name likewise use one modal message at `MS_PRODUCT.cs:2588-2603`, `MS_GROUP.cs:2094-2 | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U133 | Item — Tab bypasses the mandatory Item Name validation. Web: Focus moves to Safe Name with no message. The mandatory-name text appears only if Save is attempted (or Enter is pressed while the name is blank). Desktop: `tItName_Validating` runs when focus leaves Item Name, shows `Please Insert Item Name`, and returns focus to Item Name (`MS_ITEM.cs:3603-3611`). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U134 | Item — keyboard edit opens a row differently and locks a field the desktop leaves editable. Web: Enter opens K3K3G and focuses Item Name. Item Code is read-only; selecting it and typing `K5Z` leaves `K3K3G` unchanged. Desktop: The keyboard row handler assigns column 0 (`IT_CODE`) to Product Code, calls `DISPLAY_DATA` with the existing Item Code and focuses Group; only double-click copies the row value into Item Code and opens it (`MS_ITEM.cs:2826-2835,3366-3395`). After an item is opened, the desktop marks only Product Code read-only, not Item Code (`MS_ITEM.cs:3040-3044`). | Mac QA K5 1 Dec | S | WP-M1 (follow-up) |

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
$env:PARITY_TEST_PORT='55720'; $env:PARITY_API_PORT='55721'; $env:PARITY_WEB_PORT='55722'; $env:PARITY_TEST_PROJECT='wp-m1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55721"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M1.md (this brief) first.
Work only in this worktree on branch agent/wp-m1-masters-party-opening-daily-rate; use port slot 12 (PARITY_TEST_PORT=55720, API 55721, web 55722).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
