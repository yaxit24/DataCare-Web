# Sales

Desktop form `TR_SALE` (book family SALES, NextDm Lite). Web screen `/txn/sales` (`apps/web/app/(app)/txn/sales/page.tsx`); routes `POST /sales`, `PUT /sales/:vchNo`, `GET /sales/:vchNo`, `GET /sales/tag-scan`, `GET /sales/pending-orders`, `GET /sales/min-labour`, `GET /sales/settlement-accounts`, `GET /lookup/available-tags`, `GET /lookup/items`, `GET /rate`.

SAL-001 to SAL-399 are the item, stone, UPI, credit note, order and old gold grids, their keys and help lists, the tag scan, and the row calculation. SAL-400 onwards are the header, totals grid, save, edit, delete, numbering and print, with the posting routines `Ac_Ledr.Sales_Ledr`, `Ac_Rojmel.Sales_Rojmel`, `Ac_Tax.Sales_GST` and `Vch_Remark`, `Ac_Stock.Sale_Stk` and `Dm_Sale_Detl`. No Lite menu opens the Setting forms, so company settings are read at their installer value; an imported company can carry others.

## Grids: item grid columns and cells

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-001 | Installer column choice for the Sales grid (COL_MAST SALES, YES_NO N gives width 0) | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:358-386` | SAME | `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | The hidden Mrp, Bag Wt, Ghat, Style, Wastage and Fine cells are not offered in the row fields. Touch% and Lbr% are rows of their own. |
| SAL-002 | TagNo cell | `TR_SALE.cs:9218-9220` | `apps/web/components/SaleItemsGrid.tsx:412-426` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | Typed tag fills the row; an unknown one opens the help. |
| SAL-003 | ItCode cell | `TR_SALE.cs:9193-9195` | `apps/web/components/SaleItemsGrid.tsx:431-446` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-004 | Design cell | `TR_SALE.cs:9222-9225` | `apps/web/components/SaleItemsGrid.tsx:447` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The scanned design shows in the cell and is saved. |
| SAL-005 | Size cell | `TR_SALE.cs:9222-9225` | `apps/web/components/SaleItemsGrid.tsx:448` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The scanned size shows in the cell and is saved. |
| SAL-006 | HuId cell, 10 characters | `TR_SALE.cs:9231-9233` | `apps/web/components/SaleItemsGrid.tsx:449` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-007 | Pcs cell | `TR_SALE.cs:9241-9243` | `apps/web/components/SaleItemsGrid.tsx:450` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-008 | GrWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:451` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-009 | LsWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:452` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-010 | NetWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:453-459` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-011 | ItRate cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:460` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-012 | ItAmt cell can be typed and is an Enter stop | `TR_SALE.cs:9279-9295`, `TR_SALE.cs:12982-12986` | `apps/web/components/SaleItemsGrid.tsx:462` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs item-row-enter-order`, `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.item-amount-lswt-totals` | A typed amount gives the rate (SAL-202). |
| SAL-013 | LType cell | `TR_SALE.cs:9235-9239` | `apps/web/components/SaleItemsGrid.tsx:466-482` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | A list of G, N, K, P instead of one typed letter. |
| SAL-014 | LbrRate cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:483` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | Headed "Making/g". |
| SAL-015 | LbrAmt cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:484` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | Entry with no rate. An amount beside a rate has its own row under Calculation. |
| SAL-016 | OthAmt cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:485` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-017 | TotAmt, Tax% and NetAmt cells at the end of the row | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:490-504` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-018 | Touch cell hidden on Lite | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:487` | DIFFERENT | - | Installer hides Touch% and Lbr% on the Sales grid (`TR_SALE.cs:8963-8979`). Web shows them; a typed touch is blanked at save without a word. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md (B157): the web still shows Touch%; the Lite save blanks a typed touch. |
| SAL-019 | Lbr% cell hidden on Lite | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:488` | DIFFERENT | - | Installer hides Touch% and Lbr% on the Sales grid (`TR_SALE.cs:8963-8979`). Web shows them; a typed touch is blanked at save without a word. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md (Sales item grid, U209): Lbr% stays as a cell off the Enter path. |
| SAL-020 | RtWith cell (installer hides it; the lab company showed it) | `TR_SALE.cs:9090`, `TR_SALE.cs:8963-8979` | `apps/web/app/(app)/txn/sales/saleLine.ts:167` | NOT-PROVEN | - | In the row's other fields as Rate With, blank meaning N. WIN2-VERIFY-5 D2 saw it as an Enter stop in a company with no RtWith row in COL_MAST. |
| SAL-021 | HUID 2, 3, 4 kept on the row | `TR_SALE.cs:12526-12532` | `apps/web/app/(app)/txn/sales/saleLine.ts:179`, `apps/web/lib/saleTagScan.ts:112-118` | NOT-PROVEN | - | In the row's other fields; no test opens them. |
| SAL-022 | Column widths, headings and alignment of the item grid | `TR_SALE.cs:8648-8979` | `apps/web/components/SaleItemsGrid.tsx:358-386` | NOT-PROVEN | - | Headings differ in wording (Making/g for LbrRate, Gross for GrWt). Looks only. |
| SAL-023 | Extra Fine and Total cells after NetAmt | `TR_SALE.cs:9007-9052` | `apps/web/components/SaleItemsGrid.tsx:382-384`, `apps/web/components/SaleItemsGrid.tsx:505-506` | NOT-PROVEN | - | The web repeats fine and the row net as read-only cells the desktop row does not have. |
| SAL-024 | Total row under the grid: Pcs, GrWt, LsWt, NetWt | `TR_SALE.cs:9007-9052` | `apps/web/components/SaleItemsGrid.tsx:518` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.item-amount-lswt-totals` | - |
| SAL-025 | Total row under the grid: ItAmt, LbrAmt, OthAmt, TotAmt, NetAmt | `TR_SALE.cs:9033-9040` | `apps/web/components/SaleItemsGrid.tsx:530` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.item-amount-lswt-totals` | - |
| SAL-026 | Maximum length of TagNo 15, ItCode 5, Design and Size 20, Pcs 8 | `TR_SALE.cs:9193-9242` | `apps/web/components/SaleItemsGrid.tsx:417` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | Set on each cell. |
| SAL-027 | Maximum length 10 of weight, rate and amount cells | `TR_SALE.cs:9279-9317` | `apps/web/components/SaleItemsGrid.tsx:209` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | Set on each cell. |
| SAL-028 | ItCode is read-only on a tagged row | `TR_SALE.cs:9196-9198` | `apps/web/components/SaleItemsGrid.tsx:432` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | - |
| SAL-029 | Pcs is read-only on a tagged row | `TR_SALE.cs:9244-9246` | `apps/web/components/SaleItemsGrid.tsx:450` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | - |
| SAL-030 | Ctrl+I unlocks ItCode or Pcs on a tagged row | `TR_SALE.cs:11814-11822` | `apps/web/components/SaleItemsGrid.tsx:279` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | - |
| SAL-031 | A new row opens with the company LType | `TR_SALE.cs:9064` | `apps/web/lib/lineRecalc.ts:426-435`, `apps/web/components/SaleItemsGrid.tsx:469` | SAME | `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-032 | A new row opens with the user's employee when EMP_AS_USER is Y | `TR_SALE.cs:9091-9093` | `apps/web/app/(app)/txn/sales/page.tsx:214-222` | DIFFERENT | - | Desktop fills the employee of every new row when Employee as User is Y (`TR_SALE.cs:9091-9093`). Web leaves the row blank and saves the bill's employee, so the row shows no employee. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md (G108): the row's employee stays blank and the save uses the bill's. |
| SAL-033 | Row number (Sr) column | `TR_SALE.cs:9063` | `apps/web/components/SaleItemsGrid.tsx:360` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs item-row-enter-order` | - |

## Grids: item grid keys

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-034 | Enter walk Tag, Item, Print Name, Design, Size, HuId, Pcs, GrWt | `TR_SALE.cs:12207-12211`, `TR_SALE.cs:13012-13017` | `apps/web/components/SaleItemsGrid.tsx:47-103` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-035 | Enter walk NetWt, Rate, LType, LbrRate, LbrAmt, OthAmt, TotAmt, Tax%, NetAmt | `TR_SALE.cs:13012-13017` | `apps/web/components/SaleItemsGrid.tsx:47-103` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The ItAmt stop is counted in its own row. |
| SAL-036 | Enter with a blank TagNo goes to ItCode | `TR_SALE.cs:12223-12225` | `apps/web/components/SaleItemsGrid.tsx:298-322` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-037 | Enter on NetAmt opens the next row at TagNo | `TR_SALE.cs:12989-13010` | `apps/web/components/SaleItemsGrid.tsx:323-334` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-038 | Enter on GrWt 0 stays, unless the item is priced per piece | `TR_SALE.cs:12939-12943` | `apps/web/components/SaleItemsGrid.tsx:309-315` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-039 | Enter on GrWt opens the stone grid at its last row | `TR_SALE.cs:12955-12961` | `apps/web/components/SaleItemRowExtras.tsx:100-105` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-040 | Enter on GrWt of a tagged row | `TR_SALE.cs:12939-12961` | `apps/web/components/SaleItemsGrid.tsx:451` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | Measured on the Lite desktop (WIN2-VERIFY-9): the cursor goes to the stone ItCode of a tagged row too, and Enter on the empty cell goes to NetWt. |
| SAL-041 | Left and Right arrows change the cell | `TR_SALE.cs:12122-12160` | `apps/web/components/SaleItemsGrid.tsx:290` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | The first press on an entered cell moves, as its text is selected. |
| SAL-042 | Up and Down arrows change the row | `TR_SALE.cs:12162-12204` | `apps/web/components/GridKeyboard.tsx:47-53` | SAME | `apps/web/test/gridKeyboard.test.ts` | - |
| SAL-043 | Click on a cell to edit it | `TR_SALE.cs:9118-9141` | `apps/web/components/SaleItemsGrid.tsx:342-353` | NOT-PROVEN | - | Plain input boxes. |
| SAL-044 | Ctrl+D without the delete right on an old bill: "You Have No Rights....." | `TR_SALE.cs:11827-11830` | `apps/web/app/(app)/txn/sales/page.tsx:262`, `apps/api/src/modules/sales/saleEntryGuards.ts:76` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | The screen refuses it with the desktop text and the server refuses an edit that leaves out a stored row. On the Hallmark form Ctrl+D asks for no right, so its save is let through. |
| SAL-045 | Ctrl+D asks "This Row Record will Removed permantley ?" | `TR_SALE.cs:11832` | `apps/web/app/(app)/txn/sales/page.tsx:267` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The ledger was behind: the web asks the desktop question since #540. |
| SAL-046 | Ctrl+D clears the row | `TR_SALE.cs:11862-11880` | `apps/web/app/(app)/txn/sales/page.tsx:288-290` | NOT-PROVEN | - | The web removes the row and closes the gap; the desktop leaves an empty row. The saved bill is the same. |
| SAL-047 | Ctrl+D removes the row's stones | `TR_SALE.cs:11845-11860` | `apps/web/app/(app)/txn/sales/page.tsx:288-290` | NOT-PROVEN | - | Stones live on the row and go with it. |
| SAL-048 | "Please Save This Voucher Then Effect...." after Ctrl+D | `TR_SALE.cs:11881` | `apps/web/app/(app)/txn/sales/page.tsx:269` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | Shown in the page message. |
| SAL-049 | Ctrl+D gives an approval line back at once (APR_DETL, BAR_DETL) | `TR_SALE.cs:11834-11842` | `apps/api/src/modules/sales/sales.ts:2258-2285` | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The web gives it back in the save. After the save the state is the same; before it the web is safer. |
| SAL-050 | "x" button removes the row without a question | `TR_SALE.cs:11832` | `apps/web/app/(app)/txn/sales/page.tsx:262` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.tag-row-locks` | The ledger was behind: the button runs the same question as Ctrl+D. |
| SAL-051 | "+ Add line" button | `TR_SALE.cs:12994-13001` | `apps/web/app/(app)/txn/sales/page.tsx:1331-1337` | NOT-PROVEN | - | Extra on the web beside the Enter path. |
| SAL-052 | Esc in the grid | `TR_SALE.cs:11813-11830` | `apps/web/app/(app)/txn/sales/page.tsx:290`, `apps/web/components/GridKeyboard.tsx:47` | NOT-PROVEN | - | The web goes to Cash. Form-level Esc rows are under Numbering, rights and navigation. |

