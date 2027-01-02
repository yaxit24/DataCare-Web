import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { editionNav, navItemForm } from '../lib/editionNav';
import { NAV } from '../lib/nav';

/**
 * WP-55 (D33): a Lite tenant sees the 49 desktop Lite menus (`MENU_DATA` rows with `SM_TYPE` `L`,
 * `MDI_FORM.cs:11249-11322`) but the one the owner left out, so 48, under the desktop tabs and with the desktop captions,
 * and one line that is not the desktop's: Company / Settings (O1, owner decision, 31 Dec), last in its tab.
 */
const handbook = resolve(__dirname, '../../../../docs/handbook');
const read = (name: string) => readFileSync(resolve(handbook, name), 'utf8');

interface DesktopMenu {
  tab: string;
  menu: string;
  edition: string;
  catalogId: string;
  visible: boolean;
  separator: boolean;
}
const desktop = (JSON.parse(read('menu-editions.json')) as { menus: DesktopMenu[] }).menus.filter(
  (menu) => menu.edition === 'L' && menu.visible && !menu.separator,
);
const catalog = new Map(
  read('menu-catalog.jsonl')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as { id: string; ui?: string[] })
    .map((row) => [row.id, row.ui ?? []] as const),
);
const routeEditions = (
  JSON.parse(read('web-route-editions.json')) as { routes: Record<string, { edition: string }> }
).routes;

/** Desktop menus whose web screen does not exist yet: `catalogId` -> reason. Empty: every menu shown has a screen. */
const KNOWN_GAPS: Record<string, string> = {};
/** Desktop Lite menus the web leaves out on purpose: `catalogId` -> the decision. */
const LEFT_OUT: Record<string, string> = {
  'Company/Data Refresh':
    'owner decision, 2 Jan 2027: a voucher saves whole or not at all and the updates mend old rows themselves; the checks and repairs are a server command',
};

const lite = editionNav(NAV, { code: 'L', beta: false }).groups;
const all = lite.flatMap((group) => group.items.map((item) => ({ group: group.label, item })));
const isSettings = ({ item }: (typeof all)[number]) => item.href === '/company/settings';
const shown = all.filter((entry) => !isSettings(entry));
const shownId = ({ group, item }: (typeof shown)[number]) => `${group}/${item.label}`;
const expected = desktop.map((menu) => menu.catalogId).filter((id) => !(id in LEFT_OUT));

