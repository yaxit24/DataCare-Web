# Sales

Desktop form `TR_SALE` (book family SALES, NextDm Lite). Web screen `/txn/sales` (`apps/web/app/(app)/txn/sales/page.tsx`); routes `POST /sales`, `PUT /sales/:vchNo`, `GET /sales/:vchNo`, `GET /sales/tag-scan`, `GET /sales/pending-orders`, `GET /sales/min-labour`, `GET /sales/settlement-accounts`, `GET /lookup/available-tags`, `GET /lookup/items`, `GET /rate`.

Part A (SAL-001 to SAL-399): the item, stone, UPI, credit note, order and old gold grids, their keys and help lists, the tag scan, and the row, stone and old gold calculation (`TR_SALE.cs` 6306-13073, 16564-16832, 20521-20640). Part B has the form load, header, totals grid, save, edit, delete, numbering and print.

## Grids: item grid columns and cells

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-001 | Installer column choice for the Sales grid (COL_MAST SALES, YES_NO N gives width 0) | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:320-347` | SAME | `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | The hidden Mrp, Bag Wt, Ghat, Style, Wastage and Fine cells are not offered in the row fields. Touch% and Lbr% are rows of their own. |
| SAL-002 | TagNo cell | `TR_SALE.cs:9218-9220` | `apps/web/components/SaleItemsGrid.tsx:371-383` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | Typed tag fills the row; an unknown one opens the help. |
| SAL-003 | ItCode cell | `TR_SALE.cs:9193-9195` | `apps/web/components/SaleItemsGrid.tsx:384-397` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-004 | Design cell | `TR_SALE.cs:9222-9225` | `apps/web/components/SaleItemsGrid.tsx:398` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The scanned design shows in the cell and is saved. |
| SAL-005 | Size cell | `TR_SALE.cs:9222-9225` | `apps/web/components/SaleItemsGrid.tsx:399` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The scanned size shows in the cell and is saved. |
| SAL-006 | HuId cell, 10 characters | `TR_SALE.cs:9231-9233` | `apps/web/components/SaleItemsGrid.tsx:400` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-007 | Pcs cell | `TR_SALE.cs:9241-9243` | `apps/web/components/SaleItemsGrid.tsx:401` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-008 | GrWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:402` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-009 | LsWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:403` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-010 | NetWt cell | `TR_SALE.cs:9297-9301` | `apps/web/components/SaleItemsGrid.tsx:404-410` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-011 | ItRate cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:411` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-012 | ItAmt cell can be typed and is an Enter stop | `TR_SALE.cs:9279-9295`, `TR_SALE.cs:12982-12986` | `apps/web/components/SaleItemsGrid.tsx:412-415` | DIFFERENT | - | The web shows the amount as text and Enter steps over it. The recorded grid note calls it "no stop", but WIN2-VERIFY-5 D2 saw the cursor stop there on the Lite desktop. An override box exists in the row's other fields. |
| SAL-013 | LType cell | `TR_SALE.cs:9235-9239` | `apps/web/components/SaleItemsGrid.tsx:416-432` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | A list of G, N, K, P instead of one typed letter. |
| SAL-014 | LbrRate cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:433` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | Headed "Making/g". |
| SAL-015 | LbrAmt cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:434` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | Entry with no rate. An amount beside a rate has its own row under Calculation. |
| SAL-016 | OthAmt cell | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:435` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-017 | TotAmt, Tax% and NetAmt cells at the end of the row | `TR_SALE.cs:9279-9295` | `apps/web/components/SaleItemsGrid.tsx:440-454` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-018 | Touch cell hidden on Lite | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:437` | WEB-CHANGE | - | Recorded in desktop-adaptations.md (B157): the web still shows Touch%; the Lite save blanks a typed touch. |
| SAL-019 | Lbr% cell hidden on Lite | `TR_SALE.cs:8963-8979` | `apps/web/components/SaleItemsGrid.tsx:438` | WEB-CHANGE | - | Recorded in desktop-adaptations.md (Sales item grid, U209): Lbr% stays as a cell off the Enter path. |
| SAL-020 | RtWith cell (installer hides it; the lab company showed it) | `TR_SALE.cs:9090`, `TR_SALE.cs:8963-8979` | `apps/web/app/(app)/txn/sales/page.tsx:201` | NOT-PROVEN | - | In the row's other fields as Rate With, blank meaning N. WIN2-VERIFY-5 D2 saw it as an Enter stop in a company with no RtWith row in COL_MAST. |
| SAL-021 | HUID 2, 3, 4 kept on the row | `TR_SALE.cs:12526-12532` | `apps/web/app/(app)/txn/sales/page.tsx:213`, `apps/web/lib/saleTagScan.ts:112-118` | NOT-PROVEN | - | In the row's other fields; no test opens them. |
| SAL-022 | Column widths, headings and alignment of the item grid | `TR_SALE.cs:8648-8979` | `apps/web/components/SaleItemsGrid.tsx:320-347` | NOT-PROVEN | - | Headings differ in wording (Making/g for LbrRate, Gross for GrWt). Looks only. |
| SAL-023 | Extra Fine and Total cells after NetAmt | `TR_SALE.cs:9007-9052` | `apps/web/components/SaleItemsGrid.tsx:343-345`, `apps/web/components/SaleItemsGrid.tsx:455-456` | NOT-PROVEN | - | The web repeats fine and the row net as read-only cells the desktop row does not have. |
| SAL-024 | Total row under the grid: Pcs, GrWt, LsWt, NetWt | `TR_SALE.cs:9007-9052` | `apps/web/app/(app)/txn/sales/page.tsx:1391-1394` | MISSING | - | The desktop shows a live "Total :" row. The web footer shows only Taxable, Tax and Total, so the operator cannot check weight and pieces. |
| SAL-025 | Total row under the grid: ItAmt, LbrAmt, OthAmt, TotAmt, NetAmt | `TR_SALE.cs:9033-9040` | `apps/web/app/(app)/txn/sales/page.tsx:1391-1394` | MISSING | - | Only the bill's Net is shown (totals tiles); item, labour and other amounts have no column totals. |
| SAL-026 | Maximum length of TagNo 15, ItCode 5, Design and Size 20, Pcs 8 | `TR_SALE.cs:9193-9242` | `apps/web/components/SaleItemsGrid.tsx:371-401` | DIFFERENT | - | No limit in the web cells except HuId. |
| SAL-027 | Maximum length 10 of weight, rate and amount cells | `TR_SALE.cs:9279-9317` | `apps/web/components/SaleItemsGrid.tsx:402-411`, `apps/web/components/SaleItemsGrid.tsx:433-438` | DIFFERENT | - | No limit in the web cells. |
| SAL-028 | ItCode is read-only on a tagged row | `TR_SALE.cs:9196-9198` | `apps/web/components/SaleItemsGrid.tsx:384-397` | DIFFERENT | - | The web lets the operator change the item of a scanned tag, so a bill can carry another item than the tag. |
| SAL-029 | Pcs is read-only on a tagged row | `TR_SALE.cs:9244-9246` | `apps/web/components/SaleItemsGrid.tsx:401` | DIFFERENT | - | The web cell stays editable. |
| SAL-030 | Ctrl+I unlocks ItCode or Pcs on a tagged row | `TR_SALE.cs:11814-11822` | - | MISSING | - | No need today because the web never locks them; belongs with the two rows above. |
| SAL-031 | A new row opens with the company LType | `TR_SALE.cs:9064` | `apps/web/lib/lineRecalc.ts:425-434`, `apps/web/components/SaleItemsGrid.tsx:419` | SAME | `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-032 | A new row opens with the user's employee when EMP_AS_USER is Y | `TR_SALE.cs:9091-9093` | - | WEB-CHANGE | - | Recorded in desktop-adaptations.md (G108): the row's employee stays blank and the save uses the bill's. |
| SAL-033 | Row number (Sr) column | `TR_SALE.cs:9063` | `apps/web/components/SaleItemsGrid.tsx:367-371` | DIFFERENT | - | The web grid has no Sr column. Looks only. |

