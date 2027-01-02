import { approvalOutInYearSql } from '../shared/carriedOpenRows.js';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';
import {
  r2,
  r3,
  tagStockColumns,
  tagStockCsv,
  type TagStockColumn,
  type TagStockTab,
  type TagStockView,
} from './tagStockColumns.js';

export { tagStockCsv, tagStockColumns };
export type { TagStockColumn, TagStockTab, TagStockView };

/**
 * Tag Stock report: the desktop RP_TAG "Tag Wise" selections (RP_TAG.cs:3977-4325), read-only.
 *
 *   in    BAR_DETL creation rows dated From..To (not every positive movement)               :4009
 *   out   MAIN_STOCK minus movements dated From..To joined to their tag, by voucher        :4070
 *   stock tags whose signed movement sum is > 0 up to To (the stock rule)                   :4124, :4187
 *   mrp   stock with ITM_MRP <> 0 (negative MRP counts)                                      :4152
 *   apr   APR_DETL 'APR ISU' (or 'EMP ISU') rows with ISU_REC = 'N', joined to BAR_DETL      :4216, :4227
 *   all   the signed movement history of the year, dates ignored when a tag no is given      :4278, :4286
 *
 * Every mode excludes the item-level sentinel tag 'N', is scoped to the session company and (unless the location
 * selector is blank) the location, and covers EVERY selected row: no row cap, totals summed over all rows.
 * The stock rule sums VCH_SRNO (the tag instance id) with the movement sign, per (company, location, tag, id,
 * item), over the movements of the session year dated up to To. The `view` option is the desktop Tag Summ /
 * Product Stk grouping computed on the same selection (no shared staging table, unlike TAG_SUM_DATA).
 * Text filters are bound parameters, never concatenated (RP_TAG.cs:4136 concatenates them).
 */
export class TagStockValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TagStockValidationError';
  }
}

export interface TagStockScope {
  CO_CODE: string;
  LC_CODE: string;
  /** The session financial year; movements of another year never balance a tag (RP_TAG.cs:4124 A.CO_YEAR). */
  CO_YEAR?: string;
  /** The desktop location box is shown (MsLcBoxShow); no web setting carries it yet, so routes leave it off. */
  allowAllLocations?: boolean;
}
export interface TagStockFilters {
  /**
   * Location selector. Honoured only when the scope allows it (`allowAllLocations`, the desktop MsLcBoxShow box,
   * RP_TAG.cs:3311, :3701): then '' = every location of the company and a code = that location. Otherwise the
   * session location is always used, so a blank or foreign value never widens the read.
   */
  lcCode?: string;
  fromDate?: string;
  toDate?: string;
  /** The system date the Day column counts from; defaults to the database current date. */
  sysDate?: string;
  /** A, B or C. 'C' (and undefined) = no data-type filter (RP_TAG.cs:4009). */
  dataType?: string;
  tblCode?: string;
  itCode?: string;
  prCode?: string;
  grCode?: string;
  itType?: string;
  tagNo?: string;
  size?: string;
  /** Book code of the voucher book (CO_BOOK). */
  bookCode?: string;
  /** Tag no contains (the desktop search box over the bound grid); totals follow it. */
  search?: string;
  empIsuLess?: boolean;
  /** Apr: 'employee' is the desktop "Tour Outword Stock Show....?" = Yes (EMP ISU issues). */
  aprKind?: 'party' | 'employee';
  /** MsDesignHelp = Y: design order instead of tag order. */
  designHelp?: boolean;
  /**
   * Apr only: the answer Yes to "Report With Other Detail Item Name..." (RP_TAG.cs:4221, ItemSub_Detl :3890). The rows
   * also carry the BAR_IDTL items 1 to 5 of each tag (It1..It5, with pieces and weight), the four HM ids and GrCode.
   */
  otherItems?: boolean;
  view?: TagStockView;
}
export interface TagStockRow {
  /** A tag carried from an earlier year (no voucher of the session year): it does not zoom. */
  carried?: boolean;
  lcCode: string | null;
  vchType: string | null;
  vchNo: string | null;
  vchDate: string | null;
  day: number | null;
  tagNo: string;
  tagId: number | null;
  itCode: string;
  itName: string | null;
  counter: string | null;
  design: string | null;
  style: string | null;
  size: string | null;
  qty: number;
  pcs: number;
  grossWt: number;
  netWt: number;
  fine: number;
  lbrRate: number;
  lbrPrc: number;
  lbrAmt: number;
  othAmt: number;
  prCost: number;
  mrp: number;
  krName: string | null;
  remark: string | null;
  book: string | null;
  bookName: string | null;
  acCode: string | null;
  sign: string | null;
  empIsu: string | null;
  safeName: string | null;
  partyName: string | null;
  empName: string | null;
  itType: string | null;
  prCode: string | null;
  prName: string | null;
  /** Compatibility names kept for earlier callers. */
  designNo: string | null;
  tblCode: string | null;
  /** Apr with other detail items (RP_TAG.cs:3890): BAR_IDTL item n of the tag, its pieces and gross weight, and the HM ids. */
  [otherItem: string]: unknown;
}
export interface TagStockSummaryRow {
  key: string;
  name: string;
  itType: string | null;
  qty: number;
  pcs: number;
  grossWt: number;
  netWt: number;
}
export interface TagStockTotals {
  count: number;
  qty: number;
  pcs: number;
  grossWt: number;
  netWt: number;
  fine: number;
  lbrAmt: number;
  othAmt: number;
  prCost: number;
  mrp: number;
}
export interface TagStockReport {
  tab: TagStockTab;
  view: TagStockView;
  columns: TagStockColumn[];
  rows: Array<TagStockRow | TagStockSummaryRow>;
  totals: TagStockTotals;
  /** Apr only: employee ("tour") issues exist, so the screen asks the desktop prompt. */
  hasEmpIssue?: boolean;
}

