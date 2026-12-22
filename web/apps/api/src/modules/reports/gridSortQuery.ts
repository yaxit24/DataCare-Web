import { sortGridRows, type GridSort } from '@datacare/core';

/**
 * `sort=<column key>&dir=asc|desc` of a report's list and files: the operator's click on a column heading (core
 * gridSort.ts). null without one; undefined when it names no column of the list.
 */
export function gridSortOf(
  sort: unknown,
  dir: unknown,
  columns: ReadonlyArray<{ key: string }>,
): GridSort | null | undefined {
  const key = String(sort ?? '').trim();
  const order = String(dir ?? 'asc').trim() || 'asc';
  if (!key) return null;
  if (!columns.some((c) => c.key === key) || (order !== 'asc' && order !== 'desc'))
    return undefined;
  return { key, dir: order };
}

export function sortedReport<R extends { rows: readonly unknown[] }>(
  report: R,
  sort: GridSort | null,
  numeric: boolean,
): R {
  return sort ? { ...report, rows: sortGridRows(report.rows, sort, numeric) } : report;
}
