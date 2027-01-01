import { createHash } from 'node:crypto';
import type { Tx } from '@datacare/db';
import { queryBound, quoteIdent } from '../security/sql.js';
import { tableColumnsTx } from '../shared/schemaCatalog.js';
import { withTxBudget } from '../shared/txBudget.js';
import { diff, RepairError, type RepairScope, type RepairTableDiff } from './dataRepair.js';
import { cellKind, type StockCellKind } from './stockRefreshCells.js';
import { CORRECTED_TABLES, correctedSourceTx } from './stockRefreshCorrections.js';
import { stockCoverage, type StockCoverage } from './stockRefreshCoverage.js';
import { DERIVED_STATEMENTS, DM_COLUMNS, LOT_COLUMNS } from './stockRefreshDerivedSpecs.js';
import {
  STOCK_AREAS,
  STOCK_COLUMNS,
  STOCK_STATEMENTS,
  type StatementTerms,
  type StockArea,
  type StockJoin,
  type StockSettings,
  type StockStatement,
  type StockTarget,
} from './stockRefreshSpecs.js';
import { readerBooks, readerInout } from './stockRefreshWebBooks.js';

/**
 * Data Refresh > Stock as a CHECK (WP-D3, G47; finished for the Lite voucher types by WP-D3F, G109). The desktop's
 * Stock button (`MS_UPDATE.cs:2671-3047`) corrects fields of the voucher lines, deletes MAIN_STOCK, LOT_DETL, DM_DATA
 * and DM_KR_DATA, and rebuilds them through 74 `Ac_Stock` builders. The web does not copy the wipe. For each voucher
 * family this reads the voucher's own lines as the desktop would read them after its corrections
 * (`stockRefreshCorrections.ts`), runs the desktop's builders over them (`stockRefreshSpecs.ts`,
 * `stockRefreshDerivedSpecs.ts`: one read-only SELECT per `INSERT ... SELECT` of `Ac_Stock.cs`), and compares the rows
 * the builders would write with the stock, design-movement and lot rows that are stored. Nothing is written and nothing
 * can be applied yet (decision D11: Apply per family only after the fixtures check clean and a replay of the real year
 * shows no `differs`).
 *
 * Every builder of a voucher type the Lite edition makes is read; the builders of the other voucher types are named on
 * every result as not checked (`stockRefreshCoverage.ts`), so a result with no difference is a clean check of the
 * Lite vouchers only. "Never guess": a voucher the builders cannot settle is `unverified`, never a difference: a year
 * with no opening date (two builders read it), a line the desktop corrects in a way its own values do not settle, and
 * an opening carried from the previous year, for which the web keeps no stock rows (a recorded adaptation). Nothing is compared away silently either: a cell that differs only because one
 * side is empty and the other is 0 or '' is `minor`, and a different entry time is `minor`, never a match.
 */

/**
 * `minor`: the rows hold the same figures and differ only in cells the desktop would fill (an empty cell where it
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

export type { StockCellKind } from './stockRefreshCells.js';

export interface StockRowChange {
  key: string;
  /** The table of the row; MAIN_STOCK keys are `SR_NO/ISR_NO`, the others start with the table name. */
  table: StockTarget;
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
  /** Why, in the operator's words. */
  reason?: string;
  /** The desktop lines behind the reason, for the maintainer (not shown on the screen). */
  desktop?: string[];
  /** Row keys stored but not built, built but not stored, and the columns that differ. */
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
  /** Rows a rebuild would add, change and remove, by table, in the vouchers that differ or are missing. */
  diffs: RepairTableDiff[];
  fingerprint: string;
}

