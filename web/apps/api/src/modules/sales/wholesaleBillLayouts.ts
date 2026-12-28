import { formatDesktopDate } from '@datacare/core';
import { docShell } from '../documents/docChrome.js';
import type { WholesaleBalances, WholesaleBillBand } from './wholesaleSaleBill.js';
import { billFigures, headLines, joinedParts } from '../documents/billFormats.js';

/**
 * G14 (WP-W1): the two other layouts TR_WH_SALE prints, kept beside WhSalesBill (wholesaleSaleBill.ts).
 *
 * BtnPrint_Click fills RATE_CUT_ISU_REC with the voucher's issue and receive lines, then prints RateCutBill when
 * that holds no row (a voucher with no lines), WhQuotation for a WH QUOT book, else the chosen print file
 * (TR_WH_SALE.cs:13782-13806), always selected to the one voucher (`RptFormula`, :13768).
 */

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
const n = (value: unknown): number => Number(value ?? 0) || 0;
const summ = billFigures('WhSalesBillSumm');
const cut = billFigures('RateCutBill');

interface Context {
  company?: any;
  party?: any;
  invoiceType?: string;
  balances?: WholesaleBalances;
  bookName?: string;
  /** ITEM_MAST.IT_TYPE by item code (WhSalesBillSumm's `{@ItemType}` group). */
  itemTypes?: Record<string, string>;
}

/**
 * WhSalesBillSumm.RPT (report-specs/WhSalesBillSumm.spec.json; groups from extraction_output/rpt_xml): groups
 * ENTRY_TYPE (`@Issue_Rec_Type` "Issue Item" / "Received Item", a new page before each), CO_BOOK (header
 * suppressed), ITEM_MAST.IT_TYPE (`@ItemType` "Gold" / "Silver"), `@VchGroup` = AC_CODE (header: AC_NAME and the
 * sums of Pcs, Gr Wt, Net Wt, FineWt, Net Amount) and VCH_NO (suppressed); the detail is suppressed. Footers: the
 * item type's "Total :" row and the entry type's total row with the same five sums. The page header prints the
 * company name, its first address line, the book's name and the column captions Vch No, Date, Item Name, Pcs.,
 * Gr Wt., Net Wt, Touch, West, FineWt., Net Amount.
 */
export function wholesaleBillSummHtml(voucher: any, context: Context = {}): string {
  const party = context.party ?? {};
  const partyName = String(party.AC_NAME ?? voucher.acName ?? voucher.acCode ?? '');
  const itemType = (line: any) =>
    String(context.itemTypes?.[String(line.itCode ?? '')] ?? '').toUpperCase() === 'G'
      ? 'Gold'
      : 'Silver';
  const sums = (lines: any[]) => ({
    pcs: lines.reduce((s, l) => s + n(l.pcs), 0),
    gwt: lines.reduce((s, l) => s + n(l.grossWt), 0),
    nwt: lines.reduce((s, l) => s + n(l.netWt), 0),
    fine: lines.reduce((s, l) => s + n(l.fine), 0),
    amt: lines.reduce((s, l) => s + n(l.netAmount ?? l.totalAmount), 0),
  });
  // The last total, of the whole Issue or Received part, prints pieces and fine with 2 decimals (Section13).
  const sumCells = (s: ReturnType<typeof sums>, last = false) =>
    `<td class="r">${summ(last ? 'totalPcs' : 'pcs', s.pcs)}</td><td class="r">${summ('wt', s.gwt)}</td>
     <td class="r">${summ('wt', s.nwt)}</td><td></td><td></td>
     <td class="r">${summ(last ? 'totalFine' : 'fine', s.fine)}</td><td class="r">${summ('amount', s.amt)}</td>`;
  const head = `<thead><tr><th>Vch No</th><th>Date</th><th>Item Name</th><th class="r">Pcs.</th>
      <th class="r">Gr Wt.</th><th class="r">Net Wt</th><th class="r">Touch</th><th class="r">West</th>
      <th class="r">FineWt.</th><th class="r">Net Amount</th></tr></thead>`;
  const page = (title: string, lines: any[], first: boolean): string => {
    const types = ['Gold', 'Silver'].filter((t) => lines.some((l) => itemType(l) === t));
    const rows = types
      .map((type) => {
        const group = lines.filter((l) => itemType(l) === type);
        return `<tr class="grp"><td colspan="10"><b>${type}</b></td></tr>
          <tr><td colspan="3" style="padding-left:16px">${esc(partyName)}</td>${sumCells(sums(group))}</tr>
          <tr class="sub"><td colspan="2">${type}</td><td class="r">Total :</td>${sumCells(sums(group))}</tr>`;
      })
      .join('');
    return `<table class="items" style="page-break-before:${first ? 'auto' : 'always'}">${head}<tbody>
        <tr class="grp"><td colspan="10"><b>${esc(title)}</b></td></tr>${rows}
        <tr class="grand"><td colspan="3"></td>${sumCells(sums(lines), true)}</tr>
      </tbody></table>`;
  };
  const issued: any[] = voucher.lines ?? [];
  const received: any[] = voucher.receivedLines ?? [];
  const body =
    (issued.length ? page('Issue Item', issued, true) : '') +
    (received.length ? page('Received Item', received, !issued.length) : '');
  return docShell({
    title: context.bookName || 'Wholesale Sale',
    company: context.company,
    head: headLines(context.company).slice(0, 1), // the file prints CO_ADD1 alone
    fallbackName: 'Company',
    body,
  });
}

