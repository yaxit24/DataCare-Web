import { notPausedSql } from './userPauseSql.js';
import { withTxBudget, type Tx } from '../shared/txBudget.js';
import type { UserRights } from '@datacare/types';
import { rightsOf, type LoginMastRow } from '../auth/auth.service.js';
import { canonicalFormsForRight, menuCaptionOf, rightNamesForForm } from './formCatalog.js';
import type { RouteAction } from './routePolicy.js';
import { isAdminRole } from './users.js';

export interface Principal {
  loginName: string;
  loginCoCode: string;
  role: string;
  isAdmin: boolean;
  rights: UserRights;
  passwordResetRequired: boolean;
}

export interface FormAuthorization {
  form: string;
  action: RouteAction;
  principal: Principal;
}

export class PrincipalUnavailableError extends Error {
  constructor() {
    super('principal-unavailable');
    this.name = 'PrincipalUnavailableError';
  }
}

export class FormForbiddenError extends Error {
  constructor(
    public form: string,
    public action: RouteAction,
  ) {
    super(`forbidden: ${form} ${action}`);
    this.name = 'FormForbiddenError';
  }
}

const Y = (value: unknown): boolean =>
  ['Y', '1', 'TRUE'].includes(String(value ?? '').toUpperCase());

interface PrincipalRow extends LoginMastRow {
  PASSWORD_RESET_REQUIRED?: string | null;
}

interface PrincipalInput {
  tenantId: string;
  loginName: string;
  coCode: string;
  loginCoCode: string;
}

/**
 * Resolve the user on every authenticated request so role changes, password resets, and deletion
 * take effect immediately rather than waiting for a JWT to expire. A deleted (inactive, D35) login has no principal,
 * so its still-unexpired access token is refused on the next request even before its session revocation is seen. The selected company is tried
 * first; `loginCoCode` is the immutable authentication company used when an admin selected another
 * company context.
 *
 * The desktop has one login per name and takes the user's type from it once (MS_LOGIN.cs:605-610); opening another
 * company (MDI_FORM.cs:7473) changes neither. The web has a login per company, and only the one in `loginCoCode` had
 * its password checked. So that login must still be active, and its type is the highest the user has in any company
 * opened from it: a user of one company is not the administrator of another through a name both companies use.
 */
export async function loadPrincipal(prisma: any, input: PrincipalInput): Promise<Principal> {
  return withTxBudget(prisma, input.tenantId, 'read', (tx) => loadPrincipalTx(tx, input));
}

/** The caller owns the transaction and must already bind input.tenantId through withTenant. */
export async function loadPrincipalTx(tx: Tx, input: PrincipalInput): Promise<Principal> {
  const rows = await tx.$queryRawUnsafe<PrincipalRow[]>(
    `SELECT "CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG",
              "USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED"
         FROM "LOGIN_MAST"
        WHERE "LOGIN_NAME"=$1 AND "CO_CODE" IN ($2,$3) AND "LOGIN_ACTIVE"='Y' AND ${notPausedSql()}
          AND EXISTS (SELECT 1 FROM "LOGIN_MAST" s
                       WHERE s."LOGIN_NAME"=$1 AND s."CO_CODE"=$3 AND s."LOGIN_ACTIVE"='Y' AND ${notPausedSql('s')})
        ORDER BY CASE WHEN "CO_CODE"=$2 THEN 0 ELSE 1 END`,
    input.loginName,
    input.coCode,
    input.loginCoCode,
  );
  const row = rows[0];
  if (!row?.LOGIN_NAME || !row.CO_CODE) throw new PrincipalUnavailableError();
  const signedInAsUser = rows.find(
    (r) => r.CO_CODE === input.loginCoCode && !isAdminRole(r.LOGIN_CATG),
  );
  const category =
    isAdminRole(row.LOGIN_CATG) && signedInAsUser ? signedInAsUser.LOGIN_CATG : row.LOGIN_CATG;
  const role = String(category ?? '');
  return {
    loginName: String(row.LOGIN_NAME),
    loginCoCode: String(row.CO_CODE),
    role,
    isAdmin: isAdminRole(role),
    rights: rightsOf({ ...row, LOGIN_CATG: category }),
    passwordResetRequired: Y(row.PASSWORD_RESET_REQUIRED),
  };
}

