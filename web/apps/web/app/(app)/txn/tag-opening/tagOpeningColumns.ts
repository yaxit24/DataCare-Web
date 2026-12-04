/**
 * The Tag Opening / Only Tag Entry grid's main row: the desktop's columns, in the desktop's order, with the company's
 * own column setup applied (TR_TAG_OPBL MSG_CLEAR, :5060-5230 and :5385-5400).
 *
 * The desktop grid (`MSG`) holds every column of the form; a company hides one by a COL_MAST row (BOOK_NAME 'TAG_DETL',
 * COL_NAME the column's caption, YES_NO 'N') and renames one through COL_NEW_NAME. The cursor visits the columns left to
 * right and skips a hidden one (MSG_EnterCell, :5657-5675). The web shows the desktop columns it has a field for, in the
 * desktop's order; the columns it keeps in the "desktop fields" panel and the Full grid (karigar block, hallmark ids,
 * order and manufacturing links) are not in this row. HuId (col 11) has no field on the web yet.
 */
/** The line field a main-row cell edits (a key of the page's line); `fine` is worked out from the row and has no input. */
export type TagColumnKey =
  | 'itCode'
  | 'tagNo'
  | 'tblCode'
  | 'designNo'
  | 'itmSize'
  | 'pcs'
  | 'grossWt'
  | 'lessWt'
  | 'netWt'
  | 'lbrCode'
  | 'touch'
  | 'fine'
  | 'lbrPct'
  | 'lbrType'
  | 'lbrRate'
  | 'lbrAmt'
  | 'othAmt'
  | 'mrp';

/** One cell column: its field, captions and box. */
export interface TagColumn {
  key: TagColumnKey;
  /** The caption the grid shows when the company does not rename it. */
  header: string;
  /** The desktop caption COL_MAST names the column by (COL_MAST.COL_NAME). */
  desktopName: string;
  /** The box in px. */
  width: number;
  /** A number cell (right aligned). */
  numeric: boolean;
  /**
   * The cell the desktop works the row out in when it is left (MSG_LeaveCell -> CommPassTotal, :5849): the web reads the
   * scale on the net weight, remembers the row for the image and stone panels, and fills the karigar block there. The
   * labour cells and the amounts work the row out as they change instead.
   */
  tracksRow: boolean;
}

/** Desktop column order: 3 ItCode, 5 TagNo, 6 Counter, 7 Design, 10 Size, 13 Pcs, 14 GrWt, 15 LsWt, 16 NetWt, 24 LCode,
 *  27 Touch, 29 Fine, 30 Lbr%, 31 LType, 32 LbrRate, 33 LbrAmt, 34 OthAmt, 50 Mrp (:5075-5300). */
export const TAG_COLUMNS: readonly TagColumn[] = [
  col('itCode', 'Item', 'ItCode', 80, false, false),
  col('tagNo', 'Tag No', 'TagNo', 90, false, false),
  col('tblCode', 'Ctr', 'Counter', 40, false, true),
  col('designNo', 'Design', 'Design', 64, false, true),
  col('itmSize', 'Size', 'Size', 48, false, true),
  col('pcs', 'Pcs', 'Pcs', 40, true, true),
  col('grossWt', 'Gross', 'GrWt', 60, true, true),
  col('lessWt', 'Ls Wt', 'LsWt', 50, true, true),
  col('netWt', 'Net', 'NetWt', 60, true, true),
  col('lbrCode', 'LCode', 'LCode', 46, false, false),
  col('touch', 'Touch%', 'Touch', 52, true, true),
  col('fine', 'Fine', 'Fine', 0, true, false),
  col('lbrPct', 'Lbr%', 'Lbr%', 44, true, false),
  col('lbrType', 'LType', 'LType', 28, false, false),
  col('lbrRate', 'LbrRate', 'LbrRate', 56, true, false),
  col('lbrAmt', 'LbrAmt', 'LbrAmt', 64, true, false),
  col('othAmt', 'OthAmt', 'OthAmt', 56, true, false),
  col('mrp', 'MRP', 'Mrp', 64, true, false),
];

function col(
  key: TagColumnKey,
  header: string,
  desktopName: string,
  width: number,
  numeric: boolean,
  tracksRow: boolean,
): TagColumn {
  return { key, header, desktopName, width, numeric, tracksRow };
}

/** One COL_MAST row of the grid (the setup route returns them: modules/stock/tagOpeningPrint.ts). */
export interface ColumnSetting {
  name: string;
  newName: string;
  visible: boolean;
}

export interface TagColumnView extends TagColumn {
  /** The caption shown: the company's COL_NEW_NAME, else the web's own. */
  caption: string;
  /** The cell's place in the Enter order (its `data-grid-column`); -1 for the Fine cell, which takes no cursor. */
  cell: number;
}

/**
 * The columns the company shows, in order. A company's `YES_NO = 'N'` hides a column and its COL_NEW_NAME renames one
 * (:5385-5400). ItCode is never hidden: the row cannot be keyed without it, and the cursor starts there.
 */
export function visibleTagColumns(settings: readonly ColumnSetting[]): TagColumnView[] {
  const byName = new Map(settings.map((setting) => [setting.name, setting] as const));
  let cell = 0;
  return TAG_COLUMNS.filter(
    (column) => column.key === 'itCode' || byName.get(column.desktopName)?.visible !== false,
  ).map((column) => ({
    ...column,
    caption: byName.get(column.desktopName)?.newName || column.header,
    cell: column.key === 'fine' ? -1 : cell++,
  }));
}

/** The cells that take the cursor: what the grid keyboard counts as the row's base columns. */
export const cellCount = (columns: readonly TagColumnView[]): number =>
  columns.filter((column) => column.cell >= 0).length;

/**
 * With a labour code on the row the desktop makes these cells read-only: Lbr%, LbrRate, LbrAmt and Mrp are the labour
 * master's to give (MSG_EnterCell, :5754-5764; West% too, which the web keeps in the desktop fields).
 */
export const LABOUR_CODE_LOCKS: ReadonlySet<TagColumnKey> = new Set([
  'lbrPct',
  'lbrRate',
  'lbrAmt',
  'mrp',
]);
