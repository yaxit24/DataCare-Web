import { WHOLESALE_UPDATE_POSTS } from './routePolicyWholesale.js';
import { reportFormForSlug } from '../reports/reportAuthorization.js';
import {
  APPROVAL_ISSUE_ROUTES,
  APPROVAL_PRINT_ROUTES,
  APPROVAL_RETURN_ROUTES,
} from './approvalRoutes.js';
import { getFormEntry } from './formCatalog.js';
import { DATA_REFRESH_PRINT_ROUTES } from './routePolicyDataRefresh.js';
import { GST_CASH_BANK_PRINT_ROUTES } from './routePolicyGstCashBank.js';
import { CRYSTAL_PRINT_ROUTES } from './routePolicyCrystalPrints.js';
import { SALES_INVOICE_ROUTES } from './routePolicySales.js';
import { EXTRA_FORM_ROUTES } from './routePolicyTables.js';
import { BACKUP_POLICY } from './routePolicyBackup.js';
import { SALES_ORDER_ROUTES } from './salesOrderRoutes.js';

export type RouteAction = 'read' | 'create' | 'update' | 'delete' | 'print';
export type RoutePolicyKind = 'public' | 'system' | 'form';
export type DynamicPolicyForm = '@master' | '@report';

export interface RoutePolicy {
  kind: RoutePolicyKind;
  action?: RouteAction;
  form?: string | DynamicPolicyForm;
  adminOnly?: boolean;
  /** Whether request company/location/year/book fields must match or validate against the session. */
  businessScope?: boolean;
}

const PUBLIC = new Set([
  'GET /health',
  'GET /ready',
  // Development-only visual test harness registered by server.ts when NODE_ENV !== 'production'; the onRoute
  // hook fails closed on any unmapped route, so without this entry the API cannot boot outside production.
  'GET /',
  'POST /auth/login',
  // Refresh/logout stay callable after an access token expires; their handlers rotate/revoke the session.
  'POST /auth/refresh',
  'POST /auth/logout',
]);

const SYSTEM = new Set([
  'GET /me',
  'POST /auth/data-type',
  'POST /auth/password/change',
  'GET /context/companies',
  'GET /context/locations',
  'GET /context/years',
  'GET /context/books',
  'POST /context/select',
  'GET /lookup/:entity',
  'GET /rate',
  // MDI_FORM.cs:11421: the main-window rate labels show on every sign-in; no form right gates them.
  'GET /daily-rate/labels',
  'GET /rate-groups',
  'GET /party/:acCode/balance',
  'GET /vouchers/recent',
  'GET /vouchers/neighbour',
  'GET /integrations/barcode',
  'GET /integrations/qr',
]);

/**
 * B407: reads of every signed-in user of the company, with company and location still checked (business scope). The
 * desktop loads CO_SET for every user when a company opens, without a right (`MS_OPNCOMP.cs:657-684`), and every voucher
 * screen and print reads it; the `Utilities/Settings` row is not in Lite's rights table, so no administrator could give
 * it. What a reader gets is decided in the handler (settingsRead.ts). Saving stays on `Utilities/Settings`.
 */
const SIGNED_IN_SCOPED = new Set(['GET /settings', 'GET /integrations/device-settings']);

export const MASTER_FORM_BY_NAME: Readonly<Record<string, string>> = {
  accounts: 'Masters/Accounts',
  customers: 'Masters/Customers',
  items: 'Masters/Items',
  rates: 'Masters/Metal Rates',
  taxes: 'Masters/Taxes',
  groups: 'Masters/Item Groups',
  employees: 'Masters/Employees',
  books: 'Masters/Books / Series',
  products: 'Masters/Products',
  locations: 'Masters/Locations',
  designs: 'Masters/Designs',
  // MS_STYLE's third mode (CurMast='Item City') shares the Designs rights row in the desktop menu.
  'item-cities': 'Masters/Item Cities',
  diamonds: 'Masters/Diamonds',
  models: 'Masters/Models',
  states: 'Masters/States',
  points: 'Masters/Loyalty Points',
  labour: 'Masters/Labour Types',
  touch: 'Masters/Touch / Purity',
  messages: 'Masters/Message Templates',
  conversions: 'Masters/Conversions',
  mfg: 'Masters/Manufacturing',
  companies: 'Masters/Companies',
  years: 'Masters/Financial Years',
  addresses: 'Masters/Addresses',
  'gold-rate': 'Masters/Live Gold Rate Cfg',
  schemes: 'Masters/Schemes',
  counters: 'Masters/Counters',
  'item-weights': 'Masters/Item Weight Slabs',
  styles: 'Masters/Styles / Columns',
  'print-formats': 'Masters/Print Formats',
  'einvoice-gsp': 'Masters/e-Invoice GSP Config',
  'franchise-accounts': 'Masters/Franchise Accounts',
  'ac-groups': 'Masters/Account Group',
  trade: 'Masters/Trade Master',
};
const formRoutes = new Map<string, string>();
/** Forms no right grants, so they stand in no rights list: every route of theirs is administrators only. */
const UNGRANTED_FORMS: ReadonlySet<string> = new Set(['Company/Settings']);
const route = (form: string, paths: readonly string[]): void => {
  if (!getFormEntry(form) && !UNGRANTED_FORMS.has(form))
    throw new Error(`route policy references unknown form: ${form}`);
  for (const path of paths) {
    if (formRoutes.has(path)) throw new Error(`duplicate form route policy: ${path}`);
    formRoutes.set(path, form);
  }
};

route('Utilities/Audit Log', ['GET /audit', 'GET /ops/metrics', 'GET /ops/invariants']);
route(BACKUP_POLICY.form, BACKUP_POLICY.routes);
// Desktop MS_USER, menu caption "User Create" (formCatalog alias). Save of an existing user is Edit, Delete is Delete.
route('Utilities/Users & Rights', [
  'GET /admin/users',
  'POST /admin/users',
  'POST /admin/users/:loginName/update',
  'DELETE /admin/users/:loginName',
  'POST /admin/users/:loginName/rights',
  'GET /admin/form-catalog',
  'GET /admin/users/:loginName/form-rights',
  'POST /admin/users/:loginName/form-rights',
  'GET /admin/users/:loginName/menu-rights',
  'POST /admin/users/:loginName/menu-rights',
  'POST /admin/users/:loginName/password-reset',
]);
route('Utilities/Provision Company', ['POST /admin/companies/:coCode/provision']);
route('Utilities/Voucher Renumber', [
  'GET /utilities/vch-renumber/preview',
  'POST /utilities/vch-renumber/apply',
]);
route('Utilities/Data Refresh', ['POST /utilities/data-refresh', ...DATA_REFRESH_PRINT_ROUTES]);
// Desktop MS_UPDATE maintenance console. Preview and apply rewrite historical data, so the whole console is
// admin-only in the registry rather than by handler comment, and the actions are classified for what they do:
// preview reads, apply deletes/rewrites. See SCOPED_ADMIN_ONLY — unlike the other admin routes these must
// still validate the requested company/location/year against the session.
route('Utilities/Data Repair', [
  'GET /utilities/data-repair/operations',
  'POST /utilities/data-repair/:id/preview',
  'POST /utilities/data-repair/:id/apply',
  'GET /utilities/data-repair/runs',
]);
route('Utilities/Data Export', [
  'GET /utilities/data-export/preview',
  'GET /utilities/data-export/download',
  'POST /utilities/data-export/mark-exported',
  'POST /utilities/data-export/reset-flags',
]);
// Desktop UT_IMPORT Lite Soft (Other → Data Import). The menu caption's FRM_VIEW opens it (MDI_FORM.cs:7034-7046) and
// BtnLite_Click checks nothing more (UT_IMPORT.cs:8413-8445): preview reads, import creates (both on View, G225).
route('Utilities/Data Import', [
  'POST /utilities/data-import/lite/preview',
  'POST /utilities/data-import/lite/apply',
]);
route('Utilities/Estimate Reset', [
  'POST /utilities/estimate-reset/preview',
  'POST /utilities/estimate-reset/apply',
]);
route('Utilities/Settings', [
  'POST /settings',
  // Linked old-gold purchase (owner decision 2B): the per-company Gold/Silver URD purchase book.
  'GET /settings/urd-books',
  'POST /settings/urd-books',
  'POST /integrations/scale-reading',
  'GET /integrations/readiness',
  'POST /integrations/verify-credentials',
]);
// O1 (owner decision, 31 Dec): the Settings page every edition has; the full /settings stays with Basic and above.
const SHOP_SETTINGS = ['GET /shop-settings', 'POST /shop-settings', 'POST /shop-settings/columns'];
route('Company/Settings', SHOP_SETTINGS);
route('Utilities/Integrations & Rates', [
  'GET /integrations/live-rates',
  'POST /integrations/notify',
  'GET /integrations/status',
]);
route('Utilities/e-Invoice (IRN)', [
  'GET /einvoice/export.xlsx',
  'POST /einvoice/:vchNo',
  'POST /einvoice/irn',
  'GET /einvoice/gsp-config',
  'POST /einvoice/gsp-test',
  'POST /einvoice/:vchNo/cancel',
]);
// Not in Lite: no desktop menu closes a year; Year Create copies no balance and Balance TrFr carries them (WP-P9).
route('Utilities/Year-End Close', [
  'POST /year-end/preview',
  'POST /year-end/close',
  'POST /years/carry-forward',
]);
// BtmSchm: the catalog right is Create (`C-----`); every dataset button is a create (WP-23).
route('Company/Balance TrFr', [
  'GET /balance-transfer',
  'POST /balance-transfer/ac-balance',
  'POST /balance-transfer/item-stock',
  'POST /balance-transfer/tag-stock',
  'POST /balance-transfer/sales-order',
  'POST /balance-transfer/approval',
  'POST /balance-transfer/bill-os',
  'POST /balance-transfer/bill-orna-isu',
  'POST /balance-transfer/item-lot',
]);
route('Utilities/Reminders', [
  'GET /reminders/overdue',
  'GET /reminders/birthdays',
  'POST /reminders/send',
]);
route('Utilities/Reminder Entry', [
  'GET /reminder-entries',
  'POST /reminder-entries',
  'DELETE /reminder-entries/:vchNo',
]);
route('Utilities/HDD Registry', [
  'GET /utilities/hdd-registry',
  'GET /utilities/hdd-registry/:refNo',
  'POST /utilities/hdd-registry',
  'PUT /utilities/hdd-registry/:refNo',
  'DELETE /utilities/hdd-registry/:refNo',
]);
route('Utilities/User Request', [
  'GET /utilities/user-requests',
  'GET /utilities/user-requests/:coBook/:vchNo',
  'POST /utilities/user-requests',
  'PUT /utilities/user-requests/:coBook/:vchNo',
  'DELETE /utilities/user-requests/:coBook/:vchNo',
]);
route('Utilities/Window Tiles', [
  'GET /utilities/window-tiles',
  'POST /utilities/window-tiles',
  'GET /utilities/window-tiles/:tileName',
]);

