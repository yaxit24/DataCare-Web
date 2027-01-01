import { isWalkInAccount } from '../masters/walkInParty.js';
import { printed } from '../reports/crystalPage.js';
import { BILL_FORMATS, joinedParts, partyGstLine, billFigure, seriesVchNo } from './billFormats.js';
import { esc, num, type DocMeta } from './docChrome.js';

/**
 * G106 / B132 (WP-P1, D8): the settlement and balance lines of a retail sale bill, as the SalesBillA4Gst layout has
 * them (web/apps/api/report-specs/SalesBillA4Gst.spec.json and extraction_output/rpt_xml/SalesBillA4Gst.xml; the
 * layout `TR_SALE` prints for a T book, TR_SALE.cs:16496-16500, and the one the web bill follows column by column).
 *
 * The footer is one GroupFooter section per row (Section25-34). Every tender section carries the suppress condition
 * `{SL_DATA.<column>} = 0` of its own column:
 *
 * - Section25 "Cash Amount :" `@Cashamt`, suppressed when CASH_AMT = 0. `@Cashamt` is
 *   `if {SL_DATA.AC_CODE} = '00045' then TOT_AMT - ADV_AMT - OLD_GL_AMT - OLD_SL_AMT - KASAR_AMT else CASH_AMT` (the
 *   counter cash party is shown as having paid the rest of the bill in cash). SalesBillHzGst's formula leaves out
 *   ADV_AMT; A4Gst, A4 and the other A4 files subtract it;
 * - Section26 "Card Amount :" CARD_AMT; Section27 `@DrownBank` and "Chq Amount :" CHQ_AMT; Section28 "Advance Amt :"
 *   ADV_AMT; Section29 "Gold Amount :" OLD_GL_AMT; Section30 "Silver Amount :" OLD_SL_AMT; Section31 "Scheme Amt :"
 *   SCHM_AMT; Section32 "Cash Paid :" CASH_PAID; Section33 "Kasar Amount :" KASAR_AMT, each hidden at 0;
 * - Section34 "Ref By :" and "Bill Outstanding :" BILL_OS has no suppress condition, so it prints even at 0.00.
 *
 * The layout has no "Total Received" row (`@TotalRecAmt` is a formula of the file that no object uses; SalesBillHzGst
 * places it) and no UPI row, so neither prints. `@DrownBank` is `BANK_NAME + ' Chq No : ' + CHQ_NO` when a cheque
 * number is typed, else BANK_NAME.
 *
 * The page header (Section1) holds "Ledger Opening Bal :" `@OpAmt` and "Ledger Closing Bal :" `@ClAmt` with their
 * Cr/Dr (`if {@OpAmt} > 0 then 'Cr' else 'Dr'`), suppressed when AC_CODE = '00045'. TR_SALE passes
 * `OpAmt = ` and `ClAmt = ` with the party's Sum(CR_AMT - DR_AMT) before and after the voucher (TR_SALE.cs:16503-16507,
 * DC_Main.MsAcBal), for every print but the HUID one.
 *
 * '00045' is the cash party: the web-provisioned company holds the same role as WALKIN (`isWalkInAccount`), so both take
 * the two rules above. The web also takes the card, cheque, UPI, scheme and credit-note amounts off the printed cash, as
 * it does off the saved one (desktop-adaptations.md, "Cash party's Cash"): the file's formula leaves them in, so the
 * tender rows would add up to more than the bill.
 */
export interface SaleBalances {
  opAmt: number;
  clAmt: number;
}

/**
 * The balance as the desktop print shows it: the figure as it stands in the format of its field (U415; `b` leaves a zero
 * blank and its Dr stands alone), then Cr above 0, else Dr. Whether a debit keeps its minus is the field's
 * own setting: `500.00 Dr` on the GST bills, `-500.00 Dr` on SalesBillVr and SalesRtnA4 (U450). A credit balance is positive (Sum(CR - DR)).
 */
export const balanceText = (amount: number, format: string): string =>
  `${billFigure(num(amount), format)} ${num(amount) > 0 ? 'Cr' : 'Dr'}`;

/** The tenders and the bill's balance have one format in every file of a sale. */
const money = (value: number) => printed(value, BILL_FORMATS.gstBill.foot);

const otherTenders = (h: any): unknown[] => [
  h.CARD_AMT,
  h.CHQ_AMT,
  h.UPI_AMT,
  h.SCHM_AMT,
  h.CRNT_ADJ_AMT,
];

export interface SaleSettlementOptions {
  /**
   * The sale bill (SalesBillA4Gst footer): Bill Outstanding and "Ref By :" print even at 0.00. A document that only
   * shares the body (a quotation, a credit note, an e-bill) lists the tenders it carries and nothing else; default true.
   */
  a4gst?: boolean;
}

