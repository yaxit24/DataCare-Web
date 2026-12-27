import {
  effectiveSaleRateWith,
  round,
  saleItemRateFromAmount,
  type RoundingPolicy,
  type SaleGridLabourCells,
} from '@datacare/core';
import { editSaleGridRow } from './lineRecalc';

const val = (value: unknown): number => {
  const x = Number(String(value ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};

/**
 * SAL-012, SAL-202: the ItAmt cell typed over. The rate is worked out from the amount (core `saleItemRateFromAmount`,
 * TR_SALE.cs:10819-10874) and the amount stands as typed; an Lbr% that waits for a rate takes it (:10878-10900). The
 * cell emptied leaves no rate and no amount (:12983-12986).
 */
export function withTypedItemAmount<
  T extends SaleGridLabourCells & { rateWith: string; rateType: string },
>(
  row: T,
  weights: { netWt: number; ghtWt: number; fineWt: number },
  companyAmountType: string,
  policy?: RoundingPolicy,
): T {
  const rate = saleItemRateFromAmount(
    {
      ...weights,
      pcs: val(row.pcs),
      grossWt: val(row.grossWt),
      rateWith: effectiveSaleRateWith(row.rateWith, companyAmountType),
      rateType: row.rateType,
    },
    val(row.metalAmount),
    (v) => (policy ? policy.roundItemRate(v) : v),
  );
  return editSaleGridRow(
    // The ghat amount follows the rate worked out here (TR_SALE.cs:10537; B335).
    { ...row, rate: rate ? String(rate) : '', ...(row.ghatAmount ? { ghatAmount: '' } : {}) },
    'metalAmount',
    row.metalAmount ?? '',
    policy,
  );
}

/**
 * SAL-195: Net Wt typed over gives Ls Wt = Gross - Net Wt (TR_SALE.cs:10541-10568), so the three weights of the row
 * always agree. A row without a Gross Wt keeps its Ls Wt, as `derivedNetWt` keeps its Net Wt.
 */
export function withLessFromNet<T extends { grossWt: string; netWt: string; lessWt: string }>(
  row: T,
): T {
  if (String(row.grossWt ?? '').trim() === '') return row;
  const less = round(val(row.grossWt) - val(row.netWt), 3);
  return { ...row, lessWt: less ? String(less) : '' };
}

/** SAL-028, SAL-029: a row with a tag has its ItCode and Pcs locked (TR_SALE.cs:9196-9198, :9244-9246). */
export const saleRowTagged = (row: { tagNo?: string }): boolean =>
  String(row.tagNo ?? '').trim() !== '';
