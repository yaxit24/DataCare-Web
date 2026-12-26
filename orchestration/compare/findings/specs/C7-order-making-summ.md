> **Verifier notes (2 Dec 2026, against `origin/main` 74afeb57).** The last line ("Web today: the button returns the Making Panding table ... without the question") is wrong, and finding C7-09 was rejected. The web already asks `Only Design Summery Report..` as an in-page Yes / No dialog titled `DataCareNext` (`web/apps/web/app/(app)/reports/order-report/page.tsx:268-272, :344-367`; Yes sends `onlySummary=true`, `useOrderReport.ts:49`) and has the `OrdDesignSumm` layout with the `OnlySumm = "Y"` suppress rule (`api/src/modules/reports/rpAll/orderLayouts.ts:224-250`, built by L6 #264). The tester's screenshot [`C7-r2-order-making-summ-web.png`](../../evidence/C7/C7-r2-order-making-summ-web.png) shows the question with the earlier Making Panding result still below it. What nobody has compared is the result after Yes / No (group per design with `N` for a blank design, Pcs / Net Wt, detail lines on No, the Total, the heading). Section 3: `tCustName` filters `{SL_ORD_DATA.AC_NAME}` here (`:11871`), the only report family that reads it. Button order: the desktop paints "Order Report, Order Advance, Order Adjust, ..." per its TabIndex; the Jun 2026 source has Order Wise Bill plus Bill Wise Adjust (`:5334`, `:5256`) while the running NextDm has `&Bill Wise Adjust` only (`csharp_nextdm/.../RP_ALL.cs:5240`).

# Spec: Order Report, "Making Summ" (desktop `RP_ALL`, panel "Order", Lite menu "Order Report")

Source: `unified/src/csharp/DataCareNext/RP_ALL.cs` `btnDesignSumm_Click` (:11818-11930); button text `& Making Summ` (NextDm `csharp_nextdm/DataCareNext/RP_ALL.cs:5188`). Screens: [`C7-order-open-desk.png`](../../evidence/C7/C7-order-open-desk.png) (panel), [`C7-order2-making-summ-yes-dlg1-desk.png`](../../evidence/C7/C7-order2-making-summ-yes-dlg1-desk.png), [`C7-order2-making-summ-yes-viewer-desk.png`](../../evidence/C7/C7-order2-making-summ-yes-viewer-desk.png), [`C7-order2-making-summ-no-viewer-desk.png`](../../evidence/C7/C7-order2-making-summ-no-viewer-desk.png); web [`C7-r2-order-making-summ-web.png`](../../evidence/C7/C7-r2-order-making-summ-web.png). Finding C7-09.

## 1. Screen
Same Order panel as the other five buttons (tab order: From, To, Lc Code, Book, Pr Code, Gr Code, Party Code, Cust Name, City, Area, Item Type, then the buttons Order Report, Order Advance, Order Adjust, Bill Wise Adjust, Making Panding, Making Summ). Defaults From 01/01/2010, To today, Lc Code `00 H/O MAIN BRANCH`.

## 2. Flow and message
Click "Making Summ" -> message box `Only Design Summery Report..` with Yes / No (`MsgBoxStyle 4`, title `DataCareNext`). Yes sets the Crystal variable `OnlySumm = 'Y'` (design totals only), No sets `OnlySumm = 'N'` (design totals plus the order lines). Then the preview opens (4.8-8 s on this laptop). Esc closes the preview, the form stays.

## 3. Query
Crystal file `OrdDesignSumm.RPT` (RptName `OrdDesignSumm`), title `Order Design Issue Panding Report From dd/MM/yyyy To dd/MM/yyyy`. Selection formula (:11860-11880):
```
{SL_ORD_DATA.CO_CODE}=co AND {SL_ORD_DATA.VCH_DATE} >= From AND {SL_ORD_DATA.VCH_DATE} <= To AND {SL_ORD_DETL.DESIGN_ISU} = 'N'
[AND {SL_ORD_DATA.LC_CODE}=lc] [AND {SL_ORD_DATA.CO_BOOK}=book] [AND {SL_ORD_DATA.AC_CODE}=party]
[AND {AC_MAST.AC_CITY}=city] [AND {AC_MAST.AC_AREA}=area] [AND {SL_ORD_DATA.AC_NAME}=cust name]
[AND {BOOK_DATA.DATA_TYPE}=session data type when A or B]
```
`DESIGN_ISU = 'N'` is the order line whose design has not been issued to the workshop yet (the line is 'N' until a design is issued; a registration-specific branch `SSRegSrNo = "one customer's registration"` sets it to 'Y' for fully adjusted orders first, not Lite).

## 4. Layout (seen)
Columns: Design No | Item Name | Book | Ord No | Ord Date | (customer name) | Size | Pcs | Net Wt. Grouped by Design No (a blank design prints as `N`): a bold group line with Pcs and Net Wt, then (OnlySumm = 'N' only) one line per order line, then `Total :` (Pcs, Net Wt).
Worked example (desktop order SLORD 00001 dated 01/12/2023, C1 RAMESH, item ORG GOLD ORNAMETNS, 1 pc, 6.000 net, advance 5,000): **Yes**: `N | | | | | | | 1 | 6.000`, `Total : 1 | 6.000`. **No**: `N ... 1 | 6.000` then `N | GOLD ORNAMETNS | SLORD | 00001 | 01/12/2023 | C1 RAMESH | | 1 | 6.000` then Total 1 / 6.000. Book prints `SLORD`, the voucher type of the order.

## 5. Save: none (read-only). 
## 6. Edition: no Lite-specific branch; Lite shows the button.
Web today: the button returns the Making Panding table (one block per order, columns Book, Ord Date, Ord No, Customer, Old Gold, Advance, It.Code, Item Name, Design No, Size, Pcs, Net Wt) without the question.