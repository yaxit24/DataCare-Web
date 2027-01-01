import { LITE_MENU_FORMS, LITE_MENUS } from '@datacare/core';
import type { NavGroup } from './nav';

/** The Lite navigation, built from the one list of Lite menus (`@datacare/core`, liteMenus.ts). */
export const LITE_NAV: NavGroup[] = LITE_MENUS.reduce<NavGroup[]>(
  (groups, [tab, label, href, form]) => {
    let group = groups.find((candidate) => candidate.label === tab);
    if (!group) groups.push((group = { label: tab, items: [] }));
    // Data Import is listed only after Ctrl+O, as on the desktop (NavItem.hiddenUntilCtrlO, U276).
    group.items.push({
      label,
      href,
      ready: true,
      form,
      ...(label === 'Data Import' ? { hiddenUntilCtrlO: true } : {}),
    });
    return groups;
  },
  [],
);

/** The rights forms of these menus, once each. Settings is for administrators only: no right in the catalogue answers it. */
export const LITE_RIGHT_FORMS: readonly string[] = [...LITE_MENU_FORMS].filter(
  (form) => form !== 'Company/Settings',
);
