import { reportDataType } from '../reportDataType.js';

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
 * The comparison is exact, as Crystal's is: a book (or stock row) whose type is blank or NULL, or a voucher with no
 * BOOK_DATA row, matches neither A nor B and is listed only by an All session. (The web's other typed reports read a
 * blank type as A, reportDataType.ts; RP_ALL follows its own formula. Web-written books are always A or B,
 * seedCompany.ts and booksMaster.ts, so a blank type comes only from imported data.)
 *
 * The type is the server session's (app.ts sessionDataType), never a request value: the route passes
 * `readScope(req).dataType`. Only the literals A and B produce a predicate, inlined from that whitelist.
 */
export type RpAllDataType = 'A' | 'B' | undefined;

/** `BOOK_DATA.DATA_TYPE` of the row's own book; `alias` is a trusted alias with tenant_id/CO_CODE/LC_CODE/CO_BOOK. */
export function bookTypePredicate(type: unknown, alias: string): string | null {
  const t = reportDataType(type);
  if (!t) return null;
  // The template links BOOK_DATA on company, location and book (SaleReport.xml, WhSalesIsuRec.xml); a company-wide
  // ('00' or blank) row stands in when the location has none, as the web's book resolver reads it.
  return `(SELECT btrim(bt."DATA_TYPE") FROM "BOOK_DATA" bt
      WHERE bt.tenant_id=${alias}.tenant_id AND bt."CO_CODE"=${alias}."CO_CODE" AND bt."CO_BOOK"=${alias}."CO_BOOK"
        AND (bt."LC_CODE"=${alias}."LC_CODE" OR bt."LC_CODE"='00' OR bt."LC_CODE" IS NULL OR btrim(bt."LC_CODE")='')
      ORDER BY CASE WHEN bt."LC_CODE"=${alias}."LC_CODE" THEN 0 ELSE 1 END, bt.row_id LIMIT 1) = '${t}'`;
}

/** A table's own DATA_TYPE column, exact (Counter Sales reads `{MAIN_STOCK.DATA_TYPE}`); `column` is trusted SQL. */
export function rowTypePredicate(type: unknown, column: string): string | null {
  const t = reportDataType(type);
  return t ? `btrim(${column}) = '${t}'` : null;
}
