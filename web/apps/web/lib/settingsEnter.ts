/**
 * G349 (decided by the Mac, 1 Jan 2027): on Company / Settings, a web page of its own, Enter goes to the next box as it
 * does on every other screen of the app; it no longer submits the form. Only the Save button (a click, or Enter or
 * Space on it) and Alt+S save.
 */
export interface SettingsKey {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  /** The control the key went to (an element, or anything with a `tagName`). */
  target: unknown;
}

/** True when this key is an Enter that walks to the next box: a plain Enter in an input or a select. */
export function settingsEnterWalks(event: SettingsKey): boolean {
  if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return false;
  const tag = String((event.target as { tagName?: unknown } | null)?.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'SELECT';
}