/** The tables the check compares, and the INSERT column list of each. */
export const STOCK_TARGETS: readonly StockTarget[] = ['MAIN_STOCK', 'DM_DATA', 'LOT_DETL'];
export const TARGET_COLUMNS: Readonly<Record<StockTarget, readonly string[]>> = {
  MAIN_STOCK: STOCK_COLUMNS,
  DM_DATA: DM_COLUMNS,
  LOT_DETL: LOT_COLUMNS,
};
/** Every statement the check runs: MAIN_STOCK, then the lot and design-movement builders. */
export const CHECK_STATEMENTS: readonly StockStatement[] = [
  ...STOCK_STATEMENTS,
  ...DERIVED_STATEMENTS,
];
const targetOf = (s: StockStatement): StockTarget => s.target ?? 'MAIN_STOCK';

const sha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** The rows of one voucher, whatever order the database returned them in: a preview and its apply must agree. */
const shaOfRows = (rows: unknown[]): string => sha(rows.map((row) => JSON.stringify(row)).sort());
const text = (value: unknown): string => (value == null ? '' : String(value));

/** `A.COL` becomes `A."COL"` for the statement aliases (A source, B book, C and D joined, Y year). */
const quoteColumns = (sql: string): string =>
  sql.replace(/\b([ABCDY])\.([A-Z][A-Z0-9_]*)\b/g, '$1."$2"');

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
  return CHECK_STATEMENTS.filter((s) => s.area === area && (!s.when || s.when(settings)));
}

export function termsOf(settings: StockSettings): StatementTerms {
  const tagWeights = settings.stockView === 'NEW';
  return {
    saleGross: tagWeights ? 'A.TAG_GWT' : 'A.ITM_GWT',
    saleNet: tagWeights ? 'A.TAG_NWT' : 'A.ITM_NWT',
    oldMetalNet: settings.oldGoldType === 'G' ? 'A.ITM_GWT' : 'A.ITM_NWT',
  };
}

const columnTypes = new Map<string, Map<string, string>>();
async function columnTypesTx(tx: Tx, table: StockTarget): Promise<Map<string, string>> {
  const known = columnTypes.get(table);
  if (known) return known;
  const rows = await queryBound<{ name: string; type: string }>(
    tx,
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type
       FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.attnum>0 AND NOT a.attisdropped`,
    [quoteIdent(table)],
  );
  const types = new Map(rows.map((row) => [row.name, row.type]));
  columnTypes.set(table, types);
  return types;
}

/** The company's settings the desktop builders branch on, with the desktop's own blank defaults. */
export async function stockSettingsTx(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<StockSettings> {
  const one = async (sql: string): Promise<Record<string, unknown>> =>
    (await queryBound<Record<string, unknown>>(tx, sql, [scope.tenantId, scope.coCode]))[0] ?? {};
  const view = await one(
    `SELECT upper(btrim(coalesce("STOCK_RPT_TYPE",''))) AS v FROM "CO_SET"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id LIMIT 1`,
  );
  const flags = await one(
    `SELECT upper(btrim(coalesce("SL_TAG_WT_DIFF",''))) AS diff, upper(btrim(coalesce("OLD_GOLD_TYPE",''))) AS gold
       FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
  );
  const types = await queryBound<{ t: string }>(
    tx,
    `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) AS t FROM "CO_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2`,
    [scope.tenantId, scope.coCode],
  );
  return {
    // The installed default is OLD (Ac_Image.cs:7333); only NEW posts the tag's own weights.
    stockView: text(view.v) === 'NEW' ? 'NEW' : 'OLD',
    slTagWtDiff: text(flags.diff) === 'Y',
    oldGoldType: text(flags.gold),
    companyTypes: types.map((row) => row.t).filter(Boolean),
  };
}

