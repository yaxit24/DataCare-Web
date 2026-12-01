import { bookDataTypeSql, dataTypeSql } from '../reportDataType.js';

/**
 * The session data type of an RP_ALL run (B10). Every Sales, Purchase and Order click handler ends its formula with
 *
 *   if (MsDataType = "A") CurFormula += " and {BOOK_DATA.DATA_TYPE} = 'A'"
 *   else if (MsDataType = "B") CurFormula += " and {BOOK_DATA.DATA_TYPE} = 'B'"
 *
 * (RP_ALL.cs:7653-7660 Sales Report, :7803 Sales Reg, :7919 Item Wise, :7978 Purc Report, :8039, :8112, :8405,
 * :8471, :8537, :9106, :9179, :9647, :9763, :10965, :11236, :11789, :11875, :11991, :12175, :12568, :12633), and
 * Counter Sales tests its own `{MAIN_STOCK.DATA_TYPE}` (:11706-11712). All (C) adds nothing.
 *
 * The type is the server session's (app.ts sessionDataType), never a request value: the route passes
 * `readScope(req).dataType`. Only the literals A and B produce a predicate (reportDataType.ts); a blank book type
 * reads as A, the documented rule every other report follows.
 */
export type RpAllDataType = 'A' | 'B' | undefined;

const strip = (sql: string): string | null => (sql ? sql.replace(/^\s*AND\s+/, '') : null);

/** `BOOK_DATA.DATA_TYPE` of the row's own book; `alias` is a trusted alias with tenant_id/CO_CODE/LC_CODE/CO_BOOK. */
export function bookTypePredicate(type: unknown, alias: string): string | null {
  return strip(bookDataTypeSql(type, alias));
}

/** A table's own DATA_TYPE column (Counter Sales reads `{MAIN_STOCK.DATA_TYPE}`); `column` is trusted SQL. */
export function rowTypePredicate(type: unknown, column: string): string | null {
  return strip(dataTypeSql(type, column));
}