route('Sales/Sales Invoice', SALES_INVOICE_ROUTES);
route('Sales/Sales Quotation', [
  'POST /sales-quotations',
  'GET /sales-quotations/:vchNo',
  'PUT /sales-quotations/:vchNo',
  'DELETE /sales-quotations/:vchNo',
  'GET /sales-quotations/quotation',
]);
route('Sales/Estimate', ['POST /estimate', 'POST /estimate/pdf', 'GET /sales/quotation']);
route('Sales/Sales Return', [
  'GET /sales-returns/incoming-recent',
  'GET /sales-returns/source-vouchers',
  'GET /sales-returns/source-items',
  'GET /sales-returns/incoming-calculation-configuration',
  'GET /sales-returns/:vchNo/incoming',
  'GET /sales-returns/:vchNo/incoming-replay-state',
  'POST /sales-returns/:vchNo/incoming-replay',
  'GET /sales-returns/:vchNo/incoming-bill-replay-state',
  'POST /sales-returns/:vchNo/incoming-bill-replay',
  'GET /sales-returns/:vchNo/incoming-labour-replay-state',
  'POST /sales-returns/:vchNo/incoming-labour-observation',
  'POST /sales-returns/:vchNo/incoming-labour-replay',
  'PUT /sales-returns/:vchNo/incoming-metadata',
  'PUT /sales-returns/:vchNo/incoming-numeric',
  'POST /sales-returns',
  'GET /sales-returns/import',
  ...['entry-helps', 'bills', 'tag-stones'].map((help) => `GET /sales-returns/${help}`), // TR_SALE_RTN.cs:9058-9195, :16585-16604
  'GET /sales-returns/taxes', // B211: the return's tax help and a new voucher's code (TR_SALE_RTN.cs:10017-10031)
  'GET /sales-returns/:vchNo',
  'PUT /sales-returns/:vchNo',
  'GET /sales-returns/:vchNo/print',
  'DELETE /sales-returns/:vchNo',
  'GET /sales/credit-note',
]);
route('Sales/Sales Order', SALES_ORDER_ROUTES);
route('Karigar/Tour Order', [
  'GET /tour-orders/:vchNo/image',
  'POST /tour-orders/:vchNo/image',
  'DELETE /tour-orders/:vchNo/image',
  'GET /tour-orders/configuration',
  'GET /tour-orders/confirmation',
  'POST /tour-orders',
  'GET /tour-orders',
  'GET /tour-orders/:vchNo',
  'PUT /tour-orders/:vchNo',
  'DELETE /tour-orders/:vchNo',
]);
route('Transaction/E CrntNote', [
  'GET /e-credit-notes',
  'GET /e-credit-notes/provider',
  'GET /e-credit-notes/entry-config',
  'GET /e-credit-notes/:vchNo',
  'GET /e-credit-notes/:vchNo/entry',
  'GET /e-credit-notes/:vchNo/print',
  'POST /e-credit-notes',
  'PUT /e-credit-notes/:vchNo',
  'DELETE /e-credit-notes/:vchNo',
  'POST /einvoice/credit-note/irn',
  'POST /e-credit-notes/:vchNo/irn/cancel',
]);
route('Transaction/E Invoice', [
  'GET /e-invoices',
  'GET /e-invoices/entry-config',
  'GET /e-invoices/tcs-basis',
  'GET /e-invoices/:vchNo',
  'GET /e-invoices/:vchNo/entry',
  'GET /e-invoices/:vchNo/print',
  'POST /e-invoices',
  'PUT /e-invoices/:vchNo',
  'DELETE /e-invoices/:vchNo',
  'POST /e-invoices/:vchNo/irn',
  'POST /e-invoices/:vchNo/irn/cancel',
]);
route('Sales/Order Cancel', [
  'GET /sales-orders/:vchNo/adjustment',
  'GET /order-cancel/pending-orders',
  'GET /order-cancel/order-tags',
  'GET /order-cancel/defaults',
  'GET /order-cancel/list',
  'POST /order-cancel',
  'GET /order-cancel/:vchNo',
  'PUT /order-cancel/:vchNo',
  'DELETE /order-cancel/:vchNo',
  'GET /order-cancel/:vchNo/print',
]);
route('Sales/Labour Sale', [
  'POST /labour-invoice',
  'GET /labour-invoice/:vchNo',
  'DELETE /labour-invoice/:vchNo',
]);
route('Sales/Bullion Booking', ['POST /bullion/booking', 'DELETE /bullion/:vchNo']);
route('Sales/Bul Sales', [
  'POST /bullion-sales',
  'GET /bullion-sales/:vchNo',
  'PUT /bullion-sales/:vchNo',
  'DELETE /bullion-sales/:vchNo',
]);
route('Sales/Tour / Approval Sale', [
  ...APPROVAL_ISSUE_ROUTES,
  'POST /tour-sales',
  'GET /tour-sales/:vchNo',
  'PUT /tour-sales/:vchNo',
  'DELETE /tour-sales/:vchNo',
]);
route('Sales/Approval Return', [...APPROVAL_RETURN_ROUTES]);
for (const [form, paths] of EXTRA_FORM_ROUTES) route(form, paths);
route('Sales/VP Parcel', [
  'POST /sales/vp-parcel',
  'GET /sales/vp-parcel/:vchNo',
  'PUT /sales/vp-parcel/:vchNo',
  'DELETE /sales/vp-parcel/:vchNo',
]);
route('Purchase/Purchase Invoice', [
  'POST /purchases',
  'GET /purchases/:vchNo',
  'GET /purchases/:vchNo/print',
  'PUT /purchases/:vchNo',
  'DELETE /purchases/:vchNo',
  'POST /purchases/:vchNo/delete-stray-link',
  'GET /purchases/invoice',
  ...['entry-helps', 'item-info', 'next-tag-no', 'next-lot-no', 'order-issues'].map(
    (read) => `GET /purchases/${read}`,
  ),
  'POST /purchases/touch',
]);
route('Purchase/Consignment Purchase', [
  'GET /consignment-purchases/open-receipts',
  'POST /consignment-purchases',
  'GET /consignment-purchases/:vchNo',
  'PUT /consignment-purchases/:vchNo',
  'DELETE /consignment-purchases/:vchNo',
]);
route('Purchase/Purchase Quotation', [
  'POST /purchase-quotations',
  'GET /purchase-quotations/:vchNo',
  'PUT /purchase-quotations/:vchNo',
  'DELETE /purchase-quotations/:vchNo',
  'GET /purchase-quotations/quotation',
]);
route('Purchase/Other Purchase', [
  'POST /other-purchase',
  'GET /other-purchase/:vchNo',
  'PUT /other-purchase/:vchNo',
  'DELETE /other-purchase/:vchNo',
  'GET /other-purchase/:vchNo/print',
]);
route('Purchase/Other Income', [
  'POST /other-income',
  'GET /other-income/:vchNo',
  'PUT /other-income/:vchNo',
  'DELETE /other-income/:vchNo',
  'GET /other-income/:vchNo/print',
]);
route('Purchase/Other Commission / Expense Voucher', [
  'POST /other-commission',
  'GET /other-commission/:vchNo',
  'PUT /other-commission/:vchNo',
  'DELETE /other-commission/:vchNo',
]);
route('Purchase/Purchase Return', [
  'POST /purchase-returns',
  'GET /purchase-returns/:vchNo',
  'PUT /purchase-returns/:vchNo',
  'DELETE /purchase-returns/:vchNo',
  'GET /purchase-returns/:vchNo/print',
  'GET /purchase-returns/entry-helps',
]);
route('Purchase/Fine Settlement', [
  'POST /fine-sale',
  'GET /fine-sale/:vchNo',
  'PUT /fine-sale/:vchNo',
  'DELETE /fine-sale/:vchNo',
]);
route('ExtraTran/Old Item Sales', [
  'POST /old-item-sales',
  'GET /old-item-sales/:vchNo',
  'PUT /old-item-sales/:vchNo',
  'DELETE /old-item-sales/:vchNo',
]);
route('Transaction/Stock Out', [
  'POST /stock/out',
  'GET /stock/out/:vchNo',
  'PUT /stock/out/:vchNo',
  'DELETE /stock/out/:vchNo',
]);
route('Transaction/Stock In', [
  'POST /stock/in',
  'GET /stock/in/:vchNo',
  'PUT /stock/in/:vchNo',
  'DELETE /stock/in/:vchNo',
]);
// The four Cash/Bank menus: the book in the request decides between the cash and the bank right (cashBankRights.ts).
route('Cash / Bank/Cash Received', [
  'POST /receipts',
  'GET /receipts/list',
  'GET /receipts/entry-state',
  'GET /receipts/:vchNo',
  'PUT /receipts/:vchNo',
  'DELETE /receipts/:vchNo',
  'POST /receipts/multi',
  'PUT /receipts/multi/:vchNo',
  'DELETE /receipts/multi/:vchNo',
  'GET /finance/receipt-voucher',
]);
route('Cash / Bank/Multi-Party Receipt', [
  'POST /receipts/batch',
  'GET /receipts/batch/:vchNo',
  'PUT /receipts/batch/:vchNo',
  'DELETE /receipts/batch/:vchNo',
]);
route('Cash / Bank/Cash Payment', [
  'POST /payments',
  'GET /payments/list',
  'GET /payments/entry-state',
  'GET /payments/:vchNo',
  'PUT /payments/:vchNo',
  'DELETE /payments/:vchNo',
  'POST /payments/multi',
  'PUT /payments/multi/:vchNo',
  'DELETE /payments/multi/:vchNo',
  'GET /finance/payment-voucher',
  'GET /finance/cheque-print',
]);
route('Cash / Bank/Contra', [
  'POST /contra',
  'GET /contra/clock',
  'GET /contra/list',
  'GET /contra/:vchNo',
  'GET /contra/:vchNo/print',
  'PUT /contra/:vchNo',
  'DELETE /contra/:vchNo',
]);
route('Cash / Bank/Journal Voucher', [
  'POST /journal',
  'GET /journal/:vchNo',
  'PUT /journal/:vchNo',
  'DELETE /journal/:vchNo',
  'GET /journal/:vchNo/print',
]);
route('Cash / Bank/Account Opening Bal', [
  'GET /ac-opbl',
  'GET /ac-opbl/:acCode',
  'POST /ac-opbl',
  'POST /ac-opbl/contra-opening',
  'DELETE /ac-opbl/:acCode',
]);
route('Cash / Bank/Fine JV (metal transfer)', [
  'POST /fine-jv',
  'GET /fine-jv/clock',
  'GET /fine-jv/list',
  'GET /fine-jv/:vchNo',
  'GET /fine-jv/:vchNo/print',
  'PUT /fine-jv/:vchNo',
  'DELETE /fine-jv/:vchNo',
]);
route('Cash / Bank/Bill-to-Bill Settle', [
  'GET /bill-to-bill/open',
  'POST /bill-to-bill/settle',
  'DELETE /bill-to-bill/:vchNo',
]);
route('Cash / Bank/Bank Reconciliation', ['GET /bank-recon', 'POST /bank-recon/clear']);
route('Cash / Bank/Daily Rate', [
  'POST /daily-rate',
  'GET /daily-rate',
  'GET /daily-rate/dates',
  'DELETE /daily-rate',
  'GET /daily-rate/print',
]);
route('Cash / Bank/Reminders', ['GET /reminders']);
route('Cash / Bank/Rate Cut (price fixing)', [
  'POST /rate-cut',
  'GET /rate-cut/:vchNo',
  'PUT /rate-cut/:vchNo',
  'DELETE /rate-cut/:vchNo',
]);
route('Cash / Bank/Ledger Adjustment', [
  'POST /ledger-adjust',
  'GET /ledger-adjust/:vchNo',
  'PUT /ledger-adjust/:vchNo',
  'DELETE /ledger-adjust/:vchNo',
]);
route('Cash / Bank/Employee Salary JV', [
  'POST /employee-jv',
  'GET /employee-jv/:vchNo',
  'PUT /employee-jv/:vchNo',
  'DELETE /employee-jv/:vchNo',
]);
route('Cash / Bank/Card / UPI Receipt', [
  'POST /card-receipts',
  'GET /card-receipts/:vchNo',
  'PUT /card-receipts/:vchNo',
  'DELETE /card-receipts/:vchNo',
]);
route('Utilities/Customer Entry', [
  'POST /crm/customer-entries',
  'GET /crm/customer-entries/:employeeCode/:vchNo',
  'PUT /crm/customer-entries/:employeeCode/:vchNo',
  'DELETE /crm/customer-entries/:employeeCode/:vchNo',
]);

