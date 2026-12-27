# Audit of the deliberate web differences

22 December 2026, on `main` at `1b13efe07`. The function ledgers in [functions/](functions/README.md) had 527 rows with the
verdict WEB-CHANGE: the web does something else on purpose. The owner asked whether the web architecture really needs these
differences. Every row was judged again by one rule, against the desktop source and the web code. Nothing was run.

## The rule

| Class | Meaning                                                                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | **Architecture.** The desktop way cannot work, or makes no sense, in a hosted browser app for several users                                          |
| B     | **Safer.** The desktop way loses or corrupts money, stock, data or access rights. The reason names the loss; "clearer" or "nicer" is not enough       |
| C     | **Extra.** The web only adds something; the desktop's way works unchanged beside it, and the key path and the look of the form stay                    |
| D     | **Not justified.** Everything else, also a note that only names an earlier package decision or a reason that has gone. Goes back to the desktop way    |
| E     | **Owner.** A decision of the owner is on record (`orchestration/LITE-FINISH-PLAN.md` section 3 unless named). An architect's decision does not count  |
| N     | **Not reachable in Lite, or no difference left.** Shown from the source                                                                              |

In doubt between A or B and D the row is D, and the reason says what would settle it.

## Totals

| Class | Meaning | Rows |
|---|---|---:|
| A | Architecture | 128 |
| B | Safer | 117 |
| C | Extra | 33 |
| D | Not justified | 161 |
| E | Owner | 41 |
| N | Not reachable in Lite, or no difference left | 47 |
| | **Total** | **527** |

Of the D rows, 36 touch money, tax, stock or block the operator, 89 the workflow, the keys or what is shown, 36 only the looks. Sizes: L 4, M 25, S 132.

The D rows now have the verdict DIFFERENT in the ledgers. The other rows keep WEB-CHANGE. Five N rows have no difference left
in the code and can become SAME with the next change of their ledger: PUR-172, PRT-111, SAL-475, SRT-144 and TOP-045.

### Per menu

| Menu | A | B | C | D | E | N | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| [address](functions/address.md) | 1 | 2 | 0 | 1 | 0 | 0 | 4 |
| [approval-isu](functions/approval-isu.md) | 2 | 6 | 0 | 2 | 0 | 1 | 11 |
| [approval-rpt](functions/approval-rpt.md) | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| [approval-rtn](functions/approval-rtn.md) | 0 | 3 | 0 | 3 | 0 | 0 | 6 |
| [auto-item](functions/auto-item.md) | 0 | 2 | 0 | 0 | 0 | 0 | 2 |
| [balance-trfr](functions/balance-trfr.md) | 8 | 4 | 0 | 2 | 0 | 1 | 15 |
| [bank-payment](functions/bank-payment.md) | 5 | 4 | 2 | 10 | 3 | 1 | 25 |
| [bank-received](functions/bank-received.md) | 5 | 4 | 2 | 10 | 2 | 1 | 24 |
| [books](functions/books.md) | 1 | 4 | 1 | 1 | 1 | 0 | 8 |
| [cash-bank](functions/cash-bank.md) | 1 | 0 | 0 | 1 | 1 | 0 | 3 |
| [cash-payment](functions/cash-payment.md) | 5 | 3 | 2 | 9 | 2 | 1 | 22 |
| [cash-received](functions/cash-received.md) | 5 | 3 | 2 | 9 | 2 | 1 | 22 |
| [company](functions/company.md) | 3 | 0 | 0 | 2 | 1 | 5 | 11 |
| [contra-entry](functions/contra-entry.md) | 6 | 5 | 0 | 7 | 0 | 1 | 19 |
| [daily-rate](functions/daily-rate.md) | 0 | 2 | 0 | 2 | 0 | 0 | 4 |
| [data-backup](functions/data-backup.md) | 6 | 0 | 1 | 0 | 0 | 0 | 7 |
| [data-import](functions/data-import.md) | 2 | 4 | 1 | 3 | 1 | 0 | 11 |
| [data-refresh](functions/data-refresh.md) | 4 | 7 | 1 | 3 | 9 | 2 | 26 |
| [employee](functions/employee.md) | 1 | 2 | 0 | 0 | 0 | 0 | 3 |
| [fine-jv-entry](functions/fine-jv-entry.md) | 5 | 3 | 0 | 6 | 0 | 1 | 15 |
| [group](functions/group.md) | 1 | 1 | 0 | 1 | 0 | 0 | 3 |
| [gst-report](functions/gst-report.md) | 1 | 1 | 1 | 4 | 0 | 0 | 7 |
| [huid-report](functions/huid-report.md) | 1 | 0 | 0 | 1 | 0 | 0 | 2 |
| [item-opening](functions/item-opening.md) | 2 | 4 | 0 | 1 | 0 | 1 | 8 |
| [item](functions/item.md) | 1 | 1 | 0 | 0 | 0 | 0 | 2 |
| [ledger-report](functions/ledger-report.md) | 0 | 0 | 0 | 2 | 0 | 1 | 3 |
| [only-tag-entry](functions/only-tag-entry.md) | 0 | 0 | 0 | 1 | 0 | 0 | 1 |
| [order-cancel](functions/order-cancel.md) | 1 | 3 | 1 | 3 | 0 | 2 | 10 |
| [order-report](functions/order-report.md) | 0 | 0 | 0 | 2 | 0 | 0 | 2 |
| [party-opening](functions/party-opening.md) | 2 | 1 | 1 | 4 | 0 | 2 | 10 |
| [party](functions/party.md) | 3 | 2 | 0 | 0 | 0 | 0 | 5 |
| [product](functions/product.md) | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| [purchase-return](functions/purchase-return.md) | 3 | 6 | 1 | 2 | 0 | 3 | 15 |
| [purchase-rpt](functions/purchase-rpt.md) | 0 | 0 | 1 | 1 | 1 | 0 | 3 |
| [purchase](functions/purchase.md) | 5 | 5 | 7 | 6 | 4 | 2 | 29 |
| [sales-order](functions/sales-order.md) | 2 | 3 | 0 | 9 | 0 | 2 | 16 |
| [sales-report](functions/sales-report.md) | 2 | 2 | 1 | 2 | 0 | 1 | 8 |
| [sales-return](functions/sales-return.md) | 10 | 3 | 3 | 12 | 0 | 4 | 32 |
| [sales](functions/sales.md) | 6 | 7 | 3 | 13 | 7 | 5 | 41 |
| [stock-adjust](functions/stock-adjust.md) | 1 | 1 | 0 | 2 | 0 | 1 | 5 |
| [stock-report](functions/stock-report.md) | 2 | 0 | 0 | 2 | 0 | 1 | 5 |
| [tag-cancel](functions/tag-cancel.md) | 2 | 1 | 0 | 4 | 0 | 2 | 9 |
| [tag-opening](functions/tag-opening.md) | 1 | 2 | 1 | 2 | 0 | 2 | 8 |
| [tag-print](functions/tag-print.md) | 5 | 1 | 0 | 4 | 0 | 1 | 11 |
| [tag-stock](functions/tag-stock.md) | 0 | 0 | 1 | 1 | 0 | 0 | 2 |
| [tax](functions/tax.md) | 1 | 1 | 0 | 0 | 0 | 0 | 2 |
| [user-create](functions/user-create.md) | 2 | 4 | 0 | 1 | 0 | 1 | 8 |
| [wh-sales](functions/wh-sales.md) | 7 | 7 | 0 | 9 | 6 | 1 | 30 |
| [year-create](functions/year-create.md) | 6 | 3 | 0 | 1 | 0 | 0 | 10 |

## Rows that may move

Pull requests open on the day of the audit change some of these menus: #556 (closed years, linked returns, debit note book),
#558 (Sales), #561 (keys and numbers while a form loads) and #562 (double clicks, lost lines, two users), with WP-FX16 on Sales
Order, Sales Return, Purchase, Cash and Bank and Tag Stock. The rows of these menus were judged on `main`, without those
changes. Check the row again when one of them is merged.

## Work packages for the D rows

Ordered by effect. Effect 1 is money, tax, stock or a blocked operator, 2 is workflow, keys or data on screen, 3 is looks.
Packages OW1 to OW3 need the owner's answer before anything is built.

| Package | About | Rows | By effect (1 / 2 / 3) | Row IDs |
|---|---|---:|---|---|
| W1 | Money, tax and tenders (done) | 8 | 8 / 0 / 0 | PUR-177; SOR-140, 152; SRT-106, 130, 182, 220; WHS-018 |
| W2 | Vouchers the operator cannot save, and stock (done) | 6 | 6 / 0 / 0 | ART-042; IOP-032; POP-043; SRT-097, 170; SAL-059 |
| W3 | Order Cancel: cells that can be typed (done, with ORC-041 of W4) | 2 | 2 / 0 / 0 | ORC-017, 032 |
| W4 | Values the web refuses and the desktop saves | 25 | 11 / 14 / 0 | BPY-075, 076, 066; BRC-073, 074, 064; CPY-065, 056; CRC-068, 058; CON-055, 046; FJV-052, 050; SAL-549; WHS-223, 261; AIS-059; DRT-021, 028; ORC-041; STA-037, 038; TCN-053, 055 |
| W5 | Cash and Bank form | 16 | 0 / 16 / 0 | BPY-002, 003, 036, 063; BRC-002, 003, 035, 061; CPY-002, 003, 036, 053; CRC-002, 003, 036, 055 |
| W6 | Voucher number, Day box and Employee as User | 20 | 0 / 13 / 7 | BPY-005, 017, 014; BRC-005, 017, 014; CPY-005, 017, 014; CRC-005, 017, 014; CON-003, 009; FJV-003, 009; PRT-226; PUR-005; SAL-032; TCN-013 |
| W7 | Sales Order: totals rows and the Enter walk (done) | 7 | 0 / 6 / 1 | SOR-089, 097, 103, 104, 159, 164, 031 |
| W8 | Sales Return, Purchase and Purchase Rtn form | 8 | 0 / 5 / 3 | PRT-110; PUR-055, 082; SRT-029, 060, 228, 089, 092 |
| W9 | Sales and Wh Sales form | 12 | 0 / 7 / 5 | SAL-018, 019, 105, 528, 553, 432, 450, 464, 526; WHS-030, 043; POP-011 |
| W10 | Reports and prints | 14 | 2 / 9 / 3 | RSL-014, 056; RST-052, 079; RCB-004; RGS-003, 013, 022; RLD-036; WHS-052, 411, 412; ROR-010; PUR-286 |
| W11 | Contra, Fine JV, Approval and tag screens | 15 | 2 / 2 / 11 | ART-010, 005; TOP-027, 035; TPR-012, 026, 035; AIS-017; CON-020, 042, 074; FJV-023, 041; OTE-002; TCN-031 |
| W12 | Masters and utilities | 14 | 1 / 9 / 4 | BKS-009; MAD-028; CMP-005, 019; DIM-007; DRF-042, 044, 007; MGR-007; POP-023; USR-026; YCR-005; BTR-010, 011 |
| OW1 | Owner: extra boxes and buttons | 2 | 0 / 0 / 2 | RGS-014; POP-007 |
| C7 | Decided: no UPI box on Purchase and Sales Return, as on the desktop (done) | 2 | 2 / 0 / 0 | PUR-171; SRT-147 |
| OW2 | Decided 23 and 26 Dec: the five prints keep the Print right, the Tag Print save asks none, as on the desktop (done) | 6 | 0 / 6 / 0 | RHU-030; RLD-066; ROR-028; RPU-011; TPR-030; RTG-044 |
| OW3 | Owner: codes of the program accounts | 4 | 2 / 2 / 0 | DIM-017, 018; SAL-423; WHS-028 |

## Questions for the owner

- **OW1:** the GST grids and Csv buttons that Lite hides, and the Party Opening
  code that can be typed again after a load are web additions. Decision D17 covers Card and UPI on Cash and Bank vouchers only.
  Keep them?
- **OW3:** should companies made on the web use the desktop's account codes (cash party 00045 and the accounts 00001 to 00100)?
- **W2:** an opening carried from the year before can be changed on the desktop (POP-043, IOP-032). The web refused it;
  since C9 it is changed and deleted there too.
- **Class B, but the figures on paper differ from the desktop:** RGS-040 (returns in Gstr 3), RSL-028 and RSL-029 (Sales
  Register totals). Only an architect decided these so far.

## Second look

After the first pass 40 rows were drawn at random (23 of class A, B or C, 17 of the others) and judged again from the source
lines. The same reader did both passes, so the second look was not fully independent. One of the 40 changed: DRF-042,
from B to D. The pattern behind it was one reason written over a whole family of rows; checking the family moved DRF-044 too.
Every reason shared by several rows was then held against each of its rows; the other Data Refresh tools got a reason of their
own and kept their class.

## All rows

Desktop lines are those of the Lite build, web paths are under `web/`. Desktop, web, effect, size (S, M, L) and package are given
for D rows; the ledger row has the sources of the others.

### address

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MAD-002 | B | Desktop's next code is 110002 for every address after the first (`MS_ADD_MAST.cs:3519-3525`, the location digit is put before the whole code), so each new address overwrites the last one. | | | | | |
| MAD-018 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| MAD-022 | B | Desktop's Delete also removes the opening balance of that code (`MS_ADD_MAST.cs:4534-4535`): a balance disappears from the books. | | | | | |
| MAD-028 | D | **Done (C3).** WEB-CHANGE for one part: the first address, which the desktop loses, is imported. desktop-adaptations.md "Exel Import of the Address, Party and Item masters": the codes and the one transaction. As audited: Desktop shows Exel Import on a double click of the button panel and reads names and mobiles from a sheet (`MS_ADD_MAST.cs:4628-4666`). Web has no such button. A file can be uploaded in a browser, and D7 is about the Data Import menu only. | `MS_ADD_MAST.cs:4663-4666` | `apps/web/app/(app)/masters/addresses/page.tsx:621` | 2 | M | W12 |

