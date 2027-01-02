import { bookTypePredicate, rowTypePredicate } from './dataType.js';
import type { RpAllFilters, RpAllSessionScope } from './filters.js';
import type { SalesFilterKey, SalesQueryShape } from './salesLayouts.js';
import type { SqlQuery } from './salesQuery.js';

/**
 * Read-only SQL of the seven further Sales Report buttons (G53, salesMoreLayouts.ts). The same rules as
 * salesQuery.ts: every fragment is a constant chosen by the shape, every request value is a bound `$n`, masters are
 * read once per row (LATERAL ... LIMIT 1), forced RLS isolates the tenant and company/year are explicit predicates.
 */

type MoreShape = Exclude<SalesQueryShape, { lines: unknown }>;

export interface SalesMoreQueryArgs {
  shape: MoreShape;
  scope: RpAllSessionScope;
  filters: RpAllFilters;
  applied: ReadonlySet<SalesFilterKey>;
}

const NUM = (expr: string) => `COALESCE(${expr}, 0)::float8`;
const TXT = (expr: string) => `${expr}::text`;

const partyJoin = (h: string) =>
  `LEFT JOIN LATERAL (SELECT a."AC_NAME", a."AC_CITY", a."AC_AREA", a."AC_STATE"
       FROM "AC_MAST" a WHERE a."CO_CODE" = ${h}."CO_CODE" AND a."AC_CODE" = ${h}."AC_CODE"
       ORDER BY (a."LC_CODE" = ${h}."LC_CODE") DESC NULLS LAST, a."row_id" LIMIT 1) ac ON true`;
const itemJoin = (h: string) =>
  `LEFT JOIN "ITEM_MAST" im ON im."CO_CODE" = ${h}."CO_CODE" AND im."IT_CODE" = ${h}."IT_CODE"`;
const bookJoin = (h: string) =>
  `LEFT JOIN LATERAL (SELECT b."BOOK_NAME", b."BOOK_TYPE"
       FROM "BOOK_DATA" b WHERE b."CO_CODE" = ${h}."CO_CODE" AND b."CO_BOOK" = ${h}."CO_BOOK"
       ORDER BY (b."LC_CODE" = ${h}."LC_CODE") DESC NULLS LAST, b."row_id" LIMIT 1) bk ON true`;

/**
 * One source of the RATE_CUT_ISU_REC staging: the columns the desktop INSERT ... SELECT copies, with IT_DESC taken
 * from ITM_REMARK (RP_ALL.cs:8924, :8927, :12032, :12035). Labour rows carry EMP_CODE '' (the staging writes '').
 */
const stagingSource = (table: string, entry: 'I' | 'R', labour: boolean) =>
  `SELECT '${entry}'::text AS "entryType", '${entry}' || r."row_id"::text AS "rowKey", r.tenant_id,
          r."CO_CODE"::text AS "CO_CODE", r."LC_CODE"::text AS "LC_CODE", r."CO_YEAR"::text AS "CO_YEAR",
          r."CO_BOOK"::text AS "CO_BOOK", r."VCH_NO"::text AS "VCH_NO", r."SR_NO"::float8 AS "SR_NO", r."VCH_DATE"::timestamp AS "VCH_DATE",
          r."AC_CODE"::text AS "AC_CODE", r."IT_CODE"::text AS "IT_CODE", r."ITM_REMARK"::text AS "IT_DESC",
          ${NUM('r."ITM_PCS"')} AS "ITM_PCS", ${NUM('r."ITM_GWT"')} AS "ITM_GWT", ${NUM('r."ITM_NWT"')} AS "ITM_NWT",
          ${NUM('r."ITM_TOUCH"')} AS "ITM_TOUCH", ${NUM('r."ITM_WEST_PRC"')} AS "ITM_WEST_PRC",
          ${NUM('r."ITM_FINE"')} AS "ITM_FINE", ${NUM('r."NET_AMT"')} AS "NET_AMT",
          ${labour ? `''::text` : TXT('r."EMP_CODE"')} AS "EMP_CODE"
     FROM "${table}" r`;

const STAGING_TABLES: Record<
  Extract<MoreShape, { from: 'staging' }>['source'],
  { table: string; entry: 'I' | 'R'; labour: boolean }[]