route('Inventory/Stock / Tags', ['POST /stock/tags', 'GET /stock/tags', 'GET /stock/on-hand']);
route('Inventory/Tag Opening', [
  'POST /stock/tag-opening',
  'GET /stock/tag-opening/:vchNo',
  'PUT /stock/tag-opening/:vchNo',
  'DELETE /stock/tag-opening/:vchNo',
  'GET /stock/tag-opening/setup', // WP-32: chooser, grid settings (TR_TAG_OPBL.cs:11477-11551)
  'GET /stock/tag-opening/items', // U17, U21: TR_TAG_OPBL.cs:12418-12432, :10137-10146
  'GET /stock/tag-opening/:vchNo/tag-use', // B18: TR_TAG_OPBL.cs:7671-7682
  'POST /stock/tag-opening/:vchNo/print',
  'POST /stock/tag-opening/default-file',
  'POST /stock/tag-opening/:vchNo/renumber', // TR_TAG_OPBL.cs:13085-13148
  'GET /stock/tag-opening/:vchNo/renumber/print', // TR_TAG_OPBL.cs:13208-13217
  'POST /stock/tag-opening/excel', // TR_TAG_OPBL.cs:12633-12981
]);
route('Masters/Design Book', [
  'GET /masters/design-book/calculation-config',
  'GET /masters/design-book/component-defaults',
  'GET /masters/design-book',
  'POST /masters/design-book',
  'PUT /masters/design-book',
  'DELETE /masters/design-book',
  'GET /masters/design-book/image',
  'GET /masters/design-book/image/state',
  'POST /masters/design-book/image',
  'DELETE /masters/design-book/image',
]);
route('Inventory/Tag Print', [
  // UT_TAG_PRINT (N225): the Tag Print screen's helps, grid sources, Hm Id Update, default file and print.
  'GET /stock/tag-print-screen',
  'GET /stock/tag-print-screen/books',
  'GET /stock/tag-print-screen/book',
  'GET /stock/tag-print-screen/vouchers',
  'GET /stock/tag-print-screen/voucher',
  'GET /stock/tag-print-screen/stock',
  'GET /stock/tag-print-screen/tag',
  'GET /stock/tag-print-screen/tags',
  'GET /stock/tag-print-screen/lookups/:kind',
  'POST /stock/tag-print-screen/hm-update',
  'POST /stock/tag-print-screen/default-file',
  'POST /stock/tag-print-screen/print',
  'GET /stock/tag-print-screen/labels',
  // Tag photographs belong to the same surface: the right that shows a tag governs its image.
  'GET /stock/tag-image',
  'GET /stock/tag-image/state',
  'GET /stock/tag-image/list',
  'POST /stock/tag-image',
  'DELETE /stock/tag-image',
]);
route('Inventory/Item Opening (non-tag)', [
  'POST /stock/item-opening',
  'GET /stock/item-opening/:vchNo',
  'PUT /stock/item-opening/:vchNo',
  'DELETE /stock/item-opening/:vchNo',
  // TR_ITM_OPBL's grid per metal type (book '000', the type letter as voucher number) and the form's rights.
  'GET /stock/item-opening/rights',
  'GET /stock/item-opening/type/:type',
  'PUT /stock/item-opening/type/:type',
  'DELETE /stock/item-opening/type/:type',
]);
route('Inventory/Lot Management', [
  'POST /stock/item-lot',
  'GET /stock/item-lot/:vchNo',
  'PUT /stock/item-lot/:vchNo',
  'DELETE /stock/item-lot/:vchNo',
]);
// Stock Adjust (N221): TR_TAG_CAN on a STOCK ADJUST book (MDI_FORM.cs:8616-8627), the Tag Cancel writer's third mode.
route('Inventory/Stock Adjust', [
  'GET /stock/stock-adjust',
  'GET /stock/stock-adjust/source',
  'GET /stock/stock-adjust/lots',
  'GET /stock/stock-adjust/:vchNo',
  'POST /stock/stock-adjust',
  'PUT /stock/stock-adjust/:vchNo',
  'DELETE /stock/stock-adjust/:vchNo',
  'GET /stock/stock-adjust/:vchNo/print',
]);
// TR_TAG_CAN in its two menus (N18): each keeps its own form right, as the desktop menus check their own.
route('Inventory/Tag Transfer', [
  'GET /stock/tag-transfer',
  'GET /stock/tag-transfer/source',
  'GET /stock/tag-transfer/:vchNo',
  'POST /stock/tag-transfer',
  'PUT /stock/tag-transfer/:vchNo',
  'DELETE /stock/tag-transfer/:vchNo',
]);
route('Inventory/Counter Transfer', [
  'POST /stock/counter-transfer',
  'DELETE /stock/counter-transfer/:vchNo',
]);
route('Inventory/Tag Cancel', [
  'GET /stock/tag-cancel',
  'GET /stock/tag-cancel/source',
  'GET /stock/tag-cancel/:vchNo',
  'POST /stock/tag-cancel',
  'PUT /stock/tag-cancel/:vchNo',
  'DELETE /stock/tag-cancel/:vchNo',
  'GET /stock/tag-cancel/:vchNo/print',
]);
route('Inventory/Tag Adjust', [
  'POST /stock/tag-adjust',
  'GET /stock/tag-adjust/:vchNo',
  'PUT /stock/tag-adjust/:vchNo',
  'DELETE /stock/tag-adjust/:vchNo',
]);
route('Inventory/Tag Weight Diff', [
  'POST /stock/tag-weight-diff',
  'DELETE /stock/tag-weight-diff/:vchNo',
]);
route('Inventory/Tag Split', [
  'GET /stock/tag-split',
  'GET /stock/tag-split/source',
  'GET /stock/tag-split/:vchNo',
  'POST /stock/tag-split',
  'PUT /stock/tag-split/:vchNo',
  'DELETE /stock/tag-split/:vchNo',
]);
route('Cash / Bank/Digital Gold Book', [
  'POST /finance/gold-book',
  'GET /finance/gold-book/:vchNo',
  'PUT /finance/gold-book/:vchNo',
  'DELETE /finance/gold-book/:vchNo',
]);
route('Cash / Bank/VP Adjustment', [
  'POST /finance/vp-adjustment',
  'GET /finance/vp-adjustment/:vchNo',
  'PUT /finance/vp-adjustment/:vchNo',
  'DELETE /finance/vp-adjustment/:vchNo',
]);
route('Cash / Bank/Location Amount Transfer', [
  'POST /finance/location-amount',
  'GET /finance/location-amount/:vchNo',
  'PUT /finance/location-amount/:vchNo',
  'DELETE /finance/location-amount/:vchNo',
]);

