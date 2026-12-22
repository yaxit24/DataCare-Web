import { Decimal } from 'decimal.js';
import { billTotals, desktopLabourBasisQuantity } from './calc.js';
import { round, roundHalfEven } from './money.js';
import type { RoundingPolicy } from './roundingPolicy.js';

/**
 * The Sales Return settlement: BILL_TOTAL (TR_SALE_RTN.cs:16381-16429), G202.
 *
 * - `nAcDrAmt` is the net of the items given (the top grid) and `nAcCrAmt` the net of the items taken back, each
 *   rounded to whole rupees (:16385-16386).
 * - Their difference goes to column 3, "Payment" (the shop pays the customer), when the return is worth at least as
 *   much as the items given, else to column 4, "Received" (the customer pays) (:16387-16397).
 * - Only column 3 is taxed: tax = round(net x rate / 100, TAX_ROF) and total = round(net + tax, 0) (:16402-16405).
 *   Column 4's total is its net (:16404). The other column is cleared (:16408-16429).
 *
 * `policy` is salesReturnRoundingPolicy(...): whole rupees, half to even (Math.Round), and the company's TAX_ROF.
 */
export interface SaleReturnSettlement {
  /** nAcDrAmt, SL_DATA.NET_AMT (:12623). */
  issuedNet: number;
  /** nAcCrAmt, SL_DATA.RTN_NET_AMT (:12707). */
  returnedNet: number;
  side: 'payment' | 'received';
  /** MSG2_TOTAL[1,3] (Payment) or [1,4] (Received). */
  net: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** MSG2_TOTAL[3,3], RTN_TOT_AMT, or [3,4], TOT_AMT. */
  total: number;
}

export function saleReturnSettlement(
  input: {
    issuedLineNet: number;
    returnedLineNet: number;
    taxRatePct: number;
    interState: boolean;
    /** The Sale Tax cell typed over (MSG2_TOTAL [2,3], :15888-15894): kept until the net or the rate changes. */
    taxAmount?: number;
  },
  policy: RoundingPolicy,
): SaleReturnSettlement {
  const issuedNet = policy.roundBillTotal(input.issuedLineNet);
  const returnedNet = policy.roundBillTotal(input.returnedLineNet);
  const difference = round(returnedNet - issuedNet, 2);
  if (difference < 0)
    return {
      issuedNet,
      returnedNet,
      side: 'received',
      net: -difference,
      tax: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: -difference,
    };
  const totals = billTotals(
    {
      lineNetTotal: difference,
      discountAmount: 0,
      taxRatePct: input.taxRatePct,
      interState: input.interState,
    },
    policy,
  );
  if (input.taxAmount !== undefined) {
    // SGST and CGST are half of the cell each, IGST all of it (:12753-12757).
    const tax = round(input.taxAmount, 2);
    const half = input.interState ? 0 : round(tax / 2, 3);
    return {
      issuedNet,
      returnedNet,
      side: 'payment',
      net: difference,
      tax,
      cgst: half,
      sgst: half,
      igst: input.interState ? tax : 0,
      total: policy.roundBillTotal(round(difference + tax, 2)),
    };
  }
  return {
    issuedNet,
    returnedNet,
    side: 'payment',
    net: difference,
    tax: totals.tax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    igst: totals.igst,
    total: totals.total,
  };
}

/** The weights and pieces a Sales Return line's labour is charged on. */
export interface SaleReturnLabourLine {
  pcs?: unknown;
  grossWt?: unknown;
  netWt?: unknown;
  ghtWt?: unknown;
}

const D = (value: number): Decimal => new Decimal(value);
const labourQuantity = (code: unknown, line: SaleReturnLabourLine, withGhat: boolean) =>
  desktopLabourBasisQuantity(String(code ?? ''), {
    pcs: Number(line.pcs ?? 0) || 0,
    grossWt: Number(line.grossWt ?? 0) || 0,
    netWt: Number(line.netWt ?? 0) || 0,
    ghatWt: Number(line.ghtWt ?? 0) || 0,
    withGhat,
    basisRule: 'saleReturn',
  });

/**
 * LbrAmt from LbrRate by the line's LType, on both grids of the Sales Return: P pieces, N net (+ ghat unless
 * LBR_WITH_GHT = N), K (net + ghat) / 1000, G and any other code gross weight, one Math.Round(.., 0) (the items given,
 * CommPassTotal TR_SALE_RTN.cs:6922-6960; the items taken back, CommPassTotal_Pr :4975-4993).
 */
export function saleReturnLabourAmount(
  code: unknown,
  line: SaleReturnLabourLine,
  rate: unknown,
  withGhat: boolean,
): number {
  return roundHalfEven(labourQuantity(code, line, withGhat).times(D(Number(rate ?? 0) || 0)), 0);
}

/**
 * The LbrRate a typed LbrAmt gives back: Math.Round(amount / quantity, MsLbrRof) by the same LType switch
 * (TR_SALE_RTN.cs:7104-7144); 0 when the quantity is 0. 450 typed on 4 g gross is 112.5, stored 112 when LBR_ROF is 0.
 */
export function saleReturnLabourRateFor(
  code: unknown,
  line: SaleReturnLabourLine,
  amount: unknown,
  withGhat: boolean,
  policy: Pick<RoundingPolicy, 'roundLabourRate'>,
): number {
  const quantity = labourQuantity(code, line, withGhat);
  if (quantity.isZero()) return 0;
  return policy.roundLabourRate(
    D(Number(amount ?? 0) || 0)
      .div(quantity)
      .toNumber(),
  );
}
