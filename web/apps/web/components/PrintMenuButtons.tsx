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

/** A control of the Print Menu: a button (V, P, E) or a copy box (O, D, T); `data-print-stop` names it. */
export type PrintMenuStop = PrintMenuStart | 'O' | 'D' | 'T';

/**
 * The Tab order of MS_PRINT, by TabIndex: E&xit 0, &Print 1, &View 2, Original 3, Duplicate 4, Triplicate 5, all in
 * PanelControl1 (MS_PRINT.cs:282, :296, :309, :321, :331, :341, :349-354). Not the order on screen.
 */
export const PRINT_MENU_TAB_ORDER: readonly PrintMenuStop[] = ['E', 'P', 'V', 'O', 'D', 'T'];

/** Where Tab (or Shift+Tab, `back`) goes from `from`; it wraps, as the dialog keeps the cursor. */
export function nextPrintMenuStop(from: string | null | undefined, back: boolean): PrintMenuStop {
  const order = PRINT_MENU_TAB_ORDER;
  const at = order.indexOf(from as PrintMenuStop);
  if (at < 0) return order[back ? order.length - 1 : 0]!;
  return order[(at + (back ? -1 : 1) + order.length) % order.length]!;
}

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
      data-print-stop={id}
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
