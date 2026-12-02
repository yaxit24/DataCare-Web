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
