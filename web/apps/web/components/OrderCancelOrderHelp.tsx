'use client';
import { formatDesktopDate } from '@datacare/core';
import { useEffect, useMemo, useRef, useState } from 'react';

/** One order of the OrdNo help (TR_SL_ORD_ADJ.cs:2499-2526). */
export interface PendingOrder {
  ordNo: string;
  acCode: string;
  acName: string;
  ordDate: string;
  ordYear: string;
  ordBook: string;
  hdVchNo: string;
  advAmt: number;
  adjAmt: number;
  openAmt: number;
  tags: OrderTag[];
}

/** One line of the tag grid (MSG_TAG: Sr, TagNo, OrdNo, ItCode, ItName, Counter, Design, Pcs, GrWt, LsWt, NetWt, Mrp). */
export interface OrderTag {
  srNo: number;
  ordNo: string;
  /** The order line the tag belongs to (MSG_TAG columns 12-14, hidden): year, book and OLD_SRNO. */
  ordYear?: string;
  ordBook?: string;
  ordSrNo?: number;
  tagNo: string;
  itCode: string;
  itName: string;
  tblCode: string;
  designNo: string;
  pcs: number;
  gwt: number;
  othWt: number;
  nwt: number;
  mrp: number;
}

const money = (n: number) => Number(n || 0).toFixed(2);

/**
 * The desktop's MS_HELP for the OrdNo cell: Party Name, AcCode, VchNo, Order Date, Amount (the advance) and AdjAmt (what
 * sales and cancels already used), ordered by date and number. Typing filters, Up/Down move, Enter picks, Esc closes.
 */
