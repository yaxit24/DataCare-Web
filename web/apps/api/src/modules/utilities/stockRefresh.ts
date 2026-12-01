import { createHash } from 'node:crypto';
import { quoteIdent } from '../security/sql.js';
import { tableColumnsTx } from '../shared/schemaCatalog.js';
import { withTxBudget } from '../shared/txBudget.js';
import { diff, RepairError, type RepairScope, type RepairTableDiff } from './dataRepair.js';
import { stockCoverage, type StockCoverage } from './stockRefreshCoverage.js';
import {
  STOCK_AREAS,
  STOCK_COLUMNS,
  STOCK_STATEMENTS,
  type StatementTerms,
  type StockArea,
  type StockSettings,
  type StockStatement,
} from './stockRefreshSpecs.js';

/**
 * Data Refresh > Stock as a CHECK (WP-D3, G47). The desktop's Stock button (`MS_UPDATE.cs:2671-3047`) deletes MAIN_STOCK,
 * LOT_DETL, DM_DATA and DM_KR_DATA and rebuilds them through about 75 `Ac_Stock` builders. The web does not copy the
 * wipe. For each voucher family this reads the voucher's own stored source rows, runs the desktop's builder over them
 * (`stockRefreshSpecs.ts`, one read-only SELECT per `INSERT ... SELECT` of `Ac_Stock.cs`), and compares the rows the
 * builder would write with the MAIN_STOCK rows that are stored. Nothing is written and nothing can be applied yet
 * (decision D11: Apply per family only after the fixtures check clean and a replay of the real year shows no `differs`).
 *
 * "Never guess": a voucher the builders cannot settle is reported `unverified`, never as a difference. That is the case
 * for a company of type P (the web has no such sale, `Ac_Stock.cs:104`) and for a year with no opening date, which two
 * builders read (`MOp_dt`).
 *
 * PARTIAL, and it says so: the check reads 13 of the desktop's 74 builders and applies none of the corrections the button
 * makes to the source rows first (`stockRefreshCoverage.ts`). Every result carries that coverage, so a result with no
 * difference is never reported as a clean refresh. Nothing is compared away silently either: a cell that differs only
 * because one side is empty and the other is 0 or '' is `minor`, and a different entry time is `minor`, never a match.
 */

/**
 * `minor`: the stock rows hold the same figures and differ only in cells the desktop would fill (an empty cell where it
 * writes 0 or blank) or in the entry time. Never reported as a match: a desktop Stock Refresh would rewrite those rows.
 */
export const STOCK_STATUSES = [
  'match',
  'minor',
  'differs',
  'missing',
  'orphan',
  'unverified',
] as const;
export type StockVoucherStatus = (typeof STOCK_STATUSES)[number];

/**
 * `value`: the figure or text is different. `blank`: one side is empty, the other 0 or ''. `entry-time`: the entry time
 * (the desktop copies the voucher's time, `Ac_Stock.cs:115`; the web writers leave it empty, plan B131).
 */
export type StockCellKind = 'value' | 'blank' | 'entry-time';

export interface StockRowChange {
  key: string;
  col: string;
  stored: unknown;
  expected: unknown;
  kind: StockCellKind;
}

export interface StockVoucherCheck {
  coBook: string;
  vchNo: string;
  vchDate: string | null;
  status: StockVoucherStatus;
  reason?: string;
  /** Row keys (`SR_NO/ISR_NO`) stored but not built, built but not stored, and the columns that differ. */
  onlyStored: string[];
  onlyExpected: string[];
  changed: StockRowChange[];
  storedRows: number;
  expectedRows: number;
  storedHash: string;
  expectedHash: string;
}

export type StockSummary = Record<StockVoucherStatus, number> & { total: number };

export interface StockAreaCheck {
  area: string;
  title: string;
  summary: StockSummary;
  vouchers: StockVoucherCheck[];
  /** MAIN_STOCK rows a rebuild would add, change and remove, in the vouchers that differ or are missing. */
  diffs: RepairTableDiff[];
  fingerprint: string;
}

const sha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = (value: unknown): string => (value == null ? '' : String(value));

