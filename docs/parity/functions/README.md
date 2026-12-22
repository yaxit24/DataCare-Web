# Per-function parity ledger

One file per Lite menu, one row per desktop function: the desktop code that does it, the web code that does it, a
verdict, and the proof. It answers "is every function of the Lite desktop in the web, and does it work the same?"
Earlier comparisons recorded findings only; a function without a finding was never listed as checked.

The desktop authority is the **Lite build** (NextDm), whose source is not in this repository. A desktop citation such as
`TR_SALE.cs:14718` is a line of that build; `unified/src/csharp/DataCareNext/` has the same routine at a slightly
different line. A web citation is a path under `web/`.

## Row format

`| ID | Function | Desktop | Web | Verdict | Proof | Note |`

- **ID:** a menu prefix and three digits, never reused. Add rows at the end of a section with the next free number.
- **Function:** one button, field, column, key, check, message, calculation, table write or print.
- **Proof:** the test file (path under `web/`) and case that would fail if the function broke, a Windows comparison
  note (`WIN2-...` in `orchestration/compare/findings/`), or the replay of a real desktop year.

| Verdict | Meaning |
|---|---|
| SAME | Both sides were read, they do the same, and a test, a Windows note or the replay proves it |
| NOT-PROVEN | Both sides were read and look the same; no test or observation covers it |
| WEB-CHANGE | Deliberately different, recorded in `docs/handbook/web/desktop-adaptations.md` or a decision; the note names it |
| DIFFERENT | Both have it, the result differs, and no record allows it |
| MISSING | The desktop has it, the web does not, and no record allows it |
| ASK-WIN | The source cannot settle it; the note gives the steps on the real desktop and what to read |

A branch no Lite installation can reach (another edition, another registration serial) gets no row; each file counts
them in one line. A finding fixed later changes its row in the same pull request.

No Lite menu opens the desktop's Setting, Setting Main or Admin Setting forms, so in Lite a company setting has its
installer value unless it came with an imported database. A row that depends on another value says so in its note.

## The 49 Lite menus

Confirmed in the Lite build: `MDI_FORM.cs:11153-11156` shows the rows of the menu table marked `L`, and `MS_USER.cs` writes
those rows at the lines below. The same 49 names are in `docs/parity/LITE-MASTER-PLAN.md`. Lock Date is a box of Company; Refresh
Stock is the Stock button of Data Refresh. Neither is a menu of its own. Bank Reconcile exists in the program but not in Lite's menu.

