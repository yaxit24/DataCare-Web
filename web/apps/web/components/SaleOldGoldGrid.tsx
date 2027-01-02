'use client';

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { flushSync } from 'react-dom';
import { round } from '@datacare/core';
import { get } from '../lib/api';
import { atTextEnd, atTextStart } from '../lib/gridCaret';
import { oldGoldRowAmount } from '../lib/lineRecalc';
import * as wp26 from '../lib/saleResidual';
import {
  editOldGoldRow,
  ogBlank,
  oldGoldItemPicked,
  oldGoldRowFine,
  typeOldGoldAmount,
  type OgRow,
  type OldMetalToday,
} from '../lib/saleOldGold';
import { LookupPicker } from './LookupPicker';
import type { useOldMetalTodayRates } from './SaleResidualPanel';

export { ogRowsFromView, oldGoldBody, oldGoldValue, type OgRow } from '../lib/saleOldGold';

/** One change of a row, with the day's fine rates. */
type Edit = (row: OgRow, today: OldMetalToday) => OgRow;

/** Ctrl+D in the desktop's words (TR_SALE.cs:7469, :7481). */
const REMOVE_QUESTION = 'This Row Record will Removed permantley ?';
const REMOVED = 'Record Is Deleted....';

type Column = { key: keyof OgRow | 'fine'; title: string; width: number; max: number };
/** MSG_OLD_CLEAR's columns with their MaxLength (:7336-7412, :7709-7742); Fine is worked out. */
const COLUMNS: readonly Column[] = [
  { key: 'itCode', title: 'ItCode', width: 70, max: 5 },
  { key: 'description', title: 'ItName', width: 130, max: 50 },
  { key: 'pcs', title: 'Pcs', width: 40, max: 6 },
  { key: 'grossWt', title: 'GrWt', width: 64, max: 10 },
  { key: 'otherWt', title: 'LsWt', width: 56, max: 10 },
  { key: 'netWt', title: 'NetWt', width: 64, max: 10 },
  { key: 'touch', title: 'Touch', width: 52, max: 10 },
  { key: 'fine', title: 'Fine', width: 60, max: 10 },
  { key: 'conversionPct', title: 'Con%', width: 52, max: 10 },
  { key: 'conversionWt', title: 'ConWt', width: 60, max: 10 },
  { key: 'rate', title: 'Rate', width: 72, max: 10 },
  { key: 'rateType', title: 'RTyp', width: 34, max: 1 },
  { key: 'amount', title: 'NetAmt', width: 84, max: 10 },
];
/** The cells' formats when they are left (MSG_OLD_LeaveCell, :7757-7785): "0", "0.00" or "0.000". */
const DECIMALS: Partial<Record<Column['key'], number>> = {
  ...{ pcs: 0, touch: 2, conversionPct: 2, rate: 2 },
  ...{ grossWt: 3, otherWt: 3, netWt: 3, conversionWt: 3 },
};
const TEXT = new Set<Column['key']>(['itCode', 'description', 'rateType']);

/** The totals' Old Gold / Old Silver amount on an estimate opens this grid on its first row (TR_SALE.cs:18838-18842). */
export function openOldGoldGrid(): boolean {
  const first = () =>
    document.querySelector<HTMLInputElement>('[data-og-row="0"][data-og-key="itCode"] input');
  if (!first()) document.querySelector<HTMLButtonElement>('[data-add-row="old"]')?.click();
  first()?.focus();
  return !!first();
}

/**
 * The Sales Invoice's in-bill Old Gold / Silver exchange grid (desktop MSG_OLD → SL_PR_DETL, TR_SALE.cs:7336-7929,
 * :18843-18847), used on every sale book except a tax-invoice (T) book, whose Old Gold / Silver rows open the linked URD
 * purchase. Con% and ConWt are hidden, as the installer's OLD_GL_REC columns are (:7403-7412), unless a stored row has
 * them. Enter walks the row and adds the next one after NetAmt; Enter on a blank ItCode leaves the grid (`onLeave`).
 */