export interface CompleteScope {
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
const SOURCE_TABLES: ReadonlySet<string> = new Set(CHECK_STATEMENTS.map((s) => s.table));
function sourceTable(table: string): string {
  if (!SOURCE_TABLES.has(table)) throw new Error(`${table} is not a stock source table`);
  return quoteIdent(table);
}

const BOOK_JOIN = `LEFT JOIN "BOOK_DATA" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE"
  AND B."LC_CODE"=A."LC_CODE" AND B."CO_BOOK"=A."CO_BOOK"`;
/** The desktop joins a voucher's header and lines on the whole voucher key. */
const sameVoucher = (alias: string) =>
  `${alias}.tenant_id=A.tenant_id AND ${alias}."CO_CODE"=A."CO_CODE" AND ${alias}."LC_CODE"=A."LC_CODE"
  AND ${alias}."CO_YEAR"=A."CO_YEAR" AND ${alias}."CO_BOOK"=A."CO_BOOK" AND ${alias}."VCH_NO"=A."VCH_NO"`;
/** The detail line D of a stone line A: the same voucher and D.OLD_SRNO = A.SR_NO (Ac_Stock.cs:743, :801, ...). */
const DETAIL_TABLE: Partial<Record<StockJoin, string>> = {
  detailBar: 'BAR_DETL',
  detailSl: 'SL_DETL',
  detailRateCutIsu: 'RATE_CUT_ISU',
  detailRateCutRec: 'RATE_CUT_REC',
  detailBarCan: 'BAR_CAN_DETL',
  detailApr: 'APR_DETL',
};
const HEADER_TABLE: Partial<Record<StockJoin, string>> = {
  headerPr: 'PR_DATA',
  headerBar: 'BAR_DATA',
  headerBarCan: 'BAR_CAN_DATA',
};
async function joinSqlTx(tx: Tx, join: StockJoin, settings: StockSettings): Promise<string> {
  const detail = DETAIL_TABLE[join];
  if (detail)
    return `JOIN ${await correctedSourceTx(tx, detail, settings)} D ON ${sameVoucher('D')} AND D."OLD_SRNO"=A."SR_NO"`;
  const header = HEADER_TABLE[join];
  if (header) return `LEFT JOIN ${quoteIdent(header)} C ON ${sameVoucher('C')}`;
  switch (join) {
    case 'orderBook':
      return `LEFT JOIN "BOOK_DATA" C ON C.tenant_id=A.tenant_id AND C."CO_CODE"=A."CO_CODE"
  AND C."LC_CODE"=A."LC_CODE" AND C."CO_BOOK"=A."ORD_DBCD"`;
    case 'barData':
      return `JOIN "BAR_DATA" C ON ${sameVoucher('C')}`;
    case 'item':
      return `LEFT JOIN "ITEM_MAST" C ON C.tenant_id=A.tenant_id AND C."CO_CODE"=A."CO_CODE" AND C."IT_CODE"=A."IT_CODE"`;
    case 'party':
      return `LEFT JOIN "AC_MAST" D ON D.tenant_id=C.tenant_id AND D."CO_CODE"=C."CO_CODE" AND D."AC_CODE"=C."AC_CODE"`;
    default:
      throw new Error(`unknown stock join ${join}`);
  }
}
/** The year's opening date (the desktop's MOp_dt); YEAR_MAST keeps it as text, read as the other writers do. */
const YEAR_JOIN = `LEFT JOIN (SELECT tenant_id,"CO_CODE","CO_YEAR",
    min(CASE WHEN left(btrim("OP_DATE"::text),10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN left(btrim("OP_DATE"::text),10)::date END) AS "OP_DATE"
    FROM "YEAR_MAST" GROUP BY tenant_id,"CO_CODE","CO_YEAR") Y ON Y.tenant_id=A.tenant_id
  AND Y."CO_CODE"=A."CO_CODE" AND Y."CO_YEAR"=A."CO_YEAR"`;
/** An opening Balance TrFr carried from the closed year: the web posts no stock for it (desktop-adaptations.md). */
const NOT_CARRIED = `A."CARRIED_FROM" IS NULL`;

/** The read-only SELECT of one desktop statement: its rows as the target table would store them, as JSON. */
export async function statementSqlTx(
  tx: Tx,
  statement: StockStatement,
  settings: StockSettings,
): Promise<{ sql: string; params: unknown[] }> {
  const target = targetOf(statement);
  const columns = statement.columns ?? TARGET_COLUMNS[target];
  const types = await columnTypesTx(tx, target);
  const list =
    typeof statement.select === 'function' ? statement.select(termsOf(settings)) : statement.select;
  const expressions = splitSelectList(list);
  if (expressions.length !== columns.length)
    throw new Error(
      `${statement.area}/${statement.id}: ${expressions.length} expressions, expected ${columns.length}`,
    );
  const valueOf = (col: string, expression: string): string => {
    let sql = quoteColumns(expression);
    // MS_UPDATE.cs:2829-2830: after the rebuild the desktop blanks a NULL size and design number of every stock row,
    // and :3047 gives a stock row with no table code the table '001'.
    if (target === 'MAIN_STOCK' && (col === 'ITM_SIZE' || col === 'DESIGN_NO'))
      sql = `coalesce((${sql})::text,'')`;
    if (target === 'MAIN_STOCK' && col === 'TBL_CODE')
      sql = `CASE WHEN rtrim((${sql})::text) <> '' THEN (${sql})::text ELSE '001' END`;
    return `CAST((${sql}) AS ${types.get(col) ?? 'text'})`;
  };
  const chunks: string[] = [];
  for (let i = 0; i < columns.length; i += 25) {
    const pairs = columns
      .slice(i, i + 25)
      .map((col, j) => `'${col}', ${valueOf(col, expressions[i + j]!)}`);
    chunks.push(`jsonb_build_object(${pairs.join(', ')})`);
  }
  // Why the desktop's correction of a line this row is built from is not settled (stockRefreshCorrections.ts).
  const detail = (statement.joins ?? []).map((j) => DETAIL_TABLE[j]).find(Boolean);
  const doubts = [
    CORRECTED_TABLES.includes(statement.table) ? `A."__unsure"` : '',
    detail && CORRECTED_TABLES.includes(detail) ? `D."__unsure"` : '',
    statement.unsure
      ? `CASE WHEN ${quoteColumns(statement.unsure.when)} THEN '${statement.unsure.lines.replace(/'/g, '')}' END`
      : '',
  ].filter(Boolean);
  const doubt = doubts.length ? `concat_ws(' ',${doubts.join(',')})` : `''`;
  chunks.push(
    `jsonb_build_object('__table','${target}','__unsure',${statement.groupBy ? `string_agg(DISTINCT nullif(${doubt},''),' ')` : doubt})`,
  );
  // $1..$4 are tenant, company, location and year; each statement value after them is bound, never spliced in.
  const params: unknown[] = [];
  const bind = (value: unknown, cast: string): string => {
    params.push(value);
    return `$${4 + params.length}::${cast}`;
  };
  const where = [`A.tenant_id=$1`, `A."CO_CODE"=$2`, `A."LC_CODE"=$3`, `A."CO_YEAR"=$4`];
  if (statement.books) {
    // The web's own family names and one-direction books count as the desktop's (stockRefreshWebBooks.ts, G384/G383).
    where.push(
      `upper(btrim(coalesce(B."MAIN_BOOK",''))) = ANY(${bind(readerBooks(statement.books), 'text[]')})`,
    );
    const inout = readerInout(statement.books, statement.inout);
    if (inout) where.push(`upper(btrim(coalesce(B."BOOK_INOUT",'')))=${bind(inout, 'text')}`);
  }
  if (statement.table === 'ITM_OPBL') where.push(NOT_CARRIED);
  for (const condition of statement.where ?? []) where.push(`(${quoteColumns(condition)})`);
  sourceTable(statement.table);
  const joins = [statement.books ? BOOK_JOIN : ''];
  for (const join of statement.joins ?? []) joins.push(await joinSqlTx(tx, join, settings));
  if (statement.year) joins.push(YEAR_JOIN);
  return {
    sql: `SELECT ${chunks.join(' || ')} AS r FROM ${await correctedSourceTx(tx, statement.table, settings)} A ${joins.filter(Boolean).join(' ')}
      WHERE ${where.join(' AND ')}${statement.groupBy ? ` GROUP BY ${quoteColumns(statement.groupBy)}` : ''}`,
    params,
  };
}

type Row = Record<string, unknown>;
const voucherKey = (row: Row): string => `${text(row.CO_BOOK).trim()}/${text(row.VCH_NO).trim()}`;
const tableOf = (row: Row): StockTarget => (row.__table as StockTarget) ?? 'MAIN_STOCK';
/** MAIN_STOCK rows keep the key they always had (`SR_NO/ISR_NO`); the other tables' keys name the table. */
function rowKey(row: Row): string {
  const n = (col: string) => Number(row[col] ?? 0);
  switch (tableOf(row)) {
    case 'DM_DATA':
      return `DM_DATA ${n('MAIN_SRNO')}/${n('SR_NO')}/${n('ISR_NO')}`;
    case 'LOT_DETL':
      return `LOT_DETL ${n('SR_NO')}`;
    default:
      return `${n('SR_NO')}/${n('ISR_NO')}`;
  }
}

/** Rows keyed by table and key; a repeated key gets `#2`, `#3` so no row hides behind another. */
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

/** The columns a built row carries (those of its statement's INSERT), in the table's desktop column order. */
const columnsOf = (row: Row): string[] => TARGET_COLUMNS[tableOf(row)].filter((c) => c in row);

function compareRows(stored: Row[], expected: Row[]) {
  const s = keyed(stored);
  const e = keyed(expected);
  const onlyStored = [...s.keys()].filter((key) => !e.has(key));
  const onlyExpected = [...e.keys()].filter((key) => !s.has(key));
  const changed: StockRowChange[] = [];
  for (const [key, want] of e) {
    const have = s.get(key);
    if (!have) continue;
    // Only the columns the desktop's INSERT writes: a column it leaves out keeps the table's default.
    for (const col of columnsOf(want)) {
      const kind = cellKind(col, have[col] ?? null, want[col] ?? null);
      if (kind !== 'same')
        changed.push({
          key,
          table: tableOf(want),
          col,
          stored: have[col] ?? null,
          expected: want[col] ?? null,
          kind,
        });
    }
  }
  return { onlyStored, onlyExpected, changed };
}

/** What the check keeps of a stored row: every desktop column of its table, as the database holds it. */
const comparable = (table: StockTarget, row: Row): Row => ({
  __table: table,
  ...Object.fromEntries(TARGET_COLUMNS[table].map((c) => [c, row[c] ?? null])),
});
/** A built row, as the statement wrote it, without the reasons it carries. */
const builtRow = (row: Row): Row =>
  Object.fromEntries(Object.entries(row).filter(([k]) => k !== '__unsure'));

const emptySummary = (): StockSummary => ({
  match: 0,
  minor: 0,
  differs: 0,
  missing: 0,
  orphan: 0,
  unverified: 0,
  total: 0,
});

/** Why the area cannot be settled from the stored rows (plain words, then the desktop lines), or null. */
export function unverifiedReason(
  area: StockArea,
  _settings: StockSettings,
  yearOpens: boolean,
): { reason: string; desktop: string[] } | null {
  if (CHECK_STATEMENTS.some((s) => s.area === area.id && s.year) && !yearOpens)
    return {
      reason:
        'The year has no opening date, which the stock of this area is built from, so these vouchers are not checked.',
      desktop: ['MOp_dt: Ac_Stock.cs:16, :69, :93, :737'],
    };
  return null;
}

/**
 * The rows the desktop's builders would write for the area's vouchers, from the lines as the desktop reads them after
 * its corrections, by voucher (`CO_BOOK/VCH_NO`). Each row names its table (`__table`) and the desktop lines of any
 * correction that does not settle it (`__unsure`). Reads only. This is what an Apply would insert.
 */
export async function buildAreaRowsTx(
  tx: Tx,
  area: StockArea,
  scope: CompleteScope,
  settings: StockSettings,
): Promise<Map<string, Row[]>> {
  const built = new Map<string, Row[]>();
  const base = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear];
  for (const statement of statementsOf(area.id, settings)) {
    const { sql, params } = await statementSqlTx(tx, statement, settings);
    const rows = await queryBound<{ r: Row }>(tx, sql, [...base, ...params]);
    for (const { r } of rows) {
      const key = voucherKey(r);
      const list = built.get(key) ?? [];
      list.push(r);
      built.set(key, list);
    }
  }
  return built;
}

