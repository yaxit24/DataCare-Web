# Balance TrFr

Desktop form `BtmSchm.cs` (MS_BAL_TRFR, `MDI_FORM.cs:7348-7355`), menu Company; web screen `/company/balance-transfer`, routes
`/balance-transfer`. The desktop copies the closing balances into the next year's database. The web keeps every year in one
database, so it writes only the openings of parties and items; the rest stays open by itself.

## Open

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-001 | Title, and the Transfer Year: the first year after the open one, not typed | BtmSchm.cs:1874; BtmSchm.cs:2008-2030 | `apps/web/app/(app)/company/balance-transfer/page.tsx:143-154`; `apps/api/src/modules/ops/balanceTransferRules.ts:134-151` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (entry.title-and-caption, entry.default-target-year, field.target-year-not-free-text) | - |
| BTR-002 | "There Are Not Found New Year Please Creat New Year And Try...." | BtmSchm.cs:2033-2067 | `apps/web/app/(app)/company/balance-transfer/page.tsx:81-106`; `apps/api/src/modules/ops/balanceTransfer.ts:130-142` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (invalid.no-next-year-message) | - |
| BTR-003 | A button pressed with no later year | BtmSchm.cs:2069-2090 | `apps/web/app/(app)/company/balance-transfer/page.tsx:104-108` | WEB-CHANGE | - | desktop-adaptations.md "Balance TrFr with no later year (U275)": nothing is written. |
| BTR-004 | Buttons Ac Balence, Item Stock, Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu, Item Lot Trfr | BtmSchm.cs:1334-1850 | `apps/web/app/(app)/company/balance-transfer/page.tsx:46-64` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (entry.five-lite-buttons); apps/web/test/features/modules/balanceTransferOpenItems.mjs | - |
| BTR-005 | Buttons Scheme, Dhiran, Loan, Time Ldr Trfr, Reparing Trfr, Vp Trfr, Order Traking, Bullion Trfr | BtmSchm.cs:3147-3925; BtmSchm.cs:4699-5236 | `apps/web/app/(app)/company/balance-transfer/page.tsx:46-61` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": their books have no Lite menu, so they carry nothing in a Lite company. |
| BTR-006 | "Are You Sure To Data Transfer to Next Year ?" on the first five | BtmSchm.cs:2097; BtmSchm.cs:2652; BtmSchm.cs:2847; BtmSchm.cs:2929; BtmSchm.cs:3932 | `apps/web/app/(app)/company/balance-transfer/page.tsx:101-103` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (keyboard.confirmation-text-verbatim, invalid.confirm-no-aborts) | - |
| BTR-007 | "Process Are Complete...." | BtmSchm.cs:2103; BtmSchm.cs:2678; BtmSchm.cs:2921; BtmSchm.cs:2933; BtmSchm.cs:3958 | `apps/web/app/(app)/company/balance-transfer/page.tsx:109-114` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (ac.create.footprint) | - |
| BTR-008 | Caption and progress bar per step | BtmSchm.cs:2108-2112; BtmSchm.cs:2712-2731 | `apps/web/app/(app)/company/balance-transfer/page.tsx:44-66` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (entry.step-caption-while-running) | The caption of the step with a bar; one request, so the bar has no percentage. |
| BTR-009 | Right to run | BtmSchm.cs:1871-1881 | `apps/api/src/modules/rbac/authorization.ts:95-168` | SAME | apps/api/test/rbac.authorization.test.ts | The earlier entry was wrong: adding needs only the menu on the web too, there is no Add right. |
| BTR-010 | Esc and Exit close; Cancel empties the Transfer Year | BtmSchm.cs:2564-2630 | `apps/web/app/(app)/company/balance-transfer/page.tsx:183` | SAME | apps/web/test/features/modules/balanceTransfer.mjs (invalid.cancel-empties-year) | Cancel empties the Transfer Year; opening the screen reads it again. |
| BTR-011 | Print, Save and Delete buttons that do nothing | BtmSchm.cs:2622-2646 | `apps/web/app/(app)/company/balance-transfer/page.tsx:183` | WEB-CHANGE | - | desktop-adaptations.md "Masters and tools (C3)": three buttons whose handlers are empty are left out. |