export function OrderCancelOrderHelp({
  orders,
  onPick,
  onClose,
}: {
  orders: PendingOrder[];
  onPick: (order: PendingOrder) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState('');
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return f
      ? orders.filter((o) =>
          [o.acName, o.acCode, o.ordNo].some((v) => String(v).toUpperCase().includes(f)),
        )
      : orders;
  }, [orders, filter]);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setHi(0), [filter]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const order = shown[hi];
      if (order) onPick(order);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  return (
    <div
      className="panel"
      role="dialog"
      aria-label="Pending orders"
      data-lookup-open="true"
      onKeyDown={onKeyDown}
      style={{ position: 'relative', zIndex: 5 }}
    >
      <div className="row" style={{ alignItems: 'center' }}>
        <strong>Pending orders</strong>
        <input
          ref={input}
          aria-label="Search pending orders"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="party, code or order no…"
          style={{ marginLeft: 12, width: 260 }}
        />
        <span className="spacer" />
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="muted">No order has advance left to cancel.</p>
      ) : (
        <table className="grid" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>Party Name</th>
              <th>AcCode</th>
              <th>VchNo</th>
              <th>Order Dt</th>
              <th className="num">Amount</th>
              <th className="num">AdjAmt</th>
              {/* U263: the desktop help's YearL and BookL columns (A.CO_YEAR, A.CO_BOOK; TR_SL_ORD_ADJ.cs:2523, widths :2532-2533). */}
              <th>Year</th>
              <th>Book</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o, i) => (
              <tr
                key={`${o.ordYear}|${o.ordBook}|${o.ordNo}`}
                aria-selected={i === hi}
                data-order={o.ordNo}
                className={i === hi ? 'sel' : undefined}
                style={i === hi ? { background: 'var(--sel, #dbeafe)' } : undefined}
                onMouseEnter={() => setHi(i)}
                onClick={() => onPick(o)}
              >
                <td>{o.acName}</td>
                <td>{o.acCode}</td>
                <td>{o.ordNo}</td>
                <td>{formatDesktopDate(o.ordDate)}</td>
                <td className="num">{money(o.advAmt)}</td>
                <td className="num">{money(o.adjAmt)}</td>
                <td>{o.ordYear}</td>
                <td>{o.ordBook}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** One row of the TagNo help (TR_SL_ORD_ADJ.cs:1955), with the grid row its pick fills (:2000-2015). */
export interface OrderTagHelpRow extends OrderTag {
  acName: string;
}

const blankTag = (srNo: number): OrderTag => ({
  srNo,
  ordNo: '',
  tagNo: '',
  itCode: '',
  itName: '',
  tblCode: '',
  designNo: '',
  pcs: 0,
  gwt: 0,
  othWt: 0,
  nwt: 0,
  mrp: 0,
});

/** A row Ctrl+D blanked, or the entry row: it holds no order line and Save writes nothing for it (:3610). */
export const isBlankTag = (t: OrderTag): boolean => !t.ordNo.trim();

/**
 * The tag grid MSG_TAG (MSG_TAG_CLEAR, TR_SL_ORD_ADJ.cs:1478-1543), editable as on the desktop (G123):
 * - Enter in a TagNo cell that is blank or changed opens the TagNo help over the location's tags an order line still
 *   holds (:1955, `B.TAG_SALE = 'N' AND B.TAG_STK_LESS = 'Y'`); a pick fills the row from its order line (:1990-2015),
 *   refuses a tag another row has ("Duplicate Tag No", :1995) and opens a new entry row after the last one (:2016-2025);
 * - Ctrl+D asks "This Row Record will Removed permantley ?" and blanks the row, then "Please Save This Voucher Then
 *   Effect...." (:1838-1853); Save writes only the rows left (:3610-3652).
 */
export function OrderCancelTagGrid({
  tags,
  onChange,
  loadHelp,
  onMessage,
}: {
  tags: OrderTag[];
  onChange: (tags: OrderTag[]) => void;
  loadHelp: () => Promise<OrderTagHelpRow[]>;
  onMessage: (text: string) => void;
}) {
  const n = (v: number) => Number(v || 0) || 0;
  // The grid always ends in an empty entry row (MSG_TAG.Rows += 1 after the last pick, :2018-2022).
  const rows = useMemo(() => [...tags, blankTag(tags.length + 1)], [tags]);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [help, setHelp] = useState<{ row: number; rows: OrderTagHelpRow[] } | null>(null);
  const [filter, setFilter] = useState('');
  const [hi, setHi] = useState(0);
  const cellId = (i: number) => `order-cancel-tag-${i}`;
  const focusTag = (i: number) =>
    requestAnimationFrame(() => document.getElementById(cellId(i))?.focus());
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return !help
      ? []
      : f
        ? help.rows.filter((r) =>
            [r.tagNo, r.ordNo, r.acName, r.itName].some((v) => String(v).toUpperCase().includes(f)),
          )
        : help.rows;
  }, [help, filter]);

  async function openHelp(i: number) {
    try {
      const list = await loadHelp();
      setFilter(typed[i] ?? '');
      setHi(0);
      setHelp({ row: i, rows: list });
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'failed to load the tags');
    }
  }

  function pick(row: OrderTagHelpRow) {
    if (!help) return;
    const i = help.row;
    // :1990-1998: a tag another row already has is refused and the row stays as it was.
    if (rows.some((r, j) => j !== i && r.tagNo && r.tagNo === row.tagNo)) {
      onMessage('Duplicate Tag No');
      return;
    }
    const next = rows.map((r, j) =>
      j === i
        ? {
            ...row,
            srNo: r.srNo,
          }
        : r,
    );
    // The entry row stays out of the saved list until it holds an order line.
    onChange(next.filter((r, j) => j < next.length - 1 || !isBlankTag(r)));
    setTyped((t) => {
      const rest = { ...t };
      delete rest[i];
      return rest;
    });
    setHelp(null);
    focusTag(i + 1);
  }

  function onTagKey(e: React.KeyboardEvent<HTMLInputElement>, i: number) {
    const row = rows[i]!;
    if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      if (isBlankTag(row) && i === rows.length - 1) return;
      if (!window.confirm('This Row Record will Removed permantley ?')) return;
      onChange(tags.map((t, j) => (j === i ? blankTag(t.srNo) : t)));
      setTyped((t) => ({ ...t, [i]: '' }));
      onMessage('Please Save This Voucher Then Effect....');
      return;
    }
    // The arrows walk the rows (TEXT_TAG_KeyDown, TR_SL_ORD_ADJ.cs:1870-1945); TagNo is the only entry cell.
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const to = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= rows.length) return;
      e.preventDefault();
      focusTag(to);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const text = (typed[i] ?? row.tagNo).trim();
    // Case 1 of TEXT_TAG_KeyDown: a blank or changed tag opens the help (:1952-1955); an unchanged one moves on.
    if (!text || text !== row.tagNo) void openHelp(i);
    else focusTag(i + 1);
  }

  function onHelpKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = shown[hi];
      if (row) pick(row);
    } else if (e.key === 'Escape') {
      // HelpClose: nothing changes and the cursor goes back to the cell (:1984-1987).
      e.preventDefault();
      e.stopPropagation();
      const i = help?.row ?? 0;
      setHelp(null);
      focusTag(i);
    }
  }

  return (
    <div className="panel" style={{ overflow: 'auto' }}>
      <table className="grid" aria-label="Order tags">
        <thead>
          <tr>
            {['Sr', 'TagNo', 'OrdNo', 'ItCode', 'ItName', 'Counter', 'Design'].map((h) => (
              <th key={h}>{h}</th>
            ))}
            {['Pcs', 'GrWt', 'LsWt', 'NetWt', 'Mrp'].map((h) => (
              <th key={h} className="num">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t, i) => (
            <tr key={`${i}-${t.ordNo}-${t.srNo}`} data-tag={t.tagNo}>
              <td className="c">{t.srNo}</td>
              <td>
                <input
                  id={cellId(i)}
                  aria-label={`TagNo ${i + 1}`}
                  value={typed[i] ?? t.tagNo}
                  maxLength={15}
                  style={{ width: 110 }}
                  onChange={(e) => setTyped((m) => ({ ...m, [i]: e.target.value.toUpperCase() }))}
                  onKeyDown={(e) => onTagKey(e, i)}
                />
              </td>
              <td>{t.ordNo}</td>
              <td>{t.itCode}</td>
              <td>{t.itName}</td>
              <td>{t.tblCode}</td>
              <td>{t.designNo}</td>
              <td className="num">{isBlankTag(t) ? '' : t.pcs}</td>
              <td className="num">{isBlankTag(t) ? '' : n(t.gwt).toFixed(3)}</td>
              <td className="num">{isBlankTag(t) ? '' : n(t.othWt).toFixed(3)}</td>
              <td className="num">{isBlankTag(t) ? '' : n(t.nwt).toFixed(3)}</td>
              <td className="num">{isBlankTag(t) ? '' : money(n(t.mrp))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {help && (
        <div
          className="panel"
          role="dialog"
          aria-label="TagNo help"
          data-lookup-open="true"
          onKeyDown={onHelpKey}
          style={{ position: 'relative', zIndex: 5 }}
        >
          <div className="row" style={{ alignItems: 'center' }}>
            <strong>Tags held by orders</strong>
            <input
              autoFocus
              aria-label="Search order tags"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setHi(0);
              }}
              style={{ marginLeft: 12, width: 220 }}
            />
          </div>
          {shown.length === 0 ? (
            <p className="muted">No Record Found....</p>
          ) : (
            <table className="grid" style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  {/* MS_HELP columns of :1955 with a width (:1957-1971): TagNo, AcName, OrdNo, DesignNo, ItName, ItCode,
                      GrWt, NetWt, Mrp, TagStkLess. */}
                  {['TagNo', 'AcName', 'OrdNo', 'DesignNo', 'ItName', 'ItCode'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                  {['GrWt', 'NetWt', 'Mrp'].map((h) => (
                    <th key={h} className="num">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, k) => (
                  <tr
                    key={`${r.ordYear}|${r.ordBook}|${r.ordNo}|${r.ordSrNo}|${k}`}
                    data-help-tag={r.tagNo}
                    aria-selected={k === hi}
                    style={k === hi ? { background: 'var(--sel, #dbeafe)' } : undefined}
                    onMouseEnter={() => setHi(k)}
                    onClick={() => pick(r)}
                  >
                    <td>{r.tagNo}</td>
                    <td>{r.acName}</td>
                    <td>{r.ordNo}</td>
                    <td>{r.designNo}</td>
                    <td>{r.itName}</td>
                    <td>{r.itCode}</td>
                    <td className="num">{n(r.gwt).toFixed(3)}</td>
                    <td className="num">{n(r.nwt).toFixed(3)}</td>
                    <td className="num">{money(n(r.mrp))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
