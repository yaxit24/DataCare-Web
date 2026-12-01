import { describe, expect, it } from 'vitest';
import { focusIsFree } from '../lib/initialFocus';
import { activeNavHrefs } from '../lib/navActive';
import { partyBalanceText } from '../lib/partyBalanceText';

/**
 * U112: a sidebar click leaves the focus on the menu link. The desktop opens the form with the cursor in its first box
 * (CurActCtrl = tVchNo, TR_SALE.cs:13989; MDI menus never keep the focus), so a focused nav link counts as free.
 */
describe('focusIsFree after a sidebar click', () => {
  const inNav = (inside: boolean) => ({
    tagName: 'A',
    closest: (selector: string) => (inside && selector === 'nav.sidebar' ? {} : null),
  });
  it('a link in the sidebar is free', () => {
    expect(focusIsFree(inNav(true))).toBe(true);
  });
  it('a link or box in the screen is not', () => {
    expect(focusIsFree(inNav(false))).toBe(false);
    expect(focusIsFree({ tagName: 'INPUT', closest: () => null })).toBe(false);
  });
});

/** U26: one menu is highlighted, the one whose path and query both fit the address. */
describe('activeNavHrefs', () => {
  const hrefs = [
    '/txn/receipt',
    '/txn/receipt?mode=BANK',
    '/txn/payment',
    '/txn/payment?mode=BANK',
    '/txn/tag-opening',
    '/txn/tag-opening?mode=TAG%20GEN',
  ];
  it('Bank Received on /txn/receipt?mode=BANK, not Cash Received as well (the 1 Dec business test)', () => {
    expect(activeNavHrefs('/txn/receipt', '?mode=BANK', hrefs)).toEqual(['/txn/receipt?mode=BANK']);
  });
  it('Cash Received on the plain path', () => {
    expect(activeNavHrefs('/txn/receipt', '', hrefs)).toEqual(['/txn/receipt']);
  });
  it('an extra parameter the menu does not name still leaves its menu active', () => {
    expect(activeNavHrefs('/txn/receipt', '?vchNo=00004', hrefs)).toEqual(['/txn/receipt']);
    expect(activeNavHrefs('/txn/receipt', 'mode=BANK&vchNo=00004', hrefs)).toEqual([
      '/txn/receipt?mode=BANK',
    ]);
  });
  it('encoded values compare decoded (Only Tag Entry)', () => {
    expect(activeNavHrefs('/txn/tag-opening', '?mode=TAG+GEN', hrefs)).toEqual([
      '/txn/tag-opening?mode=TAG%20GEN',
    ]);
  });
  it('a page no menu names highlights nothing', () => {
    expect(activeNavHrefs('/txn/sales', '', hrefs)).toEqual([]);
  });
  it('the same href listed twice (a menu and its Beta copy) is one answer', () => {
    expect(activeNavHrefs('/txn/payment', '', [...hrefs, '/txn/payment'])).toEqual([
      '/txn/payment',
    ]);
  });
});

/**
 * U30: the banner showed "₹0 Dr" for a party whose ledger said 0.20 Cr. Money is written 0.00 as the desktop's
 * LOpAmt does (TR_SALE.cs:14469-14479); a zero balance has no side (": Amt").
 */
describe('partyBalanceText', () => {
  it('a small credit keeps its paise and its side', () => {
    expect(partyBalanceText(0.2, 'Cr')).toEqual({ text: '₹0.20 Cr', tone: 'cr' });
  });
  it('a zero balance has no side', () => {
    expect(partyBalanceText(0, 'Dr')).toEqual({ text: '₹0.00', tone: 'nil' });
  });
  it('a debit uses en-IN grouping with two decimals', () => {
    expect(partyBalanceText(123456.5, 'Dr')).toEqual({ text: '₹1,23,456.50 Dr', tone: 'dr' });
  });
  it('a negative amount (never sent today) is read by its sign, not the label', () => {
    expect(partyBalanceText(-5, 'Dr')).toEqual({ text: '₹5.00 Cr', tone: 'cr' });
  });
});
