import type { OrderLabourPolicy } from '@datacare/core';
import { commitSalesOrderLabour, setSalesOrderCell, type Row } from './salesOrderForm';
import type { SaleTagScanCells } from './saleTagScan';

/**
 * U248: the Sales Order's TagNo cell fills its row from the tag's BAR_DETL row (TR_SALE_ORD.cs:7490-7690): item, counter,
 * design, size, bag, pcs, gross, less, net, ghat, touch, wastage, labour %, type, rate and amount, other amount, karigar
 * figures, tag cost, MRP, rate type, the tag's own rate (ITM_RATE, col 18), product, hallmark ids and the tag serial
 * (VCH_SRNO, col 42) the save keeps on SL_ORD_DETL (:9208-9215, :9262). A zero cell is blank, as the Sales scan shows it.
 */
const cell = (value: unknown): string =>
  value == null || Number(value) === 0 ? '' : String(value);
const text = (value: unknown): string => String(value ?? '');

export function applyOrderTagScan(row: Row, scan: SaleTagScanCells): Row {
  if (!scan.found) return row;
  const cells: Array<[keyof Row, string]> = [
    ['vchSrno', scan.vchSrno == null ? '' : String(scan.vchSrno)],
    ['itCode', text(scan.itCode) || row.itCode],
    ['tblCode', text(scan.tblCode)],
    ['designNo', text(scan.designNo)],
    ['itmSize', text(scan.itmSize)],
    ['bagWt', cell(scan.bagWt)],
    ['pcs', cell(scan.pcs)],
    ['grossWt', cell(scan.grossWt)],
    ['lessWt', cell(scan.tagLessWt ?? scan.lessWt)],
    ['netWt', cell(scan.netWt)],
    ['ghtPct', cell(scan.ghtPct)],
    ['ghtWt', cell(scan.ghtWt)],
    ['touch', cell(scan.touch)],
    ['westPct', cell(scan.westPct)],
    ['labourPct', cell(scan.labourPct)],
    ['labourType', text(scan.labourCode)],
    ['labourRate', cell(scan.labourRate)],
    ['labourAmount', cell(scan.labourAmount)],
    ['otherAmount', cell(scan.otherAmount)],
    ['mrp', cell(scan.mrp)],
    ['rateType', text(scan.rateType)],
    ['rate', cell(scan.itmRate)],
    ['karigarName', text(scan.karigarName)],
    ['karigarNetWt', cell(scan.karigarNetWt)],
    ['karigarTouch', cell(scan.karigarTouch)],
    ['karigarWestPct', cell(scan.karigarWestPct)],
    ['karigarFine', cell(scan.karigarFine)],
    ['tagCost', cell(scan.tagCost)],
    ['prCode', text(scan.prCode)],
    ['huid', text(scan.huid)],
    ['hallmarkId2', text(scan.hallmarkId2)],
    ['hallmarkId3', text(scan.hallmarkId3)],
    ['hallmarkId4', text(scan.hallmarkId4)],
    ['hallmarkIdWt', cell(scan.hallmarkIdWt)],
    ['hallmarkId2Wt', cell(scan.hallmarkId2Wt)],
    ['hallmarkId3Wt', cell(scan.hallmarkId3Wt)],
    ['hallmarkId4Wt', cell(scan.hallmarkId4Wt)],
  ];
  let next = row;
  for (const [field, value] of cells) next = setSalesOrderCell(next, field, value);
  // TagNo is the row's identity, not a committed cell: it is not in the order's dirty-field list.
  return { ...next, tagNo: scan.tagNo, calculationPending: true };
}

/** The same tag twice in one order is "Duplicate Tag No" (TR_SALE_ORD.cs:7538-7545). */
export function orderDuplicateTag(rows: readonly Row[], index: number, tagNo: string): boolean {
  const typed = tagNo.trim().toUpperCase();
  return !!typed && rows.some((row, i) => i !== index && row.tagNo.trim().toUpperCase() === typed);
}

/**
 * The leave of every cell the tag filled (the desktop's cell-leave calculation runs for each, :6328-7164): the weights and
 * rate first, then the one labour cell the tag carries (Lbr% else rate else amount), so the row is priced and the edit
 * journal the server replays matches the cells.
 */
export function priceOrderTagRow(
  before: Row,
  filled: Row,
  policy: OrderLabourPolicy & { itemAmountType?: string },
): Row {
  const fields: Array<keyof Row> = [
    'pcs',
    'grossWt',
    'netWt',
    'ghtWt',
    'touch',
    'westPct',
    'rate',
    'otherAmount',
  ];
  const labour = (['labourPct', 'labourRate', 'labourAmount'] as const).find(
    (field) => Number(filled[field] || 0) !== 0,
  );
  if (labour) fields.push(labour);
  let row = filled;
  for (const field of fields) row = commitSalesOrderLabour(before, row, field, policy);
  return row;
}
