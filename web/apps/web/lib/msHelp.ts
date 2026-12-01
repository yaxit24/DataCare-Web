/**
 * The desktop's shared F1/Enter help dialog, MS_HELP, as pure state (X06).
 *
 * A calling form fills `DC_Main.RsDg` with the rows, names each column with a suffix that says how it is searched,
 * gives each column a width (`DC_Main.ColWidth`, 0 hides it) and opens MS_HELP as a dialog (for example
 * MS_ITEM.cs:3087-3099, MS_ACCT.cs:7043-7051). In the dialog:
 * - typed characters build the search text (MSG_KeyPress, MS_HELP.cs:2280-2362) and Backspace removes the last one
 *   (MSG_KeyDown, :2190-2196);
 * - the search filters the **current** column (ColNumber, 0 on open, :177): a column whose name ends in L or M keeps
 *   the rows that contain the text (`Like '%x%'`), W keeps a weight range from the value to value + 0.3, any other
 *   column keeps the rows at or above the value (`>= Val(x)`) (:1672-1720); a blank text shows every row (:1722-1733);
 * - Left and Right clear the text and move the current column one place (:2162-2180); a click on a cell makes its
 *   column current (MSG_Click, :2394-2400);
 * - Up and Down move the row; Enter returns the current row (ColValue) and closes; with no rows Enter closes without
 *   a choice (HelpClose, :2198-2223); Esc closes without a choice (MS_HELP_KeyDown, :2230-2236);
 * - the first row is selected when the caller sets HelpSelect = 1, otherwise the last (:1243-1258).
 */

export interface HelpColumn {
  /** The row field shown in this column. */
  key: string;
  /** The desktop column name (`PrNameL`, `GrCode`, ...): its last letter decides how the column is searched. */
  name: string;
  /** ColWidth in desktop pixels; 0 hides the column (:1262-1289). */
  width: number;
}

export type HelpRow = Record<string, unknown>;

export type HelpFilterKind = 'like' | 'weight' | 'atLeast';

/** How a column is searched, from the last letter of its desktop name (MS_HELP.cs:1676-1720). */
export function helpFilterKind(columnName: string): HelpFilterKind {
  const last = columnName.slice(-1);
  if (last === 'L' || last === 'M') return 'like';
  if (last === 'W') return 'weight';
  return 'atLeast';
}

/**
 * VB `Conversion.Val`: the leading number of a text, 0 when it does not start with one ("12.5g" is 12.5, "P9" is 0).
 */
export function vbVal(text: string): number {
  const match = /^\s*[+-]?(\d+\.?\d*|\.\d+)/.exec(text.replace(/\s+/g, ''));
  return match ? Number(match[0]) : 0;
}

/**
 * The rows of `rows` that the search `text` keeps in `column`. A text column compared with `>=` compares as text, as a
 * DataView RowFilter does when the column holds text (the value is converted to the column's type): a code column
 * searched with "P9" (Val 0) keeps the codes at or after "0".
 */
export function filterHelpRows<T extends HelpRow>(
  rows: readonly T[],
  column: HelpColumn,
  text: string,
): T[] {
  if (text === '') return [...rows];
  const kind = helpFilterKind(column.name);
  if (kind === 'like') {
    const wanted = text.toUpperCase();
    return rows.filter((row) =>
      String(row[column.key] ?? '')
        .toUpperCase()
        .includes(wanted),
    );
  }
  const value = vbVal(text);
  if (kind === 'weight')
    return rows.filter((row) => {
      const cell = Number(row[column.key] ?? 0);
      return cell >= value && cell <= value + 0.3;
    });
  return rows.filter((row) => {
    const cell = row[column.key];
    if (typeof cell === 'number') return cell >= value;
    return String(cell ?? '').toUpperCase() >= String(value);
  });
}

export interface HelpState {
  /** Index into the visible columns of the current (searched) column. */
  column: number;
  text: string;
  /** Index of the selected row in the filtered rows. */
  row: number;
}

export type HelpKeyResult =
  | { type: 'state'; state: HelpState }
  | { type: 'pick'; row: number }
  | { type: 'close' }
  | { type: 'none' };

/** The columns the dialog shows: a zero width hides a column (MS_HELP.cs:1266). */
export function visibleColumns(columns: readonly HelpColumn[]): HelpColumn[] {
  return columns.filter((column) => column.width > 0);
}

/** The row selected when the dialog opens or the filter changes: first with HelpSelect = 1, otherwise the last. */
export function startRow(rowCount: number, initialRow: 'first' | 'last'): number {
  return initialRow === 'last' ? Math.max(0, rowCount - 1) : 0;
}

/**
 * One key in the dialog. `rowCount` is the number of rows the current filter shows; `columnCount` the visible columns.
 * Typing goes through the search box itself (`typed`), not through this function.
 */
export function helpKey(
  state: HelpState,
  key: string,
  rowCount: number,
  columnCount: number,
): HelpKeyResult {
  switch (key) {
    case 'ArrowLeft':
      return {
        type: 'state',
        state: { column: Math.max(0, state.column - 1), text: '', row: state.row },
      };
    case 'ArrowRight':
      return {
        type: 'state',
        state: { column: Math.min(columnCount - 1, state.column + 1), text: '', row: state.row },
      };
    case 'ArrowDown':
      return {
        type: 'state',
        state: { ...state, row: Math.min(Math.max(0, rowCount - 1), state.row + 1) },
      };
    case 'ArrowUp':
      return { type: 'state', state: { ...state, row: Math.max(0, state.row - 1) } };
    case 'Enter':
      return rowCount > 0 ? { type: 'pick', row: Math.min(state.row, rowCount - 1) } : { type: 'close' };
    case 'Escape':
      return { type: 'close' };
    default:
      return { type: 'none' };
  }
}

/** The search box changed: the filter restarts on the first row of the current column (MS_HELP.cs:1733). */
export function typed(state: HelpState, text: string): HelpState {
  return { ...state, text, row: 0 };
}
