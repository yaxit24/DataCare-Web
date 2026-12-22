import { formatCell } from '@datacare/core';
import { saleStoneKept, type SaleStone } from './saleStones';

/**
 * The stone grids of the Sales Return (NextDm TR_SALE_RTN MSG_IDTL under the items given, MSG_RTN_IDTL under "Receive
 * Item"): the Sales stone grid's columns with the return's own arithmetic (CommPassTotal_Idtl :5620-5717,
 * CommPassTotal_Rtn_Idtl :3410-3490).
 */
const val = (value: unknown): number => {
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};

/**
 * One stone row's derived cells. `entered` is the row when the cursor came to the cell being typed: the desktop works the
 * row out once, on leaving the cell, so a KrWt that was 0 then follows the whole typed Gwt, not its first digit.
 */
export function recalcReturnStone(row: SaleStone, entered: SaleStone = {}): SaleStone {
  const next: SaleStone = { ...row };
  if (val(entered.KR_WT) === 0 && val(next.IT_GWT) !== val(entered.IT_GWT)) next.KR_WT = 0;
  // KrWt and Gwt fill each other while one is 0.
  if (val(next.KR_WT) !== 0 && val(next.IT_GWT) === 0) next.IT_GWT = formatCell(val(next.KR_WT), 3);
  if (val(next.IT_GWT) !== 0 && val(next.KR_WT) === 0) next.KR_WT = formatCell(val(next.IT_GWT), 3);
  const pcs = val(next.IT_PCS);
  const weight = val(next.IT_GWT);
  const con = val(next.IT_CON_PRC);
  next.IT_CON_WT = formatCell(weight * con, 3);
  next.KR_CON_WT = formatCell(val(next.KR_WT) * con, 3);
  const rate = val(next.IT_RATE);
  const by = String(next.IT_RATE_TYPE ?? '').trim();
  if (by === '' && weight === 0) {
    if (pcs !== 0 && rate !== 0) next.IT_AMT = formatCell(rate * pcs, 2);
  } else if (by === 'P' && Math.abs(rate) > 0.5) next.IT_AMT = formatCell(rate * pcs, 2);
  else if (rate !== 0) next.IT_AMT = formatCell(rate * weight, 2);
  const labourRate = val(next.IT_LBR_RATE);
  if (labourRate !== 0) next.IT_LBR_AMT = formatCell(labourRate * pcs, 2);
  const net = val(next.IT_AMT) + val(next.IT_LBR_AMT);
  if (net !== 0) next.IT_NET_AMT = formatCell(net, 2);
  return next;
}

/** What the stones put in the item row; a sum of 0 leaves the row as it is. */
export function returnStoneTotals(
  stones: readonly SaleStone[],
  grossWt: unknown,
): { otherWt?: number; netWt?: number; otherAmount?: number } {
  const sum = (key: string) => stones.reduce((total, stone) => total + val(stone[key]), 0);
  const otherWt = formatCell(sum('IT_CON_WT'), 3);
  const otherAmount = formatCell(sum('IT_NET_AMT'), 2);
  return {
    ...(otherWt !== 0 ? { otherWt, netWt: formatCell(val(grossWt) - otherWt, 3) } : {}),
    ...(otherAmount !== 0 ? { otherAmount } : {}),
  };
}

const FIGURES = [
  'IT_PCS',
  'IT_GWT',
  'KR_WT',
  'IT_CON_PRC',
  'IT_CON_WT',
  'IT_RATE',
  'IT_AMT',
  'IT_LBR_RATE',
  'IT_LBR_AMT',
  'IT_NET_AMT',
];

/** The rows the save sends: Pcs + Gwt + NetAmt not 0 (:13604, :14486), figures as numbers. */
export const returnStonesForSave = (stones: readonly SaleStone[]): SaleStone[] =>
  stones.filter(saleStoneKept).map((stone) => {
    const { IT_NAME: _name, KR_CON_WT: _krConWt, ...row } = stone;
    return {
      ...row,
      ...Object.fromEntries(FIGURES.filter((key) => key in row).map((key) => [key, val(row[key])])),
    };
  });