/**
 * Desktop parity: USER_SET is resolved by current LC_CODE + USER_NAME + SUB_MENU, here within the
 * session's CO_CODE because one web table holds every company. Missing rows do
 * not grant access. Admins are the sole explicit bootstrap bypass (LOGIN_CATG starts with `A`).
 * Creating a new record requires View, while modifying an existing record requires Edit; this
 * preserves the desktop behavior demonstrated by a user who can create a sale but cannot edit it.
 */
export interface FormAuthorizationInput {
  tenantId: string;
  /** The session company: a user name may exist in several, each with its own rights. */
  coCode: string;
  lcCode: string;
  principal: Principal;
  form: string;
  action: RouteAction;
  adminOnly?: boolean;
}

export async function authorizeForm(
  prisma: any,
  input: FormAuthorizationInput,
): Promise<FormAuthorization> {
  // Preserve the existing public wrapper's pre-transaction administrator shortcut.
  if (input.adminOnly && !input.principal.isAdmin) {
    throw new FormForbiddenError(input.form, input.action);
  }
  if (input.principal.isAdmin) {
    return { form: input.form, action: input.action, principal: input.principal };
  }
  return withTxBudget(prisma, input.tenantId, 'read', (tx) => authorizeFormTx(tx, input));
}

/** The caller owns the tenant-bound transaction; keep the existing authorization decisions. */
export async function authorizeFormTx(
  tx: Tx,
  input: FormAuthorizationInput,
): Promise<FormAuthorization> {
  if (input.adminOnly && !input.principal.isAdmin) {
    throw new FormForbiddenError(input.form, input.action);
  }
  if (input.principal.isAdmin) {
    return { form: input.form, action: input.action, principal: input.principal };
  }

  const names = rightNamesForForm(input.form);
  const params = [
    input.lcCode,
    input.principal.loginName,
    input.coCode,
    ...names.map((name) => name.toUpperCase()),
  ];
  // A page of a desktop report has the right of the menu: that row first (O12).
  const menu = names.findIndex((name) => name.toUpperCase() === menuCaptionOf(input.form));
  const menuFirst = menu < 0 ? '' : `UPPER(TRIM("SUB_MENU"))=$${menu + 4} DESC, `;
  const placeholders = names.map((_, index) => `$${index + 4}`).join(',');
  const rows: Array<{
    FRM_VIEW?: string | null;
    FRM_EDIT?: string | null;
    FRM_DELETE?: string | null;
    FRM_PRINT?: string | null;
  }> = await tx.$queryRawUnsafe(
    `SELECT "FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT"
         FROM "USER_SET"
        WHERE "LC_CODE"=$1 AND "USER_NAME"=$2 AND "CO_CODE"=$3
          AND UPPER(TRIM(COALESCE("SUB_MENU",''))) IN (${placeholders})
        ORDER BY ${menuFirst}"row_id"
        LIMIT 1`,
    ...params,
  );
  const row = rows[0];
  const view = Y(row?.FRM_VIEW);
  const granted =
    view &&
    (input.action === 'read' ||
      input.action === 'create' ||
      (input.action === 'update' && Y(row?.FRM_EDIT)) ||
      (input.action === 'delete' && Y(row?.FRM_DELETE)) ||
      (input.action === 'print' && Y(row?.FRM_PRINT)));
  if (!granted) throw new FormForbiddenError(input.form, input.action);
  return { form: input.form, action: input.action, principal: input.principal };
}

/** Convert raw desktop USER_SET rows to canonical web form keys, including desktop aliases. */
export function canonicalAllowedForms(rows: Array<{ subMenu: string; view: boolean }>): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    if (!row.view) continue;
    for (const key of canonicalFormsForRight(row.subMenu)) out.add(key);
  }
  return [...out];
}