| No | Group | Menu | `MS_USER.cs` | Desktop form | Ledger |
|---|---|---|---|---|---|
| 1 | Company | Company | :3468 | `MS_COMPANY` | [company.md](company.md) |
| 2 | Company | Year Create | :3472 | `MS_YEAR` | [year-create.md](year-create.md) |
| 3 | Company | Balance TrFr | :3476 | `BtmSchm` | [balance-trfr.md](balance-trfr.md) |
| 4 | Company | Books | :3480 | `MS_BOOK` | [books.md](books.md) |
| 5 | Company | User Create | :3484 | `MS_USER` | [user-create.md](user-create.md) |
| 6 | Company | Data Refresh | :3519 | `MS_UPDATE` | [data-refresh.md](data-refresh.md) |
| 7 | Company | Data Backup | :3523 | `UT_BKP` | [data-backup.md](data-backup.md) |
| 8 | Master | Party | :3547 | `MS_ACCT.cs` | [party.md](party.md) |
| 9 | Master | Address | :3551 | `MS_ADD_MAST.cs` | [address.md](address.md) |
| 10 | Master | Product | :3555 | `MS_PRODUCT.cs` | [product.md](product.md) |
| 11 | Master | Group | :3559 | `MS_GROUP.cs` | [group.md](group.md) |
| 12 | Master | Item | :3563 | `MS_ITEM.cs` | [item.md](item.md) |
| 13 | Master | AutoItem | :3567 | `MS_AUTO_ITEM.cs` | [auto-item.md](auto-item.md) |
| 14 | Master | Employee | :3571 | `MS_EMP.cs` | [employee.md](employee.md) |
| 15 | Master | Tax | :3575 | `MS_TAX.cs` | [tax.md](tax.md) |
| 16 | Master | Party Opening | :3579 | `TR_AC_OPBL` | [party-opening.md](party-opening.md) |
| 17 | Master | Item Opening | :3583 | `TR_ITM_OPBL` | [item-opening.md](item-opening.md) |
| 18 | Master | Tag Opening | :3587 | `TR_TAG_OPBL` | [tag-opening.md](tag-opening.md) |
| 19 | Transaction | Purchase | :3773 | `TR_PURC` | [purchase.md](purchase.md) |
| 20 | Transaction | Purchase Rtn | :3777 | `TR_KR_ISU` | [purchase-return.md](purchase-return.md) |
| 21 | Transaction | Sales Order | :3781 | `TR_SALE_ORD` | [sales-order.md](sales-order.md) |
| 22 | Transaction | Sales | :3785 | `TR_SALE` | [sales.md](sales.md) |
| 23 | Transaction | Sales Return | :3789 | `TR_SALE_RTN` | [sales-return.md](sales-return.md) |
| 24 | Transaction | Wh Sales | :3793 | `TR_WH_SALE` | [wh-sales.md](wh-sales.md) |
| 25 | Transaction | Cash Received | :3797 | `TR_CASH` | [cash-received.md](cash-received.md) |
| 26 | Transaction | Cash Payment | :3801 | `TR_CASH` | [cash-payment.md](cash-payment.md) |
| 27 | Transaction | Bank Received | :3805 | `TR_CASH` | [bank-received.md](bank-received.md) |
| 28 | Transaction | Bank Payment | :3809 | `TR_CASH` | [bank-payment.md](bank-payment.md) |
| 29 | Transaction | Contra Entry | :3813 | `TR_CONTRA` | [contra-entry.md](contra-entry.md) |
| 30 | Other | Daily Rate | :3873 | `MS_RATE` | [daily-rate.md](daily-rate.md) |
| 31 | Other | Only Tag Entry | :3877 | `TR_TAG_OPBL` | [only-tag-entry.md](only-tag-entry.md) |
| 32 | Other | Tag Cancel | :3881 | `TR_TAG_CAN` | [tag-cancel.md](tag-cancel.md) |
| 33 | Other | Tag Print | :3885 | `UT_TAG_PRINT` | [tag-print.md](tag-print.md) |
| 34 | Other | Stock Adjust | :3889 | `TR_TAG_CAN` | [stock-adjust.md](stock-adjust.md) |
| 35 | Other | Order Cancel | :3893 | `TR_SL_ORD_ADJ` | [order-cancel.md](order-cancel.md) |
| 36 | Other | Data Import | :3925 | `UT_IMPORT` | [data-import.md](data-import.md) |
| 37 | Report | Ledger Report | :3977 | `RP_LEDR.cs` | [ledger-report.md](ledger-report.md) |
| 38 | Report | Stock Report | :3981 | `RP_STOCK.cs` | [stock-report.md](stock-report.md) |
| 39 | Report | Tag Stock | :3985 | `RP_TAG.cs` | [tag-stock.md](tag-stock.md) |
| 40 | Report | Sales Report | :3989 | `RP_ALL.cs` | [sales-report.md](sales-report.md) |
| 41 | Report | Purchase Rpt | :3993 | `RP_ALL.cs` | [purchase-rpt.md](purchase-rpt.md) |
| 42 | Report | Approval Rpt | :3997 | `RP_ALL.cs` | [approval-rpt.md](approval-rpt.md) |
| 43 | Report | Order Report | :4001 | `RP_ALL.cs` | [order-report.md](order-report.md) |
| 44 | Report | Cash Bank | :4005 | `RP_CASH_BANK.cs` | [cash-bank.md](cash-bank.md) |
| 45 | Report | Gst Report | :4020 | `RP_GST.cs` | [gst-report.md](gst-report.md) |
| 46 | Report | HuId Report | :4059 | `RP_HUID.cs` | [huid-report.md](huid-report.md) |
| 47 | ExtraTran | Approval Isu | :4474 | `TR_APR_ISU` | [approval-isu.md](approval-isu.md) |
| 48 | ExtraTran | Approval Rtn | :4478 | `TR_APR_ISU` | [approval-rtn.md](approval-rtn.md) |
| 49 | ExtraTran | Fine Jv Entry | :4486 | `TR_CONTRA` | [fine-jv-entry.md](fine-jv-entry.md) |

All 49 menus have a ledger.

## Totals

Generated by `python3 docs/parity/functions/count.py --write`; without `--write` the script checks every row and fails
on an unknown verdict, a missing or impossible citation, a repeated ID, a SAME without proof, or a stale table.
`--open` first prints every MISSING, DIFFERENT and ASK-WIN row (ID, function, both citations, verdict, note).

<!-- totals:begin -->