## Ac Balence

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-012 | New parties and accounts copied to the next year | BtmSchm.cs:2736-2840 | `apps/api/src/modules/ops/balanceTransfer.ts:258-272` | WEB-CHANGE | - | desktop-adaptations.md "Year change (WP-P9)" and "Balance TrFr: open items in one database": one party master for all years, nothing to copy. |
| BTR-013 | Last visit date and book written on the party (customer and supplier groups) | BtmSchm.cs:2658-2674 | `apps/api/src/modules/ops/balanceTransfer.ts:390-408` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": one party record for all years. |
| BTR-014 | Party test: main group below 3, taken from the account's group | BtmSchm.cs:2656-2657; BtmSchm.cs:2686; BtmSchm.cs:2709 | `apps/api/src/modules/ops/balanceTransfer.ts:272` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.rule.party-only) | Money: sales, purchase, income and expense accounts start at zero. A code with a balance and no account in Party Master is dropped by the desktop without a word; the web stops and names it (B324, web only: desktop-adaptations.md "Year change: C14"). |
| BTR-015 | Company, location, vouchers up to the closing date | BtmSchm.cs:2709 | `apps/api/src/modules/ops/balanceTransfer.ts:239-240` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.rule.closing-date-bound, ac.rule.location-scope) | Money. |
| BTR-016 | One opening per party and data type; a blank type counts as A | BtmSchm.cs:2688; BtmSchm.cs:2709 | `apps/api/src/modules/ops/balanceTransfer.ts:234`; `apps/api/src/modules/ops/balanceTransfer.ts:241` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.rule.one-row-per-data-type) | - |
| BTR-017 | Amount = credit - debit; gold and silver fine by sign, rounded to 0.00 and 0.000 | BtmSchm.cs:2709 | `apps/api/src/modules/ops/balanceTransfer.ts:235-237`; `apps/api/src/modules/ops/balanceTransferRules.ts:66-80` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.round.money-half-up-positive and -negative, identity.gold-fine-closing-equals-opening) | Money and metal. |
| BTR-018 | Cr or Dr by the sign, a zero head is Dr | BtmSchm.cs:2724 | `apps/api/src/modules/ops/balanceTransferRules.ts:71-79` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.rule.sign-cr-positive, zero-value-sign-d) | - |
| BTR-019 | A settled party gets no row | BtmSchm.cs:2722 | `apps/api/src/modules/ops/balanceTransferRules.ts:70` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.rule.skip-true-zero, ac.rule.skip-no-tolerance) | - |
| BTR-020 | A party whose money and fine add up to exactly 0 (50.00 Cr and 50.000 gold Dr) | BtmSchm.cs:2709 | `apps/api/src/modules/ops/balanceTransferRules.ts:57-65` | WEB-CHANGE | - | orchestration/work/WP-23/cases.md Q2 (decision): the desktop loses this party's opening, the web carries it. Money and metal. |
| BTR-021 | OP_DATA row: book 000, voucher 00000, DATA_TRFR Y | BtmSchm.cs:2724 | `apps/api/src/modules/ops/balanceTransfer.ts:322-340` | SAME | apps/api/test/balanceTransfer.db.test.ts (ac.create.footprint) | - |
| BTR-022 | A second run replaces the first | BtmSchm.cs:2687 | `apps/api/src/modules/ops/balanceTransfer.ts:273-295` | SAME | apps/api/test/balanceTransfer.db.test.ts (rerun.ac-balance-replaces, rerun.ac-balance-removes-party-gone-to-zero) | After a voucher of the closed year the web says that the carry has to run again, and Data Refresh lists the accounts out of date (B326, web only: desktop-adaptations.md "Year change (WP-P9)"). |
| BTR-023 | Openings typed by hand in the new year | BtmSchm.cs:2687 | `apps/api/src/modules/ops/balanceTransfer.ts:273-308` | WEB-CHANGE | - | orchestration/work/WP-23/cases.md Q4 (decision): the desktop deletes every opening of the new year first; the web keeps one of a party with no old balance. Money. |
| BTR-024 | Ledger legs of the opening | Ac_Ledr.cs:9-28 | `apps/api/src/modules/ops/balanceTransfer.ts:309-346` | SAME | apps/api/test/balanceTransfer.db.test.ts (rerun.no-double-ledger-legs); apps/api/test/balanceTransferReaders.db.test.ts (finding 1); apps/web/test/features/modules/balanceTransferNextYear.mjs (identity.trial-balance-opening-column) | Written by the carry on the web; on the desktop they come with the opening's save or Data Refresh. |

