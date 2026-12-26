import { formatDesktopDate } from '@datacare/core';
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
import {
  documentCompanyTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';
import { salePartyBalancesTx } from './salePrintChoice.js';
import { storedReturnAmounts } from './saleReturnHeaderAmounts.js';

/**
 * G10 (WP-P1, D8): the Sales Return print variants of TR_SALE_RTN.BtnPrint_Click (TR_SALE_RTN.cs:15192-15212):
 * `SalesRtnA4Gst` on a T book, `SalesRtnA4` on any other, for the voucher's SL_DATA row, with OpAmt / ClAmt of the
 * party before and after the voucher (TR_SALE_RTN.cs:13613-13621, DC_Main.MsAcBal). The desktop stages the sold items
 * (SL_DETL, ENTRY_TYPE 'I') and the received items (SL_DETL_RTN, 'R') into RATE_CUT_ISU_REC first (:15193-15196);
 * SalesRtnA4 reads that table, SalesRtnA4Gst reads SL_DETL_RTN.
 *
 * SalesRtnA4Gst (web/apps/api/report-specs/SalesRtnA4Gst.spec.json): the SalesBillA4Gst columns over SL_DETL_RTN,
 * "Against Invoice No :" SL_DATA.BILL_NO and the caption "Date Of Invoice :" (no field beside it), Net Amount
 * RTN_NET_AMT, the tax heads, Total Amount RTN_TOT_AMT, Cash (`@Cashamt` = RTN_CASH_AMT), Card RTN_CARD_AMT, Chq
 * RTN_CHQ_AMT with `@DrownBank`, Kasar RTN_KASAR_AMT, "Ref By :" AC_MAST.AC_REF_CODE with Bill Outstanding RTN_BILL_OS
 * (Section34, no suppress condition), and the SalesBillA4Gst footer. Its "Ledger Opening Bal :" and "Ledger Closing
 * Bal :" objects are suppressed by `{SL_DATA.AC_CODE} = '00045' OR {@OsPrint} = 'N'` and `@OsPrint` is the constant 'N'
 * that no desktop form sets, so the credit note never shows them although TR_SALE_RTN passes OpAmt / ClAmt
 * (TR_SALE_RTN.cs:13613-13621): they are not printed here either.
 *
 * SalesRtnA4 (report-specs/SalesRtnA4.spec.json): "Issue Item" and "Received Item" groups (`@Issue_Rec_Type`), SNO,
 * Item Name (`@ItemName` TAG_NO - IT_NAME), Pcs., Gr Wt., Net Wt, Lbr Rate, Lbr Amt, Oth Amt, Net Amount; a Paid Amt /
 * Received Amt band: Total Amount (`@CrTot` RTN_NET_AMT / `@DrTot` NET_AMT), Cash, Card and Chq Amount (RTN_* / sale
 * columns), Kasar Amount (KASAR_AMT on both sides), Bill Oustanding (RTN_BILL_OS / BILL_OS); Vch Desc, "Amt Bal :"
 * `@OpAmt` and "Os Bal :" `@ClAmt` with Cr (> 0) or Dr; the footer For, Party signature. and signature.
 */
export interface SaleReturnPrintData {
  header: any;
  sold: any[];
  returned: any[];
  company: any;
  party: any;
  bookName: string;
  bookType: string;
  bookSrName: string;
  balances: { opAmt: number; clAmt: number };
}

/**
 * G114: the staging of TR_SALE_RTN.cs:15193-15196 puts the items given (SL_DETL) into RATE_CUT_ISU_REC with SR_NO =
 * OLD_SRNO, the lines taken back (SL_DETL_RTN) with their own SR_NO; SalesRtnA4 groups and sorts on ENTRY_TYPE and that
 * SR_NO (Group #2 / #3, SalesRtnA4.xml) and prints a line in the SR_NO group header (Section9).
 */
const LINES = (table: 'SL_DETL' | 'SL_DETL_RTN') =>
  `SELECT d.*, i."IT_NAME", COALESCE(NULLIF(i."HSN_CODE",''), g."HSN_CODE") AS "HSN_CODE"
     FROM "${table}" d
     LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
     LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
    WHERE ${voucherKeyWhere('d')}
    ORDER BY ${table === 'SL_DETL' ? 'coalesce(d."OLD_SRNO",0), ' : ''}d."SR_NO"`;

export async function saleReturnPrintData(
  prisma: any,
  scope: VoucherDocumentScope,
): Promise<SaleReturnPrintData | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const params = voucherKeyParams(s);
    const [header]: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "SL_DATA" WHERE ${voucherKeyWhere()} LIMIT 1`,
      ...params,
    );
    if (!header) return null;
    const sold: any[] = await tx.$queryRawUnsafe(LINES('SL_DETL'), ...params);
    const returned: any[] = await tx.$queryRawUnsafe(LINES('SL_DETL_RTN'), ...params);
    const [book]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') AS name, coalesce("BOOK_TYPE",'') AS type, coalesce("BOOK_SR_NAME",'') AS sr
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coBook,
    );
    const company = await documentCompanyTx(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    const at = header.VCH_TIME instanceof Date ? header.VCH_TIME : new Date(header.VCH_DATE);
    const balances = await salePartyBalancesTx(tx, s as any, String(header.AC_CODE ?? ''), at);
    return {
      header,
      sold,
      returned,
      company,
      party,
      bookName: String(book?.name ?? '').trim(),
      bookType: String(book?.type ?? '').trim(),
      bookSrName: String(book?.sr ?? '').trim(),
      balances,
    };
  });
}

const partyBox = (h: any, p: any) => {
  const mobile = String(p.AC_MOBILE ?? '').trim()
    ? `Mo : ${p.AC_MOBILE}`
    : String(p.AC_PHONE ?? '').trim()
      ? `Ph : ${p.AC_MOBILE ?? ''}`
      : `Mo : ${p.AC_MOBILE2 ?? ''}`;
  return {
    cap: 'Party Name :',
    name: String(h.AC_NAME ?? p.AC_NAME ?? h.AC_CODE ?? ''),
    addr: [
      `${p.AC_ADD1 ?? ''} , ${p.AC_ADD2 ?? ''}`,
      `${p.AC_ADD3 ?? ''} , ${p.AC_CITY ?? ''}`,
      mobile,
    ],
  };
};

const text = (value: unknown): string => String(value ?? '').trim();

/** SalesRtnA4Gst: the GST credit note of a T book. */
export function salesRtnA4GstHtml(d: SaleReturnPrintData, ctx: { copy?: string } = {}): string {
  // A web voucher saved before B04 kept the return in the sale columns (storedReturnAmounts). An exchange (G202) is
  // always written with RTN_*, and SalesRtnA4Gst prints RTN_NET_AMT / RTN_TOT_AMT as stored, 0 on a Received
  // exchange (G114).
  const amounts = d.sold.length
    ? { net: num(d.header.RTN_NET_AMT), total: num(d.header.RTN_TOT_AMT) }
    : storedReturnAmounts(d.header);
  const h = { ...d.header, NET_AMT: amounts.net, TOT_AMT: amounts.total };
  const bank = String(h.BANK_NAME ?? '').trim();
  const chq = String(h.CHQ_NO ?? '').trim();
  const drawn = chq ? `${bank} Chq No : ${chq}` : bank;
  const rows: Array<[string, number]> = [
    ['Cash Amount :', num(h.RTN_CASH_AMT)],
    ['Card Amount :', num(h.RTN_CARD_AMT)],
    [drawn ? `${drawn} Chq Amount :` : 'Chq Amount :', num(h.RTN_CHQ_AMT)],
    ['Kasar Amount :', num(h.RTN_KASAR_AMT)],
    ['Bill Outstanding :', num(h.RTN_BILL_OS)],
  ];
  // The tender sections are hidden at 0; Bill Outstanding (Section34) prints even then, with "Ref By :".
  const settle =
    `<div class="lower settle"><div style="flex:1;align-self:flex-end">Ref By : ${esc(d.party?.AC_REF_CODE ?? '')}</div>` +
    `<div class="tot"><table>` +
    rows
      .filter(([caption, v]) => v !== 0 || caption === 'Bill Outstanding :')
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${money(v)}</td></tr>`)
      .join('') +
    `</table></div></div>`;
  const p = d.party ?? {};
  // @AcAdd1, @AcAdd2 and @AcMobile: the voucher's own address and mobile when it has an address, else the party's. The
  // layout's phone branch prints the empty mobile; the web prints the phone.
  const typed = text(h.ADD1) !== '';
  const mobile = typed
    ? text(h.MOBILE)
    : text(p.AC_MOBILE) || text(p.AC_PHONE) || text(p.AC_MOBILE2);
  return docShell({
    title: d.bookName || 'Credit Note',
    copy: ctx.copy || 'ORIGINAL FOR RECIPIENT',
    company: d.company,
    billTo: {
      cap: 'Details of Receiver (Billed to) :',
      name: String(h.AC_NAME ?? p.AC_NAME ?? h.AC_CODE ?? ''),
      addr: [
        ...(typed
          ? [h.ADD1, h.ADD2, h.ADD3, h.CITY]
          : [p.AC_ADD1, p.AC_ADD2, p.AC_ADD3, p.AC_CITY]),
        mobile && `Mobile : ${mobile}`,
      ].filter((line) => text(line)),
      gstin: p.AC_GSTNO,
      state: p.AC_STATE,
    },
    meta: [
      { k: 'Invoice No :', v: `${d.bookSrName}-${h.VCH_NO ?? ''}` },
      { k: 'Against Invoice No :', v: String(h.BILL_NO ?? '') },
      { k: 'Invoice Date :', v: formatDesktopDate(h.VCH_DATE) },
      // Text24: the layout has the caption and no field beside it.
      { k: 'Date Of Invoice :', v: '' },
    ],
    // Other Charg is a column without figures: `@LbrPrint` is the constant 'N', which hides them (U331).
    body:
      gstBillBody(h, d.returned, { sale: true, hideLineOther: true, hideOtherTotal: true }) +
      settle,
    footer: saleBillFooter(d.company),
  });
}

