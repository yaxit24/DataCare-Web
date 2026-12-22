'use client';
import { useEffect, type RefObject } from 'react';

/** What a typed text becomes: its letters in capitals; text of another length (ß) stays. */
export const typedCapitals = (value: string): string => {
  const upper = value.toUpperCase();
  return upper.length === value.length ? upper : value;
};

/**
 * SAL-457, TR_SALE_KeyPress (TR_SALE.cs:14703-14714, KeyPreview): a letter typed in any box of the form is a capital. The
 * box is changed before React reads it, so the screen's own handlers see capitals only. Pasted, filled and stored text
 * stays as it is, as on the desktop.
 */
export function useUpperCaseTyping(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const form = root.current;
    if (!form) return;
    const onInput = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLInputElement) || (event as InputEvent).inputType !== 'insertText')
        return;
      if (!['text', 'search', ''].includes(box.type)) return;
      const next = typedCapitals(box.value);
      if (next === box.value) return;
      const caret = [box.selectionStart, box.selectionEnd] as const;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, next);
      box.setSelectionRange(...caret);
    };
    form.addEventListener('input', onInput, true);
    return () => form.removeEventListener('input', onInput, true);
  }, [root]);
}