route('Inventory/Physical Stock', [
  'POST /stock/physical-stock',
  'GET /stock/physical-stock/:vchNo',
  'PUT /stock/physical-stock/:vchNo',
  'DELETE /stock/physical-stock/:vchNo',
  'POST /stock/physical-reconcile',
  'GET /stock/physical-list',
]);
route('Inventory/Stone/Dm-Cf', [
  'POST /stock/stone-dm-cf',
  'GET /stock/stone-dm-cf/source-list',
  'GET /stock/stone-dm-cf/:vchNo',
  'PUT /stock/stone-dm-cf/:vchNo',
  'DELETE /stock/stone-dm-cf/:vchNo',
]);
route('Inventory/Fine In / Out', ['POST /inout/fine', 'DELETE /inout/fine/:vchNo']);
route('Manufacturing/Repair Receipt', [
  'POST /repair-receipts',
  'GET /repair-receipts',
  'GET /repair-receipts/:vchNo',
  'GET /repair-receipts/:vchNo/print',
  'PUT /repair-receipts/:vchNo',
  'DELETE /repair-receipts/:vchNo',
  'POST /repair-karigar-issues',
  'GET /repair-karigar-issues',
  'GET /repair-karigar-issues/open-lines',
  'GET /repair-karigar-issues/:vchNo',
  'GET /repair-karigar-issues/:vchNo/print',
  'PUT /repair-karigar-issues/:vchNo',
  'DELETE /repair-karigar-issues/:vchNo',
  'POST /repair-karigar-receipts',
  'GET /repair-karigar-receipts',
  'GET /repair-karigar-receipts/open-lines',
  'GET /repair-karigar-receipts/:vchNo',
  'GET /repair-karigar-receipts/:vchNo/print',
  'PUT /repair-karigar-receipts/:vchNo',
  'DELETE /repair-karigar-receipts/:vchNo',
  'POST /repair-customer-issues',
  'GET /repair-customer-issues',
  'GET /repair-customer-issues/open-lines',
  'GET /repair-customer-issues/:vchNo',
  'GET /repair-customer-issues/:vchNo/print',
  'PUT /repair-customer-issues/:vchNo',
  'DELETE /repair-customer-issues/:vchNo',
  'GET /repair-images',
  'GET /repair-images/line',
  'GET /repair-images/state',
  'POST /repair-images',
  'DELETE /repair-images',
]);
route('Manufacturing/Karigar Issue', [
  'POST /karigar/issue',
  'GET /karigar/issue-voucher',
  'GET /karigar/issue/:vchNo',
  'PUT /karigar/issue/:vchNo',
  'DELETE /karigar/issue/:vchNo',
]);
route('Manufacturing/Karigar Receive', [
  'POST /karigar/receive',
  'GET /karigar/:ac/balance',
  'GET /karigar/receive/:vchNo',
  'PUT /karigar/receive/:vchNo',
  'DELETE /karigar/receive/:vchNo',
]);
route('Manufacturing/MFG Issue', [
  'POST /mfg/issue',
  'GET /mfg/issue/:vchNo',
  'PUT /mfg/issue/:vchNo',
  'DELETE /mfg/issue/:vchNo',
]);
route('Manufacturing/Setting Isu', [
  'GET /mfg/lot/issue/settings',
  'GET /mfg/lot/issue/list',
  'GET /mfg/lot/issue/sources',
  'GET /mfg/lot/issue/:vchNo',
]);
route('Manufacturing/Setting Rec', [
  'GET /mfg/lot/receive/settings',
  'GET /mfg/lot/receive/list',
  'GET /mfg/lot/receive/sources',
  'GET /mfg/lot/receive/:vchNo',
]);
route('Manufacturing/MFG Receive', [
  'POST /mfg/receive',
  'GET /mfg/receive/:vchNo',
  'PUT /mfg/receive/:vchNo',
  'DELETE /mfg/receive/:vchNo',
]);
route('Manufacturing/Order Issue', [
  'POST /mfg/order-issue',
  'GET /mfg/order-issue/:vchNo',
  'PUT /mfg/order-issue/:vchNo',
  'DELETE /mfg/order-issue/:vchNo',
]);
route('Manufacturing/Job-work Issue', [
  'POST /mfg/jobwork-issue',
  'GET /mfg/jobwork-issue/:vchNo',
  'PUT /mfg/jobwork-issue/:vchNo',
  'DELETE /mfg/jobwork-issue/:vchNo',
]);
route('Manufacturing/Job-work Receive', [
  'POST /mfg/jobwork-receive',
  'GET /mfg/jobwork-receive/:vchNo',
  'PUT /mfg/jobwork-receive/:vchNo',
  'DELETE /mfg/jobwork-receive/:vchNo',
]);
route('Manufacturing/Melting', [
  'POST /melting',
  'GET /melting/:vchNo',
  'PUT /melting/:vchNo',
  'DELETE /melting/:vchNo',
]);
// Shared desktop manufacturing reversal endpoint; conservative mapping requires MFG Issue rights.
route('Manufacturing/MFG Issue', ['DELETE /mfg/:vchNo']);