/**
 * RateCutBill.RPT (report-specs/RateCutBill.spec.json), the layout of a voucher with no lines: the page header
 * (company, address, `@CoCity`, the book's name, `@InVoiceType`, Vch Date, Vch No, Party Name with `@AcAdd1`,
 * `@AcAdd2`, `@AcMobile`); the group header's two visible rows "Receive (Jama) Fine :" TOT_FINE_CR and "Issue
 * (Udhar) Fine :" TOT_FINE_DR, each with "10 Gm Rate :" FINE_RATE (the column-caption sections are suppressed);
 * the group footer's two stacks "Total amount :" DR_AMT, "Cash Rec Amt :" SL_CASH_AMT, "Cheque Rec Amt :"
 * SL_CHQ_AMT, "Kasar Amt :" SL_KASAR_AMT, "Os Amt :" SL_BILL_OS and "Total amount :" CR_AMT, "Cash Pay Amt :"
 * PR_CASH_AMT, "Cheque Pay Amt :" PR_CHQ_AMT, "Kasr Amt :" PR_KASAR_AMT, "Os Amt :" PR_BILL_OS; the page footer's
 * Vch Desc, the opening and closing money, gold and silver balances, "For : " company and the two signatures.
 * The report's Silver Bal header (Section3) is suppressed. `@InVoiceType` is the copy's word, as WhSalesBill.
 */
