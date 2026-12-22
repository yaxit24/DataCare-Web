import { useRef, type KeyboardEvent } from 'react';
import { atTextEnd, atTextStart } from './gridCaret';

/** What a tender grid does with a key the grid itself does not decide. */
export interface RowGridActions {
  rowCount: number;
  /** The columns the cursor can stand in, left to right. */
  columns: readonly number[];
  /** Enter in a cell: false leaves the key to the cell (a lookup that resolves its code). */
  onEnter: (row: number, column: number) => boolean | void;
  onRemove?: (row: number) => void;
}

/**
 * The keys of the three small grids of the Sales totals (MSG_UPI, MSG_CRNT, MSG_ORD): the arrows move the cell
 * (TR_SALE.cs:6442-6467, :6855-6892, :7178-7203), Ctrl+D removes the row. A cell is a `td` with `gridCell(row, column)`.
 */
export function useRowGrid(name: string) {
  const root = useRef<HTMLTableElement>(null);
  const gridCell = (row: number, column: number) => ({
    'data-row-cell': `${name}-${row}-${column}`,
  });
  /** The cell must be drawn: a grid adds its row under `flushSync`, so no later move takes the cursor from the operator. */
  const focusCell = (row: number, column: number) => {
    const input = root.current?.querySelector<HTMLInputElement>(
      `[data-row-cell="${name}-${row}-${column}"] input`,
    );
    input?.focus();
    input?.select();
  };
  const onKeyDownCapture = (event: KeyboardEvent<HTMLElement>, on: RowGridActions) => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-row-cell]')?.dataset.rowCell?.split('-');
    if (!at || event.altKey || event.shiftKey || event.metaKey) return;
    if (target.closest('[role="dialog"]')) return;
    const [row, column] = at.slice(-2).map(Number) as [number, number];
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.ctrlKey) {
      if (event.key.toLowerCase() !== 'd' || !on.onRemove) return;
      stop();
      return on.onRemove(row);
    }
    if (event.key === 'Enter') {
      if (on.onEnter(row, column) !== false) stop();
      return;
    }
    if (target.getAttribute('aria-expanded') === 'true') return; // its open list owns the arrows
    const step = on.columns.indexOf(column);
    const move = (toRow: number, toColumn: number | undefined) => {
      stop();
      if (toColumn !== undefined && toRow >= 0 && toRow < on.rowCount) focusCell(toRow, toColumn);
    };
    if (event.key === 'ArrowLeft' && atTextStart(target)) move(row, on.columns[step - 1]);
    else if (event.key === 'ArrowRight' && atTextEnd(target)) move(row, on.columns[step + 1]);
    else if (event.key === 'ArrowUp') move(row - 1, column);
    else if (event.key === 'ArrowDown') move(row + 1, column);
  };
  return { root, gridCell, focusCell, onKeyDownCapture };
}

/**
 * A key of the totals that opens a tender grid (TR_SALE.cs:18319-18337): the cursor goes to its last row's first cell. A
 * grid without a row gets one through its own add button, `data-add-row={name}`.
 */
export function openRowGrid(name: string): void {
  const last = () =>
    [
      ...document.querySelectorAll<HTMLInputElement>(
        `[data-row-cell^="${name}-"][data-row-cell$="-1"] input`,
      ),
    ].pop();
  if (!last()) document.querySelector<HTMLButtonElement>(`[data-add-row="${name}"]`)?.click();
  last()?.focus();
  last()?.select();
}
