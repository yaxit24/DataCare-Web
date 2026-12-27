#!/usr/bin/env node
/**
 * `cutover screens` (WP-53 slice S5, layer L3): do the web's own screens show the shop's totals?
 * Section 4 of orchestration/work/WP-53/cutover-design.md.
 *
 *   node tools/cutover/screens.mjs screens --tenant=trial-<name> --figures=<folder written by figures>
 *     --local-dir=<new folder outside any repository>
 *
 *  - The figures are the ones SQL Server added up; the other side is what the report functions of the API answer.
 *  - Account Ledger (summary), Stock Report (item wise, closing), Tag Stock and the next voucher number of every book.
 *  - It writes nothing to the database. Printed: totals. Which accounts, items, tags and books differ: the local folder.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXAMPLES, readFigures } from './compare.mjs';
import { prepareLocalDirectory } from './inventory.mjs';
import { asTenant, assertTrial } from './load.mjs';
import { assertTotalsOnly, InventoryError } from './safe-output.mjs';

const RESULT_FILE = 'LOCAL-ONLY-screens.json';
export const SCREENS = ['accountLedger', 'stockReport', 'tagStock', 'nextVoucher'];
const WORDS = [
  ...['kind', 'datacare.cutover-screens/1', 'equal', 'years', 'screens', ...SCREENS],
  ...['desktop', 'web', 'different', 'notShown'],
];

/** Amounts and weights as whole ten-thousandths, so that adding them is exact. */
export const units = (value) => {
  const [, sign, whole, part = ''] = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(value);
  return BigInt(`${sign}${whole}${part.padEnd(4, '0')}`);
};
const shown = (value) => BigInt(Math.round((Number(value) || 0) * 10_000));
const place = (lcCode, coYear) => JSON.stringify([lcCode, coYear]);

/** The rows of one figure as { key, count, sums }. */
export const rowsOf = (figures, name) =>
  (figures[name] ?? []).map(([key, values]) => {
    const [count, ...sums] = JSON.parse(values);
    return { key: JSON.parse(key), count: Number(count), sums };
  });

/** Adds `amounts` to the entry `key` of a place's map. */
export function add(places, at, key, amounts) {
  if (!places.has(at)) places.set(at, new Map());
  const entries = places.get(at);
  const old = entries.get(key) ?? amounts.map(() => 0n);
  entries.set(
    key,
    old.map((value, i) => value + amounts[i]),
  );
}

/** What the desktop's figures say each screen must show, per location and year. */
export function expected(desktop, today) {
  const ledger = new Map();
  // The summary runs through today (RP_LEDR.cs:6417); the money is known per day, the metal per account only.
  for (const { key, sums } of rowsOf(desktop.figures, 'ledgerPerDay')) {
    const [lc, year, account, date] = key;
    if (date <= today)
      add(ledger, place(lc, year), account, [units(sums[1]) - units(sums[0]), 0n, 0n]);
  }
  for (const { key, sums } of rowsOf(desktop.figures, 'ledgerPerAccount')) {
    const [lc, year, account, metal, sign] = key;
    const fine = sign === '+' ? units(sums[2]) : -units(sums[2]);
    add(ledger, place(lc, year), account, [
      0n,
      metal === 'G' ? fine : 0n,
      metal === 'S' ? fine : 0n,
    ]);
  }
  const stock = new Map();
  for (const { key, sums } of rowsOf(desktop.figures, 'stockPerItem'))
    add(stock, place(key[0], key[1]), key[2], [units(sums[0]), units(sums[2])]);
  const tags = new Map();
  // Which tags, not their weights: the report shows those of BAR_DETL, which compare.mjs has checked row by row.
  for (const { key } of rowsOf(desktop.figures, 'tagsInStock'))
    add(tags, key[0], JSON.stringify([key[1], key[2]]), [10_000n]);
  return { ledger, stock, tags };
}

/** Two maps of amounts against each other; an entry of zeros is the same as none. */
export function difference(desktop, web, most = EXAMPLES) {
  const examples = [];
  let different = 0;
  const zero = (amounts) => !amounts || amounts.every((value) => value === 0n);
  const print = (amounts) => amounts?.map((value) => (Number(value) / 10_000).toString()) ?? null;
  for (const key of new Set([...desktop.keys(), ...web.keys()])) {
    const [a, b] = [desktop.get(key), web.get(key)];
    if (zero(a) ? zero(b) : a.length === b?.length && a.every((value, i) => value === b[i]))
      continue;
    different += 1;
    if (examples.length < most) examples.push({ key, desktop: print(a), web: print(b) });
  }
  return { totals: { desktop: desktop.size, web: web.size, different }, examples };
}

