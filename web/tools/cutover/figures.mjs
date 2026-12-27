#!/usr/bin/env node
/**
 * `cutover figures` (WP-53 slice S5): the shop's own totals, added up by SQL Server itself in the restored year database.
 * compare.mjs asks the web database for the same figures. Section 4.3 of orchestration/work/WP-53/cutover-design.md.
 *
 *   node tools/cutover/figures.mjs figures --db=<year database> --co=<company code> --local-dir=<new folder outside any repository>
 *
 *  - It shares nothing with the extractor or the transform, so a fault in those shows up as a difference.
 *  - Each value is rounded first, to the decimals of its web column, and then added, because the web stores it rounded.
 *  - The folder holds account codes and amounts: it stays on this machine. What is printed holds totals only.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sql from './inventory-queries.mjs';
import {
  checkDatabaseName,
  databaseKind,
  loadKnowledge,
  prepareLocalDirectory,
  readCatalog,
} from './inventory.mjs';
import { assertTotalsOnly, InventoryError, sqlErrorNumber } from './safe-output.mjs';
import { connectionFromEnvironment, openAdapter } from './sql-adapters.mjs';

export const FIGURES_FILE = 'LOCAL-ONLY-figures.json';
export const FIGURES_KIND = 'datacare.cutover-figures/1';
const PLACE = ['LC_CODE', 'CO_YEAR'];
const TAGGED = { tagged: 'TAG_NO' };
const day = (column) => ({ day: column });
const month = (column) => ({ month: column });
const number = (column) => ({ number: column });
/** Added with the sign the row carries, as the desktop's stock and order queries do. */
const signed = (sign) => (column) => ({ signed: column, sign });
const stock = ['ITM_PCS', 'ITM_GWT', 'ITM_NWT', 'ITM_FINE'];
const taxes = ['NET_AMT', 'TAX_AMT', 'TOT_AMT', 'CGST_TAX', 'SGST_TAX', 'IGST_TAX'];
const paid = ['CASH_AMT', 'CARD_AMT', 'CHQ_AMT', 'KASAR_AMT', 'BILL_OS'];

/** What is compared. R1 to R9 are the numbers of the design. */
export const FIGURES = {
  // R1, with the signs left as they are, so it does not depend on how a sign is read.
  ledgerPerAccount: {
    table: 'AC_DATA',
    keys: [...PLACE, 'AC_CODE', 'IT_TYPE', 'SIGN'],
    sums: ['DR_AMT', 'CR_AMT', 'FINE_WT'],
  },
  // R5, for every account and not only cash and bank: a shifted date hides in a year's total.
  ledgerPerDay: {
    table: 'AC_DATA',
    keys: [...PLACE, 'AC_CODE', day('VCH_DATE')],
    sums: ['DR_AMT', 'CR_AMT'],
  },
  // R2
  billsOutstanding: {
    table: 'BILL_OS_DATA',
    keys: ['AC_CODE', 'BILL_LC', 'BILL_YRCD', 'BILL_DBCD', 'BILL_NO'],
    sums: ['AMT', 'GOLD', 'SILVER'].flatMap((what) =>
      ['BILL', 'REC', 'KASAR'].map((kind) => `${kind}_${what}`),
    ),
  },
  // R3
  stockPerItem: {
    table: 'MAIN_STOCK',
    keys: [...PLACE, 'IT_CODE', 'TBL_CODE', TAGGED],
    sums: stock.map(signed('ITM_SIGN')),
  },
  // R4: BtmSchm.cs:2358, the tags whose signed VCH_SRNO balance is above zero.
  tagsInStock: {
    table: 'MAIN_STOCK',
    keys: ['LC_CODE', 'TAG_NO', 'IT_CODE', number('VCH_SRNO')],
    sums: stock.map(signed('ITM_SIGN')),
    only: TAGGED,
    above: signed('ITM_SIGN')('VCH_SRNO'),
  },
  tagDetails: {
    table: 'BAR_DETL',
    keys: [...PLACE, 'IT_CODE', 'TAG_TYPE'],
    sums: [...stock, 'KR_FINE', 'LBR_AMT', 'OTH_AMT', 'TAG_COST', 'ITM_MRP'],
  },
  // R6
  taxPerMonth: {
    table: 'TAX_DATA',
    keys: [...PLACE, month('VCH_DATE'), 'BOOK_NAME', 'TRAN_TYPE', 'TAX_TYPE', number('TAX_PRC')],
    sums: ['NET_AMT', 'TAX_AMT', 'DISC_AMT', 'TOT_AMT', 'TAX_FREE_AMT'],
  },
  salesPerMonth: {
    table: 'SL_DATA',
    keys: [...PLACE, 'CO_BOOK', month('VCH_DATE')],
    sums: [...taxes, ...paid],
  },
  purchasesPerMonth: {
    table: 'PR_DATA',
    keys: [...PLACE, 'CO_BOOK', month('VCH_DATE')],
    sums: [...taxes, ...paid],
  },
  // R7: the serial the next tag follows.
  tagSerials: { table: 'SRNO_MAST', keys: ['LC_CODE'], sums: [], last: 'TAG_SRNO' },
  // R8: BtmSchm.cs:3024
  ordersOpen: {
    table: 'SL_ORD_ADJ',
    keys: ['ORD_LC', 'ORD_YRCD', 'ORD_DBCD', 'ORD_NO'],
    sums: ['ORD_AMT', 'ORD_GOLD', 'ORD_SILVER'].map(signed('ORD_SIGN')),
  },
  approvals: {
    table: 'APR_DETL',
    keys: [...PLACE, 'CO_BOOK', 'AC_CODE', 'ISU_REC'],
    sums: [...stock, 'ADJ_GWT', 'ADJ_NWT'],
  },
  // R9: what the year began with; carry.mjs holds it against the figures of the year before.
  openingBalances: {
    table: 'OP_DATA',
    keys: [...PLACE, 'AC_CODE', 'OP_SIGN', 'FINE_SIGN', 'SL_FINE_SIGN'],
    sums: ['OP_AMT', 'FINE_BAL', 'SL_FINE_BAL'],
  },
  openingStock: {
    table: 'ITM_OPBL',
    keys: [...PLACE, 'IT_CODE'],
    sums: ['ITM_PCS', 'ITM_GWT', 'ITM_NWT'],
  },
  tagsSeen: {
    table: 'MAIN_STOCK',
    keys: ['LC_CODE', 'TAG_NO', number('VCH_SRNO')],
    sums: [],
    only: TAGGED,
  },
  accountGroups: { table: 'AC_MAST', keys: ['AC_CODE', 'AC_MAIN_GR'], sums: [] },
};