/** `A.COL` becomes `A."COL"` for the statement aliases (A source, B book, C second book or BAR_DATA, Y year). */
const quoteColumns = (sql: string): string =>
  sql.replace(/\b([ABCY])\.([A-Z][A-Z0-9_]*)\b/g, '$1."$2"');

/** Split a SELECT list at its top-level commas (quotes and brackets respected). */
export function splitSelectList(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const ch of list) {
    if (ch === "'") quoted = !quoted;
    if (!quoted) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        out.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  out.push(current.trim());
  return out;
}

/** The area's statements that apply under the company's settings. */
export function statementsOf(area: string, settings: StockSettings): StockStatement[] {
  return STOCK_STATEMENTS.filter((s) => s.area === area && (!s.when || s.when(settings)));
}

export function termsOf(settings: StockSettings): StatementTerms {
  const tagWeights = settings.stockView === 'NEW';
  return {
    saleGross: tagWeights ? 'A.TAG_GWT' : 'A.ITM_GWT',
    saleNet: tagWeights ? 'A.TAG_NWT' : 'A.ITM_NWT',
    oldMetalNet: settings.oldGoldType === 'G' ? 'A.ITM_GWT' : 'A.ITM_NWT',
  };
}

const columnTypes: { types?: Map<string, string> } = {};
async function stockColumnTypesTx(tx: any): Promise<Map<string, string>> {
  if (columnTypes.types) return columnTypes.types;
  const rows: Array<{ name: string; type: string }> = await tx.$queryRawUnsafe(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type
       FROM pg_attribute a WHERE a.attrelid='"MAIN_STOCK"'::regclass AND a.attnum>0 AND NOT a.attisdropped`,
  );
  columnTypes.types = new Map(rows.map((row) => [row.name, row.type]));
  return columnTypes.types;
}

/** The company's settings the desktop builders branch on, with the desktop's own blank defaults. */
export async function stockSettingsTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
): Promise<StockSettings> {
  const one = async (sql: string): Promise<Record<string, unknown>> =>
    (await tx.$queryRawUnsafe(sql, scope.tenantId, scope.coCode))[0] ?? {};
  const view = await one(
    `SELECT upper(btrim(coalesce("STOCK_RPT_TYPE",''))) AS v FROM "CO_SET"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id LIMIT 1`,
  );
  const flags = await one(
    `SELECT upper(btrim(coalesce("SL_TAG_WT_DIFF",''))) AS diff, upper(btrim(coalesce("OLD_GOLD_TYPE",''))) AS gold
       FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
  );
  const types: Array<{ t: string }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) AS t FROM "CO_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2`,
    scope.tenantId,
    scope.coCode,
  );
  return {
    // The installed default is OLD (Ac_Image.cs:7333); only NEW posts the tag's own weights.
    stockView: text(view.v) === 'NEW' ? 'NEW' : 'OLD',
    slTagWtDiff: text(flags.diff) === 'Y',
    oldGoldType: text(flags.gold),
    companyTypes: types.map((row) => row.t).filter(Boolean),
  };
}

interface CompleteScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
}

export function completeStockScope(scope: RepairScope): CompleteScope {
  if (!scope.coCode || !scope.lcCode || !scope.coYear)
    throw new RepairError(
      'scope-incomplete',
      'The stock check needs the session company, location and year',
    );
  return {
    tenantId: scope.tenantId,
    coCode: scope.coCode,
    lcCode: scope.lcCode,
    coYear: scope.coYear,
  };
}

/** The only tables a statement may read: the source tables of the specs, quoted by the shared identifier helper. */
const SOURCE_TABLES: ReadonlySet<string> = new Set(STOCK_STATEMENTS.map((s) => s.table));
function sourceTable(table: string): string {
  if (!SOURCE_TABLES.has(table)) throw new Error(`${table} is not a stock source table`);
  return quoteIdent(table);
}

const BOOK_JOIN = `LEFT JOIN "BOOK_DATA" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE"
  AND B."LC_CODE"=A."LC_CODE" AND B."CO_BOOK"=A."CO_BOOK"`;
