'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The saved voucher's note and print, opened over the form after a save, as the desktop's print window opens over the
 * form (TR_SALE.cs:16263-16264; TR_WH_SALE.cs:13427, :13438-13439 of the NextDm build). It sits above the action bar
 * (`.desk-form .panel.desk-saved` in globals.css), so the form keeps its size and never scrolls; Close takes it away, and
 * so does the first thing typed in the form: the next voucher is not entered behind it (B443).
 * U02 (Sales, #506), U281 (Wh Sales, Rate Cut, Wh Quotation).
 */
export function SavedOverForm({
  testId,
  onClose,
  wide = false,
  children,
}: {
  testId: string;
  onClose: () => void;
  /** As wide as the work area: a print is a whole page (B446). */
  wide?: boolean;
  children: ReactNode;
}) {
  const note = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onInput = (event: Event) => {
      const form = note.current?.closest('.desk-form');
      const at = event.target as Element;
      // Not the Print Menu that opens over the form, nor the note itself.
      if (!form?.contains(at) || at.closest('[role="dialog"], dialog, .desk-saved')) return;
      close.current();
    };
    document.addEventListener('input', onInput);
    return () => document.removeEventListener('input', onInput);
  }, []);
  return (
    <div
      ref={note}
      className="panel desk-saved"
      data-testid={testId}
      style={wide ? { width: 'calc(100vw - 262px)' } : undefined}
    >
      {children}
      <div className="toolbar">
        <span className="spacer" />
        <button type="button" className="ghost" data-testid={`${testId}-close`} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
