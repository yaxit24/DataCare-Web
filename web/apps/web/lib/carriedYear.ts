/**
 * B326: the server names, on the reply to a voucher save, change or delete, the year this year's balances were already
 * carried to (X-Year-Carried, apps/api modules/ops/carriedYear.ts). lib/api.ts passes it on and the page frame shows it,
 * so every voucher screen says it in the same words.
 */
const YEAR_CARRIED = 'datacare:year-carried';
export const YEAR_CARRIED_HEADER = 'x-year-carried';

export function notifyYearCarried(year: string | null): void {
  if (year && typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(YEAR_CARRIED, { detail: year }));
}

/** Subscribe to the signal; returns the unsubscribe function. */
export function onYearCarried(listener: (year: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const heard = (event: Event) => listener(String((event as CustomEvent).detail));
  window.addEventListener(YEAR_CARRIED, heard);
  return () => window.removeEventListener(YEAR_CARRIED, heard);
}