route('Loans (Dhrn)/Pledge Issue', [
  'POST /dhrn/issue',
  'GET /dhrn/issue/:isuNo',
  'PUT /dhrn/issue/:isuNo',
  'DELETE /dhrn/issue/:isuNo',
  'GET /dhrn/issue-receipt',
  'GET /dhrn/:isuNo/outstanding',
]);
route('Loans (Dhrn)/Pledge Receipt', [
  'POST /dhrn/receipt',
  'GET /dhrn/receipt/:vchNo',
  'PUT /dhrn/receipt/:vchNo',
  'DELETE /dhrn/receipt/:vchNo',
  'GET /dhrn/khata',
]);
route('Loans (Dhrn)/Interest Receipt', [
  'POST /dhrn/interest',
  'GET /dhrn/interest/:vchNo',
  'PUT /dhrn/interest/:vchNo',
  'DELETE /dhrn/interest/:vchNo',
]);
route('Loans (Dhrn)/Loan Received', [
  'POST /loan/received',
  'GET /loan/received/:isuNo',
  'PUT /loan/received/:isuNo',
  'DELETE /loan/received/:isuNo',
]);
route('Loans (Dhrn)/Loan Issue', [
  'POST /loan/issue',
  'GET /loan/issue/:vchNo',
  'PUT /loan/issue/:vchNo',
  'DELETE /loan/issue/:vchNo',
  'GET /loan/:isuNo/outstanding',
]);

route('Membership/Members & Loyalty', ['POST /members', 'POST /members/points', 'GET /members']);
route('Membership/Saving Schemes', [
  'GET /scheme/passbook',
  'POST /scheme/enroll',
  'DELETE /scheme/enroll',
  'POST /scheme/installment',
  'GET /scheme/installment/:vchNo',
  'PUT /scheme/installment/:vchNo',
  'DELETE /scheme/installment/:vchNo',
  'POST /scheme/opening',
  'DELETE /scheme/opening/:vchNo',
  'POST /scheme/maturity',
  'GET /scheme/maturity/:vchNo',
  'DELETE /scheme/maturity/:vchNo',
]);
route('Membership/Gold Adjust', [
  'POST /scheme/gold-adjust',
  'GET /scheme/gold-adjust/:vchNo',
  'DELETE /scheme/gold-adjust/:vchNo',
]);

// MS_AUTO_ITEM with CurMast 'AutoItem' (N219): the group help, the product grid and the save (an update, as the
// desktop's save after DISPLAY_DATA checks the edit right).
route('Masters/Auto Item', [
  'GET /masters/auto-item',
  'GET /masters/auto-item/groups',
  'POST /masters/auto-item',
]);
// MS_EMP (N211): the Employee master's own screen; the generic /masters/employees routes stay for imports.
route('Masters/Employees', [
  'GET /masters/employee-master',
  'GET /masters/employee-master/print',
  'GET /masters/employee-master/accounts',
  'GET /masters/employee-master/:code',
  'POST /masters/employee-master',
  'PUT /masters/employee-master/:code',
  'DELETE /masters/employee-master/:code',
]);
// MS_TAX (N213): the Tax master's own screen, a header row with its component rows per code.
route('Masters/Taxes', [
  'GET /masters/tax-master',
  'GET /masters/tax-master/print',
  'GET /masters/tax-master/accounts',
  'GET /masters/tax-master/:code',
  'POST /masters/tax-master',
  'PUT /masters/tax-master/:code',
  'DELETE /masters/tax-master/:code',
]);
// MS_GROUP (N214): the Item Group master's own screen, with the item update its save makes.
route('Masters/Item Groups', [
  'GET /masters/group-master',
  'GET /masters/group-master/print',
  'GET /masters/group-master/accounts',
  'GET /masters/group-master/trade-types',
  'GET /masters/group-master/:code',
  'POST /masters/group-master',
  'PUT /masters/group-master/:code',
  'DELETE /masters/group-master/:code',
]);
// MS_BOOK (N240): Company → Books, the book header with its posting-account slots.
route('Masters/Books / Series', [
  'GET /masters/books-master',
  'GET /masters/books-master/print',
  'GET /masters/books-master/template',
  'GET /masters/books-master/accounts',
  'GET /masters/books-master/:code',
  'POST /masters/books-master',
  'PUT /masters/books-master/:code',
  'DELETE /masters/books-master/:code',
]);
// MS_PRODUCT with CurMast 'Product' (N215): the Product master's own screen.
route('Masters/Products', [
  'GET /masters/product-master',
  'GET /masters/product-master/:code',
  'POST /masters/product-master',
  'PUT /masters/product-master/:code',
  'DELETE /masters/product-master/:code',
]);
// MS_ADD_MAST (N217): the Address master's own screen.
route('Masters/Addresses', [
  'GET /masters/address-master',
  'GET /masters/address-master/print',
  'GET /masters/address-master/names',
  'GET /masters/address-master/mobile',
  'GET /masters/address-master/:code',
  'POST /masters/address-master',
  'POST /masters/address-master/excel-import',
  'PUT /masters/address-master/:code',
  'DELETE /masters/address-master/:code',
]);
// MS_ITEM (N218): the Item master's own screen, with its Tag Value Update panel.
route('Masters/Items', [
  'GET /masters/item-master',
  'GET /masters/item-master/products',
  'GET /masters/item-master/groups',
  'GET /masters/item-master/:code',
  'POST /masters/item-master',
  'POST /masters/item-master/excel-import',
  'PUT /masters/item-master/:code',
  'DELETE /masters/item-master/:code',
  'POST /masters/item-master/:code/tag-values',
]);
// MS_ACCT (N224): the Party master's own screen, with its helps, Enter checks and photo.
route('Masters/Party (rich)', [
  'GET /masters/party-master',
  'GET /masters/party-master/print',
  'GET /masters/party-master/help/:kind',
  'GET /masters/party-master/copy/:kind',
  'GET /masters/party-master/taken/:kind',
  'GET /masters/party-master/gst-state',
  'GET /masters/party-master/account',
  'GET /masters/party-master/:code',
  'GET /masters/party-master/:code/photo',
  'POST /masters/party-master/:code/photo',
  'POST /masters/party-master/:code/photo/delete',
  'POST /masters/party-master',
  'POST /masters/party-master/excel-import',
  'PUT /masters/party-master/:code',
  'DELETE /masters/party-master/:code',
]);
route('Masters/Opening Balance', [
  'GET /accounts/:acCode/opening',
  'POST /accounts/:acCode/opening',
]);
route('Masters/Labour Update', ['GET /labour-update', 'POST /labour-update']);
route('Masters/Item Weight Slabs', ['GET /labour-slabs', 'POST /labour-slabs']);
route('Masters/Diamond Sizes', [
  'GET /masters/diamond-sizes',
  'POST /masters/diamond-sizes',
  'DELETE /masters/diamond-sizes',
]);
route('Masters/Item Stock Limits', [
  'GET /masters/item-stock-limits',
  'POST /masters/item-stock-limits',
  'DELETE /masters/item-stock-limits',
]);
route('Masters/Companies', [
  'GET /company-identity/states',
  'GET /company-identity/next-code',
  'GET /company-identity/print',
  'PUT /company-identity/lock-date',
  'GET /company-identity/:code',
  'POST /company-identity',
  'PUT /company-identity',
  'DELETE /company-identity/:code', // Ctrl+R "Reset Compnay" below (MS_COMPANY.cs:6477-6480): admin-only, a delete
  'GET /companies/:coCode/reset/preview',
  'POST /companies/:coCode/reset',
]);
route('Masters/Year Create', [
  'GET /years',
  'GET /years/defaults',
  'GET /years/print',
  'POST /years',
]);
route('Masters/Accounts', ['GET /party/:acCode/family']);

