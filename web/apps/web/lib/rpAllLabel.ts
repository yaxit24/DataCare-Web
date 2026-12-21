/**
 * U155: an RP_ALL report grid has no column of its own for band names. The desktop prints a group label or a total
 * caption inside the report's own data columns (`C7-rt-ord-summ-no-viewer-desk.png`: the Design No group `N` under
 * "Design No", the detail rows under their captions), so the web grid puts the label in the line's first empty data
 * cell and keeps the internal band name (voucher / line / a group label) only as the row's `data-band` attribute.
 *
 * `values` are the line's printed cells in column order; the result has the same length. A line whose every cell is
 * filled carries the label in front of its first cell.
 */
export function labelRow(label: string | null | undefined, values: readonly string[]): string[] {
  const out = [...values];
  const text = (label ?? '').trimEnd();
  if (text.trim() === '' || out.length === 0) return out;
  const empty = out.findIndex((value) => value === '');
  if (empty >= 0) out[empty] = text;
  else out[0] = `${text} ${out[0]}`;
  return out;
}
