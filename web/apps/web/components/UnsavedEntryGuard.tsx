'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { leaveSaves } from '../lib/api';
import { onDataChanged } from '../lib/dataChanged';
import {
  clearUnsavedEntry,
  createBackGuard,
  hasUnsavedEntry,
  holdsEntry,
  isEntryBox,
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
      setWarning(false);
      back.typed(window.location.href);
    };
    // Before the router: it has nothing to do when only the copy of this address goes away.
    const moved = (event: PopStateEvent) => {
      if (back.moved(event.state)) event.stopImmediatePropagation();
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (hasUnsavedEntry()) event.preventDefault();
    };
    const saved = onDataChanged(() => {
      clearUnsavedEntry();
      setWarning(false);
    });
    document.addEventListener('input', typed, true);
    window.addEventListener('popstate', moved, true);
    window.addEventListener('beforeunload', leaving);
    return () => {
      document.removeEventListener('input', typed, true);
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
    guard.current?.left();
    leaveSaves();
    setWarning(false);
  }, [pathname, screen]);

  if (!warning) return null;
  return (
    <div className="msg err" role="alert" data-testid="unsaved-entry-warning">
      This entry is not saved. Save it, or press Back again to leave it without saving.
    </div>
  );
}
