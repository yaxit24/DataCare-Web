import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalFormsForRight, getFormEntry } from '../../api/src/modules/rbac/formCatalog';
import { navItemForm } from '../lib/editionNav';
import { LITE_NAV } from '../lib/liteMenus';
import { NAV } from '../lib/nav';

/**
 * A user who is not an administrator sees a menu only when `/me` answers its rights form (components/Shell.tsx), and the
 * server answers the forms its own catalogue resolves the user's USER_SET rows to (rbac/formRights.ts
 * resolveAllowedForms). A menu whose key the server cannot grant is therefore hidden from everyone but administrators,
 * whatever their rights: the HuId Report (key spelled "HUID Report") and Data Backup were (WP-P9).
 */
const menus = (
  JSON.parse(
    readFileSync(resolve(__dirname, '../../../../docs/handbook/menu-editions.json'), 'utf8'),
  ) as { menus: Array<{ tab: string; menu: string; edition: string; visible: boolean }> }
).menus.filter((m) => m.edition === 'L' && m.visible);

const lite = LITE_NAV.flatMap((group) =>
  group.items.map((item) => ({
    tab: group.label,
    caption: item.label,
    form: navItemForm(group.label, item),
  })),
);

/** Menus above Lite with the same fault, open for their own editions. The list may only shrink. */
const KNOWN_UNGRANTABLE = [
  'Masters/Dm Size',
  'Masters/ItStk Limit',
  'Sales/Tour Sales',
  'Purchase/Other Expenses',
  'ExtraTran/Customer Entry',
  'Manufacturing/Repair Karigar Issue',
  'Manufacturing/Repair Karigar Receipt',
  'Manufacturing/Repair Customer Issue',
  'Loans (Dhrn)/Dhrn Os Letter',
  'Reports/Rojmel (Day Book)',
  'Reports/Profit and Loss',
  'Reports/Item Stock Level',
  'Reports/Stock Movement',
  'Reports/Physical Stock Verify',
];

describe('every menu key is a right the server can grant', () => {
  // 48 desktop keys (Data Refresh is left out, owner decision 2 Jan 2027) and Settings.
  it('Lite: each of the 48 desktop keys is in the server catalogue; Settings is not, for administrators only (O1)', () => {
    expect(lite).toHaveLength(49);
    expect(lite.filter((m) => !getFormEntry(m.form)).map((m) => m.form)).toEqual([
      'Company/Settings',
    ]);
  });

  it('Lite: the desktop right of a menu (USER_SET.SUB_MENU, its caption) shows that menu', () => {
    const hidden = lite.filter(
      (m) =>
        menus.some((d) => d.tab === m.tab && d.menu === m.caption) &&
        !canonicalFormsForRight(m.caption).includes(m.form),
    );
    expect(hidden).toEqual([]);
  });

  it('the full navigation: no key beyond the known ones is missing from the server catalogue', () => {
    const unknown = NAV.flatMap((group) =>
      group.items.map((item) => navItemForm(group.label, item)),
    ).filter((form) => !getFormEntry(form));
    expect(unknown).toEqual(KNOWN_UNGRANTABLE);
  });
});
