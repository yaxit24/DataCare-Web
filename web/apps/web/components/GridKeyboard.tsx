'use client';

import { type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { focusableElements } from './focus';

export type GridKeyAction =
  | { type: 'move'; row: number; column: number }
  | { type: 'append'; row: number; column: 0 }
  | { type: 'remove'; row: number }
  | { type: 'escape' }
  | { type: 'none' };

export interface GridKeyContext {
  key: string;
  row: number;
  column: number;
  rowCount: number;
  columnCount: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  atHorizontalStart?: boolean;
  atHorizontalEnd?: boolean;
}

/** Pure decision table retained as executable evidence for the shared grid key contract. */
export function resolveGridKey(context: GridKeyContext): GridKeyAction {
  if (
    context.defaultPrevented ||
    context.altKey ||
    context.shiftKey ||
    context.rowCount < 1 ||
    context.columnCount < 1
  ) {
    return { type: 'none' };
  }

  const command = context.ctrlKey || context.metaKey;
  if (command) {
    if (context.key.toLowerCase() === 'd') return { type: 'remove', row: context.row };
    // Ctrl/Cmd+Enter belongs to the enclosing form; Ctrl/Cmd+V remains native paste.
    return { type: 'none' };
  }

  if (context.key === 'Escape') return { type: 'escape' };
  if (context.key === 'ArrowUp' && context.row > 0) {
    return { type: 'move', row: context.row - 1, column: context.column };
  }
  if (context.key === 'ArrowDown' && context.row < context.rowCount - 1) {
    return { type: 'move', row: context.row + 1, column: context.column };
  }
  if (context.key === 'ArrowLeft' && context.atHorizontalStart && context.column > 0) {
    return { type: 'move', row: context.row, column: context.column - 1 };
  }
  if (
    context.key === 'ArrowRight' &&
    context.atHorizontalEnd &&
    context.column < context.columnCount - 1
  ) {
    return { type: 'move', row: context.row, column: context.column + 1 };
  }
  if (context.key !== 'Enter') return { type: 'none' };
  if (context.column < context.columnCount - 1) {
    return { type: 'move', row: context.row, column: context.column + 1 };
  }
  if (context.row < context.rowCount - 1) {
    return { type: 'move', row: context.row + 1, column: 0 };
  }
  return { type: 'append', row: context.row + 1, column: 0 };
}

function horizontalBoundaries(target: HTMLElement): { start: boolean; end: boolean } {
  if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) {
    return { start: true, end: true };
  }
  const start = target.selectionStart;
  const end = target.selectionEnd;
  if (start == null || end == null) return { start: true, end: true };
  return { start: start === 0 && end === 0, end: start === target.value.length && end === start };
}

/**
 * Locate the row/column of the cell containing `target`.
 *
 * Explicit `data-grid-row` / `data-grid-column` attributes win when present, because a page may
 * deliberately number its grid differently from the DOM (hidden columns, extended-mode toggles).
 *
 * When they are absent we DERIVE the position from the table geometry. That fallback is why the
 * shared keyboard contract can reach every voucher screen: it was mounted on only 15 of 66
 * transaction pages, and the barrier was never the hook — it was that adopting it meant hand-adding
 * two attributes to every cell of every grid. Deriving position makes adoption a five-line change
 * per page, which is the difference between a contract that spreads and one that does not.
 */
function locateCell(
  container: HTMLElement,
  target: HTMLElement,
): { row: number; column: number; explicit: boolean } | null {
  const tagged = target.closest<HTMLElement>('[data-grid-row][data-grid-column]');
  if (tagged && container.contains(tagged)) {
    const row = Number(tagged.dataset.gridRow);
    const column = Number(tagged.dataset.gridColumn);
    if (Number.isInteger(row) && Number.isInteger(column)) return { row, column, explicit: true };
  }
  const td = target.closest<HTMLTableCellElement>('td');
  const tr = td?.closest<HTMLTableRowElement>('tr');
  if (!td || !tr || !container.contains(tr)) return null;
  // Row index within the body only: a header row must not shift every data row by one.
  const body = tr.closest<HTMLElement>('tbody') ?? container;
  const rows = Array.from(body.querySelectorAll<HTMLTableRowElement>(':scope > tr'));
  const row = rows.indexOf(tr);
  const column = Array.from(tr.children).indexOf(td);
  if (row < 0 || column < 0) return null;
  return { row, column, explicit: false };
}