## Item Stock

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-025 | New products, groups, counters and items copied to the next year | BtmSchm.cs:2108-2240 | `apps/api/src/modules/ops/balanceTransfer.ts:410-484` | WEB-CHANGE | - | desktop-adaptations.md "Balance TrFr: open items in one database": one item master for all years. |
| BTR-026 | Average touch of each item, by the company's profit setting | BtmSchm.cs:2852 | `apps/api/src/modules/ops/balanceTransferAverage.ts:2-190` | SAME | apps/api/test/balanceTransferAverage.test.ts; apps/api/test/balanceTransfer.db.test.ts (two purchases at 91.6 and 75 average 87.82) | Metal: decides the opening fine. |
| BTR-027 | Average touch stored on the item master | BtmSchm.cs:2852 | `apps/api/src/modules/ops/balanceTransferAverage.ts:2-190`; `apps/api/src/modules/ops/balanceTransfer.ts:410-416` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the closing year is not written; the opening fine is the same. |
| BTR-028 | Loose stock per item to the closing date: pieces, gross, net, amount = pieces x item rate | BtmSchm.cs:2854 | `apps/api/src/modules/ops/balanceTransfer.ts:436-466` | SAME | apps/api/test/balanceTransfer.db.test.ts (item.rule.closing-worked, item.rule.tagged-excluded, item.rule.closing-date-and-year) | Stock. |
| BTR-029 | Fine = net x touch / 100 | BtmSchm.cs:2864-2883 | `apps/api/src/modules/ops/balanceTransferRules.ts:117-131` | SAME | apps/api/test/balanceTransfer.db.test.ts (fine-from-touch) | Metal. |
| BTR-030 | An item whose pieces and weights add up to exactly 0 | BtmSchm.cs:2885 | `apps/api/src/modules/ops/balanceTransferRules.ts:113-121` | WEB-CHANGE | - | orchestration/work/WP-23/cases.md Q3 (decision): the desktop drops 5 pcs with -2.500 gross and -2.500 net; the web carries it. Stock. |
| BTR-031 | ITM_OPBL row: voucher = item type, DATA_TYPE A, DATA_TRFR Y | BtmSchm.cs:2887-2912 | `apps/api/src/modules/ops/balanceTransfer.ts:468-587` | SAME | apps/api/test/balanceTransfer.db.test.ts (item.create.footprint); apps/web/test/features/modules/balanceTransfer.mjs (item.create.footprint) | - |
| BTR-032 | A second run replaces the first | BtmSchm.cs:2853 | `apps/api/src/modules/ops/balanceTransfer.ts:468-495` | SAME | apps/api/test/balanceTransfer.db.test.ts (rerun.item-stock-replaces) | - |
| BTR-033 | Item openings typed by hand in the new year | BtmSchm.cs:2853 | `apps/api/src/modules/ops/balanceTransfer.ts:468-495` | WEB-CHANGE | - | orchestration/work/WP-23/cases.md Q4 (decision): the desktop deletes them all; the web keeps one of an item with no old stock. Stock. |
| BTR-034 | Next year's stock shows the carried weight | Ac_Stock.cs:11-18 | `apps/api/src/modules/ops/balanceTransfer.ts:410-426` | SAME | apps/web/test/features/modules/balanceTransferNextYear.mjs (journey.item-carry-then-issue, journey.item-carry-two-years-running); apps/api/test/balanceTransferChain.routes.db.test.ts | Stock. |

