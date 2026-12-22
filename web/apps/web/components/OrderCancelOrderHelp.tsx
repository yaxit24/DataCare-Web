'use client';
import { formatDesktopDate, round } from '@datacare/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { atTextEnd, atTextStart } from '../lib/gridCaret';
import { ItemPicker, LookupPicker } from './LookupPicker';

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

/** The Sr of the entry row: after every row there is, whose numbers may have gaps (Ctrl+D). */
const nextSr = (tags: OrderTag[]): number => Math.max(tags.length, ...tags.map((t) => t.srNo)) + 1;

/** The row belongs to an order line: a pick filled its hidden year and book (columns 12-14, :2000-2001, :2622-2623). */
const isLinked = (t: OrderTag): boolean => Boolean(t.ordYear?.trim() && t.ordBook?.trim());

/** The row was filled by this order; loose goods with the same OrdNo typed are not. */
export const isTagOf = (
  t: OrderTag,
  order: { ordNo: string; ordYear: string; ordBook: string },
): boolean =>
  isLinked(t) &&
  t.ordNo === order.ordNo &&
  t.ordYear === order.ordYear &&
  t.ordBook === order.ordBook;

/** A row Ctrl+D blanked, or the entry row: no order line and nothing typed that Save could write (:3610). */
export const isBlankTag = (t: OrderTag): boolean =>
  !isLinked(t) &&
  ![t.itCode, t.tblCode, t.designNo].some((v) => v.trim()) &&
  ![t.pcs, t.gwt, t.othWt, t.nwt, t.mrp].some((v) => v !== 0);

/** The row as Save sends it: its order line, when it has one, and the cells as they stand. */
export const tagBody = (t: OrderTag) => ({
  ordYear: t.ordYear ?? '',
  ordBook: t.ordBook ?? '',
  ordNo: t.ordNo.trim(),
  ordSrNo: Number(t.ordSrNo ?? 0),
  tagNo: t.tagNo.trim(),
  srNo: t.srNo,
  itCode: t.itCode.trim(),
  tblCode: t.tblCode.trim(),
  designNo: t.designNo.trim(),
  pcs: round(t.pcs, 0),
  gwt: round(t.gwt, 3),
  othWt: round(t.othWt, 3),
  nwt: round(t.nwt, 3),
  mrp: round(t.mrp, 2),
});

/** The cells of a tag row in the order Enter and the arrows walk them (MSG_TAG columns 1-11). */
const TAG_COLUMNS = [
  'tag',
  'ord',
  'item',
  'name',
  'counter',
  'design',
  'pcs',
  'gwt',
  'othWt',
  'nwt',
  'mrp',
] as const;
type TagColumn = (typeof TAG_COLUMNS)[number];
type NumberField = 'pcs' | 'gwt' | 'othWt' | 'nwt' | 'mrp';
/** Pcs, GrWt, LsWt, NetWt and Mrp with their MaxLength and decimals (:1645-1661, :1693-1709). */
const NUMBER_CELLS: ReadonlyArray<
  readonly [field: NumberField, label: string, maxLength: number, digits: number, width: number]
> = [
  ['pcs', 'Pcs', 8, 0, 50],
  ['gwt', 'GrWt', 10, 3, 72],
  ['othWt', 'LsWt', 10, 3, 70],
  ['nwt', 'NetWt', 10, 3, 72],
  ['mrp', 'Mrp', 10, 2, 84],
];

/** A number of the tag grid: free typing while the cursor is in it, the desktop's format when it leaves (LeaveCell). */
function NumberCell({
  label,
  value,
  blank,
  digits,
  maxLength,
  width,
  onValue,
}: {
  label: string;
  value: number;
  blank: boolean;
  digits: number;
  maxLength: number;
  width: number;
  onValue: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      value={draft ?? (blank ? '' : round(value, digits).toFixed(digits))}
      inputMode="decimal"
      maxLength={maxLength}
      onChange={(e) => {
        setDraft(e.target.value);
        onValue(Number.parseFloat(e.target.value) || 0); // Val()
      }}
      onBlur={() => {
        if (draft === null) return;
        setDraft(null);
        onValue(round(value, digits));
      }}
      style={{ width, textAlign: 'right' }}
    />
  );
}

