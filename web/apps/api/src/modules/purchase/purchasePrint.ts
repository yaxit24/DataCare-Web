import { formatDesktopDate, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import {
  docShell,
  esc,
  gstBillBody,
  money,
  num,
  saleBillFooter,
  wt,
} from '../documents/docChrome.js';
import { balanceText } from '../documents/saleSettlement.js';
import { crystalToWords } from '../sales/orderCancelPrint.js';
import {
  documentCompanyTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';

/**
 * G04 (WP-P1, D8): the voucher print of TR_PURC.BtnPrint_Click (TR_PURC.cs:13950-14110). One form serves three
 * main books and picks the Crystal file from the book (TR_PURC.cs:14035-14062):
 *
 * - KARIGAR RECEIPT: `KrRecVchGst` on a T book, `KrRecVch` on any other (KR_DATA / KR_DETL);
 * - OLD ITEM SALES: `OldItmSaleVch` (KR_DATA / KR_DETL; the same layout as KrRecVch);
 * - every other book (PURCHASE, the consignment and tax purchase books): `PurcBillA4Gst` on a T book, `PurcBillA4`
 *   on any other (PR_DATA / PR_DETL). The registration-specific `PurcBill<book>` file of the desktop's one client
 *   (`SSRegSrNo = "HM249NEHP"`, :14056-14062) is not a Lite file and is not built.
 *
 * The desktop passes `OpAmt` / `ClAmt` (the party's Sum(CR_AMT - DR_AMT) before and after the voucher, DC_Main.MsAcBal,
 * DC_Main.cs:1463-1489) and, on a book that is not a T book, `OpGold` / `ClGold` / `OpSilver` / `ClSilver` (the signed
 * FINE_WT of the party's gold and silver rows, :14018-14031).
 *
 * The three layouts, from web/apps/api/report-specs/{PurcBillA4Gst,PurcBillA4,KrRecVch,KrRecVchGst,OldItmSaleVch}.spec.json
 * (extraction_output/rpt_xml/*.xml):
 *
 * - Gst (`PurcBillA4Gst`, `KrRecVchGst`): the SalesBillA4Gst columns (SNo, Product, HSN Code, Pcs, Gr Wt., Net Wt, Rate,
 *   Amount, Other Charg, Taxable Value) over PR_DETL; `@ItemName` is ITEM_MAST.IT_NAME alone (no tag number); the value
 *   of Other Charg of a line is suppressed by `@LbrPrint = 'N'` (a constant no desktop form sets) while its total
 *   prints; the stone rows (Section5, PR_IDTL) are suppressed outright; "Ledger Opening / Closing Bal" are suppressed
 *   by `@OsPrint = 'N'`, so a purchase bill prints none (as SalesRtnA4Gst does). The footer rows are Discount, IGST,
 *   CGST, SGST (each hidden at 0), Total Amount, Cash `@Cashamt` (`TOT_AMT - KASAR_AMT` for the party 00050, else
 *   CASH_AMT), Card, `@DrownBank` Chq, Kasar (each hidden at 0), and "Ref By :" (caption only) with Bill Outstanding
 *   BILL_OS, which prints even at 0.00. There is no ADV / gold / silver / scheme row.
 * - Plain (`PurcBillA4`, `KrRecVch`, `OldItmSaleVch`): SNO, Item Name, Pcs., Gr Wt., Net Wt, Touch%, West%, Fine Wt, Rate
 *   and Amount (NET_AMT); the Total row; "Tax : TAX_PRC%" TAX_AMT (hidden at 0); and the page footer with Rupees
 *   (`ToWords(TOT_AMT, 0)`), Total Amount, Receive Amt (`@TotalRecAmt` = CASH + CARD + CHQ), Vch Desc, Kasar Amt,
 *   Oustanding Amt, and the Opning / Closing Bal, Gold and Silver Bal lines with Cr / Dr.
 *   The copy name is the formula `@InVoiceTipe` (a typo of the `InVoiceType` the form passes, :14086-14100), so the
 *   caption always reads "ORIGINAL", whatever copy is printed.
 */
export type PurchasePrintFile =
  'PurcBillA4Gst' | 'PurcBillA4' | 'KrRecVchGst' | 'KrRecVch' | 'OldItmSaleVch';

export function purchasePrintFile(mainBook: string, bookType: string): PurchasePrintFile {
  const t = String(bookType ?? '').trim() === 'T';
  const main = String(mainBook ?? '').trim();
  if (main === 'KARIGAR RECEIPT') return t ? 'KrRecVchGst' : 'KrRecVch';
  if (main === 'OLD ITEM SALES') return 'OldItmSaleVch';
  return t ? 'PurcBillA4Gst' : 'PurcBillA4';
}

export interface PurchasePrintBalances {
  opAmt: number;
  clAmt: number;
  opGold: number;
  clGold: number;
  opSilver: number;
  clSilver: number;
}

export interface PurchasePrintData {
  file: PurchasePrintFile;
  header: any;
  lines: any[];
  company: any;
  party: any;
  bookName: string;
  bookSrName: string;
  bookType: string;
  mainBook: string;
  balances: PurchasePrintBalances;
}

/** The InVoiceType caption of each MS_PRINT copy (TR_PURC.cs:14084-14104). */
export const PURCHASE_INVOICE_TYPES: Record<string, string> = {
  O: 'ORIGINAL FOR RECIPIENT',
  D: 'DUPLICATE FOR SUPPLIER',
  T: 'TRIPLICATE FOR TRANSPORTER',
};

/** `DC_Main.MsAcBal`: the party's amount, gold and silver before (`<`) and up to (`<=`) the voucher time. */
async function partyBalancesTx(
  tx: any,
  s: VoucherDocumentScope,
  acCode: string,
  at: Date,
): Promise<PurchasePrintBalances> {
  const sums = async (op: '<' | '<=') => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(coalesce("CR_AMT",0) - coalesce("DR_AMT",0)),0)::float AS amt,
              coalesce(sum(CASE WHEN "IT_TYPE"='G' THEN (CASE WHEN "SIGN"='+' THEN coalesce("FINE_WT",0) ELSE -coalesce("FINE_WT",0) END) ELSE 0 END),0)::float AS gold,
              coalesce(sum(CASE WHEN "IT_TYPE"='S' THEN (CASE WHEN "SIGN"='+' THEN coalesce("FINE_WT",0) ELSE -coalesce("FINE_WT",0) END) ELSE 0 END),0)::float AS silver
         FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "AC_CODE"=$5
          AND coalesce("ENTRY_TIME","VCH_DATE"::timestamp) ${op} $6::timestamp`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coYear,
      acCode,
      at,
    );
    const r = rows[0] ?? {};
    return {
      amt: round(Number(r.amt ?? 0), 2),
      gold: round(Number(r.gold ?? 0), 3),
      silver: round(Number(r.silver ?? 0), 3),
    };
  };
  const op = await sums('<');
  const cl = await sums('<=');
  return {
    opAmt: op.amt,
    clAmt: cl.amt,
    opGold: op.gold,
    clGold: cl.gold,
    opSilver: op.silver,
    clSilver: cl.silver,
  };
}

export async function purchasePrintData(
  prisma: any,
  scope: VoucherDocumentScope,
): Promise<PurchasePrintData | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const params = voucherKeyParams(s);
    const [book]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') AS name, coalesce("BOOK_TYPE",'') AS type, coalesce("BOOK_SR_NAME",'') AS sr,
              coalesce("MAIN_BOOK",'') AS main
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coBook,
    );
    const mainBook = String(book?.main ?? '').trim();
    const bookType = String(book?.type ?? '').trim();
    const file = purchasePrintFile(mainBook, bookType);
    const kr = file === 'KrRecVch' || file === 'KrRecVchGst' || file === 'OldItmSaleVch';
    const [dataTable, lineTable] = kr ? ['KR_DATA', 'KR_DETL'] : ['PR_DATA', 'PR_DETL'];
    const [header]: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "${dataTable}" WHERE ${voucherKeyWhere()} LIMIT 1`,
      ...params,
    );
    if (!header) return null;
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, i."IT_NAME", COALESCE(NULLIF(i."HSN_CODE",''), g."HSN_CODE") AS "HSN_CODE"
         FROM "${lineTable}" d
         LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
        WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...params,
    );
    const company = await documentCompanyTx(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    const at = header.VCH_TIME instanceof Date ? header.VCH_TIME : new Date(header.VCH_DATE);
    const balances = await partyBalancesTx(tx, s, String(header.AC_CODE ?? ''), at);
    return {
      file,
      header,
      lines,
      company,
      party,
      bookName: String(book?.name ?? '').trim(),
      bookSrName: String(book?.sr ?? '').trim(),
      bookType,
      mainBook,
      balances,
    };
  });
}

