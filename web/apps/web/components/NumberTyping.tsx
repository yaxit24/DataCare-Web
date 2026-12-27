'use client';

import { useEffect } from 'react';
import { isNumberBox, numberInsertion } from '../lib/numberTyping';

/** Keeps the grouping of a typed or pasted number out of every number box (lib/numberTyping.ts). */
export default function NumberTyping() {
  useEffect(() => {
    const onInsert = (event: InputEvent) => {
      const box = event.target;
      const text = event.data ?? event.dataTransfer?.getData('text/plain');
      if (!text || event.isComposing || !(box instanceof HTMLInputElement)) return;
      const clean = numberInsertion(text);
      if (clean === null || !isNumberBox(box)) return;
      event.preventDefault();
      // As typed by hand: the screen gets its change event, the selection is replaced and undo works.
      if (clean) document.execCommand('insertText', false, clean);
    };
    document.addEventListener('beforeinput', onInsert, true);
    return () => document.removeEventListener('beforeinput', onInsert, true);
  }, []);
  return null;
}
