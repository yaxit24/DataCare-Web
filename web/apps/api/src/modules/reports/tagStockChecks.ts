import { round, sumRounded } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import { tagStockColumns, type TagStockColumn } from './tagStockColumns.js';
import {
  TAG_STOCK_TABS,
  TagStockValidationError,
  tagStockReport,
  type TagStockFilters,
  type TagStockScope,
  type TagStockTab,
} from './tagStock.js';
import {
  duplicateRows,
  duplicateStockRows,
  itemDiffRows,
  pcsDiffRows,
  tagIdDiffRows,
  tagNotInDetailRows,
  weightDiffRows,
} from './tagStockCheckSql.js';
import { tagLessTwiceRows, zeroTagIdRows } from './tagStockSql.js';

/**
 * The data checks of the desktop Tag Stock form's difference panel (RP_TAG `pnlDiff`, :2923-2941), which the
 * desktop reveals with a double click on its bottom panel (:9602-9611). Each is a read-only list that says which tag
 * rows need a look; the panel's Adjust button repairs two of them (tagStockAdjust.ts). The panel's ninth box, "Present
 * Sl And Stock Both", has no query on the desktop (chkslandStk_Click only clears the others, :9859-9869), so it is not
 * offered.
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
 *   tag-id-diff, tag-not-in-detail, item-diff, pcs-diff
 *                  read every movement of the location (tagStockCheckSql.ts).
 *   wt-diff        compares the tags of the Out list on screen; without one the desktop says "Please Select Outword
 *                  Tag List First And Try...." (:10027).
 *   duplicate      reads the tags of the Stock or Mrp list on screen, or every entry when there is none (:10072-10109).
 *
 * The desktop builds the first query by string concatenation; every value here is a bound parameter (tagStockSql.ts).
 */
export const TAG_STOCK_CHECKS = [
  'zero-tag-id',
  'tag-less-twice',
  'tag-id-diff',
  'wt-diff',
  'item-diff',
  'pcs-diff',
  'duplicate',
  'tag-not-in-detail',
] as const;
export type TagStockCheckKind = (typeof TAG_STOCK_CHECKS)[number];

/** MsgBox of chkSlWtDiff_Click when the Out list is not on screen (:10027). */
export const OUT_LIST_FIRST = 'Please Select Outword Tag List First And Try....';

const LIST_KEYS = ['fromDate', 'toDate', 'sysDate', 'itCode', 'grCode', 'itType', 'tagNo', 'size'];

/**
 * The query of `GET /reports/tag-stock/checks`: the check, the Product selector (:10180 B.PR_CODE), the data type
 * the report accepts and, for the two checks that read the list on screen, that list's own mode, dates and selectors.
 * A location is refused (engineering-standards section 3).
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
      tab: { type: 'string', enum: [...TAG_STOCK_TABS] },
      bookCode: { type: 'string', minLength: 1, maxLength: 40 },
      search: { type: 'string', minLength: 1, maxLength: 40 },
      ...Object.fromEntries(
        LIST_KEYS.map((key) => [key, { type: 'string', minLength: 1, maxLength: 40 }]),
      ),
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

const TAG = col('tagNo', 'TagNo');
const VCH_NO = col('vchNo', 'VchNo');
const BOOK = col('book', 'Book');
const PCS: TagStockColumn = { ...col('pcs', 'Pcs', 'int'), total: true };
const wt = (key: string, header: string, total = false): TagStockColumn => ({
  ...col(key, header, 'wt'),
  ...(total ? { total } : {}),
});
const LISTED = [
  col('srNo', 'SrNo', 'int'),
  BOOK,
  col('bookName', 'BookName'),
  VCH_NO,
  col('vchDate', 'VchDate', 'date'),
  TAG,
];

/** The aliases of each desktop SELECT, in its order (tagStockCheckSql.ts). */
const LIST_COLUMNS: Readonly<Record<string, TagStockColumn[]>> = {
  'tag-id-diff': [
    ...LISTED,
    col('tag', 'Tag'),
    col('mainBook', 'MainBook'),
    PCS,
    wt('grossWt', 'ITM_GWT'),
  ],
  'tag-not-in-detail': [...LISTED, col('tag', 'BarDtlTag'), PCS, wt('grossWt', 'Gwt')],
  'item-diff': [
    col('inBook', 'InBook'),
    BOOK,
    col('stkVchNo', 'StkVchNo'),
    VCH_NO,
    col('tagNo', 'InTag'),
    col('slTag', 'SlTag'),
    col('inItCode', 'InItCode'),
    col('slItCode', 'SlItCode'),
  ],
  'pcs-diff': [
    BOOK,
    VCH_NO,
    col('tagNo', 'TAG_NO'),
    col('pcs', 'ITM_PCS', 'int'),
    col('tagPcs', 'ITM_PCS1', 'int'),
  ],
  'wt-diff': [
    col('tagNo', 'StkTag'),
    wt('stkGwt', 'StkGwt', true),
    wt('slGwt', 'SlGwt', true),
    wt('gDiff', 'GDiff'),
    wt('stkNwt', 'StkNwt', true),
    wt('slNwt', 'SlNwt', true),
    wt('nDiff', 'NDiff'),
    col('vchType', 'VchTyp'),
    VCH_NO,
    BOOK,
  ],
  'duplicate-stock': [
    col('coCode', 'CoCode'),
    col('vchType', 'VchTyp'),
    TAG,
    col('qty', 'Qty', 'int'),
    col('tagId', 'TagId', 'int'),
  ],
  duplicate: [
    col('itCode', 'IT_CODE'),
    col('tagNo', 'TAG_NO'),
    col('tagId', 'VCH_SRNO', 'int'),
    col('record', 'Record', 'int'),
  ],
};