export function rateCutBillHtml(
  voucher: any,
  band: WholesaleBillBand & { VCH_DESC?: string },
  context: Context = {},
): string {
  const party = context.party ?? {};
  const c = context.company ?? {};
  const mobile = String(party.AC_MOBILE ?? '').trim();
  const phone = String(party.AC_PHONE ?? '').trim();
  const contact = mobile
    ? `Mo : ${mobile}`
    : phone
      ? `Ph : ${phone}`
      : `Mo : ${String(party.AC_MOBILE2 ?? '').trim()}`;
  // Every row of the file is a section of its own, suppressed when its column is 0 (U359).
  const row = (label: string, value: unknown) =>
    n(value)
      ? `<tr><td class="r">${esc(label)}</td><td class="r">${cut('amount', value)}</td></tr>`
      : '';
  const fineRow = (label: string, value: unknown) =>
    n(value)
      ? `<tr><td>${label}</td><td class="r">${cut('fine', value)}</td>
        <td>10 Gm Rate :</td><td class="r">${cut('rate', band.FINE_RATE)}</td></tr>`
      : '';
  const side = (amount: number) => (amount > 0 ? 'Dr' : amount < 0 ? 'Cr' : 'Dr');
  const fineSide = (fine: number) => (fine > 0 ? 'Cr' : 'Dr');
  const b = context.balances;
  // A balance of 0 is blank and its Dr stands alone; silver has 3 decimals whatever the company's own are (U418). Only
  // Closing Silver keeps the minus of a debit (U450).
  const balance = (
    label: string,
    value: number,
    field: 'bal' | 'gold' | 'opSilver' | 'clSilver',
    s: string,
  ) => `<tr><td>${esc(label)}</td><td class="r">${cut(field, value)}</td><td>${s}</td></tr>`;
  const body = `<div style="display:flex;justify-content:space-between">
      <div><div>Party Name : <b>${esc(voucher.acName ?? party.AC_NAME ?? '')}</b></div>
        <div>${esc(joinedParts(party.AC_ADD1, party.AC_ADD2))}</div><div>${esc(joinedParts(party.AC_ADD3, party.AC_CITY))}</div>
        <div>${esc(contact)}</div></div>
      <div><div>Vch Date : ${esc(formatDesktopDate(voucher.vchDate))}</div><div>Vch No : ${esc(
        String(voucher.voucherNo ?? ''),
      )}</div></div></div>
    <table class="tot" style="width:100%;margin-top:8px"><tbody>
      ${fineRow('Receive (Jama) Fine :', band.TOT_FINE_CR)}
      ${fineRow('Issue (Udhar) Fine :', band.TOT_FINE_DR)}
    </tbody></table>
    <div style="display:flex;justify-content:flex-end"><table class="tot"><tbody>
      ${row('Total amount :', band.DR_AMT)}
      ${row('Cash Rec Amt :', band.SL_CASH_AMT)}
      ${row('Cheque Rec Amt :', band.SL_CHQ_AMT)}
      ${row('Kasar Amt :', band.SL_KASAR_AMT)}
      ${row('Os Amt :', band.SL_BILL_OS)}
      ${row('Total amount :', band.CR_AMT)}
      ${row('Cash Pay Amt :', band.PR_CASH_AMT)}
      ${row('Cheque Pay Amt :', band.PR_CHQ_AMT)}
      ${row('Kasr Amt :', band.PR_KASAR_AMT)}
      ${row('Os Amt :', band.PR_BILL_OS)}
    </tbody></table></div>
    <p>Vch Desc : ${esc(voucher.vchDesc ?? band.VCH_DESC ?? '')}</p>
    ${
      b
        ? `<table class="tot"><tbody>
        ${balance('Oppning Bal :', b.opening.amount, 'bal', side(b.opening.amount))}
        ${balance('Closing Bal :', b.closing.amount, 'bal', side(b.closing.amount))}
        ${balance('OppningGold :', b.opening.gold, 'gold', fineSide(b.opening.gold))}
        ${balance('Closing Gold :', b.closing.gold, 'gold', fineSide(b.closing.gold))}
        ${balance('Oppning Silver :', b.opening.silver, 'opSilver', fineSide(b.opening.silver))}
        ${balance('Closing Silver :', b.closing.silver, 'clSilver', fineSide(b.closing.silver))}
      </tbody></table>`
        : ''
    }
    <div style="display:flex;justify-content:space-between;margin-top:24px">
      <div>Party signature.</div><div><div>For : ${esc(c.CO_NAME ?? '')}</div><div>signature.</div></div></div>`;
  return docShell({
    title: context.bookName || 'Rate Cut',
    company: context.company,
    head: headLines(c),
    fallbackName: 'Company',
    copy: context.invoiceType || 'ORIGINAL',
    body,
  });
}
