/**
 * The Tag Opening / Only Tag Entry grid's main row: the desktop's columns, in the desktop's order, with the company's
 * own column setup applied (TR_TAG_OPBL MSG_CLEAR, NextDm :4982-5187 and :5293-5306).
 *
 * The desktop grid (`MSG`) holds every column of the form; a company hides one by a COL_MAST row (BOOK_NAME 'TAG_DETL',
 * COL_NAME the column's caption, YES_NO 'N') and renames one through COL_NEW_NAME. The cursor visits the columns left to
 * right and skips a hidden one (MSG_EnterCell, :5567-5590). The web shows every desktop column the company shows
 * (TOP-014, 016, 017). A column the installer's setup hides (`setupOnly`) shows only when the company has a row for it that
 * says so; without a row it is in the "more fields" panel and the Full grid. Image (col 51) is the tag image panel.
 */
/** The line field a main-row cell edits (a key of the page's line); `fine` is worked out from the row and has no input. */
export type TagColumnKey =
  | 'itCode'
  | 'ordNo'
  | 'tagNo'
  | 'tblCode'
  | 'designNo'
  | 'itmStyle'
  | 'image'
  | 'itmColor'
  | 'itmSize'
  | 'hallmarkId'
  | 'bagWt'
  | 'pcs'
  | 'grossWt'
  | 'lessWt'
  | 'netWt'
  | 'karigarOthWt'
  | 'karigarNetWt'
  | 'karigarGhtPct'
  | 'karigarGhtWt'
  | 'karigarTouch'
  | 'karigarWestPct'
  | 'karigarFine'
  | 'lbrCode'
  | 'ghtPct'
  | 'ghtWt'
  | 'touch'
  | 'westPct'
  | 'fine'
  | 'lbrPct'
  | 'lbrType'
  | 'lbrRate'
  | 'lbrAmt'
  | 'othAmt'
  | 'karigarLbrRate'
  | 'karigarLbrAmt'
  | 'karigarOthAmt'
  | 'rate'
  | 'itmAmt'
  | 'karigarCost'
  | 'tagCost'
  | 'mainMarginPct'
  | 'mainMrp'
  | 'itmMargin'
  | 'mrp'
  | 'remark'
  | 'karigarName';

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
  /** Hidden by the installer's column setup: shown only for a company whose COL_MAST row says so. */
  setupOnly: boolean;
}

/** Desktop column order (:4982-5187): 3 ItCode, 4 OrdNo, 5 TagNo, 6 Counter, 7 Design, 8 Style, 9 Color, 10 Size, 11 HuId,
 *  12 BagWt, 13 Pcs to 16 NetWt, 17 KrOthWt to 23 KrFine, 24 LCode, 25 Ght% to 34 OthAmt, 35 KrLRate to 37 KrOthAmt,
 *  43 ItRate to 50 Mrp, 52 Remark, 53 KrCod. */
export const TAG_COLUMNS: readonly TagColumn[] = [
  col('itCode', 'Item', 'ItCode', 64, false),
  col('ordNo', 'OrdNo', 'OrdNo', 56, false, true),
  col('tagNo', 'Tag No', 'TagNo', 72, false),
  col('tblCode', 'Ctr', 'Counter', 32, false),
  col('designNo', 'Design', 'Design', 46, false),
  col('itmStyle', 'Style', 'Style', 60, false, true),
  col('itmColor', 'Color', 'Color', 56, false, true),
  col('itmSize', 'Size', 'Size', 36, false),
  col('hallmarkId', 'HuId', 'HuId', 52, false),
  col('bagWt', 'BagWt', 'BagWt', 50, true, true),
  col('pcs', 'Pcs', 'Pcs', 28, true),
  col('grossWt', 'Gross', 'GrWt', 52, true),
  col('lessWt', 'Ls Wt', 'LsWt', 42, true),
  col('netWt', 'Net', 'NetWt', 52, true),
  col('karigarOthWt', 'KrOthWt', 'KrOthWt', 54, true, true),
  col('karigarNetWt', 'KrNwt', 'KrNwt', 56, true, true),
  col('karigarGhtPct', 'KrGht%', 'KrGht%', 48, true, true),
  col('karigarGhtWt', 'KrGht', 'KrGht', 50, true, true),
  col('karigarTouch', 'KrTouch', 'KrTouch', 50, true, true),
  col('karigarWestPct', 'KrWst%', 'KrWst%', 46, true, true),
  col('karigarFine', 'KrFine', 'KrFine', 56, true, true),
  col('lbrCode', 'LCode', 'LCode', 38, false),
  col('ghtPct', 'Ght%', 'Ght%', 44, true, true),
  col('ghtWt', 'GhtWt', 'GhtWt', 50, true, true),
  col('touch', 'Touch%', 'Touch', 46, true),
  col('westPct', 'West%', 'West%', 46, true, true),
  col('fine', 'Fine', 'Fine', 0, true),
  col('lbrPct', 'Lbr%', 'Lbr%', 40, true),
  col('lbrType', 'LType', 'LType', 24, false),
  col('lbrRate', 'LbrRate', 'LbrRate', 52, true),
  col('lbrAmt', 'LbrAmt', 'LbrAmt', 54, true),
  col('othAmt', 'OthAmt', 'OthAmt', 46, true),
  col('karigarLbrRate', 'KrLRate', 'KrLRate', 54, true, true),
  col('karigarLbrAmt', 'KrLAmt', 'KrLAmt', 58, true, true),
  col('karigarOthAmt', 'KrOthAmt', 'KrOthAmt', 58, true, true),
  col('rate', 'ItRate', 'ItRate', 58, true, true),
  col('itmAmt', 'ItAmt', 'ItAmt', 64, true, true),
  col('karigarCost', 'PrCost', 'PrCost', 48, true),
  col('tagCost', 'TagCost', 'TagCost', 64, true, true),
  col('mainMarginPct', 'MMargin', 'MMargin', 50, true, true),
  col('mainMrp', 'MainMrp', 'MainMrp', 64, true, true),
  col('itmMargin', 'Margin', 'Margin', 50, true, true),
  col('mrp', 'MRP', 'Mrp', 52, true),
  col('image', 'Image', 'Image', 24, false),
  col('remark', 'Remark', 'Remark', 120, false, true),
  col('karigarName', 'KrCod', 'KrCod', 38, false),
];

