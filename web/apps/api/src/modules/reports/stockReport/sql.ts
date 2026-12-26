import { yearStockRowsSql } from '../../shared/carriedStock.js';
import type { Column, Dimension, StockFilters } from './parse.js';

/**
 * Read-only SQL for the Stock Report (RP_STOCK.cs:4277-4695 Stock_Summ, 2816-3227 DGV_DoubleClick).
 *
 * Every fragment is a constant chosen by the dimension or column; every request value is pushed to `values`
 * and referenced as `$n`. Stock truth is the signed MAIN_STOCK movement (`ITM_SIGN`), never a BAR_DETL
 * snapshot. Nothing is written: the desktop's load-time UPDATEs (RP_STOCK.cs:3651-3653) and Trading UPDATE
 * (RP_STOCK.cs:4641) are replaced by COALESCE rules (NULL STK_DISPLAY of an existing item = shown, NULL SAFE_NAME = MAIN, blank
 * counter = 001, blank item trading type = its group's).
 *
 * The rows added up are the year's MAIN_STOCK plus the openings Balance TrFr carries into it without posting them
 * (`stockRows`, shared/carriedStock.ts), so a new year opens with the closing of the year before (B125).
 */
export interface SqlQuery {
  text: string;
  values: unknown[];
}
export interface StockScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
  /** CO_STK_MERGE = Y: the company condition is dropped inside the tenant (RP_STOCK.cs:4284). */
  merge: boolean;
  /** ITM_WITH_LOT_STK = Y: the Safe dimension groups by the stock lot (RP_STOCK.cs:4483-4485). */
  itemLot?: boolean;
}

/**
 * The stock rows of the report's year as a table expression: its MAIN_STOCK rows and the carried item and tag openings
 * (RP_STOCK.cs:4284 reads one year's MAIN_STOCK, whose opening rows are the desktop's ITOBL and TAGOP rows). Binds the
 * tenant, company (dropped when the companies' stock is merged), location and year to `values`.
 */
function stockRows(scope: StockScope, values: unknown[]): string {
  const bind = (v: unknown) => {
    values.push(v);
    return `$${values.length}`;
  };
  return yearStockRowsSql(
    {
      tenant: bind(scope.tenantId),
      company: scope.merge ? null : bind(scope.coCode),
      location: bind(scope.lcCode),
      year: bind(scope.coYear),
    },
    { tags: true },
  );
}

const ITEM_JOIN = `LEFT JOIN "ITEM_MAST" b ON b.tenant_id = a.tenant_id AND b."CO_CODE" = a."CO_CODE" AND b."IT_CODE" = a."IT_CODE"`;
const GROUP_JOIN = `LEFT JOIN LATERAL (SELECT "GR_NAME","TRAD_TYPE" FROM "GROUP_MAST" x WHERE x."CO_CODE" = b."CO_CODE" AND x."GR_CODE" = b."GR_CODE" LIMIT 1) g ON true`;

const IT_TYPE = `COALESCE(b."IT_TYPE", '')`;
const SAFE = `COALESCE(NULLIF(b."SAFE_NAME", ''), 'MAIN')`;
const LOT = `COALESCE(a."ITM_LOT", '')`;
const COUNTER = `COALESCE(NULLIF(a."TBL_CODE", ''), '001')`;
const TRADING = `COALESCE(NULLIF(b."TRAD_TYPE", ''), NULLIF(g."TRAD_TYPE", ''), '')`;