const JOINS = {
  orderBook: `LEFT JOIN "BOOK_DATA" C ON C.tenant_id=A.tenant_id AND C."CO_CODE"=A."CO_CODE"
  AND C."LC_CODE"=A."LC_CODE" AND C."CO_BOOK"=A."ORD_DBCD"`,
  barData: `JOIN "BAR_DATA" C ON C.tenant_id=A.tenant_id AND C."CO_CODE"=A."CO_CODE" AND C."LC_CODE"=A."LC_CODE"
  AND C."CO_YEAR"=A."CO_YEAR" AND C."CO_BOOK"=A."CO_BOOK" AND C."VCH_NO"=A."VCH_NO"`,
} as const;
/** The year's opening date (the desktop's MOp_dt); YEAR_MAST keeps it as text, read as the other writers do. */
const YEAR_JOIN = `LEFT JOIN (SELECT tenant_id,"CO_CODE","CO_YEAR",
    min(CASE WHEN left(btrim("OP_DATE"::text),10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN left(btrim("OP_DATE"::text),10)::date END) AS "OP_DATE"
    FROM "YEAR_MAST" GROUP BY tenant_id,"CO_CODE","CO_YEAR") Y ON Y.tenant_id=A.tenant_id
  AND Y."CO_CODE"=A."CO_CODE" AND Y."CO_YEAR"=A."CO_YEAR"`;

/** The read-only SELECT of one desktop statement: its rows as MAIN_STOCK would store them, as JSON. */
export async function statementSqlTx(
  tx: any,
  statement: StockStatement,
  settings: StockSettings,
): Promise<{ sql: string; params: unknown[] }> {
  const types = await stockColumnTypesTx(tx);
  const list =
    typeof statement.select === 'function' ? statement.select(termsOf(settings)) : statement.select;
  const expressions = splitSelectList(list);
  if (expressions.length !== STOCK_COLUMNS.length)
    throw new Error(
      `${statement.area}/${statement.id}: ${expressions.length} expressions, expected 49`,
    );
  const chunks: string[] = [];
  for (let i = 0; i < STOCK_COLUMNS.length; i += 25) {
    const pairs = STOCK_COLUMNS.slice(i, i + 25).map(
      (col, j) =>
        `'${col}', CAST((${quoteColumns(expressions[i + j]!)}) AS ${types.get(col) ?? 'text'})`,
    );
    chunks.push(`jsonb_build_object(${pairs.join(', ')})`);
  }
  // $1..$4 are tenant, company, location and year; each statement value after them is bound, never spliced in.
  const params: unknown[] = [];
  const bind = (value: unknown, cast: string): string => {
    params.push(value);
    return `$${4 + params.length}::${cast}`;
  };
  const where = [`A.tenant_id=$1`, `A."CO_CODE"=$2`, `A."LC_CODE"=$3`, `A."CO_YEAR"=$4`];
  if (statement.books) {
    where.push(
      `upper(btrim(coalesce(B."MAIN_BOOK",''))) = ANY(${bind(statement.books, 'text[]')})`,
    );
    if (statement.inout)
      where.push(`upper(btrim(coalesce(B."BOOK_INOUT",'')))=${bind(statement.inout, 'text')}`);
  }
  for (const condition of statement.where ?? []) where.push(`(${quoteColumns(condition)})`);
  const joins = [
    statement.books ? BOOK_JOIN : '',
    ...(statement.joins ?? []).map((name) => JOINS[name]),
    statement.year ? YEAR_JOIN : '',
  ].filter(Boolean);
  return {
    sql: `SELECT ${chunks.join(' || ')} AS r FROM ${sourceTable(statement.table)} A ${joins.join(' ')}
      WHERE ${where.join(' AND ')}${statement.groupBy ? ` GROUP BY ${quoteColumns(statement.groupBy)}` : ''}`,
    params,
  };
}

type Row = Record<string, unknown>;
const voucherKey = (row: Row): string => `${text(row.CO_BOOK).trim()}/${text(row.VCH_NO).trim()}`;
const rowKey = (row: Row): string => `${Number(row.SR_NO ?? 0)}/${Number(row.ISR_NO ?? 0)}`;

