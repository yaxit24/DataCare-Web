import { round, type BillTotals } from '@datacare/core';
import type { TenderResult } from '../finance/tender.js';

/**
 * The money columns of a Sales Return header (B04).
 *
 * The desktop bill-total grid has two columns: 3 "Payment" (the return side) and 4 "Received" (the sale side of an
 * exchange) (TR_SALE_RTN.cs:15917-15918). `BILL_TOTAL` fills column 3 when the returned value exceeds the sold value
 * and column 4 otherwise, and clears the other (TR_SALE_RTN.cs:16385-16429). The save writes column 4 into the sale
 * columns and column 3 into the `RTN_*` columns (TR_SALE_RTN.cs:12623-12809):
 *
 *   NET_AMT = nAcDrAmt (:12623)        RTN_NET_AMT  = nAcCrAmt = the return net in whole rupees (:12707, :16386)
 *   TOT_AMT = MSG2_TOTAL[3,4] (:12668)  RTN_TOT_AMT  = MSG2_TOTAL[3,3] = round(net + tax, 0) (:12789, :16405)
 *   CHQ_AMT = MSG2_TOTAL[4,4]          RTN_CHQ_AMT  = MSG2_TOTAL[4,3] (:12793)
 *   CARD_AMT = MSG2_TOTAL[5,4]         RTN_CARD_AMT = MSG2_TOTAL[5,3] (:12797)
 *   CASH_AMT = MSG2_TOTAL[6,4]         RTN_CASH_AMT = MSG2_TOTAL[6,3] (:12801)
 *   KASAR_AMT = MSG2_TOTAL[7,4]        RTN_KASAR_AMT = MSG2_TOTAL[7,3] (:12805)
 *   BILL_OS = MSG2_TOTAL[8,4]          RTN_BILL_OS  = total - cash - cheque - card - kasar (:12809, :16407)
 *
 * The web form has no sale grid, so `nAcDrAmt` and column 4 are 0 and every sale column is 0, as on a desktop
 * return-only voucher. The return's tax stays in TAX_AMT and its split (:12712-12744). UPI has no desktop column on
 * the return; the web keeps the refund paid by UPI in UPI_AMT and takes it off RTN_BILL_OS like the ledger does.
 */
export function returnSideAmounts(
  totals: Pick<BillTotals, 'net' | 'total'>,
  refund: Pick<TenderResult, 'cashAmt' | 'kasar' | 'paidNow'>,
  input: { chequeAmt?: number; cardAmt?: number; upiAmt?: number },
): Record<string, number> {
  const cheque = round2dp(Number(input.chequeAmt ?? 0));
  const card = round2dp(Number(input.cardAmt ?? 0));
  return {
    NET_AMT: 0,
    TOT_AMT: 0,
    CASH_AMT: 0,
    CHQ_AMT: 0,
    CARD_AMT: 0,
    KASAR_AMT: 0,
    BILL_OS: 0,
    UPI_AMT: round2dp(Number(input.upiAmt ?? 0)),
    RTN_NET_AMT: totals.net,
    RTN_TOT_AMT: totals.total,
    RTN_CASH_AMT: refund.cashAmt,
    RTN_CHQ_AMT: cheque,
    RTN_CARD_AMT: card,
    RTN_KASAR_AMT: refund.kasar,
    RTN_BILL_OS: round2dp(totals.total - refund.paidNow - refund.kasar),
  };
}

/**
 * A stored return header's return-side amounts, for the screen and the print. A voucher saved by the web before B04
 * kept them in the sale columns and left `RTN_*` at 0; the sale column is read when the `RTN_*` one is 0. An exchange
 * (G202, items given out on SL_DETL) keeps both sides: its settlement is the side that carries the bill, column 3
 * (RTN_*) when the shop pays and column 4 (the sale columns) when the customer pays (TR_SALE_RTN.cs:16381-16429).
 */
export function storedReturnAmounts(
  h: Record<string, unknown>,
  exchange = false,
): {
  net: number;
  total: number;
  cash: number;
  cheque: number;
  card: number;
  kasar: number;
  outstanding: number;
  /** G202: 'received' when the customer pays the difference. */
  side: 'payment' | 'received';
} {
  if (exchange) {
    const received = num(h.RTN_TOT_AMT) === 0 && num(h.TOT_AMT) !== 0;
    const col = (rtn: string, sale: string): number => num(received ? h[sale] : h[rtn]);
    return {
      net: num(h.RTN_NET_AMT),
      total: col('RTN_TOT_AMT', 'TOT_AMT'),
      cash: col('RTN_CASH_AMT', 'CASH_AMT'),
      cheque: col('RTN_CHQ_AMT', 'CHQ_AMT'),
      card: col('RTN_CARD_AMT', 'CARD_AMT'),
      kasar: col('RTN_KASAR_AMT', 'KASAR_AMT'),
      outstanding: col('RTN_BILL_OS', 'BILL_OS'),
      side: received ? 'received' : 'payment',
    };
  }
  const pick = (rtn: string, sale: string): number => {
    const value = num(h[rtn]);
    return value !== 0 ? value : num(h[sale]);
  };
  return {
    net: pick('RTN_NET_AMT', 'NET_AMT'),
    total: pick('RTN_TOT_AMT', 'TOT_AMT'),
    cash: pick('RTN_CASH_AMT', 'CASH_AMT'),
    cheque: pick('RTN_CHQ_AMT', 'CHQ_AMT'),
    card: pick('RTN_CARD_AMT', 'CARD_AMT'),
    kasar: pick('RTN_KASAR_AMT', 'KASAR_AMT'),
    outstanding: pick('RTN_BILL_OS', 'BILL_OS'),
    side: 'payment',
  };
}

const num = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round2dp = (n: number): number => round(n, 2);