function col(
  key: TagColumnKey,
  header: string,
  desktopName: string,
  width: number,
  numeric: boolean,
  setupOnly = false,
): TagColumn {
  return { key, header, desktopName, width, numeric, setupOnly };
}

/** One COL_MAST row of the grid (the setup route returns them: modules/stock/tagOpeningPrint.ts). */
export interface ColumnSetting {
  name: string;
  newName: string;
  visible: boolean;
  /** COL_RPT 'Y': a new row takes the cell of the row above (CommPassAdd, NextDm :5510-5530). */
  repeat?: boolean;
}

export interface TagColumnView extends TagColumn {
  /** The caption shown: the company's COL_NEW_NAME, else the web's own. */
  caption: string;
  /** The cell's place in the Enter order (its `data-grid-column`); -1 for the Fine cell, which takes no cursor. */
  cell: number;
  /** The cell comes down into a new row (COL_RPT, TOP-020). */
  repeat: boolean;
}

/**
 * The columns the company shows, in order. A company's `YES_NO = 'N'` hides a column and its COL_NEW_NAME renames one
 * (:5385-5400). ItCode is never hidden: the row cannot be keyed without it, and the cursor starts there.
 */
export function visibleTagColumns(settings: readonly ColumnSetting[]): TagColumnView[] {
  const byName = new Map(settings.map((setting) => [setting.name, setting] as const));
  let cell = 0;
  return TAG_COLUMNS.filter(
    (column) =>
      column.key === 'itCode' || (byName.get(column.desktopName)?.visible ?? !column.setupOnly),
  ).map((column) => ({
    ...column,
    caption: byName.get(column.desktopName)?.newName || column.header,
    cell: column.key === 'fine' ? -1 : cell++,
    repeat: byName.get(column.desktopName)?.repeat === true,
  }));
}

/** The cells that take the cursor: what the grid keyboard counts as the row's base columns. */
export const cellCount = (columns: readonly TagColumnView[]): number =>
  columns.filter((column) => column.cell >= 0).length;

/**
 * With a labour code on the row the desktop makes these cells read-only: Lbr%, LbrRate, LbrAmt and Mrp are the labour
 * master's to give (MSG_EnterCell, :5754-5764).
 */
export const LABOUR_CODE_LOCKS: ReadonlySet<TagColumnKey> = new Set([
  'westPct',
  'lbrPct',
  'lbrRate',
  'lbrAmt',
  'mrp',
]);

/**
 * The fields the main row does not show, for the "more fields" panel and the Full grid: a field whose desktop column the
 * company hides (YES_NO 'N') is nowhere, as on the desktop; one without a column, or without a row for it, is here.
 */
export function moreFields<K extends string>(
  fields: ReadonlyArray<readonly [K, string, string?]>,
  shown: readonly TagColumnView[],
  settings: readonly ColumnSetting[],
): Array<readonly [K, string, string]> {
  const inRow = new Set<string>(shown.map((column) => column.key));
  const byName = new Map(settings.map((setting) => [setting.name, setting] as const));
  return fields
    .filter(
      ([key, label, column]) => !inRow.has(key) && byName.get(column ?? label)?.visible !== false,
    )
    .map(([key, label, column]) => [key, byName.get(column ?? label)?.newName || label, label]);
}