## Grids: tag scan and tag help

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-053 | Tag is looked up in stock (last movement in, not issued to an employee) | `TR_SALE.cs:12223-12236` | `apps/api/src/modules/masters/lookup.ts:406-463` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-054 | A tag that is not in stock opens the tag help | `TR_SALE.cs:12237-12266` | `apps/web/components/LookupPicker.tsx:309-335` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-055 | Tag help columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp | `TR_SALE.cs:12249-12262` | `apps/web/lib/lookupHelp.ts:126-138` | SAME | `apps/web/test/lookupHelp.test.ts` | - |
| SAL-056 | A pick from the tag help fills the row | `TR_SALE.cs:12268-12289` | `apps/web/components/LookupPicker.tsx:399-405`, `apps/web/app/(app)/txn/sales/page.tsx:342-380` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-057 | Tag lookup and help only offer the book's item type | `TR_SALE.cs:12234`, `TR_SALE.cs:12249` | `apps/api/src/modules/masters/lookup.ts:390`, `apps/api/src/modules/sales/saleEntryGuards.ts:93` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | The help, the type-ahead and the save take only the book's item type; a book of type A takes all. |
| SAL-058 | "Duplicate Tag No" | `TR_SALE.cs:12299-12306` | `apps/web/app/(app)/txn/sales/page.tsx:345-349` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-059 | Several instances of one tag in stock open a help | `TR_SALE.cs:12311-12342` | `apps/api/src/modules/sales/saleTagScan.ts:147-152` | DIFFERENT | - | Desktop opens a help when a tag number is in stock more than once (`TR_SALE.cs:12311-12342`). Web takes the newest without asking, so the other piece may be billed: wrong weight, wrong price. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md (Tag scan instance): the web reads the newest one in stock. |
| SAL-060 | Typing N lists the loose pieces taken back into stock and fills the row from the pick | `TR_SALE.cs:12234-12342` | `apps/api/src/modules/masters/lookup.ts:401-429`, `apps/api/src/modules/sales/saleTagScan.ts:113-160` | MISSING | - | WIN2-VERIFY-5 D2 used it on the Lite desktop (N, Enter, pick a returned piece). The web leaves TAG_NO N out of the Sales tag list, so a returned loose piece must be typed by hand and its lot serial is lost. |
| SAL-061 | Scan fills ItCode, Counter, Design, Size, HuId | `TR_SALE.cs:12350`, `TR_SALE.cs:12380-12385` | `apps/web/lib/saleTagScan.ts:89-98` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-062 | Scan fills Print Name from the tag's remark, else the item name | `TR_SALE.cs:12352-12368` | `apps/api/src/modules/sales/saleTagScan.ts:258`, `apps/web/lib/saleTagScan.ts:121` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-063 | Scan fills Pcs, GrWt, NetWt | `TR_SALE.cs:12387-12392` | `apps/web/lib/saleTagScan.ts:127-131` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-064 | LsWt = GrWt - NetWt when the tag has none | `TR_SALE.cs:12395-12397` | `apps/api/src/modules/sales/saleTagScan.ts:176-178` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-065 | Tag weights kept for TAG_GWT and TAG_NWT | `TR_SALE.cs:12390-12394` | `apps/web/lib/saleTagScan.ts:100-101` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-066 | Hidden tag cells (Ghat, Touch, Wastage, Bag, Style) end blank on Lite | `TR_SALE.cs:9148-9172`, `TR_SALE.cs:12399-12407` | `apps/api/src/modules/sales/saleLiteMrp.ts:40` | SAME | `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs`, `apps/web/test/saleTagScan.test.ts ghat weight`, `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | The end state of the Enter walk. A company that shows GhtWt, or a row not walked under SL_ROW_CHANGE Y, keeps the ghat weight of the tag. |
| SAL-067 | Day rate on a tag without MRP: group rate of the bill date | `TR_SALE.cs:12413-12420` | `apps/api/src/modules/sales/saleTagScan.ts:161-174` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-068 | Day rate falls back to the rate loaded at login | `TR_SALE.cs:12422-12427` | `apps/api/src/modules/sales/saleTagScan.ts:39` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | The web reads today's rate. |
| SAL-069 | Rate type G gives rate / 10 with 2 decimals | `TR_SALE.cs:12433-12435` | `apps/api/src/modules/sales/saleTagScan.ts:41` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-070 | Rate type K gives rate x 10, rate type 1 the rate, both whole | `TR_SALE.cs:12437-12443` | `apps/api/src/modules/sales/saleTagScan.ts:42-43` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-071 | No rate for the group blanks the rate cell | `TR_SALE.cs:12446-12448` | `apps/api/src/modules/sales/saleTagScan.ts:40` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-072 | A tag with an MRP keeps the rate cell | `TR_SALE.cs:12413` | `apps/api/src/modules/sales/saleTagScan.ts:38` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-073 | Scan fills LType when the tag has one | `TR_SALE.cs:12454-12456` | `apps/web/lib/saleTagScan.ts:146` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-074 | Scan fills LbrRate | `TR_SALE.cs:12458-12459` | `apps/web/lib/saleTagScan.ts:149-151` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-075 | Scan fills LbrAmt of a tag without a labour rate | `TR_SALE.cs:12460` | `apps/web/lib/saleTagScan.ts:152-153` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-076 | A tag with both LbrRate and a different LbrAmt is priced from the rate | `TR_SALE.cs:12458-12460`, `TR_SALE.cs:10952-11014` | `apps/web/lib/saleTagScan.ts:149-151` | SAME | `apps/web/test/saleTagScan.test.ts` | Column 76 is reset, so the desktop recomputes too. |
| SAL-077 | Scan fills OthAmt | `TR_SALE.cs:12461` | `apps/web/lib/saleTagScan.ts:103` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-078 | Scan fills the karigar cells (KrNwt with ghat, touch, fine, name) | `TR_SALE.cs:12462-12466`, `TR_SALE.cs:12501` | `apps/web/lib/saleTagScan.ts:105-109`, `apps/api/src/modules/sales/saleTagScan.ts:243` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | The test covers KrNwt; the others are copied the same way. |
| SAL-079 | Scan fills Mrp | `TR_SALE.cs:12481` | `apps/web/lib/saleTagScan.ts:104` | SAME | `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | - |
| SAL-080 | Scan fills product code, tag cost and image number | `TR_SALE.cs:12479`, `TR_SALE.cs:12508-12510`, `TR_SALE.cs:12533` | `apps/web/lib/saleTagScan.ts:110-119` | NOT-PROVEN | - | - |
| SAL-081 | Scan loads the tag's stones | `TR_SALE.cs:12538-12582` | `apps/api/src/modules/sales/saleTagScan.ts:180-206`, `apps/web/app/(app)/txn/sales/page.tsx:373-374` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-082 | F1 on TagNo lists the party's order tags | `TR_SALE.cs:11889-11909` | `apps/web/components/SaleItemsGrid.tsx:412-426` | MISSING | - | F1 on the web opens the ordinary tag help. The desktop list is the tags of this customer's open sales orders with order number, name, weights and MRP. |
| SAL-083 | A picked order tag carries the order number into the bill line | `TR_SALE.cs:11938-11951` | `apps/web/app/(app)/txn/sales/page.tsx:337-380` | MISSING | - | Without the link the web bill does not mark the order line as sold (TAG_SALE), so the order stays pending. The writer accepts the fields but no Sales screen control fills them. |
| SAL-084 | A picked order tag of a "tag stock less" order copies the order line and its stones | `TR_SALE.cs:11954-12064` | `apps/web/app/(app)/txn/sales/page.tsx:337-380` | MISSING | - | The agreed rate and labour of the order do not come over. |

## Grids: item code, item help and print name

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-085 | Item code is looked up on Enter | `TR_SALE.cs:12658-12661` | `apps/web/components/LookupPicker.tsx:309-335` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-086 | Blank or unknown code opens the item help | `TR_SALE.cs:12661-12695` | `apps/web/components/LookupPicker.tsx:326-328` | NOT-PROVEN | `apps/web/test/features/modules/salesInvoice.mjs` | The shared box does it, and the Sales test proves only that an unknown item is not saved. |
| SAL-087 | Item help columns ItemName, ItCode, Group, sorted by name | `TR_SALE.cs:12663-12680` | `apps/web/lib/lookupHelp.ts:72-79`, `apps/api/src/modules/masters/lookup.ts:246-262` | SAME | `apps/web/test/lookupHelp.test.ts` | - |
| SAL-088 | Item lookup and help only offer the book's item type | `TR_SALE.cs:12659`, `TR_SALE.cs:12663` | `apps/api/src/modules/masters/lookup.ts:246`, `apps/api/src/modules/sales/saleEntryGuards.ts:93` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | As the tag cell. The help also leaves out a BULK_SALE N item on a row without a tag. |
| SAL-089 | Items with BULK_SALE N are refused without a tag | `TR_SALE.cs:12659`, `TR_SALE.cs:12663` | `apps/api/src/modules/masters/lookup.ts:246-262` | NOT-PROVEN | - | No Lite screen binds BULK_SALE; only an imported company can hold N. |
| SAL-090 | Item pick keeps the item's rate type | `TR_SALE.cs:12700` | `apps/web/components/SaleItemRowExtras.tsx:58-62` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-091 | A per-piece item turns the last row's LType to P | `TR_SALE.cs:12701-12704` | `apps/web/lib/saleItemPick.ts:40` | SAME | `apps/web/test/saleRowRules.test.ts` | - |
| SAL-092 | Day rate fills the rate when an untagged item is chosen | `TR_SALE.cs:12719-12753` | `apps/api/src/modules/sales/saleItemPick.ts:70`, `apps/web/lib/saleItemPick.ts:41` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | Only while ItRate and Mrp are 0. |
| SAL-093 | The item's standard labour rate fills LbrRate on a new row | `TR_SALE.cs:12760-12773` | `apps/api/src/modules/sales/saleItemPick.ts:71`, `apps/web/lib/saleItemPick.ts:43` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | The item's Lbr% too, when the company shows that column. |
| SAL-094 | Item pick fills an empty Print Name with the item name | `TR_SALE.cs:12810-12812` | `apps/web/components/SaleItemRowExtras.tsx:56-62` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-095 | Cursor goes to Print Name after the item | `TR_SALE.cs:12819` | `apps/web/components/SaleItemRowExtras.tsx:87-90` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-096 | Print Name shows the text of the row the cursor is on | `TR_SALE.cs:16591` | `apps/web/components/SaleItemRowExtras.tsx:133-146` | NOT-PROVEN | - | - |
| SAL-097 | "Itm : name" label with HUID 2 to 4 | `TR_SALE.cs:16575-16589`, `TR_SALE.cs:12525`, `TR_SALE.cs:12758` | `apps/web/components/SaleItemRowExtras.tsx:124-168` | MISSING | - | The row shows only the item code; the name can be read in Print Name. |
| SAL-098 | Item stock of an untagged row "P= G= N=" | `TR_SALE.cs:12815-12817`, `TR_SALE.cs:13043-13048` | `apps/web/components/SaleItemRowExtras.tsx:124-168` | MISSING | - | The desktop shows pieces, gross and net in stock on the bill date. The web shows no stock before a loose item is sold. |
| SAL-099 | Item stock of a tagged row | `TR_SALE.cs:12536`, `TR_SALE.cs:13058-13063` | `apps/web/components/SaleItemRowExtras.tsx:124-168` | MISSING | - | Same label for the tag's item. |
| SAL-100 | "Itm Stk :" when the item has no stock | `TR_SALE.cs:13050-13053` | `apps/web/components/SaleItemRowExtras.tsx:124-168` | MISSING | - | - |
| SAL-101 | Tag picture of the row | `TR_SALE.cs:16650`, `TR_SALE.cs:16666-16767` | `apps/web/components/SaleItemRowExtras.tsx:124-168` | MISSING | - | No picture on the Sales screen. The web has a tag image store (`apps/web/components/EntityImagePanel.tsx:21`) that this screen does not use. |
| SAL-102 | F1 on ItRate lists the customer's order rates | `TR_SALE.cs:12067-12088` | `apps/web/components/SaleItemsGrid.tsx:460` | MISSING | - | No key on the web rate cell. |
| SAL-103 | A picked order rate fills rate, labour rate, labour amount and ghat | `TR_SALE.cs:12090-12107` | `apps/web/components/SaleItemsGrid.tsx:460` | MISSING | - | A rate fixed in a sales order must be looked up and typed by hand. |

## Grids: stone grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-104 | Stone grid columns ItCode, ItName, Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt | `TR_SALE.cs:8015-8053` | `apps/web/lib/saleStones.ts:20-30`, `apps/web/components/SaleStoneGrid.tsx:94-103` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-105 | Diamond, LbrRate and LbrAmt columns stay hidden | `TR_SALE.cs:8038-8053` | `apps/web/lib/saleStones.ts:20-30` | DIFFERENT | - | Desktop shows LbrRate and LbrAmt of the stone grid when the company's column setup says so (`TR_SALE.cs:8038-8053`). Web never shows them. Off in the installer. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md (Stone sub-grid columns). |
| SAL-106 | Stones follow the row the cursor is on | `TR_SALE.cs:16592-16631` | `apps/web/components/SaleItemRowExtras.tsx:155-159` | NOT-PROVEN | - | - |
| SAL-107 | Enter walks the stone cells to NetAmt | `TR_SALE.cs:8307-8309` | `apps/web/components/SaleStoneGrid.tsx:75-83` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-108 | Enter on NetAmt opens the next stone row | `TR_SALE.cs:8286-8305` | `apps/web/components/SaleStoneGrid.tsx:84-90` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-109 | Enter on a blank ItCode returns to NetWt of the item row | `TR_SALE.cs:8199-8206` | `apps/web/components/SaleStoneGrid.tsx:71-74`, `apps/web/components/SaleItemRowExtras.tsx:160-163` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-110 | Unknown stone code opens the item help | `TR_SALE.cs:8208-8234` | `apps/web/components/SaleStoneGrid.tsx:117-138` | NOT-PROVEN | - | - |
| SAL-111 | A typed stone item fills name, Rate (OTH_RATE) and Con% (CON_PRC) on the last row | `TR_SALE.cs:8236-8246` | `apps/web/lib/saleStones.ts:147-163` | SAME | `apps/web/test/saleStones.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-112 | A stone item picked from the help gets the same Rate and Con% | `TR_SALE.cs:8223-8246` | `apps/api/src/modules/masters/lookup.ts:268` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | The help rows carry OTH_RATE and CON_PRC. |
| SAL-113 | Ctrl+D removes a stone row | `TR_SALE.cs:8125-8150` | `apps/web/components/SaleStoneGrid.tsx:63-65` | DIFFERENT | - | Recorded as "no Ctrl+D row delete yet" in desktop-adaptations.md, not as a decision. A row must be blanked by hand. |
| SAL-114 | Arrow keys in the stone grid | `TR_SALE.cs:8156-8194` | `apps/web/components/SaleStoneGrid.tsx:63-64` | MISSING | - | Only Enter is handled. |
| SAL-115 | Length limits in the stone grid (code 5, name 50, Pcs 6, others 10) | `TR_SALE.cs:8379-8431` | `apps/web/components/SaleStoneGrid.tsx:142-161` | DIFFERENT | - | Only P/W is limited to 1. |
| SAL-116 | KrWt takes the typed Weight | `TR_SALE.cs:8489-8491`, `TR_SALE.cs:8475-8479` | `apps/web/components/SaleStoneGrid.tsx:154` | SAME | `apps/web/test/features/modules/salesInvoiceFx4.mjs` | - |
| SAL-117 | ConWt = Weight x Con% | `TR_SALE.cs:8493-8499` | `apps/web/lib/saleStones.ts:53-54` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-118 | KrConWt = KrWt x Con% | `TR_SALE.cs:8501-8507` | `apps/web/lib/saleStones.ts:55-56` | SAME | `apps/web/test/saleStones.test.ts` | The formula is the same; its input is wrong when typed (row above). |
| SAL-119 | ItAmt by pieces or weight when P/W is blank | `TR_SALE.cs:8509-8517` | `apps/web/lib/saleStones.ts:58-61` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-120 | ItAmt by pieces when P/W is P | `TR_SALE.cs:8520-8522` | `apps/web/lib/saleStones.ts:62` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-121 | ItAmt by weight for any other P/W | `TR_SALE.cs:8524-8526` | `apps/web/lib/saleStones.ts:65` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-122 | P/W P with a rate between 0.5 and 1 | `TR_SALE.cs:8520` | `apps/web/lib/saleStones.ts:62` | SAME | `apps/web/test/saleRowRules.test.ts` | - |
| SAL-123 | Stone LbrAmt by pieces, else weight | `TR_SALE.cs:8528-8536` | `apps/web/lib/saleStones.ts:66-68` | NOT-PROVEN | - | Both labour columns are hidden on Lite; tags can still carry them. |
| SAL-124 | Stone NetAmt = ItAmt + LbrAmt | `TR_SALE.cs:8539-8541` | `apps/web/lib/saleStones.ts:69-71` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-125 | Sum of ConWt goes to LsWt and NetWt of the item row | `TR_SALE.cs:8557-8561` | `apps/web/lib/saleStones.ts:97-100`, `apps/web/components/SaleItemRowExtras.tsx:112-113` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-126 | Sum of KrConWt goes to KrNwt | `TR_SALE.cs:8563-8566` | `apps/web/lib/saleStones.ts:101`, `apps/web/components/SaleItemRowExtras.tsx:114-115` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-127 | Sum of NetAmt goes to OthAmt | `TR_SALE.cs:8568-8570` | `apps/web/lib/saleStones.ts:102`, `apps/web/components/SaleItemRowExtras.tsx:116` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-128 | Sums of 0 leave the item row as it was | `TR_SALE.cs:8557-8570` | `apps/web/lib/saleStones.ts:97-102` | SAME | `apps/web/test/saleStones.test.ts` | - |