export function SaleOldGoldGrid({
  rows: ogRows,
  setRows: setOgRows,
  todayRates,
  vchDate,
  onLeave,
  rowButtons = false,
}: {
  rows: OgRow[];
  setRows: Dispatch<SetStateAction<OgRow[]>>;
  todayRates: ReturnType<typeof useOldMetalTodayRates>;
  /** The bill date, whose group rate F1 puts in an empty Rate (:7485-7504). */
  vchDate?: string;
  onLeave?: () => void;
  /** The × and the add button of every row (Hallmark Sale); the Sales grid has the desktop's keys alone. */
  rowButtons?: boolean;
}) {
  const table = useRef<HTMLTableElement>(null);
  /** The NetAmt cell while it is typed in: its text, and the rate and touch the row had. */
  const [typing, setTyping] = useState<{ row: number; text: string } | null>(null);
  const before = useRef({ rate: '', touch: '' });
  const converted = ogRows.some((o) => Number(o.conversionPct) || Number(o.conversionWt));
  const columns = COLUMNS.filter(
    (c) => converted || (c.key !== 'conversionPct' && c.key !== 'conversionWt'),
  );
  /**
   * U498: what was entered in a row before the rates of the date came, with the row as it was. The desktop reads the rates
   * inside the Enter of the date (TR_SALE.cs:16929-16932), so the touch a row works back never takes another day's rate.
   */
  const early = useRef(new Map<number, { row: OgRow; edits: Edit[] }>());
  /** As drawn last: an item found late calls `change` from an older drawing of the row. */
  const now = useRef({ ogRows, todayRates });
  now.current = { ogRows, todayRates };
  const change = (i: number, next: Edit) => {
    const { ogRows: drawn, todayRates: today } = now.current;
    if (!today.known && drawn[i]) {
      const kept = early.current.get(i) ?? { row: drawn[i], edits: [] };
      early.current.set(i, { ...kept, edits: [...kept.edits, next] });
    }
    setOgRows((rs) => rs.map((r, j) => (j === i ? next(r, today) : r)));
  };
  useEffect(() => {
    if (!ogRows.length) early.current.clear(); // another bill
    if (!todayRates.known || !early.current.size) return;
    const kept = early.current;
    early.current = new Map();
    setOgRows((rs) =>
      rs.map(
        (r, i) =>
          kept.get(i)?.edits.reduce((row, edit) => edit(row, todayRates), kept.get(i)!.row) ?? r,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayRates.known, todayRates.of, ogRows.length]);
  const setOg = (i: number, k: keyof OgRow, v: string) =>
    change(i, (r, today) => editOldGoldRow(r, k, v, today));
  const focusCell = (row: number, key: Column['key']) => {
    const input = table.current?.querySelector<HTMLInputElement>(
      `[data-og-row="${row}"][data-og-key="${key}"] input`,
    );
    input?.focus();
    input?.select();
  };
  /** The new row is drawn before the cursor goes to it: a later move would take the cursor from a cell entered meanwhile. */
  const addRow = () => {
    flushSync(() => setOgRows((rs) => [...rs, ogBlank()]));
    focusCell(ogRows.length, 'itCode');
  };
  /** Ctrl+D asks, then clears the row (:7467-7481); an empty row is not saved. */
  const removeRow = (i: number) => {
    if (!window.confirm(REMOVE_QUESTION)) return;
    early.current.clear(); // the rows after it have another place now
    setOgRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : []));
    window.alert(REMOVED);
  };
  const dayRate = async (i: number) => {
    const itCode = ogRows[i]?.itCode.trim();
    if (!vchDate || !itCode) return;
    const day = await get<{ oldMetalRate?: number }>(
      `/sales/item-pick?itCode=${encodeURIComponent(itCode)}&vchDate=${encodeURIComponent(vchDate)}`,
    ).catch(() => null);
    const rate = day?.oldMetalRate ? day.oldMetalRate.toFixed(2) : '';
    change(i, (r, today) =>
      r.itCode.trim() === itCode && !Number(r.rate) ? editOldGoldRow(r, 'rate', rate, today) : r,
    );
  };
  const walk = columns.map((c) => c.key).filter((key) => key !== 'fine') as Array<keyof OgRow>;
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-og-row]');
    if (!at || event.altKey || event.shiftKey || event.metaKey) return;
    const row = Number(at.dataset.ogRow);
    const key = at.dataset.ogKey as Column['key'];
    if (event.ctrlKey) {
      if (event.key.toLowerCase() !== 'd') return;
      event.preventDefault();
      event.stopPropagation();
      removeRow(row);
      return;
    }
    if (event.key === 'F1' && key === 'rate') {
      event.preventDefault();
      if (!Number(ogRows[row]?.rate)) void dayRate(row);
      return;
    }
    // The item lookup owns its keys while its list is open or it looks a code up.
    if (event.defaultPrevented || target.getAttribute('aria-expanded') === 'true') return;
    const step = walk.indexOf(key as keyof OgRow);
    const go = (toRow: number, toKey: Column['key'] | undefined) => {
      event.preventDefault();
      if (toKey && toRow >= 0 && toRow < ogRows.length) focusCell(toRow, toKey);
    };
    if (event.key === 'ArrowLeft' && atTextStart(target)) go(row, walk[step - 1]);
    else if (event.key === 'ArrowRight' && atTextEnd(target)) go(row, walk[step + 1]);
    else if (event.key === 'ArrowUp') go(row - 1, key);
    else if (event.key === 'ArrowDown') go(row + 1, key);
    else if (event.key === 'Enter') {
      event.preventDefault();
      if (key === 'itCode' && !ogRows[row]?.itCode.trim()) return onLeave?.();
      if (key === 'rateType' && !typeAccepted(target as HTMLInputElement)) return;
      if (key !== 'amount') return focusCell(row, walk[step + 1]!);
      if (row < ogRows.length - 1) focusCell(row + 1, 'itCode');
      else addRow();
    }
  };
  /** Any other RTyp than N or F is refused and the cursor stays (:7596-7600). */
  const typeAccepted = (input: HTMLInputElement): boolean => {
    const refusal = wp26.oldMetalRateTypeMessage(input.value);
    if (!refusal) return true;
    window.alert(refusal);
    input.focus();
    return false;
  };
  const cell = (o: OgRow, i: number, c: Column): ReactNode => {
    const label = `Exchange ${i + 1} ${c.title}`;
    if (c.key === 'fine')
      return <span data-testid={`old-gold-fine-${i}`}>{oldGoldRowFine(o).toFixed(3)}</span>;
    if (c.key === 'itCode')
      return (
        <LookupPicker
          entity="items"
          ariaLabel={label}
          value={o.itCode}
          style={{ width: c.width }}
          resolveTypedCode
          advanceOnPick={false}
          onChange={(v) => setOg(i, 'itCode', v)}
          onPick={(item) => {
            change(i, (r) => oldGoldItemPicked(r, item));
            const active = document.activeElement;
            if (active?.closest(`[data-og-row="${i}"][data-og-key="itCode"]`))
              focusCell(i, 'description');
          }}
        />
      );
    const amount = c.key === 'amount';
    const worked = oldGoldRowAmount(o);
    const shown = amount
      ? typing?.row === i
        ? typing.text
        : worked
          ? worked.toFixed(2)
          : ''
      : String(o[c.key as keyof OgRow] ?? '');
    return (
      <input
        aria-label={label}
        data-testid={amount ? `old-gold-amount-${i}` : undefined}
        value={shown}
        maxLength={c.max}
        style={{ width: c.width, textAlign: TEXT.has(c.key) ? 'left' : 'right' }}
        inputMode={TEXT.has(c.key) ? undefined : 'decimal'}
        onFocus={() => {
          if (amount) before.current = { rate: o.rate, touch: o.touch };
        }}
        onChange={(e) => {
          const text = e.target.value;
          if (!amount) return setOg(i, c.key as keyof OgRow, text);
          setTyping({ row: i, text });
          const was = before.current;
          change(i, (r, today) => typeOldGoldAmount(r, text, was, today));
        }}
        onBlur={(e) => {
          if (amount) setTyping(null);
          const places = DECIMALS[c.key];
          const left = Number(shown);
          if (places !== undefined && shown.trim() && Number.isFinite(left)) {
            const text = round(left, places).toFixed(places);
            if (Number(text) !== left) setOg(i, c.key as keyof OgRow, text);
            else if (text !== shown) change(i, (r) => ({ ...r, [c.key]: text }));
          }
          if (
            c.key === 'rateType' &&
            !(e.relatedTarget as HTMLElement | null)?.closest('[data-og-remove]')
          )
            typeAccepted(e.target);
        }}
      />
    );
  };
  return (
    // U02: `desk-og` sets the caption, the Add button and the grid on as few lines as the desktop's 73 px MSG_OLD
    // (TR_SALE.cs InitializeComponent, 710x73 at 12,381); an empty exchange is one line, no empty grid.
    <div className="panel desk-og" style={{ overflow: 'auto' }}>
      <h2>
        Old Gold / Silver Exchange <span className="muted">— metal taken in against the bill</span>
      </h2>
      {ogRows.length === 0 && <span className="muted">No exchange (optional).</span>}
      {ogRows.length > 0 && (
        <table className="grid" ref={table} aria-label="Old gold and silver" onKeyDown={onKeyDown}>
          <thead>
            <tr>
              <th className="num">Sr</th>
              {columns.map((c) => (
                <th key={c.key} className={TEXT.has(c.key) ? undefined : 'num'}>
                  {c.title}
                </th>
              ))}
              {rowButtons && <th></th>}
            </tr>
          </thead>
          <tbody>
            {ogRows.map((o, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    data-og-row={i}
                    data-og-key={c.key}
                    className={TEXT.has(c.key) ? undefined : 'num'}
                  >
                    {cell(o, i, c)}
                  </td>
                ))}
                {rowButtons && (
                  <td>
                    <button
                      type="button"
                      className="danger"
                      data-og-remove
                      aria-label={`Remove exchange ${i + 1}`}
                      onClick={() => removeRow(i)}
                    >
                      ×
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(rowButtons || ogRows.length === 0) && (
        <div className="toolbar" style={{ marginTop: 8 }}>
          <button type="button" className="ghost" data-add-row="old" onClick={addRow}>
            + Add exchange
          </button>
        </div>
      )}
    </div>
  );
}
