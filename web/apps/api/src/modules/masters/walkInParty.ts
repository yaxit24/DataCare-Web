/**
 * The walk-in (counter) party: the one account whose name the operator types on a Wh Sales or Tour Sales bill, so the
 * cursor goes to the name box after it (`tAcCode.Text == "00045"`, TR_WH_SALE.cs:14683-14686, TR_TOUR_SALE.cs:12362).
 * 00045 is the desktop installer chart's CASH SALES A/C. A web-provisioned company holds the same role as WALKIN
 * (seedCompany.ts SYSTEM_ACCOUNTS), the account a Lite import maps 00045 to (dataImportLite.ts INSTALLER_ACCOUNTS).
 * The account lookup carries the answer (`isWalkIn`), so the screens never hold the codes. Desktop-adaptations.md,
 * "Wh Sales Party Enter".
 */
const WALK_IN_ACCOUNT_CODES: ReadonlySet<string> = new Set(['00045', 'WALKIN']);

export const isWalkInAccount = (code: unknown): boolean =>
  typeof code === 'string' && WALK_IN_ACCOUNT_CODES.has(code.trim().toUpperCase());

/**
 * The order counter party 00020 ORDER ADVANCE, the desktop's walk-in of a Sales Order: a new order opens with it, the name is
 * typed, and the cash limit is not asked for it (`tAcCode.Text == "00020"`, TR_SALE_ORD.cs:8447, :8967, :10499, :11715). A
 * web-provisioned company holds it as ORDADV (seedCompany.ts, dataImportLite.ts INSTALLER_ACCOUNTS).
 */
export const ORDER_COUNTER_ACCOUNTS: readonly string[] = ['00020', 'ORDADV'];
export const isOrderCounterAccount = (code: unknown): boolean =>
  typeof code === 'string' && ORDER_COUNTER_ACCOUNTS.includes(code.trim().toUpperCase());