## Grids: UPI

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-129 | UPI columns AcCode, bank name, type, id, amount | `TR_SALE.cs:6640-6655` | `apps/web/components/SaleUpiGrid.tsx:130` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | The web table has no headings. |
| SAL-130 | UPI rows open when the UPI total row is entered | `TR_SALE.cs:6627-6666` | `apps/web/components/SaleResidualPanel.tsx:175` | DIFFERENT | - | The web has a permanent table with a "+ UPI row" button. Looks and keys only. |
| SAL-131 | UPI total = rows with an account and an amount | `TR_SALE.cs:6784-6797` | `apps/web/components/SaleResidualPanel.tsx:38-42` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-132 | AcCode fills the bank name | `TR_SALE.cs:6914`, `TR_SALE.cs:6962-6963` | `apps/web/components/SaleResidualPanel.tsx:43` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-133 | Unknown UPI account opens the bank account help (groups 02, 19, 22, 23) | `TR_SALE.cs:6916-6960` | `apps/web/components/SaleUpiGrid.tsx:72`, `apps/api/src/modules/sales/sales.ts:991` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid`, `apps/api/test/saleDesktopWrites.db.test.ts SAL-133` | The save refuses a UPI account that is not in AC_MAST too. |
| SAL-134 | F1 inside that help makes a new account | `TR_SALE.cs:6945-6951` | `apps/web/components/SaleAdjustmentGrids.tsx:193` | MISSING | - | - |
| SAL-135 | UPI type must be a known one, else the type help opens | `TR_SALE.cs:6965-6993` | `apps/web/components/SaleUpiGrid.tsx:85` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid`, `apps/web/test/saleSettlementRules.test.ts` | - |
| SAL-136 | F1 on UPI type allows a new type | `TR_SALE.cs:6829-6833` | `apps/web/components/SaleAdjustmentGrids.tsx:193` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | On the web the key only shows "(add type)", because any type is accepted. |
| SAL-137 | "This UpiId already Exist In Book No = .." | `TR_SALE.cs:6998-7007` | `apps/api/src/modules/sales/saleSaveChecks.ts:193-211` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | The same text, shown at Save instead of when leaving the cell. |
| SAL-138 | Enter on amount 0 stays in the amount | `TR_SALE.cs:7011-7029` | `apps/web/components/SaleUpiGrid.tsx:89` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid` | - |
| SAL-139 | Enter on an amount opens the next UPI row | `TR_SALE.cs:7014-7026` | `apps/web/components/SaleUpiGrid.tsx:90` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid` | - |
| SAL-140 | Enter on a blank AcCode closes the grid and returns to the totals | `TR_SALE.cs:6902-6912` | `apps/web/components/SaleUpiGrid.tsx:82` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid` | The cursor goes to Cash, the other half of the "Upi / Cash" row. |
| SAL-141 | Ctrl+D removes a UPI row after the question | `TR_SALE.cs:6836-6849` | `apps/web/components/SaleAdjustmentGrids.tsx:193` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-142 | "Please Save This Voucher Then Effect...." after Ctrl+D on UPI | `TR_SALE.cs:6851` | `apps/web/components/SaleUpiGrid.tsx:96` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-143 | Arrow keys in the UPI grid | `TR_SALE.cs:6855-6892` | `apps/web/lib/rowGridKeys.ts:61` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid` | - |
| SAL-144 | Length limits in the UPI grid (AcCode 10, name 50, type and id 25, amount 10) | `TR_SALE.cs:6734-6752` | `apps/web/components/SaleUpiGrid.tsx:21` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.upi-grid` | - |

## Grids: credit note

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-145 | Credit note rows with number and amount | `TR_SALE.cs:6321-6327` | `apps/web/components/SaleAdjustmentGrids.tsx:52` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-146 | Number help: this customer's sales returns with an open balance | `TR_SALE.cs:6529-6559` | `apps/api/src/modules/sales/saleCreditNotes.ts:96`, `apps/web/components/SaleAdjustmentGrids.tsx:59` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | A return book without a type offers its notes to every sale book (desktop-adaptations.md, WP-FX4). |
| SAL-147 | A known number fills the open amount | `TR_SALE.cs:6564-6583` | `apps/web/lib/saleResidual.ts:47` | SAME | `apps/web/test/saleRowRules.test.ts`, `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-148 | The note's year, book, location and account are stored with the bill | `TR_SALE.cs:6552-6556`, `TR_SALE.cs:6565-6581` | `apps/api/src/modules/sales/saleCreditNotes.ts:180` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | The server writes the key of the return it found. Rows saved earlier with a blank key count as used by number, location and party, and get their key at the next edit. |
| SAL-149 | "Cant Insert Mor Then CreditNot Value ..." | `TR_SALE.cs:6587-6594` | `apps/api/src/modules/sales/saleSaveChecks.ts:193-193` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | Same text, shown at Save. |
| SAL-150 | F1 on the number opens a new Sales Return or Credit Note | `TR_SALE.cs:6469-6506` | `apps/web/components/SaleAdjustmentGrids.tsx:57` | MISSING | - | Recorded in desktop-adaptations.md (G201) as "Not done", not as a decision. |
| SAL-151 | Enter on the amount opens the next row | `TR_SALE.cs:6596-6614` | `apps/web/components/SaleAdjustmentGrids.tsx:42` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows` | - |
| SAL-152 | Enter on a blank number closes the grid and returns to the totals | `TR_SALE.cs:6514-6523` | `apps/web/components/SaleAdjustmentGrids.tsx:39` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows` | - |
| SAL-153 | Arrow keys and length limits (8 and 10) in the credit note grid | `TR_SALE.cs:6381-6390`, `TR_SALE.cs:6442-6467` | `apps/web/lib/rowGridKeys.ts:61` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows` | The number is picked from the list, so it needs no length limit; the amount has 10. |
| SAL-154 | Credit note total goes to the bill | `TR_SALE.cs:6410-6414` | `apps/web/components/SaleResidualPanel.tsx:40` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |

## Grids: order advance

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-155 | Order rows with number and amount | `TR_SALE.cs:7058-7064` | `apps/web/components/SaleAdjustmentGrids.tsx:181` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-156 | Number help lists orders with an open advance | `TR_SALE.cs:7225-7241` | `apps/web/components/SaleOrderAdvanceField.tsx:29-55` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | In the "Ord No (advance)" box above the table; the table's own number cell has no help. |
| SAL-157 | Amount = advance less what was used | `TR_SALE.cs:7273-7292` | `apps/web/components/SaleOrderAdvanceField.tsx:37-42` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-158 | Second and later orders get the same help and amount | `TR_SALE.cs:7225-7292` | `apps/web/components/SaleAdjustmentGrids.tsx:140` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows`, `apps/web/test/saleSettlementRules.test.ts` | - |
| SAL-159 | "Duplicate Order No" | `TR_SALE.cs:7250-7258` | `apps/web/components/SaleAdjustmentGrids.tsx:122`, `apps/web/lib/saleResidual.ts:141-150` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `apps/api/test/saleResiduals.test.ts` | - |
| SAL-160 | More than the open advance: "Cant Insert Mor Then Order Value ..." | `TR_SALE.cs:7295-7303` | `apps/api/src/modules/sales/saleResiduals.ts:219-263` | WEB-CHANGE | - | Owner decision 3B (order advance confirmation, `orchestration/lite-finish/WP-T5.md` G16): the web asks for a confirmation, written to the audit trail, instead of refusing. |
| SAL-161 | An order of another customer | `TR_SALE.cs:7229` | `apps/api/src/modules/sales/saleResiduals.ts:246-247` | WEB-CHANGE | - | The desktop lists every party's orders. Owner decision 3B (`orchestration/lite-finish/WP-T5.md` G16): the web asks for a confirmation. |
| SAL-162 | Enter opens the next row, blank number returns to the totals | `TR_SALE.cs:7211-7219`, `TR_SALE.cs:7311-7323` | `apps/web/components/SaleAdjustmentGrids.tsx:166` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows` | - |
| SAL-163 | Arrow keys and length limits (8 and 10) in the order grid | `TR_SALE.cs:7118-7127`, `TR_SALE.cs:7178-7203` | `apps/web/lib/rowGridKeys.ts:61` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.order-rows` | - |
| SAL-164 | Order advance total goes to the bill | `TR_SALE.cs:7141-7151` | `apps/web/components/SaleResidualPanel.tsx:41` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |

## Grids: old gold and silver

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-165 | Old gold on a T book through the linked purchase | `TR_SALE.cs:7336-7421` | `apps/web/app/(app)/txn/sales/page.tsx:1196-1198` | WEB-CHANGE | - | Owner decision 2B and desktop-adaptations.md (Several linked old-gold purchases). The rows below are the in-bill grid of a book that is not T (Estimate 032). |
| SAL-166 | ItCode cell with item lookup and help | `TR_SALE.cs:7565-7591` | `apps/web/components/SaleOldGoldGrid.tsx:170` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-167 | ItName of the old metal | `TR_SALE.cs:7593` | `apps/web/lib/saleOldGold.ts:108` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-168 | Item type of the old metal from the item | `TR_SALE.cs:7594` | `apps/web/lib/saleOldGold.ts:110` | SAME | `apps/web/test/saleOldGold.test.ts` | - |
| SAL-169 | Pcs, GrWt, Touch, Rate cells | `TR_SALE.cs:7720-7742` | `apps/web/components/SaleOldGoldGrid.tsx:37-41` | NOT-PROVEN | - | - |
| SAL-170 | LsWt cell | `TR_SALE.cs:7364-7366`, `TR_SALE.cs:7827-7831` | `apps/web/components/SaleOldGoldGrid.tsx:39` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-171 | NetWt = GrWt - LsWt | `TR_SALE.cs:7821-7831` | `apps/web/lib/saleOldGold.ts:75` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid`, `apps/web/test/saleOldGold.test.ts` | - |
| SAL-172 | Fine shown in the row | `TR_SALE.cs:7374-7375`, `TR_SALE.cs:7833-7839` | `apps/web/components/SaleOldGoldGrid.tsx:169` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-173 | Fine = NetWt x Touch / 100, else NetWt | `TR_SALE.cs:7833-7839` | `packages/core/src/oldGold.ts:64-69` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-174 | Con% and ConWt hidden in the installer | `TR_SALE.cs:7403-7412` | `apps/web/components/SaleOldGoldGrid.tsx:75` | NOT-PROVEN | - | Shown only for a stored row that has them. |
| SAL-175 | ConWt from Con% above 100 | `TR_SALE.cs:7843-7851` | `packages/core/src/oldGold.ts:89` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-176 | ConWt from Con% up to 100 | `TR_SALE.cs:7866-7874` | `packages/core/src/oldGold.ts:90` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-177 | Rate type starts as F | `TR_SALE.cs:7429` | `apps/web/lib/saleOldGold.ts:42` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-178 | "Please Slelect Rate type = N - Net Wise Or F - Fine Wise" | `TR_SALE.cs:7596-7600` | `apps/web/components/SaleOldGoldGrid.tsx:214` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-179 | Amount = NetWt x Rate for N, Fine x Rate for F, whole rupees | `TR_SALE.cs:7885-7893` | `packages/core/src/oldGold.ts:94-109` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-180 | F1 on an empty Rate fills the day rate / 10 | `TR_SALE.cs:7485-7504` | `apps/web/components/SaleOldGoldGrid.tsx:106`, `apps/api/src/modules/sales/saleItemPick.ts:73` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid`, `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts SAL-091` | - |
| SAL-181 | Typed NetAmt on a row without a rate gives the rate | `TR_SALE.cs:7799-7810`, `TR_SALE.cs:7896-7906` | `apps/web/lib/saleResidual.ts:213-233` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-182 | Typed NetAmt on a row that has a rate changes the rate | `TR_SALE.cs:7799-7810`, `TR_SALE.cs:7896-7906` | `apps/web/lib/saleOldGold.ts:88`, `packages/core/src/oldGold.ts:133` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid`, `apps/web/test/saleOldGold.test.ts` | A request whose rate is the one its amount gives keeps the amount. |
| SAL-183 | OG with rate type N: touch from the day's gold rate | `TR_SALE.cs:7909-7913` | `apps/web/lib/saleResidual.ts:221-232` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-184 | OS with rate type N: touch from the day's silver rate | `TR_SALE.cs:7915-7917` | `apps/web/lib/saleResidual.ts:221-232` | SAME | `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-185 | Today's fine gold rate / 10 and silver rate / 1000 | `TR_SALE.cs:20598`, `TR_SALE.cs:20619` | `apps/web/components/SaleResidualPanel.tsx:96-114` | SAME | `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-186 | Which rate row is read: latest on or before the bill date, SR_NO 1 | `TR_SALE.cs:20601-20606` | `apps/api/src/modules/masters/rate.ts:31-34` | NOT-PROVEN | - | The web reads the latest row of one metal group with the highest SR_NO. The result is the same only when every row of the day holds the same fine rates. |
| SAL-187 | Ctrl+D asks, clears the row, "Record Is Deleted...." | `TR_SALE.cs:7467-7481` | `apps/web/components/SaleOldGoldGrid.tsx:101` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-188 | Enter walk and new row after NetAmt | `TR_SALE.cs:7603-7644` | `apps/web/components/SaleOldGoldGrid.tsx:153` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-189 | Enter on a blank ItCode returns to the totals | `TR_SALE.cs:7555-7563` | `apps/web/components/SaleOldGoldGrid.tsx:151` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | To Cash; the desktop goes to Scheme, which on the web is in the fields panel. |
| SAL-190 | Arrow keys and length limits in the old gold grid | `TR_SALE.cs:7512-7545`, `TR_SALE.cs:7709-7742` | `apps/web/components/SaleOldGoldGrid.tsx:145` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.old-gold-grid` | - |
| SAL-191 | Old gold total goes to the bill | `TR_SALE.cs:7929` | `apps/web/lib/saleOldGold.ts:115`, `apps/web/app/(app)/txn/sales/page.tsx:1229` | SAME | `apps/api/test/salesInvoiceResiduals.db.test.ts` | - |

## Calculation: item row

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-192 | GrWt change: NetWt = GrWt - LsWt | `TR_SALE.cs:10311-10330` | `apps/web/components/SaleItemsGrid.tsx:562-570`, `apps/web/app/(app)/txn/sales/page.tsx:300-314` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-193 | GrWt change: KrNwt = GrWt - stone weight for the karigar | `TR_SALE.cs:10334` | `apps/api/src/modules/sales/sales.ts:1198-1201` | NOT-PROVEN | - | The web works it out at Save. After a stone edit the cell keeps the value of that moment, so a later GrWt change is not followed. |
| SAL-194 | LsWt change: NetWt = GrWt - LsWt | `TR_SALE.cs:10376-10394` | `apps/web/components/SaleItemsGrid.tsx:562-570` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-195 | NetWt typed: LsWt = GrWt - NetWt | `TR_SALE.cs:10541-10568` | `apps/web/lib/saleLineEdit.ts:51` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.item-amount-lswt-totals`, `apps/web/test/saleLineEdit.test.ts` | - |
| SAL-196 | Fine = NetWt on Lite, where touch and wastage are hidden | `TR_SALE.cs:10576-10587` | `apps/api/src/modules/sales/saleLiteMrp.ts:40-104` | SAME | `apps/api/test/saleLiteMrp.routes.db.test.ts` | - |
| SAL-197 | ItAmt = NetWt x rate, whole rupees half to even | `TR_SALE.cs:10759-10799` | `packages/core/src/saleLine.ts:93-146` | SAME | `packages/core/test/saleLine.test.ts`, `packages/core/test/saleAmount.test.ts` | - |
| SAL-198 | ItAmt by RtWith G or F | `TR_SALE.cs:10654-10755`, `TR_SALE.cs:10788-10799` | `packages/core/src/saleLine.ts:102-115` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-199 | ItAmt for rate type K (per kg) and 1 (per 10 g) | `TR_SALE.cs:10803-10807` | `packages/core/src/saleLine.ts:111-112` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-200 | ItAmt for rate type P (per piece) | `TR_SALE.cs:10811` | `packages/core/src/saleLine.ts:101` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-201 | A weight, pieces or rate change prices the row again and drops a typed amount | `TR_SALE.cs:10318`, `TR_SALE.cs:10548`, `TR_SALE.cs:10680`, `TR_SALE.cs:10759-10766` | `packages/core/src/saleLine.ts:223-226` | SAME | `packages/core/test/saleLine.test.ts` | - |
| SAL-202 | Typed ItAmt gives ItRate = ItAmt / weight | `TR_SALE.cs:10819-10874`, `TR_SALE.cs:12982-12986` | `packages/core/src/saleItemRate.ts:13` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.item-amount-lswt-totals`, `apps/web/test/saleLineEdit.test.ts` | With a ghat weight the rate is amount / (NetWt + GhtWt); the desktop adds the grams to the rate, see desktop-adaptations.md. |
| SAL-203 | LbrAmt for LType G = GrWt x rate | `TR_SALE.cs:10983` | `packages/core/src/saleLine.ts:131-132` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-204 | LbrAmt for LType N = (NetWt + ghat) x rate | `TR_SALE.cs:10991-11002` | `packages/core/src/saleLine.ts:127-128` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-205 | LbrAmt for LType K = net x rate / 1000 | `TR_SALE.cs:10987` | `packages/core/src/saleLine.ts:129-130` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-206 | LbrAmt for LType P = pieces x rate | `TR_SALE.cs:11006` | `packages/core/src/saleLine.ts:125-126` | SAME | `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-207 | LbrAmt for a blank or other LType = (net + ghat) x rate | `TR_SALE.cs:10979` | `packages/core/src/saleLine.ts:133-134` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-208 | LType change prices the labour again | `TR_SALE.cs:10930-10948` | `apps/web/app/(app)/txn/sales/page.tsx:292-299` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-209 | LbrAmt typed on a row without LbrRate stays | `TR_SALE.cs:10952`, `TR_SALE.cs:11018` | `apps/web/lib/lineRecalc.ts:303-323`, `apps/web/lib/lineRecalc.ts:408-409` | SAME | `apps/web/test/saleLabourBasis.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-210 | LbrAmt typed on a row with LbrRate stays | `TR_SALE.cs:10952-11018` | `apps/web/lib/saleLineTotals.ts:188` | SAME | `apps/web/test/saleRowRules.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | - |
| SAL-211 | A saved LbrAmt that differs from rate x weight stays on reopen | `TR_SALE.cs:14396-14400`, `TR_SALE.cs:10952` | `apps/web/lib/saleLineTotals.ts:175`, `apps/web/lib/lineRecalc.ts:391` | SAME | `apps/web/test/saleRowRules.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | A stored 0 beside a rate stays 0 too. |
| SAL-212 | OthAmt is part of the row total | `TR_SALE.cs:11409-11427` | `apps/web/app/(app)/txn/sales/page.tsx:406-430` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-213 | TotAmt = LbrAmt + OthAmt + ItAmt | `TR_SALE.cs:11409-11427` | `packages/core/src/saleLine.ts:402-405` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-214 | NetAmt = TotAmt without a Tax% | `TR_SALE.cs:11431-11438` | `packages/core/src/saleLine.ts:406` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-215 | Tax% takes the tax out of TotAmt; labour takes the difference | `TR_SALE.cs:11442-11482`, `TR_SALE.cs:11640-11677` | `packages/core/src/saleLine.ts:407-439` | SAME | `packages/core/test/saleLineTotals.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-216 | Typed TotAmt puts the difference in LbrAmt and LbrRate | `TR_SALE.cs:11167-11253` | `packages/core/src/saleLine.ts:350-400` | SAME | `packages/core/test/saleLineTotals.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-217 | Typed TotAmt on a row without labour changes ItAmt and ItRate | `TR_SALE.cs:11257-11400` | `packages/core/src/saleLine.ts:363-386` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-218 | Typed NetAmt stands only on a taxed row | `TR_SALE.cs:9329-9450`, `TR_SALE.cs:11431-11438` | `packages/core/src/saleLine.ts:443-445` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-219 | A tag with MRP bills the MRP as labour on Lite | `TR_SALE.cs:11110-11163`, `TR_SALE.cs:11167-11253` | `apps/api/src/modules/sales/saleLiteMrp.ts:40-104` | SAME | `apps/api/test/saleLiteMrp.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | On a company that shows the Mrp cell the row is billed at the Mrp itself, with rate, item amount and labour blank (`apps/api/test/saleLiteMrp.routes.db.test.ts`). |
| SAL-220 | Every change updates the bill totals | `TR_SALE.cs:11739` | `apps/web/app/(app)/txn/sales/page.tsx:395-434` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-221 | Row change recalculates the row | `TR_SALE.cs:16649` | `apps/web/app/(app)/txn/sales/page.tsx:395-434` | NOT-PROVEN | - | The web calculates on every key. |

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-400 | Open the form from the menu (book family SALES) | TR_SALE.cs:13073-13836 | apps/web/app/(app)/txn/sales/page.tsx:937-953 | SAME | apps/web/test/features/modules/salesInvoice.mjs entry.defaults | The web offers only SALES books. |
| SAL-401 | View, add, edit, delete and print rights read at open | TR_SALE.cs:13160-13167 | apps/api/src/routes/saleVoucher.ts:299-328 | SAME | apps/web/test/features/modules/salesInvoice.mjs rights.clerk-cannot-delete, rights.print-needs-frm-print | Refused by the server on each call. |
| SAL-402 | First focus on Voucher No | TR_SALE.cs:14066-14069 | apps/web/app/(app)/txn/sales/page.tsx:918-927 | SAME | apps/web/test/features/modules/voucherShell.mjs initial-focus-1366 | - |
| SAL-403 | Voucher No shows the next number of the book | TR_SALE.cs:14044-14055 | apps/web/app/(app)/txn/sales/page.tsx:683-687 | SAME | apps/web/test/features/modules/salesInvoiceWpT3.mjs next-voucher-number | - |
| SAL-404 | Voucher No is locked until a double click | TR_SALE.cs:16832-16834 | apps/web/app/(app)/txn/sales/page.tsx:919-926 | DIFFERENT | - | The web box can always be typed in; the server still gives the real number, so only the feel differs. Looks. |
| SAL-405 | Voucher No Enter opens the bill | TR_SALE.cs:16866-16868 | apps/web/lib/voucherNumberKeys.ts:33-40 | SAME | apps/web/test/features/modules/salesInvoice.mjs keyboard.voucher-number-keys | - |
| SAL-406 | Voucher No Enter on a number that does not exist starts a new bill on the date | TR_SALE.cs:14681-14684 | apps/web/app/(app)/txn/sales/page.tsx:692-694 | NOT-PROVEN | - | The hook has the new-bill path; no test opened covers a missing number on Sales. |
| SAL-407 | Voucher No F1 opens the bill list | TR_SALE.cs:16525-16559 | apps/web/app/(app)/txn/sales/page.tsx:1427-1436 | SAME | apps/web/test/features/modules/salesInvoice.mjs keyboard.voucher-number-keys | Only the key; the list columns are the next row. |
| SAL-408 | Bill list columns: No, Date, Ref, Party, Desc, Ref By, User, Bill Amt | TR_SALE.cs:16525-16559 | apps/web/components/VoucherList.tsx:60-135 | DIFFERENT | - | The web list shows only No, Date, Party and Total. Ref, description, employee and user are missing. |
| SAL-409 | Bill list holds every bill of the book and year | TR_SALE.cs:16525-16559 | apps/api/src/modules/vouchers/list.ts:95-160 | DIFFERENT | - | The web list is the recent bills only, with no search in it, so an old bill cannot be found by party there. |
| SAL-410 | Voucher No Up and Down walk the bills | TR_SALE.cs:16937-16994 | apps/web/lib/voucherNumberKeys.ts:27-34 | SAME | apps/web/test/features/modules/salesInvoice.mjs keyboard.voucher-number-keys | The web walks past any gap; the desktop gives up after 10 empty numbers. |
| SAL-411 | Buttons < and > beside the number | TR_SALE.cs:16937-16994 | apps/web/app/(app)/txn/sales/page.tsx:898-914 | MISSING | - | The shared bar has the two steps but Sales does not pass them, so they are not drawn. Only the arrow keys work. |
| SAL-412 | Message "Last Record..." past the last bill | TR_SALE.cs:16966-16994 | apps/web/app/(app)/txn/sales/page.tsx:931 | NOT-PROVEN | - | The key hook prints a note; the text on Sales was not seen in a test. |
| SAL-413 | Voucher No Ctrl+V lists bills whose party name differs from the master | TR_SALE.cs:16870-16898 | - | MISSING | - | No such list on the web. A checking aid only. |
| SAL-414 | Hidden serial number shown by a double click on the book name | TR_SALE.cs:17721-17724 | - | MISSING | - | The number is stored but the web never shows it. Looks. |
| SAL-415 | Date opens as today | TR_SALE.cs:13840-13850 | apps/web/app/(app)/txn/sales/page.tsx:526 | SAME | apps/web/test/features/modules/salesInvoice.mjs entry.defaults | - |
| SAL-416 | Date Enter checks the date and moves on | TR_SALE.cs:16924-16932 | apps/web/components/VoucherChrome.tsx:195-215 | SAME | apps/web/test/features/modules/voucherShell.mjs date-enter.from-voucher-no | The web goes on to Ref No. |
| SAL-417 | Date must be inside the year at Enter | TR_SALE.cs:16924-16929 | apps/web/components/VoucherChrome.tsx:195-215 | NOT-PROVEN | - | The shared date box holds the year rule; the test opened checks the save, not the box on Sales. |
| SAL-418 | Date Enter reads the day's fine rates | TR_SALE.cs:16929-16932 | apps/web/components/SaleResidualPanel.tsx:96-114 | NOT-PROVEN | - | The web reads the rates when the date changes. |
| SAL-419 | Date F1 on a saved bill opens User Request | TR_SALE.cs:16916-16922 | - | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "User request from the order date (U14)": Lite cannot save a request, so F1 does nothing. |
| SAL-420 | Day name beside the date | TR_SALE.cs:14088 | apps/web/components/VoucherChrome.tsx:195-215 | NOT-PROVEN | - | No test on Sales. |
| SAL-421 | Time box beside the date | TR_SALE.cs:14089 | apps/web/app/(app)/txn/sales/page.tsx:898-914 | MISSING | - | Sales does not turn on the time box of the shared bar. The time is stored but never shown. Looks. |
| SAL-422 | Ref No (BILL_NO), blank until typed | TR_SALE.cs:15029 | apps/web/app/(app)/txn/sales/page.tsx:904-905 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns | - |
| SAL-423 | Party opens as the cash party 00045 | TR_SALE.cs:13986-13988 | apps/web/app/(app)/txn/sales/page.tsx:529 | DIFFERENT | - | Desktop's cash party is account 00045 (`TR_SALE.cs:13988`, `TR_WH_SALE.cs:14639-14641`). A company made on the web has WALKIN instead; an imported one is mapped to it. No technical need for other codes; changing them in companies with data is the risk. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "Wh Sales Party" and WP-T3F: WALKIN holds the role of 00045. |
| SAL-424 | Party code Enter takes an exact code | TR_SALE.cs:17465-17473 | apps/web/app/(app)/txn/sales/page.tsx:964-1004 | SAME | apps/web/test/features/modules/salesInvoice.mjs lookup.code-enter-at-once | - |
| SAL-425 | Party Enter on a blank or unknown code opens the party help | TR_SALE.cs:17475-17535 | apps/web/app/(app)/txn/sales/page.tsx:964-1004 | SAME | apps/web/test/features/modules/salesInvoice.mjs lookup.blank-party-opens-help, lookup.unknown-party-opens-help | - |
| SAL-426 | F1 inside the party help makes a new account | TR_SALE.cs:17508-17512 | apps/web/app/(app)/txn/sales/page.tsx:964-1004 | NOT-PROVEN | - | The shared picker can make an account; no Sales test opened covers it. |
| SAL-427 | Party F1 on a new bill opens the mobile-entry import list (book 033) | TR_SALE.cs:17190-17462 | - | MISSING | - | On the web F1 opens the party help. The import of bills typed in the phone app is absent. |
| SAL-428 | Party pick fills name, address, city and mobile | TR_SALE.cs:17535-17556 | apps/web/app/(app)/txn/sales/page.tsx:988-1001 | NOT-PROVEN | - | No test opened asserts all five boxes after a pick. |
| SAL-429 | Party pick sets local or inter-state tax | TR_SALE.cs:17535-17556 | apps/web/app/(app)/txn/sales/page.tsx:1002 | SAME | apps/web/test/features/modules/salesInvoice.mjs create.interstate-igst | - |
| SAL-430 | Party pick fills Cr Days from the account | TR_SALE.cs:17553 | `apps/web/app/(app)/txn/sales/page.tsx:999` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.os-party-tax` | - |
| SAL-431 | Party pick reads the party's TCS sales so far | TR_SALE.cs:17556-17566 | apps/web/app/(app)/txn/sales/page.tsx:971-1003 | MISSING | - | Needed for the automatic TCS, which is also missing (see Calculation). |
| SAL-432 | Opening balance label of the party | TR_SALE.cs:17569-17590 | apps/web/app/(app)/txn/sales/page.tsx:895 | DIFFERENT | - | Desktop shows the opening balance in one small label (`TR_SALE.cs:17569-17590`), and Party Opening shows none. Web adds a banner line under the party. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "Party balance banner". |
| SAL-433 | Closing balance label that moves as the bill is typed | TR_SALE.cs:19178-19209 | apps/web/app/(app)/txn/sales/page.tsx:895 | MISSING | - | The banner shows the ledger balance only. The balance after this bill is not shown while typing. |
| SAL-434 | Opening balance on a reopened bill is before that bill | TR_SALE.cs:14274-14327 | apps/web/components/PartyBalance.tsx:24-76 | DIFFERENT | - | The web banner shows today's balance with the bill already in it. |
| SAL-435 | After the party the cursor goes to the first Tag cell | TR_SALE.cs:17606-17614 | apps/web/app/(app)/txn/sales/page.tsx:975-987 | SAME | apps/web/test/features/modules/salesInvoiceWpT3.mjs party-enter-and-delete | - |
| SAL-436 | Cash parties 00045, 00040, 00100 go to the name first | TR_SALE.cs:17606-17610 | apps/web/app/(app)/txn/sales/page.tsx:979-981 | SAME | apps/web/test/features/modules/salesInvoiceWpT3f.mjs walk-in-new-address | - |
| SAL-437 | Customer name typed freely for a cash party | TR_SALE.cs:19235-19245 | apps/web/app/(app)/txn/sales/page.tsx:1012-1028 | SAME | apps/web/test/features/modules/salesInvoiceWpT3f.mjs walk-in-new-address | - |
| SAL-438 | Customer name is locked for a normal party | TR_SALE.cs:19235-19245 | apps/web/app/(app)/txn/sales/page.tsx:1014-1027 | DIFFERENT | - | The web lets the name of a ledger party be typed over on the bill. Print name then differs from the master. |
| SAL-439 | Name Enter asks "Creat New Addres ?" | TR_SALE.cs:19299-19362 | apps/web/app/(app)/txn/sales/page.tsx:1020-1026 | SAME | apps/web/test/features/modules/salesInvoiceWpT3f.mjs walk-in-new-address | - |
| SAL-440 | Mobile number typed in the name box finds the party | TR_SALE.cs:19249-19296 | apps/web/app/(app)/txn/sales/page.tsx:1030 | SAME | apps/web/test/features/modules/salesInvoiceWpT3f.mjs party-name-help-and-mobile-search | - |
| SAL-441 | Approval number "A" help | TR_SALE.cs:20327-20352 | apps/web/app/(app)/txn/sales/page.tsx:1006-1011 | SAME | apps/api/test/wpT3SaleChecks.routes.db.test.ts approval import at line 600 | - |
| SAL-442 | Approval number import fills party and rows | TR_SALE.cs:19434-20321 | apps/web/components/SaleApprovalImport.tsx:95-127 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs source.approval-no-import | - |
| SAL-443 | Employee opens as 001 | TR_SALE.cs:13949-13955 | apps/web/app/(app)/txn/sales/page.tsx:548 | SAME | apps/web/test/features/modules/salesInvoice.mjs entry.defaults | - |
| SAL-444 | Employee Enter with a wrong or blank code opens the help | TR_SALE.cs:17648-17689 | apps/web/app/(app)/txn/sales/page.tsx:1123-1129 | NOT-PROVEN | - | The box is marked required; the Sales walk on a wrong code was not seen in a test. |
| SAL-445 | After Employee the cursor goes to Bank Name | TR_SALE.cs:17648-17689 | apps/web/app/(app)/txn/sales/page.tsx:1120-1130 | DIFFERENT | - | On the web Bank Name is inside a closed panel, so the end-of-bill key walk stops at Employee. |
| SAL-446 | Cr Days box | TR_SALE.cs:20357-20362 | apps/web/app/(app)/txn/sales/page.tsx:1112-1119 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns (CR_DAYS) | - |
| SAL-447 | Bank Name box | TR_SALE.cs:15101 | apps/web/app/(app)/txn/sales/page.tsx:1145 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns (BANK_NAME) | - |
| SAL-448 | Description box is saved | TR_SALE.cs:15148 | apps/web/app/(app)/txn/sales/page.tsx:1155 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns (VCH_DESC) | - |
| SAL-449 | Description Enter goes to Save | TR_SALE.cs:17693-17716 | apps/web/app/(app)/txn/sales/page.tsx:1159-1162 | NOT-PROVEN | - | A plain web box; Enter submits the form in a browser but no test was seen. |
| SAL-450 | Description, Bank Name and address are always in view | TR_SALE.cs:4780-6274 | apps/web/app/(app)/txn/sales/page.tsx:1134-1186 | DIFFERENT | - | Desktop shows bank name, description and address in their own places and panels (`TR_SALE.cs:4780-6274`). Web puts them in one panel, "Settlement and invoice fields". ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, layout U02: the panel "Settlement and invoice fields". |
| SAL-451 | PAN box appears after the PAN refusal and saves to the party | TR_SALE.cs:20367-20378 | - | MISSING | - | The user must leave the bill, open Party master, add the PAN and come back. |
| SAL-452 | Print file box with the book's files | TR_SALE.cs:13780-13817 | apps/web/components/SaleResidualPanel.tsx:162-171 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs entry.print-file-list-and-default | - |
| SAL-453 | Set makes the chosen print file the default | TR_SALE.cs:20382-20390 | apps/web/components/SaleResidualPanel.tsx:173-183 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts Set at line 875 | - |
| SAL-454 | Double click on the form adds a new print file name | TR_SALE.cs:20393-20416 | - | MISSING | - | A new report file has no meaning until the web has a template for it. Looks. |
| SAL-455 | HuId Prn tick | TR_SALE.cs:16296-16304 | apps/web/components/SaleResidualPanel.tsx:184-192 | SAME | apps/api/test/saleResiduals.test.ts template choice at line 15 | - |
| SAL-456 | Picture click opens it large | TR_SALE.cs:16998-17013 | - | MISSING | - | The Sales page shows no picture at all (SAL-101). Looks. |
| SAL-457 | Letters turn to capitals as typed | TR_SALE.cs:14703-14714 | apps/web/app/(app)/txn/sales/page.tsx:1014-1027 | DIFFERENT | - | The web keeps small letters, so the same name can be stored in two forms. |
| SAL-458 | Apostrophe cannot be typed | TR_SALE.cs:14712-14714 | apps/web/app/(app)/txn/sales/page.tsx:1014-1027 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The web takes it safely. This is a better result; no change needed. |
| SAL-459 | Text of a box is selected on arrow keys | TR_SALE.cs:20717-20777 | apps/web/app/(app)/txn/sales/page.tsx:1056-1131 | NOT-PROVEN | - | No test found for the totals boxes. |
| SAL-460 | Extra box Hallmark chg | TR_SALE.cs:15131-15134 | apps/web/app/(app)/txn/sales/page.tsx:1092-1095 | DIFFERENT | - | Desktop Sales always stores 0. The web adds the charge to the bill, a function the desktop screen does not have. |
| SAL-461 | Extra boxes TDS Code, TDS %, Card Commission and Point Value | TR_SALE.cs:15049-15054 | apps/web/app/(app)/txn/sales/page.tsx:1138-1174 | DIFFERENT | - | In Lite the desktop hides or ignores these. The web shows them in the panel. Looks. |
| SAL-462 | Extra panel Posting accounts and flags | TR_SALE.cs:4780-6274 | apps/web/app/(app)/txn/sales/page.tsx:1299-1308 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, layout U02: a web-only panel behind a toggle. |
| SAL-463 | Inter-state can be changed by hand | TR_SALE.cs:15109-15122 | `apps/web/app/(app)/txn/sales/page.tsx:1044` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.os-party-tax` | The box shows the party's split and cannot be changed. |
| SAL-464 | Save button caption | TR_SALE.cs:4877-4936 | apps/web/app/(app)/txn/sales/page.tsx:906-908 | DIFFERENT | - | Desktop button: Save, always. Web: Update Invoice on an opened bill. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "One Save (U102)". |
| SAL-465 | Buttons Print, Save, Cancel, Delete, Exit with Alt keys | TR_SALE.cs:4877-4936 | apps/web/app/(app)/txn/sales/page.tsx:898-914 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Action bar". |
| SAL-466 | Cancel clears to a new bill | TR_SALE.cs:16438-16443 | apps/web/app/(app)/txn/sales/page.tsx:909 | SAME | apps/web/test/features/modules/salesInvoice.mjs edit.unchanged-save-no-op | The case presses Cancel and starts again from an empty bill. |
| SAL-467 | Exit closes the form | TR_SALE.cs:17025-17035 | apps/web/app/(app)/txn/sales/page.tsx:909 | SAME | apps/web/test/features/modules/voucherShell.mjs alt-mnemonic-exit | - |
| SAL-468 | Coming back to an open form refreshes the linked entry | TR_SALE.cs:16446-16521 | apps/web/app/(app)/txn/sales/page.tsx:468-476 | NOT-PROVEN | - | The old gold purchase is a dialog on the web, so no return step exists. |

