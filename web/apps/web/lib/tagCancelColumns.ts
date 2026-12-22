import type { SubDetailField } from '../components/SubDetailGrid';
import type { GridRow } from './tagCancelVoucher';

/** The columns of TR_TAG_CAN's two grids for Tag Cancel, Tag Transfer and Stock Adjust, and the company's setup of them. */

type ColumnKind =
  | 'index'
  | 'tag'
  | 'item'
  | 'text'
  | 'number'
  | 'display'
  | 'transferItem'
  | 'transferName'
  | 'sign'
  | 'lot';

export interface GridColumn {
  /** The desktop's original caption: the `COL_NAME` of the company column setup (TR_TAG_CAN.cs:2717) and the cell names. */
  label: string;
  /** The header text: the company's own caption (`COL_NEW_NAME`, :2726) when the setup row exists, else `label`. */
  caption?: string;
  kind: ColumnKind;
  field?: keyof GridRow;
  width?: number;
  maxLength?: number;
  /** `MSG_EnterCell` makes this cell read-only once the row holds a tag (cols 4/5/10/28). */
  tagLocked?: boolean;
}

/** The Tag Cancel grid's visible columns, in the desktop order (`MSG_CLEAR`, TR_TAG_CAN.cs:2426-2640). */
export const CANCEL_COLUMNS: readonly GridColumn[] = [
  { label: 'Sr', kind: 'index', width: 28 },
  { label: 'TagNo', kind: 'tag', field: 'tagNo', width: 108 },
  { label: 'ItCode', kind: 'item', field: 'itCode', width: 80, tagLocked: true },
  { label: 'Counter', kind: 'text', field: 'tblCode', width: 48, maxLength: 3, tagLocked: true },
  { label: 'Design', kind: 'text', field: 'designNo', width: 84, maxLength: 20 },
  { label: 'Size', kind: 'text', field: 'itmSize', width: 48, maxLength: 20 },
  { label: 'BagWt', kind: 'number', field: 'bagWt', width: 64 },
  { label: 'Pcs', kind: 'number', field: 'pcs', width: 40, tagLocked: true },
  { label: 'GrWt', kind: 'number', field: 'grossWt', width: 72 },
  { label: 'LsWt', kind: 'number', field: 'lessWt', width: 64 },
  { label: 'NetWt', kind: 'number', field: 'netWt', width: 72 },
  { label: 'Ght%', kind: 'display', field: 'ghtPct', width: 48 },
  { label: 'GhtWt', kind: 'number', field: 'ghtWt', width: 64 },
  { label: 'Touch', kind: 'number', field: 'touch', width: 60 },
  { label: 'West%', kind: 'number', field: 'westPct', width: 60 },
  { label: 'Fine', kind: 'number', field: 'fine', width: 72 },
  { label: 'LbrRate', kind: 'number', field: 'lbrRate', width: 64 },
  { label: 'LbrAmt', kind: 'number', field: 'lbrAmt', width: 72 },
  { label: 'OthAmt', kind: 'number', field: 'othAmt', width: 72 },
  { label: 'Mrp', kind: 'number', field: 'mrp', width: 80 },
  { label: 'KrCode', kind: 'text', field: 'krName', width: 48, maxLength: 5, tagLocked: true },
];

/** The Tag Transfer grid: no ghat, labour, other amount, MRP or karigar; the transfer item instead (:2566-2600). */
export const TRANSFER_COLUMNS: readonly GridColumn[] = [
  ...CANCEL_COLUMNS.filter((column) =>
    [
      'Sr',
      'TagNo',
      'ItCode',
      'Counter',
      'Design',
      'Size',
      'BagWt',
      'Pcs',
      'GrWt',
      'LsWt',
      'NetWt',
      'Touch',
      'West%',
      'Fine',
    ].includes(column.label),
  ),
  { label: 'TrfrItm', kind: 'transferItem', field: 'trfrItCode', width: 96 },
  { label: 'TrfrItmName', kind: 'transferName', field: 'trfrItName', width: 150 },
];

/**
 * The Stock Adjust grid (MSG_CLEAR, TR_TAG_CAN.cs:2514-2566): the Tag Cancel columns without LbrRate, LbrAmt and
 * OthAmt, with Sign after Size; TagLot and ItmLot after TagNo only with Purchase LOT / Item With LOT Stock
 * (:2514-2540, widths 1100).
 */
export function adjustColumns(lots: { tagLot: boolean; itemLot: boolean }): readonly GridColumn[] {
  return CANCEL_COLUMNS.filter(
    (column) => !['LbrRate', 'LbrAmt', 'OthAmt'].includes(column.label),
  ).flatMap((column): GridColumn[] => {
    if (column.label === 'Size') {
      return [column, { label: 'Sign', kind: 'sign', field: 'itmSign', width: 48 }];
    }
    if (column.label === 'TagNo') {
      return [
        column,
        ...(lots.tagLot
          ? [{ label: 'TagLot', kind: 'lot' as const, field: 'lotNo' as const, width: 66 }]
          : []),
        ...(lots.itemLot
          ? [{ label: 'ItmLot', kind: 'lot' as const, field: 'itmLot' as const, width: 66 }]
          : []),
      ];
    }
    return [column];
  });
}

/** TEXT_ENTRY_KeyDown col 8 (TR_TAG_CAN.cs:4259-4263). */
export const ITEM_SIGN_REQUIRED = 'Please Insert Item Sign + or - then Try';

/**
 * The stone grid's columns (`MSG_IDTL`, TR_TAG_CAN.cs:1865-1953) with the desktop caption the company's setup names
 * (`BOOK_NAME = 'TAG_IDTL'`, :1929-1945). ItName is shown beside the picker.
 */
export const STONE_COLUMNS: ReadonlyArray<{ field: SubDetailField; caption: string }> = [
  { field: 'itCode', caption: 'ItCode' },
  { field: 'pcs', caption: 'Pcs' },
  { field: 'grossWt', caption: 'Weight' },
  { field: 'karigarWt', caption: 'KrWt' },
  { field: 'conPct', caption: 'Con%' },
  { field: 'rateType', caption: 'P/W' },
  { field: 'rate', caption: 'Rate' },
  { field: 'amount', caption: 'ItAmt' },
  { field: 'lbrRate', caption: 'LbrRate' },
  { field: 'lbrAmount', caption: 'LbrAmt' },
  { field: 'netAmount', caption: 'NetAmt' },
];

/** One COL_MAST row of `TAG_CAN_DETL` (modules/stock/tagCancel.ts). */
export interface ColumnSetting {
  name: string;
  newName: string;
  visible: boolean;
}

/**
 * U230: the grid the desktop draws. MSG_CLEAR builds every column and then, for each one, reads the company column setup
 * (`BOOK_NAME = 'TAG_CAN_DETL' AND COL_NAME = <caption>`): `YES_NO = 'N'` makes the width 0, so Enter never stops there,
 * and `COL_NEW_NAME` replaces the caption, an empty one blanking it as on the desktop (TR_TAG_CAN.cs:2710-2728). A company with no row for a column shows it.
 */
export function applyColumnSettings(
  base: readonly GridColumn[],
  settings: readonly ColumnSetting[],
): GridColumn[] {
  const byName = new Map(settings.map((setting) => [setting.name, setting] as const));
  return base
    .filter((column) => byName.get(column.label)?.visible !== false)
    .map((column) => {
      // The desktop assigns COL_NEW_NAME whenever the setup row exists, an empty one included (:2726).
      const setting = byName.get(column.label);
      return setting ? { ...column, caption: setting.newName } : column;
    });
}