/** The plain-words reason of a voucher whose lines the desktop corrects in a way their values do not settle. */
const UNSETTLED =
  'The desktop first corrects lines of this voucher from other lines of the same tag, or renumbers a tag serial, so its stock is not checked.';
const CARRIED =
  'This opening was carried from the previous year. The web keeps no stock rows for it (its stock continues from the closed year), so it is not compared.';

/** Check one area: every voucher's built rows against its stored stock, design-movement and lot rows. */
export async function checkStockAreaTx(
  tx: Tx,
  area: StockArea,
  scope: CompleteScope,
  settings: StockSettings,
  yearOpens: boolean,
): Promise<StockAreaCheck> {
  const expected = new Map<string, Row[]>();
  const sourceVouchers = new Map<string, { date: string | null; carried: boolean }>();
  const base = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear];
  const bookIds = (alias: string) =>
    area.books
      ? `${alias}."CO_BOOK" IN (SELECT b."CO_BOOK" FROM "BOOK_DATA" b
          WHERE b.tenant_id=${alias}.tenant_id AND b."CO_CODE"=${alias}."CO_CODE" AND b."LC_CODE"=${alias}."LC_CODE"
            AND upper(btrim(coalesce(b."MAIN_BOOK",''))) = ANY($5::text[]))`
      : `true`;
  const bookParams = area.books ? [...base, readerBooks(area.books)] : base;

  const unsettled = unverifiedReason(area, settings, yearOpens);
  if (!unsettled)
    for (const [key, rows] of await buildAreaRowsTx(tx, area, scope, settings))
      expected.set(key, rows);
  // Every voucher that has rows in a source table of the area.
  for (const table of new Set(
    CHECK_STATEMENTS.filter((s) => s.area === area.id).map((s) => s.table),
  )) {
    // A table without VCH_DATE (the item opening) has no voucher date to show.
    const columns = await tableColumnsTx(tx, table);
    const dated = columns.has('VCH_DATE');
    const carried = columns.has('CARRIED_FROM')
      ? `bool_and(A."CARRIED_FROM" IS NOT NULL)`
      : 'false';
    const rows = await queryBound<{ b: string; v: string; d: string | null; c: boolean }>(
      tx,
      `SELECT btrim(A."CO_BOOK") AS b, btrim(A."VCH_NO") AS v, ${dated ? 'min(A."VCH_DATE")::text' : 'NULL::text'} AS d,
                ${carried} AS c
           FROM ${sourceTable(table)} A
          WHERE A.tenant_id=$1 AND A."CO_CODE"=$2 AND A."LC_CODE"=$3 AND A."CO_YEAR"=$4 AND ${bookIds('A')}
          GROUP BY 1,2`,
      bookParams,
    );
    for (const row of rows) {
      const key = `${row.b}/${row.v}`;
      const known = sourceVouchers.get(key);
      sourceVouchers.set(key, {
        date: known?.date ?? row.d,
        carried: (known ? known.carried : true) && row.c,
      });
    }
  }
  // The stored rows of the area in every table the desktop rebuilds: its books, or (the item opening) its book name.
  const stored = new Map<string, Row[]>();
  for (const table of STOCK_TARGETS) {
    const filter = storedFilterOf(area, table);
    if (!filter) continue;
    const rows = await queryBound<{ r: Row }>(
      tx,
      `SELECT to_jsonb(t) AS r FROM ${quoteIdent(table)} t
        WHERE t.tenant_id=$1 AND t."CO_CODE"=$2 AND t."LC_CODE"=$3 AND t."CO_YEAR"=$4 AND ${filter.where}`,
      [...base, filter.param],
    );
    for (const { r } of rows) {
      const key = voucherKey(r);
      const list = stored.get(key) ?? [];
      list.push(comparable(table, r));
      stored.set(key, list);
    }
  }

  const keys = [
    ...new Set([...expected.keys(), ...stored.keys(), ...sourceVouchers.keys()]),
  ].sort();
  const vouchers: StockVoucherCheck[] = [];
  for (const key of keys) {
    const [coBook = '', vchNo = ''] = key.split('/');
    const have = stored.get(key) ?? [];
    const built = expected.get(key) ?? [];
    const want = built.map(builtRow);
    const source = sourceVouchers.get(key);
    const vchDate = source?.date ?? (text(have[0]?.VCH_DATE ?? want[0]?.VCH_DATE) || null);
    const common = {
      coBook,
      vchNo,
      vchDate,
      storedRows: have.length,
      expectedRows: want.length,
      storedHash: shaOfRows(have),
      expectedHash: shaOfRows(want),
    };
    const doubts = [
      ...new Set(built.flatMap((r) => text(r.__unsure).split(/\s+/).filter(Boolean))),
    ];
    const notChecked = unsettled
      ? unsettled
      : source?.carried && !built.length
        ? { reason: CARRIED, desktop: ['desktop-adaptations.md: New-year opening stock'] }
        : doubts.length
          ? { reason: UNSETTLED, desktop: doubts }
          : null;
    if (notChecked) {
      vouchers.push({
        ...common,
        status: 'unverified',
        reason: notChecked.reason,
        desktop: notChecked.desktop,
        onlyStored: [],
        onlyExpected: [],
        changed: [],
      });
      continue;
    }
    const found = compareRows(have, want);
    const orphan = have.length > 0 && !source;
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
  return {
    area: area.id,
    title: area.title,
    summary,
    vouchers,
    diffs: tableDiffs(vouchers),
    fingerprint: sha(
      vouchers.map((v) => [v.coBook, v.vchNo, v.status, v.storedHash, v.expectedHash]),
    ),
  };
}

