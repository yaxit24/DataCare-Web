import type { NavGroup } from './nav';

/**
 * Owner decision, 31 Dec: how the Lite menu stands on the web. The 49 menus and their captions stay the desktop's
 * (lib/liteMenus.ts); only the groups are put in working order, and the entry forms of the desktop's ExtraTran tab
 * (Approval Isu, Approval Rtn, Fine Jv Entry) stand at the end of Transaction.
 */
const ORDER = ['Company', 'Master', 'Transaction', 'Other', 'Report'];
const place = (label: string) => (ORDER.includes(label) ? ORDER.indexOf(label) : ORDER.length);

export function arrangeLiteMenu(groups: readonly NavGroup[]): NavGroup[] {
  const extra = groups.find((group) => group.label === 'ExtraTran');
  const joined = groups.some((group) => group.label === 'Transaction');
  return groups
    .filter((group) => !(joined && group === extra))
    .map((group) =>
      extra && group.label === 'Transaction'
        ? // The right of an entry is named by its own group: keep it when the entry moves.
          {
            ...group,
            items: [
              ...group.items,
              ...extra.items.map((item) => ({
                ...item,
                form: item.form ?? `${extra.label}/${item.label}`,
              })),
            ],
          }
        : group,
    )
    .sort((a, b) => place(a.label) - place(b.label));
}

const KEY = 'datacare.menu.folded';

/** The menu groups this browser has folded; a browser that keeps nothing shows them all. */
export function readFolded(): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function keepFolded(folded: readonly string[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(folded));
  } catch {
    // Storage is off or full: the fold lasts until the page is loaded again.
  }
}
