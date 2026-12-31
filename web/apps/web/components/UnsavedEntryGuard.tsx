'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { leaveSaves } from '../lib/api';
import { onDataChanged } from '../lib/dataChanged';
import { keptScreens, waitingMenus } from '../lib/keptScreens';
import {
  clearUnsavedEntry,
  createBackGuard,
  hasUnsavedEntry,
  holdsEntry,
  isEntryBox,
  markUnsavedEntry,
} from '../lib/unsavedEntry';

/**
 * Reload, closing the tab and the browser's Back on an entry that is not saved (lib/unsavedEntry.ts). Reload and close
 * are asked by the browser itself; the first Back stays on the screen and says so in a message line.
 */
export function UnsavedEntryGuard() {
  const pathname = usePathname() ?? '';
  const search = useSearchParams()?.toString() ?? '';
  const [warning, setWarning] = useState(false);
  const path = useRef(pathname);
  const guard = useRef<ReturnType<typeof createBackGuard> | null>(null);

  useEffect(() => {
    const back = createBackGuard(
      window.history,
      () => setWarning(true),
      History.prototype.pushState.bind(window.history),
    );
    guard.current = back;
    const typed = (event: Event) => {
      if (!event.isTrusted || !holdsEntry(path.current)) return;
      if (event.target instanceof Element && !isEntryBox(event.target.getAttribute('aria-label')))
        return;
      // The Print Menu's ticks over a voucher screen are no entry.
      if (keptScreens.isShown() && !keptScreens.inShown(event.target as Node)) return;
      setWarning(false);
      back.typed(window.location.href);
    };
    // Cancel empties the form (CLEAR_DATA).
    const cancelled = (event: MouseEvent) => {
      if (!(event.target as Element | null)?.closest?.('[data-mnemonic="cancel"]')) return;
      clearUnsavedEntry();
      setWarning(false);
    };
    // Before the router: it has nothing to do when only the copy of this address goes away.
    const moved = (event: PopStateEvent) => {
      if (back.moved(event.state)) event.stopImmediatePropagation();
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (hasUnsavedEntry() || waitingMenus().length) event.preventDefault();
    };
    const saved = onDataChanged(() => {
      // A screen that can wait hears of its own Save only (lib/api.ts); a PAN stored on the way does not save the bill.
      if (!keptScreens.isShown()) clearUnsavedEntry();
      setWarning(false);
    });
    document.addEventListener('input', typed, true);
    document.addEventListener('click', cancelled);
    window.addEventListener('popstate', moved, true);
    window.addEventListener('beforeunload', leaving);
    return () => {
      document.removeEventListener('input', typed, true);
      document.removeEventListener('click', cancelled);
      window.removeEventListener('popstate', moved, true);
      window.removeEventListener('beforeunload', leaving);
      saved();
      back.dispose();
      guard.current = null;
    };
  }, []);

  // Another screen: its entry starts empty, and the unfinished Saves of the one before are over.
  const screen = `${pathname}?${search}`;
  const shown = useRef(screen);
  useEffect(() => {
    path.current = pathname;
    if (shown.current === screen) return;
    shown.current = screen;
    // The screen that was just opened may be one that waited with its entry.
    const waited = keptScreens.isShown() && hasUnsavedEntry();
    guard.current?.left();
    if (waited) markUnsavedEntry();
    leaveSaves();
    setWarning(false);
  }, [pathname, screen]);

  if (!warning) return null;
  return (
    <div className="msg err" role="alert" data-testid="unsaved-entry-warning">
      {keptScreens.isShown()
        ? 'This entry is not saved. Save it, or press Back again: it stays in its menu until you come back.'
        : 'This entry is not saved. Save it, or press Back again to leave it without saving.'}
    </div>
  );
}