/** The item opening's own book name in each table, which no other area's rows carry (Ac_Stock.cs:16, :737). */
const OPENING_NAMES: Partial<Record<StockTarget, string>> = {
  MAIN_STOCK: 'ITM OPBL',
  DM_DATA: 'ITOBL',
};

/**
 * Which stored rows of a target table belong to the area (alias `t`, $1..$4 the session scope, $5 the bound value):
 * the rows of its books, or (the item opening, which takes no book) the rows of its own book name. Book '000' holds
 * Item Opening's rows next to the tags of Tag Opening, so an opening row is the item opening's alone. Null when the
 * area writes no row to the table.
 */
export function storedFilterOf(
  area: StockArea,
  table: StockTarget,
): { where: string; param: unknown } | null {
  const ownName = area.bookNames?.[table];
  if (!area.books && !ownName) return null;
  if (!area.books) return { where: `t."BOOK_NAME"=$5::text`, param: ownName };
  const opening = OPENING_NAMES[table];
  return {
    where: `t."CO_BOOK" IN (SELECT b."CO_BOOK" FROM "BOOK_DATA" b
          WHERE b.tenant_id=t.tenant_id AND b."CO_CODE"=t."CO_CODE" AND b."LC_CODE"=t."LC_CODE"
            AND upper(btrim(coalesce(b."MAIN_BOOK",''))) = ANY($5::text[]))${opening ? ` AND coalesce(t."BOOK_NAME",'')<>'${opening}'` : ''}`,
    param: readerBooks(area.books),
  };
}

