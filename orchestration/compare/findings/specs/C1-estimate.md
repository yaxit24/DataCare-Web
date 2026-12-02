# C1 spec: Estimate book (032, type M) and Credit Note book (346, type T) on the Sales screens

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main` f176e263; plan rows B220-B223, U238-U240, G205 in `C1-VERIFY.md` part 2):**
- Verified and correct: book 032 `BOOK_TYPE M` / 346 `T`, `FormBookType = DC_Main.CurBookType` (`TR_SALE.cs:13869`), the Tax Amt row preset only for type T or `MsTaxWithEstmate = 'Y'` (`:14168`), `MsEstmateBankLock` (`:18187`), `SL_DETL ENTRY_TYPE S` (`:15383`), CRNOT created by `MS_UPDATE.cs:23668`, the Credit Note tax rule `TR_SALE_RTN.cs:10017-10030`.
- **Correction (section 3):** `Creat New Addres ?` is not Estimate-only. Enter in the Party Name box raises it in every sales book for the free-name accounts `00045`, `00040`, `00100` (`TR_SALE.cs:19534-19584`; the name box is editable only for those, `:19474-19480`). **Yes shows the inline address panel `PanelAdd` (`:19586`), not the Address master tab**; No goes to the first TagNo cell. Web has no such question: row U240.
- **Correction (section 3):** the cash that "fills by itself" is the walk-in rule for party `00045` (`TR_SALE.cs:19361-19383`, saved `:15236-15251`), not an Estimate rule. The web already has it (`sales/page.tsx:441`, `linked.walkInCash`). The web posting already handles `BOOK_TYPE 'M'` (`sales.ts:521`, `:1606-1652`), so seeding books 032 / 346 is the missing part of G201.
- **Correction (sections 1 and 8):** `MIXSL` and the INOUT `O` of book 032 exist only in the Lite template database, in no source file; only 346 (CRNOT) is created by `MS_UPDATE.cs`. Whether the web copies the short names is the open G201 decision. The web Sales and Sales Return already have a `BookSelect`; "offer the book list first" is not a gap, the books are.
- **New (section 7):** the settings `ESTMATE_TAX` and `ESTMATE_BANK_LOCK` are stored in the web (`settingsCatalog.ts:868-881`) but no Sales code reads them: row G205 (source-only, defaults `N`).
- Not re-verified: the print file names, the stock panel text, Edit / Delete of the Estimate.


Source: `unified/src/csharp/DataCareNext/TR_SALE.cs` (the Sales form is one form for Gold Tax Invoice, Estimate and the other sales books; `FormBookType = DC_Main.CurBookType` at `:13869`), `TR_SALE_RTN.cs` for the Credit Note. Seen on the desktop NextDm Lite 2 Dec 2026, company 01, year 2023-24, screens `evidence/C1/C1-estimate-foreign-tab-desk.png` (open), [`C1-estimate-newaddress-desk.png`](../../evidence/C1/C1-estimate-newaddress-desk.png) (message), [`C1-estimate-row-desk.png`](../../evidence/C1/C1-estimate-row-desk.png) (filled), [`C1-estimate-saved-desk.png`](../../evidence/C1/C1-estimate-saved-desk.png) (Print Menu), [`C1-sales-booklist-desk.png`](../../evidence/C1/C1-sales-booklist-desk.png), [`C1-sr-booklist-desk.png`](../../evidence/C1/C1-sr-booklist-desk.png) (book lists). Web today: no book 032 and no book 346 (`seedCompany.ts:239-300`, plan row G201). Estimate voucher I saved: desktop **032/00001** (walk-in `C1 WALKIN`, 10 g ORG, 64,500).

## 1. How the book is reached
- Tran 1 > Sales opens a `DataCare HD Help` titled `BookName` with two rows, `Estimate` (first, highlighted) and `Gold Tax Invoice`. Enter on the first row opens the Estimate; Down + Enter the tax invoice. The tab is named `Sales NN` and the title bar of the form reads `Estimate`.
- Tran 1 > Sales Return opens the same kind of list with `Credit Note` (first) and `Sales Return`.
- `BOOK_DATA` (Next23): 032 Estimate, `BOOK_SNAME MIXSL`, `BOOK_INOUT O`, `MAIN_BOOK SALES`, `BOOK_TYPE M`, `CUR_USE Y`; 346 Credit Note `CRNOT`, `BOOK_INOUT I`, `MAIN_BOOK SALES RETURNE`, `BOOK_TYPE T`, `CUR_USE Y` (created by `MS_UPDATE.cs:23668`). 026 Gold Tax Invoice is `TGSL`, `T`.
- Every voucher row of the book carries `VCH_TYPE = BOOK_SNAME` (`MIXSL`), `INOUT_TYPE = O`.

## 2. Screen (Estimate, same controls as the tax invoice; differences marked)
Vch No (`tVchNo`, next number `00001`), F1, Vch Date (default today `02/12/2026`; outside the working year the save is refused with `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...`), time, day, Apr No boxes with the `A` button, Ref No, Print file box (default `SalesBillA4`; the tax invoice has `SalesBillA4Gst`) with Set, Party Code (default `00045`, the walk-in account) and a name box, the item grid (TagNo, ItCode, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, RtWith, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, TotAmt, Tax%, NetAmt), Print Name, stone grid, old-item grids, Employee (default `001`), Bank Name, CrDay, Vch Desc, Ord No / Ord Amt, and the totals panel (Net, Disc, Tax, Tcs, Rof, Total, Cheque, Card, Crnt / Ord, Old Gold, Old Silver, Scheme, Upi / Cash, Cash Paid, Kasar, Os).
Differences from the tax invoice: **the Tax Amt row is empty** (the tax row `GST 3%` is preset only when `FormBookType == "T"` or the company setting `MsTaxWithEstmate = 'Y'`, `TR_SALE.cs:14168`); the party default is the walk-in `00045`.

## 3. Enter flow (typed on the desktop)
Vch No Enter -> Vch Date (`01122023`) Enter -> Ref No Enter -> Party Code (`00045` kept) Enter -> the name box (a walk-in bill takes a free name) `C1 WALKIN` Enter -> message box **`Creat New Addres ?`** (Yes / No, No is the default; `MsgBox` style 292, `TR_SALE.cs:19584`): Yes opens the Address master tab (`MS_ADD_MAST`) to store the name, No goes on to the grid -> TagNo cell Enter -> ItCode `ORG` Enter (Print Name fills `GOLD ORNAMETNS`) -> Print Name, Design, Size, HuId Enter -> Pcs `1` Enter -> GrWt `10` Enter -> stone grid Enter (empty) -> LsWt, NetWt (10.000) Enter -> RtWith `N` Enter -> ItRate `6000` Enter -> ItAmt Enter (60000.00) -> LType `G` Enter -> LbrRate `450` Enter (LbrAmt 4500.00) -> OthAmt, TotAmt (64500.00), Tax% (0.00), NetAmt Enter -> next row. Esc goes to the totals panel. The panel shows Net Amt 64500.00, Tax Amt 0.00, Total Amt 64500.00 and **fills `Upi / Cash Amt 64500.00` by itself** (cash is the default tender for the walk-in), Os Amt 0.00 ([`C1-estimate-row-desk.png`](../../evidence/C1/C1-estimate-row-desk.png)). Save (button, Alt+S): no message, Print Menu (Original / Duplicate / Triplicate, View / Print / Exit) opens 1.08 s later and the form clears to `00002`.
Stock panel under the form shows the item stock (`P= 0 G= -15.50 N= -15.50`: negative stock is allowed).

## 4. Calculations
Same as the tax invoice (`ItAmt = NetWt x ItRate` for rate type G, 60,000; `LbrAmt = GrWt x LbrRate` for LType G, 4,500; `TotAmt = ItAmt + LbrAmt + OthAmt`, 64,500). No tax: `Tax% 0.00`, `Total = Net - Disc + Rof`. Discount / round-off as in Sales (B128 rule not needed here: no TAX_DATA).

## 5. Save (Estimate 032/00001, one 10 g ORG line, walk-in, cash 64,500)
- `SL_DATA`: `CO_BOOK 032, VCH_NO 00001, AC_CODE 00045, AC_NAME C1 WALKIN, NET_AMT 64500, TOT_AMT 64500, CASH_AMT 64500, EMP_CODE 001, LBR_AMT 4500, AC_GST_TYPE L`, no TAX_CODE, no tax columns.
- `SL_DETL` 1 row: `VCH_TYPE MIXSL, INOUT_TYPE O, ENTRY_TYPE S, BOOK_NAME SALES, TAG_NO N, TBL_CODE 001, ITM_PCS 1, ITM_GWT 10, ITM_NWT 10, ITM_FINE 10, LBR_RATE 450, LBR_TYPE G, LBR_AMT 4500, ITM_RATE 6000, ITM_AMT 60000, TOT_AMT 64500, NET_AMT 64500, ITM_REMARK GOLD ORNAMETNS, KR_NET_WT 10 (KR_FINE 0), RATE_TYPE G, IT_TYPE G, PR_CODE OR, EMP_CODE 001, TAG_GWT 10, TAG_NWT 10`. Note that ITM_REMARK is the Print Name box: here the item pick filled it.
- `AC_DATA` 4 rows: sales account `00003` Cr 64,500 (key `...00001 107`, one row per line: `SR_NO` + `07`); party `00045` Dr 64,500 (`...0001 01`, LDR_NAME `C1 WALKIN`); party Cr 64,500 / cash `00001` Dr 64,500 (keys `...25`, `...26`). (On the tax invoice the same NextDm writes one sales row, key `08`; the Jun 2026 source writes the per-line `07` rows for both, `Ac_Ledr.cs:74-90`.)
- `ROJ_MEL_DATA` 1 row (item row, `CR_AMT 64500, IT_TYPE G, SIGN -`, pcs / weights / rate / labour / `IT_DESC GOLD ORNAMETNS`).
- `MAIN_STOCK` 1 row `TR_TYPE S, ITM_SIGN -, TAG_NO N, ITM_QTY 1, KR_NWT 10, EMP_CODE 001`. `TAX_DATA` 0 rows. `BILL_OS_DATA` 0 rows (walk-in, cash settled).
- Edit (load by Vch No) and Delete: as the tax invoice (`TR_SALE.cs:16154` delete); not re-run here.

## 6. Print / report
Print file `SalesBillA4` (title Estimate, no GST block). View raised `Error Found: Exception from HRESULT: 0x800A5023` on this laptop (environment, same as the tax invoice). Sales Report not run for the Estimate.

## 7. Edition branches
Estimate (`BOOK_TYPE M`) is enabled in Lite (`CUR_USE Y`). `MsTaxWithEstmate = 'Y'` (company setting) presets the GST row in an Estimate; `MsEstmateBankLock = 'Y'` blocks card / cheque receipt on any book that is not type T (`TR_SALE.cs:18187`). Credit Note (346, type T): the Sales Return form presets the GST row (tax code 10) because `FormBookType == "T"` (`TR_SALE_RTN.cs:10017-10030`) and writes `TAX_DATA` and the GST ledger leg; the plain `Sales Return` book 046 (type F) does not (B211).

## 8. What the web must add (G201)
Seed books 032 (Estimate, `MIXSL`, out, type M) and 346 (Credit Note, `CRNOT`, in, type T) with `CUR_USE Y`; offer the book list first on Sales and Sales Return; in an M book leave the tax row empty, default the walk-in party and fill the cash amount with the total; the voucher rows carry `VCH_TYPE MIXSL`; the walk-in name box asks `Creat New Addres ?` (Yes opens Address, No continues).

