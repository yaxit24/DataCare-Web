'use client';
import type { RefObject } from 'react';
import { companySetting, useCompanySettings } from '../lib/companySettings';

export type PrintMenuStart = 'P' | 'V' | 'E';

/**
 * The button of MS_PRINT the cursor starts on: CO_SET_NEW.PRINT_FORM_BTN, P for Print, V for View and Exit for every other
 * value (MS_PRINT.cs:398-411, :553-568). The installer and every new company have E (Ac_Image.cs:7643, MS_OPNCOMP.cs:1167),
 * so Enter after a save goes on with the next voucher instead of printing.
 */
export const printMenuStart = (value: unknown): PrintMenuStart =>
  value === 'P' || value === 'V' ? value : 'E';

export function usePrintMenuStart(): PrintMenuStart {
  return printMenuStart(companySetting(useCompanySettings(), 'PRINT_FORM_BTN'));
}

/** &View, &Print and E&xit from left to right (MS_PRINT.cs:279, :294, :310); `startRef` is the button the cursor starts on. */
export function PrintMenuButtons({
  start,
  startRef,
  onPrint,
  onView,
  onExit,
}: {
  start: PrintMenuStart;
  startRef: RefObject<HTMLButtonElement | null>;
  onPrint: () => void;
  onView: () => void;
  onExit: () => void;
}) {
  const button = (id: PrintMenuStart, label: string, accessKey: string, onClick: () => void) => (
    <button
      type="button"
      className={start === id ? 'primary' : undefined}
      ref={start === id ? startRef : undefined}
      accessKey={accessKey}
      onClick={onClick}
    >
      {label}
    </button>
  );
  return (
    <div className="toolbar">
      {button('V', 'View', 'v', onView)}
      {button('P', 'Print', 'p', onPrint)}
      {button('E', 'Exit', 'x', onExit)}
    </div>
  );
}
