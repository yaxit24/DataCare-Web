'use client';
import { forwardRef } from 'react';
import { formatDesktopDate, type GridSort } from '@datacare/core';
import { WindowedRows } from '../../../../components/WindowedRows';
import { ariaSort, sortMark } from '../tag-stock/TagStockGrid';
import { HUID_TOTAL_KEYS, type HuidResult, type HuidRow } from './types';

/**
 * The HuId Report grid (desktop DGV, RP_HUID.cs:1088 `((Control)DGV).TabIndex = 7;`).
 *
 * The rows, the column order and the footer totals are the server's own result (one resolver feeds the
 * screen and every export, so they can never disagree). Hidden columns — CoCode, Book and BookName
 * (RP_HUID.cs:2038 `Columns["CoCode"].Visible = false;`, :2042, :2046) and the print grouping codes —
 * stay in the result but are not rendered, exactly as the desktop hides them.
 */

/** A cell's display text: dates in the desktop's dd/MM/yyyy, weights at the database's own scale. A date
 *  column the database holds as text (BAR_DETL.STK_DATE is a varchar) shows as stored when it is not ISO. */
export function cellText(row: HuidRow, key: string): string {
  const value = (row as unknown as Record<string, unknown>)[key];
  if (value == null) return '';
  if (key === 'vchDate' || key === 'stkDate') {
    try {
      return formatDesktopDate(value);
    } catch {
      return String(value);
    }
  }
  if (key === 'pcs') return pcsText(value);
  return String(value);
}

/** Pcs as the desktop grid shows it: the stored value with `{0}`, so `1.000` reads `1` and the three-tag
 *  footer reads `3` (RP_HUID.cs:2068-2078 `Summary.Add(..., "Pcs", "{0}")`). Weights keep their scale (D19). */
export function pcsText(value: unknown): string {
  const t = String(value ?? '').trim();
  return t.includes('.') ? t.replace(/\.?0+$/, '') || '0' : t;
}

export const HuidGrid = forwardRef<
  HTMLDivElement,
  {
    result: HuidResult | null;
    /** Double click on a row: the desktop opens the row's voucher (RP_HUID.cs:2252 DGV_DoubleClick). */
    onOpen?: (row: HuidRow) => void;
    sort: GridSort | null;
    /** A click on a column heading sorts by it, as the desktop grid does (RP_HUID.cs:2019-2120 leaves it on). */
    onSort: (key: string) => void;
  }
>(function HuidGrid({ result, onOpen, sort, onSort }, ref) {
  const visible = (result?.columns ?? []).filter((column) => !column.hidden);
  const rows = result?.rows ?? [];
  return (
    <div
      ref={ref}
      role="grid"
      aria-label="HuId Report"
      aria-rowcount={rows.length + 2}
      tabIndex={0}
      className="grid"
      style={{ overflow: 'auto', maxHeight: '62vh', outline: 'none' }}
    >
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }}>
        <thead>
          <tr role="row">
            {visible.map((column) => (
              <th
                role="columnheader"
                key={column.key}
                aria-sort={ariaSort(sort, column.key)}
                onClick={() => onSort(column.key)}
                style={{
                  cursor: 'pointer',
                  textAlign: column.total || column.key === 'qty' ? 'right' : 'left',
                  position: 'sticky',
                  top: 0,
                  background: 'var(--panel,#fff)',
                  borderBottom: '1px solid var(--border,#ccc)',
                  padding: '4px 8px',
                  whiteSpace: 'nowrap',
                }}
              >
                {column.header}
                {sortMark(sort, column.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowedRows
            rows={rows}
            row={(row, index) => (
              <tr
                role="row"
                key={`${row.tagNo}-${row.tagId ?? index}-${index}`}
                onDoubleClick={() => onOpen?.(row)}
              >
                {visible.map((column) => (
                  <td
                    data-col={column.key}
                    key={column.key}
                    style={{
                      textAlign: column.total || column.key === 'qty' ? 'right' : 'left',
                      borderBottom: '1px solid var(--border,#eee)',
                      padding: '3px 8px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {cellText(row, column.key)}
                  </td>
                ))}
              </tr>
            )}
          />
          {result && (
            <tr role="row" data-testid="huid-totals">
              <td
                style={{
                  fontWeight: 600,
                  borderTop: '2px solid var(--border,#ccc)',
                  padding: '4px 8px',
                  whiteSpace: 'nowrap',
                }}
              >
                Total
              </td>
              {visible.slice(1).map((column) => (
                <td
                  data-col={column.key}
                  key={column.key}
                  style={{
                    textAlign: 'right',
                    fontWeight: 600,
                    borderTop: '2px solid var(--border,#ccc)',
                    padding: '4px 8px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {HUID_TOTAL_KEYS.includes(column.key as (typeof HUID_TOTAL_KEYS)[number])
                    ? cellText(result.totals as unknown as HuidRow, column.key)
                    : ''}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});
