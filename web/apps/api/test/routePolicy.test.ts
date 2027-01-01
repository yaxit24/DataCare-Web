import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getFormEntry } from '../src/modules/rbac/formCatalog.js';
import { MASTERS } from '../src/modules/masters/configs.js';
import {
  MASTER_FORM_BY_NAME,
  routePolicyFor,
  type RoutePolicy,
} from '../src/modules/rbac/routePolicy.js';

const here = dirname(fileURLToPath(import.meta.url));
const routePattern = /\b(?:app|server)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g;

function declaredRoutes(): Array<{ method: string; path: string }> {
  const rows: Array<{ method: string; path: string }> = [];
  // app.ts and every route plugin under routes/ (txn.ts, crm.ts, voucherNavigation.ts, ...).
  const routeDir = resolve(here, '../src/routes');
  for (const file of [
    resolve(here, '../src/app.ts'),
    ...readdirSync(routeDir)
      .filter((name) => name.endsWith('.ts'))
      .sort()
      .map((name) => resolve(routeDir, name)),
  ]) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(routePattern)) {
      rows.push({ method: match[1]!.toUpperCase(), path: match[3]! });
    }
  }
  return rows;
}

describe('route policy registry', () => {
  it('binds dedicated Company and Year Create actions to their desktop rights', () => {
    for (const [method, path, action] of [
      ['GET', '/company-identity/:code', 'read'],
      ['POST', '/company-identity', 'create'],
      ['PUT', '/company-identity', 'update'],
      ['DELETE', '/company-identity/:code', 'delete'],
    ])
      expect(routePolicyFor(method!, path!)).toMatchObject({ form: 'Masters/Companies', action });
    expect(routePolicyFor('GET', '/years/print')).toMatchObject({
      form: 'Masters/Year Create',
      action: 'print',
    });
  });
  it('keeps the company reset admin-only and free of the session company scope', () => {
    expect(routePolicyFor('GET', '/companies/:coCode/reset/preview')).toEqual({
      kind: 'form',
      form: 'Masters/Companies',
      action: 'read',
      adminOnly: true,
      businessScope: false,
    });
    expect(routePolicyFor('POST', '/companies/:coCode/reset')).toEqual({
      kind: 'form',
      form: 'Masters/Companies',
      action: 'delete',
      adminOnly: true,
      businessScope: false,
    });
  });
  it('uses each owning order form and Setting form for new image and lot operations', () => {
    for (const [prefix, form] of [
      ['sales-orders', 'Sales/Sales Order'],
      ['tour-orders', 'Karigar/Tour Order'],
    ] as const) {
      for (const [method, action] of [
        ['GET', 'read'],
        ['POST', 'update'],
        ['DELETE', 'delete'],
      ] as const)
        expect(routePolicyFor(method, `/${prefix}/:vchNo/image`)).toMatchObject({
          kind: 'form',
          form,
          action,
          businessScope: true,
        });
    }
    for (const [kind, form] of [
      ['issue', 'Manufacturing/Setting Isu'],
      ['receive', 'Manufacturing/Setting Rec'],
    ] as const)
      for (const suffix of ['settings', 'list', 'sources', ':vchNo'])
        expect(routePolicyFor('GET', `/mfg/lot/${kind}/${suffix}`)).toMatchObject({
          kind: 'form',
          form,
          action: 'read',
          businessScope: true,
        });
  });
  it('classifies every declared endpoint and preserves the current exact route universe', () => {
    const routes = declaredRoutes();
    // The labour preview adds exactly three read-only Sales Return routes; X15 adds the seven E CRNT
    // entry-config/entry/create/update/delete/print/IRN-cancel routes, and the E INVOICE mode of the same
    // form adds eleven /e-invoices routes (browse, read, TCS basis, entry lifecycle, print, IRN, cancel).
    // The evaluation defects add six report screens: HUID, Item Stock Level, Bill Wise Profit, Physical
    // Stock Verify and Stock Movement (D3, previously export-only), plus /reports/gstr1 (D4).
    // X16 adds the four /wholesale-sales lifecycle routes (desktop "Wh Sales", its own right).
    // N18 adds list, tag source, read and update for each TR_TAG_CAN menu (tag cancel, tag transfer).
    // 596 on the previous baseline. The strict numeric Sale Return update (card X13 steps 8-9) adds one
    // guarded PUT; N33 replaces the web-only other-purchase create/delete pair with the full TR_OTH_PURC
    // OTH EXP lifecycle (read, update, print) and adds the Other Income print: 596 + 1 - 2 + 5 + 1 = 601.
    // N34 adds full-scope Purchase Return GET and print routes: 601 + 2 = 603.
    // N38 gives WH QUOT its own create/read/update/delete/print resource: 603 + 5 = 608.
    // N54 removes POST /render/pdf (client HTML into Chromium) and adds three server-built PDFs: the generic
    // report export, the account ledger's export and the estimate: 608 - 1 + 3 = 610.
    // Year Create loses the web-only POST /years/:coYear/close and /reopen, which rewrote YEAR_MAST.CL_DATE
    // (the year's closing date, MS_YEAR.cs:1035-1040) and left a reopened year unable to post: 611 - 2 = 609.
    // G125 (Stage E) adds the retail Tax Invoice print GET /sales/:vchNo/print: 609 + 1 = 610.
    // G126 (Stage E) adds the purchase bill print GET /purchases/:vchNo/print: 610 + 1 = 611.
    // G127 (Stage E) adds the sales-return credit-note print GET /sales-returns/:vchNo/print: 611 + 1 = 612.
    // G128 (Stage E) adds the contra voucher print GET /contra/:vchNo/print: 612 + 1 = 613.
    // G129 (Stage E) adds the journal voucher print GET /journal/:vchNo/print: 613 + 1 = 614.
    // D31 (Stage D) adds the fine sale/purchase reopen GET /fine-sale/:vchNo: 614 + 1 = 615.
    // N122 (Stage D) adds reopen+edit for ledger-adjust and employee-jv (4 routes): 615 + 4 = 619.
    // N123 (G132) adds the Card Receipt / CARD ADJUST lifecycle (4 routes): 619 + 4 = 623.
    // N124 (G133) adds the Customer Entry CRM lifecycle (4 routes): 623 + 4 = 627.
    // N125 (G134) adds the Dhrn Interest reopen/edit/delete (3 routes): 627 + 3 = 630.
    // N126 (G135) adds the Dhrn Os Letter document GET /dhrn/os-letter: 630 + 1 = 631.
    // N127 (G136) adds the Tour Sales lifecycle (4 routes): 631 + 4 = 635.
    // N128 (Stage D) adds journal reopen+edit (2 routes): 635 + 2 = 637.
    // N137 (Stage D) adds receipt edit PUT /receipts/:vchNo: 637 + 1 = 638.
    // N138 (Stage D) adds fine-jv edit PUT /fine-jv/:vchNo: 638 + 1 = 639.
    // N139 (Stage D) adds payment edit PUT /payments/:vchNo: 639 + 1 = 640.
    // N142/N143/N144 add dhrn issue + receipt reopen/edit/delete (641+6); N145 adds loan received +
    // loan issue reopen/edit/delete (+6); N147 adds PUT /fine-sale/:vchNo (+1), 647 + 6 + 1 = 654.
    // N172 adds GET /vouchers/neighbour, the voucher number box's Up/Down walk: 657 + 1 = 658.
    // N199 adds the Party Opening list and read (GET /ac-opbl, GET /ac-opbl/:acCode): 658 + 2 = 660.
    // FineJvBill adds GET /fine-jv/:vchNo/print: 660 + 1 = 661.
    // N208 adds the MS_RATE delete and RateRpt print (DELETE /daily-rate, GET /daily-rate/print): 661 + 2 = 663.
    // N209 adds the TR_ITM_OPBL Item Opening grid: GET /stock/item-opening/rights and
    // GET|PUT|DELETE /stock/item-opening/type/:type: 663 + 4 = 667.
    // N210 adds the TagCanBill print GET /stock/tag-cancel/:vchNo/print: 667 + 1 = 668.
    // N211 adds the Employee master's GET (list, print, accounts, one), POST, PUT and DELETE: 668 + 7 = 675.
    // N213 adds the Tax master's GET (list, print, accounts, one), POST, PUT and DELETE: 675 + 7 = 682.
    // N214 adds the Item Group master's GET (list, print, accounts, trade types, one), POST, PUT and DELETE: 682 + 8 = 690.
    // N215 adds the Product master's GET (list, one), POST, PUT and DELETE: 690 + 5 = 695.
    // N217 adds the Address master's GET (list, print, names, mobile, one), POST, PUT and DELETE: 695 + 8 = 703.
    // N218 adds the Item master's GET (list, products, groups, one), POST, PUT, DELETE and the tag-value POST: 703 + 8 = 711.
    // N219 adds the Auto Item grid and group help GETs (the POST was there): 711 + 2 = 713.
    // The Wh Sales print (WhSalesBill, TR_WH_SALE.cs:13654) adds GET /wholesale-sales/:vchNo/print: 714.
    // N221 replaces Stock Adjust's POST and DELETE /stock/adjust with the TR_TAG_CAN family (list, source, lots, one,
    // POST, PUT, DELETE, print): 714 - 2 + 8 = 720.
    // N223 adds the RP_LEDR Ledger Report: the canonical screen GET /reports/account-ledger and its three
    // exports (.pdf/.xlsx/.csv), keeping the two account-in-path aliases. The two old literals move into
    // routes/accountLedger.ts, so the net change is +4: 720 + 4 = 724.
    // N224 adds the Party master's GETs (list, print, help, copy, taken, gst-state, account, one, photo), the photo
    // POSTs (save, delete), POST, PUT and DELETE: 724 + 14 = 738.
    // N225 replaces Tag Print's list, stage and label routes with the UT_TAG_PRINT screen's (setup, books, book,
    // vouchers, voucher, stock, tag, tags, lookups, hm-update, default-file, print, labels): 738 - 3 + 13 = 748.
    // Agent 07 moves the existing GST launcher route into a dedicated plugin and adds three exports:
    // 1 moved declaration out, 4 dedicated declarations in = +3: 748 + 3 = 751.
    // N229 adds Approval Isu GET/PUT/print and Approval Rtn GET/PUT/print: 751 + 6 = 757.
    // WP-06 moves the seven Users & Rights routes into routes/userMaster.ts and adds the MS_USER edit-mode Save
    // (POST /admin/users/:loginName/update) and Delete (DELETE /admin/users/:loginName): 757 + 2 = 759.
    // N233 removes POST /sales-orders/:vchNo/cancel-refund and adds Order Cancel's pending-orders, defaults, POST,
    // GET, PUT, DELETE and print: 759 - 1 + 7 = 765.
    // N234 (WP-11) adds the RP_ALL Sales Report GET /reports/sales-report and its CSV/XLSX exports: 765 + 3 = 768.
    // WP-23 replaces Balance TrFr's preview, year-close and openings wrappers with the BtmSchm screen's GET and one
    // POST per Lite dataset (ac-balance, item-stock, tag-stock, sales-order, approval): 768 - 3 + 6 = 771.
    // WP-15 adds the Tag Stock Excel export (GET /reports/tag-stock.xlsx) and its Size list
    // (GET /reports/tag-stock/sizes): 771 + 2 = 773.
    // WP-19 adds the Gst Report all-sections workbook (GET /reports/gst-report/workbook.xlsx): 773 + 1 = 774.
    // N240 (WP-21) adds Books (MS_BOOK): list, print, template, accounts, one, POST, PUT and DELETE: 774 + 8 = 782.
    // N241 (WP-16) adds the RP_STOCK Stock Report GET /reports/stock-report, /defaults, /movements and the CSV/XLSX
    // exports: 768 + 5 = 773. [774 on main + 5 here = 779] [782 on main + 5 here = 787]
    // N242 (WP-27) adds the Sales Return edit PUT /sales-returns/:vchNo: 768 + 1 = 769. [774 on main + 1 here = 775] [787 on main + 1 here = 788]
    // N243 (WP-26) adds the Sales Invoice print-file list and its default: 768 + 2 = 770. [774 on main + 2 here = 776] [788 on main + 2 here = 790]
    // N246 (WP-31) adds the Contra Entry F1 list GET /contra/list: 768 + 1 = 769. [774 on main + 1 here = 775] [790 on main + 1 here = 791]
    // N250 (WP-12) adds the RP_ALL Purchase Rpt GET /reports/purchase-report, its City/Area options and the CSV, XLSX
    // and PDF exports: 773 + 5 = 778. [791 on main + 5 here = 796]
    // WP-33 adds the MDI main-window rate labels (GET /daily-rate/labels): 773 + 1 = 774. [796 on main + 1 here = 797]
    // WP-14 adds the RP_ALL Order Report GET /reports/order-report and its CSV/XLSX exports: 771 + 3 = 774. [787 on main + 3 here = 790] [790 on main + 3 here = 793] [797 on main + 3 here = 800]
    // N255 (WP-20) adds the Ledger Report JmaUdr, Gold and Silver prints with PDF and Excel: 790 + 9 = 799. [800 on main + 9 here = 809]
    // The Sales Report's Select Book panel gets its own book list GET /reports/sales-report/books
    // (RP_ALL.cs:11421 BookMast), uncapped and session-location-scoped: 800 + 1 = 801. [809 on main + 1 here = 810]
    // WP-32 adds the Tag Opening label-file setup, the label print POST /stock/tag-opening/:vchNo/print
    // (TR_TAG_OPBL.cs:11477-11551) and its Set default-file: 816 + 3 = 819.
    // WP-18 replaces the HuId Report's three-line builder screen with its own plugin and adds the three
    // export paths (CSV, XLSX, PDF) under the same Reports/HuId Report caption: 819 + 3 = 822.
    // The Stock Report voucher zoom (GET /reports/stock-report/zoom, RP_STOCK.cs:5218): 822 + 5 = 827 (the zoom, the InOut picker list, the item ledger and its PDF, the printed summary).
    // export paths (CSV, XLSX, PDF) under the same Reports/HuId Report caption: 819 + 3 = 822, + POST /auth/data-type = 823.
    // Owner data-type decision adds POST /auth/data-type. [827 on main + 1 here = 828]
    // Data Refresh (MS_UPDATE) adds its four Print-right routes under the caption: 828 + 4 = 832.
    // Inventory residuals: the Tag Stock Print window (RP_TAG.cs:8578, :8755) adds GET /reports/tag-stock/print; the
    // voucher zoom of Tag Stock and of the HuId Report (RP_TAG.cs:8917 DGV_DoubleClick) adds GET /reports/tag-stock/zoom
    // and GET /reports/huid/zoom; report metal defaults adds one: 832 + 4 = 836.
    // The Sales Invoice Apr No import adds GET /sales/approval-help and GET /sales/approval-import: 836 + 2 = 838.
    // Data Import (UT_IMPORT Lite Soft) adds its preview and apply: 840. The Company print adds
    // GET /company-identity/print: 841. Data Refresh > Account check-and-repair adds its paged voucher list
    // GET /utilities/data-refresh/account/:family/vouchers: 842.
    // The linked old-gold purchase adds GET and POST /settings/urd-books (Utilities/Settings): 844.
    // The Sales screen's linked old-gold modal reads its URD book under Sales Invoice (GET /sales/urd-books): 845.
    // Stray old-gold purchase removal uses the Purchase delete right: 846.
    // Company reset (MS_COMPANY Ctrl+R) adds its admin-only preview and reset: 848.
    // Party Opening's location-wise contra opening (POST /ac-opbl/contra-opening, TR_AC_OPBL OpStk_Val): 849.
    // WP-V2 adds the Order Cancel F1 voucher list GET /order-cancel/list (TR_SL_ORD_ADJ.cs:3885): 850.
    // Cash/Bank grid edit (TR_CASH Save in edit mode, WP-V1): PUT /receipts/multi/:vchNo and PUT
    // /payments/multi/:vchNo, and the F1 voucher help GET /receipts/list and GET /payments/list: 854.
    // Company Lock Date (MS_COMPANY.cs:7253-7277, WP-C1) adds PUT /company-identity/lock-date: 855.
    // WP-X1F (B100) adds the Sales Invoice tax help and new-bill default GET /sales/taxes: 856.
    // WP-T4 adds the Wh Sales order-tag, approval and quotation helps and imports and the F1 touch master: 862.
    // Data Refresh > Stock check (WP-D3) adds its per-area voucher list GET /utilities/data-refresh/stock/:area/vouchers: 863.
    // Data Refresh undo of an applied run (WP-D3) adds POST /utilities/data-refresh/runs/:runId/undo: 864.
    // The Stock and Old Field checks are read over GET /utilities/data-refresh/checks/:id, which writes nothing: 865.
    // WP-V2F adds the Fine Jv F1 list GET /fine-jv/list (TR_CONTRA.cs:3135-3156, B109): 866.
    // WP-C1F adds Year Create's opening values GET /years/defaults (MS_YEAR.cs:993-1055, U124): 867.
    // WP-R1 adds the Ledger Report form defaults and its voucher zoom (GET /reports/account-ledger/defaults, /zoom): 869.
    // WP-R1 (G56) adds the Tag Stock data checks (GET /reports/tag-stock/checks): 870.
    // WP-C3 (B12) adds the Data Backup restore's file check, POST /backup/restore/preview; the restore route
    // itself moves from routes/txn.ts to routes/backupRestore.ts: 870 + 1 = 871.
    // WP-M2 adds GET /stock/tag-opening/items and /:vchNo/tag-use (TR_TAG_OPBL.cs:12418, :7675): 873.
    // WP-R2 (G54) adds the Sales Report and Order Report PDF prints: 875.
    // WP-V2G (U216) adds the clock a blank Contra and a blank Fine Jv open with, GET /contra/clock and
    // GET /fine-jv/clock (mTime, TR_CONTRA.cs:2367-2368): 875 + 2 = 877.
    // WP-R3 (B02) moves the Cash Bank screen to its own plugin and adds the Party Code help, the AcLedger print, the Excel
    // and CSV exports, the Book help and the old PDF address that now serves the print (GET /reports/cash-book/accounts,
    // /books, /print, /export.xlsx, /export.csv, /export.pdf): 877 + 6 = 883.
    // WP-R3 (G57) adds the Gst Report's statutory Gstr 1, Gstr 2 and Gstr 3 print (GET /reports/gst-report/print): 884.
    // WP-T5 (B17) adds the Hallmark Sale cheque/card/scheme account help GET /sales/settlement-accounts: 885.
    // WP-V1F round 2 adds what a blank Cash/Bank form opens with, GET /receipts/entry-state and /payments/entry-state: the
    // Time box and the book balance label (CLEAR_DATA, TR_CASH.cs:2605-2738; U202, U204): 885 + 2 = 887.
    // WP-T1 adds the entry helps of Purchase and Purchase Rtn (proposed employee TR_PURC.cs:12083 / TR_KR_ISU.cs:4580,
    // tax row by code TR_PURC.cs:15211, narration F1 TR_PURC.cs:14857): GET /purchase{s,-returns}/entry-helps: 889.
    // WP-P1 (G14) adds the Wh Sales print-file list and its Set default (PrintVchSet TR_WH_SALE.cs:11929-11990, Set
    // :17401-17410): GET /wholesale-sales/print-files and POST /wholesale-sales/print-files/default: 889 + 2 = 891.
    // WP-V3 adds Approval Isu/Rtn's F1 lists, the Isu No picker, issue import and tag scan, the Excel exports and
    // the line picture (TR_APR_ISU.cs:6906, :7572, :7599, :4741, :8194, :7135): 889 + 9 = 898.
    // WP-T4G (B219) adds the Wh Sales new-voucher employee GET /wholesale-sales/entry-helps: 898 + 1 = 899.
    // WP-T3 adds the Sales Invoice tag scan, Lbr% minimum warning, Ord No help and a new bill's EMP_AS_USER employee
    // (GET /sales/tag-scan, /sales/min-labour, /sales/pending-orders, /sales/entry-helps; TR_SALE.cs:14110-14114); its
    // card/cheque account help is WP-T5's GET /sales/settlement-accounts with form=sale (:18626-18634): 899 + 4 = 903.
    // WP-C1G adds the Balance TrFr buttons Bill Os Trfr (G207, BtmSchm.cs:4651), Bill Orna Isu (G208, :4987) and
    // Item Lot Trfr (G209, :5415): POST /balance-transfer/bill-os, /bill-orna-isu, /item-lot: 903 + 3 = 906.
    // WP-P1 adds the Wh Sales print-file list and Set default (G14), counted at 891 above: 906 + 2 = 908.
    // WP-T2G (B211) adds the Sales Return tax help and new-voucher default GET /sales-returns/taxes: 908 + 1 = 909.
    // WP-R1H (G113) adds the Cash Bank report's voucher zoom GET /reports/cash-book/zoom: 909 + 1 = 910.
    // WP-W1 adds the new-voucher employee of Rate Cut, Wh Quotation (TR_WH_SALE via MDI_FORM.cs:8112, :8242) and
    // Tour Sales (TR_TOUR_SALE.cs:9926): GET /rate-cut, /wholesale-quotations, /tour-sales /entry-helps: 910 + 3 = 913.
    // WP-W1 (G14) adds the RATE CUT book's own print, file list and Set (TR_WH_SALE BtnPrint_Click / PrintVchSet):
    // GET /rate-cut/:vchNo/print, GET /rate-cut/print-files, POST /rate-cut/print-files/default: 913 + 3 = 916.
    // WP-T1G (G200) adds the Purchase tag grid's TagNo on Enter, NewTagNo (TR_PURC.cs:9302): GET
    // /purchases/next-tag-no: 916 + 1 = 917.
    // WP-R1I adds the Ledger Report In Out and Ac Purc prints (data, PDF, Excel each): 917 + 6 = 923.
    // WP-R1J adds the Ledger Report Gold / Silver voucher summaries and the Hz With Weight print (data, PDF, Excel each):
    // 923 + 9 = 932.
    // B249 adds the Approval Isu tag pick's rate from the rate master (TR_APR_ISU.cs:5073-5111): GET /tour/tag-rate:
    // 932 + 1 = 933.
    // WP-A1 (U136) adds the Tag Stock opening It Type GET /reports/tag-stock/defaults (RP_TAG.cs:3584): 933 + 1 = 934.
    // G117 / G120 add the Ledger Report Print layouts AcSummLdr and AcLedger (data, PDF, Excel each) and the Stock Report InOut print's Excel (GET /reports/stock-report/item-ledger.xlsx): 935 (main, with G123's order-tags help) + 7 = 942.
    // The Sales Return's opening reads, sale bill help and tag stones: GET /sales-returns/entry-helps, /bills, /tag-stones
    // (TR_SALE_RTN.cs:9978-9980, :16585-16604, :9058-9195): 945 (main) + 3 = 948.
    // The Purchase item cell's defaults, stock and day rates (TR_PURC.cs:6560-6776): GET /purchases/item-info: 948 + 1 = 949.
    // WP-FX4 adds the Sales item pick and credit-note help, GET /sales/item-pick and GET /sales/credit-notes: 949 + 2 = 951.
    // The Sales Order's own cheque / card account help (GET /sales-orders/settlement-accounts): 951 + 1 = 952.
    // Approval Isu and Approval Rtn: the grids' column setup with the user's employee, and F1 in the Design cell
    // (TR_APR_ISU.cs:3287-3311, :5754-5758, :4403-4473), each menu under its own right: 952 + 4 = 956.
    // The Main button of the Ledger Report's vouchers (RP_LEDR.cs:11648): GET main-ac-summ/export.pdf: 956 + 1 = 957.
    // The Tag Opening Exel button (TR_TAG_OPBL.cs:12633-12981; TOP-087): POST /stock/tag-opening/excel: 957 + 1 = 958.
    // WP-FX14 adds the Sales form's own helps (routes/saleHelps.ts; TR_SALE.cs:11891, :12069, :12234, :13043, :14274, :16534,
    // :16666, :20367): 958 + 8 = 966.
    // Tag Stock's Adjust and F1 in TagNo (RP_TAG.cs:9746-9857, :10669-10692): POST /reports/tag-stock/adjust: 966 + 1 = 967.
    // F1 in OrdNo of a Purchase tag row (TR_PURC.cs:10016-10060; PUR-111): GET /purchases/order-issues: 967 + 1 = 968.
    // F1 in LotNo, ItmLot, Touch, West % and LRate of a Purchase row (TR_PURC.cs:6472-6518; PUR-075, 076, 078):
    // GET /purchases/next-lot-no and POST /purchases/touch: 968 + 2 = 970.
    // B275 sends a backup file in parts and names the newest one: POST, PUT, GET and DELETE /backup/restore/uploads and GET
    // /backup/last: 970 + 5 = 975.
    // A new print name on Wh Sales and Rate Cut (TR_WH_SALE.cs:17308-17332): POST .../print-files on both: 975 + 2 = 977.
    // F1 in DelDate of a Sales Order row (TR_SALE_ORD.cs:7297-7303): POST /sales-orders/:vchNo/design-issue: 977 + 1 = 978.
    // Tag ReNumber of the Tag Opening form (TR_TAG_OPBL.cs:13085-13148; TOP-088): 978 + 1 = 979.
    // Exel Import of the Address, Party and Item masters (MAD-028, MPA-058, MIT-038): 979 + 3 = 982.
    // Every bill of a Sales Report bill button in one print (RP_ALL.cs:9049-9064; RSL-056): 982 + 1 = 983.
    // The two old party photo routes, which no screen used, are gone (F-11): 983 - 2 = 981.
    // The Approval Rpt print in the desktop's layout, before the shared /reports/:report/export.pdf (G340): 981 + 1 = 982.
    // The list of new and old tag numbers as TagReNumberVch.rpt draws it (U358): 982 + 1 = 983.
    // The Company screen's next Co Code, deleted companies included (MS_COMPANY.cs:5691-5699; O5): 983 + 1 = 984.
    // The Settings page of every edition (O1): read, save the settings, save the columns: 984 + 3 = 987. The rights of a
    // user per menu, read and saved by an administrator in every edition (owner addition 31 Dec, O6): 987 + 2 = 989.
    // An administrator pauses a user and lets the user in again (owner addition, 1 Jan 2027): 989 + 1 = 990.
    // The sign-up of a shop, what it offers and the sign-up itself (Phase B, S2): 990 + 2 = 992.
    expect(routes).toHaveLength(992);
    expect(new Set(routes.map((route) => `${route.method} ${route.path}`)).size).toBe(992);

    const policies = routes.map((route) => ({
      ...route,
      policy: routePolicyFor(route.method, route.path),
    }));
    expect(policies.filter((row) => !row.policy)).toEqual([]);

    for (const { policy } of policies as Array<{
      method: string;
      path: string;
      policy: RoutePolicy;
    }>) {
      if (policy.kind !== 'form' || policy.form === '@master' || policy.form === '@report')
        continue;
      // Settings (O1) is in no rights list: administrators only.
      if (policy.form === 'Company/Settings') expect(policy.adminOnly).toBe(true);
      else expect(getFormEntry(policy.form!)).toBeDefined();
      expect(policy.action).toMatch(/^(read|create|update|delete|print)$/);
    }
  });

  it('binds Fine JV printing to the Fine JV form and print scope', () => {
    expect(routePolicyFor('GET', '/fine-jv/:vchNo/print')).toMatchObject({
      kind: 'form',
      form: 'Cash / Bank/Fine JV (metal transfer)',
      action: 'print',
      businessScope: true,
    });
  });

  it('requires print rights for the Contra and Journal documents of TR_CONTRA (TR_CONTRA.cs:3000-3004)', () => {
    expect(routePolicyFor('GET', '/contra/:vchNo/print')).toMatchObject({
      kind: 'form',
      form: 'Cash / Bank/Contra',
      action: 'print',
    });
    expect(routePolicyFor('GET', '/journal/:vchNo/print')).toMatchObject({
      kind: 'form',
      form: 'Cash / Bank/Journal Voucher',
      action: 'print',
    });
  });

  it('binds saved Return browse/read and metadata updates to the Sales Return form', () => {
    for (const [method, path, action] of [
      ['GET', '/sales-returns/incoming-recent', 'read'],
      ['GET', '/sales-returns/source-vouchers', 'read'],
      ['GET', '/sales-returns/source-items', 'read'],
      ['GET', '/sales-returns/incoming-calculation-configuration', 'read'],
      ['GET', '/sales-returns/:vchNo/incoming', 'read'],
      ['GET', '/sales-returns/:vchNo/incoming-replay-state', 'read'],
      ['POST', '/sales-returns/:vchNo/incoming-replay', 'read'],
      ['GET', '/sales-returns/:vchNo/incoming-bill-replay-state', 'read'],
      ['POST', '/sales-returns/:vchNo/incoming-bill-replay', 'read'],
      ['GET', '/sales-returns/:vchNo/incoming-labour-replay-state', 'read'],
      ['POST', '/sales-returns/:vchNo/incoming-labour-observation', 'read'],

      ['POST', '/sales-returns/:vchNo/incoming-labour-replay', 'read'],
      ['PUT', '/sales-returns/:vchNo/incoming-metadata', 'update'],
      ['PUT', '/sales-returns/:vchNo/incoming-numeric', 'update'],
    ] as const)
      expect(routePolicyFor(method, path)).toMatchObject({
        kind: 'form',
        form: 'Sales/Sales Return',
        action,
        businessScope: true,
      });
  });

  it('binds the two TR_APR_ISU resources to their separate menu rights and print action', () => {
    // MDI_FORM.cs:8300-8317 opens the same form through separate APR ISU and APR RTN menu rows;
    // TR_APR_ISU.cs:6712-6717 checks UserPrint before AprBill.
    for (const [form, base] of [
      ['Sales/Tour / Approval Sale', '/tour/:vchNo'],
      ['Sales/Approval Return', '/tour/return/:vchNo'],
    ] as const) {
      expect(routePolicyFor('GET', base)).toMatchObject({ form, action: 'read' });
      expect(routePolicyFor('PUT', base)).toMatchObject({ form, action: 'update' });
      expect(routePolicyFor('DELETE', base)).toMatchObject({ form, action: 'delete' });
      expect(routePolicyFor('GET', `${base}/print`)).toMatchObject({ form, action: 'print' });
    }
  });

  it('makes every bill print whose desktop BtnPrint checks FRM_PRINT a print action', () => {
    // TR_SALE.cs:16248-16254, TR_PURC.cs:13541-13548, TR_SALE_RTN.cs:15045-15052, TR_OTH_PURC.cs:3958-3966 and
    // TR_WH_SALE.cs:13658-13660 (opened as Wh Quotation by MDI_FORM.cs:8149-8156). A GET is a read otherwise, so a
    // user with view rights but no print right could print the bill.
    for (const [form, base] of [
      ['Sales/Sales Invoice', '/sales/:vchNo'],
      ['Purchase/Purchase Invoice', '/purchases/:vchNo'],
      ['Sales/Sales Return', '/sales-returns/:vchNo'],
      ['Purchase/Other Income', '/other-income/:vchNo'],
      ['Purchase/Other Purchase', '/other-purchase/:vchNo'],
      ['Sales/Wholesale Quotation', '/wholesale-quotations/:vchNo'],
    ] as const) {
      expect(routePolicyFor('GET', `${base}/print`)).toMatchObject({ form, action: 'print' });
    }
  });

  it('binds generic, Design and repair image state and replacement to their own route rights', () => {
    for (const [path, form] of [
      ['/stock/tag-image', 'Inventory/Tag Print'],
      ['/masters/design-book/image', 'Masters/Design Book'],
      ['/repair-images', 'Manufacturing/Repair Receipt'],
    ] as const) {
      expect(routePolicyFor('GET', `${path}/state`)).toMatchObject({
        kind: 'form',
        form,
        action: 'read',
        businessScope: true,
      });
      expect(routePolicyFor('POST', path)).toMatchObject({
        kind: 'form',
        form,
        action: 'update',
        businessScope: true,
      });
      expect(routePolicyFor('DELETE', path)).toMatchObject({
        kind: 'form',
        form,
        action: 'delete',
        businessScope: true,
      });
    }
  });

  it('maps every dynamic master name to a canonical form', () => {
    expect(Object.keys(MASTER_FORM_BY_NAME).sort()).toEqual(Object.keys(MASTERS).sort());
    expect(Object.keys(MASTER_FORM_BY_NAME)).toHaveLength(34);
    for (const form of Object.values(MASTER_FORM_BY_NAME)) {
      expect(getFormEntry(form)).toBeDefined();
    }
  });

  it('maps the desktop E-Excel export to e-invoice print rights', () => {
    expect(routePolicyFor('GET', '/einvoice/export.xlsx')).toMatchObject({
      form: 'Utilities/e-Invoice (IRN)',
      action: 'print',
    });
  });

  it('maps the desktop customer/account reports to canonical report rights', () => {
    expect(routePolicyFor('GET', '/reports/last-visit')).toMatchObject({
      form: 'Reports/Last Visit',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/address-print')).toMatchObject({
      form: 'Reports/Address Print',
      action: 'read',
    });
  });

  it('maps the desktop Entry Check workflow to read/detail/update rights', () => {
    expect(routePolicyFor('GET', '/reports/entry-check')).toMatchObject({
      form: 'Reports/Entry Check',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/entry-check/detail')).toMatchObject({
      form: 'Reports/Entry Check',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/reports/entry-check/mark-checked')).toMatchObject({
      form: 'Reports/Entry Check',
      action: 'update',
    });
  });

  it('maps every Balance TrFr dataset button to the catalog Create right (BtmSchm, C-----)', () => {
    expect(routePolicyFor('GET', '/balance-transfer')).toMatchObject({
      form: 'Company/Balance TrFr',
      action: 'read',
    });
    for (const dataset of [
      'ac-balance',
      'item-stock',
      'tag-stock',
      'sales-order',
      'approval',
      'bill-os',
      'bill-orna-isu',
      'item-lot',
    ])
      expect(routePolicyFor('POST', `/balance-transfer/${dataset}`)).toMatchObject({
        form: 'Company/Balance TrFr',
        action: 'create',
      });
    for (const old of ['preview', 'year-close', 'openings'])
      expect(routePolicyFor('POST', `/balance-transfer/${old}`)).toBeUndefined();
  });

  it('maps the desktop UT_EXPORT utility to data-export rights', () => {
    expect(routePolicyFor('GET', '/utilities/data-export/preview')).toMatchObject({
      form: 'Utilities/Data Export',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/utilities/data-export/download')).toMatchObject({
      form: 'Utilities/Data Export',
      action: 'print',
    });
    expect(routePolicyFor('POST', '/utilities/data-export/mark-exported')).toMatchObject({
      form: 'Utilities/Data Export',
      action: 'update',
    });
    expect(routePolicyFor('POST', '/utilities/data-export/reset-flags')).toMatchObject({
      form: 'Utilities/Data Export',
      action: 'update',
    });
  });

  it('maps the desktop UT_IMPORT Estimate Reset utility to delete-capable form rights', () => {
    expect(routePolicyFor('POST', '/utilities/estimate-reset/preview')).toMatchObject({
      form: 'Utilities/Estimate Reset',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/utilities/estimate-reset/apply')).toMatchObject({
      form: 'Utilities/Estimate Reset',
      action: 'delete',
    });
  });

  it('maps the desktop Tag Adjust mode to its own inventory rights', () => {
    expect(routePolicyFor('POST', '/stock/tag-adjust')).toMatchObject({
      form: 'Inventory/Tag Adjust',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/stock/tag-adjust/:vchNo')).toMatchObject({
      form: 'Inventory/Tag Adjust',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/stock/tag-adjust/:vchNo')).toMatchObject({
      form: 'Inventory/Tag Adjust',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/stock/tag-adjust/:vchNo')).toMatchObject({
      form: 'Inventory/Tag Adjust',
      action: 'delete',
    });
  });

  it('maps the desktop User Report to its report rights', () => {
    expect(routePolicyFor('GET', '/reports/user-report')).toMatchObject({
      form: 'Reports/User Report',
      action: 'read',
    });
  });

  it('maps the desktop Old Item Sales workflow to ExtraTran rights', () => {
    expect(routePolicyFor('POST', '/old-item-sales')).toMatchObject({
      form: 'ExtraTran/Old Item Sales',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/old-item-sales/:vchNo')).toMatchObject({
      form: 'ExtraTran/Old Item Sales',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/old-item-sales/:vchNo')).toMatchObject({
      form: 'ExtraTran/Old Item Sales',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/old-item-sales/:vchNo')).toMatchObject({
      form: 'ExtraTran/Old Item Sales',
      action: 'delete',
    });
  });

  it('maps the desktop Stock In and Stock Out workflows to Transaction rights', () => {
    expect(routePolicyFor('POST', '/stock/out')).toMatchObject({
      form: 'Transaction/Stock Out',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/stock/out/:vchNo')).toMatchObject({
      form: 'Transaction/Stock Out',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/stock/out/:vchNo')).toMatchObject({
      form: 'Transaction/Stock Out',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/stock/out/:vchNo')).toMatchObject({
      form: 'Transaction/Stock Out',
      action: 'delete',
    });
    expect(routePolicyFor('POST', '/stock/in')).toMatchObject({
      form: 'Transaction/Stock In',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/stock/in/:vchNo')).toMatchObject({
      form: 'Transaction/Stock In',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/stock/in/:vchNo')).toMatchObject({
      form: 'Transaction/Stock In',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/stock/in/:vchNo')).toMatchObject({
      form: 'Transaction/Stock In',
      action: 'delete',
    });
  });

  it('maps the desktop Tour Order workflow to Karigar rights', () => {
    expect(routePolicyFor('GET', '/tour-orders/confirmation')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'print',
    });
    expect(routePolicyFor('POST', '/tour-orders')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/tour-orders')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/tour-orders/:vchNo')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/tour-orders/:vchNo')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/tour-orders/:vchNo')).toMatchObject({
      form: 'Karigar/Tour Order',
      action: 'delete',
    });
  });

  it('keeps calculation and credit-note readers on their own form rights', () => {
    for (const path of [
      '/masters/design-book/calculation-config',
      '/masters/design-book/component-defaults',
    ])
      expect(routePolicyFor('GET', path)).toMatchObject({
        form: 'Masters/Design Book',
        action: 'read',
      });
    for (const path of ['/e-credit-notes', '/e-credit-notes/provider', '/e-credit-notes/:vchNo'])
      expect(routePolicyFor('GET', path)).toMatchObject({
        form: 'Transaction/E CrntNote',
        action: 'read',
      });
  });

  it('maps the desktop E CrntNote workflow to Transaction print rights', () => {
    expect(routePolicyFor('POST', '/einvoice/credit-note/irn')).toMatchObject({
      form: 'Transaction/E CrntNote',
      action: 'print',
    });
  });

  it('maps the E INVOICE mode of TR_SL_EBILL to Transaction/E Invoice rights (X15)', () => {
    for (const [method, path, action] of [
      ['GET', '/e-invoices', 'read'],
      ['GET', '/e-invoices/entry-config', 'read'],
      ['GET', '/e-invoices/tcs-basis', 'read'],
      ['GET', '/e-invoices/:vchNo', 'read'],
      ['GET', '/e-invoices/:vchNo/entry', 'read'],
      ['POST', '/e-invoices', 'create'],
      ['PUT', '/e-invoices/:vchNo', 'update'],
      ['DELETE', '/e-invoices/:vchNo', 'delete'],
      ['GET', '/e-invoices/:vchNo/print', 'print'],
      ['POST', '/e-invoices/:vchNo/irn', 'print'],
      ['POST', '/e-invoices/:vchNo/irn/cancel', 'print'],
    ] as const)
      expect(routePolicyFor(method, path)).toMatchObject({
        kind: 'form',
        form: 'Transaction/E Invoice',
        action,
        businessScope: true,
      });
  });

  it('maps the E CRNT entry lifecycle to its own form rights (X15)', () => {
    for (const [method, path, action] of [
      ['GET', '/e-credit-notes/entry-config', 'read'],
      ['GET', '/e-credit-notes/:vchNo/entry', 'read'],
      ['POST', '/e-credit-notes', 'create'],
      ['PUT', '/e-credit-notes/:vchNo', 'update'],
      ['DELETE', '/e-credit-notes/:vchNo', 'delete'],
      ['GET', '/e-credit-notes/:vchNo/print', 'print'],
      ['POST', '/e-credit-notes/:vchNo/irn/cancel', 'print'],
    ] as const)
      expect(routePolicyFor(method, path)).toMatchObject({
        kind: 'form',
        form: 'Transaction/E CrntNote',
        action,
        businessScope: true,
      });
  });

  it('maps the desktop Loan Received and Loan Issue transaction modes to their own rights', () => {
    expect(routePolicyFor('POST', '/loan/received')).toMatchObject({
      form: 'Loans (Dhrn)/Loan Received',
      action: 'create',
    });
    expect(routePolicyFor('POST', '/loan/issue')).toMatchObject({
      form: 'Loans (Dhrn)/Loan Issue',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/loan/:isuNo/outstanding')).toMatchObject({
      form: 'Loans (Dhrn)/Loan Issue',
      action: 'read',
    });
  });

  it('maps the desktop Dhiran/Loan report routes to their report rights', () => {
    expect(routePolicyFor('GET', '/reports/dhiran-report')).toMatchObject({
      form: 'Reports/Dhiran Report',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/loan-report')).toMatchObject({
      form: 'Reports/Loan Report',
      action: 'read',
    });
  });

  it('maps the canonical GST dataset and exports to the RP_GST list/print rights', () => {
    expect(routePolicyFor('GET', '/reports/gst-report')).toMatchObject({
      form: 'Reports/GST Report',
      action: 'read',
      businessScope: true,
    });
    for (const extension of ['csv', 'xlsx', 'pdf']) {
      expect(routePolicyFor('GET', `/reports/gst-report/export.${extension}`)).toMatchObject({
        form: 'Reports/GST Report',
        action: 'print',
        businessScope: true,
      });
    }
    // WP-19: "Gsrt1 Csv", the all-sections workbook (RP_GST.cs:3819-3943), is an export like the others.
    expect(routePolicyFor('GET', '/reports/gst-report/workbook.xlsx')).toMatchObject({
      form: 'Reports/GST Report',
      action: 'print',
      businessScope: true,
    });
  });

  it('maps RP_ORDER Delete Data and Point Report routes to report rights', () => {
    expect(routePolicyFor('GET', '/reports/delete-data')).toMatchObject({
      form: 'Reports/Delete Data',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/point-report')).toMatchObject({
      form: 'Reports/Point Report',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/point-report/detail')).toMatchObject({
      form: 'Reports/Point Report',
      action: 'read',
    });
  });

  it('maps MS_STK_LIMIT desktop modes to exact master rights', () => {
    expect(routePolicyFor('GET', '/masters/diamond-sizes')).toMatchObject({
      form: 'Masters/Diamond Sizes',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/masters/diamond-sizes')).toMatchObject({
      form: 'Masters/Diamond Sizes',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/masters/diamond-sizes')).toMatchObject({
      form: 'Masters/Diamond Sizes',
      action: 'delete',
    });
    expect(routePolicyFor('GET', '/masters/item-stock-limits')).toMatchObject({
      form: 'Masters/Item Stock Limits',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/masters/item-stock-limits')).toMatchObject({
      form: 'Masters/Item Stock Limits',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/masters/item-stock-limits')).toMatchObject({
      form: 'Masters/Item Stock Limits',
      action: 'delete',
    });
  });

  it('maps RP_LC_INOUT Branch InOut to report rights', () => {
    expect(routePolicyFor('GET', '/reports/branch-inout')).toMatchObject({
      form: 'Reports/Branch InOut',
      action: 'read',
    });
  });

  it('maps RP_OTH_DETL Other Item Report to report rights', () => {
    expect(routePolicyFor('GET', '/reports/other-item-report')).toMatchObject({
      form: 'Reports/Other Item Report',
      action: 'read',
    });
  });

  it('maps RP_STK_MOVE Design Move summary and detail to report rights', () => {
    expect(routePolicyFor('GET', '/reports/design-move')).toMatchObject({
      form: 'Reports/Design Move',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/design-move/detail')).toMatchObject({
      form: 'Reports/Design Move',
      action: 'read',
    });
  });

  it('maps RP_CONSI_APR summary and detail routes to report rights', () => {
    expect(routePolicyFor('GET', '/reports/consi-report')).toMatchObject({
      form: 'Reports/Consi Report',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/consi-report/detail')).toMatchObject({
      form: 'Reports/Consi Report',
      action: 'read',
    });
  });

  it('maps RP_SLPR_ZOOM Old Stock to report rights', () => {
    expect(routePolicyFor('GET', '/reports/old-stock')).toMatchObject({
      form: 'Reports/Old Stock',
      action: 'read',
    });
  });

  it('maps RP_TRADING Trading Report to report rights', () => {
    expect(routePolicyFor('GET', '/reports/trading-report')).toMatchObject({
      form: 'Reports/Trading Report',
      action: 'read',
    });
  });

  it('maps RP_TOUR_ZOOM Tour Report and Tour Tag to report rights', () => {
    expect(routePolicyFor('GET', '/reports/tour-report')).toMatchObject({
      form: 'Reports/Tour Report',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/tour-tag')).toMatchObject({
      form: 'Reports/Tour Tag',
      action: 'read',
    });
  });

  it('maps RP_ORD_TRACK Order Track to report rights', () => {
    expect(routePolicyFor('GET', '/reports/order-track')).toMatchObject({
      form: 'Reports/Order Track',
      action: 'read',
    });
  });

  it('maps RP_STK_LEVEL Scheme Monthly Report to report rights', () => {
    expect(routePolicyFor('GET', '/reports/scheme-monthly')).toMatchObject({
      form: 'Reports/Scheme Monthly Report',
      action: 'read',
    });
  });

  it('maps RP_MFG_ZOOM manufacturing report routes to report rights', () => {
    expect(routePolicyFor('GET', '/reports/mfg-inout')).toMatchObject({
      form: 'Reports/Mfg InOut',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/mfg-lot-isurec')).toMatchObject({
      form: 'Reports/Mfg Lot IsuRec',
      action: 'read',
    });
  });

  it('maps RP_MFG_LEDR Mfg Ledger summary and detail routes to report rights', () => {
    expect(routePolicyFor('GET', '/reports/mfg-ledger')).toMatchObject({
      form: 'Reports/Mfg Ledger',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/reports/mfg-ledger/detail')).toMatchObject({
      form: 'Reports/Mfg Ledger',
      action: 'read',
    });
  });

  it('maps RP_ALL report family routes to their report rights', () => {
    for (const [path, form] of [
      ['/reports/approval-report', 'Reports/Approval Report'],
      ['/reports/vp-report', 'Reports/VP Report'],
      ['/reports/bullion-report', 'Reports/Bullion Report'],
      ['/reports/karigar-report', 'Reports/Karigar Report'],
      ['/reports/repair-report', 'Reports/Repair Report'],
    ] as const) {
      expect(routePolicyFor('GET', path)).toMatchObject({ form, action: 'read' });
    }
  });

  it('maps the Sales Report Select Book list to the Sales Register read right', () => {
    // RP_ALL.cs:6699 calls BookMast() for the "Sales Report" caption; the panel reads the same form's right.
    expect(routePolicyFor('GET', '/reports/sales-report/books')).toMatchObject({
      kind: 'form',
      form: 'Reports/Sales Register',
      action: 'read',
      businessScope: true,
    });
  });

  it('maps KRREP ISSUE endpoints to the canonical repair form and independent actions', () => {
    expect(routePolicyFor('POST', '/repair-karigar-issues')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/repair-karigar-issues/open-lines')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-karigar-issues/:vchNo/print')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'print',
    });
    expect(routePolicyFor('PUT', '/repair-karigar-issues/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/repair-karigar-issues/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'delete',
    });
  });

  it('maps KRREP RECEIPT endpoints to the canonical repair form and independent actions', () => {
    expect(routePolicyFor('POST', '/repair-karigar-receipts')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/repair-karigar-receipts')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-karigar-receipts/open-lines')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-karigar-receipts/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-karigar-receipts/:vchNo/print')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'print',
    });
    expect(routePolicyFor('PUT', '/repair-karigar-receipts/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/repair-karigar-receipts/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'delete',
    });
  });

  it('maps CUSTREP ISSUE endpoints to the canonical repair form and independent actions', () => {
    expect(routePolicyFor('POST', '/repair-customer-issues')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/repair-customer-issues/open-lines')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-customer-issues/:vchNo/print')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'print',
    });
    expect(routePolicyFor('PUT', '/repair-customer-issues/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/repair-customer-issues/:vchNo')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'delete',
    });
  });

  it('treats repair image attachments as read/update/delete on the repair form', () => {
    expect(routePolicyFor('GET', '/repair-images')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/repair-images/line')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/repair-images')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/repair-images')).toMatchObject({
      form: 'Manufacturing/Repair Receipt',
      action: 'delete',
    });
  });

  it('maps the configured TR_MLT_PRO lifecycle to independent melting rights', () => {
    expect(routePolicyFor('POST', '/melting')).toMatchObject({
      form: 'Manufacturing/Melting',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/melting/:vchNo')).toMatchObject({
      form: 'Manufacturing/Melting',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/melting/:vchNo')).toMatchObject({
      form: 'Manufacturing/Melting',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/melting/:vchNo')).toMatchObject({
      form: 'Manufacturing/Melting',
      action: 'delete',
    });
  });

  it('maps digital-gold and location-amount lifecycles to independent rights', () => {
    const workflows = [
      ['/finance/gold-book', 'Cash / Bank/Digital Gold Book'],
      ['/finance/vp-adjustment', 'Cash / Bank/VP Adjustment'],
      ['/finance/location-amount', 'Cash / Bank/Location Amount Transfer'],
    ] as const;
    for (const [path, form] of workflows) {
      expect(routePolicyFor('POST', path)).toMatchObject({ form, action: 'create' });
      expect(routePolicyFor('GET', `${path}/:vchNo`)).toMatchObject({ form, action: 'read' });
      expect(routePolicyFor('PUT', `${path}/:vchNo`)).toMatchObject({
        form,
        action: 'update',
      });
      expect(routePolicyFor('DELETE', `${path}/:vchNo`)).toMatchObject({
        form,
        action: 'delete',
      });
    }
  });

  it('maps VP Parcel to independent Sales lifecycle rights', () => {
    expect(routePolicyFor('POST', '/sales/vp-parcel')).toMatchObject({
      form: 'Sales/VP Parcel',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/sales/vp-parcel/:vchNo')).toMatchObject({
      form: 'Sales/VP Parcel',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/sales/vp-parcel/:vchNo')).toMatchObject({
      form: 'Sales/VP Parcel',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/sales/vp-parcel/:vchNo')).toMatchObject({
      form: 'Sales/VP Parcel',
      action: 'delete',
    });
  });

  it('maps Stone/Dm-Cf SF PRINT routes to independent inventory rights', () => {
    expect(routePolicyFor('POST', '/stock/stone-dm-cf')).toMatchObject({
      form: 'Inventory/Stone/Dm-Cf',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/stock/stone-dm-cf/source-list')).toMatchObject({
      form: 'Inventory/Stone/Dm-Cf',
      action: 'read',
    });
    expect(routePolicyFor('GET', '/stock/stone-dm-cf/:vchNo')).toMatchObject({
      form: 'Inventory/Stone/Dm-Cf',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/stock/stone-dm-cf/:vchNo')).toMatchObject({
      form: 'Inventory/Stone/Dm-Cf',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/stock/stone-dm-cf/:vchNo')).toMatchObject({
      form: 'Inventory/Stone/Dm-Cf',
      action: 'delete',
    });
  });

  it('maps persisted physical-stock lifecycle routes to independent rights', () => {
    expect(routePolicyFor('POST', '/stock/physical-stock')).toMatchObject({
      form: 'Inventory/Physical Stock',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/stock/physical-stock/:vchNo')).toMatchObject({
      form: 'Inventory/Physical Stock',

      action: 'read',
    });
    expect(routePolicyFor('PUT', '/stock/physical-stock/:vchNo')).toMatchObject({
      form: 'Inventory/Physical Stock',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/stock/physical-stock/:vchNo')).toMatchObject({
      form: 'Inventory/Physical Stock',
      action: 'delete',
    });
    expect(routePolicyFor('POST', '/stock/physical-reconcile')).toMatchObject({
      form: 'Inventory/Physical Stock',
      action: 'update',
    });
  });

  it('maps each stock voucher lifecycle to its existing form and independent actions', () => {
    const families = [
      ['/stock/tag-opening', 'Inventory/Tag Opening'],
      ['/stock/item-opening', 'Inventory/Item Opening (non-tag)'],
      ['/stock/item-lot', 'Inventory/Lot Management'],
    ] as const;
    for (const [path, form] of families) {
      expect(routePolicyFor('POST', path)).toMatchObject({ form, action: 'create' });
      expect(routePolicyFor('GET', `${path}/:vchNo`)).toMatchObject({ form, action: 'read' });
      expect(routePolicyFor('PUT', `${path}/:vchNo`)).toMatchObject({ form, action: 'update' });
      expect(routePolicyFor('DELETE', `${path}/:vchNo`)).toMatchObject({
        form,
        action: 'delete',
      });
    }
  });

  it('maps the sales voucher lifecycle to independent rights', () => {
    expect(routePolicyFor('POST', '/sales')).toMatchObject({
      form: 'Sales/Sales Invoice',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/sales/:vchNo')).toMatchObject({
      form: 'Sales/Sales Invoice',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/sales/:vchNo')).toMatchObject({
      form: 'Sales/Sales Invoice',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/sales/:vchNo')).toMatchObject({
      form: 'Sales/Sales Invoice',
      action: 'delete',
    });
    expect(routePolicyFor('POST', '/tour/:vchNo/bill')).toMatchObject({
      form: 'Sales/Sales Invoice',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/tour/:vchNo/lines')).toMatchObject({
      form: 'Sales/Approval Return',
      action: 'read',
    });
  });

  it('maps the purchase voucher lifecycle to independent rights', () => {
    expect(routePolicyFor('POST', '/purchases')).toMatchObject({
      form: 'Purchase/Purchase Invoice',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Invoice',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Invoice',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Invoice',
      action: 'delete',
    });
  });

  it('maps the consignment purchase lifecycle and source importer to independent rights', () => {
    expect(routePolicyFor('GET', '/consignment-purchases/open-receipts')).toMatchObject({
      form: 'Purchase/Consignment Purchase',
      action: 'read',
    });
    expect(routePolicyFor('POST', '/consignment-purchases')).toMatchObject({
      form: 'Purchase/Consignment Purchase',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/consignment-purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Consignment Purchase',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/consignment-purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Consignment Purchase',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/consignment-purchases/:vchNo')).toMatchObject({
      form: 'Purchase/Consignment Purchase',
      action: 'delete',
    });
  });

  it('maps the purchase quotation lifecycle and print route to independent rights', () => {
    expect(routePolicyFor('POST', '/purchase-quotations')).toMatchObject({
      form: 'Purchase/Purchase Quotation',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/purchase-quotations/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Quotation',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/purchase-quotations/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Quotation',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/purchase-quotations/:vchNo')).toMatchObject({
      form: 'Purchase/Purchase Quotation',
      action: 'delete',
    });
    expect(routePolicyFor('GET', '/purchase-quotations/quotation')).toMatchObject({
      form: 'Purchase/Purchase Quotation',
      action: 'print',
    });
  });

  it('maps the sales quotation lifecycle and print route to independent rights', () => {
    expect(routePolicyFor('POST', '/sales-quotations')).toMatchObject({
      form: 'Sales/Sales Quotation',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/sales-quotations/:vchNo')).toMatchObject({
      form: 'Sales/Sales Quotation',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/sales-quotations/:vchNo')).toMatchObject({
      form: 'Sales/Sales Quotation',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/sales-quotations/:vchNo')).toMatchObject({
      form: 'Sales/Sales Quotation',
      action: 'delete',
    });
    expect(routePolicyFor('GET', '/sales-quotations/quotation')).toMatchObject({
      form: 'Sales/Sales Quotation',
      action: 'print',
    });
  });

  it('maps the bullion sale and rate-cut rewrite lifecycles to their own form rights', () => {
    expect(routePolicyFor('POST', '/bullion-sales')).toMatchObject({
      form: 'Sales/Bul Sales',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/bullion-sales/:vchNo')).toMatchObject({
      form: 'Sales/Bul Sales',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/bullion-sales/:vchNo')).toMatchObject({
      form: 'Sales/Bul Sales',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/bullion-sales/:vchNo')).toMatchObject({
      form: 'Sales/Bul Sales',
      action: 'delete',
    });
    expect(routePolicyFor('PUT', '/rate-cut/:vchNo')).toMatchObject({
      form: 'Cash / Bank/Rate Cut (price fixing)',
      action: 'update',
    });
    // Desktop "Wh Sales" is its own menu and right (MDI_FORM.cs:8038-8046), not the Rate Cut right.
    for (const [method, path, action] of [
      ['POST', '/wholesale-sales', 'create'],
      ['GET', '/wholesale-sales/:vchNo', 'read'],
      ['PUT', '/wholesale-sales/:vchNo', 'update'],
      ['DELETE', '/wholesale-sales/:vchNo', 'delete'],
    ] as const)
      expect(routePolicyFor(method, path)).toMatchObject({ form: 'Sales/Wholesale Sale', action });
  });

  it('maps the other-commission lifecycle to independent rights', () => {
    expect(routePolicyFor('POST', '/other-commission')).toMatchObject({
      form: 'Purchase/Other Commission / Expense Voucher',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/other-commission/:vchNo')).toMatchObject({
      form: 'Purchase/Other Commission / Expense Voucher',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/other-commission/:vchNo')).toMatchObject({
      form: 'Purchase/Other Commission / Expense Voucher',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/other-commission/:vchNo')).toMatchObject({
      form: 'Purchase/Other Commission / Expense Voucher',
      action: 'delete',
    });
  });

  it('maps the other-income lifecycle to independent rights', () => {
    expect(routePolicyFor('POST', '/other-income')).toMatchObject({
      form: 'Purchase/Other Income',
      action: 'create',
    });
    expect(routePolicyFor('GET', '/other-income/:vchNo')).toMatchObject({
      form: 'Purchase/Other Income',
      action: 'read',
    });
    expect(routePolicyFor('PUT', '/other-income/:vchNo')).toMatchObject({
      form: 'Purchase/Other Income',
      action: 'update',
    });
    expect(routePolicyFor('DELETE', '/other-income/:vchNo')).toMatchObject({
      form: 'Purchase/Other Income',
      action: 'delete',
    });
  });
});