export function saleSettlementRows(
  h: any,
  opts: SaleSettlementOptions = {},
): Array<[string, string]> {
  // SalesBillA4Gst's @Cashamt (it subtracts ADV_AMT, unlike SalesBillHzGst's), less the other tenders.
  const cash = isWalkInAccount(h.AC_CODE)
    ? num(h.TOT_AMT) -
      [h.ADV_AMT, h.OLD_GL_AMT, h.OLD_SL_AMT, h.KASAR_AMT, ...otherTenders(h)].reduce(
        (sum: number, v) => sum + num(v),
        0,
      )
    : num(h.CASH_AMT);
  const bank = String(h.BANK_NAME ?? '').trim();
  const chq = String(h.CHQ_NO ?? '').trim();
  const drawn = chq ? `${bank} Chq No : ${chq}` : bank;
  // [caption, the printed value, the column whose 0 suppresses the section]
  const sections: Array<[string, number, number]> = [
    ['Cash Amount :', cash, num(h.CASH_AMT)],
    ['Card Amount :', num(h.CARD_AMT), num(h.CARD_AMT)],
    [drawn ? `${drawn} Chq Amount :` : 'Chq Amount :', num(h.CHQ_AMT), num(h.CHQ_AMT)],
    ['Advance Amt :', num(h.ADV_AMT), num(h.ADV_AMT)],
    ['Gold Amount :', num(h.OLD_GL_AMT), num(h.OLD_GL_AMT)],
    ['Silver Amount :', num(h.OLD_SL_AMT), num(h.OLD_SL_AMT)],
    ['Scheme Amt :', num(h.SCHM_AMT), num(h.SCHM_AMT)],
    ['Cash Paid :', num(h.CASH_PAID), num(h.CASH_PAID)],
    ['Kasar Amount :', num(h.KASAR_AMT), num(h.KASAR_AMT)],
  ];
  const rows: Array<[string, string]> = sections
    .filter(([, , column]) => column !== 0)
    .map(([caption, value]) => [caption, money(value)]);
  if (opts.a4gst !== false || num(h.BILL_OS) !== 0)
    rows.push(['Bill Outstanding :', money(num(h.BILL_OS))]);
  return rows;
}

/**
 * The opening and closing balance of the party, as the two header rows of SalesBillA4Gst's Section1. Nothing for the
 * counter cash party, or when the print passes no balances (the HUID print).
 */
export function saleBalanceMeta(h: any, balances?: SaleBalances): DocMeta[] {
  if (!balances || isWalkInAccount(h.AC_CODE)) return [];
  return [
    { k: 'Ledger Opening Bal :', v: balanceText(balances.opAmt, BILL_FORMATS.gstBill.opAmt) },
    { k: 'Ledger Closing Bal :', v: balanceText(balances.clAmt, BILL_FORMATS.gstBill.clAmt) },
  ];
}

/**
 * The receiver as SalesBillA4Gst prints it: "Name :" is SL_DATA.AC_NAME, the name on the bill, so a walk-in bill carries
 * the customer's own name; `@AcAdd1` / `@AcAdd2` / `@AcMobile` are the bill's address, city and mobile when the bill has
 * an address, else the party's. Every line prints, also where its parts are empty (U419).
 */
export function saleBillParty(h: any, p: any): { name: string; addr: string[]; extra: string[] } {
  const text = (v: unknown) => String(v ?? '').trim();
  const own = text(h.ADD1) !== '';
  const mobile = own ? text(h.MOBILE) : text(p.AC_MOBILE) || text(p.AC_MOBILE2);
  return {
    name: text(h.AC_NAME) || text(p.AC_NAME) || text(h.AC_CODE),
    addr: [
      own ? joinedParts(h.ADD1, h.ADD2) : joinedParts(p.AC_ADD1, p.AC_ADD2),
      own ? joinedParts(h.ADD3, h.CITY) : joinedParts(p.AC_ADD3, p.AC_CITY),
      `Mobile : ${mobile}`,
    ],
    extra: [partyGstLine(p)],
  };
}

/**
 * `@RefNo` (SalesBillA4Gst): the book's series name and the voucher number, `T1-00028`, then "Ref No : " and the typed
 * Bill No when there is one. A document that is not a sale's own bill passes no series, and a book without one prints
 * the number alone (G388).
 */
export const saleInvoiceNo = (h: any, series?: string): string => {
  const billNo = String(h.BILL_NO ?? '').trim();
  return `${seriesVchNo(series, h.VCH_NO)}${billNo ? ` / Ref No : ${billNo}` : ''}`;
};

/** The settlement table below the bill body: the tender rows, and "Ref By :" beside the Bill Outstanding row. */
export function saleSettlementHtml(
  h: any,
  opts: SaleSettlementOptions & { refBy?: string } = {},
): string {
  const rows = saleSettlementRows(h, opts);
  if (!rows.length) return '';
  return (
    `<div class="lower settle"><div style="flex:1;align-self:flex-end">${
      opts.a4gst === false ? '' : `Ref By : ${esc(opts.refBy ?? '')}`
    }</div>` +
    `<div class="tot"><table>` +
    rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${esc(v)}</td></tr>`).join('') +
    `</table></div></div>`
  );
}
