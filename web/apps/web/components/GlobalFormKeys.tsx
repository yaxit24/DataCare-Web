'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { desktopGlobalFormKeyActions, useFormKeys } from './FormKeys';
import { findMnemonicButton, voucherMnemonicOf } from '../lib/voucherMnemonics';
import { documentLinkFrom, openDocument } from '../lib/openDocument';
import { focusIsFree, pickInitialFocus } from '../lib/initialFocus';
import { useShellMessage } from './ShellMessage';

/**
 * Installs the desktop MDI shell's global accelerators on every authenticated page.
 *
 * The desktop binds these in `MDI_FORM.cs` — the shell, not the individual forms — so F2/F3/F4/F5/F7/F8/
 * F9/F11/F12 and the Ctrl chords work from anywhere in the application. The web previously mounted
 * `FormKeyHints` on 13 transaction pages only, so on the other ~87 pages (including the dashboard, every
 * master and every report) NONE of the accelerators existed. Mounting here restores the desktop's actual
 * scope.
 *
 * This component renders nothing: the visible hint bar stays a per-page concern, while the key bindings
 * themselves are global exactly as the desktop has them.
 */
export function GlobalFormKeys() {
  const router = useRouter();
  const pathname = usePathname();
  useFormKeys(desktopGlobalFormKeyActions((href) => router.push(href)));
  // U100: a save refusal drawn below the fold is shown at the top of the work area (the desktop's MsgBox).
  useShellMessage();
  // The action-bar mnemonics (G171, U04): Alt+P/S/C/D/X press the screen's Print, Save, Cancel, Delete and Exit
  // button (`&Print &Save &Cancel &Delete E&xit`, TR_SALE.cs:4877-4936) from any field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = voucherMnemonicOf(event);
      if (!action) return;
      const button = findMnemonicButton(document, action);
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      button.click();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
  // U03: a voucher form opens with the cursor in Voucher No (TR_SALE.cs:13989). Screens render their boxes after
  // their data loads, so watch the page briefly and stop as soon as the operator holds the focus.
  useEffect(() => {
    const content = document.querySelector('main.content');
    if (!content) return;
    const place = (): boolean => {
      if (!focusIsFree(document.activeElement)) return true;
      const target = pickInitialFocus((selector) =>
        Array.from(content.querySelectorAll<HTMLInputElement>(selector)),
      );
      if (!target) return false;
      target.focus();
      target.select?.();
      return true;
    };
    if (place()) return;
    const observer = new MutationObserver(() => {
      if (place()) observer.disconnect();
    });
    observer.observe(content, { childList: true, subtree: true });
    const stop = setTimeout(() => observer.disconnect(), 4000);
    return () => {
      observer.disconnect();
      clearTimeout(stop);
    };
  }, [pathname]);
  // G180: a new-tab document link (Print, CSV, PDF) refreshes the session before the tab loads the document.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const href = documentLinkFrom(event);
      if (!href) return;
      event.preventDefault();
      openDocument(href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}
