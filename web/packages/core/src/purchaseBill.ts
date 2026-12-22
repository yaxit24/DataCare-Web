import { gstSplit, type MoneyRoundingPolicy } from './calc.js';
import { dotNetRoundDouble } from './money.js';
import { formatCell } from './saleLine.js';

/**
 * The Purchase totals grid, `BILL_TOTAL` (NextDm TR_PURC.cs:15060-15095), shared by the screen's preview and the
 * writer so the shown total is the saved total. Rows: 0 net, 1 discount, 2 tax, 3 TCS, 4 round-off or TDS, 5 total,
 * 8 cash, 9 kasar.
 */
export interface PurchaseBillInput {
  lines: ReadonlyArray<{
    net: number;
    labour: number;
    otherAmount?: number;
    /** ORate: this line's other amount was turned into fine, so it leaves the net (`PrOthAmtLess`, :7541-7544). */
    otherRate?: number;
  }>;
  /** Disc % is taken on the labour total, and while it is not zero it decides the discount (:15064-15067). */
  discountPct?: number;
  discountAmount?: number;
  taxRatePct: number;
  /** The Tax Amt cell as typed, or as held since the net last changed (:15068-15073). Absent: worked out. */
  taxAmount?: number;
  interState: boolean;
  tcsPct?: number;
  /** The TCS Amt cell as typed or held; absent: worked out. */
  tcsAmount?: number;
  /** Row 4 as round-off (PR_TDS_TAX 'N'). */
  roundOff?: number;
  /** Row 4 as TDS (PR_TDS_TAX 'Y'); it comes off the total. */
  tds?: { pct?: number; amount?: number } | null;
}

export interface PurchaseBill {
  net: number;
  discount: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  tcs: number;
  roundOff: number;
  tds: number;
  /** Row 5, what the supplier is owed: TDS taken off. */
  payable: number;
  /** PR_DATA.TOT_AMT: row 5 with the TDS added back (:12594). */
  total: number;
  labour: number;
}

export function purchaseBill(i: PurchaseBillInput, policy: MoneyRoundingPolicy): PurchaseBill {
  const lineNet = formatCell(
    i.lines.reduce((sum, line) => sum + line.net, 0),
    2,
  );
  const labour = formatCell(
    i.lines.reduce((sum, line) => sum + line.labour, 0),
    2,
  );
  const less = i.lines.reduce(
    (sum, line) => sum + (line.otherRate ? (line.otherAmount ?? 0) : 0),
    0,
  );
  const net = formatCell(policy.roundBillTotal(lineNet) - less, 2);
  const discount = i.discountPct
    ? formatCell((labour * i.discountPct) / 100, 2)
    : formatCell(i.discountAmount ?? 0, 2);
  const taxable = formatCell(net - discount, 2);
  const tax = policy.roundTaxAmount(i.taxAmount ?? (taxable * i.taxRatePct) / 100);
  const split = gstSplit(tax, i.interState, policy);
  const tcs =
    i.tcsAmount != null
      ? formatCell(i.tcsAmount, 2)
      : dotNetRoundDouble(((net + tax) * (i.tcsPct ?? 0)) / 100, 0);
  const tds = i.tds
    ? i.tds.amount != null
      ? formatCell(i.tds.amount, 2)
      : dotNetRoundDouble((taxable * (i.tds.pct ?? 0)) / 100, 0)
    : 0;
  const roundOff = i.tds ? 0 : formatCell(i.roundOff ?? 0, 2);
  const payable = policy.roundBillTotal(formatCell(taxable - tds + roundOff + tax + tcs, 4));
  return {
    net,
    discount,
    taxable,
    tax,
    cgst: split.cgst,
    sgst: split.sgst,
    igst: split.igst,
    tcs,
    roundOff,
    tds,
    payable,
    total: formatCell(payable + tds, 2),
    labour,
  };
}

/** The account a cash purchase is booked to: its bill is always paid in cash and its name is the typed one. */
export const PURCHASE_CASH_PARTY = '00050';

/** The cash row on party 00050, `Math.Round(net - discount + tax - kasar, 0)` (:15087-15090); TCS and row 4 are not in it. */
export function purchaseCashPartyCash(
  bill: Pick<PurchaseBill, 'net' | 'discount' | 'tax'>,
  kasar: number,
): number {
  return dotNetRoundDouble(formatCell(bill.net - bill.discount + bill.tax - kasar, 4), 0);
}