/** A text column that holds a number (the desktop converts the sum to text): compared as a number. */
const NUMERIC_TEXT = new Set(['ITM_DISC']);

/** Empty as the desktop's defaults are: no value, a blank text, a zero (or a number-text that is zero). */
function emptyLike(col: string, value: unknown): boolean {
  if (value == null || value === 0) return true;
  if (typeof value !== 'string') return false;
  return value.trim() === '' || (NUMERIC_TEXT.has(col) && Number(value) === 0);
}

/** The same figure or text, comparing the way the desktop's own columns compare (trailing blanks of a text are not a value). */
function sameFigure(col: string, have: unknown, want: unknown): boolean {
  if (have == null && want == null) return true;
  if (have == null || want == null) return false;
  if (NUMERIC_TEXT.has(col)) {
    const a = Number(have);
    const b = Number(want);
    if (Number.isFinite(a) && Number.isFinite(b)) return a === b;
  }
  if (typeof have === 'string' && typeof want === 'string') return have.trim() === want.trim();
  if (typeof have === 'number' || typeof want === 'number') return Number(have) === Number(want);
  return JSON.stringify(have) === JSON.stringify(want);
}

/**
 * How one cell of a stored stock row compares with the cell the desktop would write. Nothing is equal that is not the
 * same: an empty cell against 0 or '' is `blank` (the desktop would fill it), and ENTRY_TIME is compared like any other
 * column (it differs by `entry-time`, never ignored). A stored 5 against an expected 6 is `value`.
 */
export function cellKind(col: string, have: unknown, want: unknown): 'same' | StockCellKind {
  if (sameFigure(col, have, want)) return 'same';
  if (emptyLike(col, have) && emptyLike(col, want)) return 'blank';
  return col === 'ENTRY_TIME' ? 'entry-time' : 'value';
}

/** Rows keyed by `SR_NO/ISR_NO`; a repeated key gets `#2`, `#3` so no row hides behind another. */
function keyed(rows: Row[]): Map<string, Row> {
  const sorted = [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const out = new Map<string, Row>();
  for (const row of sorted) {
    const base = rowKey(row);
    let key = base;
    for (let n = 2; out.has(key); n++) key = `${base}#${n}`;
    out.set(key, row);
  }
  return out;
}

function compareRows(stored: Row[], expected: Row[]) {
  const s = keyed(stored);
  const e = keyed(expected);
  const onlyStored = [...s.keys()].filter((key) => !e.has(key));
  const onlyExpected = [...e.keys()].filter((key) => !s.has(key));
  const changed: StockRowChange[] = [];
  for (const [key, want] of e) {
    const have = s.get(key);
    if (!have) continue;
    for (const col of STOCK_COLUMNS) {
      const kind = cellKind(col, have[col] ?? null, want[col] ?? null);
      if (kind !== 'same')
        changed.push({ key, col, stored: have[col] ?? null, expected: want[col] ?? null, kind });
    }
  }
  return { onlyStored, onlyExpected, changed };
}

/** What the stock check stores on a row: every desktop column, as the database holds it. */
const comparable = (row: Row): Row =>
  Object.fromEntries(STOCK_COLUMNS.map((c) => [c, row[c] ?? null]));

const emptySummary = (): StockSummary => ({
  match: 0,
  minor: 0,
  differs: 0,
  missing: 0,
  orphan: 0,
  unverified: 0,
  total: 0,
});

/** Why the area cannot be settled from the stored rows, or null. */
export function unverifiedReason(
  area: StockArea,
  settings: StockSettings,
  yearOpens: boolean,
): string | null {
  if (area.id === 'sales' && settings.companyTypes.includes('P'))
    return 'This company is of type P. The desktop posts the stock of its sales differently (Ac_Stock.cs:104), and the web has no such sale, so these vouchers are not checked.';
  if (STOCK_STATEMENTS.some((s) => s.area === area.id && s.year) && !yearOpens)
    return 'The year has no opening date, which the stock builders of this area read (MOp_dt), so these vouchers are not checked.';
  return null;
}

/**
 * The MAIN_STOCK rows the desktop's builders would write for the area's vouchers, from the stored source rows, by
 * voucher (`CO_BOOK/VCH_NO`). Reads only. This is what an Apply would insert; the check compares it with what is stored.
 */
export async function buildAreaRowsTx(
  tx: any,
  area: StockArea,
  scope: CompleteScope,
  settings: StockSettings,
): Promise<Map<string, Row[]>> {
  const built = new Map<string, Row[]>();
  const base = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear];
  for (const statement of statementsOf(area.id, settings)) {
    const { sql, params } = await statementSqlTx(tx, statement, settings);
    const rows: Array<{ r: Row }> = await tx.$queryRawUnsafe(sql, ...base, ...params);
    for (const { r } of rows) {
      const key = voucherKey(r);
      const list = built.get(key) ?? [];
      list.push(comparable(r));
      built.set(key, list);
    }
  }
  return built;
}