## Totals grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-469 | Old Gold and Old Silver rows on a T book open the purchase entry | TR_SALE.cs:18756-18834 | apps/web/app/(app)/txn/sales/page.tsx:470-476 | WEB-CHANGE | - | Recorded as owner decision 2B: the linked URD purchase dialog. |
| SAL-470 | Old Gold row on a non-tax book opens the old metal grid | TR_SALE.cs:18838-18842 | apps/web/app/(app)/txn/sales/page.tsx:1196-1198 | SAME | apps/web/test/features/modules/salesInvoiceLinkedOld.mjs non-t-book-keeps-exchange-grid | - |
| SAL-471 | Order advance row opens the order grid | TR_SALE.cs:18660-18677 | apps/web/components/SaleResidualPanel.tsx:91-92 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs field.order-advance-route | - |
| SAL-472 | Credit note cell F1 opens the credit note grid | TR_SALE.cs:18329-18337 | apps/web/components/SaleAdjustmentGrids.tsx:52 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs field.credit-note-route | The grid is always in view on the web, so F1 is not needed. |
| SAL-473 | UPI cell F1 opens the UPI grid | TR_SALE.cs:18319-18327 | apps/web/components/SaleResidualPanel.tsx:69-71 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs tender.upi-total-is-sum-of-rows | The grid is always in view on the web. |
| SAL-474 | Card amount Enter opens the card account help | TR_SALE.cs:18700-18755 | apps/web/components/SaleSettlementAmount.tsx:45-52 | SAME | apps/web/test/features/modules/salesInvoiceWpT3.mjs card-account-help | - |
| SAL-475 | Cheque amount Enter opens the bank account help | TR_SALE.cs:18678-18699 | apps/web/components/SaleSettlementAmount.tsx:45-52 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Card / cheque account (U210)". |
| SAL-476 | Account list of card and cheque by group | TR_SALE.cs:18383-18423 | apps/web/components/SaleSettlementAmount.tsx:57-72 | SAME | apps/api/test/wpT3SaleChecks.routes.db.test.ts account help at line 361 | - |
| SAL-477 | Scheme amount Enter opens the scheme account help (group 04) | TR_SALE.cs:18857-18871 | `apps/web/app/(app)/txn/sales/page.tsx:1165` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.os-party-tax` | - |
| SAL-478 | Tax name help | TR_SALE.cs:18425-18487 | apps/web/app/(app)/txn/sales/page.tsx:1039 | SAME | apps/web/test/features/modules/salesInvoice.mjs tax.second-master-same-rate | - |
| SAL-479 | Blank tax on a non-tax book becomes TAX FREE, 0, code 00 | TR_SALE.cs:18475-18480 | `apps/web/lib/saleTax.ts:80` | SAME | `apps/web/test/saleSettlementRules.test.ts` | Only when the company has the 00 master. |
| SAL-480 | TCS name help (codes 20 and 00) | TR_SALE.cs:18489-18553 | apps/web/app/(app)/txn/sales/page.tsx:1140 | MISSING | - | The web has a plain TCS Code box and a separate TCS % box with no list. A code can be left out or mistyped. |
| SAL-481 | Cheque No cell | TR_SALE.cs:18004-18010 | apps/web/app/(app)/txn/sales/page.tsx:1144 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns (CHQ_NO) | - |
| SAL-482 | Enter walk down the totals rows | TR_SALE.cs:18629-18659 | apps/web/app/(app)/txn/sales/page.tsx:1056-1131 | DIFFERENT | - | The desktop goes Cheque, Card, Order, Old Gold, Old Silver, Scheme, Cash, Cash Paid, Kasar. The web order is Cash, Card, UPI, Cheque, then others, and four of them sit in a closed panel. |
| SAL-483 | Kasar Enter goes to Employee | TR_SALE.cs:18850-18856 | apps/web/app/(app)/txn/sales/page.tsx:1100-1103 | NOT-PROVEN | - | No test found. |
| SAL-484 | Arrow keys move between the totals cells | TR_SALE.cs:18351-18374 | apps/web/app/(app)/txn/sales/page.tsx:1056-1131 | MISSING | - | The web boxes move by Tab only. |
| SAL-485 | F1 on the Discount label shows the upgrade message | TR_SALE.cs:18053-18282 | - | MISSING | - | In Lite the desktop only says the function needs a higher edition. Looks. |
| SAL-486 | Double click unlocks the old gold and old silver weight | TR_SALE.cs:18030-18038 | - | MISSING | - | On the web the weights come from the exchange rows only. |
| SAL-487 | Net, Total and Os Amt cannot be typed | TR_SALE.cs:17966-17968 | apps/web/app/(app)/txn/sales/page.tsx:1221-1238 | SAME | apps/api/test/sales.lifecycle.db.test.ts whole-rupee totals at line 960 | Shown as tiles; the server works them out. |
| SAL-488 | Length limits 50, 10 and 12 characters in the totals cells | TR_SALE.cs:17899-17980 | apps/web/app/(app)/txn/sales/page.tsx:1056-1174 | DIFFERENT | - | The web boxes have no length limit. Looks. |

## Calculation: bill

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-489 | Net Amt is the sum of rows, rounded to the company's setting | TR_SALE.cs:18957 | packages/core/src/calc.ts:290-327 | SAME | apps/api/test/sales.lifecycle.db.test.ts whole-rupee totals at line 960 | - |
| SAL-490 | Discount % works out the discount from the labour total | TR_SALE.cs:18958-18960 | `apps/web/lib/useSaleDiscountPct.ts:10`, `packages/core/src/saleBill.ts:15` | SAME | `packages/core/test/saleBill.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | - |
| SAL-491 | Discount typed in rupees | TR_SALE.cs:18014-18016 | apps/web/app/(app)/txn/sales/page.tsx:1040-1043 | SAME | apps/web/test/features/modules/salesInvoice.mjs create.discount | - |
| SAL-492 | Discount % overwrites a typed discount | TR_SALE.cs:18958-18960 | `apps/web/lib/useSaleDiscountPct.ts:10` | SAME | `apps/web/test/features/modules/salesInvoiceFx4.mjs` | A reopened bill keeps its stored amount until the %, the amount or the labour changes. |
| SAL-493 | Tax = (Net less Discount) x tax % | TR_SALE.cs:18962-18967 | packages/core/src/calc.ts:290-327 | SAME | apps/web/test/features/modules/salesInvoice.mjs create.discount | For whole-rupee figures. |
| SAL-494 | Base of the tax is not rounded first | TR_SALE.cs:18967 | `packages/core/src/calc.ts:276` | SAME | `packages/core/test/saleBill.test.ts`, `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | - |
| SAL-495 | Tax is rounded to the company's tax decimals | TR_SALE.cs:18967 | packages/core/src/calc.ts:290-327 | SAME | apps/api/test/sales.lifecycle.db.test.ts TAX_ROF at line 1437 | - |
| SAL-496 | Tax % typed over keeps the tax code | TR_SALE.cs:18004-18006 | apps/web/components/SaleTaxField.tsx:17-34 | SAME | apps/api/test/saleTaxByCode.routes.db.test.ts line 229 | - |
| SAL-497 | A typed tax amount is kept | TR_SALE.cs:18962-18967 | `apps/web/app/(app)/txn/sales/page.tsx:1035`, `apps/api/src/modules/sales/saleTaxAccounts.ts:47` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.os-party-tax`, `apps/api/test/saleDesktopWrites.db.test.ts SAL-497`, `apps/web/test/saleSettlementRules.test.ts` | A reopened bill keeps its stored tax too; before, saving it again worked the tax out anew. |
| SAL-498 | TCS from the typed % | TR_SALE.cs:19014-19023 | apps/api/src/modules/sales/sales.ts:844-849 | DIFFERENT | - | The desktop rounds TCS to a whole rupee; the web keeps paise. Bill total and TCS ledger can differ by up to 50 paise. |
| SAL-499 | TCS % on a new bill of a named party under 50 lakh | TR_SALE.cs:18969-19012 | apps/api/src/modules/sales/sales.ts:844-849 | DIFFERENT | - | The desktop works out no TCS there; the web charges it whenever a % is typed. |
| SAL-500 | TCS rupees typed by hand | TR_SALE.cs:18014-18016 | apps/web/app/(app)/txn/sales/page.tsx:1096-1099 | MISSING | - | The web shows only the %; the amount cannot be typed. |
| SAL-501 | Automatic TCS when the party's sales pass 50 lakh on a T book | TR_SALE.cs:18969-19005 | apps/api/src/modules/sales/sales.ts:844-849 | MISSING | - | The desktop fills it by itself if tax code 20 exists. The web Sales never does, so TCS can go uncollected. |
| SAL-502 | Round-off row typed by the user | TR_SALE.cs:19047 | apps/web/app/(app)/txn/sales/page.tsx:1143 | SAME | apps/web/test/features/modules/salesInvoice.mjs create.typed-round-off | - |
| SAL-503 | Total = net + tax + TCS + round-off less discount | TR_SALE.cs:19045-19047 | apps/api/src/modules/sales/sales.ts:869-873 | SAME | apps/api/test/saleDesktopWrites.db.test.ts zero and round-off block at line 1057 | - |
| SAL-504 | Order advance total from its rows | TR_SALE.cs:19079-19087 | apps/web/app/(app)/txn/sales/page.tsx:1213-1215 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs field.order-advance-route | - |
| SAL-505 | Credit note total from its rows | TR_SALE.cs:19089-19095 | apps/web/app/(app)/txn/sales/page.tsx:1211 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs field.credit-note-route | - |
| SAL-506 | Old metal total from the grid | TR_SALE.cs:19098-19122 | apps/api/src/modules/sales/sales.ts:1382-1390 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts old metal split at line 500 | - |
| SAL-507 | Cash party: Cash fills by itself with what is left to pay | TR_SALE.cs:19140-19148 | `packages/core/src/saleBill.ts:42`, `apps/web/app/(app)/txn/sales/page.tsx:500` | WEB-CHANGE | `packages/core/test/saleBill.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs`, `apps/api/test/saleLinkedOldPurchase.db.test.ts paying a part by card` | Cash fills as on the desktop. The web also takes card, cheque, scheme and credit notes off it, with a linked URD purchase as well: the desktop books them twice (desktop-adaptations.md, "Cash party's Cash"). |
| SAL-508 | Cash party: old gold above the bill sets Cash Paid and clears Cash | TR_SALE.cs:19127-19138 | apps/api/src/modules/sales/sales.ts:1534-1541 | SAME | apps/api/test/saleLinkedOldPurchase.db.test.ts walk-in cash at line 357 | With the linked purchase. |
| SAL-509 | Same, with the old metal grid on a non-tax book | TR_SALE.cs:19127-19138 | `packages/core/src/saleBill.ts:42`, `apps/web/app/(app)/txn/sales/page.tsx:500` | SAME | `packages/core/test/saleBill.test.ts` | Cash Paid takes the excess of the old metal. |
| SAL-510 | Cash party: auto cash is a whole rupee | TR_SALE.cs:19146-19148 | apps/web/app/(app)/txn/sales/page.tsx:498-506 | SAME | apps/web/test/features/modules/salesInvoiceLinkedOld.mjs walk-in-cash-prefill | With the linked purchase. |
| SAL-511 | Os Amt of a named party | TR_SALE.cs:19155 | apps/api/src/modules/sales/sales.ts:1529-1532 | SAME | apps/api/test/saleDesktopWrites.db.test.ts BILL_OS block at line 521 | - |
| SAL-512 | Cash party Os Amt | TR_SALE.cs:19150 | apps/api/src/modules/sales/sales.ts:1529-1532 | SAME | apps/api/test/saleDesktopWrites.db.test.ts B254 at line 739 | - |
| SAL-513 | Os Amt shown on the screen before saving | TR_SALE.cs:19155 | `apps/web/lib/saleResidual.ts:180` | SAME | `apps/web/test/features/modules/salesInvoiceFx12.mjs fx12.os-party-tax`, `apps/web/test/saleSettlementRules.test.ts` | - |
| SAL-514 | Labour total saved on the bill | TR_SALE.cs:15056 | apps/api/src/modules/sales/sales.ts:1420 | SAME | apps/api/test/saleDesktopWrites.db.test.ts LBR_AMT at line 236 | - |
| SAL-515 | Tax split: half and half, or all IGST | TR_SALE.cs:15110-15122 | apps/api/src/modules/sales/sales.ts:1409-1411 | SAME | apps/web/test/features/modules/salesInvoice.mjs create.interstate-igst | - |
| SAL-516 | Bill tax and discount spread over the rows | TR_SALE.cs:15964-16019 | apps/api/src/modules/sales/sales.ts:1102-1270 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "GST register with a bill discount (B128)": the web spreads inside the save. |