/** Focus a cell addressed by derived DOM position rather than explicit attributes. */
function focusPositionalCell(container: HTMLElement, row: number, column: number): boolean {
  const body = container.querySelector<HTMLElement>('tbody') ?? container;
  const tr = Array.from(body.querySelectorAll<HTMLTableRowElement>(':scope > tr'))[row];
  const td = tr ? (tr.children[column] as HTMLElement | undefined) : undefined;
  const focusTarget = td ? focusableElements(td)[0] : undefined;
  if (!focusTarget) return false;
  focusTarget.focus();
  if (focusTarget instanceof HTMLInputElement || focusTarget instanceof HTMLTextAreaElement)
    focusTarget.select();
  return true;
}

function focusGridCell(container: HTMLElement, row: number, column: number): boolean {
  const cell = container.querySelector<HTMLElement>(
    `[data-grid-row="${row}"][data-grid-column="${column}"]`,
  );
  const target = cell ? focusableElements(cell)[0] : undefined;
  if (target) {
    target.focus();
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
      target.select();
    return true;
  }
  return focusPositionalCell(container, row, column);
}

/** A control the operator can type into or choose from — never a button, a read-only or a disabled field. */
const EDITABLE_CONTROL =
  'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([disabled]):not([readonly]),' +
  'select:not([disabled]),textarea:not([disabled]):not([readonly])';

function gridCellElement(container: HTMLElement, row: number, column: number): HTMLElement | null {
  const tagged = container.querySelector<HTMLElement>(
    `[data-grid-row="${row}"][data-grid-column="${column}"]`,
  );
  if (tagged) return tagged;
  const body = container.querySelector<HTMLElement>('tbody') ?? container;
  const tr = Array.from(body.querySelectorAll<HTMLTableRowElement>(':scope > tr'))[row];
  return tr ? ((tr.children[column] as HTMLElement | undefined) ?? null) : null;
}

/** Focus the first editable control of a cell; false when the cell holds only text or buttons. */
function focusEditableCell(container: HTMLElement, row: number, column: number): boolean {
  const control = gridCellElement(container, row, column)?.querySelector<HTMLElement>(
    EDITABLE_CONTROL,
  );
  if (!control) return false;
  control.focus();
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)
    control.select();
  return true;
}

/**
 * G96: Enter walks to the next EDITABLE cell, as the desktop grid does (`TR_KR_ISU.cs:3220`
 * `TEXT_ENTRY_KeyDown`, the pattern of `TR_SALE.cs:12250-12320`): computed cells (Fine, Amount) and the row's
 * delete button are skipped, and Enter after the last editable cell of the last row adds a row. Before this,
 * Enter stopped in front of the first read-only cell, or landed on the delete button where a second Enter
 * removed the line.
 */
export type EnterWalkPlan =
  { type: 'focus'; row: number; column: number } | { type: 'append'; row: number };

/**
 * The pure decision behind `walkEnter`: from the first cell to examine, the next cell with an editable control, or
 * an append when the walk runs off the last row. A cell with no control is stepped over, as the desktop's
 * `MSG_PR_EnterCell` steps over a zero-width column (`TR_KR_ISU.cs:3743` `while (mSG[mSG.Col] == 0)`); the guard
 * bounds the walk the way its ten-step limit does (`TR_KR_ISU.cs:3757`).
 */
export function planEnterWalk(
  isEditable: (column: number, row: number) => boolean,
  from: { row: number; column: number },
  rowCount: number,
  columnCount: number,
): EnterWalkPlan {
  let { row, column } = from;
  for (let guard = 0; guard < rowCount * Math.max(columnCount, 1) + 1; guard++) {
    if (column >= columnCount) {
      row += 1;
      column = 0;
    }
    if (row >= rowCount) return { type: 'append', row };
    if (isEditable(column, row)) return { type: 'focus', row, column };
    column += 1;
  }
  return { type: 'append', row: rowCount };
}