> = {
  // Wh Sales and Wh Summ: RATE_CUT_ISU as 'I', RATE_CUT_REC as 'R' (RP_ALL.cs:8924-8930, :11000-11006).
  wholesale: [
    { table: 'RATE_CUT_ISU', entry: 'I', labour: false },
    { table: 'RATE_CUT_REC', entry: 'R', labour: false },
  ],
  // Emp WhSales: RATE_CUT_ISU only (RP_ALL.cs:11276-11278).
  'wholesale-issue': [{ table: 'RATE_CUT_ISU', entry: 'I', labour: false }],
  // Labour Work: LBR_ISU_DETL as 'I', LBR_REC_DETL as 'R' (RP_ALL.cs:12031-12037).
  labour: [
    { table: 'LBR_ISU_DETL', entry: 'I', labour: true },
    { table: 'LBR_REC_DETL', entry: 'R', labour: true },
  ],
};

export function buildSalesMoreQuery(input: SalesMoreQueryArgs): SqlQuery {
  const { shape, scope, filters, applied } = input;
  const values: unknown[] = [];
  const p = (value: unknown, cast = '') => {
    values.push(value);
    return `$${values.length}${cast}`;
  };
  const has = (key: SalesFilterKey) => applied.has(key) && filters[key] !== undefined;
  const where: string[] = [];
  /** The shared selectors on alias `h` (the base table), the party `ac` and the item `im` when joined. */
  const selectors = (h: string, item: boolean, employee: boolean) => {
    if (applied.has('lcCode') && filters.lcCode !== null)
      where.push(`${h}."LC_CODE" = ${p(filters.lcCode)}`);
    if (has('coBook')) where.push(`${h}."CO_BOOK" = ${p(filters.coBook)}`);
    if (has('books')) where.push(`${h}."CO_BOOK" = ANY(${p(filters.books, '::text[]')})`);
    if (has('acCode')) where.push(`${h}."AC_CODE" = ${p(filters.acCode)}`);
    if (has('city')) where.push(`ac."AC_CITY" = ${p(filters.city)}`);
    if (has('area')) where.push(`ac."AC_AREA" = ${p(filters.area)}`);
    if (has('state')) where.push(`ac."AC_STATE" = ${p(filters.state)}`);
    if (item) {
      if (has('prCode')) where.push(`im."PR_CODE" = ${p(filters.prCode)}`);
      if (has('grCode')) where.push(`im."GR_CODE" = ${p(filters.grCode)}`);
      if (has('itemType')) where.push(`im."IT_TYPE" = ${p(filters.itemType)}`);
    }
    if (employee && has('empCode')) where.push(`${h}."EMP_CODE" = ${p(filters.empCode)}`);
  };
  const dates = (h: string) => {
    where.push(`${h}."VCH_DATE"::date >= ${p(filters.fromDate, '::date')}`);
    where.push(`${h}."VCH_DATE"::date <= ${p(filters.toDate, '::date')}`);
  };
  // Rows the layout's sort leaves equal keep the voucher's order; without it they came as the database found them (U427).
  const finish = (text: string, order = '"lcCode", "coBook", "vchNo", "srNo"') => ({
    text: `${text}\n WHERE ${where.join('\n   AND ')}${order && `\n ORDER BY ${order}`}`,
    values,
  });

  if (shape.from === 'staging') {
    // The staging copies only the SESSION location's rows of the company, year and dates (RP_ALL.cs:8924
    // {{... WHERE CO_CODE = MCo_code AND LC_CODE = MLc_code AND CO_YEAR = MCo_year AND VCH_DATE >= ... }}); the
    // formula then tests {RATE_CUT_ISU_REC.CO_CODE}, CO_YEAR and the selectors (RP_ALL.cs:8931-8982).
    const co = p(scope.coCode);
    const lc = p(scope.lcCode);
    const yr = p(scope.coYear);
    const from = p(filters.fromDate, '::date');
    const to = p(filters.toDate, '::date');
    const union = STAGING_TABLES[shape.source]
      .map(
        (s) =>
          `${stagingSource(s.table, s.entry, s.labour)}
    WHERE r."CO_CODE" = ${co} AND r."LC_CODE" = ${lc} AND r."CO_YEAR" = ${yr}
      AND r."VCH_DATE"::date >= ${from} AND r."VCH_DATE"::date <= ${to}`,
      )
      .join('\n   UNION ALL\n   ');
    selectors('s', true, true);
    const dt = bookTypePredicate(scope.dataType, 's');
    if (dt) where.push(dt);
    return finish(
      `SELECT s."entryType", s."rowKey", s."LC_CODE" AS "lcCode", s."CO_YEAR" AS "coYear",
       s."CO_BOOK" AS "coBook", s."VCH_NO" AS "vchNo", s."SR_NO" AS "srNo",
       to_char(s."VCH_DATE", 'YYYY-MM-DD') AS "vchDate", s."AC_CODE" AS "acCode", s."IT_CODE" AS "itCode",
       s."IT_DESC" AS "itDesc", s."ITM_PCS" AS "pcs", s."ITM_GWT" AS "gwt", s."ITM_NWT" AS "nwt",
       s."ITM_TOUCH" AS "touch", s."ITM_WEST_PRC" AS "westPrc", s."ITM_FINE" AS "fine", s."NET_AMT" AS "netAmt",
       s."EMP_CODE" AS "empCode", im."IT_NAME" AS "itName", im."IT_TYPE" AS "itType", ac."AC_NAME" AS "partyName",
       em."EMP_CODE" AS "empMastCode", em."EMP_NAME" AS "empName"
  FROM (${union}) s
     ${itemJoin('s')}
     ${partyJoin('s')}
     LEFT JOIN LATERAL (SELECT e."EMP_CODE", e."EMP_NAME" FROM "EMP_MAST" e
       WHERE e."CO_CODE" = s."CO_CODE" AND e."EMP_CODE" = s."EMP_CODE" ORDER BY e."row_id" LIMIT 1) em ON true`,
      '"entryType", "lcCode", "coBook", "vchNo", "srNo", "rowKey"',
    );
  }

  if (shape.from === 'counter') {
    // A blank counter is '001': the desktop's save leaves it blank and its Data Refresh writes '001' (MS_UPDATE.cs:2896,
    // :3047); the web has no Data Refresh (owner decision, 2 Jan 2027), so the report reads it as the refresh leaves it,
    // as the Stock Report does (stockReport/sql.ts).
    const COUNTER = `COALESCE(NULLIF(btrim(ms."TBL_CODE"), ''), '001')`;
    // {MAIN_STOCK.CO_CODE}, CO_YEAR, TR_TYPE = 'S' and the dates (RP_ALL.cs:11669), then the selectors
    // (:11672-11704) and {MAIN_STOCK.DATA_TYPE} (:11706-11712).
    where.push(`ms."CO_CODE" = ${p(scope.coCode)}`, `ms."CO_YEAR" = ${p(scope.coYear)}`);
    where.push(`ms."TR_TYPE" = 'S'`);
    dates('ms');
    selectors('ms', true, false);
    const dt = rowTypePredicate(scope.dataType, 'ms."DATA_TYPE"');
    if (dt) where.push(dt);
    return finish(
      `SELECT ms."LC_CODE" AS "lcCode", ms."CO_YEAR" AS "coYear", ms."CO_BOOK" AS "coBook",
       ms."VCH_NO" AS "vchNo", ms."row_id"::text AS "rowKey", to_char(ms."VCH_DATE", 'YYYY-MM-DD') AS "vchDate",
       ms."VCH_TYPE" AS "vchType", ms."TAG_NO" AS "tagNo", ms."IT_CODE" AS "itCode", ${COUNTER} AS "tblCode",
       ms."ITM_SIGN" AS "itmSign", im."IT_NAME" AS "itName", im."IT_TYPE" AS "itType", tm."TABLE_NAME" AS "tableName",
       ${NUM('ms."ITM_PCS"')} AS "pcs", ${NUM('ms."ITM_GWT"')} AS "gwt", ${NUM('ms."ITM_NWT"')} AS "nwt",
       ${NUM('ms."ITM_RATE"')} AS "rate", ${NUM('ms."ITM_AMT"')} AS "itmAmt", ${NUM('ms."LBR_AMT"')} AS "lbrAmt",
       ${NUM('ms."OTH_AMT"')} AS "othAmt", ${NUM('ms."NET_AMT"')} AS "netAmt"
  FROM "MAIN_STOCK" ms
     ${itemJoin('ms')}
     ${partyJoin('ms')}
     LEFT JOIN LATERAL (SELECT t."TABLE_NAME" FROM "TABLE_MAST" t
       WHERE t."CO_CODE" = ms."CO_CODE" AND t."LC_CODE" = ms."LC_CODE" AND t."TABLE_CODE" = ${COUNTER}
       ORDER BY t."row_id" LIMIT 1) tm ON true`,
      '"lcCode", "coBook", "vchNo", "tagNo", "itCode", ms."row_id"',
    );
  }

  // Bill prints: one row per voucher. Cash/Bank Bill too: the web voucher print is the whole voucher with every
  // CASH_DATA line (financeVoucher.ts), so one row per voucher sums its lines (desktop-adaptations.md).
  const table = {
    sale: 'SL_DATA',
    'sale-return': 'SL_DATA',
    wholesale: 'RATE_CUT_DATA',
    cash: 'CASH_DATA',
  }[shape.kind];
  where.push(`d."CO_CODE" = ${p(scope.coCode)}`, `d."CO_YEAR" = ${p(scope.coYear)}`);
  dates('d');
  selectors('d', false, false);
  const dt = bookTypePredicate(scope.dataType, 'd');
  if (dt) where.push(dt);
  if (shape.kind === 'sale-return')
    where.push(`EXISTS (SELECT 1 FROM "SL_DETL_RTN" r WHERE r."CO_CODE" = d."CO_CODE" AND r."LC_CODE" = d."LC_CODE"
       AND r."CO_YEAR" = d."CO_YEAR" AND r."CO_BOOK" = d."CO_BOOK" AND r."VCH_NO" = d."VCH_NO")`);
  const amount = {
    sale: `${NUM('d."TOT_AMT"')} AS "totAmt"`,
    'sale-return': `${NUM('d."RTN_TOT_AMT"')} AS "rtnTotAmt"`,
    wholesale: `${NUM('d."DR_AMT"')} AS "drAmt"`,
    cash: '',
  }[shape.kind];
  // The PRINT_MAST row with PRINT_SET_A = 'Y' among the company's 'SALES' / BOOK_TYPE 'T' files, the last one in
  // PRINT_FILE order as the desktop's loop keeps it; company '01' only when the company has no such file
  // (RP_ALL.cs:9018-9052).
  const printFile =
    shape.kind === 'sale'
      ? `, (SELECT pm."PRINT_FILE"::text FROM "PRINT_MAST" pm
          WHERE pm."CO_CODE" = CASE WHEN EXISTS (SELECT 1 FROM "PRINT_MAST" x WHERE x."CO_CODE" = d."CO_CODE"
                  AND x."PRINT_TYPE" = 'SALES' AND x."BOOK_TYPE" = 'T') THEN d."CO_CODE" ELSE '01' END
            AND pm."PRINT_TYPE" = 'SALES' AND pm."BOOK_TYPE" = 'T' AND pm."PRINT_SET_A" = 'Y'
          ORDER BY pm."PRINT_FILE" DESC LIMIT 1) AS "printFile"`
      : // Wh Summ "Wh Sales Bill Print": the 'WH SALES' file with PRINT_SET_A = 'Y' (RP_ALL.cs:11020-11059).
        shape.kind === 'wholesale'
        ? `, (SELECT pm."PRINT_FILE"::text FROM "PRINT_MAST" pm
          WHERE pm."CO_CODE" = CASE WHEN EXISTS (SELECT 1 FROM "PRINT_MAST" x WHERE x."CO_CODE" = d."CO_CODE"
                  AND x."PRINT_TYPE" = 'WH SALES') THEN d."CO_CODE" ELSE '01' END
            AND pm."PRINT_TYPE" = 'WH SALES' AND pm."PRINT_SET_A" = 'Y'
          ORDER BY pm."PRINT_FILE" DESC LIMIT 1) AS "printFile"`
        : '';
  if (shape.kind === 'cash') {
    const { text } = finish(
      `SELECT d."LC_CODE" AS "lcCode", d."CO_YEAR" AS "coYear", d."CO_BOOK" AS "coBook",
       d."VCH_NO" AS "vchNo", 0::float8 AS "srNo", to_char(min(d."VCH_DATE"), 'YYYY-MM-DD') AS "vchDate",
       string_agg(DISTINCT d."AC_NAME", ', ') AS "acName", sum(${NUM('d."REC_AMT"')}) AS "recAmt",
       max(d."INOUT_TYPE"::text) AS "inoutType", max(bk."BOOK_TYPE"::text) AS "bookType"
  FROM "CASH_DATA" d
     ${bookJoin('d')}
     ${partyJoin('d')}`,
      '',
    );
    return {
      text: `${text}\n GROUP BY d."LC_CODE", d."CO_YEAR", d."CO_BOOK", d."VCH_NO"\n ORDER BY "lcCode", "coBook", "vchNo"`,
      values,
    };
  }
  return finish(`SELECT d."LC_CODE" AS "lcCode", d."CO_YEAR" AS "coYear", d."CO_BOOK" AS "coBook",
       d."VCH_NO" AS "vchNo", 0::float8 AS "srNo",
       to_char(d."VCH_DATE", 'YYYY-MM-DD') AS "vchDate", d."AC_NAME" AS "acName", ${amount},
       bk."BOOK_TYPE"::text AS "bookType"${printFile}
  FROM "${table}" d
     ${bookJoin('d')}
     ${partyJoin('d')}`);
}