## Totals and settlement

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-517 | Card and cheque boxes | TR_SALE.cs:15059-15060 | apps/web/app/(app)/txn/sales/page.tsx:1067-1091 | SAME | apps/api/test/saleDesktopWrites.db.test.ts legs at line 521 | - |
| SAL-518 | UPI total is the sum of its rows | TR_SALE.cs:15086 | apps/web/app/(app)/txn/sales/page.tsx:1207 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs tender.upi-total-is-sum-of-rows | - |
| SAL-519 | UPI amount without rows is refused | TR_SALE.cs:15670-15698 | apps/api/src/modules/sales/sales.ts:1598-1601 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 894 | On the desktop the cell is locked, so it cannot happen. |
| SAL-520 | Cash Paid back | TR_SALE.cs:15087 | apps/web/app/(app)/txn/sales/page.tsx:1145 | SAME | apps/api/test/saleDesktopWrites.db.test.ts legs at line 521 | - |
| SAL-521 | Kasar | TR_SALE.cs:15088 | apps/web/app/(app)/txn/sales/page.tsx:1100-1103 | SAME | apps/api/test/saleDesktopWrites.db.test.ts legs at line 248 | - |
| SAL-522 | Scheme amount lowers the outstanding | TR_SALE.cs:19155 | apps/api/src/modules/sales/sales.ts:1495-1497 | SAME | apps/web/test/features/modules/salesInvoice.mjs settlement.scheme-legs-and-outstanding | - |
| SAL-523 | Order advance of another party asks first | TR_SALE.cs:18660-18677 | apps/web/app/(app)/txn/sales/page.tsx:1200 | WEB-CHANGE | - | Recorded as owner decision 3B: allowed with a confirmation. |
| SAL-524 | Rounding of the bill is not posted by itself | TR_SALE.cs:19045-19047 | apps/api/src/modules/sales/sales.ts:985-1008 | WEB-CHANGE | - | Recorded as owner decision 1B. |
| SAL-525 | Bill profit figure | TR_SALE.cs:19157-19176 | apps/api/src/modules/sales/sales.ts:2008-2049 | DIFFERENT | - | The desktop shows it in Enterprise only. The web can return it in Lite when its setting is on. Looks. |
| SAL-526 | Totals grid labels and layout | TR_SALE.cs:17726-17875 | apps/web/app/(app)/txn/sales/page.tsx:1220-1238 | DIFFERENT | - | Desktop shows a totals grid with its own labels (`TR_SALE.cs:17726-17875`). Web shows tiles at the right. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, layout U02: tiles at the right. |

## Validation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-527 | "Please Select Item Code In Row n and Try......" | TR_SALE.cs:14848-14851 | apps/api/src/modules/sales/sales.ts:633 | SAME | apps/web/test/features/modules/salesInvoice.mjs refusal.blank-item-code | - |
| SAL-528 | Tag row with no tag serial: found on a new bill, refused on an edit | TR_SALE.cs:14827-14844 | apps/api/src/modules/sales/sales.ts:1029-1038 | DIFFERENT | - | Desktop: "This TagNo Has No Tag Id Please Re Enter This Tag and Try..." and the cursor goes to the tag (`TR_SALE.cs:14827-14834`). Web refuses with its own words and does not move the cursor. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The web refuses with its own words when the exact tag is not in stock. Result is safe; the text differs. |
| SAL-529 | "Please Select Bank Account And Try Because Chq Rec Amt <> 0......" | TR_SALE.cs:14867-14871 | apps/api/src/modules/sales/sales.ts:955-957 | SAME | apps/web/test/features/modules/salesInvoice.mjs refusal.cheque-without-bank | - |
| SAL-530 | "Please Select Card Bank Account And Try Because Card Amt <> 0......" | TR_SALE.cs:14873-14877 | apps/api/src/modules/sales/sales.ts:958-964 | SAME | apps/api/test/wpT3SaleChecks.routes.db.test.ts account code refusal at line 844 | - |
| SAL-531 | "You Cant Save This Voucher Becouse This Company Type is B......" | TR_SALE.cs:14879-14883 | apps/api/src/modules/sales/sales.ts:974-979 | SAME | apps/api/test/saveGuards.routes.db.test.ts line 260 | - |
| SAL-532 | "You Cant Save Entry Because Voucher Date Not In Current Year..." | TR_SALE.cs:14891-14895 | apps/api/src/modules/sales/sales.ts:974-979 | SAME | apps/api/test/saveGuards.routes.db.test.ts line 260 | - |
| SAL-533 | Lock date refusal with the date in the text | TR_SALE.cs:14897-14901 | apps/api/src/modules/posting/posting.ts:374-385 | SAME | apps/api/test/periodLockMessage.test.ts | - |
| SAL-534 | Lock date also checks the bill's old date on an edit | TR_SALE.cs:14897-14901 | apps/api/src/modules/sales/sales.ts:2371-2384 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop checks only the new date, so a locked bill can be moved out there. The web refuses both, which is safer. |
| SAL-535 | "You Have No Rights....." on an edit | TR_SALE.cs:14903-14907 | apps/api/src/routes/saleVoucher.ts:299-316 | NOT-PROVEN | - | The server guards the edit; no Sales test opened asserts the clerk's edit refusal. |
| SAL-536 | A single bill opened for editing by the owner (USER_UPDATE) | TR_SALE.cs:14903 | apps/api/src/routes/saleVoucher.ts:299-316 | NOT-PROVEN | - | The general rule is tested in voucherRightOverride for other forms, not for Sales. |
| SAL-537 | "Please Insert Party and try" | TR_SALE.cs:14909-14914 | apps/api/src/modules/sales/sales.ts:634 | SAME | apps/web/test/features/modules/voucherShell.mjs refusal.sales-no-party | - |
| SAL-538 | "Please Insert VchNo and try" | TR_SALE.cs:14916-14920 | apps/api/src/modules/sales/sales.ts:2066 | NOT-PROVEN | - | Cannot happen on the web: the server gives the number. |
| SAL-539 | Empty bill: "Please Insert Item Value Nat Amount = 0 and try" | TR_SALE.cs:14923-14927 | apps/api/src/modules/sales/sales.ts:635-636 | SAME | apps/web/test/features/modules/salesInvoice.mjs refusal.no-lines | - |
| SAL-540 | Bill with rows but Net Amt 0 | TR_SALE.cs:14923-14927 | `apps/api/src/modules/sales/sales.ts:640` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | Not for a bill whose rate is left open, which is priced later on the web. |
| SAL-541 | Discount of the whole bill | TR_SALE.cs:14923-14927 | apps/api/src/modules/sales/sales.ts:887-889 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop saves it, as Net is not 0. The web refuses with its own text. Rare. |
| SAL-542 | PAN needed at 2 lakh: figure tested | TR_SALE.cs:14944 | `packages/core/src/saleBill.ts:54`, `apps/api/src/modules/sales/saleEntryGuards.ts:32` | SAME | `packages/core/test/saleBill.test.ts`, `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | - |
| SAL-543 | PAN needed: books tested | TR_SALE.cs:14944 | `packages/core/src/saleBill.ts:54`, `apps/api/src/modules/sales/saleEntryGuards.ts:32` | SAME | `packages/core/test/saleBill.test.ts`, `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | - |
| SAL-544 | PAN message for the cash party | TR_SALE.cs:14946-14952 | `apps/api/src/modules/sales/saleEntryGuards.ts:32` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | - |
| SAL-545 | PAN message for a named party without PAN | TR_SALE.cs:14954-14962 | `apps/api/src/modules/sales/saleEntryGuards.ts:32` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | - |
| SAL-546 | Number taken by another user: message with the new number | TR_SALE.cs:14966-14977 | apps/api/src/modules/sales/sales.ts:2065-2068 | DIFFERENT | - | The web gives the next free number without a message. The number is safe; the user may have told the customer another one. |
| SAL-547 | Hidden number taken by another user | TR_SALE.cs:14980-14988 | apps/api/src/modules/sales/sales.ts:2067-2068 | SAME | apps/api/test/sales.lifecycle.db.test.ts full header columns (HD_VCH_NO) | - |
| SAL-548 | Same order chosen twice | TR_SALE.cs:15506-15560 | apps/api/src/modules/sales/saleResiduals.ts:145-157 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts duplicate order at line 457 | - |
| SAL-549 | Negative UPI, credit note or order amount | TR_SALE.cs:15670-15748 | apps/api/src/modules/sales/saleResiduals.ts:108-117 | DIFFERENT | - | Desktop has no check on a negative UPI, credit note or order amount (`TR_SALE.cs:15670-15748`); the web refuses. No loss could be named: the desktop writes the negative figure in both ledger legs, which still balance. It would be settled by a report that goes wrong on such a row. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop has no such check. The web refuses it; this protects the outstanding. |
| SAL-550 | Loose stock below zero | TR_SALE.cs:14804-15000 | apps/api/src/modules/sales/sales.ts:1056-1095 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop checks when the row is typed, not at save. The web checks at save with its own words. The row check is with the item grid. |
| SAL-551 | Another user changed the bill since it was opened | TR_SALE.cs:14992-15000 | apps/api/src/modules/sales/sales.ts:2358 | WEB-CHANGE | - | Recorded in the voucher version work (N51, D17): the web refuses a stale save. |
| SAL-552 | Two refusals at once: order of the checks | TR_SALE.cs:14804-14988 | apps/api/src/modules/sales/sales.ts:628-1013 | NOT-PROVEN | - | Item code comes first on both sides; the full order was not tested. |
| SAL-553 | Focus after a refusal | TR_SALE.cs:14909-14914 | apps/web/app/(app)/txn/sales/page.tsx:883-887 | DIFFERENT | - | Desktop puts the cursor into the box that is wrong (`TR_SALE.cs:14909-14914`). Web leaves it where it was. ([audit](../web-change-audit.md), class D.) Recorded until then as: Recorded in desktop-adaptations.md, "Save refusals (U100)". |

