'use client';
import { createContext, useContext } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { activeNavHrefs } from '../lib/navActive';
import { useEditionCode } from './BusinessScope';

/**
 * The rights of the session for the pages inside the Shell (O12). The desktop asks for the View right before it opens a menu
 * and says "You Have No Rights....." (MDI_FORM.cs:7028-7050). In a browser an address can be typed, so the same question stands
 * before the page: a menu the user may not open shows the desktop's words and none of its boxes. The server refuses its calls
 * in any case.
 */
export interface OpenMenu {
  href: string;
  form: string;
}
interface Rights {
  /** Null: an administrator, who may open everything. */
  allowed: readonly string[] | null;
  menus: readonly OpenMenu[];
}
const RightsContext = createContext<Rights>({ allowed: null, menus: [] });

/** Whether the user is an administrator, may view the form, and whether an address is a menu this edition has and the user may open. */
export function useMenuRights() {
  const { allowed, menus } = useContext(RightsContext);
  const mayView = (form: string) => allowed === null || allowed.includes(form);
  return {
    isAdmin: allowed === null,
    mayView,
    mayOpen: (href: string) => menus.some((menu) => menu.href === href && mayView(menu.form)),
  };
}

/** User Create offers everyone Change my password (O6); Settings says that only an administrator opens it (O1). */
const ANSWERS_ITSELF = ['/admin/users', '/company/settings'];

/**
 * Whether the address is a menu the user may not open. In Lite only: there each menu's form is the right its calls ask for.
 * In the higher editions the two are not matched one by one yet (Hallmark Sale works with the right of the Sales Invoice), so
 * the page and the API answer there; they come with their own turn.
 */
export function addressRefused(
  { allowed, menus }: Rights,
  edition: string | null,
  pathname: string,
  search: string,
): boolean {
  if (edition !== 'L' || allowed === null || ANSWERS_ITSELF.includes(pathname)) return false;
  const active = activeNavHrefs(
    pathname,
    search,
    menus.map((menu) => menu.href),
  );
  return (
    active.length > 0 &&
    !menus.some((menu) => active.includes(menu.href) && allowed.includes(menu.form))
  );
}

export function MenuRights({ allowed, menus, children }: Rights & { children: React.ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? '';
  const refused = addressRefused({ allowed, menus }, useEditionCode(), pathname, search);
  return (
    <RightsContext.Provider value={{ allowed, menus }}>
      {refused ? (
        <div className="msg err" role="alert" data-testid="menu-refused">
          You Have No Rights.....
        </div>
      ) : (
        children
      )}
    </RightsContext.Provider>
  );
}
