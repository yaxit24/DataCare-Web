import { round, stoneGridRow, stoneGridTotals, type OrderLabourPolicy } from '@datacare/core';
import type { SubDetailField, SubDetailRow } from '../components/SubDetailGrid';
import { commitSalesOrderLabour, setSalesOrderCell, type Row } from './salesOrderForm';

/**
 * The parts of the Sales Order row that come from another cell: the net and ghat weight, and what the stone grid gives
 * the row. Each figure is filled as the desktop fills it and then left like a typed cell, so it reaches the row's journal.
 */
type Policy = OrderLabourPolicy & { itemAmountType?: string };

const num = (value: unknown): number => Number(value) || 0;
const fill = (row: Row, field: keyof Row, value: string, policy: Policy): Row =>
  num(row[field]) === num(value) && String(row[field] ?? '').trim()
    ? row
    : commitSalesOrderLabour(row, setSalesOrderCell(row, field, value), field, policy);

/**
 * A cell leave with its weights: NetWt = GrWt - LsWt when either changed, and put back whenever both are there
 * (TR_SALE_ORD.cs:6328, :6344-6351); GhtWt = NetWt x Ght% / 100 (:6355-6362). `keepNet` leaves NetWt to the operator
 * who is moving into that cell.
 */
export function leaveSalesOrderCell(
  previous: Row,
  row: Row,
  field: keyof Row,
  policy: Policy,
  keepNet = false,
): Row {
  // Pcs is shown and kept without decimals (:5678-5685).
  const pcs = field === 'pcs' && row.pcs.trim() ? Number(row.pcs) : 0;
  const whole = Number.isInteger(pcs) || !Number.isFinite(pcs);
  let next = commitSalesOrderLabour(
    previous,
    whole ? row : setSalesOrderCell(row, 'pcs', round(pcs, 0).toFixed(0)),
    field,
    policy,
  );
  // A weight that is not a number stays a draft (refused on save); it never rewrites the others.
  if (
    ![next.grossWt, next.lessWt, next.netWt, next.ghtPct].every((cell) =>
      Number.isFinite(Number(cell || 0)),
    )
  )
    return next;
  const gross = num(next.grossWt);
  const less = num(next.lessWt);
  const weighed = field === 'grossWt' || field === 'lessWt';
  // An emptied GrWt is another one than NetWt stands on, so NetWt goes to 0 with it (:6315-6328; B355).
  const emptied = field === 'grossWt' && gross === 0 && num(previous.grossWt) !== 0;
  if (
    (weighed && !keepNet && (next.grossWt.trim() || next.lessWt.trim() || emptied)) ||
    (field === 'netWt' && gross !== 0 && less !== 0)
  )
    next = fill(next, 'netWt', (round(gross - less, 3) || 0).toFixed(3), policy);
  const net = num(next.netWt);
  if ((weighed || field === 'netWt' || field === 'ghtPct') && num(next.ghtPct) !== 0 && net !== 0)
    next = fill(next, 'ghtWt', round((net * num(next.ghtPct)) / 100, 3).toFixed(3), policy);
  return next;
}

const STONE_NUMBERS = [
  'pcs',
  'grossWt',
  'conPct',
  'rate',
  'amount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
] as const satisfies readonly SubDetailField[];

/** One stone row after a cell leave (CommPassTotal_Idtl, TR_SALE_ORD.cs:5088-5138; core stoneGrid.ts). */
export function leaveOrderStone(row: SubDetailRow): SubDetailRow {
  const next: SubDetailRow = { ...row };
  // Weight and KrWt fill each other when one is blank (:5088-5096).
  if (num(next.karigarWt) !== 0 && num(next.grossWt) === 0) next.grossWt = next.karigarWt;
  if (num(next.grossWt) !== 0 && num(next.karigarWt) === 0) next.karigarWt = next.grossWt;
  const figures = Object.fromEntries(STONE_NUMBERS.map((key) => [key, num(next[key])]));
  const worked = stoneGridRow({ ...figures, rateType: String(next.rateType ?? '').trim() });
  const put = (key: SubDetailField, value: number, decimals: number) => {
    if (value !== num(next[key])) next[key] = value.toFixed(decimals);
  };
  put('conWt', num(worked.conWt), 3);
  put('amount', num(worked.amount), 2);
  put('lbrAmount', num(worked.lbrAmount), 2);
  put('netAmount', num(worked.netAmount), 2);
  const karigar = stoneGridRow({ grossWt: num(next.karigarWt), conPct: num(next.conPct) });
  put('karigarConWt', num(karigar.conWt), 3);
  return next;
}