interface DimSpec {
  key: string;
  name: string;
  /** joins the key itself needs (drill-down uses only these). */
  keyJoins: string;
  /** joins the display name needs, in addition. */
  nameJoins: string;
}
const DIM: Record<Dimension, DimSpec> = {
  item: {
    key: `COALESCE(a."IT_CODE", '')`,
    name: `COALESCE(b."IT_NAME", '')`,
    keyJoins: '',
    nameJoins: '',
  },
  product: {
    key: `COALESCE(b."PR_CODE", '')`,
    name: `COALESCE(p."PR_NAME", '')`,
    keyJoins: '',
    nameJoins: `LEFT JOIN LATERAL (SELECT "PR_NAME" FROM "PRODUCT_MAST" x WHERE x."CO_CODE" = b."CO_CODE" AND x."PR_CODE" = b."PR_CODE" LIMIT 1) p ON true`,
  },
  group: {
    key: `COALESCE(b."GR_CODE", '')`,
    name: `COALESCE(g."GR_NAME", '')`,
    keyJoins: '',
    nameJoins: GROUP_JOIN,
  },
  safe: { key: SAFE, name: SAFE, keyJoins: '', nameJoins: '' },
  design: {
    key: `COALESCE(a."DESIGN_NO", '')`,
    name: `COALESCE(a."DESIGN_NO", '')`,
    keyJoins: '',
    nameJoins: '',
  },
  size: {
    key: `COALESCE(a."ITM_SIZE", '')`,
    name: `COALESCE(a."ITM_SIZE", '')`,
    keyJoins: '',
    nameJoins: '',
  },
  counter: {
    key: COUNTER,
    name: `COALESCE(t."TABLE_NAME", '')`,
    keyJoins: '',
    nameJoins: `LEFT JOIN LATERAL (SELECT "TABLE_NAME" FROM "TABLE_MAST" x WHERE x."CO_CODE" = a."CO_CODE" AND x."LC_CODE" = a."LC_CODE" AND x."TABLE_CODE" = ${COUNTER} LIMIT 1) t ON true`,
  },
  trading: {
    key: TRADING,
    name: `COALESCE(r."TRAD_NAME", '')`,
    keyJoins: GROUP_JOIN,
    nameJoins: `LEFT JOIN LATERAL (SELECT "TRAD_NAME" FROM "BAL_GR" x WHERE x."CO_CODE" = b."CO_CODE" AND x."TRAD_TYPE" = ${TRADING} LIMIT 1) r ON true`,
  },
};

/**
 * The WHERE clause shared by the summary and the drill-down. The business scope
 * (tenant, company, location, year) is the relation's: `stockRows` applies it inside every branch, so a predicate
 * repeated here would only hide the branches' row counts from the planner (no statistics reach a union's columns).
 */
function where(f: StockFilters, values: unknown[], hidden = false): string {
  const bind = (v: unknown) => {
    values.push(v);
    return `$${values.length}`;
  };
  const c: string[] = [];
  // Items marked "not displayed in stock" are left out (RP_STOCK.cs:4284 `B.STK_DISPLAY <> 'N'`). A NULL of an
  // existing item is shown (the form's load backfills it to 'Y', NextDm RP_STOCK.cs:3639), but a movement whose item
  // has no ITEM_MAST row is dropped: the LEFT JOIN leaves B.STK_DISPLAY NULL and `NULL <> 'N'` is not true (B150).
  // Written without a strict test on b so the planner keeps the LEFT JOIN plan (an `IS NOT NULL` would turn it into
  // an inner join, whose plan over the year's stock relation runs past the read budget on a large company).
  // The drill-down has no such condition and lists the hidden items too (RP_STOCK.cs:2896-2957).
  const listed = `CASE WHEN b."IT_CODE" IS NULL THEN 'N' ELSE 'Y' END`;
  c.push(hidden ? `${listed} <> 'N'` : `COALESCE(b."STK_DISPLAY", ${listed}) <> 'N'`);
  if (f.dataType && f.dataType !== 'C') c.push(`a."DATA_TYPE" = ${bind(f.dataType)}`);
  if (f.stockType === 'tag') c.push(`COALESCE(a."TAG_NO", 'N') <> 'N'`);
  if (f.stockType === 'item') c.push(`COALESCE(a."TAG_NO", 'N') = 'N'`);
  if (f.acCode !== undefined) c.push(`a."AC_CODE" = ${bind(f.acCode)}`);
  if (f.tagNo !== undefined) c.push(`a."TAG_NO" = ${bind(f.tagNo)}`);
  if (f.itemType !== undefined) c.push(`${IT_TYPE} = ${bind(f.itemType)}`);
  if (f.prCode !== undefined) c.push(`b."PR_CODE" = ${bind(f.prCode)}`);
  if (f.grCode !== undefined) c.push(`b."GR_CODE" = ${bind(f.grCode)}`);
  if (f.itCode !== undefined) c.push(`a."IT_CODE" = ${bind(f.itCode)}`);
  if (f.designNo !== undefined) c.push(`COALESCE(a."DESIGN_NO", '') = ${bind(f.designNo)}`);
  if (f.safe !== undefined) c.push(`${SAFE} = ${bind(f.safe)}`);
  if (f.tblCode !== undefined) c.push(`${COUNTER} = ${bind(f.tblCode)}`);
  return c.join(' AND ');
}

const sign = (col: string) =>
  `CASE WHEN a."ITM_SIGN" = '+' THEN COALESCE(${col}, 0) ELSE -COALESCE(${col}, 0) END`;

