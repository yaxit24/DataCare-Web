'use client';
import { WindowedRows } from '../../../../components/WindowedRows';
import { formatDesktopDate, type GridSort } from '@datacare/core';
import type { RefObject } from 'react';
import type { TagStockColumn, TagStockRow } from './types';

const fmt = (kind: TagStockColumn['kind'], v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'wt')
    return Number(v).toLocaleString('en-IN', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });
  if (kind === 'amt')
    return Number(v).toLocaleString('en-IN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  if (kind === 'date') return formatDesktopDate(v);
  return String(v);
};

/** Footer sums over the rows the grid shows (RP_TAG.cs:4916-4976 Summary.Add), computed here so a search narrows them. */
export function footerTotals(
  columns: TagStockColumn[],
  rows: TagStockRow[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of columns)
    if (c.total) out[c.key] = rows.reduce((a, r) => a + Number(r[c.key] ?? 0), 0);
  return out;
}

export const isNumber = (c: TagStockColumn | undefined): boolean =>
  c?.kind === 'int' || c?.kind === 'wt' || c?.kind === 'amt';

/** The arrow of the sorted column. */
export const sortMark = (sort: GridSort | null | undefined, key: string): string =>
  sort?.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '';
export const ariaSort = (sort: GridSort | null | undefined, key: string) =>
  sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined;

export function TagStockGrid({
  columns,
  rows,
  selected,
  onSelect,
  onOpen,
  sort,
  onSort,
  gridRef,
  testId = 'tag-stock-grid',
}: {
  columns: TagStockColumn[];
  rows: TagStockRow[];
  selected: number;
  onSelect: (i: number) => void;
  /** Double click on a row: the desktop opens the row's voucher (RP_TAG.cs:8917). */
  onOpen?: (i: number) => void;
  sort?: GridSort | null;
  /** A click on a column heading sorts by it (RP_TAG.cs:2430-2437 leaves the grid's sorting on). */
  onSort: (key: string) => void;
  gridRef: RefObject<HTMLDivElement | null>;
  /** The data checks show their own grid under another id, so a case reads the right one. */
  testId?: string;
}) {
  const totals = footerTotals(columns, rows);
  const num = isNumber;
  return (
    <div
      className="panel"
      style={{ overflow: 'auto', maxHeight: '60vh' }}
      ref={gridRef}
      tabIndex={0}
      data-testid={testId}
    >
      <table className="grid">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={num(c) ? 'num' : undefined}
                aria-sort={ariaSort(sort, c.key)}
                style={{ cursor: 'pointer' }}
                onClick={() => onSort(c.key)}
              >
                {c.header}
                {sortMark(sort, c.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowedRows
            rows={rows}
            row={(r, i) => (
              <tr
                key={`${r.tagNo ?? ''}-${r.tagId ?? ''}-${r.vchNo ?? ''}-${r.vchDate ?? ''}-${r.sign ?? ''}-${i}`}
                className={i === selected ? 'active' : undefined}
                onClick={() => onSelect(i)}
                onDoubleClick={() => onOpen?.(i)}
                style={{ cursor: 'pointer' }}
              >
                {columns.map((c) => (
                  <td key={c.key} className={num(c) ? 'num' : undefined}>
                    {fmt(c.kind, r[c.key])}
                  </td>
                ))}
              </tr>
            )}
          />
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="muted" />
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr data-testid="tag-stock-footer">
            {columns.map((c) => (
              <td key={c.key} className={num(c) ? 'num' : undefined} data-col={c.key}>
                {c.total ? fmt(c.kind, totals[c.key] ?? 0) : ''}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
