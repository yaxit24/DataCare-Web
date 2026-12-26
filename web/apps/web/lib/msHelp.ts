/**
 * The desktop help dialog MS_HELP: what its search box does to the grid (X06).
 *
 * Every desktop help fills `DC_Main.RsDg` with a query whose column aliases end in a type letter (`AC_NAME As AcNameL`,
 * `NET_WT As NetWtW`) and shows it in MS_HELP. The header is the alias without that letter (MS_HELP.cs:1269-1281). The
 * search box works on the CURRENT column only: Left/Right move to the previous/next column and clear the text
 * (MS_HELP.cs:2162-2180). What a search does depends on the company setting CO_SET.HELP_SERCH (MsHelpSearch, blank = 'S',
 * MS_OPNCOMP.cs:683, :787-790; the four choices of UT_SETTING.cs:4272-4275):
 *
 * - 'S' Selected Col (MS_HELP.cs:1745-1852): L and M columns keep the rows that START with the text (`Like 'x%'`), D
 *   columns the rows equal to it, W columns the weights from Val(text) to Val(text) + 0.3, any other column the values
 *   >= Val(text). The first row is current.
 * - 'M' Mobile Mathod (:1854-1948): the same, but L and M columns match anywhere (`Like '%x%'`) and there is no D rule.
 * - 'W' Whout Row Short (:1950-1992): no filter; the first row whose current column starts with the text is current.
 * - 'A' All Column (:1994-2035 with :1600-1620): no filter; with more than two letters, every row with a column that
 *   starts with the text is selected in turn, so the last one stays current.
 * - Any other value takes the last branch (:2037 fallback, the same as W).
 *
 * A filter that keeps nothing leaves the grid as it was (`if (dataView.Count <= 0) goto end`), and an empty search
 * shows every row again. DataView comparisons are not case-sensitive and the search box upper-cases what is typed.
 */
export type HelpSearchMode = 'S' | 'M' | 'W' | 'A';

export interface HelpColumn {
  /** The row property shown in the column. */
  key: string;
  /** The desktop alias, ending in its type letter (`AcNameL`); the header is the alias without that letter. */
  name: string;
  /** The desktop ColWidth: 0 hides the column (MS_HELP.cs:1262-1268); otherwise a width in desktop units. */
  width?: number;
}

export interface HelpSearchResult<T> {
  /** The rows to show, or null to keep the rows shown now (nothing matched). */
  rows: T[] | null;
  /** The index of the current row in `rows`, or null to keep the current row. */
  current: number | null;
}

/** MsHelpSearch from the stored CO_SET.HELP_SERCH value. */
export function helpSearchMode(raw: unknown): HelpSearchMode {
  const value = String(raw ?? '')
    .trim()
    .slice(0, 1)
    .toUpperCase();
  if (!value) return 'S';
  return value === 'S' || value === 'M' || value === 'A' ? value : 'W';
}

/** The grid header: the alias without its last letter. */
export function helpHeader(name: string): string {
  return name.slice(0, Math.max(0, name.length - 1));
}

/** VB `Conversion.Val`: the number at the start of the text (spaces ignored), 0 when there is none. */
export function vbVal(text: string): number {
  const match = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(text.replace(/\s+/g, ''));
  return match ? Number(match[0]) : 0;
}

const cellText = (row: unknown, key: string): string => {
  const value = (row as Record<string, unknown>)[key];
  return value === null || value === undefined ? '' : String(value);
};

/**
 * A cell as the grid shows it: a number in a W column with three decimals, in an R column with two, both on the right; an M
 * column in the middle (MS_HELP.cs:1289-1335, :727-743, :1005). A text keeps its own form, as a .NET format leaves it.
 */
export function helpCell(
  row: unknown,
  column: HelpColumn,
): { text: string; align: 'left' | 'center' | 'right' } {
  const kind = column.name.slice(-1);
  const text = cellText(row, column.key);
  if (kind !== 'W' && kind !== 'R') return { text, align: kind === 'M' ? 'center' : 'left' };
  const value = (row as Record<string, unknown>)[column.key];
  const isNumber = typeof value === 'number' || /^-?\d+\.\d+$/.test(text);
  return { text: isNumber ? Number(text).toFixed(kind === 'W' ? 3 : 2) : text, align: 'right' };
}

