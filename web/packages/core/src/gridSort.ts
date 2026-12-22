/**
 * Sort by a click on a column heading, as the desktop's report grids do (DevExpress GridView, whose AllowSort is on
 * unless a form switches it off: RP_TAG.cs:2430-2437, RP_HUID.cs:2019-2120). The first click sorts ascending, the next
 * descending, then ascending again; another column starts ascending. Blanks come first ascending. Rows with the same
 * value keep the report's own order. The screen and the Excel and CSV files use this one function.
 */
export interface GridSort {
  key: string;
  dir: 'asc' | 'desc';
}

export function nextGridSort(current: GridSort | null, key: string): GridSort {
  return current?.key === key && current.dir === 'asc'
    ? { key, dir: 'desc' }
    : { key, dir: 'asc' };
}

const blank = (value: unknown): boolean =>
  value === null || value === undefined || String(value).trim() === '';

/** `numeric`: the column holds numbers (they may arrive as text, "9.500"); other columns compare as text. */
export function sortGridRows<T>(rows: readonly T[], sort: GridSort | null, numeric: boolean): T[] {
  if (!sort) return [...rows];
  const read = (row: T): unknown => (row as Record<string, unknown>)[sort.key];
  const compare = (a: unknown, b: unknown): number => {
    if (blank(a) || blank(b)) return Number(blank(b)) - Number(blank(a));
    if (numeric) return Number(a) - Number(b);
    const x = String(a).toUpperCase();
    const y = String(b).toUpperCase();
    return x < y ? -1 : x > y ? 1 : 0;
  };
  const sign = sort.dir === 'desc' ? -1 : 1;
  return rows
    .map((row, at) => ({ row, at }))
    .sort((a, b) => sign * compare(read(a.row), read(b.row)) || a.at - b.at)
    .map(({ row }) => row);
}
