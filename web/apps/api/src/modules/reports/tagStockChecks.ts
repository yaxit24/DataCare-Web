import { round, sumRounded } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import { tagStockColumns, type TagStockColumn } from './tagStockColumns.js';
import { TagStockValidationError, type TagStockFilters, type TagStockScope } from './tagStock.js';
import { tagLessTwiceRows, zeroTagIdRows } from './tagStockSql.js';

/**
 * The two data checks of the desktop Tag Stock form's difference panel (RP_TAG `pnlDiff`, :2923-2941), which the
 * desktop reveals with a double click on its bottom panel (:9650-9660): "Zero Tag Id" and "Tag Less 2 Time". Both are
 * read-only lists that say which tag rows need a look; the repair buttons of the panel (btnAdjust and the other
 * check boxes) are not part of this item.
 *
 *   zero-tag-id    chkZeroId_Click (:10169-10185). The year's MAIN_STOCK rows of the session location whose tag
 *                  number is not the item sentinel 'N' and whose tag id (VCH_SRNO) is 0, UNION ALL the rows with
 *                  the same conditions whose tag number has six characters or fewer (:10180); the data type and
 *                  the Product selector narrow both arms. Ordered by voucher date and tag number and shown in the
 *                  form's own grid with its footer. UNION ALL keeps a row that fits both arms twice, in the grid
 *                  and in the footer, as the desktop does.
 *   tag-less-twice chkDoubelTag_Click -> Dgv_Adj_Feel (:3154-3262). Every tag (and tag id) that has more than one
 *                  '-' movement in the location, the books APR ISU and SALES ORDER not counted (:3218), is listed
 *                  with each of its '-' rows (:3226), the most repeated first, then by voucher date, book and number.
 *                  The desktop reads no year here, so neither does this.
 *
 * The desktop builds the first query by string concatenation; every value here is a bound parameter (tagStockSql.ts).
 */
export type TagStockCheckKind = 'zero-tag-id' | 'tag-less-twice';
export const TAG_STOCK_CHECKS: readonly TagStockCheckKind[] = ['zero-tag-id', 'tag-less-twice'];

/**
 * The query of `GET /reports/tag-stock/checks`: the check, the Product selector (:10180 B.PR_CODE) and the data type
 * the report accepts. Nothing else is read; a location, a tab or a date is refused (engineering-standards section 3).
 */
export const checksQuerySchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    required: ['check'],
    properties: {
      check: { type: 'string', enum: [...TAG_STOCK_CHECKS] },
      prCode: { type: 'string', minLength: 1, maxLength: 40 },
      dataType: { type: 'string', enum: ['A', 'B', 'C'] },
    },
  },
} as const;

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
  prisma: TxBudgetPrisma,
  tenantId: string,
  scope: TagStockScope,
  check: TagStockCheckKind,
  filters: TagStockFilters,
): Promise<TagStockCheckResult> {
  return withTxBudget(prisma, tenantId, 'read', async (tx) => {
    if (check === 'zero-tag-id') {
      const raw = await zeroTagIdRows(tx, {
        coCode: scope.CO_CODE,
        lcCode: scope.LC_CODE,
        coYear: scope.CO_YEAR ?? '',
        ...(filters.dataType && filters.dataType !== 'C' ? { dataType: filters.dataType } : {}),
        ...(filters.prCode ? { prCode: filters.prCode } : {}),
      });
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
      // The footer sums the rows shown, each total added exactly and rounded once at its stage.
      const sum = (key: 'pcs' | 'grossWt' | 'netWt' | 'lbrAmt' | 'othAmt' | 'mrp', dp: number) =>
        sumRounded(
          rows.map((r) => r[key]),
          dp,
        );
      return {
        check,
        columns: tagStockColumns('all', 'tag'),
        rows,
        totals: {
          count: rows.length,
          qty: rows.length,
          pcs: sum('pcs', 3),
          grossWt: sum('grossWt', 3),
          netWt: sum('netWt', 3),
          lbrAmt: sum('lbrAmt', 2),
          othAmt: sum('othAmt', 2),
          mrp: sum('mrp', 2),
        },
      };
    }
    const raw = await tagLessTwiceRows(tx, { coCode: scope.CO_CODE, lcCode: scope.LC_CODE });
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
