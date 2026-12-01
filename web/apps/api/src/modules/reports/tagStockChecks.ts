import { round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { tagStockColumns, type TagStockColumn } from './tagStockColumns.js';
import { TagStockValidationError, type TagStockFilters, type TagStockScope } from './tagStock.js';

/**
 * The two data checks of the desktop Tag Stock form's difference panel (RP_TAG `pnlDiff`, :2923-2941), which the
 * desktop reveals with a double click on its bottom panel (:9650-9660): "Zero Tag Id" and "Tag Less 2 Time". Both are
 * read-only lists that say which tag rows need a look; the repair buttons of the panel (btnAdjust and the other
 * check boxes) are not part of this item.
 *
 *   zero-tag-id    chkZeroId_Click (:10169-10185). The year's MAIN_STOCK rows of the session location whose tag
 *                  number is not the item sentinel 'N' and whose tag id (VCH_SRNO) is 0, plus (UNION ALL) the rows whose
 *                  tag number has six characters or fewer; the data type and the Product selector narrow it.
 *                  Ordered by voucher date and tag number, and shown in the form's own grid with its footer.
 *   tag-less-twice chkDoubelTag_Click -> Dgv_Adj_Feel (:3154-3262). Every tag (and tag id) that has more than one
 *                  '-' movement in the location, the books APR ISU and SALES ORDER not counted (:3218), is listed
 *                  with each of its '-' rows (:3226), the most repeated first, then by voucher date, book and number.
 *                  The desktop reads no year here, so neither does this.
 *
 * The desktop builds the first query by string concatenation; every value here is a bound parameter. A row that fits
 * both arms of the first check is listed once (the desktop's UNION ALL lists it twice).
 */
export type TagStockCheckKind = 'zero-tag-id' | 'tag-less-twice';
export const TAG_STOCK_CHECKS: readonly TagStockCheckKind[] = ['zero-tag-id', 'tag-less-twice'];

export function parseCheckKind(value: unknown): TagStockCheckKind {
  const kind = String(value ?? '');
  if (!(TAG_STOCK_CHECKS as readonly string[]).includes(kind))
    throw new TagStockValidationError(`check must be one of ${TAG_STOCK_CHECKS.join(', ')}`);
  return kind as TagStockCheckKind;
}

export interface TagStockCheckResult {
  check: TagStockCheckKind;
  columns: TagStockColumn[];
  rows: Array<Record<string, string | number | null>>;
  totals: Record<string, number>;
}

const col = (
  key: string,
  header: string,
  kind: TagStockColumn['kind'] = 'text',
): TagStockColumn => ({
  key,
  header,
  kind,
});

/** The columns of the Tag Less 2 Time grid (DGV_ADJUST, RP_TAG.cs:3183-3217); MainBook stays hidden (:3216). */
export const TAG_LESS_TWICE_COLUMNS: TagStockColumn[] = [
  col('srNo', 'Sr', 'int'),
  col('tagNo', 'TagNo'),
  col('tagId', 'TagId', 'int'),
  col('book', 'Book'),
  col('bookName', 'BookName'),
  col('vchNo', 'VchNo'),
  col('vchDate', 'VchDate', 'date'),
  col('rowSr', 'RowSr', 'int'),
  col('itCode', 'ItCode'),
  col('tblCode', 'TblCode'),
  col('grossWt', 'GrWt', 'wt'),
];

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v) || 0);
const s = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export async function tagStockCheck(
  prisma: any,
  tenantId: string,
  scope: TagStockScope,
  check: TagStockCheckKind,
  filters: TagStockFilters,
): Promise<TagStockCheckResult> {
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const year = scope.CO_YEAR ?? '';
    const dataType = filters.dataType && filters.dataType !== 'C' ? filters.dataType : undefined;
    if (check === 'zero-tag-id') {
      const params: unknown[] = [scope.CO_CODE, scope.LC_CODE, year];
      const where = [`a."CO_CODE"=$1`, `a."LC_CODE"=$2`, `a."CO_YEAR"=$3`];
      if (dataType) {
        params.push(dataType);
        where.push(`a."DATA_TYPE"=$${params.length}`);
      }
      if (filters.prCode) {
        params.push(filters.prCode);
        where.push(`b."PR_CODE"=$${params.length}`);
      }
      where.push(`a."TAG_NO"<>'N'`, `(a."VCH_SRNO"=0 OR length(a."TAG_NO")<=6)`);
      const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT a."LC_CODE" AS "lcCode", a."VCH_TYPE" AS "vchType", a."VCH_NO" AS "vchNo",
                a."VCH_DATE"::date::text AS "vchDate", a."TAG_NO" AS "tagNo", a."IT_CODE" AS "itCode",
                a."TBL_CODE" AS counter, a."DESIGN_NO" AS design, a."ITM_SIZE" AS size,
                a."ITM_PCS" AS pcs, a."ITM_GWT" AS "grossWt", a."ITM_NWT" AS "netWt",
                a."LBR_RATE" AS "lbrRate", a."LBR_AMT" AS "lbrAmt", a."OTH_AMT" AS "othAmt",
                a."ITM_MRP" AS mrp, a."VCH_SRNO"::float8 AS "tagId", a."ITM_SIGN" AS sign
           FROM "MAIN_STOCK" a
           LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
          WHERE ${where.join(' AND ')}
          ORDER BY a."VCH_DATE", a."TAG_NO", a.row_id`,
        ...params,
      );
      const rows = raw.map((r) => ({
        lcCode: s(r.lcCode),
        vchType: s(r.vchType),
        vchNo: s(r.vchNo),
        vchDate: s(r.vchDate),
        tagNo: String(r.tagNo ?? ''),
        itCode: String(r.itCode ?? ''),
        counter: s(r.counter),
        design: s(r.design),
        size: s(r.size),
        qty: 1,
        pcs: n(r.pcs),
        grossWt: n(r.grossWt),
        netWt: n(r.netWt),
        lbrRate: n(r.lbrRate),
        lbrPrc: 0,
        lbrAmt: n(r.lbrAmt),
        othAmt: n(r.othAmt),
        mrp: n(r.mrp),
        krName: '',
        tagId: r.tagId === null || r.tagId === undefined ? null : Number(r.tagId),
        sign: s(r.sign),
        empIsu: null,
        safeName: null,
      }));
      const sum = (key: 'pcs' | 'grossWt' | 'netWt' | 'lbrAmt' | 'othAmt' | 'mrp') =>
        rows.reduce((t, r) => t + r[key], 0);
      return {
        check,
        columns: tagStockColumns('all', 'tag'),
        rows,
        totals: {
          count: rows.length,
          qty: rows.length,
          pcs: round(sum('pcs'), 3),
          grossWt: round(sum('grossWt'), 3),
          netWt: round(sum('netWt'), 3),
          lbrAmt: round(sum('lbrAmt'), 2),
          othAmt: round(sum('othAmt'), 2),
          mrp: round(sum('mrp'), 2),
        },
      };
    }
    const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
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
      scope.CO_CODE,
      scope.LC_CODE,
    );
    const rows = raw.map((r, i) => ({
      srNo: i + 1,
      tagNo: String(r.tagNo ?? ''),
      tagId: r.tagId === null || r.tagId === undefined ? null : Number(r.tagId),
      book: s(r.book),
      bookName: s(r.bookName),
      vchNo: s(r.vchNo),
      vchDate: s(r.vchDate),
      rowSr: n(r.rowSr),
      itCode: s(r.itCode),
      tblCode: s(r.tblCode),
      grossWt: round(n(r.grossWt), 3),
    }));
    const totals: Record<string, number> = {};
    return { check, columns: TAG_LESS_TWICE_COLUMNS, rows, totals };
  });
}
