import type { RefreshVoucherScope } from '../finance/contraRefresh.js';

/**
 * Data Refresh > Account on a year an older desktop build wrote (B269).
 *
 * The desktop's Account button rebuilds every posting in the running program's shape. On such a year that rewrites rows whose
 * money is right, so the web shows the differences and refuses the repair of the family. Each test below reads a mark the
 * current source never writes, so a year saved by it (or by the web, which copies it) is never refused.
 */
export interface OlderBuildTest {
  /** Counts the year's rows of the older shape; $1 tenant, $2 company, $3 location, $4 year. */
  sql: string;
  /** What the operator reads: why the repair is not applied. */
  reason: (rows: number) => string;
}

const books = (mainBooks: string) =>
  `SELECT 1 FROM "BOOK_DATA" b
    WHERE b.tenant_id=p.tenant_id AND b."CO_CODE"=p."CO_CODE" AND b."LC_CODE"=p."LC_CODE" AND b."CO_BOOK"=p."CO_BOOK"
      AND btrim(b."CO_BOOK") NOT IN ('000','888') AND upper(btrim(coalesce(b."MAIN_BOOK",''))) ${mainBooks}`;
const YEAR = `p.tenant_id=$1 AND p."CO_CODE"=$2 AND p."LC_CODE"=$3 AND p."CO_YEAR"=$4`;

/** What follows the voucher's own identity in LEDR_KEY: the row code, with STR(SR_NO) before or after it on some rows. */
const TAIL = `substring(p."LEDR_KEY" from length(concat(p."CO_CODE",p."LC_CODE",p."CO_YEAR",p."CO_BOOK",p."VCH_NO"))+1)`;

export const OLDER_BUILD_TESTS: Readonly<Record<string, OlderBuildTest>> = {
  /**
   * Cash_Rojmel names the party in AC_CODE and the cash account in LD_CODE on row 01 of a CASH REC book and row 04 of a CASH
   * PAY book (Ac_Rojmel.cs:181, :187); the older build held the two the other way round. The row's own CASH_DATA line says
   * which code is the party. Bank books always agreed, and their row 04 is a kasar row, so they are not read.
   */
  'cash-bank': {
    sql: `SELECT count(*)::int AS n FROM "ROJ_MEL_DATA" p
            JOIN "CASH_DATA" c ON c.tenant_id=p.tenant_id AND c."CO_CODE"=p."CO_CODE" AND c."LC_CODE"=p."LC_CODE"
             AND c."CO_YEAR"=p."CO_YEAR" AND c."CO_BOOK"=p."CO_BOOK" AND c."VCH_NO"=p."VCH_NO"
             AND c."SR_NO"::int::text=btrim(substring(${TAIL} from 3))
           WHERE ${YEAR}
             AND (   (left(${TAIL},2)='01' AND EXISTS (${books("='CASH REC'")}))
                  OR (left(${TAIL},2)='04' AND EXISTS (${books("='CASH PAY'")})))
             AND btrim(coalesce(c."AC_CODE",''))<>''
             AND btrim(coalesce(p."LD_CODE",''))=btrim(c."AC_CODE")
             AND btrim(coalesce(p."AC_CODE",'')) NOT IN ('',btrim(c."AC_CODE"))`,
    reason: (rows) =>
      `Not applied: an older version of the desktop program wrote this year's cash day book, with the party and the cash account of a cash entry the other way round (${rows} ${rows === 1 ? 'entry' : 'entries'}). The amounts do not depend on it. Applying would rewrite those entries, so Cash/Bank is only shown for this year and nothing is changed.`,
  },
  /**
   * Sales_Ledr posts the sold goods under leg 07 (line) or 08 (book) and the tax under 09 (Ac_Ledr.cs:90-94); 02 to 06 belong
   * to its UAE branch (:66-88). The older build posted the goods under 02 (line) or 03 (book) and the tax under 04, on every
   * sale. A line leg is STR(SR_NO)+code, a book leg the code alone (saleLedger.ts).
   */
  sales: {
    sql: `SELECT count(*)::int AS n FROM "AC_DATA" p
           WHERE ${YEAR} AND EXISTS (${books("='SALES'")})
             AND rtrim(${TAIL}) ~ '^(03|04| +[0-9]+02)$'`,
    reason: (rows) =>
      `Not applied: an older version of the desktop program wrote this year's sales and numbered their ledger lines differently (${rows} ${rows === 1 ? 'line' : 'lines'}). Applying would give those lines new numbers without correcting any money, so Sales is only shown for this year and nothing is changed.`,
  },
};

/** Why the family's repair is refused on this year, or undefined when it may be applied. */
export async function olderBuildRefusalTx(
  tx: any,
  family: string,
  scope: Omit<RefreshVoucherScope, 'coBook'>,
): Promise<string | undefined> {
  const test = OLDER_BUILD_TESTS[family];
  if (!test) return undefined;
  const [found]: Array<{ n: number }> = await tx.$queryRawUnsafe(
    test.sql,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
  );
  return found && found.n > 0 ? test.reason(found.n) : undefined;
}