/** Item Lot leaves out the rows without a lot (`A.ITM_LOT <> ''`, RP_STOCK.cs:4421). */
const lotOnly = (dimension: Dimension, scope: StockScope): string =>
  dimension === 'safe' && scope.itemLot ? ` AND ${LOT} <> ''` : '';

/** Summary: one row per dimension value and item type, with the desktop's nine conditional sums. */
export function summaryQuery(
  dimension: Dimension,
  scope: StockScope,
  f: StockFilters,
  gross: boolean,
): SqlQuery {
  const values: unknown[] = [];
  const spec =
    dimension === 'safe' && scope.itemLot
      ? { key: LOT, name: LOT, keyJoins: '', nameJoins: '' }
      : DIM[dimension];
  const w = gross ? 'a."ITM_GWT"' : 'a."ITM_NWT"';
  const rows = stockRows(scope, values);
  const where_ = where(f, values);
  values.push(f.fromDate, f.toDate);
  const from = `$${values.length - 1}::date`;
  const to = `$${values.length}::date`;
  const inWin = `a."VCH_DATE" >= ${from} AND a."VCH_DATE" <= ${to}`;
  const flow = (signChar: '+' | '-', tr: string, col: string) =>
    `SUM(CASE WHEN ${inWin} AND a."ITM_SIGN" = '${signChar}' AND a."TR_TYPE" = '${tr}' THEN COALESCE(${col}, 0) ELSE 0 END)::float8`;
  const pair = (prefix: string, signChar: '+' | '-', tr: string) =>
    `${flow(signChar, tr, 'a."ITM_PCS"')} AS "${prefix}Pcs", ${flow(signChar, tr, w)} AS "${prefix}Wt"`;
  const text = `SELECT ${spec.key} AS code, ${spec.name} AS name, ${IT_TYPE} AS "itType",
  SUM(CASE WHEN a."VCH_DATE" < ${from} THEN ${sign('a."ITM_PCS"')} ELSE 0 END)::float8 AS "opPcs",
  SUM(CASE WHEN a."VCH_DATE" < ${from} THEN ${sign(w)} ELSE 0 END)::float8 AS "opWt",
  ${pair('pr', '+', 'P')}, ${pair('in', '+', 'I')}, ${pair('out', '-', 'O')}, ${pair('sl', '-', 'S')},
  SUM(CASE WHEN a."VCH_DATE" <= ${to} THEN ${sign('a."ITM_PCS"')} ELSE 0 END)::float8 AS "clPcs",
  SUM(CASE WHEN a."VCH_DATE" <= ${to} THEN ${sign(w)} ELSE 0 END)::float8 AS "clWt",
  ${pair('tIn', '+', 'T')}, ${pair('tOut', '-', 'T')}
FROM ${rows} a ${ITEM_JOIN} ${spec.keyJoins} ${spec.nameJoins}
WHERE ${where_}${lotOnly(dimension, scope)}
GROUP BY ${spec.key}, ${spec.name}, ${IT_TYPE}
ORDER BY ${spec.name}, ${IT_TYPE}, ${spec.key}`;
  return { text, values };
}

/** The date condition of a clicked column (RP_STOCK.cs:2896-2916). */
function columnPredicate(column: Column, from: string, to: string): string {
  const win = `a."VCH_DATE" >= ${from} AND a."VCH_DATE" <= ${to}`;
  switch (column) {
    case 'opening':
      return `a."VCH_DATE" < ${from}`;
    case 'purchase':
      return `a."ITM_SIGN" = '+' AND a."TR_TYPE" = 'P' AND ${win}`;
    case 'inward':
      return `a."ITM_SIGN" = '+' AND a."TR_TYPE" = 'I' AND ${win}`;
    case 'outward':
      return `a."ITM_SIGN" = '-' AND a."TR_TYPE" = 'O' AND ${win}`;
    case 'sale':
      return `a."ITM_SIGN" = '-' AND a."TR_TYPE" = 'S' AND ${win}`;
    case 'closing':
      return `a."VCH_DATE" <= ${to}`;
  }
}

/**
 * Movements behind one summary cell. Fine is KR_FINE for '+' rows and ITM_FINE for '-' rows (RP_STOCK.cs:2896
 * `CASE WHEN A.ITM_SIGN = '+' THEN KR_FINE ELSE ITM_FINE END`). The summary's own filters are repeated, but
 * for the hidden-item rule: a cell with a hidden item behind it lists more than it adds up to, as on the desktop.
 */
