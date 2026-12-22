import type { ApprovalExtendedField, ApprovalLine } from '../components/ApprovalGrid';

/**
 * The item grid of Approval Isu and Approval Rtn: the columns the desktop shows, in its order (TR_APR_ISU.cs:3068-3228),
 * and the further saved fields behind "All columns".
 */
export interface ApprovalColumn {
  field: keyof ApprovalLine;
  /** The desktop's header, by which the company's column setup (COL_MAST book APR_DETL) names it. */
  caption: string;
  width: number;
  numeric?: boolean;
  /** Decimals of its sum on the total line (MSG_TOT, :3359-3396). */
  total?: 0 | 2 | 3;
  /** Shown, never typed (:3543-3550). */
  readOnly?: boolean;
  /** The entry box's MaxLength (:3465-3627). */
  maxLength?: number;
  /** Only on the return (:3172-3190). */
  onlyReturn?: boolean;
}

/** The widths keep the desktop's proportions (15 twips a pixel) and bring Fine inside 1366 (U261). Ght% stands between NetWt and GhtWt on the desktop; no formula reads it and no row saves it (desktop-adaptations.md). */
export const APPROVAL_COLUMNS: readonly ApprovalColumn[] = [
  { field: 'tagNo', caption: 'TagNo', width: 94 },
  { field: 'itCode', caption: 'ItCode', width: 72 },
  { field: 'tblCode', caption: 'Counter', width: 54 },
  { field: 'designNo', caption: 'Design', width: 84, maxLength: 20 },
  { field: 'itmSize', caption: 'Size', width: 50, maxLength: 20 },
  { field: 'huid', caption: 'HmId', width: 66, maxLength: 10 },
  { field: 'bagWt', caption: 'BagWt', width: 54, numeric: true, total: 3 },
  { field: 'pcs', caption: 'Pcs', width: 38, numeric: true, total: 0 },
  { field: 'grossWt', caption: 'GrWt', width: 66, numeric: true, total: 3 },
  { field: 'lessWt', caption: 'LsWt', width: 56, numeric: true, total: 3 },
  { field: 'netWt', caption: 'NetWt', width: 66, numeric: true, total: 3 },
  { field: 'ghtWt', caption: 'GhtWt', width: 52, numeric: true, total: 3 },
  { field: 'touch', caption: 'Touch', width: 50, numeric: true },
  { field: 'westPct', caption: 'West%', width: 50, numeric: true },
  { field: 'fineWt', caption: 'Fine', width: 66, numeric: true, total: 3 },
  { field: 'rate', caption: 'ItRate', width: 76, numeric: true },
  { field: 'amount', caption: 'ItAmt', width: 86, numeric: true, total: 2 },
  { field: 'labourPct', caption: 'Lbr%', width: 56, numeric: true },
  { field: 'labourType', caption: 'LType', width: 46, maxLength: 1 },
  { field: 'labourRate', caption: 'LbrRate', width: 70, numeric: true },
  { field: 'labourAmount', caption: 'LbrAmt', width: 76, numeric: true, total: 2 },
  { field: 'otherAmount', caption: 'OthAmt', width: 76, numeric: true, total: 2 },
  { field: 'mrp', caption: 'Mrp', width: 76, numeric: true, total: 3 },
  { field: 'discountPct', caption: 'LDisc%', width: 58, numeric: true },
  { field: 'discountAmount', caption: 'LDiscAmt', width: 72, numeric: true },
  { field: 'netAmount', caption: 'NetAmt', width: 86, numeric: true, total: 2 },
  { field: 'karigarName', caption: 'KrCode', width: 70, maxLength: 5 },
  { field: 'isuNo', caption: 'IsuNo', width: 64, readOnly: true, onlyReturn: true },
  { field: 'isuYrcd', caption: 'Year', width: 84, readOnly: true, onlyReturn: true },
  { field: 'isuDbcd', caption: 'Book', width: 50, readOnly: true, onlyReturn: true },
];

export const approvalColumns = (kind: 'issue' | 'return'): readonly ApprovalColumn[] =>
  kind === 'return' ? APPROVAL_COLUMNS : APPROVAL_COLUMNS.filter((column) => !column.onlyReturn);

/** The saved fields the desktop grid keeps without a width (:6158-6240), shown by "All columns". */
export const APPROVAL_EXTRA_FIELDS: ApprovalExtendedField[] = [
  ['lotNo', 'LotNo'],
  ['itmColor', 'Color'],
  ['tagCost', 'TagCost'],
  ['itType', 'ItType'],
  ['remark', 'Remark'],
  ['karigarNetWt', 'KrNwt'],
  ['karigarTouch', 'KrTouch'],
  ['karigarWestPct', 'KrWst%'],
  ['karigarFine', 'KrFine'],
  ['prCode', 'PrCost'],
  ['hallmarkId2', 'HmId2'],
  ['hallmarkId3', 'HmId3'],
  ['hallmarkId4', 'HmId4'],
  ['hallmarkIdWt', 'HmIdWt'],
  ['hallmarkId2Wt', 'HmId2Wt'],
  ['hallmarkId3Wt', 'HmId3Wt'],
  ['hallmarkId4Wt', 'HmId4Wt'],
  ['adjustGrossWt', 'AdjGwt'],
  ['adjustNetWt', 'AdjNwt'],
  ['lessTouch', 'LTouch'],
  ['lossWt', 'LossWt'],
  ['metalColor', 'MtlColor'],
  ['isuAcCode', 'IsuAc'],
  ['isuAcName', 'IsuAcName'],
  ['rateType', 'RateType'],
  ['isuLcCode', 'IsuLc'],
  ['designImageId', 'Image'],
];

/** A row that takes part in the totals and the save; the trailing empty row, with its Pcs of 1, does not (U261). */
export const approvalRowFilled = (line: ApprovalLine): boolean =>
  !!line.tagNo.trim() ||
  !!line.itCode.trim() ||
  [line.grossWt, line.netWt, line.labourAmount, line.otherAmount, line.mrp].some(
    (value) => Number(value || 0) !== 0,
  );

/** The total line's figure of one column (MSG_TOT_FILL, :3359-3396). */
export const approvalColumnTotal = (
  lines: readonly ApprovalLine[],
  field: keyof ApprovalLine,
): number =>
  lines.reduce(
    (sum, line) => sum + (approvalRowFilled(line) ? Number(line[field] || 0) || 0 : 0),
    0,
  );

/** `NewValTot` (:3401): what the desktop compares to tell a changed grid from an unchanged one on Esc (:6694-6712). */
export const approvalValueTotal = (lines: readonly ApprovalLine[]): number =>
  (['grossWt', 'netWt', 'karigarNetWt', 'otherAmount', 'labourAmount'] as const).reduce(
    (sum, field) => sum + approvalColumnTotal(lines, field),
    0,
  );