/**
 * The tag grid MSG_TAG (MSG_TAG_CLEAR, TR_SL_ORD_ADJ.cs:1478-1543), editable as on the desktop (G123, ORC-032):
 * - Enter in a TagNo cell that is blank or changed opens the TagNo help over the location's tags an order line still
 *   holds (:1955, `B.TAG_SALE = 'N' AND B.TAG_STK_LESS = 'Y'`); a pick fills the row from its order line (:1990-2015),
 *   refuses a tag another row has ("Duplicate Tag No", :1995) and opens a new entry row after the last one (:2016-2025);
 * - ItCode, Counter, Design, Pcs, the weights and Mrp are typed over, in a row with a tag or without one (loose goods,
 *   reached from a blank TagNo with the right arrow). ItCode and Counter open their help on a code not found (:2047-2107),
 *   Enter stays on a zero GrWt (:2104-2109) and goes on from Mrp to the next row (:2110-2128). ItName shows the item's
 *   name; the desktop drops a typed one (LeaveCell has no column 4);
 * - OrdNo is typed in a loose row only: beside an order line it would name another order than the one marked sold;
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
  onChange: React.Dispatch<React.SetStateAction<OrderTag[]>>;
  loadHelp: () => Promise<OrderTagHelpRow[]>;
  onMessage: (text: string) => void;
}) {
  const n = (v: number) => Number(v || 0) || 0;
  // The grid always ends in an empty entry row (MSG_TAG.Rows += 1 after the last pick, :2018-2022).
  const rows = useMemo(() => [...tags, blankTag(nextSr(tags))], [tags]);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [help, setHelp] = useState<{ row: number; rows: OrderTagHelpRow[] } | null>(null);
  const [filter, setFilter] = useState('');
  const [hi, setHi] = useState(0);
  const cellId = (i: number) => `order-cancel-tag-${i}`;
  const body = useRef<HTMLTableSectionElement>(null);
  const focusCell = (i: number, column: TagColumn) =>
    requestAnimationFrame(() => {
      const el = body.current?.querySelector<HTMLInputElement>(
        `[data-tag-cell="${column}-${i}"] input`,
      );
      el?.focus();
      el?.select();
    });
  const focusTag = (i: number) => focusCell(i, 'tag');
  const forgetTyped = (i: number) =>
    setTyped((t) => {
      const rest = { ...t };
      delete rest[i];
      return rest;
    });
  /** Cells typed into a row; the entry row becomes a row of the voucher once it holds something. */
  const patch = (i: number, cells: (row: OrderTag) => Partial<OrderTag>) =>
    onChange((ts) => {
      const all = i < ts.length ? ts : [...ts, blankTag(nextSr(ts))];
      const next = all.map((t, j) => (j === i ? { ...t, ...cells(t) } : t));
      return i >= ts.length && isBlankTag(next[i]!) && !next[i]!.ordNo && !next[i]!.tagNo
        ? ts
        : next;
    });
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
    forgetTyped(i);
    setHelp(null);
    focusTag(i + 1);
  }

  function onTagKey(e: React.KeyboardEvent, i: number, column: TagColumn) {
    // An open list of ItCode or Counter took the key itself.
    if (e.defaultPrevented) return;
    const row = rows[i]!;
    if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      if (isBlankTag(row) && i === rows.length - 1) return;
      if (!window.confirm('This Row Record will Removed permantley ?')) return;
      onChange((ts) => ts.map((t, j) => (j === i ? blankTag(t.srNo) : t)));
      forgetTyped(i);
      onMessage('Please Save This Voucher Then Effect....');
      return;
    }
    const at = TAG_COLUMNS.indexOf(column);
    // The arrows walk the cells and the rows (TEXT_TAG_KeyDown, TR_SL_ORD_ADJ.cs:1855-1945); inside a text the caret
    // goes to its end first.
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const to = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= rows.length) return;
      e.preventDefault();
      focusCell(to, column);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const right = e.key === 'ArrowRight';
      const to = TAG_COLUMNS[at + (right ? 1 : -1)];
      if (!to || !(right ? atTextEnd(e.target) : atTextStart(e.target))) return;
      e.preventDefault();
      focusCell(i, to);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (column === 'tag') {
      const text = (typed[i] ?? row.tagNo).trim();
      // Case 1 of TEXT_TAG_KeyDown: a blank or changed tag opens the help (:1952-1955); an unchanged one moves on.
      if (!text || text !== row.tagNo || !isLinked(row)) return void openHelp(i);
    }
    // Case 8 (:2104-2109): Enter stays on a zero gross weight.
    if (column === 'gwt' && row.gwt === 0) return;
    // Case 11 (:2110-2128): Mrp goes on to the next row's TagNo; every other cell to Col + 1 (:2129-2130).
    const to = TAG_COLUMNS[at + 1];
    if (to) focusCell(i, to);
    else focusTag(i + 1);
  }

  const cell = (i: number, column: TagColumn) => ({
    'data-tag-cell': `${column}-${i}`,
    onKeyDown: (e: React.KeyboardEvent) => onTagKey(e, i, column),
  });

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
        <tbody ref={body}>
          {rows.map((t, i) => (
            <tr key={i} data-tag={t.tagNo}>
              <td className="c">{t.srNo}</td>
              <td {...cell(i, 'tag')}>
                <input
                  id={cellId(i)}
                  aria-label={`TagNo ${i + 1}`}
                  value={typed[i] ?? t.tagNo}
                  maxLength={15}
                  style={{ width: 100 }}
                  onChange={(e) => setTyped((m) => ({ ...m, [i]: e.target.value.toUpperCase() }))}
                  // A tag typed on a row without an order line goes to the server, which asks for the help's pick.
                  // Beside an order line the text gives way to the tag Save will write.
                  onBlur={() => {
                    if (typed[i] === undefined) return;
                    if (!isLinked(t)) patch(i, () => ({ tagNo: typed[i]!.trim() }));
                    forgetTyped(i);
                  }}
                />
              </td>
              <td {...cell(i, 'ord')}>
                <input
                  aria-label={`Tag OrdNo ${i + 1}`}
                  value={t.ordNo}
                  readOnly={isLinked(t)}
                  maxLength={10}
                  style={{ width: 60 }}
                  onChange={(e) => patch(i, () => ({ ordNo: e.target.value }))}
                />
              </td>
              <td {...cell(i, 'item')}>
                <ItemPicker
                  ariaLabel={`ItCode ${i + 1}`}
                  value={t.itCode}
                  onChange={(code) => patch(i, () => ({ itCode: code }))}
                  onPick={(item) =>
                    patch(i, (row) =>
                      row.itCode === String(item.code) ? { itName: String(item.name || '') } : {},
                    )
                  }
                  placeholder=" "
                  maxLength={5}
                  resolveTypedCode
                  style={{ width: 66 }}
                />
              </td>
              <td {...cell(i, 'name')}>
                <input
                  aria-label={`ItName ${i + 1}`}
                  value={t.itName}
                  readOnly
                  style={{ width: 134 }}
                />
              </td>
              <td {...cell(i, 'counter')}>
                <LookupPicker
                  entity="counters"
                  ariaLabel={`Counter ${i + 1}`}
                  value={t.tblCode}
                  onChange={(code) => patch(i, () => ({ tblCode: code }))}
                  onPick={() => undefined}
                  placeholder=" "
                  maxLength={3}
                  resolveTypedCode
                  required
                  style={{ width: 50 }}
                />
              </td>
              <td {...cell(i, 'design')}>
                <input
                  aria-label={`Design ${i + 1}`}
                  value={t.designNo}
                  maxLength={20}
                  style={{ width: 78 }}
                  onChange={(e) => patch(i, () => ({ designNo: e.target.value }))}
                />
              </td>
              {NUMBER_CELLS.map(([field, label, maxLength, digits, width]) => (
                <td key={field} className="num" {...cell(i, field)}>
                  <NumberCell
                    label={`${label} ${i + 1}`}
                    value={n(t[field])}
                    blank={isBlankTag(t)}
                    digits={digits}
                    maxLength={maxLength}
                    width={width}
                    onValue={(value) => patch(i, () => ({ [field]: value }))}
                  />
                </td>
              ))}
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