/** The source tables an area's builders read: each statement's table and the detail lines it joins. */
export function areaSourceTables(areaId: string): string[] {
  const tables = new Set<string>();
  for (const s of CHECK_STATEMENTS.filter((x) => x.area === areaId)) {
    tables.add(s.table);
    for (const j of s.joins ?? []) {
      const detail = DETAIL_TABLE[j];
      if (detail) tables.add(detail);
    }
  }
  return [...tables];
}

export const keyTable = (key: string): StockTarget =>
  key.startsWith('DM_DATA ') ? 'DM_DATA' : key.startsWith('LOT_DETL ') ? 'LOT_DETL' : 'MAIN_STOCK';

/** The rows a rebuild of the vouchers that differ (or miss rows, or differ in empty cells) would add, change and remove. */
function tableDiffs(vouchers: StockVoucherCheck[]): RepairTableDiff[] {
  const out: RepairTableDiff[] = [];
  for (const table of STOCK_TARGETS) {
    const counts = diff(table, {});
    for (const v of vouchers.filter((x) => ['differs', 'missing', 'minor'].includes(x.status))) {
      counts.insert += v.onlyExpected.filter((k) => keyTable(k) === table).length;
      counts.delete += v.onlyStored.filter((k) => keyTable(k) === table).length;
      counts.update += new Set(v.changed.filter((c) => c.table === table).map((c) => c.key)).size;
    }
    if (counts.insert + counts.update + counts.delete) out.push(counts);
  }
  return out;
}