route('Reports/Sales Register', [
  'GET /reports/sales-register',
  // WP-11 Sales Report (rpAllReport.ts); /books is the Select Book panel's own list (RP_ALL.cs:11421).
  'GET /reports/sales-report',
  'GET /reports/sales-report/books',
  'GET /reports/sales-report/export.csv',
  'GET /reports/sales-report/export.xlsx',
  'GET /reports/sales-report/export.pdf',
  'GET /reports/sales-report/bills.html',
]);
// WP-14: RP_ALL Order Report on its own caption's USER_SET row (MDI_FORM.cs:7034), never Sales Order (D6).
route('Reports/Order Report', [
  'GET /reports/order-report',
  'GET /reports/order-report/export.csv',
  'GET /reports/order-report/export.xlsx',
  'GET /reports/order-report/export.pdf',
]);
route('Reports/Purchase Register', ['GET /reports/purchase-register']);
// WP-12: the RP_ALL Purchase Rpt screen, City/Area options and exports (routes/purchaseReport.ts).
route('Reports/Purchase Rpt', [
  'GET /reports/purchase-report',
  'GET /reports/purchase-report/options',
  'GET /reports/purchase-report/export.csv',
  'GET /reports/purchase-report/export.xlsx',
  'GET /reports/purchase-report/export.pdf',
]);
route('Reports/Day Book', ['GET /reports/day-book']);
route('Reports/Rojmel', ['GET /reports/rojmel']);
route('Reports/Final Reports', ['GET /reports/final-reports', 'GET /reports/profit-loss']);
route('Reports/Trial Balance', ['GET /reports/trial-balance', 'GET /reports/trial-balance-doc']);
route('Reports/Trial Balance (Full)', ['GET /reports/trial-balance-full']);
route('Reports/Balance Sheet', ['GET /reports/balance-sheet', 'GET /reports/balance-sheet-doc']);
route('Reports/Account Ledger', [
  // RP_LEDR: the canonical screen (view=summary|detail|voucher-summary|ageing) and its three exports,
  // plus the two account-in-path aliases kept for the current screen during the UI migration.
  'GET /reports/account-ledger',
  'GET /reports/account-ledger/export.pdf',
  'GET /reports/account-ledger/export.xlsx',
  'GET /reports/account-ledger/export.csv',
  'GET /reports/account-ledger/:acCode',
  'GET /reports/account-ledger/:acCode/export.pdf',
  // WP-20: the JmaUdr, Gold and Silver prints (RP_LEDR): view right for the data, print right for the exports.
  'GET /reports/account-ledger/jama-udhar',
  'GET /reports/account-ledger/jama-udhar/export.pdf',
  'GET /reports/account-ledger/jama-udhar/export.xlsx',
  'GET /reports/account-ledger/gold-fine',
  'GET /reports/account-ledger/gold-fine/export.pdf',
  'GET /reports/account-ledger/gold-fine/export.xlsx',
  'GET /reports/account-ledger/silver-fine',
  'GET /reports/account-ledger/silver-fine/export.pdf',
  'GET /reports/account-ledger/silver-fine/export.xlsx',
  // WP-R1I: In Out / Ac Sale and Ac Purc (RP_LEDR BtnJmaUdhar_Click, btnPurcRpt_Click).
  'GET /reports/account-ledger/in-out',
  'GET /reports/account-ledger/in-out/export.pdf',
  'GET /reports/account-ledger/in-out/export.xlsx',
  'GET /reports/account-ledger/ac-purc',
  'GET /reports/account-ledger/ac-purc/export.pdf',
  'GET /reports/account-ledger/ac-purc/export.xlsx',
  // WP-R1J: the voucher-wise Gold and Silver summaries (Gold_Summ, Silver_Summ) and the Print Hz question (AcWithWt*).
  'GET /reports/account-ledger/gold-summ',
  'GET /reports/account-ledger/gold-summ/export.pdf',
  'GET /reports/account-ledger/gold-summ/export.xlsx',
  'GET /reports/account-ledger/silver-summ',
  'GET /reports/account-ledger/silver-summ/export.pdf',
  'GET /reports/account-ledger/silver-summ/export.xlsx',
  'GET /reports/account-ledger/with-wt',
  'GET /reports/account-ledger/with-wt/export.pdf',
  'GET /reports/account-ledger/with-wt/export.xlsx',
]);
route('Reports/Account Balances', ['GET /reports/account-balances']);
route('Reports/Outstanding (Debtors/Creditors)', ['GET /reports/outstanding']);
route('Reports/Bill-wise Outstanding', ['GET /reports/bill-outstanding']);
route('Reports/Party Statement', ['GET /reports/party-statement']);
route('Reports/HSN Tax Summary', ['GET /reports/hsn-summary']);
route('Reports/Scheme / Member Adjustments', ['GET /reports/scheme-adjustments']);
route('Reports/Item Stock Ledger', ['GET /reports/item-stock-ledger']);
route('Reports/Monthly Purchase', ['GET /reports/monthly-purchase']);
route('Reports/Purchase by Party', ['GET /reports/purchase-by-party']);
route('Reports/Group Trial Balance', ['GET /reports/group-summary']);
route('Reports/GSTR-2 (Purchase)', ['GET /reports/gstr2', 'GET /reports/gstr2-doc']);
route('Reports/Sales Return Register', ['GET /reports/sales-return-register']);
route('Reports/Karigar Statement', ['GET /reports/karigar-statement']);
route('Reports/Karigar Ledger', [
  'GET /reports/karigar-ledger',
  'GET /reports/karigar-ledger.print',
]);
route('Reports/Rate List', ['GET /reports/rate-list']);
route('Reports/Daily Sales Summary', ['GET /reports/daily-sales']);
route('Reports/Top Items', ['GET /reports/top-items']);
route('Reports/Employee Sales', ['GET /reports/employee-sales']);
route('Reports/Purchase Return Register', ['GET /reports/purchase-return-register']);
route('Reports/Contra Register', ['GET /reports/contra-register']);
route('Reports/Area-wise Outstanding', ['GET /reports/area-outstanding']);
route('Reports/Item-Group Stock', ['GET /reports/item-group-stock']);
route('Reports/Sales GST (Monthly)', ['GET /reports/sales-gst-monthly']);
route('Reports/Bill Aging', ['GET /reports/bill-aging']);
route('Reports/Stock by Location', ['GET /reports/stock-by-location']);
route('Reports/Purchase by Item', ['GET /reports/purchase-by-item']);
route('Reports/Voucher Register', ['GET /reports/voucher-register']);
route('Reports/Sales by Group', ['GET /reports/sales-by-group']);
route('Reports/Cash Day Summary', ['GET /reports/cash-day-summary']);
route('Reports/Customer CRM', ['GET /reports/customer-crm']);
route('Reports/Area-wise Sales', ['GET /reports/area-wise-sales']);
route('Reports/Location-wise Sales', ['GET /reports/location-wise-sales']);
route('Reports/GST Input Register', ['GET /reports/gst-input-register']);
route('Reports/Pledge Outstanding', ['GET /reports/dhrn-outstanding', 'GET /dhrn/os-letter']);
route('Reports/Karigar Balances', ['GET /reports/karigar-balances']);
route('Reports/Stock Valuation', ['GET /reports/stock-valuation']);
route('Reports/Tag-Stock Report', [
  'GET /reports/tag-stock',
  'GET /reports/tag-stock.csv',
  'GET /reports/tag-stock.xlsx',
  'GET /reports/tag-stock/defaults',
  'GET /reports/tag-stock/print',
  'GET /reports/tag-stock/sizes',
  'GET /reports/tag-stock/zoom',
]);
// WP-16: the RP_STOCK Stock Report screen, its drill-down and exports (routes/stockReport.ts), its own rights key.
route('Reports/Stock Report', [
  'GET /reports/stock-report',
  'GET /reports/stock-report/defaults',
  'GET /reports/stock-report/movements',
  'GET /reports/stock-report/zoom',
  'GET /reports/stock-report/item-ledger/items',
  'GET /reports/stock-report/export.csv',
  'GET /reports/stock-report/export.xlsx',
  'GET /reports/stock-report/export.pdf',
  'GET /reports/stock-report/item-ledger',
  'GET /reports/stock-report/item-ledger.pdf',
]);
// WP-18: the RP_HUID screen, its exports and their print gate live in routes/huidReport.ts. The export
// paths are classified read here; the handler itself re-checks the print right (USER_SET.FRM_PRINT) and
// refuses with the desktop guard's shape, `{error:'forbidden', action:'print'}`.
route('Reports/HuId Report', [
  'GET /reports/huid',
  'GET /reports/huid/export.csv',
  'GET /reports/huid/export.xlsx',
  'GET /reports/huid/export.pdf',
  'GET /reports/huid/zoom',
  'GET /reports/huid/defaults',
]);
route('Reports/ItStk Level', ['GET /reports/item-weight-levels']);
route('Reports/Bill Wise Profit', ['GET /reports/bill-profit']);
route('Reports/Physical Stock', ['GET /reports/physical-stock-verify']);
route('Reports/Movement', ['GET /reports/size-movement']);
route('Reports/Tag Estimate', ['GET /reports/tag-estimate']);
route('Reports/Order Zoom', ['GET /reports/order-lot-zoom']);
route('Reports/Old Gold / Exchange', ['GET /reports/old-gold-register']);
route('Reports/Sales by Party', ['GET /reports/sales-by-party']);
route('Reports/Sales by Item', ['GET /reports/sales-by-item']);
route('Reports/Monthly Sales', ['GET /reports/monthly-sales']);
route('Reports/GSTR-1', ['GET /gst/gstr1', 'GET /reports/gstr1', 'GET /reports/gstr1-doc']);
route('Reports/GSTR-3B', ['GET /reports/gstr3b', 'GET /reports/gstr3b-doc']);
route('Reports/Report Layouts (Crystal)', [
  'GET /reports/layouts',
  'GET /reports/layout',
  'GET /reports/render',
]);
route('Reports/Form Layouts (Desktop)', ['GET /forms/layouts', 'GET /forms/layout']);
route('Reports/Last Visit', ['GET /reports/last-visit']);
route('Reports/Address Print', ['GET /reports/address-print']);
route('Reports/Entry Check', [
  'GET /reports/entry-check',
  'GET /reports/entry-check/detail',
  'POST /reports/entry-check/mark-checked',
]);
route('Reports/User Report', ['GET /reports/user-report']);
route('Reports/Dhiran Report', ['GET /reports/dhiran-report']);
route('Reports/Loan Report', ['GET /reports/loan-report']);
route('Reports/Delete Data', ['GET /reports/delete-data']);
route('Reports/Point Report', ['GET /reports/point-report', 'GET /reports/point-report/detail']);
route('Reports/Approval Report', [
  'GET /reports/approval-report',
  'GET /reports/approval-report/export.pdf',
]);
route('Reports/VP Report', ['GET /reports/vp-report']);
route('Reports/Bullion Report', ['GET /reports/bullion-report']);
route('Reports/Karigar Report', ['GET /reports/karigar-report']);
route('Reports/Repair Report', ['GET /reports/repair-report']);
route('Reports/Branch InOut', ['GET /reports/branch-inout']);
route('Reports/Other Item Report', ['GET /reports/other-item-report']);
route('Reports/Design Move', ['GET /reports/design-move', 'GET /reports/design-move/detail']);
route('Reports/Consi Report', ['GET /reports/consi-report', 'GET /reports/consi-report/detail']);
route('Reports/Old Stock', ['GET /reports/old-stock']);
route('Reports/Trading Report', ['GET /reports/trading-report']);
route('Reports/Tour Report', ['GET /reports/tour-report']);
route('Reports/Tour Tag', ['GET /reports/tour-tag']);
route('Reports/Order Track', ['GET /reports/order-track']);
route('Reports/Graph Report', ['GET /reports/graph-report']);
route('Reports/Mfg InOut', ['GET /reports/mfg-inout']);
route('Reports/Mfg Lot IsuRec', ['GET /reports/mfg-lot-isurec']);
route('Reports/Mfg Ledger', ['GET /reports/mfg-ledger', 'GET /reports/mfg-ledger/detail']);
route('Reports/Scheme Monthly Report', ['GET /reports/scheme-monthly']);

