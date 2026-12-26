/** The box a refused Sales save puts the cursor in; `tag` is a row of the item grid. */
export type SaleRefusalBox = 'party' | 'employee' | { tag: number };

/**
 * SAL-553: where TR_SALE's save goes after its MsgBox: the party (`tAcCode.Focus()`, TR_SALE.cs:14909-14914, :14948), the
 * employee (:14861-14865), and for a tag without its serial that row's tag cell (SAL-528,
 * :14827-14834). Every other refusal leaves the cursor where it was. The PAN box has its own (SAL-451, useSalePan).
 */
export function saleRefusalBox(
  message: string,
  lines: readonly { tagNo: string }[],
): SaleRefusalBox | null {
  if (/^Please (Insert Party and try|Select Party Account)/.test(message)) return 'party';
  if (message.startsWith('Please Select Employee Code')) return 'employee';
  const tag = /^\s*(.+?)\s+This TagNo Has No Tag Id/.exec(message)?.[1];
  const row = tag ? lines.findIndex((line) => line.tagNo.trim() === tag) : -1;
  return row < 0 ? null : { tag: row };
}