/** `@AcMobile` of the Gst files: the header's typed mobile when it has its own address, else the master's. */
const gstMobile = (h: any, p: any): string =>
  String(h.ADD1 ?? '').trim()
    ? String(h.MOBILE ?? '')
    : String(p.AC_MOBILE ?? '').trim()
      ? String(p.AC_MOBILE)
      : String(p.AC_PHONE ?? '').trim()
        ? String(p.AC_MOBILE ?? '')
        : String(p.AC_MOBILE2 ?? '');

/** PurcBillA4Gst / KrRecVchGst: the GST bill of a T book. */
export function purchaseGstBillHtml(d: PurchasePrintData, ctx: { copy?: string } = {}): string {
  const h = d.header;
  const p = d.party ?? {};
  const ownAddress = String(h.ADD1 ?? '').trim() !== '';
  const addr1 = ownAddress
    ? `${h.ADD1 ?? ''} , ${h.ADD2 ?? ''}`
    : `${p.AC_ADD1 ?? ''} , ${p.AC_ADD2 ?? ''}`;
  const addr2 = ownAddress
    ? `${h.ADD3 ?? ''} , ${h.CITY ?? ''}`
    : `${p.AC_ADD3 ?? ''} , ${p.AC_CITY ?? ''}`;
  const refNo = String(h.BILL_NO ?? '').trim()
    ? `${d.bookSrName}-${h.VCH_NO ?? ''} / Ref No : ${h.BILL_NO}`
    : `${d.bookSrName}-${h.VCH_NO ?? ''}`;
  // @Cashamt: the counter party 00050 is shown as having paid the rest of the bill in cash.
  const cash =
    String(h.AC_CODE ?? '').trim() === '00050'
      ? num(h.TOT_AMT) - num(h.KASAR_AMT)
      : num(h.CASH_AMT);
  const bank = String(h.BANK_NAME ?? '').trim();
  const chq = String(h.CHQ_NO ?? '').trim();
  const drawn = chq ? `${bank} Chq No : ${chq}` : bank;
  // [caption, value, the column whose 0 hides the section] (Section25-33); Section34 has no condition.
  const sections: Array<[string, number, number]> = [
    ['Cash Amount :', cash, num(h.CASH_AMT)],
    ['Card Amount :', num(h.CARD_AMT), num(h.CARD_AMT)],
    [drawn ? `${drawn} Chq Amount :` : 'Chq Amount :', num(h.CHQ_AMT), num(h.CHQ_AMT)],
    ['Kasar Amount :', num(h.KASAR_AMT), num(h.KASAR_AMT)],
  ];
  const rows = sections
    .filter(([, , column]) => column !== 0)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${money(v)}</td></tr>`)
    .concat(`<tr><td>Bill Outstanding :</td><td class="r">${money(h.BILL_OS)}</td></tr>`);
  const settle =
    `<div class="lower settle"><div style="flex:1;align-self:flex-end">Ref By :</div>` +
    `<div class="tot"><table>${rows.join('')}</table></div></div>`;
  // Product is ITEM_MAST.IT_NAME alone: the tag number is not part of `@ItemName`.
  const lines = d.lines.map((l) => ({ ...l, TAG_NO: '' }));
  return docShell({
    title: d.bookName || 'Purchase Bill',
    copy: ctx.copy || PURCHASE_INVOICE_TYPES.O,
    company: d.company,
    billTo: {
      cap: 'Details of Receiver (Billed to) :',
      name: String(h.AC_NAME ?? p.AC_NAME ?? h.AC_CODE ?? ''),
      addr: [addr1, addr2, `Mobile : ${gstMobile(h, p)}`],
      gstin: p.AC_GSTNO,
      state: p.AC_STATE,
    },
    meta: [
      { k: 'Invoice No :', v: refNo },
      { k: 'Invoice Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'State :', v: String(d.company?.CO_STATE ?? '') },
    ],
    body: gstBillBody(h, lines, { sale: true, hideLineOther: true }) + settle,
    footer: saleBillFooter(d.company),
  });
}

const goldText = (v: number): string => `${wt(Math.abs(num(v)))} ${num(v) > 0 ? 'Cr' : 'Dr'}`;

/** PurcBillA4 / KrRecVch / OldItmSaleVch: the plain bill with Touch%, West% and Fine Wt. */
export function purchasePlainBillHtml(d: PurchasePrintData): string {
  const h = d.header;
  const p = d.party ?? {};
  const mobile = String(p.AC_MOBILE ?? '').trim()
    ? `Mo : ${p.AC_MOBILE}`
    : String(p.AC_PHONE ?? '').trim()
      ? `Ph : ${p.AC_MOBILE ?? ''}`
      : `Mo : ${p.AC_MOBILE2 ?? ''}`;
  let sPcs = 0;
  let sGwt = 0;
  let sNwt = 0;
  let sFine = 0;
  let sNet = 0;
  const rows = d.lines
    .map((l) => {
      sPcs += num(l.ITM_PCS);
      sGwt += num(l.ITM_GWT);
      sNwt += num(l.ITM_NWT);
      sFine += num(l.ITM_FINE);
      sNet += num(l.NET_AMT);
      const name = String(l.IT_NAME ?? '').trim() || String(l.IT_CODE ?? '');
      return (
        `<tr><td class="c">${num(l.SR_NO)}</td><td>${esc(name)}</td>` +
        `<td class="r">${num(l.ITM_PCS) || ''}</td><td class="r">${wt(l.ITM_GWT)}</td><td class="r">${wt(l.ITM_NWT)}</td>` +
        `<td class="r">${money(l.ITM_TOUCH)}</td><td class="r">${money(l.ITM_WEST_PRC)}</td><td class="r">${wt(l.ITM_FINE)}</td>` +
        `<td class="r">${money(l.ITM_RATE)}</td><td class="r">${money(l.NET_AMT)}</td></tr>`
      );
    })
    .join('');
  const table =
    `<table class="items"><thead><tr><th>SNO</th><th style="width:26%">Item Name</th><th>Pcs.</th><th>Gr Wt.</th>` +
    `<th>Net Wt</th><th>Touch%</th><th>West%</th><th>Fine Wt</th><th>Rate</th><th>Amount</th></tr></thead>` +
    `<tbody>${rows || '<tr><td colspan="10" class="c">No line items</td></tr>'}</tbody>` +
    `<tfoot><tr><td></td><td class="r">Total :</td><td class="r">${sPcs || ''}</td><td class="r">${wt(sGwt)}</td>` +
    `<td class="r">${wt(sNwt)}</td><td></td><td></td><td class="r">${wt(sFine)}</td><td></td><td class="r">${money(sNet)}</td></tr></tfoot></table>` +
    (num(h.TAX_AMT) !== 0
      ? `<div class="lower"><div style="flex:1"></div><div class="tot"><table><tr><td>Tax : ${esc(num(h.TAX_PRC))}%</td><td class="r">${money(h.TAX_AMT)}</td></tr></table></div></div>`
      : '');
  const b = d.balances;
  const received = num(h.CASH_AMT) + num(h.CARD_AMT) + num(h.CHQ_AMT);
  const band =
    `<div class="lower"><div style="flex:1">` +
    `<div><b>Rupees :</b> ${num(h.TOT_AMT) !== 0 ? esc(crystalToWords(num(h.TOT_AMT))) : ''}</div>` +
    `<div><b>Vch Desc :</b> ${esc(h.VCH_DESC ?? '')}</div>` +
    `<div><b>Opning Bal :</b> ${esc(balanceText(b.opAmt))} &nbsp; <b>Opning Gold :</b> ${esc(goldText(b.opGold))} &nbsp; <b>Silver Bal :</b> ${esc(goldText(b.opSilver))}</div>` +
    `<div><b>Closing Bal :</b> ${esc(balanceText(b.clAmt))} &nbsp; <b>Closing Gold :</b> ${esc(goldText(b.clGold))} &nbsp; <b>Silver Bal :</b> ${esc(goldText(b.clSilver))}</div>` +
    `</div><div class="tot"><table>` +
    `<tr><td>Total Amount :</td><td class="r">${money(h.TOT_AMT)}</td></tr>` +
    `<tr><td>Receive Amt :</td><td class="r">${money(received)}</td></tr>` +
    `<tr><td>Kasar Amt :</td><td class="r">${money(h.KASAR_AMT)}</td></tr>` +
    `<tr><td>Oustanding Amt :</td><td class="r">${money(h.BILL_OS)}</td></tr>` +
    `</table></div></div>`;
  return docShell({
    title: d.bookName || 'Purchase Bill',
    copy: 'ORIGINAL', // @InVoiceTipe: the file ignores the InVoiceType the form passes
    company: d.company,
    billTo: {
      cap: 'Party Name :',
      name: String(h.AC_NAME ?? p.AC_NAME ?? h.AC_CODE ?? ''),
      addr: [
        `${p.AC_ADD1 ?? ''} , ${p.AC_ADD2 ?? ''}`,
        `${p.AC_ADD3 ?? ''} , ${p.AC_CITY ?? ''}`,
        mobile,
        'Gst No : ',
      ],
    },
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'Vch No :', v: String(h.VCH_NO ?? '') },
    ],
    body: table + band,
    footer: '',
  });
}

/** One printed copy of the voucher with the layout the book selects. */
export function purchasePrintHtml(d: PurchasePrintData, ctx: { copy?: string } = {}): string {
  return d.file === 'PurcBillA4Gst' || d.file === 'KrRecVchGst'
    ? purchaseGstBillHtml(d, ctx)
    : purchasePlainBillHtml(d);
}
