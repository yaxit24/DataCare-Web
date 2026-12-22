import type { Tx } from '../shared/txBudget.js';

/**
 * The reads of the other check boxes of the Tag Stock difference panel (RP_TAG.cs:9875-10110). Each statement is the
 * desktop's own, with bound parameters and one order for equal rows (row_id). The desktop reads no year in any of them.
 */
type Row = Record<string, unknown>;
export interface CheckScope {
  coCode: string;
  lcCode: string;
}

/** chkTagLessNotStk_Click (:9875-9902), "Tag Less But Tag Id Diff": '-' rows whose tag number and id no entry has. */
export const tagIdDiffRows = (tx: Tx, s: CheckScope): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."CO_BOOK" AS book, c."BOOK_NAME" AS "bookName", a."VCH_NO" AS "vchNo",
            a."VCH_DATE"::date::text AS "vchDate", a."TAG_NO" AS "tagNo", b."TAG_NO" AS tag,
            c."MAIN_BOOK" AS "mainBook", a."ITM_PCS" AS pcs, a."ITM_GWT" AS "grossWt"
       FROM "MAIN_STOCK" a
       LEFT JOIN "BAR_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                             AND b."TAG_NO"=a."TAG_NO" AND b."VCH_SRNO"=a."VCH_SRNO"
       LEFT JOIN "BOOK_DATA" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE"
                              AND c."CO_BOOK"=a."CO_BOOK"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."TAG_NO"<>'N' AND a."ITM_SIGN"='-' AND b."TAG_NO" IS NULL
      ORDER BY a."VCH_DATE", a."CO_BOOK", a.row_id`,
    s.coCode,
    s.lcCode,
  );

/** chkTagNotInBarDetl_Click (:9904-9931), "Tag Not In BarDetail": every movement of a number that has no entry. */
export const tagNotInDetailRows = (tx: Tx, s: CheckScope): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."CO_BOOK" AS book, a."BOOK_NAME" AS "bookName", a."VCH_NO" AS "vchNo",
            a."VCH_DATE"::date::text AS "vchDate", a."TAG_NO" AS "tagNo", b."TAG_NO" AS tag,
            a."ITM_PCS" AS pcs, a."ITM_GWT" AS "grossWt"
       FROM "MAIN_STOCK" a
       LEFT JOIN "BAR_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                             AND b."TAG_NO"=a."TAG_NO"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."TAG_NO"<>'N' AND b."TAG_NO" IS NULL
      ORDER BY a."CO_BOOK", a.row_id`,
    s.coCode,
    s.lcCode,
  );

/** chkItDiff_Click (:9933-9960), "Tag Sam But It Code Diff": one tag and id that came in and went out as two items. */
export const itemDiffRows = (tx: Tx, s: CheckScope): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."CO_BOOK" AS "inBook", b."CO_BOOK" AS book, a."VCH_NO" AS "stkVchNo", b."VCH_NO" AS "vchNo",
            a."TAG_NO" AS "tagNo", b."TAG_NO" AS "slTag", a."IT_CODE" AS "inItCode", b."IT_CODE" AS "slItCode"
       FROM "MAIN_STOCK" a
       JOIN "MAIN_STOCK" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."TAG_NO"=a."TAG_NO"
                          AND b."VCH_SRNO"=a."VCH_SRNO"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."ITM_SIGN"='+' AND b."ITM_SIGN"='-'
        AND a."IT_CODE"<>b."IT_CODE" AND a."TAG_NO"<>'N'
      ORDER BY a."TAG_NO", a.row_id, b.row_id`,
    s.coCode,
    s.lcCode,
  );

/** chkTagPcsDiff_Click (:10031-10058), "Tag Pcs And Sl Pcs Diff". */
export const pcsDiffRows = (tx: Tx, s: CheckScope): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."CO_BOOK" AS book, a."VCH_NO" AS "vchNo", a."TAG_NO" AS "tagNo", a."ITM_PCS" AS pcs,
            b."ITM_PCS" AS "tagPcs"
       FROM "MAIN_STOCK" a
       JOIN "BAR_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                        AND b."TAG_NO"=a."TAG_NO" AND b."VCH_SRNO"=a."VCH_SRNO"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."ITM_SIGN"='-' AND a."ITM_PCS"<>b."ITM_PCS"
      ORDER BY a."CO_BOOK", a."VCH_NO", a."TAG_NO", a.row_id`,
    s.coCode,
    s.lcCode,
  );

