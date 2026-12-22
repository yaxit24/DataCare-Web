'use client';
import { useRef, type KeyboardEvent } from 'react';
import { LookupPicker, type LookupRow } from './LookupPicker';
import {
  recalcSaleStone,
  SALE_STONE_CELLS,
  saleStoneItem,
  type SaleStone,
  type SaleStoneCell,
} from '../lib/saleStones';

/**
 * U209: the stone sub-grid under the Sales item grid (TR_SALE.cs MSG_IDTL, :8003-8556) for the item row the cursor is
 * on. Gross Wt Enter opens it on its last (blank) row's ItCode (:13104-13112); Enter walks ItCode, ItName, Pcs, Weight,
 * Con%, P/W, Rate, ItAmt, NetAmt; NetAmt Enter opens the next row (:8341-8358); a blank ItCode Enter leaves the grid for
 * the item row's Net Wt (:8243-8251). Each change re-derives the row (CommPassTotal_Idtl, lib/saleStones.ts).
 */
const EDITABLE = 'input:not([readonly]):not([disabled])';
const cellControl = (root: HTMLElement | null, row: number, key: string) =>
  root
    ?.querySelector<HTMLElement>(`[data-stone-row="${row}"][data-stone-cell="${key}"]`)
    ?.querySelector<HTMLInputElement>(EDITABLE) ?? null;

export function focusSaleStoneCell(
  row: number,
  key: SaleStoneCell = 'IT_CODE',
  testId = 'sales-stone-grid',
): boolean {
  const el = cellControl(document.querySelector(`[data-testid="${testId}"]`), row, key);
  if (!el) return false;
  el.focus();
  el.select();
  return true;
}

const NUMERIC = new Set<string>([
  'IT_PCS',
  'IT_GWT',
  'IT_CON_PRC',
  'IT_RATE',
  'IT_AMT',
  'IT_NET_AMT',
]);
const shown = (v: unknown) => (v == null ? '' : String(v));

export function SaleStoneGrid({
  line,
  stones,
  onChange,
  onExit,
  testId = 'sales-stone-grid',
  recalc = recalcSaleStone,
  label = `Stones line ${line}`,
}: {
  /** The item row's number (1-based), shown in the caption. */
  line: number;
  stones: readonly SaleStone[];
  onChange: (stones: SaleStone[]) => void;
  /** A blank ItCode Enter: back to the item row's Net Wt. */
  onExit: () => void;
  /** Another form's grid on the same columns: its own test id, row arithmetic and name. */
  testId?: string;
  /** `entered` is the row as it was when the cursor came to its cell. */
  recalc?: (row: SaleStone, entered?: SaleStone) => SaleStone;
  label?: string;
}) {
  const rows: SaleStone[] = [...stones, {}];
  const entered = useRef<SaleStone>({});
  const edit = (i: number, next: SaleStone) => {
    const list = [...stones];
    list[i] = recalc(next, entered.current);
    onChange(list);
  };
  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const at = (event.target as HTMLElement).closest<HTMLElement>('[data-stone-row]');
    if (!at) return;
    const row = Number(at.dataset.stoneRow);
    const key = String(at.dataset.stoneCell);
    event.preventDefault();
    if (key === 'IT_CODE' && !String(rows[row]?.IT_CODE ?? '').trim()) {
      onExit();
      return;
    }
    const order = SALE_STONE_CELLS.map((c) => c.key as string);
    const at2 = order.indexOf(key);
    const root = event.currentTarget as HTMLElement;
    if (at2 < order.length - 1) {
      const el = cellControl(root, row, order[at2 + 1] as string);
      el?.focus();
      el?.select();
      return;
    }
    // NetAmt: the next row's ItCode (a new row after the last, which the blank trailing row already is).
    const next = row + 1;
    window.requestAnimationFrame(() => {
      const el = cellControl(root, next, 'IT_CODE');
      el?.focus();
      el?.select();
    });
  };
  return (
    <div className="panel" style={{ padding: 6 }}>
      <table className="grid" aria-label={label}>
        <thead>
          <tr>
            <th>Sr</th>
            {SALE_STONE_CELLS.map((c) => (
              <th key={c.key} className={NUMERIC.has(c.key) ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody data-testid={testId} onKeyDown={handleKey}>
          {rows.map((s, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {SALE_STONE_CELLS.map((c) => (
                <td
                  key={c.key}
                  data-stone-row={i}
                  data-stone-cell={c.key}
                  onFocusCapture={() => {
                    entered.current = s;
                  }}
                  className={NUMERIC.has(c.key) ? 'num' : undefined}
                >
                  {c.key === 'IT_CODE' ? (
                    <LookupPicker
                      entity="items"
                      ariaLabel={`Stone ItCode ${i + 1}`}
                      value={shown(s.IT_CODE)}
                      onChange={(v) => {
                        if (v !== shown(s.IT_CODE)) edit(i, { ...s, IT_CODE: v });
                      }}
                      onPick={(r: LookupRow) => {
                        // The desktop's current row is its grid's last (MSG_IDTL.Rows - 1, :8270); here the row being typed is the last
                        // stone row or the blank one under it.
                        edit(i, saleStoneItem(s, r, i >= stones.length - 1));
                        window.requestAnimationFrame(() => {
                          const root = document.querySelector<HTMLElement>(
                            `[data-testid="${testId}"]`,
                          );
                          const el = cellControl(root, i, 'IT_NAME');
                          el?.focus();
                          el?.select();
                        });
                      }}
                      advanceOnPick={false}
                      resolveTypedCode
                      style={{ width: 70 }}
                    />
                  ) : (
                    <input
                      aria-label={`Stone ${c.label} ${i + 1}`}
                      value={shown(s[c.key])}
                      maxLength={c.key === 'IT_RATE_TYPE' ? 1 : undefined}
                      style={{
                        width: c.key === 'IT_NAME' ? 140 : c.key === 'IT_RATE_TYPE' ? 30 : 70,
                        textAlign: NUMERIC.has(c.key) ? 'right' : undefined,
                      }}
                      onChange={(e) =>
                        edit(i, {
                          ...s,
                          [c.key]:
                            c.key === 'IT_RATE_TYPE'
                              ? e.target.value.toUpperCase()
                              : e.target.value,
                        })
                      }
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
