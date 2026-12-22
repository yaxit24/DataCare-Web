/**
 * A stored figure as a reopened cell shows it: with the desktop's decimals ("0.000" or "0.00"), 0 as an empty cell. A
 * figure stored with more decimals keeps them all, so a voucher saved again without a change writes what it had. (The
 * desktop writes the shortened figure back; that loses weight and is not copied.)
 */
export function savedFigure(value: string | number, decimals: number): string {
  const text = String(value).trim();
  const figure = Number(text);
  if (text === '' || figure === 0) return '';
  if (!Number.isFinite(figure)) return text;
  const shown = figure.toFixed(decimals);
  return Number(shown) === figure ? shown : text;
}