## Grids: item grid keys

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-034 | Enter walk Tag, Item, Print Name, Design, Size, HuId, Pcs, GrWt | `TR_SALE.cs:12207-12211`, `TR_SALE.cs:13012-13017` | `apps/web/components/SaleItemsGrid.tsx:44-99` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-035 | Enter walk NetWt, Rate, LType, LbrRate, LbrAmt, OthAmt, TotAmt, Tax%, NetAmt | `TR_SALE.cs:13012-13017` | `apps/web/components/SaleItemsGrid.tsx:44-99` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | The ItAmt stop is counted in its own row. |
| SAL-036 | Enter with a blank TagNo goes to ItCode | `TR_SALE.cs:12223-12225` | `apps/web/components/SaleItemsGrid.tsx:264-288` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-037 | Enter on NetAmt opens the next row at TagNo | `TR_SALE.cs:12989-13010` | `apps/web/components/SaleItemsGrid.tsx:289-300` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-038 | Enter on GrWt 0 stays, unless the item is priced per piece | `TR_SALE.cs:12939-12943` | `apps/web/components/SaleItemsGrid.tsx:275-281` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-039 | Enter on GrWt opens the stone grid at its last row | `TR_SALE.cs:12955-12961` | `apps/web/components/SaleItemRowExtras.tsx:65-70` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-040 | Enter on GrWt of a tagged row | `TR_SALE.cs:12939-12961` | `apps/web/components/SaleItemsGrid.tsx:275-281` | ASK-WIN | - | Source and web both open the stone grid; WIN2-VERIFY-5 D2 says it did not open on a tagged row. Steps: Lite, Sales, book 026, any party, scan an in-stock tag without stones, press Enter until GrWt, press Enter once. Read which cell has the cursor: stone ItCode or NetWt. |
| SAL-041 | Left and Right arrows change the cell | `TR_SALE.cs:12122-12160` | `apps/web/components/SaleItemsGrid.tsx:253-287` | DIFFERENT | - | The desktop moves on the first press. The web moves only when the caret is at the edge of the text, so a selected cell needs two presses. |
| SAL-042 | Up and Down arrows change the row | `TR_SALE.cs:12162-12204` | `apps/web/components/GridKeyboard.tsx:47-53` | SAME | `apps/web/test/gridKeyboard.test.ts` | - |
| SAL-043 | Click on a cell to edit it | `TR_SALE.cs:9118-9141` | `apps/web/components/SaleItemsGrid.tsx:307-317` | NOT-PROVEN | - | Plain input boxes. |
| SAL-044 | Ctrl+D without the delete right on an old bill: "You Have No Rights....." | `TR_SALE.cs:11827-11830` | `apps/web/app/(app)/txn/sales/page.tsx:380-386` | MISSING | - | The web lets a user without the delete right drop a bill line in an edit. The server's Sales edit has no such check either (Wh Sales has one, `apps/api/src/modules/sales/wholesaleDetailRows.ts:344`). |
| SAL-045 | Ctrl+D asks "This Row Record will Removed permantley ?" | `TR_SALE.cs:11832` | `apps/web/app/(app)/txn/sales/page.tsx:380-381` | DIFFERENT | - | The web asks "Remove this item row?". |
| SAL-046 | Ctrl+D clears the row | `TR_SALE.cs:11862-11880` | `apps/web/app/(app)/txn/sales/page.tsx:382-384` | NOT-PROVEN | - | The web removes the row and closes the gap; the desktop leaves an empty row. The saved bill is the same. |
| SAL-047 | Ctrl+D removes the row's stones | `TR_SALE.cs:11845-11860` | `apps/web/app/(app)/txn/sales/page.tsx:382-384` | NOT-PROVEN | - | Stones live on the row and go with it. |
| SAL-048 | "Please Save This Voucher Then Effect...." after Ctrl+D | `TR_SALE.cs:11881` | `apps/web/app/(app)/txn/sales/page.tsx:379-387` | MISSING | - | No message after the row is removed. |
| SAL-049 | Ctrl+D gives an approval line back at once (APR_DETL, BAR_DETL) | `TR_SALE.cs:11834-11842` | `apps/api/src/modules/sales/sales.ts:2256-2283` | DIFFERENT | - | The web gives it back in the save. After the save the state is the same; before it the web is safer. |
| SAL-050 | "x" button removes the row without a question | `TR_SALE.cs:11832` | `apps/web/components/SaleItemsGrid.tsx:458`, `apps/web/app/(app)/txn/sales/page.tsx:1317` | DIFFERENT | - | The desktop never removes a row without asking. |
| SAL-051 | "+ Add line" button | `TR_SALE.cs:12994-13001` | `apps/web/app/(app)/txn/sales/page.tsx:1383-1389` | NOT-PROVEN | - | Extra on the web beside the Enter path. |
| SAL-052 | Esc in the grid | `TR_SALE.cs:11813-11830` | `apps/web/app/(app)/txn/sales/page.tsx:387`, `apps/web/components/GridKeyboard.tsx:47` | NOT-PROVEN | - | The web goes to Cash. Desktop form keys are part B. |

