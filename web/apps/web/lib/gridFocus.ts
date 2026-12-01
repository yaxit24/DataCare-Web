/**
 * Grid focus helpers the Contra and Fine Jv screens share. Both are the desktop's TR_CONTRA form: its cursor moves from
 * cell to cell (TR_CONTRA.cs:2032-2075), and the account balance label follows the row the cursor is in
 * (TR_CONTRA.cs:1975-2025).
 *
 * The document and the timer are parameters whose defaults are the browser's, read when called, so importing this during
 * server rendering touches neither, and a test can pass small fakes.
 */

/** What `focusLabel` needs of a document: find an element and focus it. */
export interface FocusTarget {
  querySelector(selector: string): { focus(): void } | null;
}

const browserDocument: FocusTarget = {
  querySelector: (selector) => document.querySelector<HTMLElement>(selector),
};

/** The grid row (0-based) a focused control sits in, for the balance label. */
export function rowOfFocus(target: EventTarget, set: (row: number) => void) {
  const tr = (target as HTMLElement).closest('tr');
  const body = tr?.parentElement;
  if (tr && body) set(Array.prototype.indexOf.call(body.children, tr));
}

/** Move the focus to the control with this aria-label, when it is there. */
export const focusLabel = (label: string, doc: FocusTarget = browserDocument) =>
  doc.querySelector(`[aria-label="${label}"]`)?.focus();

/** Focus a control once the render that created it has been committed. */
export const focusLater = (
  label: string,
  doc: FocusTarget = browserDocument,
  later: (callback: () => void) => unknown = (callback) => window.setTimeout(callback, 0),
) => later(() => focusLabel(label, doc));
