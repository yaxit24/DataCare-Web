/**
 * Which rows of a long report grid are drawn. A year's Sales Report is 20,000 lines of 45 columns: drawing every cell
 * took seconds and slowed every key afterwards, so from WINDOW_FROM rows on only the rows in view and OVERSCAN rows
 * around them are in the page. Shorter reports are drawn whole.
 */
export const WINDOW_FROM = 400;
const OVERSCAN = 30;
const STEP = 20;

export interface RowRange {
  start: number;
  end: number;
}

/**
 * `top` is where the first row starts relative to the top of the browser window (negative once scrolled past),
 * `viewHeight` the window's height. The start is 0 or odd: one spacer row stands before the drawn rows, so the
 * even-row stripes stay on the same rows while scrolling.
 */
export function rowRange(
  top: number,
  viewHeight: number,
  rowHeight: number,
  count: number,
): RowRange {
  const height = rowHeight > 0 ? rowHeight : 24;
  const first = Math.min(Math.max(0, Math.floor(-top / height)), Math.max(0, count - 1));
  const from = Math.floor((first - OVERSCAN) / STEP) * STEP;
  const last = first + Math.ceil(viewHeight / height) + OVERSCAN;
  return { start: from <= 0 ? 0 : from + 1, end: Math.min(count, Math.ceil(last / STEP) * STEP) };
}