### approval-isu

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| AIS-007 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| AIS-017 | D | **Done (C5).** Ght% is typed, read by no formula and saved in no column. As audited: Desktop lets Ght% be typed and stops there; nothing uses or saves it (`TR_APR_ISU.cs:3068-3228`, `TR_TAG_CAN.cs:3061-3069`). Web makes it read-only. | `TR_APR_ISU.cs:3068-3228` | `apps/web/lib/approvalGridColumns.ts:23` | 3 | S | W11 |
| AIS-051 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| AIS-055 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| AIS-059 | D | **Done (C5).** A code that EMP_MAST does not have is saved as typed. As audited: Desktop save (`TR_APR_ISU.cs:6131`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_APR_ISU.cs:6131` | `apps/api/src/modules/tour/approvalVoucher.ts:160` | 2 | S | W4 |
| AIS-061 | B | The weight is saved with a blank item code (`TR_APR_ISU.cs:6157`, `:6190`) and leaves the stock of no item: the item's stock stays too high. | | | | | |
| AIS-064 | A | Two users take the same tag. The desktop never looks again at save, so one piece would leave stock twice; the second save is refused. | | | | | |
| AIS-068 | B | A stone without an item is dropped without a word (`TR_APR_ISU.cs:2990`), while its weight has already been taken off the net weight of the line (`:2985-2986`): the saved net weight has no stones to explain it. | | | | | |
| AIS-072 | B | Desktop leaves `BAR_DETL.APR_ISU` at Y for a tag taken off the issue (`TR_APR_ISU.cs:6101-6103`): the piece is in the shop but can no longer be sold or issued. | | | | | |
| AIS-073 | B | Desktop lets a returned or billed line be removed; the return or the bill then points at nothing and the piece's stock no longer adds up. | | | | | |
| AIS-081 | B | Desktop looks only at returns and Wh Sales before it deletes (`TR_APR_ISU.cs:6627-6648`), then clears the approval mark and the stock rows of a piece that Sales has billed: a sold piece is in stock again. | | | | | |

### approval-rpt

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RAP-028 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |

### approval-rtn

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| ART-005 | D | **Done (C5).** The list has VchNo, VchDate, PartyName, TagQty, Year and Book. As audited: Desktop list has VchNo, VchDate, PartyName, TagQty, Year, Book (`TR_APR_ISU.cs:7566`). Web calls the count Balance and adds Issued and Adjusted. | `TR_APR_ISU.cs:7566-7593` | `apps/api/src/modules/tour/approvalHelp.ts:100-102` | 3 | S | W11 |
| ART-010 | D | **Done (C5).** The import works the Net of row 1 (`TR_APR_ISU.cs:7814-7815`); every other row starts at its Mrp, empty without one, and is saved so until the cursor enters the row, which works it (`MSG_RowColChange`, `:6932-7028`). As audited: Desktop starts Net at the Mrp of an imported line and saves that when the row is not touched (`TR_APR_ISU.cs:7750-7753`). Web takes the net amount of the issue. The saved net amounts differ. | `TR_APR_ISU.cs:7750-7753` | `apps/api/src/modules/tour/approvalHelp.ts:192-254` | 1 | S | W11 |
| ART-025 | B | A piece brought back under another party closes the issue of the party that holds it, while the return is recorded for a party that never had it. | | | | | |
| ART-027 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| ART-035 | B | Desktop leaves the issue line marked as returned when the line is taken off the return (`TR_APR_ISU.cs:6412-6417`): the piece is with the customer and no list shows it. | | | | | |
| ART-042 | D | **Done (WP-W2).** Such a return is changed and deleted. Refused only when the piece would then be neither in stock nor on an open issue line. As audited: Desktop changes or deletes such a return (`TR_APR_ISU.cs:6101-6103`, `:6664-6670`). Web refuses every change, also of date or description, while the issue line is missing: the operator is stuck with the voucher. A replay of real data would show whether such returns exist. May move with #556. | `TR_APR_ISU.cs:6412-6417` | `apps/api/src/modules/tour/approvalVoucher.ts:489-534` | 1 | M | W2 |

### auto-item

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MAI-004 | B | Desktop's box takes one character (`MS_AUTO_ITEM.cs:1220`), so the items are saved with a wrong HSN code, and bills and GST returns carry it. | | | | | |
| MAI-015 | B | Desktop looks only at the group's own items (`MS_AUTO_ITEM.cs:2878-2890`) and writes a second item with the same code: stock and bills cannot tell them apart. | | | | | |

### balance-trfr

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| BTR-003 | A | With one database there is no missing next-year file to fail on; the desktop's message is shown and nothing is written, as there. | | | | | |
| BTR-005 | N | Not reachable: the books behind these buttons have no Lite menu, so in a Lite company they carry nothing. | | | | | |
| BTR-010 | D | **Done (C3).** Cancel empties the Transfer Year; opening the screen reads it again. As audited: Desktop's Cancel empties the Transfer Year (`BtmSchm.cs:2564-2630`). Web keeps it. | `BtmSchm.cs:2564-2630` | `apps/web/app/(app)/company/balance-transfer/page.tsx:121-127` | 3 | S | W12 |
| BTR-011 | D | **Done (C3).** desktop-adaptations.md "Masters and tools (C3)": three buttons whose handlers are empty are left out. As audited: Desktop shows Print, Save and Delete, which do nothing (`BtmSchm.cs:2622-2646`). Web leaves them out. | `BtmSchm.cs:2622-2646` | `apps/web/app/(app)/company/balance-transfer/page.tsx:171-187` | 3 | S | W12 |
| BTR-012 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-013 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-020 | B | Desktop carries only what adds up to something other than 0 across money and metal, or pieces and weight (`BtmSchm.cs:2709`, `:2885`): such an opening is lost in the new year. | | | | | |
| BTR-023 | B | Desktop deletes every opening of the new year before the carry (`BtmSchm.cs:2687`, `:2853`): openings typed by hand are lost. | | | | | |
| BTR-025 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-027 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-030 | B | Desktop carries only what adds up to something other than 0 across money and metal, or pieces and weight (`BtmSchm.cs:2709`, `:2885`): such an opening is lost in the new year. | | | | | |
| BTR-033 | B | Desktop deletes every opening of the new year before the carry (`BtmSchm.cs:2687`, `:2853`): openings typed by hand are lost. | | | | | |
| BTR-036 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-040 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| BTR-044 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |

### bank-payment

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| BPY-002 | D | Desktop has no Mode box; the chosen book decides (`TR_CASH.cs:1743-1794`). Web shows a Mode select on every voucher. Only CARD and UPI rest on owner decision D17; CASH, BANK and CHEQUE repeat what the book says. Fix: show the box only where Card or UPI is switched on. | `TR_CASH.cs:1743-1794` | `apps/web/components/PaymentForm.tsx:565-566` | 2 | S | W5 |
| BPY-003 | D | Desktop has the grid only (`TR_CASH.cs:1730-1828`), and Enter on Kasar in the last row starts the next party (`:2312-2326`). Web opens a one-party form where Enter on Kasar goes to Save; the grid needs a tick first. | `TR_CASH.cs:1730-1828` | `apps/web/components/PaymentForm.tsx:689` | 2 | M | W5 |
| BPY-005 | D | Desktop: Voucher No is read-only until a double click (`TR_CASH.cs:3428-3430`), and a normal Enter walk starts at the date. Web: the number is selected and can be typed over at once. | `TR_CASH.cs:1361` | `apps/web/components/PaymentForm.tsx:505-513` | 2 | S | W6 |
| BPY-011 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| BPY-014 | D | Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CASH.cs:2625`, `:2762`). Web changes it with every typed date. Shown only, never saved. | `TR_CASH.cs:2625` | `apps/web/components/PaymentForm.tsx:548` | 3 | S | W6 |
| BPY-017 | D | Desktop fills the user's employee on every new voucher when Employee as User is Y (`TR_CASH.cs:2669-2672`). Web leaves it blank, though Sales, Sales Order, Approval and other web screens already do it: the reason has gone. | `TR_CASH.cs:2669-2672` | `apps/web/components/PaymentForm.tsx:112` | 2 | S | W6 |
| BPY-028 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| BPY-036 | D | Desktop lets the operator type over Ac Name, 50 letters, and stores it as AC_NAME of the row (`TR_CASH.cs:1940-1943`, `:3040`). Web makes it read-only, so another payee name cannot be recorded. | `TR_CASH.cs:1940-1943` | `apps/web/components/CashBankGrid.tsx:145-148` | 2 | S | W5 |
| BPY-063 | D | Desktop has no PAN box; Cash Received above the limit is refused (`TR_CASH.cs:2913-2925`). Web adds a PAN box and an Enter stop, and saves what is typed nowhere. | `TR_CASH.cs:2913-2925` | `apps/web/components/PaymentForm.tsx:693-703` | 2 | S | W5 |
| BPY-066 | D | Desktop opens the employee help on Enter, but its save (`TR_CASH.cs:3050`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CASH.cs:2907-2910` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| BPY-071 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| BPY-075 | D | Desktop saves a negative Amount or Kasar as typed (`TR_CASH.cs:3014`, `:3041-3043`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3014` | `apps/api/src/modules/finance/gridLines.ts:27-32` | 1 | S | W4 |
| BPY-076 | D | Desktop saves negative Charges as typed (`TR_CASH.cs:3042`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3042` | `apps/api/src/modules/finance/cashBank.ts:458-461` | 1 | S | W4 |
| BPY-077 | B | An opened voucher emptied and saved: the desktop deletes its CASH_DATA and AC_DATA and writes nothing (`TR_CASH.cs:2988-2990`, `:3071-3091`), without the Delete right and without the DELETE_DATA record. | | | | | |
| BPY-078 | B | Without a kasar account only one leg is posted (`Ac_Ledr.cs:571-606`) and the ledger does not balance; with the cash account in its place the kasar changes the cash on hand, though no cash moved. | | | | | |
| BPY-079 | B | Without the charges account of slot 3 the charge has one leg only (`Ac_Ledr.cs:595-610`): the ledger does not balance. | | | | | |
| BPY-105 | C | Only an extra stored value (the settlement account) that no Lite screen or report reads; the postings are the desktop's. | | | | | |
| BPY-106 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| BPY-118 | B | With no voucher open the box holds the next number. When another user has saved that number meanwhile, the desktop's Delete (`TR_CASH.cs:3200-3225`) erases that user's voucher. | | | | | |
| BPY-130 | C | Extra list under the form. The voucher help on F1 works beside it and the Enter walk does not touch the list. | | | | | |
| BPY-134 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| BPY-135 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| BPY-139 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |
| BPY-140 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |
| BPY-141 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### bank-received

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| BRC-002 | D | Desktop has no Mode box; the chosen book decides (`TR_CASH.cs:1743-1794`). Web shows a Mode select on every voucher. Only CARD and UPI rest on owner decision D17; CASH, BANK and CHEQUE repeat what the book says. Fix: show the box only where Card or UPI is switched on. | `TR_CASH.cs:1743-1794` | `apps/web/components/PaymentForm.tsx:565-566` | 2 | S | W5 |
| BRC-003 | D | Desktop has the grid only (`TR_CASH.cs:1730-1828`), and Enter on Kasar in the last row starts the next party (`:2312-2326`). Web opens a one-party form where Enter on Kasar goes to Save; the grid needs a tick first. | `TR_CASH.cs:1730-1828` | `apps/web/components/PaymentForm.tsx:689` | 2 | M | W5 |
| BRC-005 | D | Desktop: Voucher No is read-only until a double click (`TR_CASH.cs:3428-3430`), and a normal Enter walk starts at the date. Web: the number is selected and can be typed over at once. | `TR_CASH.cs:1361` | `apps/web/components/PaymentForm.tsx:505-513` | 2 | S | W6 |
| BRC-011 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| BRC-014 | D | Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CASH.cs:2625`, `:2762`). Web changes it with every typed date. Shown only, never saved. | `TR_CASH.cs:2625` | `apps/web/components/PaymentForm.tsx:548` | 3 | S | W6 |
| BRC-017 | D | Desktop fills the user's employee on every new voucher when Employee as User is Y (`TR_CASH.cs:2669-2672`). Web leaves it blank, though Sales, Sales Order, Approval and other web screens already do it: the reason has gone. | `TR_CASH.cs:2669-2672` | `apps/web/components/PaymentForm.tsx:112` | 2 | S | W6 |
| BRC-027 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| BRC-035 | D | Desktop lets the operator type over Ac Name, 50 letters, and stores it as AC_NAME of the row (`TR_CASH.cs:1940-1943`, `:3040`). Web makes it read-only, so another payee name cannot be recorded. | `TR_CASH.cs:1940-1943` | `apps/web/components/CashBankGrid.tsx:145-148` | 2 | S | W5 |
| BRC-061 | D | Desktop has no PAN box; Cash Received above the limit is refused (`TR_CASH.cs:2913-2925`). Web adds a PAN box and an Enter stop, and saves what is typed nowhere. | `TR_CASH.cs:2913-2925` | `apps/web/components/PaymentForm.tsx:693-703` | 2 | S | W5 |
| BRC-064 | D | Desktop opens the employee help on Enter, but its save (`TR_CASH.cs:3050`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CASH.cs:2907-2910` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| BRC-069 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| BRC-073 | D | Desktop saves a negative Amount or Kasar as typed (`TR_CASH.cs:3014`, `:3041-3043`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3014` | `apps/api/src/modules/finance/gridLines.ts:27-32` | 1 | S | W4 |
| BRC-074 | D | Desktop saves negative Charges as typed (`TR_CASH.cs:3042`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3042` | `apps/api/src/modules/finance/cashBank.ts:458-461` | 1 | S | W4 |
| BRC-075 | B | An opened voucher emptied and saved: the desktop deletes its CASH_DATA and AC_DATA and writes nothing (`TR_CASH.cs:2988-2990`, `:3071-3091`), without the Delete right and without the DELETE_DATA record. | | | | | |
| BRC-076 | B | Without a kasar account only one leg is posted (`Ac_Ledr.cs:571-606`) and the ledger does not balance; with the cash account in its place the kasar changes the cash on hand, though no cash moved. | | | | | |
| BRC-077 | B | Without the charges account of slot 3 the charge has one leg only (`Ac_Ledr.cs:595-610`): the ledger does not balance. | | | | | |
| BRC-103 | C | Only an extra stored value (the settlement account) that no Lite screen or report reads; the postings are the desktop's. | | | | | |
| BRC-104 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| BRC-116 | B | With no voucher open the box holds the next number. When another user has saved that number meanwhile, the desktop's Delete (`TR_CASH.cs:3200-3225`) erases that user's voucher. | | | | | |
| BRC-127 | C | Extra list under the form. The voucher help on F1 works beside it and the Enter walk does not touch the list. | | | | | |
| BRC-131 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| BRC-132 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| BRC-136 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |
| BRC-137 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### books

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| BKS-009 | D | **Done (C3).** Ctrl+O opens the two boxes of a saved book, and the save keeps what they hold. As audited: Desktop: Ctrl+O unlocks Tran In / Out and Invoice Type of a saved book (`MS_BOOK.cs:2896-2901`). Web never does, so a wrongly set new book cannot be put right. Refusing it only once the book has vouchers would be B. | `MS_BOOK.cs:2896-2901` | `apps/api/src/modules/masters/booksMaster.ts:564-604` | 1 | S | W12 |
| BKS-017 | E | Owner decision of 25 Nov 2026, recorded in web/apps/web/test/features/modules/books.mjs: Data Type is shown where the data types plan is on. | | | | | |
| BKS-020 | B | Desktop loads the accounts only on Enter (`MS_BOOK.cs:2968`). Left without Enter, a save stores the old accounts under the new transaction, and its vouchers post to them. | | | | | |
| BKS-021 | B | Desktop puts the family's account back on the last line (`MS_BOOK.cs:3001-3005`): after a save that line posts to another account. | | | | | |
| BKS-028 | B | The amount is posted to a code that no account has, so it is missing from every account list and the trial balance is out by it. | | | | | |
| BKS-036 | B | Desktop lets the transaction of a book with vouchers be changed: the old vouchers are then read and posted under another kind of book. | | | | | |
| BKS-038 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| BKS-042 | C | Extra button; nothing else on the form changes. | | | | | |

### cash-bank

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RCB-004 | D | **Done (C4).** Any two dates are taken; From after To or another year lists nothing. As audited: Desktop shows an empty list for such dates (`RP_CASH_BANK.cs:3160-3162`). Web refuses with a message. | `RP_CASH_BANK.cs:3160-3162` | `apps/api/src/modules/reports/cashBankReport.ts:336-354` | 2 | S | W10 |
| RCB-008 | A | The desktop reads again when its window comes to the front. A page in a browser has no such window to return to. | | | | | |
| RCB-024 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |

### cash-payment

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| CPY-002 | D | Desktop has no Mode box; the chosen book decides (`TR_CASH.cs:1743-1794`). Web shows a Mode select on every voucher. Only CARD and UPI rest on owner decision D17; CASH, BANK and CHEQUE repeat what the book says. Fix: show the box only where Card or UPI is switched on. | `TR_CASH.cs:1743-1794` | `apps/web/components/PaymentForm.tsx:565-566` | 2 | S | W5 |
| CPY-003 | D | Desktop has the grid only (`TR_CASH.cs:1730-1828`), and Enter on Kasar in the last row starts the next party (`:2312-2326`). Web opens a one-party form where Enter on Kasar goes to Save; the grid needs a tick first. | `TR_CASH.cs:1730-1828` | `apps/web/components/PaymentForm.tsx:689` | 2 | M | W5 |
| CPY-005 | D | Desktop: Voucher No is read-only until a double click (`TR_CASH.cs:3428-3430`), and a normal Enter walk starts at the date. Web: the number is selected and can be typed over at once. | `TR_CASH.cs:1361` | `apps/web/components/PaymentForm.tsx:505-513` | 2 | S | W6 |
| CPY-011 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| CPY-014 | D | Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CASH.cs:2625`, `:2762`). Web changes it with every typed date. Shown only, never saved. | `TR_CASH.cs:2625` | `apps/web/components/PaymentForm.tsx:548` | 3 | S | W6 |
| CPY-017 | D | Desktop fills the user's employee on every new voucher when Employee as User is Y (`TR_CASH.cs:2669-2672`). Web leaves it blank, though Sales, Sales Order, Approval and other web screens already do it: the reason has gone. | `TR_CASH.cs:2669-2672` | `apps/web/components/PaymentForm.tsx:112` | 2 | S | W6 |
| CPY-027 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| CPY-036 | D | Desktop lets the operator type over Ac Name, 50 letters, and stores it as AC_NAME of the row (`TR_CASH.cs:1940-1943`, `:3040`). Web makes it read-only, so another payee name cannot be recorded. | `TR_CASH.cs:1940-1943` | `apps/web/components/CashBankGrid.tsx:145-148` | 2 | S | W5 |
| CPY-053 | D | Desktop has no PAN box; Cash Received above the limit is refused (`TR_CASH.cs:2913-2925`). Web adds a PAN box and an Enter stop, and saves what is typed nowhere. | `TR_CASH.cs:2913-2925` | `apps/web/components/PaymentForm.tsx:693-703` | 2 | S | W5 |
| CPY-056 | D | Desktop opens the employee help on Enter, but its save (`TR_CASH.cs:3050`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CASH.cs:2907-2910` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| CPY-061 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| CPY-065 | D | Desktop saves a negative Amount or Kasar as typed (`TR_CASH.cs:3014`, `:3041-3043`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3014` | `apps/api/src/modules/finance/gridLines.ts:27-32` | 1 | S | W4 |
| CPY-067 | B | An opened voucher emptied and saved: the desktop deletes its CASH_DATA and AC_DATA and writes nothing (`TR_CASH.cs:2988-2990`, `:3071-3091`), without the Delete right and without the DELETE_DATA record. | | | | | |
| CPY-068 | B | Without a kasar account only one leg is posted (`Ac_Ledr.cs:571-606`) and the ledger does not balance; with the cash account in its place the kasar changes the cash on hand, though no cash moved. | | | | | |
| CPY-090 | C | Only an extra stored value (the settlement account) that no Lite screen or report reads; the postings are the desktop's. | | | | | |
| CPY-091 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| CPY-103 | B | With no voucher open the box holds the next number. When another user has saved that number meanwhile, the desktop's Delete (`TR_CASH.cs:3200-3225`) erases that user's voucher. | | | | | |
| CPY-114 | C | Extra list under the form. The voucher help on F1 works beside it and the Enter walk does not touch the list. | | | | | |
| CPY-118 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| CPY-119 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| CPY-123 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |
| CPY-124 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### cash-received

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| CRC-002 | D | Desktop has no Mode box; the chosen book decides (`TR_CASH.cs:1743-1794`). Web shows a Mode select on every voucher. Only CARD and UPI rest on owner decision D17; CASH, BANK and CHEQUE repeat what the book says. Fix: show the box only where Card or UPI is switched on. | `TR_CASH.cs:1743-1794` | `apps/web/components/PaymentForm.tsx:565-566` | 2 | S | W5 |
| CRC-003 | D | Desktop has the grid only (`TR_CASH.cs:1730-1828`), and Enter on Kasar in the last row starts the next party (`:2312-2326`). Web opens a one-party form where Enter on Kasar goes to Save; the grid needs a tick first. | `TR_CASH.cs:1730-1828` | `apps/web/components/PaymentForm.tsx:689` | 2 | M | W5 |
| CRC-005 | D | Desktop: Voucher No is read-only until a double click (`TR_CASH.cs:3428-3430`), and a normal Enter walk starts at the date. Web: the number is selected and can be typed over at once. | `TR_CASH.cs:1361` | `apps/web/components/PaymentForm.tsx:505-513` | 2 | S | W6 |
| CRC-011 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| CRC-014 | D | Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CASH.cs:2625`, `:2762`). Web changes it with every typed date. Shown only, never saved. | `TR_CASH.cs:2625` | `apps/web/components/PaymentForm.tsx:548` | 3 | S | W6 |
| CRC-017 | D | Desktop fills the user's employee on every new voucher when Employee as User is Y (`TR_CASH.cs:2669-2672`). Web leaves it blank, though Sales, Sales Order, Approval and other web screens already do it: the reason has gone. | `TR_CASH.cs:2669-2672` | `apps/web/components/PaymentForm.tsx:112` | 2 | S | W6 |
| CRC-027 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| CRC-036 | D | Desktop lets the operator type over Ac Name, 50 letters, and stores it as AC_NAME of the row (`TR_CASH.cs:1940-1943`, `:3040`). Web makes it read-only, so another payee name cannot be recorded. | `TR_CASH.cs:1940-1943` | `apps/web/components/CashBankGrid.tsx:145-148` | 2 | S | W5 |
| CRC-055 | D | Desktop has no PAN box; Cash Received above the limit is refused (`TR_CASH.cs:2913-2925`). Web adds a PAN box and an Enter stop, and saves what is typed nowhere. | `TR_CASH.cs:2913-2925` | `apps/web/components/PaymentForm.tsx:693-703` | 2 | S | W5 |
| CRC-058 | D | Desktop opens the employee help on Enter, but its save (`TR_CASH.cs:3050`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CASH.cs:2907-2910` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| CRC-064 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| CRC-068 | D | Desktop saves a negative Amount or Kasar as typed (`TR_CASH.cs:3014`, `:3041-3043`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CASH.cs:3014` | `apps/api/src/modules/finance/gridLines.ts:27-32` | 1 | S | W4 |
| CRC-070 | B | An opened voucher emptied and saved: the desktop deletes its CASH_DATA and AC_DATA and writes nothing (`TR_CASH.cs:2988-2990`, `:3071-3091`), without the Delete right and without the DELETE_DATA record. | | | | | |
| CRC-071 | B | Without a kasar account only one leg is posted (`Ac_Ledr.cs:571-606`) and the ledger does not balance; with the cash account in its place the kasar changes the cash on hand, though no cash moved. | | | | | |
| CRC-093 | C | Only an extra stored value (the settlement account) that no Lite screen or report reads; the postings are the desktop's. | | | | | |
| CRC-094 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| CRC-106 | B | With no voucher open the box holds the next number. When another user has saved that number meanwhile, the desktop's Delete (`TR_CASH.cs:3200-3225`) erases that user's voucher. | | | | | |
| CRC-117 | C | Extra list under the form. The voucher help on F1 works beside it and the Enter walk does not touch the list. | | | | | |
| CRC-121 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| CRC-122 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| CRC-126 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |
| CRC-127 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### company

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| CMP-005 | D | **Done (C3).** An opened company can be typed in at once. As audited: Desktop: the boxes can be typed in at once (`MS_COMPANY.cs:5759-5846`). Web shows the company read-only until Edit is pressed. | `MS_COMPANY.cs:5759-5846` | `apps/web/app/(app)/masters/companies/page.tsx:124-127` | 2 | S | W12 |
| CMP-011 | N | No difference: the desktop box takes 30 letters, but its column holds 15, so a longer text cannot be saved there either. | | | | | |
| CMP-013 | A | Server addresses for the desktop's own uploads from the PC; a hosted app has none to set. | | | | | |
| CMP-019 | D | **Done (C3).** Three tabs, one at a time; the cursor going to a box of another tab opens it. As audited: Desktop has three tabs (`MS_COMPANY.cs:4499-4935`). Web shows the three parts under each other. | `MS_COMPANY.cs:4499-4935` | `apps/web/app/(app)/masters/companies/page.tsx:493-532` | 3 | M | W12 |
| CMP-023 | N | No effect in Lite: the box holds logins for the E Invoice book, which has no Lite menu. | | | | | |
| CMP-024 | N | No effect in Lite: the names are read only by editions A and E (`MDI_FORM.cs:12555-12630`). | | | | | |
| CMP-031 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| CMP-034 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| CMP-038 | N | No difference in use: such a date is refused with the same text on both. | | | | | |
| CMP-042 | N | Not reachable: Lite does not make a second company, so there is no other company to delete. | | | | | |
| CMP-045 | E | Owner decision D4 (27 and 28 Nov): the reset clears the data and keeps the company, with a second confirmation and an archive. | | | | | |

### contra-entry

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| CON-003 | D | **Done (C2).** Read-only until a double click and again after a clear or a shown voucher; F1, Up, Down and Enter work either way. As audited: Desktop: Voucher No is read-only until a double click (`TR_CONTRA.cs:2371`, `:3204-3206`). Web: the number is selected and can be typed over at once. | `TR_CONTRA.cs:2371` | `apps/web/app/(app)/txn/contra/page.tsx:389-397` | 2 | S | W6 |
| CON-007 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| CON-009 | D | **Done (C2).** Written when the form is cleared or a voucher is shown; a typed date leaves it. As audited: Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CONTRA.cs:2369`, `:2448`). Web changes it with every typed date. Shown only, never saved. | `TR_CONTRA.cs:2369` | `apps/web/app/(app)/txn/contra/page.tsx:423` | 3 | S | W6 |
| CON-018 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| CON-020 | D | **Done (C2).** One row; Enter on the last cell adds the next. As audited: Desktop opens with one row and adds the next on Enter (`TR_CONTRA.cs:1417`, `:2055`). Web opens with two. | `TR_CONTRA.cs:1417` | `apps/web/app/(app)/txn/contra/page.tsx:72` | 3 | S | W11 |
| CON-023 | B | Desktop changes only the label of row 1 (`TR_CONTRA.cs:1526-1545`). The amounts stay in the old columns and are posted there, so the money lands on the other side than the form says. | | | | | |
| CON-042 | D | **Done (C2).** Nothing is said about the totals before Save. The second line of sums under the grid is gone too. As audited: Desktop says nothing before Save (`TR_CONTRA.cs:2692-2694`). Web shows a balance line under the grid while typing: an extra that changes the look of the form. | `TR_CONTRA.cs:2692-2694` | `apps/web/app/(app)/txn/contra/page.tsx:619-623` | 3 | S | W11 |
| CON-046 | D | **Done (C2).** Stored as typed (done with C1). As audited: Desktop save (`TR_CONTRA.cs:2803`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CONTRA.cs:2803` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| CON-052 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| CON-053 | B | **Done (C9): removed as on the desktop, with the guards of the save, and logged.** As audited: The desktop's save deletes the voucher's rows first and writes back nothing when all is empty, so an opened voucher is erased without the Delete right and without the DELETE_DATA record. | | | | | |
| CON-054 | B | The desktop counts the row in the totals and then leaves it out (`TR_CONTRA.cs:2765`): the voucher is posted for less than was typed and nobody is told. | | | | | |
| CON-055 | D | **Done (C2).** Saved with its sign in the row, its mirror, both ledger legs and the day book. As audited: Desktop saves a negative amount (`TR_CONTRA.cs:2765`, `:2787-2797`) and its mirror leg; the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CONTRA.cs:2765` | `apps/api/src/modules/finance/contra.ts:136-137` | 1 | S | W4 |
| CON-056 | B | The amount is posted to a code that no account has, so it is missing from every account list and the trial balance is out by it. | | | | | |
| CON-070 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| CON-074 | D | **Done (C2).** Equal rows come back as one with their sum. As audited: Desktop reads the rows back grouped, equal rows as one with the sum (`TR_CONTRA.cs:2459`, `:2541`). Web keeps them as entered. Totals are equal. | `TR_CONTRA.cs:2541` | `apps/api/src/modules/finance/contra.ts:474-481` | 3 | S | W11 |
| CON-076 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| CON-077 | B | Desktop deletes and writes the ledger rows of every edit (`TR_CONTRA.cs:2884-2885`), so an unchanged bank leg loses its cleared mark and turns up as uncleared. | | | | | |
| CON-084 | A | The voucher is gone only because another user deleted it; the web says so instead of "Delete Success.". | | | | | |
| CON-097 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |

### daily-rate

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| DRT-015 | B | Desktop prices all rows again on the second Enter (`MS_RATE.cs:2338`, `:2349`): a price typed by hand is lost without a word, and the day's bills use the other one. | | | | | |
| DRT-016 | B | Desktop leaves the prices of the rate typed before in the grid (`MS_RATE.cs:2338`): the day's bills use prices of a wrong rate. | | | | | |
| DRT-021 | D | **Done (C3).** An unknown code shows no name and is saved. As audited: Desktop shows a blank name for an unknown code and saves it (`MS_RATE.cs:1771-1778`); the web refuses the save. No loss could be named. | `MS_RATE.cs:1199-1218` | `apps/web/app/(app)/txn/daily-rate/page.tsx:365-385` | 2 | S | W4 |
| DRT-028 | D | **Done (C3).** Any rate that is not 0 is saved. As audited: Desktop saves any rate that is not 0 (`MS_RATE.cs:1903`); the web refuses a negative one. A slip of the finger, seen at the next bill; no silent loss could be named. | `MS_RATE.cs:1904-1923` | `apps/api/src/modules/masters/dailyRate.ts:70-78` | 2 | S | W4 |

### data-backup

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| DBK-002 | A | The desktop copies database files of the PC into a folder. A hosted app has no folder, no SQL Server file and no program to close; the browser saves one file of the company. | | | | | |
| DBK-003 | A | The desktop copies database files of the PC into a folder. A hosted app has no folder, no SQL Server file and no program to close; the browser saves one file of the company. | | | | | |
| DBK-007 | A | The desktop copies database files of the PC into a folder. A hosted app has no folder, no SQL Server file and no program to close; the browser saves one file of the company. | | | | | |
| DBK-009 | A | The desktop copies database files of the PC into a folder. A hosted app has no folder, no SQL Server file and no program to close; the browser saves one file of the company. | | | | | |
| DBK-012 | A | A .BAK is a file of SQL Server on the PC. The hosted database is another product and cannot read or write it. | | | | | |
| DBK-013 | C | The desktop's Restore button is never visible. The web has it for administrators; the backup itself works as before. | | | | | |
| DBK-015 | A | The desktop copies database files of the PC into a folder. A hosted app has no folder, no SQL Server file and no program to close; the browser saves one file of the company. | | | | | |

### data-import

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| DIM-005 | E | Owner decision D7 (30 Nov): Data Import takes Lite Soft only. | | | | | |
| DIM-007 | D | **Done (C3).** The question first, then the file. A file that is clean is imported at once; one that would leave rows out says so before anything is written (docs/handbook/web/data-import.md, D-IMP-2). As audited: Desktop asks first and then takes the file (`UT_IMPORT.cs:8422-8430`). Web reads the file, shows it and asks after that. | `UT_IMPORT.cs:8422-8430` | `apps/web/app/(app)/utilities/data-import/page.tsx:145-150` | 2 | S | W12 |
| DIM-008 | B | Desktop deletes the accounts, items, tags and openings of the company before it reads the file (`UT_IMPORT.cs:8433-8437`, `:8696-8698`): a company with data loses it. | | | | | |
| DIM-009 | B | Desktop stops at the first row that does not fit, after the old data is deleted: the company is left with half its data. | | | | | |
| DIM-010 | B | Desktop deletes the accounts, items, tags and openings of the company before it reads the file (`UT_IMPORT.cs:8433-8437`, `:8696-8698`): a company with data loses it. | | | | | |
| DIM-013 | B | Desktop saves an empty address line when it holds an apostrophe: the address is lost. | | | | | |
| DIM-017 | D | Desktop keeps accounts 00001 to 00100 under their own codes (`UT_IMPORT.cs:8697`, `:4330-4333`). Web puts them on web codes of the same use, because a web company has other program accounts. The code list and every ledger show another code than before. | `UT_IMPORT.cs:8697` | `apps/api/src/modules/utilities/dataImportLite.ts:266-280` | 1 | L | OW3 |
| DIM-018 | D | Follows from DIM-017: two old accounts land on one web account and their openings are added up, so they cannot be told apart any more (`UT_IMPORT.cs:4349-4352`). | `UT_IMPORT.cs:4349-4352` | `apps/api/src/modules/utilities/dataImportLite.ts:472-505` | 1 | L | OW3 |
| DIM-024 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| DIM-025 | C | The web writes the stock and ledger rows at once; on the desktop the operator must run Data Refresh first. Running it on the web too changes nothing. | | | | | |
| DIM-028 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |

### data-refresh

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| DRF-003 | E | Owner decision G225 (docs/handbook/web/data-refresh.md): one Print right for all six Data Refresh actions. | | | | | |
| DRF-004 | E | Owner decision of 27 Nov 2026 (docs/handbook/web/data-refresh.md): Account checks and repairs, it does not wipe and rebuild; orphans and locked vouchers are listed. | | | | | |
| DRF-005 | C | Extra: undo of a run. The run itself is unchanged. | | | | | |
| DRF-007 | D | **Done (C3).** desktop-adaptations.md "Masters and tools (C3)": three buttons whose handlers are empty are left out. As audited: Desktop shows Save, Print and Delete, which do nothing (`MS_UPDATE.cs:2309-2332`). Web leaves them out. | `MS_UPDATE.cs:2309-2332` | `apps/web/app/(app)/utilities/data-refresh/page.tsx:344-380` | 3 | S | W12 |
| DRF-011 | E | Owner decision D11 (28 Nov): Data Refresh applies a family only after its fixtures and a real-year replay are clean. Until then the difference is shown, not repaired. An open piece of work, not a finished state. | | | | | |
| DRF-017 | E | Owner decision of 27 Nov 2026 (docs/handbook/web/data-refresh.md): Account checks and repairs, it does not wipe and rebuild; orphans and locked vouchers are listed. | | | | | |
| DRF-018 | E | Owner decision of 27 Nov 2026 (docs/handbook/web/data-refresh.md): Account checks and repairs, it does not wipe and rebuild; orphans and locked vouchers are listed. | | | | | |
| DRF-022 | E | Owner decision D11 (28 Nov): Data Refresh applies a family only after its fixtures and a real-year replay are clean. Until then the difference is shown, not repaired. An open piece of work, not a finished state. | | | | | |
| DRF-023 | E | Owner decision D11 (28 Nov): Data Refresh applies a family only after its fixtures and a real-year replay are clean. Until then the difference is shown, not repaired. An open piece of work, not a finished state. | | | | | |
| DRF-024 | E | Owner decision D11 (28 Nov): Data Refresh applies a family only after its fixtures and a real-year replay are clean. Until then the difference is shown, not repaired. An open piece of work, not a finished state. | | | | | |
| DRF-025 | E | Owner decision D11 (28 Nov): Data Refresh applies a family only after its fixtures and a real-year replay are clean. Until then the difference is shown, not repaired. An open piece of work, not a finished state. | | | | | |
| DRF-026 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| DRF-027 | N | No effect: the dates count only when posting by day is on, which the installer leaves off. | | | | | |
| DRF-033 | A | These steps change the tables of a PC's database after a program update. On a hosted app the release does it once for everybody. | | | | | |
| DRF-034 | A | These steps change the tables of a PC's database after a program update. On a hosted app the release does it once for everybody. | | | | | |
| DRF-035 | A | These steps change the tables of a PC's database after a program update. On a hosted app the release does it once for everybody. | | | | | |
| DRF-036 | B | Desktop writes the opening balances over with figures worked out from the ledger, in one press, without preview or undo (`MS_UPDATE.cs:32108-32142`): openings typed by hand are lost. The web keeps the button on Data Repair, for administrators. | | | | | |
| DRF-037 | B | Desktop writes the karigar fine of every tag, sale and wh sale line over (`MS_UPDATE.cs:32009-32043`), without preview or undo: a fine typed by hand is lost. The web keeps it on Data Repair, for administrators. | | | | | |
| DRF-038 | B | Desktop writes the weight of sold lines over with the tag's weight of today (`MS_UPDATE.cs:31985-32007`), without preview or undo: the weight that was billed is lost. The web keeps it on Data Repair, for administrators. | | | | | |
| DRF-039 | B | Desktop sets the tag number of saved lines to N (`MS_UPDATE.cs:31781-31869`, `:32457-32487`), without preview or undo: which piece was sold is lost. The web keeps it on Data Repair, for administrators. | | | | | |
| DRF-040 | B | Desktop sets the tag number of saved lines to N (`MS_UPDATE.cs:31781-31869`, `:32457-32487`), without preview or undo: which piece was sold is lost. The web keeps it on Data Repair, for administrators. | | | | | |
| DRF-042 | D | **Done (C3).** SrNo Mast Update, shown by Ctrl+O, under the Print right of the screen like the other actions (G225). As audited: Desktop's button only adds the serial records that are missing and changes nothing else (`MS_UPDATE.cs:31913-31942`), so nothing can be lost. Web has it on another page, Data Repair, for administrators. | `MS_UPDATE.cs:31913-31942` | `apps/api/src/modules/utilities/srnoMastRepair.ts:55-90` | 2 | S | W12 |
| DRF-043 | B | Desktop numbers the opening tags again and writes over the old number too (`MS_UPDATE.cs:31944-31983`): links from other vouchers cannot be found again. The web keeps it on Data Repair, for administrators. | | | | | |
| DRF-044 | D | **Done (C3).** A Stock Set, shown by Ctrl+O, under the Print right of the screen like the other actions (G225). As audited: Desktop's button only sets type A on tags that are in stock (`MS_UPDATE.cs:32489-32518`); in Lite they have it already, so nothing can be lost. Web has it on another page, Data Repair, for administrators. | `MS_UPDATE.cs:32489-32518` | `apps/api/src/modules/utilities/dataRepairOps.ts:136-200` | 2 | S | W12 |
| DRF-045 | B | Desktop deletes every tag and loose opening of the location and has no undo (`MS_UPDATE.cs:31871-31911`): the stock is lost. | | | | | |
| DRF-046 | N | Not reachable: the CRM pack is not part of Lite. | | | | | |

### employee

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MEM-003 | B | Desktop offers a code that is in use, or stops with an error (`MS_EMP.cs:1260-1267`): the save then writes over another employee. | | | | | |
| MEM-016 | B | Desktop writes a new row without these columns (`MS_EMP.cs:1493-1515`, `MS_ITEM.cs:3226-3231`): every edit wipes stored figures the form does not show. | | | | | |
| MEM-017 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |

### fine-jv-entry

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| FJV-003 | D | **Done (C2).** Read-only until a double click and again after a clear or a shown voucher; F1, Up, Down and Enter work either way. As audited: Desktop: Voucher No is read-only until a double click (`TR_CONTRA.cs:2371`, `:3204-3206`). Web: the number is selected and can be typed over at once. | `TR_CONTRA.cs:2371` | `apps/web/app/(app)/txn/fine-jv/page.tsx:453-461` | 2 | S | W6 |
| FJV-007 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| FJV-009 | D | **Done (C2).** Written when the form is cleared or a voucher is shown; a typed date leaves it. As audited: Desktop sets the weekday only when the form is cleared or a voucher is shown (`TR_CONTRA.cs:2369`, `:2448`). Web changes it with every typed date. Shown only, never saved. | `TR_CONTRA.cs:2369` | `apps/web/app/(app)/txn/fine-jv/page.tsx:495` | 3 | S | W6 |
| FJV-021 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| FJV-023 | D | **Done (C2).** One row; Enter on the last cell adds the next. As audited: Desktop opens with one row and adds the next on Enter (`TR_CONTRA.cs:1417`, `:2055`). Web opens with two. | `TR_CONTRA.cs:1417` | `apps/web/app/(app)/txn/fine-jv/page.tsx:77` | 3 | S | W11 |
| FJV-026 | B | Desktop changes only the label of row 1 (`TR_CONTRA.cs:1526-1545`). The amounts stay in the old columns and are posted there, so the money lands on the other side than the form says. | | | | | |
| FJV-041 | D | **Done (C2).** Nothing is said about the totals before Save. As audited: Desktop says nothing before Save (`TR_CONTRA.cs:2692-2694`). Web shows a balance line under the grid while typing: an extra that changes the look of the form. | `TR_CONTRA.cs:2692-2694` | `apps/web/app/(app)/txn/fine-jv/page.tsx:722-726` | 3 | S | W11 |
| FJV-049 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| FJV-050 | D | **Done (C2).** Stored as typed (done with C1). As audited: Desktop save (`TR_CONTRA.cs:2803`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_CONTRA.cs:2803` | `apps/api/src/modules/finance/fineJv.ts:265-271` | 2 | S | W4 |
| FJV-052 | D | **Done (C2).** Saved with its sign in the row, its mirror and both ledger legs. As audited: Desktop saves a negative fine (`TR_CONTRA.cs:2765`, `:2787-2788`) and its mirror leg; the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_CONTRA.cs:2765` | `apps/api/src/modules/finance/fineJv.ts:181` | 1 | S | W4 |
| FJV-054 | B | **Done (C9): removed as on the desktop, with the guards of the save, and logged.** As audited: The desktop's save deletes the voucher's rows first and writes back nothing when all is empty, so an opened voucher is erased without the Delete right and without the DELETE_DATA record. | | | | | |
| FJV-064 | A | One transaction. The desktop deletes first and writes afterwards, so a failure half way leaves the voucher or the run half gone. | | | | | |
| FJV-071 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| FJV-072 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| FJV-090 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |

### group

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MGR-007 | D | **Done (C3).** Up to 50 letters as typed. A group with items takes 2, the width of the item column; the desktop writes the group and then fails on its items. As audited: Desktop stores a trade type of up to 50 letters as typed (`MS_GROUP.cs:1871`). Web refuses more than 2, because its own item column is that short. | `MS_GROUP.cs:1871` | `apps/api/src/modules/masters/groupMaster.ts:256-260` | 2 | S | W12 |
| MGR-019 | B | Desktop writes the group again without GR_RATE (`MS_GROUP.cs:1862-1885`): after an edit the group's rate of the day is gone and bills open without a rate. | | | | | |
| MGR-021 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |

### gst-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RGS-003 | D | **Done (C4).** Any two dates are taken, by the forms and the grids. As audited: Desktop prints what lies between the dates, an empty form if nothing does (`RP_GST.cs:1721`). Web refuses. | `RP_GST.cs:1721` | `apps/api/src/modules/reports/gstPrintRequest.ts:63-70` | 2 | S | W10 |
| RGS-013 | D | **Done (C4).** Gstr 1, 2 and 3 print; the grids are Grid Gstr 1, 2 and 3. As audited: Desktop's Gstr 1, 2 and 3 print the form at once (`RP_GST.cs:2585-2598`). Web shows a grid under these names and has separate Print buttons. An architect's decision, not the owner's. | `RP_GST.cs:2585-2598` | `apps/web/app/(app)/reports/gst-report/page.tsx:169-204` | 2 | S | W10 |
| RGS-014 | D | Desktop hides the grids and the Csv buttons in Lite (`RP_GST.cs:1649-1655`). Web shows them. Useful, but not Lite; keeping them needs the owner. | `RP_GST.cs:1649-1655` | `apps/web/app/(app)/reports/gst-report/page.tsx:206-226` | 3 | S | OW1 |
| RGS-016 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web shows the print in the page and the browser prints it. | | | | | |
| RGS-022 | D | **Done (C4).** SAME without a change: the heading B2CS(7) is on the CRYSTAL_RPT N path, which Lite does not reach (`MS_OPNCOMP.cs:1283-1286`); the path Lite uses prints CDNR(9B) (`RP_GST.cs:2020`). As audited: Desktop prints "Summary For B2CS(7)" over the CDNR part (`RP_GST.cs:2016-2026`). Web prints the right heading. A slip, but no figure is affected, so by the rule it is not B. | `RP_GST.cs:2016-2026` | `apps/api/src/modules/reports/gstPrintData.ts:80` | 3 | S | W10 |
| RGS-033 | C | Desktop prints the captions of the two GST numbers without the numbers. Web fills them in; nothing else on the form changes. | | | | | |
| RGS-040 | B | Desktop leaves sales and purchase returns out of Gstr 3 (measured on Windows: a Lite return writes no TAX_DATA): the shop declares and pays too much tax. | | | | | |

### huid-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RHU-020 | A | The desktop writes blanks into the shared tables whenever somebody opens the report. The web reads a blank the same way and writes nothing; the figures are equal. | | | | | |
| RHU-030 | D | Desktop (`RP_HUID.cs:2187-2196`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. The ledger called this an owner decision; no record of one was found. | `RP_HUID.cs:2189-2222` | `apps/api/src/routes/huidReport.ts:243-275` | 2 | S | OW2 |

### item-opening

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| IOP-007 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| IOP-019 | B | Desktop drops the number when the cell is left with an arrow key (`TR_ITM_OPBL.cs:886-888`): a typed opening weight is lost without a word. | | | | | |
| IOP-026 | B | Desktop saves the rows on the screen under the type now chosen (`TR_ITM_OPBL.cs:1414-1431`): gold openings replace the silver ones. | | | | | |
| IOP-028 | B | Desktop writes opening stock for a blank item code (`TR_ITM_OPBL.cs:1423-1431`): the weight belongs to no item. | | | | | |
| IOP-031 | B | Desktop deletes every stock row of book 000 with that letter (`TR_ITM_OPBL.cs:1453`): openings that came from Tag Opening leave the stock. | | | | | |
| IOP-032 | D | **Done (C9).** Changed, emptied and deleted there. The new figures stand in ITM_OPBL and the difference is posted as a correction, so the closed year keeps its stock. As audited: Desktop lets the shop change or delete a carried item opening (`TR_ITM_OPBL.cs:1414-1455`). Web refuses every save of that type and sends the operator to the closed year. An architect's decision, "owner may override". The operator is stuck when the closed year is wrong. May move with #556. | `TR_ITM_OPBL.cs:1414-1455` | `apps/api/src/modules/stock/itemOpening.ts:362-376` | 1 | M | W2 |
| IOP-034 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| IOP-037 | N | No difference in Lite: only data type A exists there, so there is no second type whose rows could be taken along. | | | | | |

### item

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MIT-025 | B | Desktop writes a new row without these columns (`MS_EMP.cs:1493-1515`, `MS_ITEM.cs:3226-3231`): every edit wipes stored figures the form does not show. | | | | | |
| MIT-027 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |

### ledger-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RLD-036 | D | **Done (C4).** The Date column is the day of the entry. As audited: Desktop's Date column shows the day the entry was made (`RP_LEDR.cs:7097`, `:7915`). Web shows the voucher date. For a voucher entered late the ledger shows another date. | `RP_LEDR.cs:7097` | `apps/api/src/modules/reports/accountLedgerQueries.ts:348` | 2 | S | W10 |
| RLD-050 | N | Not reachable: the length of a five-digit voucher number is compared with 0 (`RP_LEDR.cs:10654`), which is never smaller. | | | | | |
| RLD-066 | D | Desktop (`RP_LEDR.cs:10479-10485`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. | `RP_LEDR.cs:10481-10483` | `apps/api/src/modules/reports/ledgerFinePrints.ts:33-47` | 2 | S | OW2 |

### only-tag-entry

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| OTE-002 | D | **Done (C5).** Name, pieces, gross and net are four boxes beside the code and take no typing. As audited: Desktop shows name, pieces, gross and net as boxes beside the stock item code (`TR_TAG_OPBL.cs:10124-10132`). Web shows one line of text under it. | `TR_TAG_OPBL.cs:10124-10148` | `apps/web/app/(app)/txn/tag-opening/page.tsx:922-966` | 3 | S | W11 |

### order-cancel

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| ORC-006 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| ORC-017 | D | **Done (WP-W3).** The desktop does not keep a typed PaidAmt or Paid Ac Name (`:2385`, `:2447`, `:3553`), and neither does the web. As audited: Desktop lets AcCode, Ac Name, OrdAmt, PaidAmt and Paid Ac Name be typed over and saves them (`TR_SL_ORD_ADJ.cs:2286-2360`, `:3526-3541`). Web only stops there. | `TR_SL_ORD_ADJ.cs:2286-2360` | `apps/web/components/OrderCancelGridRow.tsx:60-75` | 1 | M | W3 |
| ORC-026 | C | The desktop has no key to take an order row off. Ctrl+D does it on the web after the usual question; the other keys are unchanged. | | | | | |
| ORC-029 | B | Desktop fills the tags of the second order from row 1 again (`TR_SL_ORD_ADJ.cs:2587-2611`), over those of the first: its tags stay held and out of stock. | | | | | |
| ORC-032 | D | **Done (WP-W3).** The last sentence was wrong: a loose row changes no stock on the desktop either (`Ac_Stock.cs:597-607`), because an order line without a tag never left it (`TR_SALE_ORD.cs:9267-9287`). As audited: Desktop lets item, counter, design, pieces, weights and Mrp of a tag row be typed, with help (`TR_SL_ORD_ADJ.cs:2047-2107`), and saves a row without a tag as loose stock (`:3598`, `:3617-3619`). Web lets only TagNo be typed, so loose goods of an order cannot be given back. | `TR_SL_ORD_ADJ.cs:2047-2107` | `apps/web/components/OrderCancelOrderHelp.tsx:327-336` | 1 | M | W3 |
| ORC-034 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| ORC-039 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| ORC-041 | D | **Done (WP-W3).** No report drops such a voucher. As audited: Desktop save (`TR_SL_ORD_ADJ.cs:3568`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_SL_ORD_ADJ.cs:3568` | `apps/api/src/modules/finance/lifecycle.ts:68` | 2 | S | W4 |
| ORC-046 | N | Not reachable: `RE_TRFR` is read only by the branch transfer, which has no Lite menu. | | | | | |
| ORC-053 | B | Desktop overwrites the order line of a reopened tag row with the letter E (`TR_SL_ORD_ADJ.cs:3372`), so the next save finds order line 0 (`:3643`) and the order stays open for a released tag. | | | | | |

### order-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| ROR-010 | D | **Done (C4).** The list opens; it filters nothing. As audited: Desktop lets the Item Type list be opened, though it has no effect (`RP_ALL.cs:7095-7105`). Web greys it out. | `RP_ALL.cs:7095-7105` | `apps/web/app/(app)/reports/order-report/page.tsx:269-283` | 3 | S | W10 |
| ROR-028 | D | Desktop (`RP_ALL.cs:8351-8366`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. | `RP_ALL.cs:8351-8366` | `apps/api/src/routes/rpAllReport.ts:150-177` | 2 | S | OW2 |

### party-opening

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| POP-002 | A | The posting itself is owner decision D15. The rest, only the open year and location and one transaction, follows from one database for all years. | | | | | |
| POP-007 | D | Desktop never unlocks the code again: after one opening is loaded the form must be reopened (`TR_AC_OPBL.cs:2612`; `CLEAR_DATA`, `:2472-2505`, does not touch it). Web unlocks it with the next clear. Nicer, not B; I would ask the owner to keep it. | `TR_AC_OPBL.cs:2612` | `apps/web/app/(app)/txn/ac-opbl/PartyCodeBox.tsx:35-47` | 3 | S | OW1 |
| POP-011 | D | **Done (C8).** The form shows no running balance. As audited: Desktop shows the opening balance in one small label (`TR_SALE.cs:17569-17590`), and Party Opening shows none. Web adds a banner line under the party. | `TR_AC_OPBL.cs:1193-1484` | `apps/web/app/(app)/txn/ac-opbl/page.tsx:313` | 3 | S | W9 |
| POP-023 | D | **Done (C3).** The boxes take typing beside bill rows; the save writes the totals of the rows. As audited: Desktop lets the opening be typed beside bill rows and puts the total of the rows back at save (`TR_AC_OPBL.cs:1945-1980`, `:2675`). Web makes the boxes read-only. Same saved figures. | `TR_AC_OPBL.cs:1945-1980` | `apps/web/app/(app)/txn/ac-opbl/page.tsx:329-332` | 2 | S | W12 |
| POP-027 | C | The desktop has no key to take a bill row off. Ctrl+D does it on the web; the other keys are unchanged. | | | | | |
| POP-037 | A | The desktop cannot reach Save with an unknown code; a server cannot rely on the form and checks again. | | | | | |
| POP-040 | N | No difference in Lite: only data type A exists there, so there is no second type whose rows could be taken along. | | | | | |
| POP-043 | D | **Done (C9).** Changed and deleted there, money, gold and silver. The new figures stand in OP_DATA and the difference is posted as a correction, so the closed year keeps its closing. As audited: Desktop lets the shop change or delete a carried party opening (`TR_AC_OPBL.cs:2625-2840`). Web refuses and sends the operator to the closed year. An architect's decision, "owner may override". May move with #556. | `TR_AC_OPBL.cs:2625-2809` | `apps/api/src/modules/finance/partyOpening.ts:470-495` | 1 | M | W2 |
| POP-050 | B | Desktop compares only the three boxes and closes (`TR_AC_OPBL.cs:2878-2882`): changed bill rows are lost without a question. | | | | | |
| POP-051 | N | No effect in Lite: it merges data types A and B, and Lite has only A. | | | | | |

### party

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MPA-021 | B | Desktop stores the main group shown on the form, not the one of the group typed (`MS_ACCT.cs:7770-7771`): the party stands under a wrong head of the balance sheet. | | | | | |
| MPA-048 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| MPA-051 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| MPA-052 | B | Desktop says the account cannot be deleted and deletes it all the same on Yes (`MS_ACCT.cs:7996-8001`): later vouchers post to an account that is gone. | | | | | |
| MPA-059 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |

### product

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MPR-008 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |

### purchase-return

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| PRT-018 | C | In Lite the desktop's F1 does nothing here (A and E editions only). The web lists earlier narrations on the same key; nothing else changes. | | | | | |
| PRT-020 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| PRT-104 | B | Desktop saves NET_AMT 0 on every imported line after the first (measured on Windows, 048/00004): the supplier is credited for one line only. | | | | | |
| PRT-110 | D | Desktop takes a typed tax code and opens a help with name and % when it is not found (`TR_KR_ISU.cs:6319-6352`). Web has a drop-down over the same rows. | `TR_KR_ISU.cs:6319-6352` | `apps/web/components/PurchaseReturnTotals.tsx:102` | 2 | S | W8 |
| PRT-111 | N | No difference left: Tax % is read-only on both (`TR_KR_ISU.cs:6165-6167`; `apps/web/components/PurchaseReturnTotals.tsx:154`). | | | | | |
| PRT-132 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| PRT-140 | B | With negative stock switched off the desktop warns and leaves the row before it is worked out (`TR_KR_ISU.cs:3859-3862`), yet still saves it: weight goes out below zero with old or no amounts. | | | | | |
| PRT-141 | B | The desktop's save deletes the voucher's rows first and writes back nothing when all is empty, so an opened voucher is erased without the Delete right and without the DELETE_DATA record. | | | | | |
| PRT-146 | B | A cheque or card amount without an account is posted with one leg: the ledger does not balance. | | | | | |
| PRT-147 | B | Without the account set up, one leg of the voucher goes to no account: the ledger does not balance. | | | | | |
| PRT-212 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| PRT-225 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| PRT-226 | D | Desktop opens the list of saved vouchers with F1 in Voucher No (`TR_KR_ISU.cs:5598-5624`). Web has only the Recent vouchers panel on the page. | `TR_KR_ISU.cs:5598-5624` | `apps/web/app/(app)/txn/purchase-return/page.tsx:856-869` | 2 | S | W6 |
| PRT-235 | N | Not reachable: `USER_UPDATE` is set to Y only by the Enterprise reminder screen (`RP_REMINDER.cs:4488`); every Lite save writes N. | | | | | |
| PRT-243 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |

### purchase-rpt

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RPU-009 | C | The desktop's Print button is there and does nothing (`RP_ALL.cs:7199-7202`). On the web the same button prints the report on the screen; the report buttons work as before. | | | | | |
| RPU-011 | D | Desktop (`RP_ALL.cs:7878-7938`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. | `RP_ALL.cs:7878-7938` | `apps/api/src/routes/purchaseReport.ts:66` | 2 | S | OW2 |
| RPU-023 | E | Owner decision D8 (30 Nov, LITE-FINISH-PLAN section 3): prints have the same content, fields, totals and order, in a clean web layout. | | | | | |

### purchase

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| PUR-005 | D | Desktop: one Vch No box, read-only until the operator enters it to search (`TR_PURC.cs:4185`). Web: a separate search box beside the next number. | `TR_PURC.cs:4181-4185` | `apps/web/app/(app)/txn/purchase/page.tsx:588-605` | 2 | S | W6 |
| PUR-028 | C | In Lite the desktop's F1 does nothing here (A and E editions only). The web lists earlier narrations on the same key; nothing else changes. | | | | | |
| PUR-031 | E | Owner decision D2 (2B, 27 Nov): old gold on a sale goes through the linked URD purchase, which is changed only from its sale. | | | | | |
| PUR-033 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |
| PUR-036 | C | Extra boxes behind a toggle that is closed at the start. Left closed, the form, the keys and the postings are the desktop's. | | | | | |
| PUR-037 | C | Extra boxes behind a toggle that is closed at the start. Left closed, the form, the keys and the postings are the desktop's. | | | | | |
| PUR-038 | C | Extra boxes behind a toggle that is closed at the start. Left closed, the form, the keys and the postings are the desktop's. | | | | | |
| PUR-055 | D | Desktop: Enter in the gross cell opens the stone grid of that line (`TR_PURC.cs:6698-6708`). Web shows one stone grid under the lines, with a selector. | `TR_PURC.cs:6698-6708` | `apps/web/app/(app)/txn/purchase/page.tsx:742-766` | 2 | M | W8 |
| PUR-074 | C | Extra boxes behind a toggle that is closed at the start. Left closed, the form, the keys and the postings are the desktop's. **Done (C10).** | | | | | |
| PUR-082 | D | Desktop gives tags only in the tag grid (`TR_PURC.cs:8895-8898`). Web also has a tag cell on the item line, which changes the row and its Tab path. | `TR_PURC.cs:8895-8898` | `apps/web/components/PurchaseEntryForm.tsx:442` | 3 | S | W8 |
| PUR-110 | B | Desktop deletes the stored tag at Ctrl+D (`TR_PURC.cs:9861-9908`). When the bill is then left without saving, the piece is on the bill but gone from stock. | | | | | |
| PUR-143 | N | No difference in Lite: touch and west are hidden and empty, so the desktop's fine is the net weight too (`TR_PURC.cs:9462`). | | | | | |
| PUR-171 | D | Desktop purchase has no UPI amount (`TR_PURC.cs:14461-14564`). Web adds one to the settlement, a stop of the Enter walk. Decided on 26 December 2026: copy the desktop. No box, and the server refuses the amount. | `TR_PURC.cs:14461-14564` | `apps/web/components/TenderPanel.tsx:13` | 1 | S | C7 |
| PUR-172 | N | No difference left: cheque and card have their own account boxes with the desktop's groups (`apps/web/app/(app)/txn/purchase/page.tsx:1212-1218`), and the desktop's help too serves only these two rows (`TR_PURC.cs:14747-14760`). | | | | | |
| PUR-177 | D | **Done (WP-W1).** No bank account stands in; the ledger, the day book and the refresh follow. Purchase Rtn, checked with it: the desktop has no refusal there and posts a card amount without its account to a blank account, so the web keeps the refusal (PRT-146). As audited: Desktop refuses: "Please Select Card Bank Account And Try Because Card Amt <> 0......" (`TR_PURC.cs:12414-12419`). Web posts the card money to the bank account of the cheque (`purchase.ts:1389`). | `TR_PURC.cs:12414-12419` | `apps/api/src/modules/purchase/purchase.ts:1389` | 1 | S | W1 |
| PUR-183 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| PUR-188 | A | The server gives the number of a new voucher at save, because two users would otherwise hold the same number; a number typed or missing in the box has no meaning. | | | | | |
| PUR-189 | B | Desktop saves a new weight on a tag that is already sold (measured on Windows): the difference stays as stock that is not there. | | | | | |
| PUR-190 | B | Without the account set up, one leg of the voucher goes to no account: the ledger does not balance. | | | | | |
| PUR-191 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| PUR-193 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| PUR-243 | C | The desktop writes the change log only in Enterprise. The web writes it always; the operator sees nothing of it. | | | | | |
| PUR-256 | E | Owner decision D2 (2B, 27 Nov): old gold on a sale goes through the linked URD purchase, which is changed only from its sale. | | | | | |
| PUR-261 | B | Follows from PUR-110: the desktop must hold the operator because it has already deleted the tag. The web deletes at Save, so nothing is lost by leaving. | | | | | |
| PUR-284 | B | Desktop prints a closing balance of 0.00 on the supplier's bill, because another value takes its place (`TR_PURC.cs:13613`, `:13658`): a false balance on a paper that is given away. | | | | | |
| PUR-286 | D | Desktop prints silver balances with 2 decimals unless SILVER_WT_3DIGIT is Y (`TR_PURC.cs:13618-13619`). Web always prints 3. | `TR_PURC.cs:13618-13619` | `apps/api/src/modules/purchase/purchasePrint.ts:91-129` | 3 | S | W10 |
| PUR-287 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| PUR-289 | C | Extra buttons on the row of the saved list. The desktop's own way, open the voucher and print, works beside it; the key path of the form is unchanged. | | | | | |
| PUR-290 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### sales-order

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| SOR-009 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| SOR-027 | N | No difference: the narration list opens only in the A and E editions, so in Lite neither has it (`TR_SALE_ORD.cs:10559`). | | | | | |
| SOR-031 | D | **Done (C6).** One Remark box under the grid for the current row; Enter in Size comes to it and it goes to Pcs. As audited: Desktop has one Remark box under the grid for the current row (`TR_SALE_ORD.cs:11742-11751`). Web makes it a cell between Size and Pcs. | `TR_SALE_ORD.cs:11742-11751` | `apps/web/components/SalesOrderItemGrid.tsx:155-162` | 3 | S | W7 |
| SOR-081 | B | Desktop frees the tag in the database at Ctrl+D (`TR_SALE_ORD.cs:7246-7247`). When the form is then left without saving, the order still has the piece and the tag can be sold to somebody else. | | | | | |
| SOR-089 | D | **Done (C6).** F1 on the UPI amount opens the UPI rows; Enter on a blank AcCode closes them. As audited: Desktop opens the UPI grid with F1 on the Upi / Cash row (`TR_SALE_ORD.cs:10868-10878`). Web keeps it inside "Order details", away from the totals. | `TR_SALE_ORD.cs:10868-10878` | `apps/web/app/(app)/txn/sales-order/page.tsx:1118` | 2 | M | W7 |
| SOR-097 | D | **Done (C6).** Enter on an Old Gold or Old Silver amount opens the old metal rows, on a T book the URD purchase. As audited: Desktop opens the old metal grid from the Old Gold and Old Silver rows of the totals (`TR_SALE_ORD.cs:11203-11207`). Web keeps it inside "Order details". | `TR_SALE_ORD.cs:11203-11207` | `apps/web/app/(app)/txn/sales-order/page.tsx:1119-1126` | 2 | M | W7 |
| SOR-103 | D | **Done (C6).** Enter on a blank ItCode goes to the Scheme row. As audited: Desktop: Enter on a blank ItCode of the old metal grid goes to the Scheme row (`TR_SALE_ORD.cs:4151-4160`). Web has no such row in the walk. | `TR_SALE_ORD.cs:4151-4160` | `apps/web/components/SalesOrderOldMetalGrid.tsx:95-242` | 2 | S | W7 |
| SOR-104 | D | **Done (C6).** Under the row stand only the columns the desktop grid can show and the setup does not hide. As audited: Desktop hides these columns in Lite (`TR_SALE_ORD.cs:5404-5439`). Web lets them be typed under the line's specifications, so an order can hold touch and labour figures the desktop cannot enter. | `TR_SALE_ORD.cs:5404-5439` | `apps/web/app/(app)/txn/sales-order/page.tsx:1148-1185` | 2 | S | W7 |
| SOR-121 | B | Desktop divides by 1000 where it should multiply (`TR_SALE_ORD.cs:6783`) and saves LBR_RATE 0 with LBR_AMT 500 (measured on Windows): the agreed labour rate is lost from the order. | | | | | |
| SOR-140 | D | **Done (WP-W1).** Tax % cannot be typed; the rate follows the tax picked. As audited: Desktop does not let Tax % be typed; it follows the tax code (`TR_SALE_ORD.cs:10768`). Web lets it be typed over while the code stays, so the order can carry a rate that belongs to no tax. | `TR_SALE_ORD.cs:10768` | `apps/web/components/SalesOrderTotals.tsx:124-133` | 1 | S | W1 |
| SOR-152 | D | **Done (WP-W1).** The linked purchase of an order, and of a sale (`TR_SALE.cs:18779`, `:18816`), has the hallmark amount and its tax. As audited: With PURC_WITH_HMTAX Y the desktop opens the purchase form with hallmark tax for the old gold of an order (`TR_SALE_ORD.cs:11145-11150`). Web always makes the ordinary purchase, so the hallmark charge and its tax cannot be entered. Purchase itself already knows the setting. | `TR_SALE_ORD.cs:11127-11201` | `apps/api/src/modules/sales/salesOrderLinkedPurchase.ts:91-145` | 1 | M | W1 |
| SOR-159 | D | **Done (C6).** The eleven rows of the desktop's totals grid and its Enter walk to Employee, Description and Save. As audited: Desktop's Enter walks tax, cash, cheque, card, old gold, old silver, scheme, advance and employee (`TR_SALE_ORD.cs:11033-11289`). Web goes from tax and cash to Save; the rest needs the mouse. | `TR_SALE_ORD.cs:11033-11289` | `apps/web/components/SalesOrderTotals.tsx:87-94` | 2 | M | W7 |
| SOR-163 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| SOR-164 | D | **Done (C6).** Print, Cancel and Exit are refused while the UPI total is not the saved one. The refusals while the panel is open cannot be reached: nothing in the desktop source sets `UpiEntry` to true (only false, `TR_SALE_ORD.cs:8389`, `:10035`, `:10040`). As audited: Desktop keeps the UPI rows in a panel with its own Save and refuses to save, print or leave while it is open (`TR_SALE_ORD.cs:8950-8953`, `:9668-9671`). Web saves them with the order. Follows from SOR-089. | `TR_SALE_ORD.cs:8950-8953` | `apps/web/components/SalesOrderUpiGrid.tsx:61-148` | 2 | S | W7 |
| SOR-173 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| SOR-262 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |

### sales-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RSL-011 | N | No difference: the desktop compares the first three characters, and employee codes have three. | | | | | |
| RSL-014 | D | **Done (C4).** The chosen books stay in force without the tick. As audited: Desktop: taking the tick off only hides the list; the chosen books still limit the report (`RP_ALL.cs:11287-11303`). Web stops filtering. The same clicks give another total. | `RP_ALL.cs:11287-11297` | `apps/web/app/(app)/reports/sales-report/useSalesReport.ts:46` | 1 | S | W10 |
| RSL-016 | A | A browser date box can be empty; the desktop's run works with a masked box that `SetDate` fills with today (`RP_ALL.cs:7442-7472`). The result is the same. | | | | | |
| RSL-017 | C | The desktop's Print button is there and does nothing (`RP_ALL.cs:7199-7202`). On the web the same button prints the report on the screen; the report buttons work as before. | | | | | |
| RSL-028 | B | Desktop adds the total of a bill once for every item line (`RP_ALL.cs:7654-7757`): a bill of three items counts three times in the money total of the Sales Register. | | | | | |
| RSL-029 | B | Desktop prints one line for two bills of two books with the same number on one day: one bill and its money are missing from the register. | | | | | |
| RSL-052 | A | The print is a Crystal file on the PC. A browser app cannot run it, and the file is not in the installation we have; the web prints its nearest layout. | | | | | |
| RSL-056 | D | **Done (C4).** Print All prints every bill as one document; the copy text is DUPLICATE FOR SUPPLIER, the path Lite uses. As audited: Desktop prints all chosen bills in one go (`RP_ALL.cs:9049-9061`). Web lists them and each is printed by itself. D8 allows another layout, not more work. | `RP_ALL.cs:9049-9061` | `apps/api/src/modules/reports/rpAll/salesMoreLayouts.ts:213-224` | 2 | M | W10 |

### sales-return

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| SRT-008 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| SRT-029 | D | Desktop takes inter-state from the party (`TR_SALE_RTN.cs:15588`) and has no box for it. Web shows a select and refuses a choice that does not match. Purchase Rtn already shows it read-only. | `TR_SALE_RTN.cs:15589` | `apps/web/app/(app)/txn/sale-return/page.tsx:814` | 2 | S | W8 |
| SRT-033 | A | The colour themes and the font scaling are those of the Windows control library and of the PC's screen size. | | | | | |
| SRT-035 | N | No difference on the screen: the installer's column setup hides these columns on the desktop too (`TR_SALE_RTN.cs:5930-5945`); their values are kept. | | | | | |
| SRT-060 | D | Desktop: tag cell typed, or F1 for the lines of the bill (`TR_SALE_RTN.cs:3870-3890`). Web: a search list opens under the cell while typing. | `TR_SALE_RTN.cs:4137-4179` | `apps/web/components/SaleReturnReceivedGrid.tsx:170-177` | 2 | S | W8 |
| SRT-061 | A | Two users would be given the same new tag number, so the server gives it at save. | | | | | |
| SRT-089 | D | Desktop keeps a blank labour type and prices it by gross weight. Web saves the letter G. The price is the same, the stored letter is not. | `TR_SALE_RTN.cs:6011-6060` | `apps/web/app/(app)/txn/sale-return/page.tsx:130` | 3 | S | W8 |
| SRT-092 | D | Desktop rows have no delete button and no remark, lot or hallmark cells of the kind (`TR_SALE_RTN.cs:3804-3840`). Web adds them to the grid: the look and the Tab path change. **Done (C10).** | `TR_SALE_RTN.cs:3804-3840` | `apps/web/components/SaleReturnReceivedGrid.tsx:257` | 3 | S | W8 |
| SRT-097 | D | **Done (WP-W2).** Settled: the audit was wrong that the sale took 0 out. Sale_Stk takes ITM_FINE out (`Ac_Stock.cs:108`, `RP_STOCK.cs:2896`) and the return puts its own fine back (`:238`). The web follows KR_FINE when there is one and uses the sale's ITM_FINE only when it is 0. Not a proven desktop defect: the import copies KR_FINE (`:16470`), but the F1 pick of one sold line copies ITM_FINE (`:3929`) and leaving a cell of a row without touch and wastage sets net + ghat (`:4838`). Stays WEB-CHANGE, awaiting the live measurement, Win(2) question 41 on issue #480. As audited: Desktop copies the sold line's karigar fine, also when it is 0 (`TR_SALE_RTN.cs:16473`). Web works a fine out from weight and touch. Metal: the sale took 0 out of the fine stock, so it is open whether giving more back is right. Settled by comparing the MAIN_STOCK fine of the sale and of its return. | `TR_SALE_RTN.cs:16464-16470` | `apps/web/lib/saleReturnReceived.ts:293-308` | 1 | S | W2 |
| SRT-106 | D | **Done (WP-W1).** LAmt stays until LRate changes. As audited: Desktop works the received labour amount out from the rate cells and leaves LAmt when only the weight changes (`TR_SALE_RTN.cs:4891-4918`). Web works it out at once, so the money given back differs. The Windows note C1-09 calls the desktop's way a defect, but no owner said so. | `TR_SALE_RTN.cs:4891-4918` | `apps/web/lib/salesReturnCalculation.ts:13` | 1 | S | W1 |
| SRT-130 | D | **Done (WP-W1).** NetAmt can be typed and gives the labour back. A K rate is worked per kg, where the desktop's `:7051` divides by 1000: its typed LbrAmt stays, but LBR_RATE becomes 0 or a tiny figure. As audited: Desktop lets NetAmt of a given line be typed and works the labour back from it (`TR_SALE_RTN.cs:6982-7083`). Web shows NetAmt read-only, so a round price agreed with the customer cannot be entered. | `TR_SALE_RTN.cs:6982-7083` | `apps/web/components/SaleReturnIssuedGrid.tsx:357` | 1 | M | W1 |
| SRT-144 | N | No difference left: the return has its own Card A/c box beside the bank box (`apps/web/components/SaleReturnTenders.tsx:136-137`). The note in the ledger is out of date. | | | | | |
| SRT-147 | D | Desktop return has no UPI amount. Web adds one to the settlement, a stop of the Enter walk, with postings of its own (keys 60 to 63). Decided on 26 December 2026: copy the desktop. No box on a new return; an older one that holds an amount keeps it. | `TR_SALE_RTN.cs:15695-15760` | `apps/web/components/SaleReturnTenders.tsx:139` | 1 | S | C7 |
| SRT-151 | N | No difference on the screen: neither form has a bill discount and both save 0 (`TR_SALE_RTN.cs:12530-12538`). Only the API refuses one. | | | | | |
| SRT-152 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| SRT-165 | A | The desktop cannot reach a save without a party, because its party box does not let go of a blank code. A server cannot rely on the box and checks again. | | | | | |
| SRT-166 | A | The desktop's masked box always holds a date; a browser box can be emptied. The web refuses with the desktop's own text. | | | | | |
| SRT-170 | D | **Done (WP-W2).** A tag of any year or party, with or without its bill, comes back; only "not returned twice" and a piece still in stock are refused. As audited: Desktop checks nothing at save; only the F1 list is limited to the bill (`TR_SALE_RTN.cs:3870-3890`). Web refuses a tag without a bill, a tag of a bill it does not hold and a tag sold in an earlier year: the customer stands there and the piece cannot be taken back. Only "not returned twice" is worth keeping. May move with #556. | `TR_SALE_RTN.cs:3870-3890` | `apps/api/src/modules/sales/salesReturn.ts:182-300` | 1 | M | W2 |
| SRT-171 | B | The same piece on two received lines comes into stock twice; the desktop looks only at the given grid (`TR_SALE_RTN.cs:9228-9230`). | | | | | |
| SRT-182 | D | **Done (WP-W1).** CARD_AC is the account of the Card row. As audited: Web writes CARD_AC from the bank account when the card account is empty (`salesReturn.ts:676`); desktop stores the account of the Card row (`TR_SALE_RTN.cs:12716-12720`). | `TR_SALE_RTN.cs:12716-12720` | `apps/api/src/modules/sales/salesReturn.ts:676` | 1 | S | W1 |
| SRT-205 | A | The desktop's id is a time stamp to the minute; two users would make the same one. The server counts. | | | | | |
| SRT-220 | D | **Done (WP-W1).** The row names 00085; in a company created on the web, whose GST account has the code GST, that one. As audited: Desktop writes the day book's GST row on account 00085 (`Ac_Rojmel.cs:608-609`). Web writes the tax account of the code, so the day book reads differently. | `Ac_Rojmel.cs:608-609` | `apps/api/src/modules/sales/saleReturnPosting.ts:240` | 1 | S | W1 |
| SRT-228 | D | Desktop asks "All Sales Tag In This Voucher Import?" (`TR_SALE_RTN.cs:16429`). Web has two buttons, Import and Import remaining. | `TR_SALE_RTN.cs:16429` | `apps/web/app/(app)/txn/sale-return/page.tsx:792-806` | 2 | S | W8 |
| SRT-231 | B | Desktop gives every imported line the hallmark numbers 2 to 4, their weights and the picture of the first line (`TR_SALE_RTN.cs:16508-16517`, Rows[0]): wrong hallmark numbers go into stock. | | | | | |
| SRT-241 | C | The desktop writes the change log only in Enterprise. The web writes it always; the operator sees nothing of it. | | | | | |
| SRT-242 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| SRT-243 | B | Desktop deletes the returned tag's stock row although the piece has been sold again: the later sale takes out a piece that never came in. | | | | | |
| SRT-266 | C | The desktop needs the double click to free a Save button that stayed locked. The web never leaves it locked, so nothing is missing. | | | | | |
| SRT-270 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| SRT-279 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| SRT-280 | A | The desktop fills a shared table before each print; two users printing at once would mix their bills. | | | | | |
| SRT-281 | C | Extra buttons on the row of the saved list. The desktop's own way, open the voucher and print, works beside it; the key path of the form is unchanged. | | | | | |

### sales

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| SAL-018 | D | **Done (C8).** The column is on the grid only when the company's column setup shows it. As audited: Installer hides Touch% and Lbr% on the Sales grid (`TR_SALE.cs:8963-8979`). Web shows them; a typed touch is blanked at save without a word. | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:487` | 2 | S | W9 |
| SAL-019 | D | **Done (C8).** The column is on the grid only when the company's column setup shows it. As audited: Installer hides Touch% and Lbr% on the Sales grid (`TR_SALE.cs:8963-8979`). Web shows them; a typed touch is blanked at save without a word. | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:488` | 2 | S | W9 |
| SAL-032 | D | **Done (C8).** Every new row opens with the user's employee and saves it. As audited: Desktop fills the employee of every new row when Employee as User is Y (`TR_SALE.cs:9091-9093`). Web leaves the row blank and saves the bill's employee, so the row shows no employee. | `TR_SALE.cs:9091-9093` | `apps/web/app/(app)/txn/sales/page.tsx:214-222` | 2 | S | W6 |
| SAL-049 | B | Desktop frees the approval line at Ctrl+D (`TR_SALE.cs:11834-11842`). When the bill is left without saving, the piece is billed and also open on approval. | | | | | |
| SAL-059 | D | **Done (WP-W2).** A typed number on several pieces in stock opens the help over them. The web took the first of the list, not the newest. As audited: Desktop opens a help when a tag number is in stock more than once (`TR_SALE.cs:12311-12342`). Web takes the newest without asking, so the other piece may be billed: wrong weight, wrong price. | `TR_SALE.cs:12311-12342` | `apps/api/src/modules/sales/saleTagScan.ts:147-152` | 1 | S | W2 |
| SAL-105 | D | **Done (C8).** LbrRate and LbrAmt show or hide one by one as the company's TAG_IDTL column setup says; Enter walks them. As audited: Desktop shows LbrRate and LbrAmt of the stone grid when the company's column setup says so (`TR_SALE.cs:8038-8053`). Web never shows them. Off in the installer. | `TR_SALE.cs:8038-8053` | `apps/web/lib/saleStones.ts:20-30` | 2 | S | W9 |
| SAL-160 | E | Owner decision D3 (3B, 27 Nov): an advance of another customer or above the open amount is allowed after a confirmation. | | | | | |
| SAL-161 | E | Owner decision D3 (3B, 27 Nov): an advance of another customer or above the open amount is allowed after a confirmation. | | | | | |
| SAL-165 | E | Owner decision D2 (2B, 27 Nov): old gold on a sale goes through the linked URD purchase, which is changed only from its sale. | | | | | |
| SAL-419 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| SAL-423 | D | Desktop's cash party is account 00045 (`TR_SALE.cs:13988`, `TR_WH_SALE.cs:14639-14641`). A company made on the web has WALKIN instead; an imported one is mapped to it. No technical need for other codes; changing them in companies with data is the risk. | `TR_SALE.cs:13986-13988` | `apps/web/app/(app)/txn/sales/page.tsx:526` | 2 | L | OW3 |
| SAL-432 | D | **Done (C8).** One small label with the balance and its side; no banner. As audited: Desktop shows the opening balance in one small label (`TR_SALE.cs:17569-17590`), and Party Opening shows none. Web adds a banner line under the party. | `TR_SALE.cs:17569-17590` | `apps/web/app/(app)/txn/sales/page.tsx:895` | 3 | S | W9 |
| SAL-450 | D | **Done (C8).** Bank Name and Description have their own boxes after Employee; the address is only in its panel, opened by the question. As audited: Desktop shows bank name, description and address in their own places and panels (`TR_SALE.cs:4780-6274`). Web puts them in one panel, "Settlement and invoice fields". | `TR_SALE.cs:4780-6274` | `apps/web/app/(app)/txn/sales/page.tsx:1134-1186` | 3 | M | W9 |
| SAL-458 | C | The desktop swallows the apostrophe because it would break its own SQL text (`TR_SALE.cs:14712-14714`). The web can take it; no other key changes. | | | | | |
| SAL-462 | C | Extra boxes behind a toggle that is closed at the start. Left closed, the form, the keys and the postings are the desktop's. | | | | | |
| SAL-464 | D | **Done (C8).** The button is Save on a new and on an opened bill. As audited: Desktop button: Save, always. Web: Update Invoice on an opened bill. | `TR_SALE.cs:4877-4936` | `apps/web/app/(app)/txn/sales/page.tsx:906-908` | 3 | S | W9 |
| SAL-465 | N | No difference in use: the same five buttons in the same order with the same Alt keys, at the bottom of the window (`TR_SALE.cs:4877-4936`). | | | | | |
| SAL-469 | E | Owner decision D2 (2B, 27 Nov): old gold on a sale goes through the linked URD purchase, which is changed only from its sale. | | | | | |
| SAL-475 | N | No difference left in the keys: Enter on a cheque amount opens the same account help (`apps/web/components/SaleSettlementAmount.tsx:45-52`). | | | | | |
| SAL-507 | B | Desktop fills Cash without taking off card, cheque, scheme and credit note (`TR_SALE.cs:19140-19148`): the same money is booked twice. | | | | | |
| SAL-516 | A | One transaction. The desktop spreads tax and discount after the commit, so a failure leaves a bill whose rows do not add up. The figures are the same. | | | | | |
| SAL-523 | E | Owner decision D3 (3B, 27 Nov): an advance of another customer or above the open amount is allowed after a confirmation. | | | | | |
| SAL-524 | E | Owner decision D1 (1B, 27 Nov): round-off is typed only, no automatic leg. | | | | | |
| SAL-526 | D | **Done (C8).** The desktop's sixteen labels, their order and 0.00. Left: the cells that are typed are the boxes of the Settlement panel beside it (desktop-adaptations.md, layout U02). As audited: Desktop shows a totals grid with its own labels (`TR_SALE.cs:17726-17875`). Web shows tiles at the right. | `TR_SALE.cs:17726-17875` | `apps/web/app/(app)/txn/sales/page.tsx:1220-1238` | 3 | M | W9 |
| SAL-528 | D | **Done (C8).** The desktop's text, the cursor in the row's Tag cell. The web says it on a new bill too when the tag is not in stock. As audited: Desktop: "This TagNo Has No Tag Id Please Re Enter This Tag and Try..." and the cursor goes to the tag (`TR_SALE.cs:14827-14834`). Web refuses with its own words and does not move the cursor. | `TR_SALE.cs:14827-14844` | `apps/api/src/modules/sales/sales.ts:1029-1038` | 2 | S | W9 |
| SAL-534 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| SAL-541 | B | With a discount of the whole bill the desktop posts the item credits without the party's debit (`Ac_Ledr.cs:64`, `:90`): the ledger does not balance. | | | | | |
| SAL-549 | D | **Done (C8).** A negative UPI, credit note or order amount is saved, posted and reopened as typed. As audited: Desktop has no check on a negative UPI, credit note or order amount (`TR_SALE.cs:15670-15748`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_SALE.cs:15670-15748` | `apps/api/src/modules/sales/saleResiduals.ts:108-117` | 1 | S | W4 |
| SAL-550 | A | The desktop checks when the row is typed. Two users can both pass that check, so the web looks again at save. | | | | | |
| SAL-551 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| SAL-553 | D | **Done (C8).** Party, Employee and the row's Tag cell take the cursor; the PAN box has its own (SAL-451). As audited: Desktop puts the cursor into the box that is wrong (`TR_SALE.cs:14909-14914`). Web leaves it where it was. | `TR_SALE.cs:14909-14914` | `apps/web/app/(app)/txn/sales/page.tsx:883-887` | 2 | S | W9 |
| SAL-558 | B | With Cash blank the desktop stores the bill total as cash although it was paid by UPI (`TR_SALE.cs:15071-15080`): the money is booked twice. | | | | | |
| SAL-579 | B | Desktop leaves the old party's row in BILL_OS_DATA (`TR_SALE.cs:15562-15564`): he still owes a bill that is no longer his. | | | | | |
| SAL-621 | A | One transaction. The desktop spreads tax and discount after the commit, so a failure leaves a bill whose rows do not add up. The figures are the same. | | | | | |
| SAL-623 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| SAL-635 | B | Desktop never sets the order line free again (`TR_SALE.cs:15936-15937`): the ordered piece can not be delivered on another bill. | | | | | |
| SAL-636 | C | The desktop writes the change log only in Enterprise. The web writes it always; the operator sees nothing of it. | | | | | |
| SAL-648 | N | Not reachable: no Lite menu writes such card or member receipts. Only imported rows could be met; the web leaves them, the desktop deletes them. | | | | | |
| SAL-649 | N | Not reachable: no Lite menu writes such card or member receipts. Only imported rows could be met; the web leaves them, the desktop deletes them. | | | | | |
| SAL-666 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. | | | | | |
| SAL-677 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### stock-adjust

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| STA-004 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| STA-030 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| STA-031 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| STA-037 | D | **Done (C5).** The line is left out without a word and its tag stays in stock; an emptied voucher is deleted (TCN-056). As audited: Desktop leaves such a line out of the save without a word (`TR_TAG_CAN.cs:5108`). Web refuses the whole voucher. Stock is right in both; only the operator is told. No loss could be named. | `TR_TAG_CAN.cs:5053` | `apps/api/src/modules/stock/tagCancel.ts:964-966` | 2 | S | W4 |
| STA-038 | D | **Done (C5).** A code that EMP_MAST does not have is saved as typed. As audited: Desktop save (`TR_TAG_CAN.cs:5080`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_TAG_CAN.cs:5080` | `apps/api/src/modules/stock/tagCancel.ts:292` | 2 | S | W4 |

### stock-report

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RST-021 | N | Not reachable: the box is shown only when `MsLcBoxShow` is set, which is Enterprise (`RP_STOCK.cs:3680-3683`). | | | | | |
| RST-022 | A | The desktop writes blanks into the shared tables whenever somebody opens the report. The web reads a blank the same way and writes nothing; the figures are equal. | | | | | |
| RST-052 | D | **Done (C4).** The drill-down lists the hidden items. As audited: Desktop's drill-down also lists hidden items (`RP_STOCK.cs:2896-2957`). Web leaves them out, so stock of a hidden item cannot be found by this way. | `RP_STOCK.cs:2896-2957` | `apps/api/src/modules/reports/stockReport/sql.ts:131` | 1 | S | W10 |
| RST-069 | A | The print is a Crystal file on the PC. A browser app cannot run it, and the file is not in the installation we have; the web prints its nearest layout. | | | | | |
| RST-079 | D | **Done (C4).** G, I and P run from every box. As audited: Desktop runs Group, Item or Product on G, I or P from every box (`RP_STOCK.cs:3959-3978`). Web does so only outside the text boxes. A coordinator's decision. | `RP_STOCK.cs:3959-3978` | `apps/web/app/(app)/reports/stock-report/page.tsx:117-133` | 2 | S | W10 |

### tag-cancel

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| TCN-008 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| TCN-013 | D | **Done (C5).** The hidden number shows after a double click on Book; the time stands beside the date. As audited: Desktop shows the hidden number only on a double click of the book name (`TR_TAG_CAN.cs:5944-5947`). Web shows number, user and time all the time. | `TR_TAG_CAN.cs:5944-5947` | `apps/web/components/TagCancelForm.tsx:1198-1206` | 3 | S | W6 |
| TCN-031 | D | **Done (C5).** Ght% is typed, read by no formula and saved in no column. As audited: Desktop lets Ght% be typed and stops there; nothing uses or saves it (`TR_APR_ISU.cs:3068-3228`, `TR_TAG_CAN.cs:3061-3069`). Web makes it read-only. | `TR_TAG_CAN.cs:3061-3069` | `apps/web/lib/tagCancelColumns.ts:44` | 3 | S | W11 |
| TCN-044 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| TCN-048 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| TCN-053 | D | **Done (C5).** A code that EMP_MAST does not have is saved as typed. As audited: Desktop save (`TR_TAG_CAN.cs:5080`) stores the code as typed; the web refuses the save. No loss could be named: the name is only looked up for display. It would be settled by an employee report that drops such a voucher. | `TR_TAG_CAN.cs:5080` | `apps/api/src/modules/stock/tagCancel.ts:292` | 2 | S | W4 |
| TCN-055 | D | **Done (C5).** The line is left out without a word and its tag stays in stock. As audited: Desktop leaves such a line out of the save without a word (`TR_TAG_CAN.cs:5108`). Web refuses the whole voucher. Stock is right in both; only the operator is told. No loss could be named. | `TR_TAG_CAN.cs:5108` | `apps/api/src/modules/stock/tagCancel.ts:964-966` | 2 | S | W4 |
| TCN-057 | A | Two users take the same tag. The desktop never looks again at save, so one piece would leave stock twice; the second save is refused. | | | | | |
| TCN-059 | N | Not reachable: `RE_TRFR` is read only by the branch transfer, which has no Lite menu. | | | | | |

### tag-opening

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| TOP-006 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| TOP-027 | D | **Done (C5).** TagNo takes no typing; the number is always given. As audited: Desktop: TagNo of a new row is read-only (`TR_TAG_OPBL.cs:5637-5641`), the number is always given. Web lets it be typed, so numbers outside the series come into stock. | `TR_TAG_OPBL.cs:5639-5641` | `apps/web/app/(app)/txn/tag-opening/tagOpeningColumns.ts:80` | 1 | S | W11 |
| TOP-035 | D | **Done (C5).** GrWt keeps the cursor while it is 0; a piece-rated item goes on to its stones. As audited: Desktop stays in GrWt while it is 0, unless the item is sold by the piece (`TR_TAG_OPBL.cs:8781-8785`). Web moves on, so a tag without weight is easily made. | `TR_TAG_OPBL.cs:8781-8785` | `apps/web/app/(app)/txn/tag-opening/page.tsx:304-317` | 2 | S | W11 |
| TOP-045 | N | No difference left: category 05 fills Ght% on both (`TR_TAG_OPBL.cs:7757-7759`; `tagOpeningGrid.ts` `labourCodeCells`). The note in the ledger is out of date. | | | | | |
| TOP-048 | C | Same setting and same key. The web keeps the saved voucher where the desktop keeps a temporary copy against a crash of the PC. Off in the installer. | | | | | |
| TOP-059 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| TOP-065 | B | The desktop compares only the date now on the form with the Lock Date, so a voucher can be moved out of a locked period: the figures of a closed period change without a trace. | | | | | |
| TOP-069 | B | The desktop's save deletes the voucher's rows first and writes back nothing when all is empty, so an opened voucher is erased without the Delete right and without the DELETE_DATA record. | | | | | |

### tag-print

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| TPR-003 | N | Not reachable: shown only for named licences (`UT_TAG_PRINT.cs:4951-4957`). | | | | | |
| TPR-012 | D | **Done (C5).** A pick clears the whole form, the Book too. As audited: Desktop clears the form, the Book included, when a voucher is picked (`UT_TAG_PRINT.cs:5228-5230`). Web keeps the Book. | `UT_TAG_PRINT.cs:5216-5238` | `apps/web/app/(app)/txn/tag-print/page.tsx:410-419` | 2 | S | W11 |
| TPR-026 | D | **Done (C5).** Every cell can be typed over; the label is copied from the tag and nothing typed is saved. As audited: Desktop lets the cells of the print grid be typed over (`UT_TAG_PRINT.cs:3883-4088`). Web shows them only. What is typed is neither printed nor saved. | `UT_TAG_PRINT.cs:3883-4088` | `apps/web/app/(app)/txn/tag-print/page.tsx:36-44` | 3 | M | W11 |
| TPR-029 | B | Desktop's Save writes the empty hallmark boxes over the stored numbers of tags with Lbr% or Mrp (`UT_TAG_PRINT.cs:5059-5060`): HUIDs are lost from stock. | | | | | |
| TPR-030 | D | Desktop asks no right for this Save (`UT_TAG_PRINT.cs:5051-5058`). Web asks the Edit right, so a user who only prints labels can no longer store hallmark numbers. A rights rule the desktop does not have needs the owner. | `UT_TAG_PRINT.cs:5051-5058` | `apps/api/src/routes/tagPrintScreen.ts:106-110` | 2 | S | OW2 |
| TPR-035 | D | **Done (C5).** Print opens with nothing marked and prints nothing. As audited: Desktop opens the print box also when no tag is marked and prints nothing (`UT_TAG_PRINT.cs:5133-5169`). Web refuses with a message. | `UT_TAG_PRINT.cs:5133-5169` | `apps/web/app/(app)/txn/tag-print/page.tsx:617-618` | 3 | S | W11 |
| TPR-036 | A | The desktop stores a picture file per tag for Crystal to read; the browser draws the QR in the page. | | | | | |
| TPR-037 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web shows the print in the page and the browser prints it. | | | | | |
| TPR-039 | A | The print is a Crystal file on the PC. A browser app cannot run it, and the file is not in the installation we have; the web prints its nearest layout. | | | | | |
| TPR-041 | A | The desktop hands the empty file name to Crystal, which fails with its own error. The web has no Crystal and must give a message of its own. | | | | | |
| TPR-043 | A | On the desktop the label printer's driver on the PC holds position and dpi. A browser cannot read it, so the web keeps them. | | | | | |

### tag-stock

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| RTG-016 | C | The desktop shows a database error here (`RP_TAG.cs:3961-3964`, a table that is not in the query). The web applies the filter the button promises. | | | | | |
| RTG-044 | D | Desktop (`RP_TAG.cs:3217-3225`, `:8528-8536`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. | `RP_TAG.cs:3217-3225` | `apps/api/src/routes/tagStock.ts:238` | 2 | S | OW2 |

### tax

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| MTX-005 | B | Desktop deletes the tax first and then fails on the empty number (`MS_TAX.cs:1875-1876`): the tax is gone and bills have no rate. | | | | | |
| MTX-016 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |

### user-create

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| USR-004 | B | Access rights: the desktop's way would weaken who may change users and rights. The reason was reported apart from this public page. | | | | | |
| USR-008 | A | Menu Update writes the menu list of a new program version into the PC's database; on a hosted app the release does it. | | | | | |
| USR-009 | N | Access rights: the desktop's way would weaken who may change users and rights. The reason was reported apart from this public page. | | | | | |
| USR-010 | B | Access rights: the desktop's way would weaken who may change users and rights. The reason was reported apart from this public page. | | | | | |
| USR-018 | A | The login page of a hosted app can be reached from everywhere, that of the PC program only in the shop. A planning decision (D34), not the owner's. | | | | | |
| USR-019 | B | Access rights: the desktop's way would weaken who may change users and rights. The reason was reported apart from this public page. | | | | | |
| USR-026 | D | **Done (C3).** desktop-adaptations.md "Masters and tools (C3)": the user leaves the list and the name can be used again, as on the desktop; the rows stay switched off for the record (D35). As audited: Desktop deletes the user and his rights (`MS_USER.cs:2081-2084`). Web switches him off and keeps the rows, so the name stays in the list and cannot be used again. A planning decision (D35). | `MS_USER.cs:2081-2084` | `apps/api/src/routes/userMaster.ts:113-119` | 2 | S | W12 |
| USR-027 | B | Access rights: the desktop's way would weaken who may change users and rights. The reason was reported apart from this public page. | | | | | |

### wh-sales

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| WHS-010 | N | Not reachable: the box only files a request (`UT_USER_REQUEST.cs:382-398`), and only the Enterprise menu lists and grants requests (`MDI_FORM.cs:11249-11254`, `RP_REMINDER.cs:4488`). In Lite a filed request can never have an effect. | | | | | |
| WHS-018 | D | **Done (WP-W1).** The box keeps its value on New and on an opened voucher. As audited: Desktop keeps West % in the header box after New and on reopening (`CLEAR_DATA`, `TR_WH_SALE.cs:12156-12690`, never touches it), so it fills the rows of the next bills. Web empties it: the next bill opens with another fine. | `TR_WH_SALE.cs:12156-12690` | `apps/web/lib/wholesaleVoucher.ts:1329-1390` | 1 | S | W1 |
| WHS-028 | D | Desktop's cash party is account 00045 (`TR_SALE.cs:13988`, `TR_WH_SALE.cs:14639-14641`). A company made on the web has WALKIN instead; an imported one is mapped to it. No technical need for other codes; changing them in companies with data is the risk. | `TR_WH_SALE.cs:14639-14641` | `apps/web/components/useWholesalePartyNav.ts:54` | 2 | L | OW3 |
| WHS-030 | D | **Done (C8).** The question starts on No; Yes opens the address panel, whose Mobile goes on to the grid. As audited: Desktop asks "Creat New Addres ?" after the party name and opens the address panel on Yes (`TR_WH_SALE.cs:15758-15850`). Web asks nothing and shows the boxes all the time. Sales asks the question. | `TR_WH_SALE.cs:15758-15850` | `apps/web/components/WholesaleVoucherForm.tsx:1139-1176` | 2 | S | W9 |
| WHS-043 | D | **Done (C8).** The question starts on No: a quick Enter imports nothing. As audited: Desktop's question starts on No (`TR_WH_SALE.cs:16558`, style 260). Web uses the browser's question, which starts on Yes: a quick Enter imports. The web has dialogs of its own that can start on No, so the reason does not hold. | `TR_WH_SALE.cs:16558` | `apps/web/components/WholesaleLinks.tsx:141` | 2 | S | W9 |
| WHS-045 | A | The book number of the installer (018) is not that of every company in a shared database; the web looks up the company's Approval Issue book. Same result in a Lite company. | | | | | |
| WHS-052 | D | **Done (C4).** The box is there. As audited: Desktop has a HuId Prn box that prints WhHuidPrint (`TR_WH_SALE.cs:11998`, `:13730-13733`). Web has neither the box nor the print. D8 asks for the same content, so it is missing. | `TR_WH_SALE.cs:11998` | `apps/web/components/WholesalePrintBar.tsx:62` | 2 | M | W10 |
| WHS-056 | E | Owner decision D9 (LITE-FINISH-PLAN section 3): wholesale interest and silver cut stay dormant; the columns are 0 in use. | | | | | |
| WHS-127 | A | The desktop blanks a hidden cell when the cursor passes it. A page has no such walk over hidden cells, so the web blanks them at save: the figures of a row that was walked are the same. | | | | | |
| WHS-128 | A | The desktop blanks a hidden cell when the cursor passes it. A page has no such walk over hidden cells, so the web blanks them at save: the figures of a row that was walked are the same. | | | | | |
| WHS-142 | B | Desktop frees the approval or order line when the row is deleted (`TR_WH_SALE.cs:10161-10275`) and must then lock Cancel. When the program ends before the save, the piece is billed and open on approval at once. | | | | | |
| WHS-223 | D | **Done (C8).** A negative fine kasar is saved and posted as typed. As audited: Desktop takes a negative fine kasar as typed (`TR_WH_SALE.cs:15983-16005`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_WH_SALE.cs:15985-16005` | `apps/api/src/modules/sales/wholesaleDetailRows.ts:385-392` | 1 | S | W4 |
| WHS-244 | E | Owner decision D9 (LITE-FINISH-PLAN section 3): wholesale interest and silver cut stay dormant; the columns are 0 in use. | | | | | |
| WHS-245 | A | The PC licence (`MsSoftNoUse`, trial date) belongs to one Windows PC. The owner also decided not to port the refusals (D5, LITE-FINISH-PLAN section 3). | | | | | |
| WHS-258 | B | Desktop leaves the receive row out of the save (`TR_WH_SALE.cs:13240`): metal the customer gave is neither in stock nor in his account, and nobody is told. | | | | | |
| WHS-260 | B | The desktop's save deletes the voucher's rows first and writes back nothing when all is empty, so an opened voucher is erased without the Delete right and without the DELETE_DATA record. | | | | | |
| WHS-261 | D | **Done (C8).** Negative stone figures are saved as typed. As audited: Desktop takes negative stone figures as typed (`TR_WH_SALE.cs:7744-7959`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. | `TR_WH_SALE.cs:7744-7959` | `apps/api/src/modules/sales/wholesaleDetailRows.ts:77-92` | 1 | S | W4 |
| WHS-277 | E | Owner decision D9 (LITE-FINISH-PLAN section 3): wholesale interest and silver cut stay dormant; the columns are 0 in use. | | | | | |
| WHS-288 | E | Owner decision D9 (LITE-FINISH-PLAN section 3): wholesale interest and silver cut stay dormant; the columns are 0 in use. | | | | | |
| WHS-296 | B | After an import with a gap a new row gets a number that is in use, and its stones are stored under the other row (`TR_WH_SALE.cs:13054`). | | | | | |
| WHS-353 | E | Owner decision D9 (LITE-FINISH-PLAN section 3): wholesale interest and silver cut stay dormant; the columns are 0 in use. | | | | | |
| WHS-354 | B | Without the account set up, one leg of the voucher goes to no account: the ledger does not balance. | | | | | |
| WHS-379 | A | Two users at once: the desktop writes the whole record again, so the later save erases the other user's change. The version check is needed in a multi-user web app. | | | | | |
| WHS-380 | B | Desktop frees the approval or order line when the row is deleted (`TR_WH_SALE.cs:10161-10275`) and must then lock Cancel. When the program ends before the save, the piece is billed and open on approval at once. | | | | | |
| WHS-381 | B | Desktop frees the approval or order line when the row is deleted (`TR_WH_SALE.cs:10161-10275`) and must then lock Cancel. When the program ends before the save, the piece is billed and open on approval at once. | | | | | |
| WHS-404 | A | The print window with printer, zoom and copies (`MS_PRINT`) drives a printer of the PC. The web opens the Print Menu and the browser prints the document. **Done (C10).** | | | | | |
| WHS-410 | A | The print is a Crystal file on the PC. A browser app cannot run it, and the file is not in the installation we have; the web prints its nearest layout. | | | | | |
| WHS-411 | D | **Done (C4).** WhHuidPrint has a web layout. As audited: Desktop has a HuId Prn box that prints WhHuidPrint (`TR_WH_SALE.cs:11998`, `:13730-13733`). Web has neither the box nor the print. D8 asks for the same content, so it is missing. | `TR_WH_SALE.cs:13730-13733` | `apps/web/components/WholesalePrintBar.tsx:62` | 2 | M | W10 |
| WHS-412 | D | **Done (C4).** WhSalesImage has a web layout, printed in place of the bill. As audited: Desktop prints the bill with pictures, WhSalesImage (`TR_WH_SALE.cs:13735-13737`). Web has no such print. D8 asks for the same content, so it is missing. | `TR_WH_SALE.cs:13735-13737` | `apps/web/components/WholesalePrintBar.tsx:62` | 2 | M | W10 |
| WHS-415 | E | Owner decision D6 (30 Nov, LITE-FINISH-PLAN section 3): WhatsApp is a simple share button, no automatic send. | | | | | |

### year-create

| ID | Class | Reason | Desktop | Web | Effect | Size | Package |
|---|---|---|---|---|---|---|---|
| YCR-002 | A | The desktop takes the PC's clock; the web takes the shop's day from the server. | | | | | |
| YCR-005 | D | **Done (C3).** The dates stay when another code is typed; a year that exists shows its own. As audited: Desktop keeps the dates on the form when another year code is typed (`MS_YEAR.cs:1079-1088`). Web fills them from the code until a date is typed. | `MS_YEAR.cs:1079-1088` | `apps/web/app/(app)/masters/year-create/page.tsx:105-115` | 2 | S | W12 |
| YCR-016 | A | There is no program to close; the web offers to switch to the new year. | | | | | |
| YCR-017 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| YCR-018 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| YCR-019 | A | The desktop has one database file per year and copies between them. The web keeps all years of a company in one database, so there is nothing to copy, and a delete would reach the other years. | | | | | |
| YCR-020 | A | The desktop copies the masters from the files of company 01 on the PC; a hosted company is set up by the server. | | | | | |
| YCR-021 | B | Desktop makes the year all the same: with no code or impossible dates its vouchers are refused as "not in current year" or cannot be told from another year's. | | | | | |
| YCR-022 | B | Desktop makes the year all the same: with no code or impossible dates its vouchers are refused as "not in current year" or cannot be told from another year's. | | | | | |
| YCR-027 | B | The desktop's Delete does not delete a year but a login with that name (`MS_YEAR.cs:970-991`). | | | | | |
