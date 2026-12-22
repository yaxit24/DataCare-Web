'use client';
import { useEffect, useRef } from 'react';
import { PINNED_ATTRIBUTE } from '../../../../components/ShellMessage';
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
  // An opened bill's figures settle over a few draws (its tax, its accounts); they are the bill's own until the operator
  // acts in the form.
  const opened = useRef({ voucher: '', figures: '' });
  const untouched = useRef(false);
  /** A refusal pinned over the form when the key came (components/ShellMessage): Esc is its answer, as on a MsgBox. */
  const refusal = useRef(false);
  if (opened.current.voucher !== voucher) {
    opened.current = { voucher, figures: '' };
    untouched.current = voucher !== '';
  }
  if (untouched.current) opened.current.figures = now;
  const onKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || refusal.current) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.getAttribute('aria-expanded') === 'true') return;
    if (document.querySelector('[role="dialog"], [data-lookup-open]')) return;
    if (opened.current.figures !== now) return;
    event.preventDefault();
    close();
  };
  const ref = useScreenEscape<HTMLDivElement>(onKeyDown);
  useUpperCaseTyping(ref);
  useEffect(() => {
    const form = ref.current;
    // A key that only moves the cursor is no act; Enter may take a help's row, a chord may remove one.
    const touch = (event: Event) => {
      const key = event as KeyboardEvent;
      if (event.type !== 'keydown' || key.key === 'Enter' || key.ctrlKey) untouched.current = false;
    };
    const acts = ['input', 'pointerdown', 'keydown'] as const;
    acts.forEach((act) => form?.addEventListener(act, touch, true));
    // On the window: the message lets go at the document, before the form sees the key.
    const note = () => {
      refusal.current = !!document.querySelector(`[${PINNED_ATTRIBUTE}]`);
    };
    window.addEventListener('keydown', note, true);
    return () => {
      acts.forEach((act) => form?.removeEventListener(act, touch, true));
      window.removeEventListener('keydown', note, true);
    };
  }, [ref]);
  return { ref, onKeyDown };
}