export function movementsQuery(
  dimension: Dimension,
  scope: StockScope,
  f: StockFilters,
  key: string,
  rowType: string,
  column: Column,
): SqlQuery {
  const values: unknown[] = [];
  const spec =
    dimension === 'safe' && scope.itemLot
      ? { key: LOT, name: LOT, keyJoins: '', nameJoins: '' }
      : DIM[dimension];
  const rows = stockRows(scope, values);
  const where_ = where(f, values, true);
  values.push(key, rowType, f.fromDate, f.toDate);
  const n = values.length;
  const text = `SELECT bd."BOOK_SNAME" AS "vchType", bd."MAIN_BOOK" AS "mainBook", a."CO_BOOK" AS "coBook",
  COALESCE(ac."AC_NAME", '') AS "partyName", a."VCH_NO" AS "vchNo", to_char(a."VCH_DATE", 'YYYY-MM-DD') AS "vchDate",
  a."TAG_NO" AS "tagNo", a."ITM_LOT" AS "itLot", COALESCE(b."IT_NAME", '') AS "itName",
  a."IT_CODE" AS "itCode", a."AC_CODE" AS "acCode",
  COALESCE(a."ITM_PCS", 0)::float8 AS pcs, COALESCE(a."ITM_GWT", 0)::float8 AS gwt, COALESCE(a."ITM_NWT", 0)::float8 AS nwt,
  (CASE WHEN a."ITM_SIGN" = '+' THEN COALESCE(a."KR_FINE", 0) ELSE COALESCE(a."ITM_FINE", 0) END)::float8 AS fine,
  CASE WHEN a."ITM_SIGN" = '+' THEN '+' ELSE '-' END AS sign
FROM ${rows} a ${ITEM_JOIN} ${spec.keyJoins}
LEFT JOIN LATERAL (SELECT "BOOK_SNAME","MAIN_BOOK" FROM "BOOK_DATA" x WHERE x."CO_CODE" = a."CO_CODE" AND x."CO_BOOK" = a."CO_BOOK"
   ORDER BY (x."LC_CODE" = a."LC_CODE") DESC NULLS LAST LIMIT 1) bd ON true
LEFT JOIN LATERAL (SELECT "AC_NAME" FROM "AC_MAST" x WHERE x."CO_CODE" = a."CO_CODE" AND x."AC_CODE" = a."AC_CODE" LIMIT 1) ac ON true
WHERE ${where_} AND ${spec.key} = $${n - 3} AND ${IT_TYPE} = $${n - 2}
  AND ${columnPredicate(column, `$${n - 1}::date`, `$${n}::date`)}
  AND $${n - 1}::date IS NOT NULL AND $${n}::date IS NOT NULL
ORDER BY a."VCH_DATE", a."VCH_NO", a."SR_NO", a.row_id`;
  return { text, values };
}

/**
 * The record selection of the print (RP_STOCK.cs:4121-4165), not the screen's: company and year (the scope), date up to To,
 * counter, location, Stock Type Tag / Item, item type, product, group, safe, and DATA_TYPE when A or B. The account, the
 * specific tag number, the item code, the design number and the hidden-item rule (STK_DISPLAY) are not in the formula, so
 * the print includes them whatever the screen shows.
 */
function printWhere(f: StockFilters, values: unknown[]): string {
  const bind = (v: unknown) => {
    values.push(v);
    return `$${values.length}`;
  };
  const c: string[] = ['TRUE'];
  if (f.dataType && f.dataType !== 'C') c.push(`a."DATA_TYPE" = ${bind(f.dataType)}`);
  if (f.stockType === 'tag') c.push(`COALESCE(a."TAG_NO", 'N') <> 'N'`);
  if (f.stockType === 'item') c.push(`COALESCE(a."TAG_NO", 'N') = 'N'`);
  if (f.itemType !== undefined) c.push(`${IT_TYPE} = ${bind(f.itemType)}`);
  if (f.prCode !== undefined) c.push(`b."PR_CODE" = ${bind(f.prCode)}`);
  if (f.grCode !== undefined) c.push(`b."GR_CODE" = ${bind(f.grCode)}`);
  if (f.safe !== undefined) c.push(`${SAFE} = ${bind(f.safe)}`);
  if (f.tblCode !== undefined) c.push(`${COUNTER} = ${bind(f.tblCode)}`);
  return c.join(' AND ');
}