/** A numeric DataView filter on a text cell converts the cell; a cell that is not a number fails the whole filter. */
function numericFilter<T>(rows: T[], key: string, keep: (n: number) => boolean): T[] | null {
  const kept: T[] = [];
  for (const row of rows) {
    const text = cellText(row, key).trim();
    const n = text === '' ? Number.NaN : Number(text);
    if (!Number.isFinite(n)) return null; // (verify) the desktop's error handler leaves the grid unchanged
    if (keep(n)) kept.push(row);
  }
  return kept;
}

function filterRows<T>(rows: T[], column: HelpColumn, text: string, mode: 'S' | 'M'): T[] | null {
  const kind = column.name.slice(-1);
  const wanted = text.toUpperCase();
  if (kind === 'L' || kind === 'M') {
    return rows.filter((row) => {
      const cell = cellText(row, column.key).toUpperCase();
      return mode === 'M' ? cell.includes(wanted) : cell.startsWith(wanted);
    });
  }
  if (mode === 'S' && kind === 'D')
    return rows.filter((row) => cellText(row, column.key).toUpperCase() === wanted);
  const v = vbVal(text);
  if (kind === 'W') return numericFilter(rows, column.key, (n) => n >= v && n <= v + 0.3);
  return numericFilter(rows, column.key, (n) => n >= v);
}

/**
 * The grid after the operator typed `text` with column `col` current. `rows` is the help's full row set (RsDg): every
 * search starts from it, as each desktop filter is a new DataView over RsDg.
 */
export function searchHelp<T>(
  rows: T[],
  columns: HelpColumn[],
  col: number,
  text: string,
  mode: HelpSearchMode,
): HelpSearchResult<T> {
  const column = columns[col];
  if (!column) return { rows: null, current: null };
  if (mode === 'S' || mode === 'M') {
    if (text === '') return { rows, current: 0 };
    const kept = filterRows(rows, column, text, mode);
    return kept && kept.length > 0 ? { rows: kept, current: 0 } : { rows: null, current: null };
  }
  const wanted = text.toLowerCase();
  const starts = (row: T, key: string) => cellText(row, key).toLowerCase().startsWith(wanted);
  if (mode === 'A') {
    if (text.length <= 2) return { rows, current: null };
    let last: number | null = null;
    rows.forEach((row, i) => {
      if (columns.some((c) => starts(row, c.key))) last = i;
    });
    return { rows, current: last };
  }
  if (text === '') return { rows, current: null };
  const first = rows.findIndex((row) => starts(row, column.key));
  return { rows, current: first >= 0 ? first : null };
}

/** What the help grid shows: its rows, the current row, the search column and the search text. */
export interface HelpGridState<T> {
  rows: T[];
  current: number;
  col: number;
  text: string;
}

/**
 * Left (`step` -1) or Right (+1) in the help (MSG_KeyDown, MS_HELP.cs:2162-2180): the search text is cleared and the
 * search column moves one place, staying at the first or the last column. Clearing a text that was not empty fires
 * tSearchText_TextChanged (:1354), whose empty-text branch binds the grid to RsDg again with the first row current
 * (S :1844-1851, M :1940-1947; W and A never filter and keep the current row, :1957-1960, :2001-2004), so every row is
 * shown again. A text that was already empty changes nothing but the column.
 */
export function helpColumnStep<T>(
  all: T[],
  columns: HelpColumn[],
  state: HelpGridState<T>,
  step: -1 | 1,
  mode: HelpSearchMode,
): HelpGridState<T> {
  const col = Math.max(0, Math.min(columns.length - 1, state.col + step));
  if (state.text === '') return { ...state, col };
  const cleared = searchHelp(all, columns, col, '', mode);
  return {
    rows: cleared.rows ?? state.rows,
    current: cleared.current ?? state.current,
    col,
    text: '',
  };
}
