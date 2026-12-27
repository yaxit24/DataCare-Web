import type { LedgerSearch } from './ledgerSearch';
import type { LedgerFilters } from './types';

/**
 * U342: the desktop's Ledger form stays open under a voucher it opened, so Exit of the voucher shows the party's ledger
 * again (RP_LEDR_Activated, RP_LEDR.cs:6381-6401: `&Back1` refills DGV_DETL, `&Back` DGV_VCH) with the search still in its
 * boxes. The web leaves the page, so what it showed is kept here. It counts only for a way back through the browser's
 * history: a Ledger Report opened from the menu starts afresh.
 */
export interface LedgerReturn {
  filters: LedgerFilters;
  found: LedgerSearch;
  typed: Record<LedgerSearch['searchIn'], string>;
}

const MARK = 'datacareLedger';
let kept: { mark: number; state: LedgerReturn } | null = null;

/** The history entry of the ledger is marked: the browser gives the mark back with it, and a new visit has none. */
export function keepLedger(state: LedgerReturn): void {
  kept = { mark: Date.now(), state };
  // The browser's own replaceState: the router's renders the page again.
  History.prototype.replaceState.call(
    window.history,
    { ...(window.history.state as object | null), [MARK]: kept.mark },
    '',
  );
}

/** What the ledger showed when it opened the voucher, when this visit is the way back from it. */
export const ledgerReturn = (): LedgerReturn | null =>
  kept && (window.history.state as Record<string, unknown> | null)?.[MARK] === kept.mark
    ? kept.state
    : null;
