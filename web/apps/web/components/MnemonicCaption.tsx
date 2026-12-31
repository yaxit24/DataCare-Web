'use client';
import { useEffect, type RefObject } from 'react';
import {
  mnemonicLetter,
  mnemonicTarget,
  parseMnemonic,
  REPORT_KEY_ATTRIBUTE,
} from '../lib/reportMnemonic';

/** A WinForms caption with its access letter underlined (`&Order Report` → <u>O</u>rder Report), U127. */
export function MnemonicCaption({ caption }: { caption: string }) {
  const { text, index } = parseMnemonic(caption);
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <u>{text[index]}</u>
      {text.slice(index + 1)}
    </>
  );
}

/** The `data-report-key` attribute of a caption, for the Alt+letter handler below. */
export function mnemonicProps(caption: string): Record<string, string> {
  const { key } = parseMnemonic(caption);
  return key ? { [REPORT_KEY_ATTRIBUTE]: key } : {};
}

/**
 * Alt+letter clicks the report button carrying that letter inside `root` (lib/reportMnemonic.ts): the first one after
 * the focused control in tab order, wrapping, without moving the focus (ContainerControl.ProcessMnemonic).
 */
export function useReportMnemonics(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const letter = mnemonicLetter(event);
      const container = root.current;
      // A screen that waits (lib/keptScreens.ts) is out of the document: its buttons take no key.
      if (!letter || !container?.isConnected || event.defaultPrevented) return;
      const buttons = Array.from(
        container.querySelectorAll<HTMLButtonElement>(`button[${REPORT_KEY_ATTRIBUTE}]`),
      );
      const target = mnemonicTarget(buttons, letter, document.activeElement);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      target.click();
    };
    // Capture: the shell's own Alt handler (voucher bar) must not press another screen's button first.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [root]);
}
