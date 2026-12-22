'use client';

import { useEffect, useRef } from 'react';

/**
 * TR_SALE.cs:19125-19150: the walk-in cash is the desktop's own figure, written again over a typed one; what the operator
 * had comes back when the bill is another party's.
 * A reopened sale's stored cash is grossed up by the old metal, so it comes back blank rather than restored.
 */
export function useWalkInCashSwap(
  walkInCash: { cash: number; paid: number } | null | undefined,
  loadedVersion: string,
  cells: {
    cashAmt: string;
    cashPaid: string;
    setCashAmt: (v: string) => void;
    setCashPaid: (v: string) => void;
  },
) {
  const cashBefore = useRef<{ cash: string; paid: string } | null>(null);
  const reopened = useRef(false);
  useEffect(() => {
    const fresh = reopened.current;
    reopened.current = false;
    if (walkInCash) {
      cashBefore.current ??= fresh
        ? { cash: '', paid: '' }
        : { cash: cells.cashAmt, paid: cells.cashPaid };
      cells.setCashAmt(walkInCash.cash ? String(walkInCash.cash) : '');
      cells.setCashPaid(walkInCash.paid ? String(walkInCash.paid) : '');
    } else if (cashBefore.current) {
      cells.setCashAmt(cashBefore.current.cash);
      cells.setCashPaid(cashBefore.current.paid);
      cashBefore.current = null;
    }
  }, [walkInCash?.cash, walkInCash?.paid, loadedVersion, cells.cashAmt, cells.cashPaid]); // eslint-disable-line react-hooks/exhaustive-deps
  return { cashBefore, reopened };
}
