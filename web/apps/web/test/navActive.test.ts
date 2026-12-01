import { describe, expect, it } from 'vitest';
import { activeNavHref } from '../lib/navActive';

/** U26: one sidebar entry is active; the query decides between menus that share a page (liteMenus.ts). */
const HREFS = ['/txn/receipt', '/txn/payment', '/txn/receipt?mode=BANK', '/txn/payment?mode=BANK'];

describe('activeNavHref', () => {
  it('Bank Received alone on /txn/receipt?mode=BANK', () => {
    expect(activeNavHref(HREFS, '/txn/receipt', 'mode=BANK')).toBe('/txn/receipt?mode=BANK');
  });
  it('Cash Received alone on /txn/receipt', () => {
    expect(activeNavHref(HREFS, '/txn/receipt', '')).toBe('/txn/receipt');
  });
  it('an extra parameter keeps the entry that matches', () => {
    expect(activeNavHref(HREFS, '/txn/payment', 'vch=12')).toBe('/txn/payment');
    expect(activeNavHref(HREFS, '/txn/payment', 'mode=BANK&vch=12')).toBe(
      '/txn/payment?mode=BANK',
    );
  });
  it('no entry for another page', () => {
    expect(activeNavHref(HREFS, '/txn/sales', '')).toBeNull();
  });
});