function walkEnter(
  container: HTMLElement,
  from: { row: number; column: number },
  rowCount: number,
  columnCount: number,
  onAppendRow: () => void,
): void {
  const plan = planEnterWalk(
    (column, row) =>
      !!gridCellElement(container, row, column)?.querySelector<HTMLElement>(EDITABLE_CONTROL),
    from,
    rowCount,
    columnCount,
  );
  if (plan.type === 'append') {
    onAppendRow();
    focusAfterRender(container, plan.row, 0, true);
    return;
  }
  focusEditableCell(container, plan.row, plan.column);
}

function focusAfterRender(
  container: HTMLElement,
  row: number,
  column: number,
  /** A new row whose first cell takes no cursor (its serial number): the first cell that does. */
  orNext = false,
): void {
  const place = (): boolean => {
    if (focusGridCell(container, row, column)) return true;
    for (let next = column + 1; orNext && next < column + 6; next++)
      if (focusEditableCell(container, row, next)) return true;
    return false;
  };
  // Row removal shrinks an existing grid, so the target cell is usually already mounted: focus it
  // synchronously and leave no pending retry that could later fight a deliberate focus move.
  if (place()) return;
  // Row append only mounts after React commits, and one frame is not always enough once a page
  // carries extra state (e.g. a loaded voucher). Retry across a few frames, but only while focus
  // remains on the element that requested the append. A deliberate move within or outside the grid
  // must cancel the retry so it cannot steal focus back.
  const origin = document.activeElement;
  let attempts = 0;
  const attempt = (): void => {
    const active = document.activeElement;
    if (active != null && active !== document.body && active !== origin) return;
    if (place()) return;
    if (attempts++ >= 10) return;
    window.requestAnimationFrame(attempt);
  };
  window.requestAnimationFrame(attempt);
}

export interface GridKeyboardOptions {
  rowCount: number;
  /** Optional: when 0 or omitted, the row's own cell count is used (positional grids). */
  columnCount?: number;
  onAppendRow: () => void;
  onRemoveRow: (row: number) => boolean | void;
  onEscape: () => void;
}

export function useGridKeyboard(options: GridKeyboardOptions) {
  return (event: ReactKeyboardEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement | null;
    if (!target || event.defaultPrevented) return;
    const located = locateCell(event.currentTarget, target);
    if (!located) return;

    const { row, column } = located;
    const boundary = horizontalBoundaries(target);
    const action = resolveGridKey({
      key: event.key,
      row,
      column,
      rowCount: options.rowCount,
      // A page that does not declare a column count can still navigate: the row's own cell count
      // is the truth for a positionally-addressed grid.
      columnCount:
        (options.columnCount ?? 0) > 0
          ? (options.columnCount as number)
          : (target.closest('tr')?.children.length ?? 0),
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      defaultPrevented: event.defaultPrevented,
      atHorizontalStart: boundary.start,
      atHorizontalEnd: boundary.end,
    });

    if (action.type === 'none') return;
    event.preventDefault();
    const container = event.currentTarget;
    const columns =
      (options.columnCount ?? 0) > 0
        ? (options.columnCount as number)
        : (target.closest('tr')?.children.length ?? 0);
    if (event.key === 'Enter' && (action.type === 'move' || action.type === 'append')) {
      walkEnter(
        container,
        { row, column: column + 1 },
        options.rowCount,
        columns,
        options.onAppendRow,
      );
    } else if (action.type === 'move') {
      focusGridCell(container, action.row, action.column);
    } else if (action.type === 'append') {
      options.onAppendRow();
      focusAfterRender(container, action.row, action.column);
    } else if (action.type === 'remove') {
      if (options.onRemoveRow(action.row) !== false) {
        focusAfterRender(
          container,
          Math.min(action.row, Math.max(0, options.rowCount - 2)),
          column,
        );
      }
    } else {
      options.onEscape();
    }
  };
}
