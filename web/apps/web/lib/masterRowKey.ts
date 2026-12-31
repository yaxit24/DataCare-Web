/**
 * A generic master row is known by its key columns, not by where the list put it (B396). The list is read again after a
 * save, and a row keyed by its index kept its place on the screen while another record moved into it, so Del removed the
 * record under the pointer, not the one the operator had looked at. The question names the record it will delete.
 */

/** The key values of `row`, as the list shows them. */
function keyPairs(row: Record<string, unknown>, keyColumns: readonly string[]): string[] {
  return keyColumns.map((column) => `${column}=${String(row[column] ?? '')}`);
}

/**
 * React keys for master rows: each row's key columns (and `row_id` when the list carries it), so a row read again keeps
 * its own element. A key some master repeats (TAX_MAST keeps a header and its components under one code) gets a count.
 */
export function masterRowKeys(
  rows: readonly Record<string, unknown>[],
  keyColumns: readonly string[],
): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const columns = 'row_id' in row ? [...keyColumns, 'row_id'] : keyColumns;
    const base = JSON.stringify(columns.map((column) => row[column] ?? null));
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}#${count}` : base;
  });
}

/** The delete question, naming the record by its key values. */
export function masterDeleteQuestion(
  row: Record<string, unknown>,
  keyColumns: readonly string[],
): string {
  return `Delete this record? ${keyPairs(row, keyColumns).join(', ')}`;
}