const PRINT_ROUTES = new Set<string>([
  ...DATA_REFRESH_PRINT_ROUTES,
  ...BACKUP_POLICY.print,
  'GET /years/print',
  'GET /company-identity/print',
  'GET /masters/party-master/print',
  'GET /masters/employee-master/print',
  'GET /masters/tax-master/print',
  'GET /masters/group-master/print',
  'GET /masters/books-master/print',
  'GET /masters/address-master/print',
  'POST /estimate/pdf',
  'GET /reports/account-ledger/export.pdf',
  'GET /reports/account-ledger/export.xlsx',
  'GET /reports/account-ledger/export.csv',
  'GET /reports/account-ledger/:acCode/export.pdf',
  'GET /reports/account-ledger/jama-udhar/export.pdf',
  'GET /reports/account-ledger/jama-udhar/export.xlsx',
  'GET /reports/account-ledger/gold-fine/export.pdf',
  'GET /reports/account-ledger/gold-fine/export.xlsx',
  'GET /reports/account-ledger/silver-fine/export.pdf',
  'GET /reports/account-ledger/silver-fine/export.xlsx',
  'GET /reports/account-ledger/in-out/export.pdf',
  'GET /reports/account-ledger/in-out/export.xlsx',
  'GET /reports/account-ledger/gold-summ/export.pdf',
  'GET /reports/account-ledger/gold-summ/export.xlsx',
  'GET /reports/account-ledger/silver-summ/export.pdf',
  'GET /reports/account-ledger/silver-summ/export.xlsx',
  'GET /reports/account-ledger/with-wt/export.pdf',
  'GET /reports/account-ledger/with-wt/export.xlsx',
  'GET /tour-orders/confirmation',
  'GET /sales/invoice',
  'GET /sales-quotations/quotation',
  'GET /purchases/invoice',
  'GET /purchase-quotations/quotation',
  'GET /karigar/issue-voucher',
  // TR_WH_SALE.cs:13658-13660: Wh Sales print needs USER_SET.FRM_PRINT; Wh Quotation is the same form.
  'GET /wholesale-sales/:vchNo/print',
  'GET /rate-cut/:vchNo/print', // WP-W1 (G14)
  'GET /wholesale-quotations/:vchNo/print',
  // BtnPrint_Click refuses "You Have No Print Rights....." without FRM_PRINT: TR_SALE.cs:16248-16254,
  // TR_PURC.cs:13541-13548, TR_SALE_RTN.cs:15045-15052, TR_OTH_PURC.cs:3958-3966 (Other Income and Other Purchase).
  'GET /sales/:vchNo/print',
  'GET /purchases/:vchNo/print',
  'GET /sales-returns/:vchNo/print',
  'GET /other-income/:vchNo/print',
  'GET /other-purchase/:vchNo/print',
  'GET /repair-receipts/:vchNo/print',
  'GET /repair-karigar-issues/:vchNo/print',
  'GET /repair-karigar-receipts/:vchNo/print',
  'GET /repair-customer-issues/:vchNo/print',
  'GET /sales/credit-note',
  'GET /sales/order-confirmation',
  'GET /sales/quotation',
  'GET /finance/receipt-voucher',
  'GET /finance/payment-voucher',
  'GET /finance/cheque-print',
  'GET /dhrn/issue-receipt',
  'GET /scheme/passbook',
  'GET /dhrn/khata',
  'GET /einvoice/export.xlsx',
  'POST /einvoice/credit-note/irn',
  'POST /e-credit-notes/:vchNo/irn/cancel',
  'GET /e-credit-notes/:vchNo/print',
  'POST /e-invoices/:vchNo/irn',
  'POST /e-invoices/:vchNo/irn/cancel',
  'GET /e-invoices/:vchNo/print',
  'GET /utilities/data-export/download',
  'POST /stock/tag-print-screen/print',
  'GET /stock/tag-print-screen/labels',
  'POST /integrations/notify',
  'GET /reports/tag-stock.csv',
  'GET /reports/tag-stock.xlsx',
  'GET /reports/tag-stock/print',
  'GET /reports/karigar-ledger.print',
  ...GST_CASH_BANK_PRINT_ROUTES,
  ...CRYSTAL_PRINT_ROUTES,
  'GET /reports/sales-report/export.csv',
  'GET /reports/sales-report/export.xlsx',
  'GET /reports/sales-report/export.pdf',
  'GET /reports/sales-report/bills.html',
  'GET /reports/stock-report/export.csv',
  'GET /reports/stock-report/export.xlsx',
  'GET /reports/stock-report/export.pdf',
  'GET /reports/purchase-report/export.csv',
  'GET /reports/purchase-report/export.xlsx',
  'GET /reports/purchase-report/export.pdf',
  'GET /reports/order-report/export.csv',
  'GET /reports/order-report/export.xlsx',
  'GET /reports/order-report/export.pdf',
  'GET /reports/approval-report/export.pdf',
  'GET /reports/gstr2-doc',
  'GET /reports/gstr1-doc',
  'GET /reports/gstr3b-doc',
  'GET /reports/trial-balance-doc',
  'GET /reports/balance-sheet-doc',
  'GET /reports/render',
  'GET /fine-jv/:vchNo/print',
  // Purchase Rtn prints on FRM_PRINT (TR_KR_ISU.cs:5434 {{UserPrint}}), not on view (N245, G257).
  'GET /purchase-returns/:vchNo/print',
  // TR_SL_ORD_ADJ.cs:3796-3800: OrderCancelVch needs the print right.
  'GET /order-cancel/:vchNo/print',
  // TR_CONTRA.cs:3000-3004: Contra and Journal documents are printed from the same form as Fine JV.
  'GET /contra/:vchNo/print',
  'GET /journal/:vchNo/print',
  // MS_RATE.cs:1834-1838: RateRpt needs print rights.
  'GET /daily-rate/print',
  // TR_TAG_CAN.cs:5390-5393: TagCanBill needs print rights.
  'GET /stock/tag-cancel/:vchNo/print',
  'GET /stock/stock-adjust/:vchNo/print',
  'POST /stock/tag-opening/:vchNo/print', // The label print and Exel (TR_TAG_OPBL.cs:11477-11479, :12647).
  'POST /stock/tag-opening/excel',
  'GET /stock/tag-opening/:vchNo/renumber/print',
  ...APPROVAL_PRINT_ROUTES,
]);