/** The last number of each book on the desktop, from the table the book names. */
function lastNumbers(vouchers, books) {
  const last = new Map();
  for (const [table, rows] of Object.entries(vouchers))
    for (const [key, values] of rows)
      last.set(`${table}|${key}`, Number(JSON.parse(values)[1]) || 0);
  return books
    .filter(({ table }) => table in vouchers)
    .map((book) => {
      const key = JSON.stringify([book.lc, book.year, book.code]);
      // An Order Cancel of tags alone is in APR_DETL only (TR_SL_ORD_ADJ.cs, CLEAR_DATA).
      const tables = book.main === 'ORDER CANCEL' ? [book.table, 'APR_DETL'] : [book.table];
      return {
        ...book,
        last: Math.max(...tables.map((table) => last.get(`${table}|${key}`) ?? 0)),
      };
    });
}

/** `api`: the API's own accountLedgerReport, stockSummary, tagStockReport and nextVoucherNo. */
export async function compareScreens({ app, tenant, figures, api, today }) {
  const desktop = readFigures(figures);
  const { coCode } = desktop;
  const wanted = expected(desktop, today);
  const at = { tenantId: tenant, coCode };
  const { hidden, books } = await asTenant(app, tenant, async (tx) => ({
    // Items left out of the Stock Report on both sides (RP_STOCK.cs:4284); an item without a master row is one too.
    hidden: new Set(
      (
        await tx.$queryRawUnsafe(
          `SELECT DISTINCT upper(btrim(s."IT_CODE")) AS code FROM "MAIN_STOCK" s LEFT JOIN "ITEM_MAST" i
             ON i.tenant_id=s.tenant_id AND i."CO_CODE"=s."CO_CODE" AND i."IT_CODE"=s."IT_CODE"
            WHERE s."CO_CODE"=$1 AND (i."IT_CODE" IS NULL OR i."STK_DISPLAY"='N')`,
          coCode,
        )
      ).map(({ code }) => code),
    ),
    books: await tx.$queryRawUnsafe(
      `SELECT DISTINCT b."LC_CODE" AS lc, y.year, b."CO_BOOK" AS code, b."MAIN_BOOK" AS main,
              upper(btrim(b."BOOK_TBL_NAME")) AS "table"
         FROM "BOOK_DATA" b, (SELECT DISTINCT "CO_YEAR" AS year FROM "AC_DATA" WHERE "CO_CODE"=$1) y
        WHERE b."CO_CODE"=$1 AND to_regclass('public."' || upper(btrim(b."BOOK_TBL_NAME")) || '"') IS NOT NULL
          AND btrim(coalesce(b."LC_CODE",''))<>''
        ORDER BY 1,2,3`,
      coCode,
    ),
  }));

  const report = { kind: 'datacare.cutover-screens/1', equal: true, years: 0, screens: {} };
  const local = {};
  let current;
  const count = (screen, where, { totals, examples }) => {
    const sum = (report.screens[screen] ??= { desktop: 0, web: 0, different: 0 });
    for (const name of Object.keys(totals)) sum[name] += totals[name];
    if (examples.length) (local[screen] ??= {})[where] = examples;
  };
  try {
    const places = new Set([...wanted.ledger.keys(), ...wanted.stock.keys()]);
    report.years = new Set([...places].map((key) => JSON.parse(key)[1])).size;
    for (const key of places) {
      const [lcCode, coYear] = JSON.parse(key);
      current = 'accountLedger';
      const ledger = await api.accountLedgerReport(
        app,
        { ...at, lcCode, coYear },
        { view: 'summary' },
      );
      count(
        'accountLedger',
        key,
        difference(
          wanted.ledger.get(key) ?? new Map(),
          new Map(
            ledger.rows.map((row) => [
              row.acCode.trim().toUpperCase(),
              [
                shown(row.crAmt) - shown(row.drAmt),
                shown(row.crGold) - shown(row.drGold),
                shown(row.crSilver) - shown(row.drSilver),
              ],
            ]),
          ),
        ),
      );
      current = 'stockReport';
      const stock = await api.stockSummary(
        app,
        { ...at, lcCode, coYear },
        { dimension: 'item', fromDate: '1990-01-01', toDate: '2099-12-31', weight: 'net' },
      );
      const items = new Map(wanted.stock.get(key) ?? []);
      for (const code of hidden) items.delete(code);
      count(
        'stockReport',
        key,
        difference(
          items,
          new Map(
            stock.rows.map((row) => [
              row.code.trim().toUpperCase(),
              [shown(row.clPcs), shown(row.clWt)],
            ]),
          ),
        ),
      );
    }
    report.screens.stockReport.notShown = hidden.size;
    // The tags in stock belong to the location; the live year is the last one.
    const lastYear = [...places]
      .map((key) => JSON.parse(key)[1])
      .sort()
      .at(-1);
    for (const lcCode of new Set([...places].map((key) => JSON.parse(key)[0]))) {
      current = 'tagStock';
      const { rows } = await api.tagStockReport(
        app,
        tenant,
        { CO_CODE: coCode, LC_CODE: lcCode, CO_YEAR: lastYear },
        'stock',
      );
      const web = new Map();
      for (const row of rows)
        add(
          web,
          lcCode,
          JSON.stringify([row.tagNo, row.itCode].map((x) => x.trim().toUpperCase())),
          [10_000n],
        );
      count(
        'tagStock',
        lcCode,
        difference(wanted.tags.get(lcCode) ?? new Map(), web.get(lcCode) ?? new Map()),
      );
    }
    for (const { lc, year, code, last } of lastNumbers(desktop.vouchers, books)) {
      const scope = { ...at, lcCode: lc, coYear: year, coBook: code };
      // A book the web cannot number is a difference of that book, not the end of the comparison.
      const next = await api.nextVoucherNo(app, scope).catch(() => -1);
      const [a, b] = [last + 1, next].map((n) => new Map([['next', [shown(n)]]]));
      count('nextVoucher', JSON.stringify([lc, year, code]), difference(a, b));
    }
  } catch (error) {
    if (error instanceof InventoryError) throw error;
    // The driver's message can quote a value, so only the screen and the kind of error are told.
    const state = error?.meta?.driverAdapterError?.cause?.originalCode;
    throw new InventoryError('screens-failed', { table: current, state });
  }
  report.equal = Object.values(report.screens).every(({ different }) => different === 0);
  assertTotalsOnly(report, new Set(WORDS));
  return { report, local };
}

