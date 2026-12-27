#!/usr/bin/env node
/**
 * `cutover compare` (WP-53 slice S5): is the loaded trial the desktop's company, row by row and total by total?
 * Section 4 of orchestration/work/WP-53/cutover-design.md.
 *
 *   node tools/cutover/compare.mjs compare --tenant=trial-<name> --from=<folder written by extract>
 *     --figures=<folder written by figures> --local-dir=<new folder outside any repository> [--accept-rounding]
 *
 *  - Rows: every table of the extraction against the web's table, both ways, every value exact.
 *  - Figures: SQL Server's own totals against the same totals in Postgres, read as the web reads them (one tenant only).
 *  - No tolerance. Run it after `load` and before `open`: opening a company changes its logins.
 *  - Printed: totals and known names. Which accounts and vouchers differ is written to the local folder.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  FIGURES,
  FIGURES_FILE,
  FIGURES_KIND,
  readFigure,
  voucherFigures,
  webSql,
} from './figures.mjs';
import { loadKnowledge, prepareLocalDirectory } from './inventory.mjs';
import { asOwner, assertRoles, assertTrial, asTenant, insertRows, quote } from './load.mjs';
import { assertTotalsOnly, InventoryError } from './safe-output.mjs';
import { openExtract, prepare } from './transform.mjs';

const COPY = 'cutover_compare';
/** Differing keys kept per table or figure in the local file. */
export const EXAMPLES = 20;
const RESULT_FILE = 'LOCAL-ONLY-differences.json';
const WORDS = [
  ...['kind', 'datacare.cutover-compare/1', 'equal', 'tables', 'rows', 'differences', 'figures'],
  ...['vouchers', 'desktop', 'web', 'missing', 'extra', 'different', ...Object.keys(FIGURES)],
];

export function readFigures(directory) {
  try {
    const found = JSON.parse(readFileSync(resolve(directory, FIGURES_FILE), 'utf8'));
    if (found.kind === FIGURES_KIND) return found;
  } catch {
    // Told below: the parser's message could quote the file.
  }
  throw new InventoryError('figures-not-complete');
}

