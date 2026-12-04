'use client';
import type { KeyboardEvent, ReactNode } from 'react';
import { round } from '@datacare/core';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { saleRowBasis } from '../lib/lineRecalc';

/**
 * The Sales item grid in the desktop's column and Enter order (U209; TR_SALE.cs MSG columns :8733-8970, Enter walk
 * TEXT_ENTRY_KeyDown :11896-13173): Tag, Item, Design, Size, HuId, Pcs, Gross, Ls Wt, Net Wt, Rate, Amount (column 23,
 * computed, no stop), LType, Making/g, LbrAmt, Oth Amt, then Touch, Lbr%, the full-grid cells, Fine and Total.
 *
 * Two Enters leave the row, as the desktop's do: Item Enter goes to the Print Name box under the grid (`tItDesc.Focus()`,
 * :12968; the page's `onItemPick`), and Gross Enter to the stone sub-grid (:13104-13112; the page's `onGrossEnter`), whose
 * blank ItCode Enter comes back to Net Wt (:8243-8251). Gross Enter on 0 stays (:13090-13094). Ls Wt is reached by
 * Left / Right or a click; the stone grid's weights fill it.
 *
 * Each cell keeps the `data-grid-column` number it had before (callers and tests address cells by it); the visual
 * order and the Enter / Left / Right walk follow `SALE_GRID_ENTER_ORDER` instead of the numbers.
 */
export const SALE_GRID_COLUMN = {
  itCode: 0,
  tagNo: 1,
  pcs: 2,
  grossWt: 3,
  netWt: 4,
  touch: 5,
  rate: 6,
  making: 7,
  designNo: 8,
  itmSize: 9,
  lessWt: 10,
  lbrPct: 11,
  othAmt: 12,
  lbrType: 13,
  lbrAmt: 14,
  huid: 15,
} as const;
export const SALE_GRID_BASE_COLUMNS = 16;
export const SALE_GRID_ENTER_ORDER = [
  'tagNo',
  'itCode',
  'designNo',
  'itmSize',
  'huid',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'rate',
  'lbrType',
  'making',
  'lbrAmt',
  'othAmt',
] as const;

/** The column numbers in walk order: the base cells, then the full-grid cells by number. */
export function saleGridWalk(columnCount: number): number[] {
  const base = SALE_GRID_ENTER_ORDER.map((key) => SALE_GRID_COLUMN[key]) as number[];
  for (let c = SALE_GRID_BASE_COLUMNS; c < columnCount; c++) base.push(c);
  return base;
}

/**
 * Where Enter (step 1) or Left (step -1) / Right goes from `column` of `row`: the next cell in walk order whose control
 * is editable; past the row's last one, Enter goes to the next row's first, or appends a row on the last row.
 */
export function planSaleGridStep(
  walk: number[],
  from: { row: number; column: number },
  step: 1 | -1,
  rowCount: number,
  editable: (row: number, column: number) => boolean,
  wrap: boolean,
): { type: 'move'; row: number; column: number } | { type: 'append'; row: number } | null {
  let row = from.row;
  let at = walk.indexOf(from.column);
  if (at < 0) return null;
  for (let guard = 0; guard < walk.length * (rowCount + 1); guard++) {
    at += step;
    if (at < 0 || at >= walk.length) {
      if (!wrap || step < 0) return null;
      if (row >= rowCount - 1) return { type: 'append', row: row + 1 };
      row += 1;
      at = 0;
    }
    const column = walk[at] as number;
    if (editable(row, column)) return { type: 'move', row, column };
  }
  return null;
}

const EDITABLE =
  'input:not([readonly]):not([disabled]), select:not([disabled]), textarea:not([readonly])';
const control = (root: HTMLElement, row: number, column: number) =>
  root
    .querySelector<HTMLElement>(`[data-grid-row="${row}"][data-grid-column="${column}"]`)
    ?.querySelector<HTMLElement>(EDITABLE) ?? null;
