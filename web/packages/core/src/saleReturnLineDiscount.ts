import { round } from './money.js';

/**
 * G115: the labour discount of a Sales Return "Receive Item" line, columns 25 LDisc% and 26 LDiscAmt of MSG_PR
 * (TR_SALE_RTN.cs:3659-3664). CommPassTotal_Pr (TR_SALE_RTN.cs:5022-5025, :5051-5071):
 *
 *   if LDisc% <> 0 and LAmt <> 0:  LDiscAmt = Math.Round(LAmt x LDisc% / 100, MsLbrRof)
 *   if RtnMrp <> 0:
 *     if LDisc% <> 0:              LDiscAmt = Math.Round(RtnMrp x LDisc% / 100, MsLbrRof)
 *     line total (col 36)         = RtnMrp (no line tax), the discount is not taken off
 *   else:
 *     line total (col 36)         = LAmt + OthAmt + ItAmt - LDiscAmt
 *
 * Without LDisc% (or with no labour on a line without an MRP) the cell keeps what was typed in it or imported with the
 * bill line (:4605-4615 stores a typed value, :16603-16604 copies SL_DETL.DISC_PRC / DISC_AMT). The save writes
 * DISC_PRC = col 25, DISC_AMT = col 26, TOT_AMT = col 36 and NET_AMT = col 38 (= col 36 without a line Tax%,
 * :14422-14426, :14466-14474). The voucher's own SL_DATA.DISC_AMT stays 0 (:12627-12631): the return has no bill
 * discount.
 */
export interface SaleReturnLineDiscountInput {
  /** Column 24, LAmt: the line's labour amount (already rounded to the whole rupee). */
  labour: number;
  /** Column 25, LDisc%. */
  discountPct?: number | null;
  /** Column 26, LDiscAmt as typed or imported. */
  discountAmount?: number | null;
  /** Column 28, RtnMrp. */
  mrp?: number | null;
}

const value = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Column 26 after CommPassTotal_Pr; `roundLabourRate` is Math.Round(x, MsLbrRof) (RoundingPolicy). */
export function saleReturnLabourDiscount(
  line: SaleReturnLineDiscountInput,
  policy: { roundLabourRate(value: number): number },
): number {
  const pct = value(line.discountPct);
  const labour = value(line.labour);
  const mrp = value(line.mrp);
  let discount = round(value(line.discountAmount), 2);
  if (pct !== 0 && labour !== 0) discount = policy.roundLabourRate((labour * pct) / 100);
  if (mrp !== 0 && pct !== 0) discount = policy.roundLabourRate((mrp * pct) / 100);
  return discount;
}

/**
 * Column 36, the line total the discount comes off: ItAmt + LAmt + OthAmt - LDiscAmt, kept at the cell's "0.00"
 * (:5071). `net` is the line's total before the discount. A line with an RtnMrp keeps its total (:5064-5067).
 */
export function saleReturnDiscountedNet(
  net: number,
  discount: number,
  mrp?: number | null,
): number {
  if (value(mrp) !== 0) return net;
  return round(net - discount, 2);
}