describe('settings read route policy (B407)', () => {
  it('lets every signed-in user read the settings and the device settings, with business scope still checked', () => {
    for (const path of ['/settings', '/integrations/device-settings'])
      expect(routePolicyFor('GET', path), path).toEqual({ kind: 'system', businessScope: true });
  });

  it('keeps saving the settings on the Edit right of Utilities/Settings', () => {
    expect(routePolicyFor('POST', '/settings')).toMatchObject({
      kind: 'form',
      form: 'Utilities/Settings',
      action: 'update',
      businessScope: true,
    });
    expect(routePolicyFor('GET', '/integrations/readiness')).toMatchObject({
      kind: 'form',
      form: 'Utilities/Settings',
    });
  });
});

describe('desktop Print-right boundary of the Company utilities (G225)', () => {
  it('reads Data Backup on the caption Print right, restore stays administrator-only (UT_BKP.cs:942-965, :1203)', () => {
    expect(routePolicyFor('GET', '/backup')).toMatchObject({
      form: 'Utilities/Backup',
      action: 'print',
      adminOnly: false,
      businessScope: true,
    });
    expect(routePolicyFor('POST', '/backup/restore')).toMatchObject({
      form: 'Utilities/Backup',
      adminOnly: true,
    });
  });

  it('keeps Data Backup restore and its file check administrator-only and free of the session company scope (B12)', () => {
    // The company comes from the signed-in session and the archive; neither route reads a business scope field. The
    // restore replaces and deletes the company's rows, so it carries the delete action; the file check only reads.
    for (const [path, action] of [
      ['/backup/restore/preview', 'read'],
      ['/backup/restore', 'delete'],
    ] as const)
      expect(routePolicyFor('POST', path), path).toEqual({
        kind: 'form',
        form: 'Utilities/Backup',
        action,
        adminOnly: true,
        businessScope: false,
      });
    // B275: the parts of the file are the restore's own too.
    for (const [method, path] of [
      ['POST', '/backup/restore/uploads'],
      ['PUT', '/backup/restore/uploads/:id'],
      ['GET', '/backup/restore/uploads/:id'],
      ['DELETE', '/backup/restore/uploads/:id'],
    ] as const)
      expect(routePolicyFor(method, path), `${method} ${path}`).toMatchObject({
        form: 'Utilities/Backup',
        adminOnly: true,
        businessScope: false,
      });
    expect(routePolicyFor('GET', '/backup/last')).toMatchObject({
      form: 'Utilities/Backup',
      action: 'print',
      adminOnly: false,
    });
  });

  it('puts the six Data Refresh actions on the caption Print right and leaves Data Repair administrator-only (MS_UPDATE.cs:2042-2050)', () => {
    for (const [method, path] of [
      ['GET', '/utilities/data-refresh/operations'],
      ['GET', '/utilities/data-refresh/checks/:id'],
      ['POST', '/utilities/data-refresh/:id/preview'],
      ['POST', '/utilities/data-refresh/:id/apply'],
      ['GET', '/utilities/data-refresh/runs'],
      ['GET', '/utilities/data-refresh/account/:family/vouchers'],
      ['GET', '/utilities/data-refresh/stock/:area/vouchers'],
      ['POST', '/utilities/data-refresh/runs/:runId/undo'],
    ] as const)
      expect(routePolicyFor(method, path), `${method} ${path}`).toMatchObject({
        form: 'Utilities/Data Refresh',
        action: 'print',
        adminOnly: false,
        businessScope: true,
      });
    expect(routePolicyFor('POST', '/utilities/data-repair/:id/apply')).toMatchObject({
      adminOnly: true,
    });
  });

  it('keeps Balance TrFr a create-right menu: every write is a create on Company/Balance TrFr (BtmSchm.cs:1944-1953)', () => {
    for (const dataset of [
      'ac-balance',
      'item-stock',
      'tag-stock',
      'sales-order',
      'approval',
      'bill-os',
      'bill-orna-isu',
      'item-lot',
    ])
      expect(routePolicyFor('POST', `/balance-transfer/${dataset}`)).toMatchObject({
        form: 'Company/Balance TrFr',
        action: 'create',
      });
  });
});

it('stray-link POST requires Purchase delete, never create', () => {
  expect(routePolicyFor('POST', '/purchases/:vchNo/delete-stray-link')).toMatchObject({
    kind: 'form',
    form: 'Purchase/Purchase Invoice',
    action: 'delete',
    businessScope: true,
  });
});