/**
 * What the stones give the row (:5142-5166): the con weight as LsWt with NetWt = GrWt - LsWt, the net amounts as OthAmt,
 * then the row is worked out. A total of 0 changes nothing.
 */
export function applyOrderStoneTotals(row: Row, policy: Policy): Row {
  const totals = stoneGridTotals(
    row.components.map((stone) => ({
      conWt: num(stone.conWt),
      netAmount: num(stone.netAmount),
    })),
  );
  let next = row;
  if (totals.otherWt !== 0) {
    if (num(next.lessWt) !== totals.otherWt)
      next = setSalesOrderCell(next, 'lessWt', totals.otherWt.toFixed(3));
    next = leaveSalesOrderCell(next, next, 'lessWt', policy);
  }
  const karigar = round(
    row.components.reduce((sum, stone) => sum + num(stone.karigarConWt), 0),
    3,
  );
  if (karigar !== 0) {
    const net = round(num(next.grossWt) - karigar, 3).toFixed(3);
    if (num(next.karigarNetWt) !== num(net)) next = setSalesOrderCell(next, 'karigarNetWt', net);
  }
  if (totals.otherAmount !== 0)
    next = fill(next, 'otherAmount', totals.otherAmount.toFixed(2), policy);
  return next;
}

/** A stone's item or design picked in its list fills the cells beside it (:4836-4900): type, name and sale rate. */
export function pickOrderStone(
  row: SubDetailRow,
  field: SubDetailField,
  picked: Record<string, unknown>,
): SubDetailRow {
  const text = (value: unknown) => String(value ?? '').trim();
  if (field === 'itCode')
    return { ...row, itCode: text(picked.code), itType: text(picked.IT_TYPE) || row.itType };
  if (field !== 'dmCode') return row;
  return {
    ...row,
    dmCode: text(picked.code),
    dmName: text(picked.name),
    ...(num(row.rate) === 0 && num(picked.SL_RATE) !== 0 ? { rate: text(picked.SL_RATE) } : {}),
  };
}

/** Item grid columns the company hides, in the walk's order, with the row cell each one is. */
const WALKED: ReadonlyArray<[column: string, field: keyof Row]> = [
  ['Color', 'itmColor'],
  ['BagWt', 'bagWt'],
  ['Ght%', 'ghtPct'],
  ['GhtWt', 'ghtWt'],
  ['Touch', 'touch'],
  ['West%', 'westPct'],
  ['Lbr%', 'labourPct'],
  ['LType', 'labourType'],
  ['LbrRate', 'labourRate'],
  ['LbrAmt', 'labourAmount'],
  ['OthAmt', 'otherAmount'],
  ['Mrp', 'mrp'],
];

/**
 * The Enter walk over a tag's row blanks every hidden cell it crosses except Counter, Design and Size, and the next
 * shown cell's leave works the row out again (MSG_EnterCell, TR_SALE_ORD.cs:5593-5622), as B148 and B157 on the Sales
 * grid.
 */
export function walkHiddenOrderCells(row: Row, hidden: ReadonlySet<string>, policy: Policy): Row {
  let next = row;
  for (const [column, field] of WALKED) {
    if (!hidden.has(column) || !String(next[field] ?? '').trim()) continue;
    next = setSalesOrderCell(next, field, '');
    next = commitSalesOrderLabour(next, next, field, policy);
  }
  return next;
}