function focusControl(el: HTMLElement) {
  el.focus();
  if (el instanceof HTMLInputElement) el.select();
}
function caretAt(target: HTMLElement, edge: 'start' | 'end'): boolean {
  if (!(target instanceof HTMLInputElement)) return true;
  const { selectionStart: s, selectionEnd: e, value } = target;
  if (s == null || e == null) return true;
  return edge === 'start' ? s === 0 && e === 0 : s === value.length && e === s;
}
/** The grid row cells this component edits. */
export interface SaleGridLine {
  tagNo: string;
  itCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  /** MSG column 58, the item's RATE_TYPE (TR_SALE.cs:12833). */
  rateType?: string;
  pcs: string;
  grossWt: string;
  lessWt: string;
  netWt: string;
  touch: string;
  rate: string;
  lbrPct: string;
  lbrType: string;
  lbrTypeFromCompany?: boolean;
  making: string;
  lbrAmt: string;
  othAmt: string;
}
type Key = keyof typeof SALE_GRID_COLUMN;

const num = (v: number) => v.toLocaleString('en-IN');
const WIDTH: Partial<Record<Key, number>> = {
  pcs: 44,
  grossWt: 64,
  lessWt: 50,
  netWt: 64,
  touch: 56,
  rate: 72,
  lbrPct: 44,
  making: 64,
  lbrAmt: 64,
  othAmt: 56,
  designNo: 60,
  itmSize: 44,
  huid: 70,
};
const LABEL: Record<Key, string> = {
  tagNo: 'Tag',
  itCode: 'Item',
  designNo: 'Design',
  itmSize: 'Size',
  huid: 'HuId',
  pcs: 'Pcs',
  grossWt: 'Gross',
  lessWt: 'Ls Wt',
  netWt: 'Net Wt',
  touch: 'Touch%',
  rate: 'Rate',
  lbrPct: 'Lbr%',
  lbrType: 'LType',
  making: 'Making/g',
  lbrAmt: 'LbrAmt',
  othAmt: 'Oth Amt',
};
const NUMERIC = new Set<Key>([
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'touch',
  'rate',
  'lbrPct',
  'making',
  'lbrAmt',
  'othAmt',
]);

