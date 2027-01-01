import { describe, expect, it } from 'vitest';
import { addressRefused } from '../components/MenuRights';

/** O12: a typed address of a menu asks for the right as the menu does (MDI_FORM.cs:7028-7050). */
describe('the address of a menu without the View right', () => {
  const menus = [
    { href: '/admin/users', form: 'Utilities/User Create' },
    { href: '/company/settings', form: 'Utilities/Settings' },
    { href: '/txn/sales', form: 'Sales/Sales Invoice' },
    { href: '/txn/receipt', form: 'Cash / Bank/Cash Received' },
    { href: '/txn/receipt?mode=BANK', form: 'Cash / Bank/Bank Received' },
  ];
  const user = { allowed: ['Sales/Sales Invoice', 'Cash / Bank/Bank Received'], menus };

  it('is refused in Lite, and only there', () => {
    expect(addressRefused(user, 'L', '/txn/receipt', '')).toBe(true);
    for (const edition of ['B', 'S', 'U', 'P', 'A', 'E', null])
      expect(addressRefused(user, edition, '/txn/receipt', '')).toBe(false);
  });
  it('is told apart from the other menu of the same page', () => {
    expect(addressRefused(user, 'L', '/txn/receipt', 'mode=BANK')).toBe(false);
    expect(addressRefused(user, 'L', '/txn/sales', 'vchNo=00001')).toBe(false);
  });
  it('is open to an administrator, and pages with words of their own answer for themselves', () => {
    expect(addressRefused({ allowed: null, menus }, 'L', '/txn/receipt', '')).toBe(false);
    expect(addressRefused(user, 'L', '/select', '')).toBe(false);
    expect(addressRefused({ allowed: [], menus }, 'L', '/txn/sales', '')).toBe(true);
    for (const page of ['/admin/users', '/company/settings'])
      expect(addressRefused({ allowed: [], menus }, 'L', page, '')).toBe(false);
  });
});