## Tag Stock, Sales Order, Approval

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-035 | Tag Stock: tags in stock at the closing date | BtmSchm.cs:2242-2562 | `apps/api/src/modules/ops/balanceTransferSelect.ts:31-61` | SAME | apps/api/test/balanceTransferSelect.db.test.ts (tag.rule.carried-when-positive); apps/web/test/features/modules/balanceTransfer.mjs (implicit-datasets.count-and-write-nothing) | Stock. The web counts them; they stay in stock in the new year without a copy (WP-23 Q1). |
| BTR-036 | Carried tags become opening vouchers in book 000 dated the day before the year | BtmSchm.cs:2244-2300 | `apps/api/src/modules/ops/balanceTransferSelect.ts:6-16` | WEB-CHANGE | - | desktop-adaptations.md "Balance TrFr: open items in one database (WP-C1G)": no copy, the tag keeps its own voucher. |
| BTR-037 | Tag lists of the new year show a carried tag with its first voucher and date | BtmSchm.cs:2299-2562 | `apps/api/src/modules/reports/tagStock.ts:541-574` | SAME | apps/api/test/tagStock.db.test.ts (year rollover) | Stock. The stock date is the first one on both sides; the desktop's copy has a new voucher number in book 000 (BTR-036), the web shows the tag's own. |
| BTR-038 | Sales Order: orders with open advance and undelivered lines | BtmSchm.cs:2924-3145 | `apps/api/src/modules/ops/balanceTransferSelect.ts:63-109` | SAME | apps/api/test/balanceTransferSelect.db.test.ts (order.rule.open-selection) | Money: the advance stays usable in the new year. |
| BTR-039 | Approval: issue lines not returned and not billed | BtmSchm.cs:3927-3960; BtmSchm.cs:3963-4477 | `apps/api/src/modules/ops/balanceTransferSelect.ts:111-157` | SAME | apps/api/test/balanceTransferSelect.db.test.ts (approval.rule.open-selection) | Stock. |
| BTR-040 | Approval also sets the "returned" and "on approval" marks again for the whole location | BtmSchm.cs:3934-3955 | `apps/api/src/modules/ops/balanceTransferSelect.ts:6-16` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": stock: the carry reads the return and sale lines, not the marks; Approval Adj in Data Refresh corrects the marks. |

## Bill Os Trfr, Bill Orna Isu, Item Lot Trfr

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-041 | Bills still owed stay open in the new year | BtmSchm.cs:4479-4697 | `apps/api/src/modules/ops/balanceTransferSelect.ts:178-225` | SAME | apps/api/test/balanceTransferOpenItems.db.test.ts (bill-os.rule.open-selection, bill-os.readers-span-years); apps/web/test/features/modules/balanceTransferOpenItems.mjs (bill-os.count-and-write-nothing) | Money. |
| BTR-042 | Bills whose ornament is not issued | BtmSchm.cs:4812-4837 | `apps/api/src/modules/ops/balanceTransferSelect.ts:236-267` | SAME | apps/api/test/balanceTransferOpenItems.db.test.ts (bill-orna-isu.rule.pending-selection); apps/web/test/features/modules/balanceTransferOpenItems.mjs (bill-orna-isu.count-and-write-nothing) | - |
| BTR-043 | Lots with pieces left | BtmSchm.cs:5240-5270 | `apps/api/src/modules/ops/balanceTransferSelect.ts:280-314` | SAME | apps/api/test/balanceTransferOpenItems.db.test.ts (item-lot.rule.open-selection, item-lot.reader-spans-years) | Stock. |

## Safety

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BTR-044 | A run that fails half way | BtmSchm.cs:2069-2090 | `apps/api/src/modules/ops/balanceTransfer.ts:395`; `apps/api/src/modules/ops/balanceTransfer.ts:432` | WEB-CHANGE | - | orchestration/work/WP-23/cases.md, rollback cases: the web writes all or nothing, the desktop leaves the half. |
| BTR-045 | A year opened with a wrong carry can be repaired by running it again | BtmSchm.cs:2687; BtmSchm.cs:2853 | `apps/api/src/modules/ops/balanceTransfer.ts:191-195` | SAME | apps/api/test/balanceTransfer.db.test.ts (config.carry-after-closing-year-correction); apps/web/test/features/modules/balanceTransferFaults.mjs (rollback.ac-balance-after-first-table) | - |

Not reachable in Lite: 4 branches, the A and B merge question (`:2689-2701`, Advance and Enterprise), the other-year naming of
MsAlterYear, the Jadtar label (`:4742-4779`) and the Tag Idtl button, which the designer hides (`:1819`).
