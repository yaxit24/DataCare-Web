import type { Tx } from '../shared/txBudget.js';

/**
 * The raw reads of the Tag Stock data checks and the Counter print (desktop RP_TAG), kept apart from the modules that
 * shape their answers so the SQL is reviewed in one place (engineering-standards section 5): every value is a bound
 * parameter, no identifier is interpolated, and the rows come back typed. Business scope is passed in by the caller;
 * RLS still scopes the tenant.
 */

/** One MAIN_STOCK row as the Zero Tag Id grid reads it (RP_TAG.cs:10180). */
export interface ZeroTagIdRaw {
  lcCode: string | null;
  vchType: string | null;
  vchNo: string | null;
  vchDate: string | null;
  tagNo: string | null;
  itCode: string | null;
  counter: string | null;
  design: string | null;
  size: string | null;
  pcs: unknown;
  grossWt: unknown;
  netWt: unknown;
  lbrRate: unknown;
  lbrAmt: unknown;
  othAmt: unknown;
  mrp: unknown;
  tagId: unknown;
  sign: string | null;
}

export interface ZeroTagIdScope {
  coCode: string;
  lcCode: string;
  coYear: string;
  /** A or B; blank and C read both (the desktop omits the condition for C, :10180). */
  dataType?: string;
  /** The Product selector (B.PR_CODE). */
  prCode?: string;
}

/**
 * chkZeroId_Click (RP_TAG.cs:10180): the year's MAIN_STOCK rows of the location whose tag number is not the item
 * sentinel 'N' and whose tag id (VCH_SRNO) is 0, UNION ALL the rows with the same conditions whose tag number is six
 * characters or fewer, ordered by voucher date and tag number. UNION ALL keeps a row that fits both arms twice.
 * `length(rtrim(..))` is SQL Server's LEN, which does not count trailing blanks.
 */
export async function zeroTagIdRows(tx: Tx, scope: ZeroTagIdScope): Promise<ZeroTagIdRaw[]> {
  const params: string[] = [scope.coCode, scope.lcCode, scope.coYear];
  const where = [`a."CO_CODE"=$1`, `a."LC_CODE"=$2`, `a."CO_YEAR"=$3`];
  if (scope.dataType) {
    params.push(scope.dataType);
    where.push(`a."DATA_TYPE"=$${params.length}`);
  }
  if (scope.prCode) {
    params.push(scope.prCode);
    where.push(`b."PR_CODE"=$${params.length}`);
  }
  where.push(`a."TAG_NO"<>'N'`);
  const arm = (condition: string): string => `
    SELECT a."LC_CODE" AS "lcCode", a."VCH_TYPE" AS "vchType", a."VCH_NO" AS "vchNo",
           a."VCH_DATE"::date::text AS "vchDate", a."TAG_NO" AS "tagNo", a."IT_CODE" AS "itCode",
           a."TBL_CODE" AS counter, a."DESIGN_NO" AS design, a."ITM_SIZE" AS size,
           a."ITM_PCS" AS pcs, a."ITM_GWT" AS "grossWt", a."ITM_NWT" AS "netWt",
           a."LBR_RATE" AS "lbrRate", a."LBR_AMT" AS "lbrAmt", a."OTH_AMT" AS "othAmt",
           a."ITM_MRP" AS mrp, a."VCH_SRNO"::float8 AS "tagId", a."ITM_SIGN" AS sign,
           a.row_id AS "rowId"
      FROM "MAIN_STOCK" a
      LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
     WHERE ${where.join(' AND ')} AND ${condition}`;
  return tx.$queryRawUnsafe<ZeroTagIdRaw[]>(
    `SELECT z.* FROM (${arm(`a."VCH_SRNO"=0`)}
      UNION ALL ${arm(`length(rtrim(a."TAG_NO"))<=6`)}) z
      ORDER BY z."vchDate", z."tagNo", z."rowId"`,
    ...params,
  );
}

/** One '-' movement of a tag that left more than once (Dgv_Adj_Feel, RP_TAG.cs:3218-3262). */
export interface TagLessTwiceRaw {
  tagNo: string | null;
  tagId: unknown;
  book: string | null;
  bookName: string | null;
  vchNo: string | null;
  vchDate: string | null;
  rowSr: unknown;
  itCode: string | null;
  tblCode: string | null;
  grossWt: unknown;
}

/**
 * Every tag (with its tag id) that has more than one '-' movement in the location, the books APR ISU and SALES ORDER
 * not counted (:3218), with each of its '-' rows (:3226), the most repeated first, then by date, book and number. The
 * desktop reads no year here, so neither does this.
 */
export async function tagLessTwiceRows(
  tx: Tx,
  scope: { coCode: string; lcCode: string },
): Promise<TagLessTwiceRaw[]> {
  return tx.$queryRawUnsafe<TagLessTwiceRaw[]>(
    `WITH twice AS (
       SELECT "TAG_NO", "VCH_SRNO", count(*) AS cnt
         FROM "MAIN_STOCK"
        WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "ITM_SIGN"='-' AND "TAG_NO"<>'N'
          AND coalesce("BOOK_NAME",'') NOT IN ('APR ISU','SALES ORDER')
        GROUP BY "TAG_NO", "VCH_SRNO" HAVING count(*) > 1)
     SELECT a."TAG_NO" AS "tagNo", a."VCH_SRNO"::float8 AS "tagId", a."CO_BOOK" AS book,
            b."BOOK_NAME" AS "bookName", a."VCH_NO" AS "vchNo", a."VCH_DATE"::date::text AS "vchDate",
            a."SR_NO"::float8 AS "rowSr", a."IT_CODE" AS "itCode", a."TBL_CODE" AS "tblCode",
            a."ITM_GWT" AS "grossWt"
       FROM "MAIN_STOCK" a
       JOIN twice t ON t."TAG_NO"=a."TAG_NO" AND t."VCH_SRNO"=a."VCH_SRNO"
       LEFT JOIN "BOOK_DATA" b ON b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE" AND b."CO_BOOK"=a."CO_BOOK"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."ITM_SIGN"='-'
      ORDER BY t.cnt DESC, a."TAG_NO", a."VCH_SRNO", a."VCH_DATE", a."CO_BOOK", a."VCH_NO", a.row_id`,
    scope.coCode,
    scope.lcCode,
  );
}

/** TABLE_MAST code and name of the company: the counter group header of both Counter templates. */
export async function counterNameRows(
  tx: Tx,
  coCode: string,
): Promise<Array<{ code: string | null; name: string | null }>> {
  return tx.$queryRawUnsafe<Array<{ code: string | null; name: string | null }>>(
    `SELECT btrim("TABLE_CODE") AS code, max(btrim("TABLE_NAME")) AS name FROM "TABLE_MAST"
      WHERE "CO_CODE"=$1 GROUP BY btrim("TABLE_CODE")`,
    coCode,
  );
}
