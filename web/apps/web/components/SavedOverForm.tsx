'use client';
import type { ReactNode } from 'react';

/**
 * The saved voucher's note and print, opened over the form after a save, as the desktop's print window opens over the
 * form (TR_SALE.cs:16263-16264; TR_WH_SALE.cs:13427, :13438-13439 of the NextDm build). It sits above the action bar
 * (`.desk-form .panel.desk-saved` in globals.css), so the form keeps its size and never scrolls; Close takes it away.
 * U02 (Sales, #506), U281 (Wh Sales, Rate Cut, Wh Quotation).
 */
export function SavedOverForm({
  testId,
  onClose,
  children,
}: {
  testId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="panel desk-saved" data-testid={testId}>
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