## Grids: tag scan and tag help

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-053 | Tag is looked up in stock (last movement in, not issued to an employee) | `TR_SALE.cs:12223-12236` | `apps/api/src/modules/masters/lookup.ts:396-450` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-054 | A tag that is not in stock opens the tag help | `TR_SALE.cs:12237-12266` | `apps/web/components/LookupPicker.tsx:306-332` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-055 | Tag help columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp | `TR_SALE.cs:12249-12262` | `apps/web/lib/lookupHelp.ts:118-130` | SAME | `apps/web/test/lookupHelp.test.ts` | - |
| SAL-056 | A pick from the tag help fills the row | `TR_SALE.cs:12268-12289` | `apps/web/components/LookupPicker.tsx:396-402`, `apps/web/app/(app)/txn/sales/page.tsx:431-469` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-057 | Tag lookup and help only offer the book's item type | `TR_SALE.cs:12234`, `TR_SALE.cs:12249` | `apps/api/src/modules/masters/lookup.ts:396-450` | DIFFERENT | - | The installer's Gold Tax Invoice book 026 has item type G, so the desktop refuses a silver tag there. The web offers every tag in every book. |
| SAL-058 | "Duplicate Tag No" | `TR_SALE.cs:12299-12306` | `apps/web/app/(app)/txn/sales/page.tsx:434-438` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-059 | Several instances of one tag in stock open a help | `TR_SALE.cs:12311-12342` | `apps/api/src/modules/sales/saleTagScan.ts:147-152` | WEB-CHANGE | - | Recorded in desktop-adaptations.md (Tag scan instance): the web reads the newest one in stock. |
| SAL-060 | Typing N lists the loose pieces taken back into stock and fills the row from the pick | `TR_SALE.cs:12234-12342` | `apps/api/src/modules/masters/lookup.ts:391-419`, `apps/api/src/modules/sales/saleTagScan.ts:113-160` | MISSING | - | WIN2-VERIFY-5 D2 used it on the Lite desktop (N, Enter, pick a returned piece). The web leaves TAG_NO N out of the Sales tag list, so a returned loose piece must be typed by hand and its lot serial is lost. |
| SAL-061 | Scan fills ItCode, Counter, Design, Size, HuId | `TR_SALE.cs:12350`, `TR_SALE.cs:12380-12385` | `apps/web/lib/saleTagScan.ts:89-98` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-062 | Scan fills Print Name from the tag's remark, else the item name | `TR_SALE.cs:12352-12368` | `apps/api/src/modules/sales/saleTagScan.ts:258`, `apps/web/lib/saleTagScan.ts:121` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-063 | Scan fills Pcs, GrWt, NetWt | `TR_SALE.cs:12387-12392` | `apps/web/lib/saleTagScan.ts:127-131` | SAME | `apps/web/test/saleTagScan.test.ts` | - |
| SAL-064 | LsWt = GrWt - NetWt when the tag has none | `TR_SALE.cs:12395-12397` | `apps/api/src/modules/sales/saleTagScan.ts:176-178` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-065 | Tag weights kept for TAG_GWT and TAG_NWT | `TR_SALE.cs:12390-12394` | `apps/web/lib/saleTagScan.ts:100-101` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-066 | Hidden tag cells (Ghat, Touch, Wastage, Bag, Style) end blank on Lite | `TR_SALE.cs:9148-9172`, `TR_SALE.cs:12399-12407` | `apps/api/src/modules/sales/saleLiteMrp.ts:40-99` | SAME | `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | The web applies the end state of the Enter walk. |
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
| SAL-081 | Scan loads the tag's stones | `TR_SALE.cs:12538-12582` | `apps/api/src/modules/sales/saleTagScan.ts:180-206`, `apps/web/app/(app)/txn/sales/page.tsx:462-463` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | - |
| SAL-082 | F1 on TagNo lists the party's order tags | `TR_SALE.cs:11889-11909` | `apps/web/components/SaleItemsGrid.tsx:371-383` | MISSING | - | F1 on the web opens the ordinary tag help. The desktop list is the tags of this customer's open sales orders with order number, name, weights and MRP. |
| SAL-083 | A picked order tag carries the order number into the bill line | `TR_SALE.cs:11938-11951` | `apps/web/app/(app)/txn/sales/page.tsx:426-469` | MISSING | - | Without the link the web bill does not mark the order line as sold (TAG_SALE), so the order stays pending. The writer accepts the fields but no Sales screen control fills them. |
| SAL-084 | A picked order tag of a "tag stock less" order copies the order line and its stones | `TR_SALE.cs:11954-12064` | `apps/web/app/(app)/txn/sales/page.tsx:426-469` | MISSING | - | The agreed rate and labour of the order do not come over. |

## Grids: item code, item help and print name

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-085 | Item code is looked up on Enter | `TR_SALE.cs:12658-12661` | `apps/web/components/LookupPicker.tsx:306-332` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-086 | Blank or unknown code opens the item help | `TR_SALE.cs:12661-12695` | `apps/web/components/LookupPicker.tsx:323-325` | NOT-PROVEN | `apps/web/test/features/modules/salesInvoice.mjs` | The shared box does it, and the Sales test proves only that an unknown item is not saved. |
| SAL-087 | Item help columns ItemName, ItCode, Group, sorted by name | `TR_SALE.cs:12663-12680` | `apps/web/lib/lookupHelp.ts:64-71`, `apps/api/src/modules/masters/lookup.ts:244-254` | SAME | `apps/web/test/lookupHelp.test.ts` | - |
| SAL-088 | Item lookup and help only offer the book's item type | `TR_SALE.cs:12659`, `TR_SALE.cs:12663` | `apps/api/src/modules/masters/lookup.ts:244-254` | DIFFERENT | - | On the installer's book 026 (type G) the desktop refuses a silver item. The web accepts any item, so a silver sale can land in the gold tax book. |
| SAL-089 | Items with BULK_SALE N are refused without a tag | `TR_SALE.cs:12659`, `TR_SALE.cs:12663` | `apps/api/src/modules/masters/lookup.ts:244-254` | NOT-PROVEN | - | No Lite screen binds BULK_SALE; only an imported company can hold N. |
| SAL-090 | Item pick keeps the item's rate type | `TR_SALE.cs:12700` | `apps/web/components/SaleItemRowExtras.tsx:51-55` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-091 | A per-piece item turns the last row's LType to P | `TR_SALE.cs:12701-12704` | `apps/web/components/SaleItemRowExtras.tsx:49-64` | MISSING | - | The web keeps the company LType (G), so a labour rate is multiplied by weight instead of pieces. |
| SAL-092 | Day rate fills the rate when an untagged item is chosen | `TR_SALE.cs:12719-12753` | `apps/web/components/SaleItemRowExtras.tsx:49-64` | MISSING | - | The desktop reads the group rate of the bill date and fills ItRate. On the web the operator must type the rate; only a scanned tag gets it. |
| SAL-093 | The item's standard labour rate fills LbrRate on a new row | `TR_SALE.cs:12760-12773` | `apps/web/components/SaleItemRowExtras.tsx:49-64` | MISSING | - | ITEM_MAST.IT_LBR_RATE is not used, so labour stays 0 until typed. |
| SAL-094 | Item pick fills an empty Print Name with the item name | `TR_SALE.cs:12810-12812` | `apps/web/components/SaleItemRowExtras.tsx:49-55` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-095 | Cursor goes to Print Name after the item | `TR_SALE.cs:12819` | `apps/web/components/SaleItemRowExtras.tsx:60-63` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-096 | Print Name shows the text of the row the cursor is on | `TR_SALE.cs:16591` | `apps/web/components/SaleItemRowExtras.tsx:98-111` | NOT-PROVEN | - | - |
| SAL-097 | "Itm : name" label with HUID 2 to 4 | `TR_SALE.cs:16575-16589`, `TR_SALE.cs:12525`, `TR_SALE.cs:12758` | `apps/web/components/SaleItemRowExtras.tsx:89-133` | MISSING | - | The row shows only the item code; the name can be read in Print Name. |
| SAL-098 | Item stock of an untagged row "P= G= N=" | `TR_SALE.cs:12815-12817`, `TR_SALE.cs:13043-13048` | `apps/web/components/SaleItemRowExtras.tsx:89-133` | MISSING | - | The desktop shows pieces, gross and net in stock on the bill date. The web shows no stock before a loose item is sold. |
| SAL-099 | Item stock of a tagged row | `TR_SALE.cs:12536`, `TR_SALE.cs:13058-13063` | `apps/web/components/SaleItemRowExtras.tsx:89-133` | MISSING | - | Same label for the tag's item. |
| SAL-100 | "Itm Stk :" when the item has no stock | `TR_SALE.cs:13050-13053` | `apps/web/components/SaleItemRowExtras.tsx:89-133` | MISSING | - | - |
| SAL-101 | Tag picture of the row | `TR_SALE.cs:16650`, `TR_SALE.cs:16666-16767` | `apps/web/components/SaleItemRowExtras.tsx:89-133` | MISSING | - | No picture on the Sales screen. The web has a tag image store (`apps/web/components/EntityImagePanel.tsx:21`) that this screen does not use. |
| SAL-102 | F1 on ItRate lists the customer's order rates | `TR_SALE.cs:12067-12088` | `apps/web/components/SaleItemsGrid.tsx:411` | MISSING | - | No key on the web rate cell. |
| SAL-103 | A picked order rate fills rate, labour rate, labour amount and ghat | `TR_SALE.cs:12090-12107` | `apps/web/components/SaleItemsGrid.tsx:411` | MISSING | - | A rate fixed in a sales order must be looked up and typed by hand. |

## Grids: stone grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-104 | Stone grid columns ItCode, ItName, Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt | `TR_SALE.cs:8015-8053` | `apps/web/lib/saleStones.ts:18-28`, `apps/web/components/SaleStoneGrid.tsx:92-101` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-105 | Diamond, LbrRate and LbrAmt columns stay hidden | `TR_SALE.cs:8038-8053` | `apps/web/lib/saleStones.ts:18-28` | WEB-CHANGE | - | Recorded in desktop-adaptations.md (Stone sub-grid columns). |
| SAL-106 | Stones follow the row the cursor is on | `TR_SALE.cs:16592-16631` | `apps/web/components/SaleItemRowExtras.tsx:120-124` | NOT-PROVEN | - | - |
| SAL-107 | Enter walks the stone cells to NetAmt | `TR_SALE.cs:8307-8309` | `apps/web/components/SaleStoneGrid.tsx:73-81` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-108 | Enter on NetAmt opens the next stone row | `TR_SALE.cs:8286-8305` | `apps/web/components/SaleStoneGrid.tsx:82-88` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-109 | Enter on a blank ItCode returns to NetWt of the item row | `TR_SALE.cs:8199-8206` | `apps/web/components/SaleStoneGrid.tsx:69-72`, `apps/web/components/SaleItemRowExtras.tsx:125-128` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-110 | Unknown stone code opens the item help | `TR_SALE.cs:8208-8234` | `apps/web/components/SaleStoneGrid.tsx:115-136` | NOT-PROVEN | - | - |
| SAL-111 | A typed stone item fills name, Rate (OTH_RATE) and Con% (CON_PRC) on the last row | `TR_SALE.cs:8236-8246` | `apps/web/lib/saleStones.ts:143-159` | SAME | `apps/web/test/saleStones.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-112 | A stone item picked from the help gets the same Rate and Con% | `TR_SALE.cs:8223-8246` | `apps/api/src/modules/masters/lookup.ts:244-261`, `apps/web/components/LookupPicker.tsx:396-402`, `apps/web/lib/saleStones.ts:154-157` | DIFFERENT | - | The help rows carry no OTH_RATE or CON_PRC, and the cursor moves on to ItName, so both stay 0. The stone weight is then not taken off NetWt and the stone is not charged. The recorded note says the web fills them on either path; the code does not. |
| SAL-113 | Ctrl+D removes a stone row | `TR_SALE.cs:8125-8150` | `apps/web/components/SaleStoneGrid.tsx:61-63` | DIFFERENT | - | Recorded as "no Ctrl+D row delete yet" in desktop-adaptations.md, not as a decision. A row must be blanked by hand. |
| SAL-114 | Arrow keys in the stone grid | `TR_SALE.cs:8156-8194` | `apps/web/components/SaleStoneGrid.tsx:61-62` | MISSING | - | Only Enter is handled. |
| SAL-115 | Length limits in the stone grid (code 5, name 50, Pcs 6, others 10) | `TR_SALE.cs:8379-8431` | `apps/web/components/SaleStoneGrid.tsx:140-157` | DIFFERENT | - | Only P/W is limited to 1. |
| SAL-116 | KrWt takes the typed Weight | `TR_SALE.cs:8489-8491`, `TR_SALE.cs:8475-8479` | `apps/web/lib/saleStones.ts:49-50`, `apps/web/components/SaleStoneGrid.tsx:56-60` | DIFFERENT | - | The web recalculates at each key, so KrWt keeps the first digit: typing 1.25 leaves KrWt 1. The wrong figure is saved in SL_IDTL.KR_WT and lowers the karigar net weight. |
| SAL-117 | ConWt = Weight x Con% | `TR_SALE.cs:8493-8499` | `apps/web/lib/saleStones.ts:51-52` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-118 | KrConWt = KrWt x Con% | `TR_SALE.cs:8501-8507` | `apps/web/lib/saleStones.ts:53-54` | SAME | `apps/web/test/saleStones.test.ts` | The formula is the same; its input is wrong when typed (row above). |
| SAL-119 | ItAmt by pieces or weight when P/W is blank | `TR_SALE.cs:8509-8517` | `apps/web/lib/saleStones.ts:56-59` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-120 | ItAmt by pieces when P/W is P | `TR_SALE.cs:8520-8522` | `apps/web/lib/saleStones.ts:60` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-121 | ItAmt by weight for any other P/W | `TR_SALE.cs:8524-8526` | `apps/web/lib/saleStones.ts:61` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-122 | P/W P with a rate between 0.5 and 1 | `TR_SALE.cs:8520` | `apps/web/lib/saleStones.ts:60` | DIFFERENT | - | The desktop rounds the rate before testing it (0.60 counts as 1), the web cuts it (0.60 counts as 0) and then prices by weight. |
| SAL-123 | Stone LbrAmt by pieces, else weight | `TR_SALE.cs:8528-8536` | `apps/web/lib/saleStones.ts:62-64` | NOT-PROVEN | - | Both labour columns are hidden on Lite; tags can still carry them. |
| SAL-124 | Stone NetAmt = ItAmt + LbrAmt | `TR_SALE.cs:8539-8541` | `apps/web/lib/saleStones.ts:65-67` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-125 | Sum of ConWt goes to LsWt and NetWt of the item row | `TR_SALE.cs:8557-8561` | `apps/web/lib/saleStones.ts:93-96`, `apps/web/components/SaleItemRowExtras.tsx:77-78` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-126 | Sum of KrConWt goes to KrNwt | `TR_SALE.cs:8563-8566` | `apps/web/lib/saleStones.ts:97`, `apps/web/components/SaleItemRowExtras.tsx:79-80` | SAME | `apps/web/test/saleStones.test.ts` | - |
| SAL-127 | Sum of NetAmt goes to OthAmt | `TR_SALE.cs:8568-8570` | `apps/web/lib/saleStones.ts:98`, `apps/web/components/SaleItemRowExtras.tsx:81` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3f.mjs` | - |
| SAL-128 | Sums of 0 leave the item row as it was | `TR_SALE.cs:8557-8570` | `apps/web/lib/saleStones.ts:93-98` | SAME | `apps/web/test/saleStones.test.ts` | - |

## Grids: UPI

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-129 | UPI columns AcCode, bank name, type, id, amount | `TR_SALE.cs:6640-6655` | `apps/web/components/SaleResidualPanel.tsx:132-155` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | The web table has no headings. |
| SAL-130 | UPI rows open when the UPI total row is entered | `TR_SALE.cs:6627-6666` | `apps/web/components/SaleResidualPanel.tsx:159-173` | DIFFERENT | - | The web has a permanent table with a "+ UPI row" button. Looks and keys only. |
| SAL-131 | UPI total = rows with an account and an amount | `TR_SALE.cs:6784-6797` | `apps/web/components/SaleResidualPanel.tsx:33-38` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-132 | AcCode fills the bank name | `TR_SALE.cs:6914`, `TR_SALE.cs:6962-6963` | `apps/web/components/SaleResidualPanel.tsx:44-57` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-133 | Unknown UPI account opens the bank account help (groups 02, 19, 22, 23) | `TR_SALE.cs:6916-6960` | `apps/web/components/SaleResidualPanel.tsx:44-57`, `apps/api/src/modules/sales/saleResiduals.ts:117-126` | MISSING | - | The web leaves the name blank, says nothing and saves the row. The server checks the card and cheque account but not the UPI one. |
| SAL-134 | F1 inside that help makes a new account | `TR_SALE.cs:6945-6951` | `apps/web/components/SaleResidualPanel.tsx:73-83` | MISSING | - | - |
| SAL-135 | UPI type must be a known one, else the type help opens | `TR_SALE.cs:6965-6993` | `apps/web/components/SaleResidualPanel.tsx:147` | MISSING | - | The web accepts any text, so spellings of one type can split. |
| SAL-136 | F1 on UPI type allows a new type | `TR_SALE.cs:6829-6833` | `apps/web/components/SaleResidualPanel.tsx:74-76` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | On the web the key only shows "(add type)", because any type is accepted. |
| SAL-137 | "This UpiId already Exist In Book No = .." | `TR_SALE.cs:6998-7007` | `apps/api/src/modules/sales/saleSaveChecks.ts:227-245` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | The same text, shown at Save instead of when leaving the cell. |
| SAL-138 | Enter on amount 0 stays in the amount | `TR_SALE.cs:7011-7029` | `apps/web/components/SaleResidualPanel.tsx:149-154` | MISSING | - | Enter is not handled in the UPI table. |
| SAL-139 | Enter on an amount opens the next UPI row | `TR_SALE.cs:7014-7026` | `apps/web/components/SaleResidualPanel.tsx:149-173` | MISSING | - | The operator clicks "+ UPI row". |
| SAL-140 | Enter on a blank AcCode closes the grid and returns to the totals | `TR_SALE.cs:6902-6912` | `apps/web/components/SaleResidualPanel.tsx:73-83` | MISSING | - | - |
| SAL-141 | Ctrl+D removes a UPI row after the question | `TR_SALE.cs:6836-6849` | `apps/web/components/SaleResidualPanel.tsx:77-81` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-142 | "Please Save This Voucher Then Effect...." after Ctrl+D on UPI | `TR_SALE.cs:6851` | `apps/web/components/SaleResidualPanel.tsx:81` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-143 | Arrow keys in the UPI grid | `TR_SALE.cs:6855-6892` | `apps/web/components/SaleResidualPanel.tsx:73-83` | MISSING | - | - |
| SAL-144 | Length limits in the UPI grid (AcCode 10, name 50, type and id 25, amount 10) | `TR_SALE.cs:6734-6752` | `apps/web/components/SaleResidualPanel.tsx:91-99` | DIFFERENT | - | No limits on the web. |

## Grids: credit note

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-145 | Credit note rows with number and amount | `TR_SALE.cs:6321-6327` | `apps/web/components/SaleResidualPanel.tsx:174-196` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-146 | Number help: this customer's sales returns with an open balance | `TR_SALE.cs:6529-6559` | `apps/web/components/SaleResidualPanel.tsx:179` | MISSING | - | The desktop lists party, number, date, note amount and used amount. The web box is free text with no list, no check that the note exists and no check that it is this customer's. |
| SAL-147 | A known number fills the open amount | `TR_SALE.cs:6564-6583` | `apps/web/components/SaleResidualPanel.tsx:180` | MISSING | - | The operator must know and type the amount. |
| SAL-148 | The note's year, book, location and account are stored with the bill | `TR_SALE.cs:6552-6556`, `TR_SALE.cs:6565-6581` | `apps/web/components/SaleResidualPanel.tsx:203`, `apps/web/lib/saleResidual.ts:98-100`, `apps/api/src/modules/sales/saleResiduals.ts:312-326` | DIFFERENT | - | A note typed on the web is saved with a blank year and book. The used amount is matched on year and book (`apps/api/src/modules/sales/saleSaveChecks.ts`:204-207), so the same credit note can be used again on the next bill. The test sends the year and book by hand and does not see this. |
| SAL-149 | "Cant Insert Mor Then CreditNot Value ..." | `TR_SALE.cs:6587-6594` | `apps/api/src/modules/sales/saleSaveChecks.ts:198-226` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts` | Same text, shown at Save. |
| SAL-150 | F1 on the number opens a new Sales Return or Credit Note | `TR_SALE.cs:6469-6506` | `apps/web/components/SaleResidualPanel.tsx:179` | MISSING | - | Recorded in desktop-adaptations.md (G201) as "Not done", not as a decision. |
| SAL-151 | Enter on the amount opens the next row | `TR_SALE.cs:6596-6614` | `apps/web/components/SaleResidualPanel.tsx:180-208` | MISSING | - | - |
| SAL-152 | Enter on a blank number closes the grid and returns to the totals | `TR_SALE.cs:6514-6523` | `apps/web/components/SaleResidualPanel.tsx:179` | MISSING | - | - |
| SAL-153 | Arrow keys and length limits (8 and 10) in the credit note grid | `TR_SALE.cs:6381-6390`, `TR_SALE.cs:6442-6467` | `apps/web/components/SaleResidualPanel.tsx:91-99` | MISSING | - | - |
| SAL-154 | Credit note total goes to the bill | `TR_SALE.cs:6410-6414` | `apps/web/components/SaleResidualPanel.tsx:36` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |

## Grids: order advance

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-155 | Order rows with number and amount | `TR_SALE.cs:7058-7064` | `apps/web/components/SaleResidualPanel.tsx:209-232` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-156 | Number help lists orders with an open advance | `TR_SALE.cs:7225-7241` | `apps/web/components/SaleOrderAdvanceField.tsx:29-55` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | In the "Ord No (advance)" box above the table; the table's own number cell has no help. |
| SAL-157 | Amount = advance less what was used | `TR_SALE.cs:7273-7292` | `apps/web/components/SaleOrderAdvanceField.tsx:37-42` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-158 | Second and later orders get the same help and amount | `TR_SALE.cs:7225-7292` | `apps/web/components/SaleResidualPanel.tsx:213-218` | DIFFERENT | - | Rows of the order table are typed by hand with a fixed book SOR. A company whose order book has another code gets "sales order not found" until the book is typed. |
| SAL-159 | "Duplicate Order No" | `TR_SALE.cs:7250-7258` | `apps/web/components/SaleResidualPanel.tsx:63-71`, `apps/web/lib/saleResidual.ts:114-123` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `apps/api/test/saleResiduals.test.ts` | - |
| SAL-160 | More than the open advance: "Cant Insert Mor Then Order Value ..." | `TR_SALE.cs:7295-7303` | `apps/api/src/modules/sales/saleResiduals.ts:219-263` | WEB-CHANGE | - | Owner decision 3B (order advance confirmation, `orchestration/lite-finish/WP-T5.md` G16): the web asks for a confirmation, written to the audit trail, instead of refusing. |
| SAL-161 | An order of another customer | `TR_SALE.cs:7229` | `apps/api/src/modules/sales/saleResiduals.ts:246-247` | WEB-CHANGE | - | The desktop lists every party's orders. Owner decision 3B (`orchestration/lite-finish/WP-T5.md` G16): the web asks for a confirmation. |
| SAL-162 | Enter opens the next row, blank number returns to the totals | `TR_SALE.cs:7211-7219`, `TR_SALE.cs:7311-7323` | `apps/web/components/SaleResidualPanel.tsx:213-218` | MISSING | - | - |
| SAL-163 | Arrow keys and length limits (8 and 10) in the order grid | `TR_SALE.cs:7118-7127`, `TR_SALE.cs:7178-7203` | `apps/web/components/SaleResidualPanel.tsx:91-99` | MISSING | - | - |
| SAL-164 | Order advance total goes to the bill | `TR_SALE.cs:7141-7151` | `apps/web/components/SaleResidualPanel.tsx:37` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |

## Grids: old gold and silver

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-165 | Old gold on a T book through the linked purchase | `TR_SALE.cs:7336-7421` | `apps/web/app/(app)/txn/sales/page.tsx:1255-1258` | WEB-CHANGE | - | Owner decision 2B and desktop-adaptations.md (Several linked old-gold purchases). The rows below are the in-bill grid of a book that is not T (Estimate 032). |
| SAL-166 | ItCode cell with item lookup and help | `TR_SALE.cs:7565-7591` | `apps/web/components/SaleOldGoldGrid.tsx:144-151` | MISSING | - | Free text of 5 letters: no list, no name, and an unknown code is accepted. |
| SAL-167 | ItName of the old metal | `TR_SALE.cs:7593` | `apps/web/components/SaleOldGoldGrid.tsx:192`, `apps/web/components/SaleOldGoldGrid.tsx:123-133` | MISSING | - | A Description box in the row's other fields stays blank. |
| SAL-168 | Item type of the old metal from the item | `TR_SALE.cs:7594` | `apps/web/components/SaleOldGoldGrid.tsx:138-143`, `apps/web/components/SaleOldGoldGrid.tsx:88` | DIFFERENT | - | The web asks Gold or Silver by hand. The choice and the item code can disagree. |
| SAL-169 | Pcs, GrWt, Touch, Rate cells | `TR_SALE.cs:7720-7742` | `apps/web/components/SaleOldGoldGrid.tsx:152-156` | NOT-PROVEN | - | - |
| SAL-170 | LsWt cell | `TR_SALE.cs:7364-7366`, `TR_SALE.cs:7827-7831` | `apps/web/components/SaleOldGoldGrid.tsx:187` | DIFFERENT | - | Only as "Other Wt" in the row's other fields, and it changes nothing. |
| SAL-171 | NetWt = GrWt - LsWt | `TR_SALE.cs:7821-7831` | `apps/web/components/SaleOldGoldGrid.tsx:101-102`, `apps/web/components/SaleOldGoldGrid.tsx:154` | DIFFERENT | - | The web does not work out NetWt. A row with only GrWt has value 0 and is not saved. |
| SAL-172 | Fine shown in the row | `TR_SALE.cs:7374-7375`, `TR_SALE.cs:7833-7839` | `apps/web/components/SaleOldGoldGrid.tsx:123-133` | MISSING | - | The fine is used in the value but not shown. |
| SAL-173 | Fine = NetWt x Touch / 100, else NetWt | `TR_SALE.cs:7833-7839` | `packages/core/src/oldGold.ts:64-69` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-174 | Con% and ConWt hidden in the installer | `TR_SALE.cs:7403-7412` | `apps/web/components/SaleOldGoldGrid.tsx:188-189` | NOT-PROVEN | - | The web keeps them in the row's other fields. |
| SAL-175 | ConWt from Con% above 100 | `TR_SALE.cs:7843-7851` | `packages/core/src/oldGold.ts:89` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-176 | ConWt from Con% up to 100 | `TR_SALE.cs:7866-7874` | `packages/core/src/oldGold.ts:90` | SAME | `packages/core/test/oldGold.test.ts` | - |
| SAL-177 | Rate type starts as F | `TR_SALE.cs:7429` | `apps/web/components/SaleOldGoldGrid.tsx:42` | DIFFERENT | - | The web row starts blank. The value is the same, but the box and the saved ITM_RATE_TYPE are blank. |
| SAL-178 | "Please Slelect Rate type = N - Net Wise Or F - Fine Wise" | `TR_SALE.cs:7596-7600` | `apps/web/components/SaleOldGoldGrid.tsx:199-202` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-179 | Amount = NetWt x Rate for N, Fine x Rate for F, whole rupees | `TR_SALE.cs:7885-7893` | `packages/core/src/oldGold.ts:94-109` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-180 | F1 on an empty Rate fills the day rate / 10 | `TR_SALE.cs:7485-7504` | `apps/web/components/SaleOldGoldGrid.tsx:103-111` | MISSING | - | - |
| SAL-181 | Typed NetAmt on a row without a rate gives the rate | `TR_SALE.cs:7799-7810`, `TR_SALE.cs:7896-7906` | `apps/web/lib/saleResidual.ts:141-161` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs` | - |
| SAL-182 | Typed NetAmt on a row that has a rate changes the rate | `TR_SALE.cs:7799-7810`, `TR_SALE.cs:7896-7906` | `packages/core/src/oldGold.ts:127-138`, `apps/web/components/SaleOldGoldGrid.tsx:203-208` | DIFFERENT | - | The web lets the rate win, so an agreed round amount for old gold is ignored. It works only after the rate is cleared. |
| SAL-183 | OG with rate type N: touch from the day's gold rate | `TR_SALE.cs:7909-7913` | `apps/web/lib/saleResidual.ts:149-160` | SAME | `apps/web/test/features/modules/salesInvoiceResiduals.mjs`, `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-184 | OS with rate type N: touch from the day's silver rate | `TR_SALE.cs:7915-7917` | `apps/web/lib/saleResidual.ts:149-160` | SAME | `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-185 | Today's fine gold rate / 10 and silver rate / 1000 | `TR_SALE.cs:20598`, `TR_SALE.cs:20619` | `apps/web/components/SaleResidualPanel.tsx:250-268` | SAME | `packages/core/test/oldMetalGrid.test.ts` | - |
| SAL-186 | Which rate row is read: latest on or before the bill date, SR_NO 1 | `TR_SALE.cs:20601-20606` | `apps/api/src/modules/masters/rate.ts:31-34` | NOT-PROVEN | - | The web reads the latest row of one metal group with the highest SR_NO. The result is the same only when every row of the day holds the same fine rates. |
| SAL-187 | Ctrl+D asks, clears the row, "Record Is Deleted...." | `TR_SALE.cs:7467-7481` | `apps/web/components/SaleOldGoldGrid.tsx:159-165` | DIFFERENT | - | The web has only an x button that removes the row without a question. |
| SAL-188 | Enter walk and new row after NetAmt | `TR_SALE.cs:7603-7644` | `apps/web/components/SaleOldGoldGrid.tsx:103-111`, `apps/web/components/SaleOldGoldGrid.tsx:172-180` | MISSING | - | No Enter path in this grid; the operator uses Tab and "+ Add exchange". |
| SAL-189 | Enter on a blank ItCode returns to the totals | `TR_SALE.cs:7555-7563` | `apps/web/components/SaleOldGoldGrid.tsx:144-151` | MISSING | - | - |
| SAL-190 | Arrow keys and length limits in the old gold grid | `TR_SALE.cs:7512-7545`, `TR_SALE.cs:7709-7742` | `apps/web/components/SaleOldGoldGrid.tsx:103-111` | MISSING | - | Only ItCode is limited. |
| SAL-191 | Old gold total goes to the bill | `TR_SALE.cs:7929` | `apps/web/components/SaleOldGoldGrid.tsx:49`, `apps/web/app/(app)/txn/sales/page.tsx:1284` | SAME | `apps/api/test/salesInvoiceResiduals.db.test.ts` | - |

