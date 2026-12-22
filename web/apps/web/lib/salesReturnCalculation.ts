import {
  billTotals,
  salesReturnRoundingPolicy,
  type BillTotals,
  type RoundingPolicy,
} from '@datacare/core';

/** TR_SALE_RTN.cs:4928-4952: F and G are explicit; N, blank and P use net + ghat. */
export function saleReturnAmountType(value: unknown): 'N' | 'G' | 'F' {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  return code === 'F' || code === 'G' ? code : 'N';
}

export function saleReturnBillTotals(
  input: {
    lineNetTotal: number;
    discountAmount?: number;
    taxRatePct: number;
    interState: boolean;
  },
  policy: RoundingPolicy,
): BillTotals {
  return billTotals(input, salesReturnRoundingPolicy(policy));
}
