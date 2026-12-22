import { dotNetRoundDouble } from './money.js';
import { formatCell } from './saleLine.js';

/**
 * The stone grid under a voucher's item line, worked out as `CommPassTotal_Pr_Idtl` does (NextDm TR_PURC.cs:5866-5960,
 * grid MSG_PR_IDTL). Purchase uses it; the columns are the ones a Sales, Sales Return or Sales Order stone row has, so
 * those screens can use it for their own grids once their own statement is compared.
 *
 * Columns: 10 Pcs, 11 PcsWt, 12 Weight, 13 Con%, 14 P/W, 15 Rate, 16 ItAmt, 17 LbrRate, 18 LbrAmt, 19 NetAmt,
 * 20 ConWt (hidden).
 */
export interface StoneGridRow {
  pcs?: number;
  pcsWt?: number;
  grossWt?: number;
  conPct?: number;
  rateType?: string;
  rate?: number;
  amount?: number;
  lbrRate?: number;
  lbrAmount?: number;
  netAmount?: number;
  conWt?: number;
}

const n = (value: number | undefined): number => Number(value ?? 0) || 0;

/** The row after one of its cells was left. A figure with nothing to work it out from stays as typed. */
export function stoneGridRow<T extends StoneGridRow>(input: T): T & StoneGridRow {
  const r: T & StoneGridRow = { ...input };
  if (n(r.pcs) !== 0 && n(r.pcsWt) !== 0) r.grossWt = formatCell(n(r.pcs) * n(r.pcsWt), 3);
  // Con% is a factor here, not a percentage: ConWt = Weight x Con% (:5883; 0.2 turns carats into grams).
  r.conWt = n(r.grossWt) !== 0 && n(r.conPct) !== 0 ? formatCell(n(r.grossWt) * n(r.conPct), 3) : 0;
  const by = String(r.rateType ?? '').toUpperCase();
  if (by === '') {
    if (n(r.grossWt) === 0 && n(r.pcs) !== 0 && n(r.rate) !== 0)
      r.amount = formatCell(n(r.rate) * n(r.pcs), 2);
    else if (n(r.grossWt) !== 0 && n(r.rate) !== 0)
      r.amount = formatCell(n(r.rate) * n(r.grossWt), 2);
  } else if (by === 'P' && dotNetRoundDouble(n(r.rate), 0) !== 0) {
    r.amount = formatCell(n(r.rate) * n(r.pcs), 2);
  } else if (n(r.rate) !== 0) {
    r.amount = formatCell(n(r.rate) * n(r.grossWt), 2);
  }
  if (n(r.lbrRate) !== 0) r.lbrAmount = formatCell(n(r.lbrRate) * n(r.pcs), 2);
  if (n(r.amount) + n(r.lbrAmount) !== 0) r.netAmount = formatCell(n(r.amount) + n(r.lbrAmount), 2);
  return r;
}

/**
 * What the stones give the item line (:5942-5960): the net amounts as Oth Amt, the con weights as Oth Wt, and with a con
 * weight the line's net weight = gross - con weight. A total of zero changes nothing on the line.
 */
export function stoneGridTotals(rows: readonly StoneGridRow[]): {
  otherAmount: number;
  otherWt: number;
} {
  let otherAmount = 0;
  let otherWt = 0;
  for (const row of rows) {
    otherAmount += n(row.netAmount);
    otherWt += n(row.conWt);
  }
  return { otherAmount: formatCell(otherAmount, 2), otherWt: formatCell(otherWt, 3) };
}
