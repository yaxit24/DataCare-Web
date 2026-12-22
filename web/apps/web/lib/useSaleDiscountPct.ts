'use client';

import { useEffect, useRef } from 'react';
import { saleDiscountFromPct } from '@datacare/core';

/**
 * Disc% writes Disc Amt (TR_SALE.cs:18958-18960): while it is not 0 every total step puts labour total x Disc% / 100 over
 * the amount, a typed one included. A reopened bill keeps its stored amount until the %, the amount or the labour changes.
 */
export function useSaleDiscountPct(
  cells: { pct: string; labourTotal: number; amount: string },
  setAmount: (value: string) => void,
) {
  const { pct, labourTotal, amount } = cells;
  const seen = useRef<string | null>('|0|');
  useEffect(() => {
    const now = `${pct}|${labourTotal}|${amount}`;
    if (seen.current === now) return;
    const first = seen.current === null;
    seen.current = now;
    if (first) return;
    const figure = saleDiscountFromPct(labourTotal, Number(pct || 0));
    const text = figure === null ? amount : String(figure || '');
    if (text === amount) return;
    seen.current = `${pct}|${labourTotal}|${text}`;
    setAmount(text);
  }, [pct, labourTotal, amount, setAmount]);
  /** Call it with the state a bill is loaded with: the next render's cells are the bill's own. */
  return {
    loaded: () => {
      seen.current = null;
    },
  };
}