## Calculation: item row

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| SAL-192 | GrWt change: NetWt = GrWt - LsWt | `TR_SALE.cs:10311-10330` | `apps/web/components/SaleItemsGrid.tsx:474-482`, `apps/web/app/(app)/txn/sales/page.tsx:400-405` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-193 | GrWt change: KrNwt = GrWt - stone weight for the karigar | `TR_SALE.cs:10334` | `apps/api/src/modules/sales/sales.ts:1211-1214` | NOT-PROVEN | - | The web works it out at Save. After a stone edit the cell keeps the value of that moment, so a later GrWt change is not followed. |
| SAL-194 | LsWt change: NetWt = GrWt - LsWt | `TR_SALE.cs:10376-10394` | `apps/web/components/SaleItemsGrid.tsx:474-482` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-195 | NetWt typed: LsWt = GrWt - NetWt | `TR_SALE.cs:10541-10568` | `apps/web/components/SaleItemsGrid.tsx:474-482` | DIFFERENT | - | The web leaves LsWt as it was, so GrWt - LsWt no longer equals NetWt on the bill and in SL_DETL. |
| SAL-196 | Fine = NetWt on Lite, where touch and wastage are hidden | `TR_SALE.cs:10576-10587` | `apps/api/src/modules/sales/saleLiteMrp.ts:40-99` | SAME | `apps/api/test/saleLiteMrp.routes.db.test.ts` | - |
| SAL-197 | ItAmt = NetWt x rate, whole rupees half to even | `TR_SALE.cs:10759-10799` | `packages/core/src/saleLine.ts:93-146` | SAME | `packages/core/test/saleLine.test.ts`, `packages/core/test/saleAmount.test.ts` | - |
| SAL-198 | ItAmt by RtWith G or F | `TR_SALE.cs:10654-10755`, `TR_SALE.cs:10788-10799` | `packages/core/src/saleLine.ts:102-115` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-199 | ItAmt for rate type K (per kg) and 1 (per 10 g) | `TR_SALE.cs:10803-10807` | `packages/core/src/saleLine.ts:111-112` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-200 | ItAmt for rate type P (per piece) | `TR_SALE.cs:10811` | `packages/core/src/saleLine.ts:101` | SAME | `packages/core/test/saleAmount.test.ts` | - |
| SAL-201 | A weight, pieces or rate change prices the row again and drops a typed amount | `TR_SALE.cs:10318`, `TR_SALE.cs:10548`, `TR_SALE.cs:10680`, `TR_SALE.cs:10759-10766` | `packages/core/src/saleLine.ts:223-226` | SAME | `packages/core/test/saleLine.test.ts` | - |
| SAL-202 | Typed ItAmt gives ItRate = ItAmt / weight | `TR_SALE.cs:10819-10874`, `TR_SALE.cs:12982-12986` | `packages/core/src/saleLine.ts:141-143`, `apps/web/app/(app)/txn/sales/page.tsx:228` | DIFFERENT | - | The web's "Metal Amt (override)" keeps the old rate beside the new amount, so rate x weight no longer matches the bill. |
| SAL-203 | LbrAmt for LType G = GrWt x rate | `TR_SALE.cs:10983` | `packages/core/src/saleLine.ts:131-132` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-204 | LbrAmt for LType N = (NetWt + ghat) x rate | `TR_SALE.cs:10991-11002` | `packages/core/src/saleLine.ts:127-128` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-205 | LbrAmt for LType K = net x rate / 1000 | `TR_SALE.cs:10987` | `packages/core/src/saleLine.ts:129-130` | SAME | `apps/api/test/wpT3SaleChecks.routes.db.test.ts`, `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-206 | LbrAmt for LType P = pieces x rate | `TR_SALE.cs:11006` | `packages/core/src/saleLine.ts:125-126` | SAME | `apps/web/test/saleLabourBasis.test.ts` | - |
| SAL-207 | LbrAmt for a blank or other LType = (net + ghat) x rate | `TR_SALE.cs:10979` | `packages/core/src/saleLine.ts:133-134` | SAME | `apps/api/test/wpT3SaleRules.test.ts` | - |
| SAL-208 | LType change prices the labour again | `TR_SALE.cs:10930-10948` | `apps/web/app/(app)/txn/sales/page.tsx:392-399` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-209 | LbrAmt typed on a row without LbrRate stays | `TR_SALE.cs:10952`, `TR_SALE.cs:11018` | `apps/web/lib/lineRecalc.ts:303-323`, `apps/web/lib/lineRecalc.ts:407-408` | SAME | `apps/web/test/saleLabourBasis.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-210 | LbrAmt typed on a row with LbrRate stays | `TR_SALE.cs:10952-11018` | `apps/web/lib/lineRecalc.ts:302-323`, `apps/web/lib/lineRecalc.ts:403-406` | DIFFERENT | - | The desktop prices labour only when the rate changes, so a rounded labour amount stands beside its rate. The web ignores the typed amount and bills and saves rate x weight. The cell still shows what was typed. |
| SAL-211 | A saved LbrAmt that differs from rate x weight stays on reopen | `TR_SALE.cs:14396-14400`, `TR_SALE.cs:10952` | `apps/web/lib/saleResidual.ts:182-189` | DIFFERENT | - | The web drops the stored amount when a rate is stored and prices it again, so opening and saving an old bill can change its total. Rows with their own Tax % keep the stored amount (`apps/web/lib/saleResidual.ts:194-203`). |
| SAL-212 | OthAmt is part of the row total | `TR_SALE.cs:11409-11427` | `apps/web/app/(app)/txn/sales/page.tsx:495-519` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-213 | TotAmt = LbrAmt + OthAmt + ItAmt | `TR_SALE.cs:11409-11427` | `packages/core/src/saleLine.ts:402-405` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-214 | NetAmt = TotAmt without a Tax% | `TR_SALE.cs:11431-11438` | `packages/core/src/saleLine.ts:406` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-215 | Tax% takes the tax out of TotAmt; labour takes the difference | `TR_SALE.cs:11442-11482`, `TR_SALE.cs:11640-11677` | `packages/core/src/saleLine.ts:407-439` | SAME | `packages/core/test/saleLineTotals.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-216 | Typed TotAmt puts the difference in LbrAmt and LbrRate | `TR_SALE.cs:11167-11253` | `packages/core/src/saleLine.ts:350-400` | SAME | `packages/core/test/saleLineTotals.test.ts`, `apps/web/test/features/modules/salesInvoiceWpT3g.mjs` | - |
| SAL-217 | Typed TotAmt on a row without labour changes ItAmt and ItRate | `TR_SALE.cs:11257-11400` | `packages/core/src/saleLine.ts:363-386` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-218 | Typed NetAmt stands only on a taxed row | `TR_SALE.cs:9329-9450`, `TR_SALE.cs:11431-11438` | `packages/core/src/saleLine.ts:443-445` | SAME | `packages/core/test/saleLineTotals.test.ts` | - |
| SAL-219 | A tag with MRP bills the MRP as labour on Lite | `TR_SALE.cs:11110-11163`, `TR_SALE.cs:11167-11253` | `apps/api/src/modules/sales/saleLiteMrp.ts:40-99` | SAME | `apps/api/test/saleLiteMrp.routes.db.test.ts`, `apps/web/test/features/modules/salesInvoiceLiteMrp.mjs` | - |
| SAL-220 | Every change updates the bill totals | `TR_SALE.cs:11739` | `apps/web/app/(app)/txn/sales/page.tsx:484-523` | SAME | `apps/web/test/features/modules/salesInvoiceWpT3.mjs` | - |
| SAL-221 | Row change recalculates the row | `TR_SALE.cs:16649` | `apps/web/app/(app)/txn/sales/page.tsx:484-523` | NOT-PROVEN | - | The web calculates on every key. |

## Unreachable in Lite

Part A: 1 Sales Quotation branch (`SL QUOT`); 33 lines that test the registration number (`SSRegSrNo`); 8 lines that test another edition (`MsSoftType` A or E: item discount dates, profit figures); cells hidden in every Lite company or by the installer (Lot, Counter, Style, employee, OrdNo column help, Lbr% with its item default and the minimum labour message, line discount, member commission, diamond and labour columns of the stone grid); and branches of company settings that no Lite screen writes, where only the installer value counts (`SL_ROW_CHANGE`, `LBR_RATE_GEN`, `SL_AMT_TYPE`, `LBR_WITH_GHT`, `CO_STK_MERGE`, `ALL_ROF_REMOVE`, `NEGATIVE_STK_SALE`, `SL_NWT_LOCK`, `DESIGN_HELP`, `SL_MRP_TAX_REVERC`, `ITM_WITH_LOT_STK`, bag weight for a metal type S company).