/**
 * The rows the Stock Report prints (RP_STOCK.cs:4015-4246 BtnPrint_Click): the Crystal templates read MAIN_STOCK with
 * ITEM_MAST, GROUP_MAST, PRODUCT_MAST and TABLE_MAST joined and add up their own formulas (`@OpPcs`, `@InQty`, `@OutQty`,
 * `@ClQty` and the Net / Gross twins in the template XML): Op is every row dated before From, In every '+' row and Out every
 * '-' row from From to To, whatever its TR_TYPE, and Cl every row up to To. The piece-rate items (RATE_TYPE = 'P') also
 * carry the `@PcsOpAmt` ... `@PcsClAmt` sums of ITM_AMT. One row per counter, item type, safe, group, product and item, at
 * the finest grain any template groups by; `lastDate` is the item's last movement, which decides a footer's RATE_TYPE
 * condition (Crystal reads a group footer's condition on its last record, the sort being VCH_DATE).
 */
export function printQuery(scope: StockScope, f: StockFilters): SqlQuery {
  const values: unknown[] = [];
  const rows = stockRows(scope, values);
  const where_ = printWhere(f, values);
  values.push(f.fromDate, f.toDate);
  const from = `$${values.length - 1}::date`;
  const to = `$${values.length}::date`;
  const inWin = `a."VCH_DATE" >= ${from} AND a."VCH_DATE" <= ${to}`;
  const figure = (col: string, prefix: string, only = '') => {
    const o = only ? `${only} AND ` : '';
    return `SUM(CASE WHEN ${o}a."VCH_DATE" < ${from} THEN ${sign(col)} ELSE 0 END)::float8 AS "${prefix}Op",
  SUM(CASE WHEN ${o}${inWin} AND a."ITM_SIGN" = '+' THEN COALESCE(${col}, 0) ELSE 0 END)::float8 AS "${prefix}In",
  SUM(CASE WHEN ${o}${inWin} AND a."ITM_SIGN" = '-' THEN COALESCE(${col}, 0) ELSE 0 END)::float8 AS "${prefix}Out",
  SUM(CASE WHEN ${o}a."VCH_DATE" <= ${to} THEN ${sign(col)} ELSE 0 END)::float8 AS "${prefix}Cl"`;
  };
  const text = `SELECT ${COUNTER} AS "tblCode", COALESCE(t."TABLE_NAME", '') AS "tblName", ${IT_TYPE} AS "itType",
  ${SAFE} AS "safeName", COALESCE(b."RATE_TYPE", '') AS "rateType",
  COALESCE(b."GR_CODE", '') AS "grCode", COALESCE(g."GR_NAME", '') AS "grName",
  COALESCE(b."PR_CODE", '') AS "prCode", COALESCE(p."PR_NAME", '') AS "prName",
  COALESCE(a."IT_CODE", '') AS "itCode", COALESCE(b."IT_NAME", '') AS "itName",
  to_char(MAX(a."VCH_DATE"), 'YYYY-MM-DD') AS "lastDate",
  ${figure('a."ITM_PCS"', 'pcs')},
  ${figure('a."ITM_NWT"', 'net')},
  ${figure('a."ITM_GWT"', 'gwt')},
  ${figure('a."ITM_AMT"', 'amt', `b."RATE_TYPE" = 'P'`)}
FROM ${rows} a ${ITEM_JOIN} ${GROUP_JOIN}
LEFT JOIN LATERAL (SELECT "PR_NAME" FROM "PRODUCT_MAST" x WHERE x."CO_CODE" = b."CO_CODE" AND x."PR_CODE" = b."PR_CODE" LIMIT 1) p ON true
LEFT JOIN LATERAL (SELECT "TABLE_NAME" FROM "TABLE_MAST" x WHERE x."CO_CODE" = a."CO_CODE" AND x."LC_CODE" = a."LC_CODE" AND x."TABLE_CODE" = ${COUNTER} LIMIT 1) t ON true
WHERE ${where_} AND a."VCH_DATE" <= ${to}
GROUP BY ${COUNTER}, t."TABLE_NAME", ${IT_TYPE}, ${SAFE}, b."RATE_TYPE", b."GR_CODE", g."GR_NAME", b."PR_CODE", p."PR_NAME", a."IT_CODE", b."IT_NAME"
ORDER BY ${IT_TYPE}, b."GR_CODE", a."IT_CODE"`;
  return { text, values };
}
