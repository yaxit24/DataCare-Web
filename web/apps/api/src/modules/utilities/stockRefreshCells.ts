/**
 * How the Stock check compares one stored cell with the cell the desktop's Stock Refresh would write (WP-D3, WP-D3F;
 * G47, G109). Pure rules with no I/O; `stockRefresh.ts` applies them to every column a statement's INSERT writes.
 */

/**
 * `value`: the figure or text is different. `blank`: one side is empty, the other 0 or ''. `entry-time`: the entry time
 * (the desktop copies the voucher's time, `Ac_Stock.cs:115`; the web writers leave it empty, plan B131).
 */
export type StockCellKind = 'value' | 'blank' | 'entry-time';

/** A text column that holds a number (the desktop converts the sum to text): compared as a number. */
const NUMERIC_TEXT = new Set(['ITM_DISC']);

/** Empty as the desktop's defaults are: no value, a blank text, a zero (or a number-text that is zero). */
function emptyLike(col: string, value: unknown): boolean {
  if (value == null || value === 0) return true;
  if (typeof value !== 'string') return false;
  return value.trim() === '' || (NUMERIC_TEXT.has(col) && Number(value) === 0);
}

/**
 * The value the desktop's Stock Refresh writes where a line or a stock row holds none: table '001'
 * (`MS_UPDATE.cs:2896`, `:3047`), tag 'N' (`:2705`, `:2749`, `:2751`) and data type 'A' (`:2746`). A blank stored
 * against that default is a blank the desktop fills, not another figure.
 */
const BLANK_DEFAULTS: Readonly<Record<string, string>> = {
  TBL_CODE: '001',
  TAG_NO: 'N',
  DATA_TYPE: 'A',
};

/** The same figure or text, comparing the way the desktop's own columns compare (trailing blanks of a text are not a value). */
function sameFigure(col: string, have: unknown, want: unknown): boolean {
  if (have == null && want == null) return true;
  if (have == null || want == null) return false;
  if (NUMERIC_TEXT.has(col)) {
    const a = Number(have);
    const b = Number(want);
    if (Number.isFinite(a) && Number.isFinite(b)) return a === b;
  }
  if (typeof have === 'string' && typeof want === 'string') return have.trim() === want.trim();
  if (typeof have === 'number' || typeof want === 'number') return Number(have) === Number(want);
  return JSON.stringify(have) === JSON.stringify(want);
}

/**
 * How one cell of a stored row compares with the cell the desktop would write. Nothing is equal that is not the same:
 * an empty cell against 0, '' or the desktop's default for a blank (BLANK_DEFAULTS) is `blank` (the desktop would fill
 * it), and ENTRY_TIME is compared like any other column (it differs by `entry-time`, never ignored). A stored 5 against
 * an expected 6 is `value`.
 */
export function cellKind(col: string, have: unknown, want: unknown): 'same' | StockCellKind {
  if (sameFigure(col, have, want)) return 'same';
  if (emptyLike(col, have) && emptyLike(col, want)) return 'blank';
  if (
    emptyLike(col, have) &&
    BLANK_DEFAULTS[col] !== undefined &&
    sameFigure(col, want, BLANK_DEFAULTS[col])
  )
    return 'blank';
  return col === 'ENTRY_TIME' ? 'entry-time' : 'value';
}