/** Check one area: every voucher's built rows against its stored MAIN_STOCK rows. */
export async function checkStockAreaTx(
  tx: any,
  area: StockArea,
  scope: CompleteScope,
  settings: StockSettings,
  yearOpens: boolean,
): Promise<StockAreaCheck> {
  const expected = new Map<string, Row[]>();
  const sourceVouchers = new Map<string, string | null>();
  const base = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear];
  const bookIds = (alias: string) =>
    area.books
      ? `${alias}."CO_BOOK" IN (SELECT b."CO_BOOK" FROM "BOOK_DATA" b
          WHERE b.tenant_id=${alias}.tenant_id AND b."CO_CODE"=${alias}."CO_CODE" AND b."LC_CODE"=${alias}."LC_CODE"
            AND upper(btrim(coalesce(b."MAIN_BOOK",''))) = ANY($5::text[]))`
      : `true`;
  const bookParams = area.books ? [...base, [...area.books]] : base;
  // The stock rows of an area are those of its books, or (the item opening) those with its fixed book name.
  const storedParams = area.books ? bookParams : [...base, area.bookName ?? ''];

  const reason = unverifiedReason(area, settings, yearOpens);
  if (!reason)
    for (const [key, rows] of await buildAreaRowsTx(tx, area, scope, settings))
      expected.set(key, rows);
  // Every voucher that has rows in a source table of the area.
  for (const table of new Set(
    STOCK_STATEMENTS.filter((s) => s.area === area.id).map((s) => s.table),
  )) {
    // A table without VCH_DATE (the item opening) has no voucher date to show.
    const dated = (await tableColumnsTx(tx, table)).has('VCH_DATE');
    const rows: Array<{ b: string; v: string; d: string | null }> = await tx.$queryRawUnsafe(
      `SELECT btrim(A."CO_BOOK") AS b, btrim(A."VCH_NO") AS v, ${dated ? 'min(A."VCH_DATE")::text' : 'NULL::text'} AS d FROM ${sourceTable(table)} A
        WHERE A.tenant_id=$1 AND A."CO_CODE"=$2 AND A."LC_CODE"=$3 AND A."CO_YEAR"=$4 AND ${bookIds('A')}
        GROUP BY 1,2`,
      ...bookParams,
    );
    for (const row of rows) sourceVouchers.set(`${row.b}/${row.v}`, row.d);
  }
  const storedWhere = area.books ? bookIds('t') : `t."BOOK_NAME"=$5::text`;
  const storedRows: Array<{ r: Row }> = await tx.$queryRawUnsafe(
    `SELECT to_jsonb(t) AS r FROM "MAIN_STOCK" t
      WHERE t.tenant_id=$1 AND t."CO_CODE"=$2 AND t."LC_CODE"=$3 AND t."CO_YEAR"=$4 AND ${storedWhere}
      ORDER BY t."CO_BOOK", t."VCH_NO", t."SR_NO", t."ISR_NO", t.row_id`,
    ...storedParams,
  );
  const stored = new Map<string, Row[]>();
  for (const { r } of storedRows) {
    const key = voucherKey(r);
    const list = stored.get(key) ?? [];
    list.push(comparable(r));
    stored.set(key, list);
  }

  const keys = [
    ...new Set([...expected.keys(), ...stored.keys(), ...sourceVouchers.keys()]),
  ].sort();
  const vouchers: StockVoucherCheck[] = [];
  for (const key of keys) {
    const [coBook = '', vchNo = ''] = key.split('/');
    const have = stored.get(key) ?? [];
    const want = expected.get(key) ?? [];
    const vchDate =
      sourceVouchers.get(key) ?? (text(have[0]?.VCH_DATE ?? want[0]?.VCH_DATE) || null);
    const common = {
      coBook,
      vchNo,
      vchDate,
      storedRows: have.length,
      expectedRows: want.length,
      storedHash: sha(have),
      expectedHash: sha(want),
    };
    if (reason) {
      vouchers.push({
        ...common,
        status: 'unverified',
        reason,
        onlyStored: [],
        onlyExpected: [],
        changed: [],
      });
      continue;
    }
    const found = compareRows(have, want);
    const orphan = have.length > 0 && !sourceVouchers.has(key);
    // A different row set or a different value is a difference; empty cells and the entry time alone are `minor`.
    const real =
      found.onlyStored.length +
      found.onlyExpected.length +
      found.changed.filter((c) => c.kind === 'value').length;
    let status: StockVoucherStatus = 'match';
    if (orphan) status = 'orphan';
    else if (real > 0) status = have.length === 0 ? 'missing' : 'differs';
    else if (found.changed.length > 0) status = 'minor';
    vouchers.push({
      ...common,
      status,
      ...(orphan
        ? { reason: 'Stock rows without any line of a voucher; reported, never deleted.' }
        : {}),
      ...(orphan ? { onlyStored: [], onlyExpected: [], changed: [] } : found),
    });
  }
  const summary = emptySummary();
  for (const v of vouchers) {
    summary[v.status]++;
    summary.total++;
  }
  const counts = diff('MAIN_STOCK', {});
  for (const v of vouchers.filter((x) => ['differs', 'missing', 'minor'].includes(x.status))) {
    counts.insert += v.onlyExpected.length;
    counts.delete += v.onlyStored.length;
    counts.update += new Set(v.changed.map((c) => c.key)).size;
  }
  return {
    area: area.id,
    title: area.title,
    summary,
    vouchers,
    diffs: counts.insert + counts.update + counts.delete ? [counts] : [],
    fingerprint: sha(
      vouchers.map((v) => [v.coBook, v.vchNo, v.status, v.storedHash, v.expectedHash]),
    ),
  };
}

