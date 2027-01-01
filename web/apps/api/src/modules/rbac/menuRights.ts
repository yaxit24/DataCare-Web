import { withTxBudget } from '../shared/txBudget.js';
import { lockCompanyLogins } from './companyLoginsLock.js';
import {
  FORM_CATALOG,
  formKey,
  getFormEntry,
  menuCaptionOf,
  rightNamesForForm,
} from './formCatalog.js';
import { FormRightsValidationError } from './formRights.js';

/**
 * The rights of one user per rights form, as the route guard reads them (owner addition of 31 Dec 2026: the Lite User
 * Create shows each user's rights per menu, to administrators only).
 *
 * The desktop keeps them in USER_SET, one row per menu, read by the screen's caption (SUB_MENU) for the current company,
 * location and user (MS_USER.cs:1329-1333; e.g. TR_SALE.cs:16251-16255). The route guard (authorizeFormTx) takes the
 * first row, by row_id, whose SUB_MENU is one of the form's names; this module reads and writes by that same rule, so
 * what the grid shows is what gates the screens and the API.
 *
 * Unlike setUserFormRights (the grid of the other editions, which replaces every row of the user), a save here replaces
 * only the rows of the forms it names: the Lite grid lists the Lite menus, and the rows of the other forms (seeded Y
 * when the user was made, :2012-2040) stay as they are. Like the user's first rows, they are written for the template
 * location '00' and the open one (O12), so neither keeps a right the other has lost.
 */
export interface MenuRight {
  form: string;
  view: boolean;
  edit: boolean;
  del: boolean;
  print: boolean;
}

interface Scope {
  tenantId: string;
  coCode: string;
  lcCode: string;
}

const Y = (value: unknown): boolean =>
  ['Y', '1', 'TRUE'].includes(String(value ?? '').toUpperCase());
const yn = (value: unknown): string => (value === true ? 'Y' : 'N');
const NONE = { view: false, edit: false, del: false, print: false };

/** The locations the desktop seeds: the template location '00' and the operator's own (MS_USER.cs:2012-2040). */
export const seededLocations = (scope: Scope): string[] => [...new Set(['00', scope.lcCode])];

const caption = (name: string) => name.trim().toUpperCase();

/**
 * The rights of a request by their form; a form outside the catalogue refuses them all. Where the web has several pages for
 * one desktop menu (Sales Report, Purchase Rpt, Gst Report), these take the right of that menu, unless they are named too.
 */
export function rightsByForm(rights: unknown): Map<string, Partial<MenuRight>> {
  if (!Array.isArray(rights)) throw new FormRightsValidationError(['rights']);
  const invalid = rights
    .map((right) => String(right?.form ?? ''))
    .filter((form) => !getFormEntry(form));
  if (invalid.length) throw new FormRightsValidationError(invalid);
  const named = new Map<string, Partial<MenuRight>>(
    rights.map((right) => [String(right.form), right]),
  );
  const byForm = new Map(named);
  for (const entry of FORM_CATALOG) {
    const form = formKey(entry.mainMenu, entry.subMenu);
    if (named.has(form)) continue;
    const captions = rightNamesForForm(form).map(caption);
    for (const [menu, right] of named)
      if (captions.includes(caption(getFormEntry(menu)!.subMenu))) byForm.set(form, right);
  }
  return byForm;
}

/** Every catalogue form with the user's rights on it; a form without a row has none (a missing row denies). */
export async function getMenuRights(
  prisma: any,
  scope: Scope,
  userName: string,
): Promise<MenuRight[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<{ sm: string | null; v: unknown; e: unknown; d: unknown; p: unknown }> =
      await tx.$queryRawUnsafe(
        `SELECT "SUB_MENU" sm,"FRM_VIEW" v,"FRM_EDIT" e,"FRM_DELETE" d,"FRM_PRINT" p
           FROM "USER_SET" WHERE "LC_CODE"=$1 AND "USER_NAME"=$2 AND "CO_CODE"=$3 ORDER BY "row_id"`,
        scope.lcCode,
        userName,
        scope.coCode,
      );
    const first = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const name = String(row.sm ?? '')
        .trim()
        .toUpperCase();
      if (name && !first.has(name)) first.set(name, row);
    }
    return FORM_CATALOG.map((entry) => {
      const form = formKey(entry.mainMenu, entry.subMenu);
      const menu = first.get(menuCaptionOf(form));
      const row =
        menu ??
        [entry.subMenu, ...(entry.aliases ?? [])]
          .map((name) => first.get(name.trim().toUpperCase()))
          .filter(Boolean)
          .sort((a, b) => rows.indexOf(a!) - rows.indexOf(b!))[0];
      if (!row) return { form, ...NONE };
      const view = Y(row.v);
      return { form, view, edit: Y(row.e), del: Y(row.d), print: Y(row.p) };
    });
  });
}

/** Replace the rows of the forms named, for the session company, at '00' and the open location; every other row stays. */
export async function setMenuRights(
  prisma: any,
  scope: Scope,
  userName: string,
  rights: Array<Partial<MenuRight>>,
): Promise<{ saved: number }> {
  const byForm = rightsByForm(rights);

  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await lockCompanyLogins(tx, scope);
    const users: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "LOGIN_MAST" WHERE "CO_CODE"=$1 AND "LOGIN_NAME"=$2 AND "LOGIN_ACTIVE"='Y' LIMIT 1`,
      scope.coCode,
      userName,
    );
    if (!users.length) throw new FormRightsValidationError([`unknown-user:${userName}`]);
    for (const lcCode of seededLocations(scope)) {
      const [{ next }] = await tx.$queryRawUnsafe(
        `SELECT COALESCE(MAX("MAIN_SRNO"),0)::int AS next FROM "USER_SET"
          WHERE "LC_CODE"=$1 AND "USER_NAME"=$2 AND "CO_CODE"=$3`,
        lcCode,
        userName,
        scope.coCode,
      );
      let srno = Number(next);
      const written = new Set(
        [...byForm.keys()].map((form) => caption(getFormEntry(form)!.subMenu)),
      );
      for (const [form, right] of byForm) {
        const entry = getFormEntry(form)!;
        // The row of this form alone, and of its captions that are no other form of this save.
        const names = rightNamesForForm(form)
          .map(caption)
          .filter((name) => name === caption(entry.subMenu) || !written.has(name));
        await tx.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE "LC_CODE"=$1 AND "USER_NAME"=$2 AND "CO_CODE"=$3
              AND UPPER(TRIM(COALESCE("SUB_MENU",''))) = ANY($4::text[])`,
          lcCode,
          userName,
          scope.coCode,
          names,
        );
        srno += 1;
        await tx.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(
             tenant_id,"CO_CODE","LC_CODE","MAIN_SRNO","SUB_SRNO","USER_NAME","MAIN_MENU",
             "SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT"
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          scope.tenantId,
          scope.coCode,
          lcCode,
          srno,
          String(srno),
          userName,
          entry.mainMenu,
          entry.subMenu,
          yn(right.view),
          yn(right.edit),
          yn(right.del),
          yn(right.print),
        );
      }
    }
    return { saved: rights.length };
  });
}
