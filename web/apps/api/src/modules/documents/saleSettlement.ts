import { esc, money, num } from './docChrome.js';

/**
 * G106 (WP-P1, D8): the settlement and balance lines of a retail sale bill. The Crystal layouts are not in the
 * repository; their fields are, in the extracted formulas of the sale bill (web/apps/api/report-specs/
 * SalesBillHzGst.spec.json, the sale bill layout named in G106; TR_SALE prints it for book 026, TR_SALE.cs:16496-16500):
 *
 * - `Cashamt` = `if {SL_DATA.AC_CODE} = '00045' then TOT_AMT - OLD_GL_AMT - OLD_SL_AMT - KASAR_AMT else CASH_AMT`
 *   (the counter cash party is shown as having paid the bill in cash);
 * - `DrownBank` = `BANK_NAME + ' Chq No : ' + CHQ_NO` when a cheque number is typed, else BANK_NAME;
 * - `TotalRecAmt` = `CASH_AMT + CARD_AMT + CHQ_AMT`;
 * - `OpAmt` / `ClAmt` with `OpAmtCrDr` / `ClAmtCrDr` = `if {@OpAmt} > 0 then 'Cr' else 'Dr'`: TR_SALE passes
 *   `OpAmt = ` and `ClAmt = ` with the party's Sum(CR_AMT - DR_AMT) before and after the voucher (TR_SALE.cs:16503-16507,
 *   DC_Main.MsAcBal), for every print but the HUID one.
 *
 * Every SL_DATA tender column that is not zero prints one line: order advance (ADV_AMT), old gold (OLD_GL_AMT), old
 * silver (OLD_SL_AMT), scheme (SCHM_AMT), cash, card (CARD_AMT), UPI (UPI_AMT), cheque (CHQ_AMT with DrownBank), the
 * total received, kasar (KASAR_AMT) and the balance due (BILL_OS).
 */
export interface SaleBalances {
  opAmt: number;
  clAmt: number;
}

/** `Format(x, "0.00")` with the report's Cr/Dr word: a credit balance is positive (Sum(CR - DR)). */
export const balanceText = (amount: number): string =>
  `${money(Math.abs(num(amount)))} ${num(amount) > 0 ? 'Cr' : 'Dr'}`;

export function saleSettlementRows(h: any): Array<[string, string]> {
  const cash =
    String(h.AC_CODE ?? '').trim() === '00045'
      ? num(h.TOT_AMT) - num(h.OLD_GL_AMT) - num(h.OLD_SL_AMT) - num(h.KASAR_AMT)
      : num(h.CASH_AMT);
  const bank = String(h.BANK_NAME ?? '').trim();
  const chq = String(h.CHQ_NO ?? '').trim();
  const drawn = chq ? `${bank} Chq No : ${chq}` : bank;
  const received = num(h.CASH_AMT) + num(h.CARD_AMT) + num(h.CHQ_AMT);
  // B132: the captions and order of SalesBillA4Gst's footer sections (Section25-34); UPI_AMT is a web tender column the
  // layout has no row for, and Total Received is SalesBillHzGst's @TotalRecAmt.
  const rows: Array<[string, number]> = [
    ['Cash Amount :', cash],
    ['Card Amount :', num(h.CARD_AMT)],
    ['UPI Amount :', num(h.UPI_AMT)],
    [drawn ? `${drawn} Chq Amount :` : 'Chq Amount :', num(h.CHQ_AMT)],
    ['Total Received :', received],
    ['Advance Amt :', num(h.ADV_AMT)],
    ['Gold Amount :', num(h.OLD_GL_AMT)],
    ['Silver Amount :', num(h.OLD_SL_AMT)],
    ['Scheme Amt :', num(h.SCHM_AMT)],
    ['Cash Paid :', num(h.CASH_PAID)],
    ['Kasar Amount :', num(h.KASAR_AMT)],
    ['Bill Outstanding :', num(h.BILL_OS)],
  ];
  return rows.filter(([, v]) => v !== 0).map(([k, v]) => [k, money(v)]);
}

/** The settlement table and, when passed, the Opening / Closing balance lines, below the bill body. */
export function saleSettlementHtml(h: any, balances?: SaleBalances): string {
  const rows = saleSettlementRows(h);
  if (balances) {
    rows.push(['Ledger Opening Bal :', balanceText(balances.opAmt)]);
    rows.push(['Ledger Closing Bal :', balanceText(balances.clAmt)]);
  }
  if (!rows.length) return '';
  return (
    `<div class="lower settle"><div style="flex:1"></div><div class="tot"><table>` +
    rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${esc(v)}</td></tr>`).join('') +
    `</table></div></div>`
  );
}
