'use client';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { get, ApiError } from '../lib/api';
import { useRowGrid } from '../lib/rowGridKeys';
import {
  creditNotePath,
  creditNotePicked,
  duplicateOrderMessage,
  pendingOrderOf,
  type CreditNoteRow,
  type OrderRow,
} from '../lib/saleResidual';
import { openSaleReturnOf } from '../lib/saleReturnParty';
import { LookupPicker } from './LookupPicker';
import { OrderCancelOrderHelp, type PendingOrder } from './OrderCancelOrderHelp';

/**
 * The credit-note grid MSG_CRNT (TR_SALE.cs:6440-6620): the number from the party's open sales returns, the amount
 * from the note. Enter on the amount opens the next row, on a blank number it leaves the grid (`onLeave`).
 */
export function SaleCreditNoteGrid({
  rows,
  notes,
  onChange,
  onLeave,
}: {
  rows: CreditNoteRow[];
  /** The bill whose party's open sales returns the help lists (:6529-6559). */
  notes: { acCode: string; acName: string; coBook: string; vchNo: string };
  onChange: (rows: CreditNoteRow[]) => void;
  onLeave?: () => void;
}) {
  const grid = useRowGrid('crnt');
  const set = (i: number, patch: Partial<CreditNoteRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => flushSync(() => onChange([...rows, { crntNo: '', amount: '', rest: {} }]));
  const onEnter = (i: number, column: number): boolean | void => {
    if (column === 1) {
      if (rows[i]!.crntNo.trim()) return false; // the lookup resolves the number
      return onLeave?.();
    }
    if (i === rows.length - 1) addRow();
    grid.focusCell(i + 1, 1);
  };
  return (
    <>
      <table
        ref={grid.root}
        onKeyDownCapture={(event) => {
          // SAL-150, TR_SALE.cs:6469-6506: F1 on the number opens a Sales Return beside the bill, whose credit note the
          // number then takes. The party goes with it (:6493-6494).
          const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-row-cell]');
          if (event.key === 'F1' && cell?.dataset.rowCell?.endsWith('-1')) {
            event.preventDefault();
            event.stopPropagation();
            openSaleReturnOf(notes);
            return;
          }
          grid.onKeyDownCapture(event, { rowCount: rows.length, columns: [1, 2], onEnter });
        }}
      >
        <caption>Credit notes</caption>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`crnt-${i}`}>
              <td {...grid.gridCell(i, 1)}>
                <LookupPicker
                  entity="credit-notes"
                  searchPath={creditNotePath(notes)}
                  ariaLabel={`Credit Note No line ${i + 1}`}
                  value={r.crntNo}
                  required
                  resolveTypedCode
                  // Another number is another note: its stored key goes with the old one.
                  onChange={(crntNo) =>
                    set(i, crntNo === r.crntNo ? { crntNo } : { crntNo, rest: {} })
                  }
                  onPick={(note) => set(i, creditNotePicked(note, r))}
                />
              </td>
              <td {...grid.gridCell(i, 2)}>
                <input
                  aria-label={`Credit Note Amt line ${i + 1}`}
                  value={r.amount}
                  maxLength={10}
                  onChange={(e) => set(i, { amount: e.target.value })}
                />
              </td>
              <td>
                <button
                  type="button"
                  className="danger"
                  aria-label={`Remove credit note line ${i + 1}`}
                  onClick={() => onChange(rows.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="ghost" data-add-row="crnt" onClick={addRow}>
        + Credit note
      </button>
    </>
  );
}

/**
 * The order-advance grid MSG_ORD (TR_SALE.cs:7060-7330). Enter or F1 on a number that is not an open order lists the
 * pending orders; a pick, or an open order's number, brings the order's own book and year and its open advance
 * (ADV_AMT less what sales and cancels used, :7262-7293) on every row, not only the first.
 */
export function SaleOrderGrid({
  rows,
  onChange,
  onMessage,
  onLeave,
}: {
  rows: OrderRow[];
  onChange: (rows: OrderRow[]) => void;
  onMessage: (text: string) => void;
  onLeave?: () => void;
}) {
  const grid = useRowGrid('ord');
  const [help, setHelp] = useState<{ row: number; orders: PendingOrder[] } | null>(null);
  const latest = useRef(rows);
  latest.current = rows;
  const set = (i: number, patch: Partial<OrderRow>): boolean => {
    const next = latest.current.map((r, j) => (j === i ? { ...r, ...patch } : r));
    const duplicate = duplicateOrderMessage(next, i);
    if (duplicate) onMessage(duplicate);
    latest.current = duplicate
      ? next.map((r, j) => (j === i ? { ...r, ordNo: '', ordBook: '', rest: {} } : r))
      : next;
    onChange(latest.current);
    return !duplicate;
  };
  const addRow = () =>
    flushSync(() =>
      onChange([...latest.current, { ordNo: '', ordBook: '', amount: '', rest: {} }]),
    );
  const pending = async (): Promise<PendingOrder[]> => {
    try {
      return await get<PendingOrder[]>('/sales/pending-orders');
    } catch (e) {
      onMessage(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return [];
    }
  };
  const pick = (i: number, order: PendingOrder) => {
    const taken = set(i, {
      ordNo: order.ordNo,
      ordBook: order.ordBook,
      amount: order.openAmt ? String(order.openAmt) : '',
      rest: { ordYear: order.ordYear },
    });
    grid.focusCell(i, taken ? 3 : 1);
  };
  const open = async (i: number, typed: string) => {
    const orders = await pending();
    const found = pendingOrderOf(orders, typed, latest.current[i]?.ordBook ?? '');
    if (found) pick(i, found);
    else setHelp({ row: i, orders });
  };
  /** Leaving a typed number brings its order's book, so it is not looked for in another one. */
  const bookOf = async (i: number) => {
    const { ordNo, ordBook } = latest.current[i] ?? { ordNo: '', ordBook: '' };
    if (!ordNo.trim() || ordBook || help) return;
    const found = pendingOrderOf(await pending(), ordNo, '');
    const now = latest.current[i];
    if (found && now?.ordNo === ordNo && !now.ordBook)
      set(i, { ordNo: found.ordNo, ordBook: found.ordBook, rest: { ordYear: found.ordYear } });
  };
  const onEnter = (i: number, column: number) => {
    const row = rows[i]!;
    if (column === 1 && !row.ordNo.trim()) return onLeave?.();
    if (column === 1 && row.rest.ordYear) return grid.focusCell(i, 3); // its order is already here
    if (column === 1) return void open(i, row.ordNo);
    if (column === 2) return grid.focusCell(i, 3);
    if (i === rows.length - 1) addRow();
    grid.focusCell(i + 1, 1);
  };
  return (
    <>
      <table
        ref={grid.root}
        onKeyDownCapture={(event) =>
          grid.onKeyDownCapture(event, { rowCount: rows.length, columns: [1, 2, 3], onEnter })
        }
      >
        <caption>Order advance</caption>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`ord-${i}`}>
              <td {...grid.gridCell(i, 1)}>
                <input
                  aria-label={`Order No line ${i + 1}`}
                  value={r.ordNo}
                  maxLength={8}
                  onChange={(e) => set(i, { ordNo: e.target.value, ordBook: '', rest: {} })}
                  onKeyDown={(e) => {
                    if (e.key !== 'F1') return;
                    e.preventDefault();
                    void open(i, '');
                  }}
                  onBlur={() => void bookOf(i)}
                />
              </td>
              <td {...grid.gridCell(i, 2)}>
                <input
                  aria-label={`Order Book line ${i + 1}`}
                  value={r.ordBook}
                  maxLength={3}
                  onChange={(e) => set(i, { ordBook: e.target.value.toUpperCase() })}
                />
              </td>
              <td {...grid.gridCell(i, 3)}>
                <input
                  aria-label={`Order Amt line ${i + 1}`}
                  value={r.amount}
                  maxLength={10}
                  onChange={(e) => set(i, { amount: e.target.value })}
                />
              </td>
              <td>
                <button
                  type="button"
                  className="danger"
                  aria-label={`Remove order line ${i + 1}`}
                  onClick={() => onChange(rows.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="ghost" onClick={addRow}>
        + Order
      </button>
      {help && (
        <OrderCancelOrderHelp
          orders={help.orders}
          onPick={(order) => {
            setHelp(null);
            pick(help.row, order);
          }}
          onClose={() => {
            setHelp(null);
            grid.focusCell(help.row, 1);
          }}
        />
      )}
    </>
  );
}
