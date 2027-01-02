'use client';
import { useEffect, useState } from 'react';
import { focusNext } from './focus';
import { installKeyQueue, type WaitSign } from '../lib/keyQueue';
import { installSelectOnFocus } from '../lib/selectOnFocus';

/**
 * Desktop-style keyboard-first data entry, installed app-wide:
 *  • Enter in a plain input or a list advances to the next visible control.
 *  • Enter on the last field falls through to native form submission.
 *  • Ctrl/Cmd+Enter submits the enclosing form from any focused control.
 *  • A box that takes the focus has its whole value selected, so the next key replaces it (U201, lib/selectOnFocus.ts).
 *  • Keys and Save wait for the look-up that Enter or the leaving of a box started (U498, lib/keyQueue.ts).
 * Controls can opt out of plain-Enter traversal with data-no-advance, and of the selection with data-keep-caret.
 */
export function KeyboardNav() {
  useEffect(() => installSelectOnFocus(), []);
  const [sign, setSign] = useState<WaitSign | null>(null);
  useEffect(() => installKeyQueue(setSign), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      const element = event.target as HTMLElement | null;
      const form = element?.closest('form');
      if (!element || !form) return;

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        (form as HTMLFormElement).requestSubmit();
        return;
      }
      // In a list the browser would submit the form on Enter, which saved a half-typed voucher.
      const field = element instanceof HTMLInputElement || element instanceof HTMLSelectElement;
      if (!field || event.altKey || event.shiftKey) return;
      const type = (element.type || 'text').toLowerCase();
      if (['submit', 'button', 'checkbox', 'radio', 'file'].includes(type)) return;
      if (element.hasAttribute('data-no-advance')) return;
      if (focusNext(element, form)) event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return sign ? (
    <div
      className={sign.alert ? 'wait-sign alert' : 'wait-sign'}
      role={sign.alert ? 'alert' : 'status'}
      data-testid="wait-sign"
      style={{ top: sign.top, left: sign.left }}
    >
      {sign.text}
    </div>
  ) : null;
}
