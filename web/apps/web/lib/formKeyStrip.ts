/**
 * How many MDI shortcuts the one-row strip shows (U101). The desktop lists every shortcut in the MenuShort drop-down
 * of its main tool strip (MDI_FORM.cs:5542-5627). The web strip shows as many as fit the width, in the desktop's key
 * order, and lists the rest under "More", so none is clipped at 1366 or 1512 px.
 *
 * `widths` are the shortcut buttons' widths, `gap` the space between two of them, `more` the width of the More button.
 */
export function fittingShortcuts(
  widths: readonly number[],
  available: number,
  gap: number,
  more: number,
): number {
  const all = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(widths.length - 1, 0);
  if (all <= available) return widths.length;
  let used = more;
  let count = 0;
  for (const width of widths) {
    if (used + gap + width > available) break;
    used += gap + width;
    count += 1;
  }
  return count;
}