/** The year's opening date exists, which two builders read. */
export async function yearOpensTx(tx: Tx, scope: CompleteScope): Promise<boolean> {
  const rows = await queryBound<{ d: string | null }>(
    tx,
    `SELECT min(left(btrim("OP_DATE"::text),10)) FILTER (WHERE left(btrim("OP_DATE"::text),10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') AS d
       FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
    [scope.tenantId, scope.coCode, scope.coYear],
  );
  return Boolean(rows[0]?.d);
}

export interface StockCheck {
  areas: StockAreaCheck[];
  diffs: RepairTableDiff[];
  fingerprint: string;
  /** What the check covers and what it leaves out, on every result. */
  coverage: StockCoverage;
}

/** Every area of the session's company, location and year. */
export async function checkStockTx(tx: Tx, repairScope: RepairScope): Promise<StockCheck> {
  const scope = completeStockScope(repairScope);
  const settings = await stockSettingsTx(tx, scope);
  const yearOpens = await yearOpensTx(tx, scope);
  const areas: StockAreaCheck[] = [];
  for (const area of STOCK_AREAS)
    areas.push(await checkStockAreaTx(tx, area, scope, settings, yearOpens));
  const totals = new Map<string, RepairTableDiff>();
  for (const a of areas)
    for (const d of a.diffs) {
      const total = totals.get(d.table) ?? diff(d.table, {});
      total.insert += d.insert;
      total.update += d.update;
      total.delete += d.delete;
      totals.set(d.table, total);
    }
  return {
    areas,
    diffs: STOCK_TARGETS.flatMap((t) => (totals.has(t) ? [totals.get(t)!] : [])),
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

/** Read-only check of one area for the screen's paged list (not audited: the preview showed the same data). */
export async function stockCheck(
  prisma: any,
  areaId: string,
  repairScope: RepairScope,
  options: { offset?: number; limit?: number; status?: string } = {},
): Promise<StockAreaPage> {
  const area = STOCK_AREAS.find((a) => a.id === areaId);
  if (!area) throw new RepairError('unknown-operation', `unknown stock area: ${areaId}`);
  return withTxBudget(prisma, repairScope.tenantId, 'heavy', async (tx: Tx) => {
    const scope = completeStockScope(repairScope);
    const settings = await stockSettingsTx(tx, scope);
    const check = await checkStockAreaTx(tx, area, scope, settings, await yearOpensTx(tx, scope));
    return stockPageOf(check, options);
  });
}

/** The areas the screen lists, in order. */
export const stockAreaList = (): Array<{ id: string; title: string }> =>
  STOCK_AREAS.map((a) => ({ id: a.id, title: a.title }));
