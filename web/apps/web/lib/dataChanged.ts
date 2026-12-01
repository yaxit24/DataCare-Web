/**
 * U30: a signal that the server's data changed. lib/api.ts sends it after every successful write request, so a
 * read-only display that belongs to no form (the party balance banner) reads again after the screen saves. Before it,
 * the banner kept the balance it read when the party was chosen: the sale was saved, the ledger said 0.20 Cr, the
 * banner still said ₹0.
 */
export const DATA_CHANGED = 'datacare:data-changed';

export function notifyDataChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED));
}

/** Subscribe to the signal; returns the unsubscribe function. */
export function onDataChanged(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(DATA_CHANGED, listener);
  return () => window.removeEventListener(DATA_CHANGED, listener);
}