/** SalesRtnA4: the issue and received item groups and the Paid / Received band of a non-T book. */
export function salesRtnA4Html(d: SaleReturnPrintData, ctx: { copy?: string } = {}): string {
  const h = d.header;
  let sr = 0;
  // Group #3 is the staged SR_NO: OLD_SRNO for an item given, SR_NO for a line taken back; one row per group (Section9).
  const bySrNo = (lines: any[], key: 'OLD_SRNO' | 'SR_NO') => {
    const seen = new Set<number>();
    return lines.filter((l) => {
      const k = num(l[key]);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  const group = (caption: string, lines: any[]) =>
    lines.length
      ? `<tr><td colspan="9"><b>${esc(caption)}</b></td></tr>` +
        lines
          .map((l) => {
            sr += 1; // @SrNo: WhilePrintingRecords, counting across both groups
            const tag = String(l.TAG_NO ?? '').trim();
            const name = String(l.IT_NAME ?? '').trim() || String(l.IT_CODE ?? '');
            return (
              `<tr><td class="c">${sr}</td><td>${esc(tag ? `${tag} - ${name}` : name)}</td>` +
              `<td class="r">${num(l.ITM_PCS) || ''}</td><td class="r">${wt(l.ITM_GWT)}</td><td class="r">${wt(l.ITM_NWT)}</td>` +
              `<td class="r">${money(l.LBR_RATE)}</td><td class="r">${money(l.LBR_AMT)}</td><td class="r">${money(l.OTH_AMT)}</td>` +
              `<td class="r">${money(l.NET_AMT)}</td></tr>`
            );
          })
          .join('')
      : '';
  const table =
    `<table class="items"><thead><tr><th>SNO</th><th style="width:30%">Item Name</th><th>Pcs.</th><th>Gr Wt.</th>` +
    `<th>Net Wt</th><th>Lbr Rate</th><th>Lbr Amt</th><th>Oth Amt</th><th>Net Amount</th></tr></thead><tbody>` +
    group('Issue Item', bySrNo(d.sold, 'OLD_SRNO')) +
    group('Received Item', bySrNo(d.returned, 'SR_NO')) +
    `</tbody></table>`;
  const row = (k: string, paid: unknown, received: unknown) =>
    `<tr><td>${esc(k)}</td><td class="r">${money(paid)}</td><td class="r">${money(received)}</td></tr>`;
  const band =
    `<div class="lower"><div style="flex:1"><div><b>Vch Desc :</b> ${esc(h.VCH_DESC ?? '')}</div>` +
    `<div><b>Amt Bal :</b> ${esc(balanceText(d.balances.opAmt))}</div>` +
    `<div><b>Os Bal :</b> ${esc(balanceText(d.balances.clAmt))}</div>` +
    // Section8 prints the captions "Cr Gold" and "Dr Gold" with no field under them (SalesRtnA4.xml Text14, Text20).
    `<div><span style="margin-right:4em">Cr Gold</span><span>Dr Gold</span></div></div>` +
    `<div class="tot"><table><tr><td></td><td class="r"><b>Paid Amt</b></td><td class="r"><b>Received Amt</b></td></tr>` +
    row('Total Amount :', h.RTN_NET_AMT, h.NET_AMT) +
    row('Cash Amount :', h.RTN_CASH_AMT, h.CASH_AMT) +
    row('Card Amount :', h.RTN_CARD_AMT, h.CARD_AMT) +
    row('Chq Amount :', h.RTN_CHQ_AMT, h.CHQ_AMT) +
    row('Kasar Amount :', h.KASAR_AMT, h.KASAR_AMT) +
    row('Bill Oustanding :', h.RTN_BILL_OS, h.BILL_OS) +
    `</table></div></div>`;
  const c = d.company ?? {};
  return docShell({
    title: d.bookName || 'Sales Return',
    copy: ctx.copy || 'ORIGINAL',
    company: d.company,
    billTo: partyBox(h, d.party ?? {}),
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'Vch No :', v: String(h.VCH_NO ?? '') },
      { k: 'Ref No :', v: String(h.BILL_NO ?? '') },
    ],
    body: table + band,
    footer:
      `<div class="foot"><div class="bank" style="align-self:flex-end">Party signature.</div>` +
      `<div class="sign"><div class="for">For : ${esc(c.CO_NAME ?? 'Company')}</div><div>signature.</div></div></div>`,
  });
}

export function saleReturnPrintHtml(d: SaleReturnPrintData, ctx: { copy?: string } = {}): string {
  return d.bookType === 'T' ? salesRtnA4GstHtml(d, ctx) : salesRtnA4Html(d, ctx);
}