## Save writes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-554 | TEMP_BOOK_DATA row with the hidden number | TR_SALE.cs:15005-15017 | apps/api/src/modules/sales/sales.ts:1786-1793 | SAME | apps/api/test/sales.lifecycle.db.test.ts lines 1005-1070 | - |
| SAL-555 | SL_DATA key, dates, party, ref | TR_SALE.cs:15022-15032 | apps/api/src/modules/sales/sales.ts:1392-1401 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-556 | SL_DATA net, discount, tax, TCS, round-off | TR_SALE.cs:15033-15054 | apps/api/src/modules/sales/sales.ts:1402-1418 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-557 | SL_DATA total and tenders | TR_SALE.cs:15058-15088 | apps/api/src/modules/sales/sales.ts:1635-1652 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-558 | SL_DATA CASH_AMT on a tax book for the cash party, no old gold | TR_SALE.cs:15071-15080 | apps/api/src/modules/sales/sales.ts:1542-1555 | WEB-CHANGE | `apps/api/test/saleDesktopWrites.db.test.ts SAL-558` | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop stores total less advance and kasar even if Cash is blank. The web stores what was typed, so a blank Cash is saved as 0. |
| SAL-559 | SL_DATA CASH_AMT on a tax book for the cash party, linked old gold | TR_SALE.cs:15071-15080 | apps/api/src/modules/sales/sales.ts:1542-1555 | SAME | apps/api/test/saleLinkedOldPurchase.db.test.ts line 357 | - |
| SAL-560 | SL_DATA CASH_AMT for other parties and books | TR_SALE.cs:15067-15084 | apps/api/src/modules/sales/sales.ts:1636 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-561 | SL_DATA BILL_OS | TR_SALE.cs:15089 | apps/api/src/modules/sales/sales.ts:1643 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-562 | SL_DATA old gold and silver weights and amounts | TR_SALE.cs:15064-15091 | apps/api/src/modules/sales/sales.ts:1387-1390 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 500 | - |
| SAL-563 | SL_DATA card, bank, cheque no, scheme account | TR_SALE.cs:15092-15095 | apps/api/src/modules/sales/sales.ts:1428-1434 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-564 | SL_DATA address, city, mobile, Cr Days | TR_SALE.cs:15103-15108 | apps/api/src/modules/sales/sales.ts:1436-1441 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-565 | SL_DATA IGST, SGST, CGST and GST type | TR_SALE.cs:15109-15129 | apps/api/src/modules/sales/sales.ts:1406-1411 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-566 | SL_DATA hallmark columns are 0 | TR_SALE.cs:15131-15134 | apps/api/src/modules/sales/sales.ts:1442-1445 | DIFFERENT | - | The web can fill them from its extra hallmark box. |
| SAL-567 | SL_DATA approval number, employee, description | TR_SALE.cs:15143-15148 | apps/api/src/modules/sales/sales.ts:1452-1457 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-568 | SL_DATA ORNA_ISU is W | TR_SALE.cs:15149-15162 | apps/api/src/modules/sales/sales.ts:1458 | NOT-PROVEN | - | The web follows the same setting; its default was not seen asserted. |
| SAL-569 | SL_DATA RE_TRFR on an edit of a transferred bill | TR_SALE.cs:15165-15172 | apps/api/src/modules/sales/saleResiduals.ts:487-506 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 286 | - |
| SAL-570 | SL_DATA voucher time | TR_SALE.cs:15164 | apps/api/src/modules/sales/sales.ts:1399 | SAME | apps/api/test/sales.lifecycle.db.test.ts edit keeps identity at line 783 | - |
| SAL-571 | SL_DATA user and flags | TR_SALE.cs:15174-15190 | apps/api/src/modules/sales/sales.ts:1459-1474 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-572 | SL_DETL rows | TR_SALE.cs:15195-15317 | apps/api/src/modules/sales/sales.ts:1102-1270 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | Row figures are under Calculation: item row. |
| SAL-573 | SL_DETL IT_TAX_AMT and IT_DISC_AMT | TR_SALE.cs:15964-16019 | apps/api/src/modules/sales/sales.ts:1102-1270 | SAME | apps/api/test/wpT3SaleChecks.routes.db.test.ts line 548 | - |
| SAL-574 | SL_IDTL stone rows | TR_SALE.cs:15372-15448 | apps/api/src/modules/sales/sales.ts:1280-1357 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 348 | - |
| SAL-575 | SL_PR_DETL old metal rows | TR_SALE.cs:15452-15501 | apps/api/src/modules/sales/sales.ts:1657-1705 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-576 | SL_ORD_ADJ order advance rows | TR_SALE.cs:15506-15560 | apps/api/src/modules/sales/saleResiduals.ts:280-360 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 405 | - |
| SAL-577 | BILL_OS_DATA row of a named party | TR_SALE.cs:15562-15608 | apps/api/src/modules/sales/sales.ts:1721-1760 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-578 | BILL_OS_DATA for the walk-in party | TR_SALE.cs:15562 | `apps/api/src/modules/sales/sales.ts:1963` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | A row WALKIN already has goes at the bill's next edit. |
| SAL-579 | BILL_OS_DATA when an edit changes the party to 00045 | TR_SALE.cs:15562-15564 | apps/api/src/modules/sales/sales.ts:2153-2155 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop leaves the old party's row behind. The web removes it, which is right. |
| SAL-580 | UPI_DATA rows | TR_SALE.cs:15670-15698 | apps/api/src/modules/sales/saleResiduals.ts:280-360 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 302 | - |
| SAL-581 | CRNT_DATA rows | TR_SALE.cs:15702-15748 | apps/api/src/modules/sales/saleResiduals.ts:280-360 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 376 | - |
| SAL-582 | PR_DATA link of the old gold purchase | TR_SALE.cs:15840-15850 | apps/api/src/modules/sales/linkedOldPurchaseSale.ts:295-425 | SAME | apps/api/test/saleLinkedOldPurchase.db.test.ts line 239 | - |
| SAL-583 | Order row marked sold (TAG_SALE Y) | TR_SALE.cs:15936-15937 | apps/api/src/modules/sales/approvalSaleReferences.ts:183-250 | NOT-PROVEN | - | The web does the same update; no test opened asserts it after a Sales save. |
| SAL-584 | Approval row marked returned (ISU_REC Y) | TR_SALE.cs:15938-15939 | apps/api/src/modules/sales/approvalSaleReferences.ts:183-250 | SAME | apps/api/test/approvalLifecycle.routes.db.test.ts line 1387 | - |
| SAL-585 | Tag taken off approval (APR_ISU N) | TR_SALE.cs:15940-15941 | apps/api/src/modules/sales/approvalSaleReferences.ts:183-250 | SAME | apps/api/test/approvalLifecycle.routes.db.test.ts line 1387 | - |
| SAL-586 | Ledger: party for the bill (01) | Ac_Ledr.cs:64-88 | apps/api/src/modules/sales/saleLedger.ts:163-182 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 248 | - |
| SAL-587 | Ledger: sale income by row (07) | Ac_Ledr.cs:90-91 | apps/api/src/modules/sales/saleLedger.ts:186-200 | SAME | apps/api/test/sales.lifecycle.db.test.ts footprint at line 1200 | - |
| SAL-588 | Ledger: sale income as one line (08) | Ac_Ledr.cs:92-93 | apps/api/src/modules/sales/saleLedger.ts:186-200 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 503 | - |
| SAL-589 | Ledger: tax (09) | Ac_Ledr.cs:94-95 | apps/api/src/modules/sales/saleLedger.ts:201-210 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 248 | - |
| SAL-590 | Ledger: TCS (10) | Ac_Ledr.cs:96-97 | apps/api/src/modules/sales/saleLedger.ts:211-220 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 848 | - |
| SAL-591 | Ledger: cheque (15 and 16) | Ac_Ledr.cs:116-119 | apps/api/src/modules/sales/saleLedger.ts:293 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-592 | Ledger: card (17 and 18) | Ac_Ledr.cs:120-123 | apps/api/src/modules/sales/saleLedger.ts:294 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-593 | Ledger: scheme (19 and 20) | Ac_Ledr.cs:124-129 | apps/api/src/modules/sales/saleLedger.ts:295-296 | SAME | apps/web/test/features/modules/salesInvoice.mjs settlement.scheme-legs-and-outstanding | - |
| SAL-594 | Ledger: order advance (21 and 22) | Ac_Ledr.cs:131-134 | apps/api/src/modules/sales/saleLedger.ts:297-302 | SAME | apps/api/test/salesOrderAdvanceConfirm.db.test.ts line 310 | - |
| SAL-595 | Ledger: old metal (23 and 24) | Ac_Ledr.cs:135-138 | apps/api/src/modules/sales/saleLedger.ts:303-314 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-596 | Ledger: cash (25 and 26) | Ac_Ledr.cs:139-142 | apps/api/src/modules/sales/saleLedger.ts:315 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 248 | - |
| SAL-597 | Ledger: cash paid back, non-tax book (27 and 28) | Ac_Ledr.cs:143-146 | apps/api/src/modules/sales/saleLedger.ts:316-323 | NOT-PROVEN | - | The code is there; the test read covers 29 and 30 only. |
| SAL-598 | Ledger: cash paid back, tax book (29 and 30) | Ac_Ledr.cs:147-150 | apps/api/src/modules/sales/saleLedger.ts:316-323 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-599 | Ledger: kasar (31 and 32) | Ac_Ledr.cs:151-154 | apps/api/src/modules/sales/saleLedger.ts:324 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 248 | - |
| SAL-600 | Ledger: discount (33 and 34) | Ac_Ledr.cs:155-158 | apps/api/src/modules/sales/saleLedger.ts:325-330 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-601 | Ledger: round-off (35) | Ac_Ledr.cs:159-160 | apps/api/src/modules/sales/saleLedger.ts:221-233 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 1057 | - |
| SAL-602 | Ledger: UPI (36 and 37) | Ac_Ledr.cs:161-164 | apps/api/src/modules/sales/saleLedger.ts:288-300 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 848 | - |
| SAL-603 | Day book: item rows | Ac_Rojmel.cs:49-51 | apps/api/src/modules/shared/rojmel.ts:494-570 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 591 | - |
| SAL-604 | Day book: party row for what is unpaid | Ac_Rojmel.cs:52-55 | apps/api/src/modules/shared/rojmel.ts:494-570 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 677 | - |
| SAL-605 | Day book: tax row | Ac_Rojmel.cs:56-57 | apps/api/src/modules/shared/rojmel.ts:494-570 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 591 | - |
| SAL-606 | Day book: TCS row | Ac_Rojmel.cs:58-59 | `apps/api/src/modules/shared/rojmel.ts:533`, `apps/api/src/modules/sales/saleTaxAccounts.ts:20` | SAME | `apps/api/test/saleDesktopWrites.db.test.ts TCS and points case` | The key code is 05, the tax row's own offset from the source (06); no captured sale has one. A bill saved before gets the row at its next save or Account Refresh. |
| SAL-607 | Day book: cheque, card, UPI, kasar, advance, discount, old metal, round-off rows | Ac_Rojmel.cs:90-106 | apps/api/src/modules/shared/rojmel.ts:494-570 | SAME | apps/api/test/saleDesktopWrites.db.test.ts lines 591 and 1057 | - |
| SAL-608 | Day book: codes inside the row key | Ac_Rojmel.cs:49-106 | apps/api/src/modules/shared/rojmel.ts:42-99 | DIFFERENT | - | The web uses the codes found in 2024-25 data of an older build. Only the order of rows can change. Looks. |
| SAL-609 | TAX_DATA GST register, tax books only | Ac_Tax.cs:90-103 | apps/api/src/modules/sales/sales.ts:1707-1720 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 286 | - |
| SAL-610 | MAIN_STOCK sale rows (3) | Ac_Stock.cs:112-113 | apps/api/src/modules/sales/saleStockRows.ts:39-95 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 301 | - |
| SAL-611 | MAIN_STOCK old metal rows (4) | Ac_Stock.cs:110-111 | apps/api/src/modules/sales/saleStockRows.ts:97-150 | SAME | apps/api/test/saleDesktopWrites.db.test.ts line 521 | - |
| SAL-612 | MAIN_STOCK approval give-back rows (5) | Ac_Stock.cs:112-114 | apps/api/src/modules/sales/saleStockRows.ts:220-232 | SAME | apps/api/test/approvalLifecycle.routes.db.test.ts line 1497 | - |
| SAL-613 | MAIN_STOCK for a company of type P | Ac_Stock.cs:92-108 | apps/api/src/modules/sales/saleStockRows.ts:153-185 | SAME | apps/api/test/wpT3SaleChecks.routes.db.test.ts line 577 | - |
| SAL-614 | DM_DATA rows for stones whose item posts to diamond stock | Ac_Stock.cs:771-776 | `apps/api/src/modules/sales/saleDiamondRows.ts:15` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | Sales saved earlier get their rows at the next edit. |
| SAL-615 | REMARK_DATA row with the description | Ac_Tax.cs:534-790 | `apps/api/src/modules/shared/voucherRemark.ts:15` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | Sales saved earlier get the row at the next edit. |
| SAL-616 | REMARK_DATA of an imported bill after an edit | Ac_Tax.cs:665-722 | `apps/api/src/modules/sales/sales.ts:2159` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | The edit writes the row again. |
| SAL-617 | DM_DATA of an imported bill after an edit | TR_SALE.cs:15954-15956 | `apps/api/src/modules/sales/sales.ts:2159` | SAME | `apps/api/test/saleDesktopRulesFx4.routes.db.test.ts` | The edit writes the rows again. |
| SAL-618 | Source entry of a phone-app bill is deleted | TR_SALE.cs:15957-15960 | - | MISSING | - | Goes with the missing mobile import. |
| SAL-619 | TOUCH_MAST party touch saved on a sale | TR_SALE.cs:14992-15963 | apps/api/src/modules/sales/sales.ts:1983-2006 | NOT-PROVEN | - | The desktop Sales form does not do it here; the web does only when its setting is on. Default in Lite was not seen asserted. |
| SAL-620 | Everything is saved or nothing is | TR_SALE.cs:14999-15962 | apps/api/src/modules/sales/sales.ts:2063-2085 | SAME | apps/api/test/sales.lifecycle.db.test.ts roll back case near line 930 | - |
| SAL-621 | Remark and tax spread run after the commit | TR_SALE.cs:15963-16019 | apps/api/src/modules/sales/sales.ts:1939-1979 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, B128: one transaction on the web. |
| SAL-622 | After saving the form clears | TR_SALE.cs:16060-16089 | apps/web/app/(app)/txn/sales/page.tsx:876-879 | SAME | apps/web/test/features/modules/salesInvoiceWpT3.mjs save-clears-and-prints | - |
| SAL-623 | After saving the bill prints | TR_SALE.cs:16060-16089 | apps/web/app/(app)/txn/sales/page.tsx:882 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "After the save (B122)". |
| SAL-624 | Bill opened from a report: save closes the form without printing | TR_SALE.cs:16054-16058 | apps/web/app/(app)/txn/sales/page.tsx:876-882 | DIFFERENT | - | The web clears to a new bill and shows the print. The user must go back to the report alone. |
| SAL-690 | Row saved when it has an item and a gross, labour, net or MRP figure | TR_SALE.cs:15206 | `apps/web/app/(app)/txn/sales/saleLine.ts:220` | SAME | `apps/web/test/saleRowRules.test.ts`, `apps/web/test/features/modules/salesInvoiceFx4.mjs` | - |

