import type { OrderLabourPolicy } from '@datacare/core';
import { commitSalesOrderLabour, setSalesOrderCell, type Row } from './salesOrderForm';
import {
  SUB_DETAIL_COLUMNS,
  type SubDetailField,
  type SubDetailRow,
} from '../components/SubDetailGrid';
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

const STONE_CELLS: Partial<Record<SubDetailField, string>> = {
  itCode: 'IT_CODE',
  dmCode: 'DM_CODE',
  dmName: 'DM_NAME',
  dmSize: 'DM_SIZE',
  dmSfNo: 'DM_SFNO',
  pcs: 'IT_PCS',
  grossWt: 'IT_GWT',
  karigarWt: 'KR_WT',
  conPct: 'IT_CON_PRC',
  rateType: 'IT_RATE_TYPE',
  rate: 'IT_RATE',
  amount: 'IT_AMT',
  lbrRate: 'IT_LBR_RATE',
  lbrAmount: 'IT_LBR_AMT',
  netAmount: 'IT_NET_AMT',
  conWt: 'IT_CON_WT',
  karigarConWt: 'KR_CON_WT',
  itType: 'IT_TYPE',
};
const tagStoneRow = (stone: Record<string, unknown>): SubDetailRow =>
  Object.fromEntries(
    Object.entries(STONE_CELLS).map(([field, column]) => [
      field,
      SUB_DETAIL_COLUMNS[field as SubDetailField].numeric
        ? cell(stone[column])
        : text(stone[column]),
    ]),
  );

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
    ['itemAmount', cell(scan.itmAmount)],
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
  // TagNo and the image number are the tag's own, not committed cells: the server copies the image from the tag.
  // The tag's stones replace the row's (TR_SALE_ORD.cs:7703-7745).
  return {
    ...next,
    tagNo: scan.tagNo,
    components: (scan.stones ?? []).map((stone, index) => ({
      ...tagStoneRow(stone),
      isrNo: String(index + 1),
    })),
    componentDirty: {},
    calculationPending: true,
  };
}

/** The same tag twice in one order is "Duplicate Tag No" (TR_SALE_ORD.cs:7538-7545). */
export function orderDuplicateTag(rows: readonly Row[], index: number, tagNo: string): boolean {
  const typed = tagNo.trim().toUpperCase();
  return !!typed && rows.some((row, i) => i !== index && row.tagNo.trim().toUpperCase() === typed);
}

/**
 * The tag fills its cells in one go and CommPassTotal runs once (TR_SALE_ORD.cs:7748), so the row is worked out on one
 * leave: the filled cells go into the journal as drafts and the rate type's leave prices them.
 */
export function priceOrderTagRow(
  before: Row,
  filled: Row,
  policy: OrderLabourPolicy & { itemAmountType?: string },
): Row {
  return commitSalesOrderLabour(before, filled, 'rateType', policy);
}
