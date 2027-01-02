'use client';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { atTextEnd, atTextStart } from '../lib/gridCaret';
import { LookupPicker, type LookupRow } from './LookupPicker';
import {
  recalcSaleStone,
  saleStoneCells,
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
  'IT_LBR_RATE',
  'IT_LBR_AMT',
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
  onEscape,
  hidden,
  caption,
}: {
  /** The item row's number (1-based), shown in the caption. */
  line: number;
  stones: readonly SaleStone[];
  /**
   * Gives the change, not the rows: an item looked up over the network may answer after the operator went to another item
   * row, and then it still belongs to the row it was typed in, as that row stands by then.
   */
  onChange: (change: (now: readonly SaleStone[]) => SaleStone[]) => void;
  /** A blank ItCode Enter: back to the item row's Net Wt. */
  onExit: () => void;
  /** Another form's grid on the same columns: its own test id, row arithmetic and name. */
  testId?: string;
  /** `entered` is the row as it was when the cursor came to its cell. */
  recalc?: (row: SaleStone, entered?: SaleStone) => SaleStone;
  label?: string;
  /**
   * The Sales form's own keys and lengths (SAL-113 to 115, SAL-655): Esc goes back to the item row (TR_SALE.cs:16227-16233),
   * Ctrl+D removes the row (:8125-8150), the arrows move the cell (:8156-8189).
   */
  onEscape?: () => void;
  /** SAL-105: the company's hidden 'TAG_IDTL' columns; without it the labour cells stay away. */
  hidden?: ReadonlySet<string>;
  /** A line over the grid that says what it is for. */
  caption?: ReactNode;
}) {
  const cells = saleStoneCells(hidden);
  const rows: SaleStone[] = [...stones, {}];
  const entered = useRef<SaleStone>({});
  const body = useRef<HTMLTableSectionElement>(null);
  const shownLine = useRef(line);
  shownLine.current = line;
  const edit = (i: number, patch: SaleStone) => {
    const before = entered.current;
    onChange((now) => {
      const list = [...now];
      list[i] = recalc({ ...now[i], ...patch }, before);
      return list;
    });
  };
  /** True when the key was one of the Sales form's own. */
  const formKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-stone-row]');
    if (!onEscape || !at || event.defaultPrevented || event.altKey || event.metaKey) return false;
    if (event.shiftKey || target.closest('[role="dialog"]')) return false;
    if (target.getAttribute('aria-expanded') === 'true') return false; // its open list owns the keys
    const row = Number(at.dataset.stoneRow);
    const take = () => {
      event.preventDefault();
      event.stopPropagation();
      return true;
    };
    if (event.ctrlKey) {
      if (event.key.toLowerCase() !== 'd') return false;
      take();
      if (row < stones.length && window.confirm('This Row Record will Removed permantley ?')) {
        onChange((now) => now.filter((_, i) => i !== row));
        window.alert('Record is Deleted....');
      }
      return true;
    }
    if (event.key === 'Escape') {
      onEscape();
      return take();
    }
    const order = cells.map((c) => c.key as string);
    const column = order.indexOf(String(at.dataset.stoneCell));
    const move = (toRow: number, toColumn: number) => {
      const el = cellControl(event.currentTarget, toRow, order[toColumn] ?? '');
      el?.focus();
      el?.select();
      return take();
    };
    if (event.key === 'ArrowLeft' && atTextStart(target)) return move(row, column - 1);
    if (event.key === 'ArrowRight' && atTextEnd(target)) return move(row, column + 1);
    if (event.key === 'ArrowUp') return move(row - 1, column);
    if (event.key === 'ArrowDown') return move(row + 1, column);
    return false;
  };
  /** MSG_IDTL_EnterCell (TR_SALE.cs:8379-8431): the code 5, the name 50, Pcs 6, P/W 1, every other figure 10. */
  const maxLength = (key: string): number | undefined => {
    if (key === 'IT_RATE_TYPE') return 1;
    if (!onEscape) return undefined;
    return key === 'IT_NAME' ? 50 : key === 'IT_PCS' ? 6 : 10;
  };
  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    if (formKey(event)) return;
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
    const order = cells.map((c) => c.key as string);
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
    <div className="panel" style={{ padding: caption ? '1px 6px 2px' : 6 }}>
      {caption}
      <table className="grid" aria-label={label}>
        <thead>
          <tr>
            <th>Sr</th>
            {cells.map((c) => (
              <th key={c.key} className={NUMERIC.has(c.key) ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body} data-testid={testId} onKeyDown={handleKey}>
          {rows.map((s, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {cells.map((c) => (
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
                      maxLength={onEscape ? 5 : undefined}
                      onChange={(v) => {
                        if (v !== shown(s.IT_CODE)) edit(i, { IT_CODE: v });
                      }}
                      onPick={(r: LookupRow) => {
                        // The desktop's current row is its grid's last (MSG_IDTL.Rows - 1, :8270); here the row being typed is the last
                        // stone row or the blank one under it.
                        onChange((now) => {
                          if (i > now.length) return [...now]; // its row was taken away meanwhile
                          const row = now[i] ?? {};
                          const list = [...now];
                          list[i] = recalc(saleStoneItem(row, r, i >= now.length - 1), row);
                          return list;
                        });
                        window.requestAnimationFrame(() => {
                          // An answer after the cursor went anywhere else leaves it there.
                          const root = body.current;
                          const code = root?.querySelector(
                            `[data-stone-row="${i}"][data-stone-cell="IT_CODE"]`,
                          );
                          const at = document.activeElement;
                          if (shownLine.current !== line) return;
                          if (at && at !== document.body && !code?.contains(at)) return;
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
                      maxLength={maxLength(c.key)}
                      style={{
                        width: c.key === 'IT_NAME' ? 140 : c.key === 'IT_RATE_TYPE' ? 26 : 70,
                        textAlign: NUMERIC.has(c.key) ? 'right' : undefined,
                      }}
                      onChange={(e) =>
                        edit(i, {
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