/** The year's opening date exists, which two builders read. */
async function yearOpensTx(tx: any, scope: CompleteScope): Promise<boolean> {
  const rows: Array<{ d: string | null }> = await tx.$queryRawUnsafe(
    `SELECT min(left(btrim("OP_DATE"::text),10)) FILTER (WHERE left(btrim("OP_DATE"::text),10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') AS d
       FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
  );
  return Boolean(rows[0]?.d);
}

export interface StockCheck {
  areas: StockAreaCheck[];
  diffs: RepairTableDiff[];
  fingerprint: string;
  /** What the check does not read: every result says so, so a result with no difference is not a clean refresh. */
  coverage: StockCoverage;
}

/** Every area of the session's company, location and year. */
export async function checkStockTx(tx: any, repairScope: RepairScope): Promise<StockCheck> {
  const scope = completeStockScope(repairScope);
  const settings = await stockSettingsTx(tx, scope);
  const yearOpens = await yearOpensTx(tx, scope);
  const areas: StockAreaCheck[] = [];
  for (const area of STOCK_AREAS)
    areas.push(await checkStockAreaTx(tx, area, scope, settings, yearOpens));
  const total = diff('MAIN_STOCK', {});
  for (const a of areas)
    for (const d of a.diffs) {
      total.insert += d.insert;
      total.update += d.update;
      total.delete += d.delete;
    }
  return {
    areas,
    diffs: total.insert + total.update + total.delete ? [total] : [],
    fingerprint: sha(areas.map((a) => [a.area, a.fingerprint])),
    coverage: stockCoverage(),
  };
}

export interface StockAreaPage {
  area: string;
  title: string;
  summary: StockSummary;
  total: number;
  offset: number;
  vouchers: StockVoucherCheck[];
}

/** A page of one area's vouchers needing attention (all of one status when asked). */
export function stockPageOf(
  check: StockAreaCheck,
  options: { offset?: number; limit?: number; status?: string } = {},
): StockAreaPage {
  const listed = check.vouchers.filter((v) =>
    options.status ? v.status === options.status : v.status !== 'match',
  );
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(Math.max(1, options.limit ?? 50), 100);
  return {
    area: check.area,
    title: check.title,
    summary: check.summary,
    total: listed.length,
    offset,
    vouchers: listed.slice(offset, offset + limit),
  };
}

/** What the operator calls the columns a stock row can differ in. */
const COLUMN_LABEL: Readonly<Record<string, string>> = {
  ITM_PCS: 'pieces',
  ITM_GWT: 'gross weight',
  ITM_NWT: 'net weight',
  ITM_TOUCH: 'touch',
  ITM_WEST: 'wastage',
  ITM_FINE: 'fine',
  ITM_RATE: 'rate',
  ITM_AMT: 'amount',
  NET_AMT: 'net amount',
  LBR_AMT: 'labour',
  OTH_AMT: 'other amount',
  TAG_NO: 'tag',
  VCH_SRNO: 'tag serial',
  IT_CODE: 'item',
  AC_CODE: 'party',
  ITM_SIGN: 'in or out',
  TR_TYPE: 'movement type',
  VCH_DATE: 'date',
  ENTRY_TIME: 'entry time',
  KR_NWT: 'karigar net weight',
  KR_FINE: 'karigar fine',
  KR_COST: 'cost',
  DATA_TYPE: 'data type',
};
const columnLabel = (col: string): string =>
  COLUMN_LABEL[col] ?? col.toLowerCase().replace(/_/g, ' ');

const VERDICT: Readonly<Record<StockVoucherStatus, string>> = {
  match: 'matches',
  minor: 'differs only in empty cells or the entry time',
  differs: 'does not match',
  missing: 'has no stock rows',
  orphan: 'has stock rows but no voucher',
  unverified: 'was not checked',
};

/** A line of the preview for one voucher, in the operator's words. */
export function stockSampleOf(area: StockAreaCheck, v: StockVoucherCheck): string {
  const distinct = (changes: StockRowChange[]) =>
    [...new Set(changes.map((c) => c.col))].map(columnLabel);
  const values = v.changed.filter((c) => c.kind === 'value');
  const soft = v.changed.filter((c) => c.kind !== 'value');
  const parts = [
    v.onlyExpected.length ? `${v.onlyExpected.length} stock row(s) missing` : '',
    v.onlyStored.length ? `${v.onlyStored.length} extra stock row(s)` : '',
    values.length
      ? `${new Set(values.map((c) => c.key)).size} row(s) changed (${distinct(values).join(', ')})`
      : '',
    soft.length ? `empty or entry time: ${distinct(soft).join(', ')}` : '',
  ].filter(Boolean);
  return `${area.title} ${v.coBook}/${v.vchNo} ${VERDICT[v.status]}${parts.length ? ` (${parts.join('; ')})` : ''}${v.reason ? ` - ${v.reason}` : ''}`;
}

/** Read-only check of one area for the screen's paged list (not audited: the preview showed the same data). */
export async function stockCheck(
  prisma: any,
  areaId: string,
  repairScope: RepairScope,
  options: { offset?: number; limit?: number; status?: string } = {},
): Promise<StockAreaPage> {
  const area = STOCK_AREAS.find((a) => a.id === areaId);
  if (!area) throw new RepairError('unknown-operation', `unknown stock area: ${areaId}`);
  return withTxBudget(prisma, repairScope.tenantId, 'heavy', async (tx: any) => {
    const scope = completeStockScope(repairScope);
    const settings = await stockSettingsTx(tx, scope);
    const check = await checkStockAreaTx(tx, area, scope, settings, await yearOpensTx(tx, scope));
    return stockPageOf(check, options);
  });
}

/** The areas the screen lists, in order. */
export const stockAreaList = (): Array<{ id: string; title: string }> =>
  STOCK_AREAS.map((a) => ({ id: a.id, title: a.title }));