| Menu | SAME | WEB-CHANGE | DIFFERENT | MISSING | ASK-WIN | NOT-PROVEN | Rows |
|---|---|---|---|---|---|---|---|
| [Address](address.md) | 23 | 4 | 0 | 0 | 1 | 0 | 28 |
| [Approval Isu](approval-isu.md) | 51 | 2 | 19 | 14 | 0 | 8 | 94 |
| [Approval Rpt](approval-rpt.md) | 24 | 1 | 3 | 0 | 0 | 0 | 28 |
| [Approval Rtn](approval-rtn.md) | 28 | 1 | 8 | 6 | 0 | 1 | 44 |
| [AutoItem](auto-item.md) | 17 | 2 | 1 | 0 | 0 | 0 | 20 |
| [Balance TrFr](balance-trfr.md) | 27 | 10 | 3 | 4 | 0 | 1 | 45 |
| [Bank Payment](bank-payment.md) | 89 | 21 | 19 | 3 | 0 | 9 | 141 |
| [Bank Received](bank-received.md) | 87 | 20 | 19 | 2 | 0 | 9 | 137 |
| [Books](books.md) | 38 | 5 | 5 | 0 | 0 | 0 | 48 |
| [Cash Bank](cash-bank.md) | 24 | 3 | 1 | 0 | 0 | 0 | 28 |
| [Cash Payment](cash-payment.md) | 77 | 19 | 17 | 2 | 0 | 9 | 124 |
| [Cash Received](cash-received.md) | 79 | 19 | 18 | 2 | 0 | 9 | 127 |
| [Company](company.md) | 27 | 6 | 9 | 2 | 0 | 1 | 45 |
| [Contra Entry](contra-entry.md) | 74 | 19 | 0 | 0 | 0 | 6 | 99 |
| [Daily Rate](daily-rate.md) | 27 | 0 | 9 | 1 | 0 | 1 | 38 |
| [Data Backup](data-backup.md) | 7 | 7 | 0 | 1 | 0 | 0 | 15 |
| [Data Import](data-import.md) | 16 | 11 | 1 | 0 | 0 | 1 | 29 |
| [Data Refresh](data-refresh.md) | 12 | 14 | 15 | 3 | 0 | 2 | 46 |
| [Employee](employee.md) | 18 | 3 | 2 | 0 | 1 | 0 | 24 |
| [Fine Jv Entry](fine-jv-entry.md) | 57 | 13 | 11 | 4 | 0 | 7 | 92 |
| [Group](group.md) | 22 | 3 | 2 | 0 | 1 | 0 | 28 |
| [Gst Report](gst-report.md) | 32 | 5 | 1 | 1 | 1 | 1 | 41 |
| [HuId Report](huid-report.md) | 25 | 1 | 6 | 0 | 0 | 0 | 32 |
| [Item Opening](item-opening.md) | 31 | 7 | 1 | 0 | 0 | 2 | 41 |
| [Item](item.md) | 36 | 2 | 0 | 1 | 0 | 0 | 39 |
| [Ledger Report](ledger-report.md) | 51 | 3 | 12 | 5 | 0 | 0 | 71 |
| [Only Tag Entry](only-tag-entry.md) | 8 | 1 | 2 | 4 | 0 | 1 | 16 |
| [Order Cancel](order-cancel.md) | 40 | 4 | 13 | 5 | 0 | 4 | 66 |
| [Order Report](order-report.md) | 24 | 0 | 5 | 0 | 0 | 0 | 29 |
| [Party Opening](party-opening.md) | 34 | 6 | 9 | 1 | 0 | 1 | 51 |
| [Party](party.md) | 48 | 3 | 5 | 2 | 1 | 0 | 59 |
| [Product](product.md) | 13 | 1 | 0 | 0 | 0 | 0 | 14 |
| [Purchase Rtn](purchase-return.md) | 190 | 15 | 1 | 1 | 1 | 49 | 257 |
| [Purchase Rpt](purchase-rpt.md) | 26 | 2 | 2 | 0 | 0 | 0 | 30 |
| [Purchase](purchase.md) | 167 | 28 | 8 | 20 | 2 | 65 | 290 |
| [Sales Order](sales-order.md) | 142 | 14 | 53 | 31 | 1 | 33 | 274 |
| [Sales Report](sales-report.md) | 48 | 4 | 6 | 0 | 0 | 0 | 58 |
| [Sales Return](sales-return.md) | 201 | 32 | 6 | 7 | 2 | 33 | 281 |
| [Sales](sales.md) | 300 | 28 | 63 | 58 | 2 | 49 | 500 |
| [Stock Adjust](stock-adjust.md) | 32 | 2 | 9 | 3 | 0 | 0 | 46 |
| [Stock Report](stock-report.md) | 70 | 4 | 8 | 1 | 0 | 1 | 84 |
| [Tag Cancel](tag-cancel.md) | 56 | 2 | 13 | 4 | 0 | 4 | 79 |
| [Tag Opening](tag-opening.md) | 48 | 7 | 13 | 17 | 0 | 6 | 91 |
| [Tag Print](tag-print.md) | 21 | 7 | 13 | 1 | 1 | 0 | 43 |
| [Tag Stock](tag-stock.md) | 37 | 2 | 5 | 4 | 0 | 1 | 49 |
| [Tax](tax.md) | 19 | 1 | 2 | 0 | 1 | 0 | 23 |
| [User Create](user-create.md) | 18 | 8 | 1 | 0 | 0 | 0 | 27 |
| [Wh Sales](wh-sales.md) | 297 | 30 | 19 | 13 | 0 | 57 | 416 |
| [Year Create](year-create.md) | 12 | 6 | 4 | 1 | 0 | 4 | 27 |
| **Total** | 2850 | 408 | 442 | 224 | 15 | 375 | 4314 |

<!-- totals:end -->
