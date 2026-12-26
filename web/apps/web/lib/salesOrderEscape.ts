'use client';
import { useEffect, useRef } from 'react';
import type { OldMetalRow } from './salesOrderOldMetal';
import type { UpiRow } from './salesOrderForm';
import { useScreenEscape, type ScreenKeyEvent } from './screenEscape';

const TOTALS = '[data-testid="sales-order-totals"]';
/** The panels that open over the grids: Esc does not close the order from inside them. */
const PANELS = '#sales-order-upi, #sales-order-old-metal';

export interface OrderEntered {
  /** The grid's totals that OldValTot and NewValTot add up. */
  totals: readonly number[];
  /** The advance, the settlement amounts and their sum. */
  money: readonly unknown[];
  upi: readonly UpiRow[];
  oldMetal: readonly OldMetalRow[];
  rows: ReadonlyArray<{ tagNo: string; itCode: string }>;
}

const figure = (value: unknown): number => Math.round((Number(value) || 0) * 1000) / 1000;
/** The rows with something in them. */
const typed = <T>(rows: readonly T[], cells: (row: T) => Array<string | number>) =>
  rows.map(cells).filter((row) => row.some(Boolean));

/** What Esc must not drop: the item lines and the money, as text that is equal when nothing changed. */
export const orderEntered = (order: OrderEntered): string =>
  JSON.stringify([
    order.totals.map(figure),
    order.money.map(figure),
    typed(order.upi, (row) => [row.upiAc.trim(), row.upiId.trim(), figure(row.amount)]),
    typed(order.oldMetal, (row) => [
      row.itCode.trim(),
      ...[row.pcs, row.grossWt, row.otherWt, row.touch, row.fine, row.rate, row.amount].map(figure),
    ]),
    typed(order.rows, (row) => [row.tagNo.trim(), row.itCode.trim()]),
  ]);

/**
 * SOR-161: Esc on the Sales Order (TR_SALE_ORD_KeyDown, TR_SALE_ORD.cs:9742-9768). In the item grid it goes to the totals
 * (the grid's own key), in the stones too; in the totals to the Employee; anywhere else it closes the form when nothing
 * changed. The desktop compares the grid's totals only and drops a typed advance; the web counts the item codes and the
 * money too (desktop-adaptations.md, beside PUR-272).
 */
export function useOrderEscape(order: OrderEntered, opened: object | undefined, close: () => void) {
  const now = orderEntered(order);
  const blank = orderEntered({
    totals: order.totals.map(() => 0),
    money: order.money.map(() => 0),
    ...{ upi: [], oldMetal: [], rows: [] },
  });
  const start = useRef(blank);
  useEffect(() => {
    start.current = opened ? now : blank;
    // The order as it was opened: `opened` is the document that was read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  const onKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey) return;
    if (document.querySelector('[role="dialog"],dialog[open],[data-lookup-open]')) return;
    const at = event.target instanceof Element ? event.target : null;
    if (at?.closest(PANELS)) return;
    const next = at?.closest(TOTALS)
      ? 'sales-header-empCode'
      : at?.closest('[id^="sales-order-stones-"]')
        ? 'sales-order-tax-code'
        : '';
    if (!next && now !== start.current) return;
    event.preventDefault();
    if (next) document.getElementById(next)?.focus();
    else close();
  };
  const ref = useScreenEscape<HTMLDivElement>(onKeyDown);
  return { ref, onKeyDown };
}