/** R7: how many rows each book has and its last voucher number, for every table that holds vouchers. */
export function voucherFigures(knowledge) {
  const figures = {};
  for (const [table, entry] of knowledge.entries) {
    const columns = knowledge.web[table]?.columns ?? {};
    if (
      entry.disposition.startsWith('carry') &&
      [...PLACE, 'CO_BOOK', 'VCH_NO'].every((c) => c in columns)
    )
      figures[table] = { table, keys: [...PLACE, 'CO_BOOK'], sums: [], last: 'VCH_NO' };
  }
  return figures;
}

const DECIMALS = 4;
const SQL_SERVER = {
  name: sql.quote,
  from: (table) => `[dbo].${sql.quote(table)}`,
  text: (column) => `UPPER(RTRIM(COALESCE(${column}, '')))`,
  day: (column) => `COALESCE(CONVERT(char(10), ${column}, 23), '')`,
  // Through decimal(38,10), which takes the noise off a float: 1.0049999999999999 is 1.005.
  value: (column, scale) => `ROUND(CAST(COALESCE(${column}, 0) AS decimal(38,10)), ${scale})`,
  print: (value) => `CONVERT(varchar(50), CAST(COALESCE(${value}, 0) AS decimal(38,${DECIMALS})))`,
  last: (text) => `MAX(${text} COLLATE Latin1_General_BIN)`,
  count: 'CONVERT(varchar(20), COUNT_BIG(*))',
};
const POSTGRES = {
  name: (column) => {
    if (!/^\w+$/.test(column)) throw new InventoryError('unexpected');
    return `"${column}"`;
  },
  from: (table) => `public.${POSTGRES.name(table)}`,
  text: (column) => `upper(rtrim(coalesce(${column}::text, '')))`,
  day: (column) => `coalesce(to_char(${column}, 'YYYY-MM-DD'), '')`,
  value: (column, scale) => `round(coalesce(${column}, 0)::numeric, ${scale})`,
  print: (value) => `coalesce(${value}, 0)::numeric(38,${DECIMALS})::text`,
  last: (text) => `max(${text} COLLATE "C")`,
  count: 'count(*)::text',
};

/**
 * The SELECT of one figure: k0, k1 ... are its keys, v0, v1 ... its values, the row count first. A column the desktop
 * database is too old to have reads as empty, as it is on the web.
 */
function figureSql(dialect, { table, keys, sums, last, only, above }, { web, has, where }) {
  const scale = (column) => {
    const target = web[table].columns[column];
    if (!target) throw new InventoryError('unexpected');
    return Math.min(target.scale ?? 3, DECIMALS);
  };
  const text = (column) => (has(column) ? dialect.text(dialect.name(column)) : null);
  const value = (column) =>
    has(column) ? dialect.value(dialect.name(column), scale(column)) : '0';
  const key = (spec) => {
    if (typeof spec === 'string') return text(spec);
    const [[kind, column]] = Object.entries(spec);
    if (!has(column)) return null;
    if (kind === 'tagged') return `CASE WHEN ${text(column)} IN ('', 'N') THEN 'N' ELSE 'Y' END`;
    if (kind === 'number') return dialect.print(value(column));
    const date = dialect.day(dialect.name(column));
    return kind === 'month' ? `LEFT(${date}, 7)` : date;
  };
  const sum = (spec) =>
    typeof spec === 'string'
      ? `SUM(${value(spec)})`
      : `SUM(CASE WHEN ${text(spec.sign)} = '+' THEN ${value(spec.signed)} ELSE -${value(spec.signed)} END)`;
  const expressions = keys.map(key);
  const values = [dialect.count, ...sums.map((spec) => dialect.print(sum(spec)))];
  if (last) values.push(has(last) ? dialect.last(text(last)) : `''`);
  const select = [
    ...expressions.map((e, i) => `${e ?? `''`} AS k${i}`),
    ...values.map((e, i) => `${e} AS v${i}`),
  ];
  const conditions = [where, ...(only ? [`${key(only)} = 'Y'`] : [])];
  // SQL Server does not group by a constant.
  return `SELECT ${select.join(', ')} FROM ${dialect.from(table)} WHERE ${conditions.join(' AND ')} GROUP BY ${expressions
    .filter(Boolean)
    .join(', ')}${above ? ` HAVING ${sum(above)} > 0` : ''}`;
}