const UPDATE_POST_ROUTES = new Set([
  'POST /reports/tag-stock/adjust', // BtnAdjust and F1 of RP_TAG rewrite saved voucher lines
  'POST /sales/print-files/default',
  ...WHOLESALE_UPDATE_POSTS,
  'POST /stock/tag-print-screen/default-file',
  'POST /stock/tag-opening/:vchNo/renumber',
  'POST /stock/tag-opening/default-file', // Set rewrites PRINT_MAST, as UT_TAG_PRINT's (TR_TAG_OPBL.cs:12345).
  'POST /masters/item-master/:code/tag-values',
  'POST /masters/auto-item',
  'POST /stock/tag-image',
  'POST /sales-orders/:vchNo/image',
  'POST /sales-orders/:vchNo/design-issue', // F1 in DelDate (TR_SALE_ORD.cs:7297-7303)
  'POST /tour-orders/:vchNo/image',
  'POST /masters/design-book/image',
  'POST /repair-images',
  'POST /admin/users/:loginName/update',
  'POST /admin/users/:loginName/rights',
  'POST /admin/users/:loginName/form-rights',
  'POST /admin/users/:loginName/menu-rights',
  'POST /admin/users/:loginName/password-reset',
  'POST /utilities/vch-renumber/apply',
  'POST /utilities/data-refresh',
  'POST /utilities/data-export/mark-exported',
  'POST /utilities/data-export/reset-flags',
  'POST /settings',
  'POST /settings/urd-books',
  'POST /shop-settings',
  'POST /shop-settings/columns',
  'POST /accounts/:acCode/opening',
  'POST /labour-update',
  'POST /labour-slabs',
  'POST /masters/diamond-sizes',
  'POST /masters/item-stock-limits',
  'POST /years/carry-forward',
  'POST /stock/physical-reconcile',
  'POST /bank-recon/clear',
  'POST /einvoice/:vchNo',
  'POST /einvoice/irn',
  'POST /einvoice/gsp-test',
  'POST /einvoice/:vchNo/cancel',
  'POST /year-end/close',
  'POST /reports/entry-check/mark-checked',
]);

const READ_POST_ROUTES = new Set([
  'POST /sales-returns/:vchNo/incoming-labour-observation',
  'POST /sales-returns/:vchNo/incoming-labour-replay',
  'POST /sales-returns/:vchNo/incoming-bill-replay',
  'POST /sales-returns/:vchNo/incoming-replay',
  'POST /year-end/preview',
  'POST /utilities/estimate-reset/preview',
  'POST /utilities/data-import/lite/preview',
  ...BACKUP_POLICY.readPost,
  // Reads only: the framework asserts a preview writes nothing, and the diff it returns is what the operator
  // reviews before any apply exists.
  'POST /utilities/data-repair/:id/preview',
]);

// A POST that removes or rewrites historical rows is a delete, not a create, so a delegated (non-admin) grant of
// this form can never apply a repair on View alone, as the previous `create` classification allowed.
const DELETE_POST_ROUTES = new Set([
  'POST /companies/:coCode/reset',
  'POST /purchases/:vchNo/delete-stray-link',
  'POST /utilities/data-repair/:id/apply',
  'POST /utilities/estimate-reset/apply',
  ...BACKUP_POLICY.deletePost,
]);

const ADMIN_ONLY = new Set([
  ...SHOP_SETTINGS,
  'GET /audit',
  'GET /ops/metrics',
  'GET /ops/invariants',
  ...BACKUP_POLICY.adminOnly,
  'GET /admin/users',
  'POST /admin/users',
  'POST /admin/users/:loginName/update',
  'DELETE /admin/users/:loginName',
  'POST /admin/users/:loginName/rights',
  'GET /admin/form-catalog',
  'GET /admin/users/:loginName/form-rights',
  'POST /admin/users/:loginName/form-rights',
  'GET /admin/users/:loginName/menu-rights',
  'POST /admin/users/:loginName/menu-rights',
  'POST /admin/users/:loginName/password-reset',
  'POST /admin/companies/:coCode/provision',
  // A company reset deletes a whole company (MS_COMPANY.cs:6477-6480); the named company is not the session's.
  'GET /companies/:coCode/reset/preview',
  'POST /companies/:coCode/reset',
  'GET /utilities/vch-renumber/preview',
  'POST /utilities/vch-renumber/apply',
  'POST /utilities/data-refresh',
  'GET /utilities/data-repair/operations',
  'POST /utilities/data-repair/:id/preview',
  'POST /utilities/data-repair/:id/apply',
  'GET /utilities/data-repair/runs',
]);

/**
 * Admin-only routes that must STILL validate the requested business scope.
 *
 * Most admin routes are scope-free by nature: a user list or a metrics scrape belongs to no company. A data
 * repair does the opposite — it rewrites one company's ledger, stock and serials — so dropping scope
 * validation for it would let an administrator's request name a company/location/year the session never
 * selected. `NO_BUSINESS_SCOPE` therefore subtracts these rather than inheriting all of `ADMIN_ONLY`.
 */
const SCOPED_ADMIN_ONLY = new Set([
  ...SHOP_SETTINGS,
  'GET /utilities/data-repair/operations',
  'POST /utilities/data-repair/:id/preview',
  'POST /utilities/data-repair/:id/apply',
  'GET /utilities/data-repair/runs',
]);

const NO_BUSINESS_SCOPE = new Set([
  'GET /company-identity/states',
  'GET /company-identity/next-code',
  'GET /company-identity/:code',
  'POST /company-identity',
  'PUT /company-identity',
  'DELETE /company-identity/:code',
  'GET /audit',
  'GET /ops/metrics',
  'GET /ops/invariants',
  'POST /years',
  ...[...ADMIN_ONLY].filter((key) => !SCOPED_ADMIN_ONLY.has(key)),
]);

const normalizeMethod = (method: string): string =>
  method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();

function actionFor(key: string, method: string): RouteAction {
  if (PRINT_ROUTES.has(key)) return 'print';
  if (UPDATE_POST_ROUTES.has(key)) return 'update';
  if (DELETE_POST_ROUTES.has(key)) return 'delete';
  if (READ_POST_ROUTES.has(key)) return 'read';
  switch (method) {
    case 'GET':
      return 'read';
    case 'POST':
      return 'create';
    case 'PUT':
    case 'PATCH':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      throw new Error(`unsupported route method: ${method}`);
  }
}

export function routePolicyFor(methodInput: string, path: string): RoutePolicy | undefined {
  const method = normalizeMethod(methodInput);
  const key = `${method} ${path}`;
  if (PUBLIC.has(key)) return { kind: 'public', businessScope: false };
  if (SYSTEM.has(key)) return { kind: 'system', businessScope: false };
  if (SIGNED_IN_SCOPED.has(key)) return { kind: 'system', businessScope: true };

  if (
    path === '/masters/:name' ||
    path === '/masters/:name/meta' ||
    path === '/masters/:name/import'
  ) {
    return {
      kind: 'form',
      form: '@master',
      action: actionFor(key, method),
      businessScope: true,
    };
  }

  if (
    method === 'GET' &&
    (path === '/reports/:report/filters' ||
      path === '/reports/:report/export.csv' ||
      path === '/reports/:report/export.xlsx' ||
      // N54: server-built report PDF, print on the report's own form like the other exports.
      path === '/reports/:report/export.pdf')
  ) {
    return {
      kind: 'form',
      form: '@report',
      action: path === '/reports/:report/filters' ? 'read' : 'print',
      businessScope: true,
    };
  }

  const form = formRoutes.get(key);
  if (!form) return undefined;
  return {
    kind: 'form',
    form,
    action: actionFor(key, method),
    adminOnly: ADMIN_ONLY.has(key),
    businessScope: !NO_BUSINESS_SCOPE.has(key),
  };
}

export function resolvePolicyForm(
  policy: RoutePolicy,
  params: Record<string, unknown> | undefined,
): string | undefined {
  if (policy.form === '@master') {
    const name = String(params?.name ?? '');
    return MASTER_FORM_BY_NAME[name];
  }
  if (policy.form === '@report') return reportFormForSlug(params?.report);
  return policy.form;
}

export function isRouteAuthorizedMarker(value: unknown): boolean {
  return value === true;
}
