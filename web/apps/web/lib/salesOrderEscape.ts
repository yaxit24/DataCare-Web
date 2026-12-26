'use client';
import { useEffect, useRef } from 'react';
import { useScreenEscape, type ScreenKeyEvent } from './screenEscape';

const NEAR = 0.0005;
const TOTALS = '[data-testid="sales-order-totals"]';
/** The panels that open over the grids: Esc does not close the order from inside them. */
const PANELS = '#sales-order-upi, #sales-order-old-metal';

/**
 * SOR-161: Esc on the Sales Order (TR_SALE_ORD_KeyDown, TR_SALE_ORD.cs:9742-9768). In the item grid it goes to the totals
 * (the grid's own key), in the stones too; in the totals to the Employee; anywhere else it closes the form when the grid's
 * totals are those the order was opened with (OldValTot, NewValTot; 0 on a new order), else it does nothing.
 */
export function useOrderEscape(valueTotal: number, order: string, close: () => void) {
  const opened = useRef(0);
  useEffect(() => {
    opened.current = order ? valueTotal : 0;
    // The totals as the order was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);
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
    if (!next && Math.abs(valueTotal - opened.current) >= NEAR) return;
    event.preventDefault();
    if (next) document.getElementById(next)?.focus();
    else close();
  };
  const ref = useScreenEscape<HTMLDivElement>(onKeyDown);
  return { ref, onKeyDown };
}