describe('Lite edition navigation', () => {
  it('the desktop has 49 visible Lite menus; the web shows 48, leaving out Data Refresh', () => {
    expect(desktop).toHaveLength(49);
    expect(Object.keys(LEFT_OUT)).toEqual(['Company/Data Refresh']);
    expect(desktop.map((menu) => menu.catalogId)).toEqual(
      expect.arrayContaining(Object.keys(LEFT_OUT)),
    );
    expect(shown).toHaveLength(48);
    expect(shown.map(shownId)).not.toContain('Company/Data Refresh');
    expect(all.some(({ item }) => item.href.startsWith('/utilities/data-re'))).toBe(false);
  });

  it('shows exactly the desktop Lite menus, none missing, none extra', () => {
    const got = new Set(shown.map(shownId));
    const want = new Set(expected.filter((id) => !(id in KNOWN_GAPS)));
    const missing = [...want].filter((id) => !got.has(id));
    const extra = [...got].filter((id) => !want.has(id));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    expect(shown).toHaveLength(want.size);
  });

  it('adds one line of its own: Settings, last in Company (O1)', () => {
    expect(all.filter(isSettings).map(shownId)).toEqual(['Company/Settings']);
    expect(lite[0]!.items.at(-1)!.label).toBe('Settings');
    expect(routeEditions['/company/settings']?.edition).toBe('L');
  });

  it('groups the menus by the desktop tabs and keeps the desktop order', () => {
    const order = (ids: string[]) => ids.filter((id) => !(id in KNOWN_GAPS));
    expect(shown.map(shownId)).toEqual(order(expected));
    expect(lite.map((group) => group.label)).toEqual([...new Set(desktop.map((menu) => menu.tab))]);
  });

  it('captions equal the desktop captions character for character', () => {
    const differences = desktop
      .filter((menu) => !(menu.catalogId in KNOWN_GAPS) && !(menu.catalogId in LEFT_OUT))
      .flatMap((menu) => {
        const found = shown.find(
          (entry) => entry.group === menu.tab && entry.item.label === menu.menu,
        );
        return found ? [] : [`${menu.tab}: desktop caption "${menu.menu}" not on the navigation`];
      });
    expect(differences).toEqual([]);
  });

  it('every item opens the web screen the menu catalog names, and every route is classified Lite', () => {
    const problems: string[] = [];
    for (const entry of shown) {
      const routes = catalog.get(shownId(entry)) ?? [];
      if (!routes.some((route) => route.split('?')[0] === entry.item.href.split('?')[0])) {
        problems.push(
          `${shownId(entry)}: ${entry.item.href} is not in the catalog routes ${routes.join(', ')}`,
        );
      }
      const path = entry.item.href.split('?')[0]!;
      const table = routeEditions[path]?.edition;
      const editionOfRoute = table ?? routeEditionFromMenus(path);
      if (editionOfRoute !== 'L')
        problems.push(`${shownId(entry)}: ${path} is edition ${editionOfRoute}`);
    }
    expect(problems).toEqual([]);
  });

  it('no Lite report opens the generic /reports/[report] page', () => {
    // The generic page calls /api/reports/<name>/filters, which only a few reports have (B01: Purchase Rpt 404; B02: Cash
    // Bank, now /reports/cash-book).
    const reportsDir = resolve(__dirname, '../app/(app)/reports');
    const generic = shown
      .map((entry) => entry.item.href.split('?')[0]!)
      .filter((path) => path.startsWith('/reports/'))
      .map((path) => path.split('/')[2]!)
      .filter((slug) => !existsSync(resolve(reportsDir, slug)));
    expect(generic).toEqual([]);
  });

  it('Purchase Rpt opens the finished RP_ALL screen (B01)', () => {
    const entry = shown.find((candidate) => shownId(candidate) === 'Report/Purchase Rpt');
    expect(entry?.item.href).toBe('/reports/purchase-report');
  });

  it('keeps the rights form of an existing navigation item, so USER_SET rows still apply', () => {
    const forms = new Set(
      NAV.flatMap((group) => group.items.map((item) => navItemForm(group.label, item))),
    );
    const unknown = shown
      .map((entry) => `${shownId(entry)} -> ${navItemForm(entry.group, entry.item)}`)
      .filter((line) => !forms.has(line.split(' -> ')[1]!));
    expect(unknown).toEqual([]);
  });

  it('Standard is unaffected: it keeps the web groups', () => {
    const groups = editionNav(NAV, { code: 'S', beta: false }).groups.map((group) => group.label);
    expect(groups).toContain('Sales');
    expect(groups).not.toContain('Master');
  });
});

/** A route a Lite menu serves is Lite; the overrides file classifies only routes that serve no desktop menu. */
function routeEditionFromMenus(path: string): string | undefined {
  for (const menu of desktop) {
    if ((catalog.get(menu.catalogId) ?? []).some((href) => href.split('?')[0] === path)) return 'L';
  }
  return undefined;
}

describe('Data Import waits for Ctrl+O (U276)', () => {
  it('is flagged hiddenUntilCtrlO in the Lite and the full navigation, and nothing else is', () => {
    // NextDm MDI_FORM.cs:11707-11710 hides SL15 "Data Import" on every build of the tab; :12432-12436 shows it on Ctrl+O.
    const lite = editionNav(NAV, { code: 'L', beta: false }).groups.flatMap((g) => g.items);
    const full = NAV.flatMap((g) => g.items);
    for (const items of [lite, full])
      expect(items.filter((item) => item.hiddenUntilCtrlO).map((item) => item.label)).toEqual([
        'Data Import',
      ]);
  });
});
