/**
 * Which accounts are parties, in SQL (Balance TrFr and Year-End Close write their openings, the Account Ledger reads them).
 *
 * The desktop's Ac Balance carries the accounts with `AC_MAIN_GR < '3'` (BtmSchm.cs:2768-2786), the main group taken from
 * the account's AC_GROUP row when it has one: BtmSchm.cs:2733 copies it into AC_MAST before reading. An account with no
 * AC_MAST row is not a party.
 */

/**
 * SQL: the account behind `alias` (an AC_DATA-like row with CO_CODE and AC_CODE) is a party. One account at a time,
 * for a writer that tests the rows of one year; a reader of every year uses `partyAccountCodesSql`.
 */
export function isPartySql(alias: string): string {
  return `coalesce((SELECT CASE WHEN g."AC_GR" IS NOT NULL THEN g."AC_MAIN_GR" ELSE m."AC_MAIN_GR" END
                 FROM "AC_MAST" m
                 LEFT JOIN LATERAL (SELECT x."AC_GR", x."AC_MAIN_GR" FROM "AC_GROUP" x
                                     WHERE x."CO_CODE"=m."CO_CODE" AND x."AC_GR"=m."AC_GR" LIMIT 1) g ON true
                WHERE m."CO_CODE"=${alias}."CO_CODE" AND m."AC_CODE"=${alias}."AC_CODE" LIMIT 1) < '3', false)`;
}

/**
 * SQL (a subquery without parentheses): the AC_CODEs of the party accounts of one company, the set `isPartySql` tests
 * a row at a time. It does not depend on the outer row, so `d."AC_CODE" IN (...)` is evaluated once and hashed, however
 * many AC_DATA rows the reader scans. `company` is a bind placeholder (`$1`).
 */
export function partyAccountCodesSql(company: string): string {
  return `SELECT pm."AC_CODE"
            FROM "AC_MAST" pm
            LEFT JOIN LATERAL (SELECT x."AC_GR", x."AC_MAIN_GR" FROM "AC_GROUP" x
                                WHERE x."CO_CODE"=pm."CO_CODE" AND x."AC_GR"=pm."AC_GR" LIMIT 1) pg ON true
           WHERE pm."CO_CODE"=${company}
             AND (CASE WHEN pg."AC_GR" IS NOT NULL THEN pg."AC_MAIN_GR" ELSE pm."AC_MAIN_GR" END) < '3'`;
}