const companyCode = (coCode) => {
  if (!/^[A-Za-z0-9]{1,2}$/.test(coCode ?? '')) throw new InventoryError('company-code-invalid');
  return coCode;
};
export const desktopSql = (figure, web, columns, coCode) =>
  figureSql(SQL_SERVER, figure, {
    web,
    has: (column) => columns.has(column),
    where: `[CO_CODE] = '${companyCode(coCode)}'`,
  });
/** The company code is the statement's first parameter; the tenant comes from row level security. */
export const webSql = (figure, web) =>
  figureSql(POSTGRES, figure, { web, has: () => true, where: '"CO_CODE" = $1' });

/** One row of an answer as [key, values], both text. */
export function readFigure(row) {
  const list = (prefix) => {
    const found = [];
    for (let i = 0; `${prefix}${i}` in row; i += 1) found.push(String(row[`${prefix}${i}`] ?? ''));
    return found;
  };
  return [JSON.stringify(list('k')), JSON.stringify(list('v'))];
}

/** Reads every figure from SQL Server. A table this desktop does not have has no rows. */
export async function readDesktopFigures({ adapter, coCode, knowledge = loadKnowledge() }) {
  const query = async (text, table, onRow) => {
    sql.assertReadOnly(text);
    try {
      return await adapter.query(text, onRow);
    } catch (error) {
      const code = error instanceof InventoryError ? error.code : 'query-failed';
      throw new InventoryError(code, { table, sqlError: error?.sqlError ?? sqlErrorNumber(error) });
    }
  };
  const { known } = readCatalog(await query(sql.CATALOG_SQL), knowledge);
  if (databaseKind(known) !== 'year') throw new InventoryError('not-a-year-database');
  const read = async (figures) => {
    const found = {};
    for (const [name, figure] of Object.entries(figures)) {
      const columns = known.get(figure.table);
      const rows = [];
      if (columns)
        await query(desktopSql(figure, knowledge.web, columns, coCode), figure.table, (row) => {
          rows.push(readFigure(row));
        });
      found[name] = rows;
    }
    return found;
  };
  return {
    kind: FIGURES_KIND,
    coCode,
    figures: await read(FIGURES),
    vouchers: await read(voucherFigures(knowledge)),
  };
}

export function parseArguments(args) {
  if (args[0] !== 'figures') throw new InventoryError('figures-usage');
  const options = {};
  for (const argument of args.slice(1)) {
    const match = argument.match(/^--(db|co|local-dir)=(.*)$/s);
    if (!match || options[match[1]] !== undefined) throw new InventoryError('argument-not-allowed');
    options[match[1]] = match[2].trim();
  }
  checkDatabaseName(options.db);
  companyCode(options.co);
  if (!options['local-dir']) throw new InventoryError('local-dir-missing');
  return {
    database: options.db,
    coCode: options.co,
    localDirectory: resolve(options['local-dir']),
  };
}

export async function main(args, env, { open = openAdapter, out, err, platform } = {}) {
  let adapter;
  try {
    const { database, coCode, localDirectory } = parseArguments(args);
    const connection = connectionFromEnvironment(env, platform);
    const write = prepareLocalDirectory(localDirectory, (name) => name === FIGURES_FILE);
    adapter = await open(connection, database);
    const knowledge = loadKnowledge();
    const found = await readDesktopFigures({ adapter, coCode, knowledge });
    const count = (figures) =>
      Object.fromEntries(Object.entries(figures).map(([name, rows]) => [name, rows.length]));
    const report = { figures: count(found.figures), vouchers: count(found.vouchers) };
    assertTotalsOnly(
      report,
      new Set([...knowledge.vocabulary, ...Object.keys(FIGURES), 'figures', 'vouchers']),
    );
    write(FIGURES_FILE, `${JSON.stringify(found)}\n`);
    out(`${JSON.stringify(report, null, 1)}\n`);
    err('Done. The file in the local folder is the shop’s own data: keep it on this machine.\n');
    return 0;
  } catch (error) {
    err(
      `${(error instanceof InventoryError ? error : new InventoryError('unexpected')).message}\n`,
    );
    return 1;
  } finally {
    await adapter?.close?.().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main(process.argv.slice(2), process.env, {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