export function parseArguments(args) {
  if (args[0] !== 'screens') throw new InventoryError('screens-usage');
  const options = {};
  for (const argument of args.slice(1)) {
    const [, name, value] = argument.match(/^--(tenant|figures|local-dir)=(.+)$/s) ?? [];
    if (!name || options[name] !== undefined) throw new InventoryError('argument-not-allowed');
    options[name] = value.trim();
  }
  if (!['tenant', 'figures', 'local-dir'].every((name) => options[name]))
    throw new InventoryError('screens-usage');
  return options;
}

/** 0: equal; 2: compared, with differences; 1: stopped by an error. */
export async function main(args, env, { open, api, today, out, err }) {
  let app;
  try {
    const options = parseArguments(args);
    const { DATABASE_URL: url } = env;
    if (!url) throw new InventoryError('target-not-named');
    assertTrial(options.tenant, url);
    const write = prepareLocalDirectory(resolve(options['local-dir']), (n) => n === RESULT_FILE);
    app = await open(url);
    const { report, local } = await compareScreens({ ...options, app, api: await api(), today });
    write(RESULT_FILE, `${JSON.stringify(local, null, 1)}\n`);
    out(`${JSON.stringify(report, null, 1)}\n`);
    err(report.equal ? 'Equal.\n' : 'Not equal: the local folder names what differs.\n');
    return report.equal ? 0 : 2;
  } catch (error) {
    err(
      `${(error instanceof InventoryError ? error : new InventoryError('unexpected')).message}\n`,
    );
    return 1;
  } finally {
    await app?.$disconnect().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = '../../apps/api/dist/modules';
  process.exitCode = await main(process.argv.slice(2), process.env, {
    open: async (url) => {
      const { PrismaClient } = await import('../../packages/db/dist/index.js');
      return new PrismaClient({ datasourceUrl: url, errorFormat: 'minimal', log: [] });
    },
    api: async () => ({
      ...(await import(`${from}/reports/accountLedgerReport.js`)),
      ...(await import(`${from}/reports/stockReport/index.js`)),
      ...(await import(`${from}/reports/tagStock.js`)),
      ...(await import(`${from}/vouchers/numbering.js`)),
    }),
    // The shop's day, as the reports take it.
    today: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
}