export const TAG_STOCK_TABS: readonly TagStockTab[] = ['in', 'out', 'stock', 'mrp', 'apr', 'all'];
const VIEWS: readonly TagStockView[] = ['tag', 'item', 'product'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const text = (v: unknown, name: string, max = 50): string | undefined => {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  if (s.length > max) throw new TagStockValidationError(`${name} is too long`);
  return s === '' ? undefined : s;
};
const isoDate = (v: unknown, name: string): string | undefined => {
  const s = text(v, name, 10);
  if (s === undefined) return undefined;
  const ok =
    ISO.test(s) &&
    !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
    new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  if (!ok) throw new TagStockValidationError(`${name} must be a valid date (YYYY-MM-DD)`);
  return s;
};

/** Validates the raw query of the HTTP routes (fail closed: an unknown mode or grouping is a 400, not stock). */
const QUERY_KEYS = new Set([
  'tab',
  'view',
  'aprKind',
  'dataType',
  'fromDate',
  'toDate',
  'sysDate',
  'tblCode',
  'itCode',
  'prCode',
  'grCode',
  'itType',
  'tagNo',
  'size',
  'bookCode',
  'search',
  'empIsuLess',
  'designHelp',
  'otherItems',
  'lcCode',
]);

export function parseTagStockQuery(q: Record<string, unknown>): {
  tab: TagStockTab;
  filters: TagStockFilters;
} {
  const unknown = Object.keys(q).filter((k) => !QUERY_KEYS.has(k) && q[k] !== undefined);
  if (unknown.length)
    throw new TagStockValidationError(`Tag Stock cannot filter by ${unknown.join(', ')}`);
  const tabRaw = String(q.tab ?? 'stock');
  if (!(TAG_STOCK_TABS as readonly string[]).includes(tabRaw))
    throw new TagStockValidationError(`tab must be one of ${TAG_STOCK_TABS.join(', ')}`);
  const viewRaw = String(q.view ?? 'tag');
  if (!(VIEWS as readonly string[]).includes(viewRaw))
    throw new TagStockValidationError(`view must be one of ${VIEWS.join(', ')}`);
  const aprRaw = String(q.aprKind ?? 'party');
  if (aprRaw !== 'party' && aprRaw !== 'employee')
    throw new TagStockValidationError('aprKind must be party or employee');
  const dt = text(q.dataType, 'dataType', 1)?.toUpperCase();
  if (dt && !['A', 'B', 'C'].includes(dt))
    throw new TagStockValidationError('dataType must be A, B or C');
  const flag = (v: unknown) => v === true || v === '1' || v === 'true' || v === 'Y';
  const filters: TagStockFilters = {
    fromDate: isoDate(q.fromDate, 'fromDate'),
    toDate: isoDate(q.toDate, 'toDate'),
    sysDate: isoDate(q.sysDate, 'sysDate'),
    dataType: dt,
    tblCode: text(q.tblCode, 'tblCode'),
    itCode: text(q.itCode, 'itCode'),
    prCode: text(q.prCode, 'prCode'),
    grCode: text(q.grCode, 'grCode'),
    itType: text(q.itType, 'itType')?.toUpperCase(),
    tagNo: text(q.tagNo, 'tagNo'),
    size: text(q.size, 'size'),
    bookCode: text(q.bookCode, 'bookCode'),
    search: text(q.search, 'search'),
    empIsuLess: flag(q.empIsuLess),
    aprKind: aprRaw,
    designHelp: flag(q.designHelp),
    otherItems: flag(q.otherItems),
    view: viewRaw as TagStockView,
  };
  // The location selector is present-but-blank for "every location".
  if (Object.prototype.hasOwnProperty.call(q, 'lcCode'))
    filters.lcCode = text(q.lcCode, 'lcCode') ?? '';
  return { tab: tabRaw as TagStockTab, filters };
}

const N = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const S = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** STK_DATE is stored as 'YYYY-MM-DD' text; anything else counts as unknown instead of failing the report. */
const stkDate = (alias: string): string =>
  `(CASE WHEN ${alias}."STK_DATE" ~ '^\\d{4}-\\d{2}-\\d{2}' THEN substr(${alias}."STK_DATE",1,10)::date END)`;

class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** The select list shared by every mode: the same aliases, with per-mode expressions. */
interface Cols {
  lcCode: string;
  vchType: string;
  vchNo: string;
  vchDate: string;
  day: string;
  tagNo: string;
  itCode: string;
  counter: string;
  design: string;
  style: string;
  size: string;
  pcs: string;
  gwt: string;
  nwt: string;
  fine: string;
  lbrRate: string;
  lbrPrc: string;
  lbrAmt: string;
  othAmt: string;
  prCost: string;
  mrp: string;
  krName: string;
  remark: string;
  book: string;
  bookName: string;
  acCode: string;
  tagId: string;
  sign: string;
  empIsu: string;
  party: string;
  emp: string;
}
const num = (e: string): string => `coalesce(${e},0)::float8`;
function selectList(k: Cols): string {
  return `${k.lcCode} AS "lcCode", ${k.vchType} AS "vchType", ${k.vchNo} AS "vchNo",
    to_char(${k.vchDate},'YYYY-MM-DD') AS "vchDate", ${k.day} AS "day", ${k.tagNo} AS "tagNo",
    ${k.itCode} AS "itCode", ${k.counter} AS "counter", ${k.design} AS "design", ${k.style} AS "style",
    ${k.size} AS "size", ${num(k.pcs)} AS "pcs", ${num(k.gwt)} AS "grossWt", ${num(k.nwt)} AS "netWt",
    ${num(k.fine)} AS "fine", ${num(k.lbrRate)} AS "lbrRate", ${num(k.lbrPrc)} AS "lbrPrc",
    ${num(k.lbrAmt)} AS "lbrAmt", ${num(k.othAmt)} AS "othAmt", ${num(k.prCost)} AS "prCost",
    ${num(k.mrp)} AS "mrp", ${k.krName} AS "krName", ${k.remark} AS "remark", ${k.book} AS "book",
    ${k.bookName} AS "bookName", ${k.acCode} AS "acCode", ${k.tagId} AS "tagId", ${k.sign} AS "sign",
    ${k.empIsu} AS "empIsu", ${k.party} AS "partyName", ${k.emp} AS "empName",
    b."IT_NAME" AS "itName", b."IT_TYPE" AS "itType", b."PR_CODE" AS "prCode", b."SAFE_NAME" AS "safeName",
    (SELECT p."PR_NAME" FROM "PRODUCT_MAST" p WHERE p."CO_CODE"=b."CO_CODE" AND p."PR_CODE"=b."PR_CODE" LIMIT 1) AS "prName"`;
}
const fromC = (c: string): Cols => ({
  lcCode: `${c}."LC_CODE"`,
  vchType: `${c}."VCH_TYPE"`,
  vchNo: `${c}."VCH_NO"`,
  vchDate: `${c}."VCH_DATE"`,
  day: 'NULL::int',
  tagNo: `${c}."TAG_NO"`,
  itCode: `${c}."IT_CODE"`,
  counter: `${c}."TBL_CODE"`,
  design: `${c}."DESIGN_NO"`,
  style: `${c}."ITM_STYLE"`,
  size: `${c}."ITM_SIZE"`,
  pcs: `${c}."ITM_PCS"`,
  gwt: `${c}."ITM_GWT"`,
  nwt: `${c}."ITM_NWT"`,
  fine: `${c}."ITM_FINE"`,
  lbrRate: `${c}."LBR_RATE"`,
  lbrPrc: `${c}."LBR_PRC"`,
  lbrAmt: `${c}."LBR_AMT"`,
  othAmt: `${c}."OTH_AMT"`,
  prCost: `${c}."KR_COST"`,
  mrp: `${c}."ITM_MRP"`,
  krName: `${c}."KR_NAME"`,
  remark: `${c}."ITM_REMARK"`,
  book: `${c}."CO_BOOK"`,
  bookName: `${c}."BOOK_NAME"`,
  acCode: `${c}."AC_CODE"`,
  tagId: `${c}."VCH_SRNO"::float8`,
  sign: 'NULL::text',
  empIsu: 'NULL::text',
  party: 'NULL::text',
  emp: 'NULL::text',
});

const SIGNED_SUM = `CASE WHEN m."ITM_SIGN"='+' THEN m."VCH_SRNO" ELSE -m."VCH_SRNO" END`;

export async function tagStockReport(
  prisma: any,
  tenantId: string,
  scope: TagStockScope,
  tabIn: TagStockTab,
  filtersIn: TagStockFilters = {},
): Promise<TagStockReport> {
  const tab = tabIn;
  if (!(TAG_STOCK_TABS as readonly string[]).includes(tab))
    throw new TagStockValidationError(`tab must be one of ${TAG_STOCK_TABS.join(', ')}`);
  const view = filtersIn.view ?? 'tag';
  if (!(VIEWS as readonly string[]).includes(view))
    throw new TagStockValidationError(`view must be one of ${VIEWS.join(', ')}`);
  const f = filtersIn;
  const aprKind = f.aprKind === 'employee' ? 'employee' : 'party';
  const lc = scope.allowAllLocations && f.lcCode !== undefined ? f.lcCode : scope.LC_CODE;

  return withTxBudget(prisma, tenantId, 'heavy', async (tx: any) => {
    const p = new Params();
    const co = p.add(scope.CO_CODE);
    // Bound only where the Day column uses it: an unused parameter has no type and PostgreSQL refuses it.
    let sysExpr: string | undefined;
    const sys = (): string => (sysExpr ??= `${p.add(f.sysDate ?? businessToday())}::date`);
    const where: string[] = [];
    const dataType = f.dataType && f.dataType !== 'C' ? f.dataType : undefined;
    const year = scope.CO_YEAR ? scope.CO_YEAR : undefined;

    /**
     * The counter of a stock movement: a blank one is '001'. The desktop's save leaves MAIN_STOCK.TBL_CODE blank when the
     * line names no counter and its Data Refresh writes '001' (MS_UPDATE.cs:3047); the web has no Data Refresh (owner
     * decision, 2 Jan 2027), so Out and All read it as the refresh leaves it, as the Stock Report does.
     */
    const MOVEMENT_COUNTER = `COALESCE(NULLIF(btrim(a."TBL_CODE"), ''), '001')`;
    /** Filters common to the BAR_DETL-side selectors; `m` names the movement/approval alias if any. */
    const itemFilters = (
      c: string,
      tagCol: string,
      sizeCol: string,
      bookCol?: string,
      withSize = true,
      counterCol = `${c}."TBL_CODE"`,
    ) => {
      if (f.size && withSize) where.push(`${sizeCol}=${p.add(f.size)}`);
      if (f.itCode) where.push(`b."IT_CODE"=${p.add(f.itCode)}`);
      if (f.prCode) where.push(`b."PR_CODE"=${p.add(f.prCode)}`);
      if (f.grCode) where.push(`b."GR_CODE"=${p.add(f.grCode)}`);
      if (f.itType) where.push(`b."IT_TYPE"=${p.add(f.itType)}`);
      if (f.tagNo) where.push(`${tagCol}=${p.add(f.tagNo)}`);
      if (f.tblCode) where.push(`${counterCol}=${p.add(f.tblCode)}`);
      if (f.search) where.push(`strpos(upper(${tagCol}),upper(${p.add(f.search)}))>0`);
      if (bookCol && f.bookCode) where.push(`${bookCol}=${p.add(f.bookCode)}`);
    };
    const itemJoin = (c: string) =>
      `LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=${c}."CO_CODE" AND b."IT_CODE"=${c}."IT_CODE"`;
    // The tag row of a movement (Out, All) or an approval line (Apr). The desktop joins BAR_DETL on company, location,
    // tag and VCH_SRNO, plus IT_CODE for All and Apr (NextDm RP_TAG.cs:4020 Out, :4228 All, :4166/:4177 Apr), inside a
    // one-year database into which Balance TrFr has copied every tag still in stock (BtmSchm.cs:2301). The web keeps
    // one BAR_DETL row in the year the tag was made (balanceTransferSelect.ts), so the movement reads the latest
    // instance of its tag up to its own year: a tag carried from an earlier year is listed, and a copy imported from
    // the desktop is read once.
    const tagOf = (a: string, withItem: boolean) =>
      `JOIN LATERAL (SELECT x.* FROM "BAR_DETL" x
          WHERE x."CO_CODE"=${a}."CO_CODE" AND x."LC_CODE"=${a}."LC_CODE" AND x."TAG_NO"=${a}."TAG_NO"
            AND x."VCH_SRNO"=${a}."VCH_SRNO"${withItem ? ` AND x."IT_CODE"=${a}."IT_CODE"` : ''}
            AND x."CO_YEAR"<=${a}."CO_YEAR"
          ORDER BY x."CO_YEAR" DESC, x.row_id LIMIT 1) c ON true`;
    const order = (a: string, byDesign: string, byTag: string) => (f.designHelp ? byDesign : byTag);
    const lcWhere = (c: string) => {
      if (lc) where.push(`${c}."LC_CODE"=${p.add(lc)}`);
    };
    const dateRange = (col: string, withFrom: boolean) => {
      if (withFrom && f.fromDate) where.push(`${col}>=${p.add(f.fromDate)}::date`);
      if (f.toDate) where.push(`${col}<=${p.add(f.toDate)}::date`);
    };
    const designOrder = (col: string) => `substr(${col},1,2), length(${col}), ${col}`;

    let sql: string;
    where.push(`TRUE`);
    if (tab === 'in') {
      const k = fromC('c');
      k.day = `(${sys()} - ${stkDate('c')})`;
      sql = `SELECT ${selectList(k)}
        FROM "BAR_DETL" c ${itemJoin('c')}`;
      where.push(`c."CO_CODE"=${co}`);
      lcWhere('c');
      if (year) where.push(`c."CO_YEAR"=${p.add(year)}`);
      where.push(`c."TAG_NO"<>'N'`);
      dateRange('c."VCH_DATE"', true);
      if (dataType) where.push(`c."DATA_TYPE"=${p.add(dataType)}`);
      itemFilters('c', 'c."TAG_NO"', 'c."ITM_SIZE"', 'c."CO_BOOK"');
      sql += ` WHERE ${where.join(' AND ')} ORDER BY ${order('c', designOrder('c."DESIGN_NO"'), 'c."TAG_NO"')}, c."VCH_SRNO", c.row_id`;
    } else if (tab === 'out' || tab === 'all') {
      const k = fromC('c');
      Object.assign(k, {
        lcCode: 'a."LC_CODE"',
        vchType: 'a."VCH_TYPE"',
        vchNo: 'a."VCH_NO"',
        vchDate: 'a."VCH_DATE"',
        itCode: 'a."IT_CODE"',
        counter: MOVEMENT_COUNTER,
        pcs: 'a."ITM_PCS"',
        gwt: 'a."ITM_GWT"',
        nwt: 'a."ITM_NWT"',
        fine: 'a."ITM_FINE"',
        lbrRate: 'a."LBR_RATE"',
        lbrAmt: 'a."LBR_AMT"',
        othAmt: 'a."OTH_AMT"',
        mrp: 'a."ITM_MRP"',
        book: 'a."CO_BOOK"',
        bookName: 'a."BOOK_NAME"',
        acCode: 'a."AC_CODE"',
        tagId: 'a."VCH_SRNO"::float8',
      });
      if (tab === 'out') {
        k.day = `(a."VCH_DATE" - ${stkDate('c')})`;
        k.tagNo = 'c."TAG_NO"';
      } else {
        // All: the movement's own design and size; no style, labour percent or tag cost (RP_TAG.cs:4278).
        Object.assign(k, {
          tagNo: 'a."TAG_NO"',
          design: 'a."DESIGN_NO"',
          size: 'a."ITM_SIZE"',
          style: 'NULL::text',
          lbrPrc: '0',
          prCost: '0',
          sign: 'a."ITM_SIGN"',
          empIsu: 'c."EMP_ISU"',
        });
      }
      sql = `SELECT ${selectList(k)}
        FROM "MAIN_STOCK" a
        ${tagOf('a', tab === 'all')}
        ${itemJoin('a')}`;
      where.push(`a."CO_CODE"=${co}`);
      lcWhere('a');
      if (year) where.push(`a."CO_YEAR"=${p.add(year)}`);
      where.push(`a."TAG_NO"<>'N'`);
      if (tab === 'out') {
        dateRange('a."VCH_DATE"', true);
        where.push(`a."ITM_SIGN"='-'`);
      } else if (!f.tagNo) {
        dateRange('a."VCH_DATE"', true);
      }
      if (dataType) where.push(`a."DATA_TYPE"=${p.add(dataType)}`);
      // Out filters the tag's size (C.ITM_SIZE); All filters the movement's (A.ITM_SIZE).
      itemFilters(
        'a',
        tab === 'out' ? 'c."TAG_NO"' : 'a."TAG_NO"',
        tab === 'out' ? 'c."ITM_SIZE"' : 'a."ITM_SIZE"',
        'a."CO_BOOK"',
        true,
        MOVEMENT_COUNTER,
      );
      const ord =
        tab === 'out'
          ? `a."VCH_TYPE", a."VCH_NO", a."TAG_NO"`
          : order('a', `a."VCH_DATE", ${designOrder('c."DESIGN_NO"')}`, `a."VCH_DATE", a."TAG_NO"`);
      sql += ` WHERE ${where.join(' AND ')} ORDER BY ${ord}, a.row_id`;
    } else if (tab === 'apr') {
      const k = fromC('c');
      Object.assign(k, {
        lcCode: 'a."LC_CODE"',
        vchType: 'a."VCH_TYPE"',
        vchNo: 'a."VCH_NO"',
        vchDate: 'a."VCH_DATE"',
        tagNo: 'a."TAG_NO"',
        itCode: 'a."IT_CODE"',
        book: 'a."CO_BOOK"',
        bookName: 'a."BOOK_NAME"',
        acCode: 'a."AC_CODE"',
        remark: 'NULL::text',
        party:
          aprKind === 'party'
            ? `(SELECT d."AC_NAME" FROM "AC_MAST" d WHERE d."CO_CODE"=a."CO_CODE" AND d."AC_CODE"=a."AC_CODE" LIMIT 1)`
            : 'NULL::text',
        emp:
          aprKind === 'employee'
            ? `(SELECT d."EMP_NAME" FROM "EMP_MAST" d WHERE d."CO_CODE"=a."CO_CODE" AND d."EMP_CODE"=a."AC_CODE" LIMIT 1)`
            : 'NULL::text',
      });
      const idtl = (n: number, expr: string, alias: string, filter = '') =>
        `(SELECT ${expr} FROM "BAR_IDTL" l WHERE c."CO_CODE"=l."CO_CODE" AND c."LC_CODE"=l."LC_CODE"
            AND c."TAG_NO"=l."TAG_NO" AND c."VCH_SRNO"=l."VCH_SRNO" AND l."ISR_NO"=${n}${filter}) AS "${alias}"`;
      // ItemSub_Detl (RP_TAG.cs:3890): per tag, the item of ISR_NO n and the sums of its pieces and weight (zero rows
      // are left out of the sums); the sums are not rounded.
      const otherItems =
        f.otherItems && aprKind === 'party'
          ? `, ${[1, 2, 3, 4, 5]
              .map((n) =>
                [
                  idtl(n, 'min(l."IT_CODE")', `it${n}`),
                  idtl(n, 'sum(l."IT_PCS")', `it${n}P`, ` AND l."IT_PCS"<>0`),
                  idtl(n, 'sum(l."IT_GWT")', `it${n}Wt`, ` AND l."IT_GWT"<>0`),
                ].join(', '),
              )
              .join(', ')},
            c."HM_ID" AS "hmId", c."HM_ID2" AS "hmId2", c."HM_ID3" AS "hmId3", c."HM_ID4" AS "hmId4",
            b."GR_CODE" AS "grCode"`
          : '';
      sql = `SELECT ${selectList(k)}${otherItems}
        FROM "APR_DETL" a
        ${tagOf('a', true)}
        ${itemJoin('a')}`;
      where.push(`a."CO_CODE"=${co}`);
      lcWhere('a');
      where.push(`a."TAG_NO"<>'N'`);
      dateRange('a."VCH_DATE"', false);
      where.push(`a."BOOK_NAME"='${aprKind === 'employee' ? 'EMP ISU' : 'APR ISU'}'`);
      // B328: what was still out in the open year's database, which holds no line of a later year.
      const open = year && aprKind === 'party' ? p.add(year) : undefined;
      where.push(
        open ? `a."CO_YEAR"<=${open} AND ${approvalOutInYearSql('a', open)}` : `a."ISU_REC"='N'`,
      );
      itemFilters('c', 'a."TAG_NO"', 'c."ITM_SIZE"', 'a."CO_BOOK"');
      sql += ` WHERE ${where.join(' AND ')} ORDER BY a."CO_YEAR", a."VCH_NO", ${
        f.designHelp ? 'c."DESIGN_NO"' : 'a."TAG_NO"'
      }, a.row_id`;
    } else {
      // stock / mrp: BAR_DETL instances whose signed movement sum (year, up to To) is positive.
      const k = fromC('c');
      k.vchDate = stkDate('c');
      k.day = `(${sys()} - ${stkDate('c')})`;
      // A row of an earlier year is a tag the year rollover carried. The desktop copies it into an opening voucher of the
      // new year (CO_BOOK '000', BtmSchm.cs:2299-2301), which its double click opens (RP_TAG.cs:8867-8908). The web keeps
      // every year in one database and makes no copy: the row is the earlier year's own voucher, which the open year's
      // screen cannot show, so it is marked and never zoomed (RTG-034).
      const carriedCol = year ? `(c."CO_YEAR"<${p.add(year)})` : 'false';
      sql = `SELECT ${selectList(k)}, ${carriedCol} AS "carried"
        FROM "BAR_DETL" c ${itemJoin('c')}`;
      where.push(`c."CO_CODE"=${co}`);
      lcWhere('c');
      where.push(`c."TAG_NO"<>'N'`);
      // B151, coordinator decision 21 Dec (copy the desktop): Tag Summ "Stock" stages TAG_SUM_DATA with the tag rows in
      // stock as of To (TagSumm_Insert, NextDm RP_TAG.cs:8466-8471: no data type or book in that stock rule) and then
      // reads it with the BAR_DETL row's own date, data type and book (`A.VCH_DATE <= To`, `A.DATA_TYPE`, `A.CO_BOOK`
      // of TAG_SUM_DATA), with no Size condition, and only the tags in stock NOW: `TAG_NO IN (SELECT TAG_NO FROM
      // MAIN_STOCK ... GROUP BY TAG_NO HAVING SUM(signed VCH_SRNO) > 0)`, no date (RP_TAG.cs:7960-8046).
      const summStock = tab === 'stock' && view === 'item';
      itemFilters('c', 'c."TAG_NO"', 'c."ITM_SIZE"', undefined, !summStock);
      if (summStock) {
        if (f.toDate) where.push(`c."VCH_DATE"<=${p.add(f.toDate)}::date`);
        if (dataType) where.push(`c."DATA_TYPE"=${p.add(dataType)}`);
        if (f.bookCode) where.push(`c."CO_BOOK"=${p.add(f.bookCode)}`);
        // The desktop's year database holds the year's MAIN_STOCK with the carried tags' openings; here the tag's
        // movements from the year of its BAR_DETL row up to the session year are that database (see the carried
        // rule below). The location is the session's (MLc_code), not the selector's.
        const now = [
          `m."CO_CODE"=c."CO_CODE"`,
          `m."LC_CODE"=${p.add(scope.LC_CODE)}`,
          `m."TAG_NO"=c."TAG_NO"`,
          `m."TAG_NO"<>'N'`,
          ...(year ? [`m."CO_YEAR">=c."CO_YEAR"`, `m."CO_YEAR"<=${p.add(year)}`] : []),
        ];
        where.push(
          `(SELECT sum(${SIGNED_SUM}) FROM "MAIN_STOCK" m WHERE ${now.join(' AND ')}) > 0`,
        );
      }
      if (tab === 'mrp') where.push(`c."ITM_MRP"<>0`);
      if (f.empIsuLess) where.push(`c."EMP_ISU"<>'Y'`);
      const mv: string[] = [
        `m."CO_CODE"=c."CO_CODE"`,
        `m."LC_CODE"=c."LC_CODE"`,
        `m."TAG_NO"=c."TAG_NO"`,
        `m."VCH_SRNO"=c."VCH_SRNO"`,
        `m."IT_CODE"=c."IT_CODE"`,
        `m."CO_YEAR"=c."CO_YEAR"`,
        `m."TAG_NO"<>'N'`,
      ];
      const yearParam = year ? p.add(year) : undefined;
      const shared: string[] = [];
      if (f.toDate) shared.push(`m."VCH_DATE"<=${p.add(f.toDate)}::date`);
      if (dataType && !summStock) shared.push(`m."DATA_TYPE"=${p.add(dataType)}`);
      if (f.bookCode && !summStock) shared.push(`m."CO_BOOK"=${p.add(f.bookCode)}`);
      if (yearParam) mv.push(`m."CO_YEAR"=${yearParam}`);
      mv.push(...shared);
      const own = `(SELECT sum(${SIGNED_SUM}) FROM "MAIN_STOCK" m WHERE ${mv.join(' AND ')}) > 0`;
      if (!yearParam) where.push(own);
      else {
        // Year rollover (BtmSchm.cs:2362-2470, Balance TrFr "Tag Stock"): the desktop copies every tag still in stock at
        // the closing date into the new year (a BAR_DETL row of the new CO_YEAR with its opening movement), so the new
        // year's Tag Stock lists it. The web keeps every year in one database and does not copy (Balance TrFr carries
        // tag stock implicitly), so the report reads it: a tag with no BAR_DETL row in this year, whose latest earlier
        // row is c, is in stock when its movements of this and the earlier years, dated up to To, sum above zero.
        const same = (a: string, b: string) =>
          `${a}."CO_CODE"=${b}."CO_CODE" AND ${a}."LC_CODE"=${b}."LC_CODE" AND ${a}."TAG_NO"=${b}."TAG_NO"
           AND ${a}."VCH_SRNO"=${b}."VCH_SRNO" AND ${a}."IT_CODE"=${b}."IT_CODE"`;
        const carried = [
          same('m', 'c'),
          `m."TAG_NO"<>'N'`,
          // If an imported desktop year already contains a copied opening, start there: summing still
          // earlier openings would count the same tag twice and keep a sold tag falsely in stock.
          `m."CO_YEAR">=c."CO_YEAR"`,
          `m."CO_YEAR"<=${yearParam}`,
          ...shared,
        ];
        where.push(`(${own} OR (
          c."CO_YEAR"<${yearParam}
          AND c."CO_YEAR"=(SELECT max(y2."CO_YEAR") FROM "BAR_DETL" y2 WHERE ${same('y2', 'c')} AND y2."CO_YEAR"<${yearParam})
          AND NOT EXISTS (SELECT 1 FROM "BAR_DETL" y3 WHERE ${same('y3', 'c')} AND y3."CO_YEAR"=${yearParam})
          AND (SELECT sum(${SIGNED_SUM}) FROM "MAIN_STOCK" m WHERE ${carried.join(' AND ')}) > 0))`);
      }
      sql += ` WHERE ${where.join(' AND ')} ORDER BY ${order('c', designOrder('c."DESIGN_NO"'), 'c."TAG_NO"')}, c."VCH_SRNO", c.row_id`;
    }

    const raw: any[] = await tx.$queryRawUnsafe(sql, ...p.values);
    const rows: TagStockRow[] = raw.map((r) => ({
      lcCode: S(r.lcCode),
      vchType: S(r.vchType),
      vchNo: S(r.vchNo),
      vchDate: S(r.vchDate),
      day: r.day === null || r.day === undefined ? null : Number(r.day),
      tagNo: String(r.tagNo ?? ''),
      tagId: r.tagId === null || r.tagId === undefined ? null : Number(r.tagId),
      itCode: String(r.itCode ?? ''),
      itName: S(r.itName),
      counter: S(r.counter),
      design: S(r.design),
      style: S(r.style),
      size: S(r.size),
      qty: 1,
      pcs: N(r.pcs),
      grossWt: N(r.grossWt),
      netWt: N(r.netWt),
      fine: N(r.fine),
      lbrRate: N(r.lbrRate),
      lbrPrc: N(r.lbrPrc),
      lbrAmt: N(r.lbrAmt),
      othAmt: N(r.othAmt),
      prCost: N(r.prCost),
      mrp: N(r.mrp),
      krName: S(r.krName),
      remark: S(r.remark),
      book: S(r.book),
      bookName: S(r.bookName),
      acCode: S(r.acCode),
      sign: S(r.sign),
      empIsu: S(r.empIsu),
      safeName: S(r.safeName),
      partyName: S(r.partyName),
      empName: S(r.empName),
      itType: S(r.itType),
      prCode: S(r.prCode),
      prName: S(r.prName),
      designNo: S(r.design),
      tblCode: S(r.counter),
      ...(r.carried === true ? { carried: true } : {}),
      ...(f.otherItems && tab === 'apr' && aprKind === 'party'
        ? Object.fromEntries(
            [1, 2, 3, 4, 5].flatMap((n) => [
              [`it${n}`, S(r[`it${n}`])],
              [`it${n}P`, r[`it${n}P`] === null ? null : N(r[`it${n}P`])],
              [`it${n}Wt`, r[`it${n}Wt`] === null ? null : N(r[`it${n}Wt`])],
            ]),
          )
        : {}),
      ...(f.otherItems && tab === 'apr' && aprKind === 'party'
        ? {
            hmId: S(r.hmId),
            hmId2: S(r.hmId2),
            hmId3: S(r.hmId3),
            hmId4: S(r.hmId4),
            grCode: S(r.grCode),
          }
        : {}),
    }));

    const totals = totalsOf(rows);
    const withOther =
      f.otherItems === true && tab === 'apr' && aprKind === 'party' && view === 'tag';
    if (withOther)
      for (const n of [1, 2, 3, 4, 5])
        for (const key of [`it${n}P`, `it${n}Wt`])
          (totals as unknown as Record<string, number>)[key] = rows.reduce(
            (sum, row) => sum + Number(row[key] ?? 0),
            0,
          );
    let hasEmpIssue: boolean | undefined;
    if (tab === 'apr') {
      const q: any[] = await tx.$queryRawUnsafe(
        `SELECT 1 AS x FROM "BAR_DETL" WHERE "CO_CODE"=$1 ${lc ? `AND "LC_CODE"=$2` : ''} AND "EMP_ISU"='Y' LIMIT 1`,
        ...(lc ? [scope.CO_CODE, lc] : [scope.CO_CODE]),
      );
      hasEmpIssue = q.length > 0;
    }
    const base = { tab, view, totals, ...(hasEmpIssue === undefined ? {} : { hasEmpIssue }) };
    if (view === 'tag')
      return { ...base, columns: tagStockColumns(tab, view, aprKind, withOther), rows };
    return { ...base, columns: tagStockColumns(tab, view, aprKind), rows: summarise(rows, view) };
  });
}

function totalsOf(rows: TagStockRow[]): TagStockTotals {
  const t = rows.reduce(
    (a, r) => ({
      qty: a.qty + r.qty,
      pcs: a.pcs + r.pcs,
      grossWt: a.grossWt + r.grossWt,
      netWt: a.netWt + r.netWt,
      fine: a.fine + r.fine,
      lbrAmt: a.lbrAmt + r.lbrAmt,
      othAmt: a.othAmt + r.othAmt,
      prCost: a.prCost + r.prCost,
      mrp: a.mrp + r.mrp,
    }),
    { qty: 0, pcs: 0, grossWt: 0, netWt: 0, fine: 0, lbrAmt: 0, othAmt: 0, prCost: 0, mrp: 0 },
  );
  return {
    count: t.qty,
    qty: t.qty,
    pcs: r3(t.pcs),
    grossWt: r3(t.grossWt),
    netWt: r3(t.netWt),
    fine: r3(t.fine),
    lbrAmt: r2(t.lbrAmt),
    othAmt: r2(t.othAmt),
    prCost: r2(t.prCost),
    mrp: r2(t.mrp),
  };
}

/** Tag Summ (by item name) and Product Stk (by product name), RP_TAG.cs:7866, :8322-8326. */
function summarise(rows: TagStockRow[], view: TagStockView): TagStockSummaryRow[] {
  const groups = new Map<string, TagStockSummaryRow>();
  for (const r of rows) {
    const key = view === 'item' ? r.itCode : (r.prCode ?? '');
    const name = (view === 'item' ? r.itName : r.prName) ?? key;
    const g = groups.get(key) ?? {
      key,
      name,
      itType: r.itType,
      qty: 0,
      pcs: 0,
      grossWt: 0,
      netWt: 0,
    };
    g.qty += r.qty;
    g.pcs += r.pcs;
    g.grossWt += r.grossWt;
    g.netWt += r.netWt;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, pcs: r3(g.pcs), grossWt: r3(g.grossWt), netWt: r3(g.netWt) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : 1));
}
