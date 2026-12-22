import { dotNetRoundDouble } from './money.js';
import { formatCell2 } from './saleLine.js';

/**
 * The Sales totals grid's own figures (NextDm TR_SALE.cs BILL_TOTAL, :18952-19150), shared by the Sales screen and the
 * API. The tax and the total are `billTotals` with `exactTaxable`: the tax is worked out on Net - Discount as it stands
 * (:18967), only the tax itself is rounded.
 */

/**
 * Disc Amt from Disc% (:18958-18960): while Disc% is not 0 every BILL_TOTAL writes Format(labour total x Disc% / 100,
 * "0.00") over the discount. The base is the LbrAmt total (MSG_TOT[0,27]), not the bill's net. `null` leaves the amount
 * as typed (Disc% 0).
 */
export function saleDiscountFromPct(labourTotal: number, discountPct: number): number | null {
  if (!Number.isFinite(discountPct) || discountPct === 0) return null;
  return formatCell2((labourTotal * discountPct) / 100);
}

export interface WalkInCashInput {
  /** Tot Amt (row 5). */
  total: number;
  /** Old gold + old silver (rows 9 and 10). */
  oldAmount: number;
  /** Order advance (row 8), kasar (row 14) and UPI (row 12, column 1). */
  advance: number;
  kasar: number;
  upi: number;
  /**
   * Cheque, card, scheme and credit notes. The desktop leaves them in the cash figure (:19140-19148), so a card payment
   * is booked as cash too and Os Amt goes below 0. The web takes them off (desktop-adaptations.md, "Cash party's Cash").
   */
  otherTenders?: number;
  /** ALL_ROF_REMOVE 'Y': paise kept, else whole rupees. */
  digits: 0 | 2;
}

/**
 * The cash party's Cash and Cash Paid (:19125-19148): old metal above the bill gives no cash and pays the excess back;
 * otherwise the cash is all that is left to pay. .NET Math.Round, half to even.
 */
export function walkInCashFigures(p: WalkInCashInput): { cash: number; paid: number } {
  const r = (v: number) => dotNetRoundDouble(v, p.digits);
  if (p.oldAmount > p.total) return { cash: 0, paid: r(p.oldAmount - p.total) };
  const cash = r(p.total - p.oldAmount - p.advance - p.kasar - p.upi - (p.otherTenders ?? 0));
  return { cash: cash > 0 ? cash : 0, paid: 0 };
}

/**
 * Whether the bill needs a PAN (:14944): Net Amt (row 0, before the discount and the tax) at or above PAN_CARD_VAL on a
 * tax book (BOOK_TYPE 'T') that is not a quotation. The company setting's 0 is 200000 (MS_OPNCOMP.cs:869-871), read so
 * by the settings loader.
 */
export function salePanRequired(p: {
  net: number;
  panCardVal: number;
  bookType: string;
  quotation: boolean;
}): boolean {
  return !p.quotation && p.bookType === 'T' && p.net >= p.panCardVal;
}