export function SaleItemsGrid<T extends SaleGridLine>({
  lines,
  calc,
  setLine,
  onRemove,
  onTagPick,
  onItemPick,
  onGrossEnter,
  onRowFocus,
  onLbrPctBlur,
  netWeightLocked,
  companyLabourType,
  extendedHeader,
  extendedBody,
  columnCount,
  onAppendRow,
  onKeyDown,
}: {
  lines: T[];
  calc: (line: T) => { fine: number; metal: number; labour: number; net: number };
  setLine: (row: number, key: Key, value: string) => void;
  onRemove: (row: number) => void;
  onTagPick: (row: number, picked: LookupRow) => void;
  /** U209: an item looked up in the Item cell (Enter or a pick); the page fills Print Name and moves to it. */
  onItemPick: (row: number, picked: LookupRow) => void;
  /** U209: Gross Enter with a weight, the stone sub-grid of that row. */
  onGrossEnter: (row: number) => void;
  /** The row the cursor is in (the Print Name box and the stone grid follow it). */
  onRowFocus: (row: number) => void;
  onLbrPctBlur: (line: T) => void;
  netWeightLocked: boolean;
  companyLabourType: string;
  extendedHeader: ReactNode;
  extendedBody: (line: T, row: number) => ReactNode;
  /** Base plus visible full-grid columns. */
  columnCount: number;
  onAppendRow: () => void;
  /** Everything but Enter / Left / Right (Up, Down, Esc, Ctrl+D): the shared grid keyboard. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const walk = saleGridWalk(columnCount);
  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-grid-row][data-grid-column]');
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const key = event.key;
    const horizontal =
      (key === 'ArrowLeft' && caretAt(target, 'start')) ||
      (key === 'ArrowRight' && caretAt(target, 'end'));
    // Cells off the Enter path (Touch%, Lbr%) keep the shared grid keys.
    const offPath = at != null && !walk.includes(Number(at.dataset.gridColumn));
    if (!at || offPath || !plain || event.defaultPrevented || (key !== 'Enter' && !horizontal)) {
      onKeyDown(event);
      return;
    }
    // An open lookup list owns Enter (it picks a row first).
    if (key === 'Enter' && target.getAttribute('aria-expanded') === 'true') return;
    const root = event.currentTarget;
    const plan = planSaleGridStep(
      walk,
      { row: Number(at.dataset.gridRow), column: Number(at.dataset.gridColumn) },
      key === 'ArrowLeft' ? -1 : 1,
      lines.length,
      (row, column) => control(root, row, column) != null,
      key === 'Enter',
    );
    const fromRow = Number(at.dataset.gridRow);
    if (key === 'Enter' && Number(at.dataset.gridColumn) === SALE_GRID_COLUMN.grossWt) {
      event.preventDefault();
      // Gross 0 stays unless the item is priced per piece (MSG column 58 = RATE_TYPE 'P', TR_SALE.cs:13089-13093).
      const perPiece = String(lines[fromRow]?.rateType ?? '').trim() === 'P';
      if (Number((target as HTMLInputElement).value || 0) !== 0 || perPiece) onGrossEnter(fromRow);
      return;
    }
    if (!plan) return;
    event.preventDefault();
    if (plan.type === 'move') {
      const el = control(root, plan.row, plan.column);
      if (el) focusControl(el);
      return;
    }
    onAppendRow();
    const first = walk[0] as number;
    let tries = 0;
    const retry = () => {
      // The operator moved on before the new row mounted: a deliberate move wins over the pending append focus.
      const active = document.activeElement;
      if (active && active !== target && active !== document.body) return;
      const el = control(root, plan.row, first);
      if (el) focusControl(el);
      else if (tries++ < 10) window.requestAnimationFrame(retry);
    };
    window.requestAnimationFrame(retry);
  };
  const cell = (row: number, key: Key) => ({
    'data-grid-row': row,
    'data-grid-column': SALE_GRID_COLUMN[key],
    className: NUMERIC.has(key) ? 'num' : undefined,
  });
  const input = (l: T, i: number, key: Key, extra: Record<string, unknown> = {}) => (
    <td {...cell(i, key)}>
      <input
        aria-label={`${LABEL[key]} line ${i + 1}`}
        style={{ width: WIDTH[key] ?? 60, textAlign: NUMERIC.has(key) ? 'right' : undefined }}
        value={l[key]}
        onChange={(e) => setLine(i, key, e.target.value)}
        {...extra}
      />
    </td>
  );
  return (
    <table className="grid">
      <thead>
        <tr>
          <th>Tag</th>
          <th>Item</th>
          <th>Design</th>
          <th>Size</th>
          <th>HuId</th>
          <th className="num">Pcs</th>
          <th className="num">Gross</th>
          <th className="num">Ls Wt</th>
          <th className="num">Net Wt</th>
          <th className="num">Rate</th>
          <th className="num">Amount</th>
          <th>LType</th>
          <th className="num">Making/g</th>
          <th className="num">LbrAmt</th>
          <th className="num">Oth Amt</th>
          <th className="num">Touch%</th>
          <th className="num">Lbr%</th>
          {extendedHeader}
          {/* Derived roll-ups the desktop recomputes on every cell exit (TR_SALE.cs:9400-9522). */}
          <th className="num">Fine</th>
          <th className="num">Total</th>
          <th></th>
        </tr>
      </thead>
      <tbody
        data-testid="sales-items-grid"
        onKeyDown={handleKey}
        onFocus={(e) => {
          const row = (e.target as HTMLElement).closest<HTMLElement>('[data-grid-row]');
          if (row) onRowFocus(Number(row.dataset.gridRow));
        }}
      >
        {lines.map((l, i) => {
          const c = calc(l);
          return (
            <tr key={i}>
              <td {...cell(i, 'tagNo')}>
                <LookupPicker
                  entity="available-tags"
                  ariaLabel={`Tag line ${i + 1}`}
                  value={l.tagNo}
                  onChange={(v) => setLine(i, 'tagNo', v)}
                  style={{ width: 110 }}
                  onPick={(r) => onTagPick(i, r)}
                  // U238, TR_SALE.cs:12369-12399: Enter looks the tag up in stock; one that is not opens the list of
                  // tags in stock and the cursor stays in the cell.
                  resolveTypedCode
                />
              </td>
              <td {...cell(i, 'itCode')}>
                <LookupPicker
                  entity="items"
                  ariaLabel={`Item line ${i + 1}`}
                  value={l.itCode}
                  onChange={(v) => setLine(i, 'itCode', v)}
                  style={{ width: 80 }}
                  // TR_SALE.cs:12890-12930: Enter looks the code up, a blank or unknown code opens the item help.
                  required
                  resolveTypedCode
                  advanceOnPick={false}
                  onPick={(r) => onItemPick(i, r)}
                />
              </td>
              {input(l, i, 'designNo')}
              {input(l, i, 'itmSize')}
              {input(l, i, 'huid', { maxLength: 10 })}
              {input(l, i, 'pcs')}
              {input(l, i, 'grossWt')}
              {input(l, i, 'lessWt')}
              {input(l, i, 'netWt', {
                readOnly: netWeightLocked,
                'aria-readonly': netWeightLocked,
                title: netWeightLocked
                  ? 'Net weight is locked by company setting SL_NWT_LOCK'
                  : undefined,
              })}
              {input(l, i, 'rate')}
              {/* Column 23, ITM_AMT: computed, not an entry cell, so Enter steps over it. */}
              <td className="num" data-testid={`sales-item-amount-${i}`}>
                {num(c.metal)}
              </td>
              <td {...cell(i, 'lbrType')}>
                <select
                  aria-label={`LType line ${i + 1}`}
                  value={saleRowBasis(l, companyLabourType)}
                  onChange={(e) => setLine(i, 'lbrType', e.target.value)}
                >
                  <option value="">-</option>
                  {/* A stored code outside G / N / K / P (an approval's 'W') stays as it came (TR_SALE.cs:20249). */}
                  {[...new Set(['G', 'N', 'K', 'P', saleRowBasis(l, companyLabourType)])]
                    .filter(Boolean)
                    .map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                </select>
              </td>
              {input(l, i, 'making')}
              {input(l, i, 'lbrAmt', { placeholder: c.labour ? String(c.labour) : '' })}
              {input(l, i, 'othAmt')}
              {/* Touch% and Lbr% are off the desktop's Enter path (Win(2) C1-02); click or Tab reaches them. */}
              {input(l, i, 'touch')}
              {input(l, i, 'lbrPct', { onBlur: () => onLbrPctBlur(l) })}
              {extendedBody(l, i)}
              <td className="num">{num(c.fine)}</td>
              <td className="num">{num(c.net)}</td>
              <td>
                <button type="button" className="danger" onClick={() => onRemove(i)}>
                  x
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * TR_SALE.cs:10440, :10482: leaving Gross or Ls Wt sets Net Wt = Gross - Ls Wt ("0.000"). Answers the new Net Wt for an
 * edit of `key`, or undefined when the edit does not touch it.
 */
export function derivedNetWt(
  row: { grossWt: string; lessWt: string },
  key: string,
): string | undefined {
  if (key !== 'grossWt' && key !== 'lessWt') return undefined;
  if (String(row.grossWt ?? '').trim() === '') return undefined;
  const net = Number(row.grossWt || 0) - Number(row.lessWt || 0);
  return Number.isFinite(net) ? String(round(net, 3)) : undefined;
}