/** The extraction's rows of one table against the web's: how many are in one and not in the other. */
async function compareRows(tx, { table, entry, tenant, coCode, prepared }) {
  const columns = prepared.columns(table);
  const list = columns.map(quote).join(', ');
  await tx.$executeRawUnsafe(
    `CREATE TEMP TABLE ${COPY} ON COMMIT DROP AS SELECT tenant_id, ${list} FROM public.${quote(table)} WITH NO DATA`,
  );
  await insertRows(tx, {
    ...{ table: COPY, like: table, tenant, columns, rows: prepared.rows(table) },
    ...{ keys: null, fixed: {} },
  });
  const scoped = columns.includes('CO_CODE');
  const loaded = `SELECT ${list} FROM public.${quote(table)} WHERE tenant_id=$1${scoped ? ' AND "CO_CODE"=$2' : ' AND $2::text IS NOT NULL'}`;
  const copied = `SELECT ${list} FROM ${COPY} WHERE tenant_id=$1 AND $2::text IS NOT NULL`;
  const keys = entry.keys.filter((key) => columns.includes(key));
  const named = (keys.length ? keys : columns.slice(0, 5)).map((key) => `${quote(key)}::text`);
  const only = async (a, b) => {
    const from = `FROM (${a} EXCEPT ALL ${b}) d`;
    const [{ n }] = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n ${from}`, tenant, coCode);
    const examples = n
      ? await tx.$queryRawUnsafe(
          `SELECT to_json(ARRAY[${named.join(', ')}])::text AS key ${from} ORDER BY 1 LIMIT ${EXAMPLES}`,
          ...[tenant, coCode],
        )
      : [];
    return { n, keys: examples.map(({ key }) => JSON.parse(key)) };
  };
  const missing = await only(copied, loaded);
  // A table without a company may hold what another company of the tenant brought.
  const extra = scoped ? await only(loaded, copied) : { n: 0, keys: [] };
  await tx.$executeRawUnsafe(`DROP TABLE ${COPY}`);
  return { missing, extra };
}

/** One figure on both sides, as { totals, examples }. */
export function compareFigure(desktopRows, webRows) {
  const desktop = new Map(desktopRows);
  const web = new Map(webRows);
  const examples = [];
  let different = 0;
  for (const key of new Set([...desktop.keys(), ...web.keys()])) {
    if (desktop.get(key) === web.get(key)) continue;
    different += 1;
    const values = (side) => (side.has(key) ? JSON.parse(side.get(key)) : null);
    if (examples.length < EXAMPLES)
      examples.push({ key: JSON.parse(key), desktop: values(desktop), web: values(web) });
  }
  // Two rows of one side with the same key would hide each other.
  if (desktop.size !== desktopRows.length || web.size !== webRows.length)
    throw new InventoryError('figures-not-complete');
  return { totals: { desktop: desktop.size, web: web.size, different }, examples };
}

export async function compareTrial(options) {
  const { owner, app, tenant, from, figures, acceptRounding = false } = options;
  const known = options.knowledge ?? loadKnowledge();
  const extract = openExtract(from);
  const desktop = readFigures(figures);
  const { coCode } = extract;
  if (desktop.coCode !== coCode) throw new InventoryError('figures-other-company');
  const prepared = prepare(extract, known, { acceptRounding });
  if (!prepared.report.ready) throw new InventoryError('extraction-not-ready');
  await assertRoles(owner, app);

  const report = {
    kind: 'datacare.cutover-compare/1',
    equal: true,
    ...{ tables: 0, rows: 0, differences: {}, figures: {}, vouchers: {} },
  };
  const local = { rows: {}, figures: {}, vouchers: {} };
  let current;
  try {
    await asOwner(owner, async (tx) => {
      for (const [table, { rows }] of Object.entries(extract.tables)) {
        current = table;
        const entry = known.entries.get(table);
        const { missing, extra } = await compareRows(tx, {
          table,
          entry,
          tenant,
          coCode,
          prepared,
        });
        report.tables += 1;
        report.rows += rows;
        if (!missing.n && !extra.n) continue;
        report.differences[table] = { missing: missing.n, extra: extra.n };
        local.rows[table] = { missing: missing.keys, extra: extra.keys };
      }
    });
    await asTenant(app, tenant, async (tx) => {
      const groups = { figures: FIGURES, vouchers: voucherFigures(known) };
      for (const [group, wanted] of Object.entries(groups))
        for (const [name, figure] of Object.entries(wanted)) {
          current = figure.table;
          if (!desktop[group]?.[name]) throw new InventoryError('figures-not-complete');
          const web = await tx.$queryRawUnsafe(webSql(figure, known.web), coCode);
          const { totals, examples } = compareFigure(desktop[group][name], web.map(readFigure));
          // The books' list is long: only what differs is told.
          if (group === 'figures' || totals.different) report[group][name] = totals;
          if (examples.length) local[group][name] = examples;
        }
    });
  } catch (error) {
    if (error instanceof InventoryError) throw error;
    const state = error?.meta?.driverAdapterError?.cause?.originalCode;
    throw new InventoryError('compare-failed', { table: current, state });
  }
  report.equal =
    !Object.keys(report.differences).length &&
    [report.figures, report.vouchers].every((group) =>
      Object.values(group).every(({ different }) => different === 0),
    );
  assertTotalsOnly(report, new Set([...known.vocabulary, ...WORDS]));
  return { report, local };
}

export function parseArguments(args) {
  if (args[0] !== 'compare') throw new InventoryError('compare-usage');
  const options = { acceptRounding: false };
  for (const argument of args.slice(1)) {
    const [, name, value] = argument.match(/^--(tenant|from|figures|local-dir)=(.+)$/s) ?? [];
    if (argument === '--accept-rounding') options.acceptRounding = true;
    else if (name && options[name] === undefined) options[name] = value.trim();
    else throw new InventoryError('argument-not-allowed');
  }
  if (!['tenant', 'from', 'figures', 'local-dir'].every((name) => options[name]))
    throw new InventoryError('compare-usage');
  return options;
}

/** 0: equal; 2: compared, with differences; 1: stopped by an error. */
export async function main(args, env, { open, out, err }) {
  const clients = [];
  try {
    const options = parseArguments(args);
    const { MIGRATE_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = env;
    if (!ownerUrl || !appUrl) throw new InventoryError('target-not-named');
    for (const url of [ownerUrl, appUrl]) assertTrial(options.tenant, url);
    const write = prepareLocalDirectory(resolve(options['local-dir']), (n) => n === RESULT_FILE);
    for (const url of [ownerUrl, appUrl]) clients.push(await open(url));
    const [owner, app] = clients;
    const { report, local } = await compareTrial({ ...options, owner, app });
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
    for (const client of clients) await client.$disconnect().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main(process.argv.slice(2), process.env, {
    open: async (url) => {
      const { PrismaClient } = await import('../../packages/db/dist/index.js');
      return new PrismaClient({ datasourceUrl: url, errorFormat: 'minimal', log: [] });
    },
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
