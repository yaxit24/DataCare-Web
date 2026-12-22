'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { useUpperCaseTyping } from '../../../../lib/upperCaseTyping';

const sum = (figures: readonly number[]): string => figures.map((f) => f.toFixed(3)).join('|');

/**
 * SAL-658, TR_SALE_KeyDown (TR_SALE.cs:16241-16243): Esc outside the grids and the totals closes the form when its figures
 * are those the bill opened with (OldValTot, NewValTot), 0 on a new one. With SAL-457's capitals: both are the form's own
 * key handling (KeyPreview), on the same element.
 */
export function useSaleEscape({
  figures,
  voucher,
  close,
}: {
  figures: readonly number[];
  /** What tells one opened bill from another; blank for a new one. */
  voucher: string;
  close: () => void;
}) {
  const now = sum(figures.filter((f) => f !== 0));
  const [opened, setOpened] = useState({ voucher: '', figures: '' });
  const latest = useRef(now);
  latest.current = now;
  useLayoutEffect(() => {
    setOpened({ voucher, figures: voucher ? latest.current : '' });
  }, [voucher]);
  const onKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.getAttribute('aria-expanded') === 'true') return;
    if (document.querySelector('[role="dialog"], [data-lookup-open]')) return;
    if (opened.voucher !== voucher || opened.figures !== now) return;
    event.preventDefault();
    close();
  };
  const ref = useScreenEscape<HTMLDivElement>(onKeyDown);
  useUpperCaseTyping(ref);
  return { ref, onKeyDown };
}