/** The rows of a list check under its columns: numbers as numbers, text as stored, the row number counted here. */
function listed(
  check: TagStockCheckKind,
  raw: Array<Record<string, unknown>>,
  columns: TagStockColumn[] = LIST_COLUMNS[check]!,
): TagStockCheckResult {
  const rows = raw.map((r, i) =>
    Object.fromEntries(
      columns.map((c) => [
        c.key,
        c.key === 'srNo'
          ? i + 1
          : c.kind === 'wt'
            ? round(n(r[c.key]), 3)
            : c.kind === 'int'
              ? n(r[c.key])
              : s(r[c.key]),
      ]),
    ),
  );
  const totals = Object.fromEntries(
    columns
      .filter((c) => c.total)
      .map((c) => [
        c.key,
        sumRounded(
          rows.map((r) => Number(r[c.key])),
          3,
        ),
      ]),
  );
  return { check, columns, rows, totals };
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v) || 0);
const s = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export async function tagStockCheck(
  prisma: TxBudgetPrisma,
  tenantId: string,
  scope: TagStockScope,
  check: TagStockCheckKind,
  filters: TagStockFilters,
  /** The mode of the list on screen, for the checks that read it. */
  tab?: TagStockTab,
): Promise<TagStockCheckResult> {
  // The two checks over the list on screen read that list again, by the query it was asked with.
  const at = { coCode: scope.CO_CODE, lcCode: scope.LC_CODE };
  if (check === 'wt-diff' && tab !== 'out') throw new TagStockValidationError(OUT_LIST_FIRST);
  const onScreen =
    check === 'wt-diff' || (check === 'duplicate' && (tab === 'stock' || tab === 'mrp'))
      ? await tagStockReport(prisma, tenantId, scope, tab!, filters)
      : null;
  const tags = (onScreen?.rows ?? []).map((r) => String((r as { tagNo?: unknown }).tagNo ?? ''));
  return withTxBudget(prisma, tenantId, 'read', async (tx) => {
    if (check === 'tag-id-diff') return listed(check, await tagIdDiffRows(tx, at));
    if (check === 'tag-not-in-detail') return listed(check, await tagNotInDetailRows(tx, at));
    if (check === 'item-diff') return listed(check, await itemDiffRows(tx, at));
    if (check === 'pcs-diff') return listed(check, await pcsDiffRows(tx, at));
    if (check === 'wt-diff')
      return listed(check, await weightDiffRows(tx, at, tags, filters.prCode ?? ''));
    if (check === 'duplicate')
      return onScreen
        ? listed(
            check,
            await duplicateStockRows(tx, at, tags, filters.prCode ?? ''),
            LIST_COLUMNS['duplicate-stock'],
          )
        : listed(check, await duplicateRows(tx, at));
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
