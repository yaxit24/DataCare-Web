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

let kept: { path: string; state: LedgerReturn } | null = null;
let cameBack = false;
let listening = false;

export function keepLedger(state: LedgerReturn): void {
  kept = { path: window.location.pathname, state };
  cameBack = false;
  if (listening) return;
  listening = true;
  // Before the router's own listener: it draws the page of a Back at once.
  window.addEventListener(
    'popstate',
    () => {
      cameBack = window.location.pathname === kept?.path;
    },
    true,
  );
}

/** What the ledger showed when it opened the voucher, when this visit is the way back from it. */
export const ledgerReturn = (): LedgerReturn | null => (cameBack && kept ? kept.state : null);

/** The page has taken it: the next visit from the menu starts afresh. */
export function ledgerReturned(): void {
  cameBack = false;
}
