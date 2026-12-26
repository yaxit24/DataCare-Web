'use client';
import { formatDesktopDate } from '@datacare/core';

/**
 * U02: the web's own list of saved orders (the desktop lists them on F1, as VoucherList does) is shown on demand, so the
 * form fits the window (desktop-adaptations.md).
 */
export function SalesOrderRecentList({
  orders,
  error,
  busy,
  onRefresh,
  onOpen,
  printHref,
}: {
  orders: Record<string, any>[];
  error: string;
  busy: boolean;
  /** Absent while no book is selected. */
  onRefresh: (() => void) | undefined;
  onOpen: (vchNo: string) => void;
  printHref: (vchNo: string) => string;
}) {
  return (
    <details className="panel" style={{ overflow: 'auto' }}>
      <summary>
        <h2 style={{ display: 'inline' }}>Recent Sales Orders</h2>
      </summary>
      {error && <p className="msg err">{error}</p>}
      {onRefresh && (
        <button type="button" className="ghost" onClick={onRefresh} disabled={busy}>
          Refresh orders
        </button>
      )}
      <table className="grid">
        <thead>
          <tr>
            <th>Order #</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Name</th>
            <th className="num">Total</th>
            <th className="num">Advance</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o, i) => (
            <tr key={i}>
              <td>{o.vchNo}</td>
              <td>{formatDesktopDate(o.vchDate)}</td>
              <td>{o.acCode}</td>
              <td>{o.acName}</td>
              <td className="num">{Number(o.total).toLocaleString('en-IN')}</td>
              <td className="num">{Number(o.advance).toLocaleString('en-IN')}</td>
              <td>
                <button type="button" onClick={() => onOpen(o.vchNo)} disabled={busy}>
                  Edit #{o.vchNo}
                </button>{' '}
                <a href={printHref(o.vchNo)} target="_blank" rel="noreferrer">
                  Print
                </a>
              </td>
            </tr>
          ))}
          {orders.length === 0 && (
            <tr>
              <td colSpan={7} className="muted">
                No sales orders.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </details>
  );
}