/** chkSlWtDiff_Click (:9962-10029), "Tag Wt And Sl Wt Diff": the outward tags whose gross + net is not the entry's. */
export const weightDiffRows = (
  tx: Tx,
  s: CheckScope,
  tags: string[],
  prCode: string,
): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."TAG_NO" AS "tagNo", a."ITM_GWT" AS "stkGwt", b."ITM_GWT" AS "slGwt",
            a."ITM_GWT"-b."ITM_GWT" AS "gDiff", a."ITM_NWT" AS "stkNwt", b."ITM_NWT" AS "slNwt",
            a."ITM_NWT"-b."ITM_NWT" AS "nDiff", b."VCH_TYPE" AS "vchType", b."VCH_NO" AS "vchNo", b."CO_BOOK" AS book
       FROM "MAIN_STOCK" b
       JOIN "BAR_DETL" a ON a.tenant_id=b.tenant_id AND a."CO_CODE"=b."CO_CODE" AND a."LC_CODE"=b."LC_CODE"
                        AND a."TAG_NO"=b."TAG_NO" AND a."VCH_SRNO"=b."VCH_SRNO"
                        AND a."ITM_GWT"+a."ITM_NWT"<>b."ITM_GWT"+b."ITM_NWT"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND ($4='' OR a."PR_CODE"=$4)
        AND b."ITM_SIGN"='-' AND b."TAG_NO"<>'N' AND a."TAG_NO"=ANY($3::text[])
      ORDER BY b."VCH_TYPE", b."VCH_NO", b."TAG_NO", b.row_id`,
    s.coCode,
    s.lcCode,
    tags,
    prCode,
  );

/** chkDuplicatTag_Click over the stock on screen (:10060-10100): a number entered twice under one id and voucher type. */
export const duplicateStockRows = (
  tx: Tx,
  s: CheckScope,
  tags: string[],
  prCode: string,
): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."CO_CODE" AS "coCode", a."VCH_TYPE" AS "vchType", a."TAG_NO" AS "tagNo", 1 AS qty,
            a."VCH_SRNO"::float8 AS "tagId"
       FROM "BAR_DETL" a
       LEFT JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND ($4='' OR b."PR_CODE"=$4) AND a."TAG_NO"=ANY($3::text[])
      GROUP BY a."CO_CODE", a."VCH_TYPE", a."TAG_NO", a."VCH_SRNO" HAVING count(*)>1
      ORDER BY a."TAG_NO", a."VCH_SRNO"`,
    s.coCode,
    s.lcCode,
    tags,
    prCode,
  );

/** chkDuplicatTag_Click with no stock on screen (:10102-10109): the same over every entry, by item. */
export const duplicateRows = (tx: Tx, s: CheckScope): Promise<Row[]> =>
  tx.$queryRawUnsafe<Row[]>(
    `SELECT a."IT_CODE" AS "itCode", a."TAG_NO" AS "tagNo", a."VCH_SRNO"::float8 AS "tagId", count(*)::int AS record
       FROM "BAR_DETL" a
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."TAG_NO"<>'N'
      GROUP BY a."IT_CODE", a."TAG_NO", a."VCH_SRNO" HAVING count(*)>1 ORDER BY a."TAG_NO", a."VCH_SRNO"`,
    s.coCode,
    s.lcCode,
  );
