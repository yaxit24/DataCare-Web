import {
  EDITION_NAMES,
  formAvailability,
  formTier,
  LITE_MENU_FORMS,
  type EditionCode,
  type EditionPolicy,
} from '@datacare/core';

/**
 * The edition gate of the API (N171, D31).
 *
 * The desktop shows a menu only in its edition and above (`MDI_FORM.cs:11249-11322` filters `MENU_DATA` by
 * `SM_TYPE`). The web hides those menus in its navigation, and the API refuses their routes, so a screen of a higher
 * edition cannot be used by calling its API either. The gate is off unless the deployment configures an edition
 * (`APP_EDITION`), which keeps the test harnesses running every edition's suites.
 */
export interface EditionRefusal {
  error: 'edition-unavailable';
  form: string;
  edition: EditionCode;
}

/**
 * Configuration reads every edition's screens need, so the gate never refuses them (D33). The desktop loads CO_SET into
 * its globals when a company opens, in every edition (`MS_OPNCOMP.cs:657-684`), and each voucher screen reads those
 * globals; the Settings menu that edits them (UT_SETTING) is a Basic menu. Since B407 no form right gates them either
 * (routePolicy.ts SIGNED_IN_SCOPED), so this list only keeps them exempt should a form ever be put back on them.
 */
export const EDITION_EXEMPT_ROUTES: ReadonlySet<string> = new Set([
  'GET /settings',
  'GET /integrations/device-settings',
]);

/** The refusal for `form` under `policy`, or null when the form may be used (or no gate is configured). */
export function editionRefusal(
  form: string,
  policy: EditionPolicy | null | undefined,
): EditionRefusal | null {
  if (!policy) return null;
  return formAvailability(form, policy) === 'unavailable'
    ? { error: 'edition-unavailable', form, edition: policy.code }
    : null;
}

/** What a Lite menu's screen asks for under another form than the menu's own. */
const MENU_SCREEN_FORMS: ReadonlySet<string> = new Set([
  'Reports/Sales Register', // the Sales Report itself, and the dashboard's tile of today's sales
]);
const MENU_SCREEN_ROUTES: ReadonlySet<string> = new Set([
  'GET /sales/quotation', // the estimate print of a saved bill on Sales
]);

/**
 * Where many shops share the service, a shop reaches only what its menus open: the lists and reports that older web
 * screens brought into the Lite edition, and the pages for whoever runs the service (audit trail, measurements, repair of
 * data), answer as a menu of a higher edition does. A shop of its own (APP_MODE=single) keeps them.
 */
export function outsideMenusRefusal(
  form: string,
  route: string,
  policy: EditionPolicy | null | undefined,
): EditionRefusal | null {
  if (!policy || policy.code !== 'L') return null;
  if (LITE_MENU_FORMS.has(form) || MENU_SCREEN_FORMS.has(form)) return null;
  if (MENU_SCREEN_ROUTES.has(route)) return null;
  return { error: 'edition-unavailable', form, edition: policy.code };
}

/**
 * The refusal for a feature that exists in every edition except Lite (D36: the Lite rights grid is hidden and every right is
 * seeded Y, `MS_USER.cs:1489-1495`), or null outside Lite / without a configured edition.
 */
export function aboveLiteRefusal(
  form: string,
  policy: EditionPolicy | null | undefined,
): EditionRefusal | null {
  return policy && policy.code === 'L'
    ? { error: 'edition-unavailable', form, edition: policy.code }
    : null;
}

/**
 * The Ledger Report's Debit Ageing is a view of `GET /reports/account-ledger` (and its exports), not a path of its own, so
 * the route table cannot classify it. Lite and Basic refuse it: the desktop hides the Time Wise button there
 * (`RP_LEDR.cs:4589 {{((Control)BtnTimeWise).Visible = false;}}`, WP-20 D-20-1). The two account-in-path aliases force the
 * detail view and are never ageing.
 */
const LEDGER_AGEING_URLS: ReadonlySet<string> = new Set([
  '/reports/account-ledger',
  '/reports/account-ledger/export.pdf',
  '/reports/account-ledger/export.xlsx',
  '/reports/account-ledger/export.csv',
]);

/** The refusal for an ageing-view request of the Ledger Report in Lite, or null. */
export function ledgerAgeingRefusal(
  url: string | undefined,
  query: unknown,
  policy: EditionPolicy | null | undefined,
): EditionRefusal | null {
  if (!url || !LEDGER_AGEING_URLS.has(url)) return null;
  const view = String((query as Record<string, unknown> | null | undefined)?.view ?? '')
    .trim()
    .toLowerCase();
  // Lite and Basic both hide it: RP_LEDR.cs:4587 {{if ((Operators.CompareString(DC_Main.MsSoftType, "L", false) == 0) | (Operators.CompareString(DC_Main.MsSoftType, "B", false) == 0))}}
  if (view !== 'ageing' || !policy || (policy.code !== 'L' && policy.code !== 'B')) return null;
  return { error: 'edition-unavailable', form: 'Reports/Account Ledger', edition: policy.code };
}

/** A route's static rights form must be classified, or a gated deployment refuses to start. */
export function assertFormClassified(form: string): void {
  if (form.startsWith('@')) return; // dynamic (@master, @report): checked per request after resolution
  if (formTier(form) === undefined)
    throw new Error(
      `edition-table-missing-form: ${form} (classify it in docs/handbook/web-route-editions.json)`,
    );
}

/** What `/me` reports, so the screens can hide and guard the same menus. */
export function editionDescriptor(
  policy: EditionPolicy | null | undefined,
): { code: EditionCode; name: string; beta: boolean } | null {
  return policy ? { code: policy.code, name: EDITION_NAMES[policy.code], beta: policy.beta } : null;
}

/** Owner decision 2026-11-25: available in every edition, including Lite. */
export function dataTypesEnabled(policy?: { features?: { dataTypes?: boolean } } | null): boolean {
  return policy?.features?.dataTypes !== false;
}