## Edit and delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-625 | Reopen header boxes | TR_SALE.cs:14083-14120 | apps/api/src/modules/sales/saleRead.ts:110-163 | SAME | apps/web/test/features/modules/salesInvoice.mjs reopen.round-trip | - |
| SAL-626 | Reopen totals and tenders | TR_SALE.cs:14096-14273 | apps/api/src/modules/sales/saleRead.ts:121-175 | SAME | apps/web/test/features/modules/salesInvoice.mjs reopen.round-trip | - |
| SAL-627 | Reopen item rows | TR_SALE.cs:14341-14471 | apps/api/src/modules/sales/saleRead.ts:195-265 | SAME | apps/web/test/features/modules/salesInvoice.mjs reopen.round-trip | - |
| SAL-628 | Reopen stones, old metal, order, UPI and credit note rows | TR_SALE.cs:14472-14680 | apps/api/src/modules/sales/saleResiduals.ts:509-562 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts lines 231-405 | - |
| SAL-629 | Reopen keeps the tax code | TR_SALE.cs:14100-14103 | apps/api/src/modules/sales/saleRead.ts:118-119 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 798 | - |
| SAL-630 | Reopen of a named party's Inter-state flag | TR_SALE.cs:14095 | apps/api/src/modules/sales/saleRead.ts:120 | NOT-PROVEN | - | The web reads IGST or the stored type; an old bill with a blank type opens as inter-state. |
| SAL-631 | Save with no change leaves the bill as it was | TR_SALE.cs:14992-15962 | apps/api/src/modules/sales/saleResiduals.ts:487-506 | SAME | apps/web/test/features/modules/salesInvoice.mjs edit.unchanged-save-no-op | - |
| SAL-632 | Edit replaces the bill and its postings | TR_SALE.cs:15000-15956 | apps/api/src/modules/sales/sales.ts:2388-2413 | SAME | apps/web/test/features/modules/salesInvoice.mjs edit.change-rate | - |
| SAL-633 | Edit keeps the number, hidden number, first user and time | TR_SALE.cs:14885-14887 | apps/api/src/modules/sales/sales.ts:2404-2413 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 783 | - |
| SAL-634 | Edit frees the old tags and takes the new ones | TR_SALE.cs:15951-15953 | apps/api/src/modules/sales/sales.ts:2201-2293 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 783 | - |
| SAL-635 | Edit frees the order line of a removed row | TR_SALE.cs:15936-15937 | apps/api/src/modules/sales/sales.ts:2265-2291 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop save only sets TAG_SALE to Y, and Ctrl+D does not clear it, so the order line stays sold. The web frees it, which is right. |
| SAL-636 | Edit writes a USER_DATA change log | TR_SALE.cs:16022-16052 | apps/api/src/modules/sales/sales.ts:1795-1815 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The desktop does it in Enterprise only. The web logs in every edition. No harm. |
| SAL-637 | Delete asks first | TR_SALE.cs:16130-16132 | apps/web/app/(app)/txn/sales/page.tsx:697-699 | SAME | apps/web/test/features/modules/salesInvoice.mjs delete.reverses | - |
| SAL-638 | Delete refused by lock date | TR_SALE.cs:16120-16123 | apps/api/src/modules/sales/sales.ts:2450-2455 | NOT-PROVEN | - | Same check as the edit; the Sales test read covers the edit. |
| SAL-639 | Delete rights message | TR_SALE.cs:16124-16128 | apps/api/src/routes/saleVoucher.ts:317-328 | SAME | apps/web/test/features/modules/salesInvoice.mjs rights.clerk-cannot-delete | - |
| SAL-640 | Delete log header row (DELETE_DATA) | TR_SALE.cs:16134-16135 | apps/api/src/modules/sales/sales.ts:2503-2521 | SAME | apps/api/test/sales.lifecycle.db.test.ts lines 1005-1070 | - |
| SAL-641 | Delete log row per item | TR_SALE.cs:16136-16137 | apps/api/src/modules/sales/sales.ts:2522-2534 | SAME | apps/api/test/sales.lifecycle.db.test.ts lines 1005-1070 | - |
| SAL-642 | Delete frees order, approval and tag flags | TR_SALE.cs:16138-16145 | apps/api/src/modules/sales/sales.ts:2477 | SAME | apps/api/test/approvalLifecycle.routes.db.test.ts line 2154 | Approval and tag; the order flag is in the same routine. |
| SAL-643 | Delete removes ledger, day book, tax, stock, outstanding | TR_SALE.cs:16146-16158 | apps/api/src/modules/sales/sales.ts:2478 | SAME | apps/web/test/features/modules/salesInvoice.mjs delete.reverses | - |
| SAL-644 | Delete removes UPI, credit note, order advance, stone, old metal rows | TR_SALE.cs:16146-16200 | apps/api/src/modules/sales/sales.ts:2478 | SAME | apps/api/test/salesInvoiceResiduals.db.test.ts line 769 | - |
| SAL-645 | Delete removes REMARK, DM, LOT and POINT rows | TR_SALE.cs:16146-16158 | apps/api/src/modules/sales/sales.ts:2132-2151 | NOT-PROVEN | - | The tables are in the list; no test puts rows there first. |
| SAL-646 | Delete removes the hidden number | TR_SALE.cs:16147 | apps/api/src/modules/sales/sales.ts:2479-2487 | SAME | apps/api/test/sales.lifecycle.db.test.ts lines 1005-1070 | - |
| SAL-647 | Delete removes the linked old gold purchase | TR_SALE.cs:16159-16176 | apps/api/src/modules/sales/sales.ts:2456-2469 | SAME | apps/api/test/saleLinkedOldPurchase.db.test.ts line 667 | - |
| SAL-648 | Delete removes linked card receipts (CARD_DATA by bill) | TR_SALE.cs:16179-16186 | apps/api/src/modules/sales/sales.ts:2478 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". The web deletes only rows under the sale's own number. Lite cannot make such receipts; only imported data is touched. |
| SAL-649 | Delete removes linked member adjustments (AD_ADJ by bill) | TR_SALE.cs:16188-16195 | apps/api/src/modules/sales/sales.ts:2478 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "Sales: where the web is safer (WP-FX12)". As above, imported data only. |
| SAL-650 | "Delete Success." and a cleared form | TR_SALE.cs:16201-16202 | apps/web/app/(app)/txn/sales/page.tsx:706-708 | SAME | apps/web/test/features/modules/salesInvoiceWpT3.mjs party-enter-and-delete | - |
| SAL-651 | Delete from the bill list | TR_SALE.cs:16113-16202 | apps/web/components/VoucherList.tsx:110-135 | DIFFERENT | - | A second delete button with its own question. The desktop list has none. |

## Numbering, rights and navigation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-652 | Next number is the highest plus one, per company, place, year and book | TR_SALE.cs:14044-14052 | apps/api/src/modules/vouchers/numbering.ts:160-200 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-653 | Hidden number runs on across years | TR_SALE.cs:14056-14064 | apps/api/src/modules/sales/sales.ts:2067-2068 | SAME | apps/api/test/sales.lifecycle.db.test.ts line 514 | - |
| SAL-654 | Number of a deleted last bill is used again | TR_SALE.cs:14044-14052 | apps/api/src/modules/vouchers/numbering.ts:60-70 | NOT-PROVEN | - | Same rule in the code; no Sales test seen. |
| SAL-655 | Esc in the item grid goes to the totals | TR_SALE.cs:16215-16225 | apps/web/app/(app)/txn/sales/page.tsx:290 | DIFFERENT | - | The desktop lands on the Discount amount; the web lands on Cash. |
| SAL-656 | Esc in the stone grid goes back to the item row | TR_SALE.cs:16227-16233 | apps/web/app/(app)/txn/sales/page.tsx:1291 | NOT-PROVEN | - | No test read covers it. |
| SAL-657 | Esc in the totals goes to Employee | TR_SALE.cs:16235-16239 | apps/web/app/(app)/txn/sales/page.tsx:1056-1131 | MISSING | - | Esc does nothing in the web settlement boxes. |
| SAL-658 | Esc elsewhere closes the form if nothing changed | TR_SALE.cs:16241-16243 | apps/web/app/(app)/txn/sales/page.tsx:890-914 | MISSING | - | Sales does not use the shared Esc hook that other web screens use. Exit is by Alt+X or the button. |
| SAL-659 | Alt+S saves | TR_SALE.cs:4877-4936 | apps/web/app/(app)/txn/sales/page.tsx:898-914 | SAME | apps/web/test/features/modules/salesInvoice.mjs keyboard.alt-s-saves | - |
| SAL-660 | Double click on Description | TR_SALE.cs:21265-21270 | apps/web/app/(app)/txn/sales/page.tsx:898-914 | NOT-PROVEN | - | It only makes Save usable again after a save attempt. The web Save is off only while a save runs. |
| SAL-661 | Open a bill from a report row | TR_SALE.cs:13073-13836 | apps/web/app/(app)/txn/sales/page.tsx:578-587 | NOT-PROVEN | - | The link is handled; the Sales page test was not seen. |
| SAL-662 | Bill opened from a report ignores the user's current book | TR_SALE.cs:13718-13740 | apps/web/app/(app)/txn/sales/page.tsx:599-605 | NOT-PROVEN | - | The page switches to the bill's book; no test seen. |

## Print and share

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-663 | Print right message "You Have No Print Rights....." | TR_SALE.cs:16251-16254 | apps/web/app/(app)/txn/sales/useSalePrint.tsx:47-52 | SAME | apps/web/test/features/modules/salesInvoice.mjs rights.print-needs-frm-print | - |
| SAL-664 | Print of the loaded bill | TR_SALE.cs:16249-16380 | apps/web/app/(app)/txn/sales/page.tsx:911 | SAME | apps/web/test/features/modules/salesInvoice.mjs print.pdf | - |
| SAL-665 | Print with no bill loaded | TR_SALE.cs:16249-16260 | `apps/web/app/(app)/txn/sales/useSalePrint.tsx:46-52` | SAME | `apps/web/test/features/modules/salesInvoicePrint.mjs print.menu-copies-and-chosen-file` | Print with no bill loaded prints the one just saved. |
| SAL-666 | Printer and copies window (MS_PRINT) | TR_SALE.cs:16260-16295 | apps/web/app/(app)/txn/sales/page.tsx:912-913 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, "After the save (B122)": a local printer matter. |
| SAL-667 | HUID print | TR_SALE.cs:16296-16304 | apps/web/components/SaleResidualPanel.tsx:184-207 | SAME | apps/api/test/saleResiduals.test.ts line 15 | The layout itself was not compared. |
| SAL-668 | Chosen print file prints | TR_SALE.cs:16306-16315 | apps/web/components/SaleResidualPanel.tsx:206-207 | SAME | apps/web/test/features/modules/salesInvoiceResiduals.mjs print.template-chosen-file | By its own Print file button. |
| SAL-669 | Main Print button uses the chosen print file | TR_SALE.cs:16306-16315 | `apps/web/app/(app)/txn/sales/useSalePrint.tsx:25-37` | SAME | `apps/web/test/features/modules/salesInvoicePrint.mjs print.menu-copies-and-chosen-file` | The bar prints the file chosen in the print box; the second button is gone, as on the desktop. |
| SAL-670 | Print after a save uses the chosen print file | TR_SALE.cs:16088-16089 | `apps/web/app/(app)/txn/sales/useSalePrint.tsx:53-68` | SAME | `apps/web/test/features/modules/salesInvoicePrint.mjs print.menu-copies-and-chosen-file` | The saved bill shows in the page (desktop-adaptations.md, "After the save (B122)"). |
| SAL-671 | Opening and closing balance on the print | TR_SALE.cs:16317-16320 | apps/api/src/modules/sales/salePrintChoice.ts:158-191 | SAME | apps/web/test/features/modules/salesInvoicePrint.mjs print.settlement-and-balances, `apps/api/test/salesPrintParity.test.ts` | A debit prints with its minus sign and Dr, as measured on the desktop. Hidden for the cash party: 00045, and WALKIN, which holds its role. |
| SAL-672 | ORIGINAL, DUPLICATE and TRIPLICATE copies | TR_SALE.cs:16352-16370 | `apps/web/app/(app)/txn/sales/useSalePrint.tsx:69-75`, `apps/api/src/routes/txn.ts:1454` | SAME | `apps/web/test/features/modules/salesInvoicePrint.mjs print.menu-copies-and-chosen-file` | The Print Menu ticks Original, and Duplicate when DUP_PRINT is Y; the ticked copies print in one document. |
| SAL-673 | Print preview | TR_SALE.cs:16373-16376 | apps/web/app/(app)/txn/sales/page.tsx:1397-1425 | SAME | apps/web/test/features/modules/salesInvoice.mjs u02.saved-panel-over-the-form | - |
| SAL-674 | Discount and HSN on the print | TR_SALE.cs:16306-16375 | apps/api/src/modules/sales/invoice.ts:1-126 | SAME | apps/web/test/features/modules/salesInvoicePrint.mjs print.hsn-after-discount | - |
| SAL-675 | Date on the print | TR_SALE.cs:16306-16375 | apps/api/src/modules/sales/invoice.ts:1-126 | SAME | apps/web/test/features/modules/salesInvoice.mjs print.date-with-year | - |
| SAL-676 | Invoice layout against the desktop report file | TR_SALE.cs:16306-16375 | apps/api/src/modules/sales/invoice.ts:1-126 | ASK-WIN | - | Name, address, number, "Net Amount :", the settlement rows and the balances follow SalesBillA4Gst.xml. Open: the desktop heading (book name) and number prefix (book serial name), and one tax bill with a discount, UPI and old gold printed with each file in the box. The desktop file has no UPI row, so the web prints none. |
| SAL-677 | WhatsApp | TR_SALE.cs:15887-15904 | apps/web/components/VoucherList.tsx:60-135 | WEB-CHANGE | - | Recorded in desktop-adaptations.md, X03 and D6: the desktop send is off in Lite; the web offers a share link. |

## Unreachable in Lite

Grids and row calculation: 1 Sales Quotation branch (`SL QUOT`); 33 lines that test the registration number (`SSRegSrNo`); 8 lines that test another edition (`MsSoftType` A or E: item discount dates, profit figures); cells hidden in every Lite company or by the installer (Lot, Counter, Style, employee, OrdNo column help, Lbr% with its item default and the minimum labour message, line discount, member commission, diamond and labour columns of the stone grid); and branches of company settings that no Lite screen writes, where only the installer value counts (`SL_ROW_CHANGE`, `LBR_RATE_GEN`, `SL_AMT_TYPE`, `LBR_WITH_GHT`, `CO_STK_MERGE`, `ALL_ROF_REMOVE`, `NEGATIVE_STK_SALE`, `SL_NWT_LOCK`, `DESIGN_HELP`, `SL_MRP_TAX_REVERC`, `ITM_WITH_LOT_STK`, bag weight for a metal type S company).

Everything else: 5 Sales Quotation (SL QUOT) tests and BtnQuot; about 62 lines with a customer serial compare; about 36 lines with an edition test other than Lite (points, member commission, transfer, rate unfix, bill profit, account picture, USER_DATA log, ornament tick, description help); 1 UAE branch; and branches behind settings no Lite screen can write (TDS row, card commission adjust and card receipts, cash limit, tag weight difference stock rows 7 and 8, order tag stock row 6, bill images, SMS and automatic WhatsApp, duplicate print, compulsory employee, employee as user, tax and bank lock on estimates, bill rounding removal).
