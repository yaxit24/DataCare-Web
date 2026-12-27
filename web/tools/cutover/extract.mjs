#!/usr/bin/env node
/**
 * `cutover extract` (WP-53 slice S2): reads one company out of a restored desktop year database and its main database
 * into files for the transform step. Section 2.1 of orchestration/work/WP-53/cutover-design.md.
 *
 *   node tools/cutover/extract.mjs extract --db=<year database> --main=<main database> --co=<company code>
 *     --local-dir=<new folder outside any repository>
 *
 *  - Every value is text exactly as SQL Server holds it: a float with 17 digits, dates without a time zone, text with its
 *    trailing blanks, NULL as null. Nothing passes through a JavaScript number or Date.
 *  - The company's rows only, from the tables the ownership manifest carries. Secret columns are never selected.
 *  - Checked before the first file: rows in a table Lite does not have, or a filled column we do not know, stop the run.
 *    `--leave-out-other-editions` goes on without the first kind, once the shop has agreed; their counts stay in the report.
 *  - The rows are the shop's own data: they stay in the local folder. What is printed holds totals and known names only.
 */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as sql from './inventory-queries.mjs';
import {
  checkDatabaseName,
  databaseKind,
  loadKnowledge,
  prepareLocalDirectory,
  readCatalog,
} from './inventory.mjs';
import { assertTotalsOnly, InventoryError, sqlErrorNumber, toCount } from './safe-output.mjs';
import { connectionFromEnvironment, openAdapter } from './sql-adapters.mjs';

const ROWS_PER_CHUNK = 10_000;
/** A chunk also ends here, so rows with pictures or long texts do not pile up. */
const BYTES_PER_CHUNK = 16 * 1024 * 1024;
const INDEX_FILE = 'extract.json';
/** Columns of the desktop's main database that the captured schemas lack and the web has no use for. */
const KNOWN_LEFT_OUT = {
  LOGIN_MAST: ['PC_W', 'PC_H'], // the size of the desktop's window for this user
};
const WORDS = [
  ...['kind', 'datacare.cutover-extract/1', 'complete', 'tables', 'rows', 'files', 'absentTables'],
  ...['refused', 'mustBeEmptyRows', 'unknownColumnRows', 'leftOutRows', 'noCompanyRows'],
  ...['unknownTablesWithRows', 'leftOutTables'],
];

/** One column as the exact text SQL Server holds. */
export function exactText(name, type) {
  const column = sql.quote(name);
  if (/^n?(var)?char$/.test(type)) return column;
  if (type === 'text') return `CONVERT(varchar(max), ${column})`;
  if (type === 'ntext') return `CONVERT(nvarchar(max), ${column})`;
  if (type === 'float' || type === 'real') return `CONVERT(varchar(32), ${column}, 3)`;
  if (type === 'date') return `CONVERT(char(10), ${column}, 23)`;
  if (/^(small)?datetime2?$/.test(type)) return `CONVERT(varchar(27), ${column}, 126)`;
  if (/^(tiny|small|big)?int$|^bit$/.test(type)) return `CONVERT(varchar(20), ${column})`;
  if (/^(decimal|numeric)$/.test(type)) return `CONVERT(varchar(50), ${column})`;
  if (/^(small)?money$/.test(type)) return `CONVERT(varchar(30), ${column}, 2)`;
  if (/^(var)?binary$/.test(type)) return `CONVERT(varchar(max), ${column}, 2)`;
  if (type === 'image') return `CONVERT(varchar(max), CONVERT(varbinary(max), ${column}), 2)`;
  throw new InventoryError('query-failed');
}

const literal = (coCode) => {
  if (!/^[A-Za-z0-9]{1,2}$/.test(coCode)) throw new InventoryError('company-code-invalid');
  return `'${coCode}'`;
};
const table = (name) => `[dbo].${sql.quote(name)}`;
const whereCompany = (columns, coCode) =>
  columns.has('CO_CODE') ? ` WHERE [CO_CODE] = ${literal(coCode)}` : '';

export const countSql = (name, columns, coCode) =>
  `SELECT COUNT_BIG(*) AS n FROM ${table(name)}${whereCompany(columns, coCode)}`;
export const rowsSql = (name, columns, coCode, secrets) =>
  `SELECT ${[...columns]
    .map(([column, { type }], i) => {
      const value = secrets.has(column) ? 'CONVERT(varchar(1), NULL)' : exactText(column, type);
      return `${value} AS c${i}`;
    })
    .join(', ')} FROM ${table(name)}${whereCompany(columns, coCode)}`;

/** The checked, read-only `query` of one database. */
const guarded = (adapter) => async (text, name, onRow) => {
  sql.assertReadOnly(text);
  try {
    return await adapter.query(text, onRow);
  } catch (error) {
    const code = error instanceof InventoryError ? error.code : 'query-failed';
    const sqlError = error?.sqlError ?? sqlErrorNumber(error);
    throw new InventoryError(code, { table: name, sqlError });
  }
};

/** Reads the catalog of one database and lists what will be read from it. */
async function planDatabase(query, kind, coCode, knowledge) {
  const [server] = await query(sql.SERVER_SQL);
  if (toCount(server?.expectedCollation) !== 1) throw new InventoryError('collation-not-expected');
  const { known, unknown, structure } = readCatalog(await query(sql.CATALOG_SQL), knowledge);
  if (databaseKind(known) !== kind)
    throw new InventoryError(kind === 'year' ? 'not-a-year-database' : 'not-a-main-database');
  const plan = {
    query,
    tables: [],
    absent: [],
    problems: { mustBeEmptyRows: {}, unknownColumnRows: {} },
  };
  plan.leftOutRows = {};
  plan.noCompanyRows = {};
  plan.unknownTablesWithRows = (await query(sql.TABLE_ROWS_SQL)).filter(
    (row) =>
      (String(row.schemaName).toLowerCase() !== 'dbo' ||
        !knowledge.entries.has(String(row.tableName).toUpperCase())) &&
      toCount(row.n) > 0,
  ).length;
  const shapesOf = new Map([...structure].map(([name, shapes]) => [name.toUpperCase(), shapes]));

  for (const entry of knowledge.manifest.tables) {
    if (entry.sourceDatabase !== kind) continue;
    const name = entry.table;
    const columns = known.get(name);
    const carried = entry.disposition.startsWith('carry');
    if (!columns) {
      if (carried) plan.absent.push(name);
      continue;
    }
    if (!carried && entry.disposition !== 'must-be-empty') continue;
    const count = async (text) => toCount((await query(text, name))[0]?.n);
    const rows = await count(countSql(name, columns, coCode));
    if (entry.disposition === 'must-be-empty') {
      if (rows) plan.problems.mustBeEmptyRows[name] = rows;
      continue;
    }
    if (columns.has('CO_CODE')) {
      const nobody = await count(
        `SELECT COUNT_BIG(*) AS n FROM ${table(name)} WHERE [CO_CODE] IS NULL OR [CO_CODE] = ''`,
      );
      if (nobody) plan.noCompanyRows[name] = nobody;
    }
    const filled = async (column, type) => {
      if (type === 'other') return rows;
      return count(
        `SELECT ${sql.filledCount(column, type)} AS n FROM ${table(name)}${whereCompany(columns, coCode)}`,
      );
    };
    if (rows) {
      for (const column of unknown.columns.get(name) ?? []) {
        if (KNOWN_LEFT_OUT[name]?.includes(String(column).toUpperCase())) continue;
        const n = await filled(column, shapesOf.get(name)[column].type);
        if (n)
          plan.problems.unknownColumnRows[name] = (plan.problems.unknownColumnRows[name] ?? 0) + n;
      }
      const secrets = new Set(entry.secretColumns ?? []);
      for (const column of entry.noWebHome ?? []) {
        if (!columns.has(column) || secrets.has(column)) continue;
        const n = await filled(column, columns.get(column).type);
        if (n) (plan.leftOutRows[name] ??= {})[column] = n;
      }
    }
    plan.tables.push({ entry, columns, rows });
  }
  return plan;
}

/** Reads one table into chunk files and returns its index entry. */
async function extractTable({ query, entry, columns, rows, coCode, write, source }) {
  const secrets = new Set(entry.secretColumns ?? []);
  const names = [...columns.keys()];
  const chunks = [];
  let lines = [];
  let bytes = 0;
  const flush = () => {
    if (!lines.length) return;
    const text = `${lines.join('\n')}\n`;
    const file = `${entry.table}.${String(chunks.length + 1).padStart(5, '0')}.ndjson.gz`;
    write(file, gzipSync(text));
    chunks.push({
      file,
      rows: lines.length,
      sha256: createHash('sha256').update(text).digest('hex'),
    });
    lines = [];
    bytes = 0;
  };
  let read = 0;
  if (rows)
    await query(rowsSql(entry.table, columns, coCode, secrets), entry.table, (row) => {
      const line = JSON.stringify(
        names.map((_, i) => {
          const value = row[`c${i}`];
          if (value === null || value === undefined) return null;
          if (typeof value !== 'string') throw new InventoryError('unexpected');
          return value;
        }),
      );
      lines.push(line);
      bytes += line.length;
      read += 1;
      if (lines.length >= ROWS_PER_CHUNK || bytes >= BYTES_PER_CHUNK) flush();
    });
  flush();
  const [after] = await query(countSql(entry.table, columns, coCode), entry.table);
  if (read !== rows || toCount(after?.n) !== rows)
    throw new InventoryError('rows-changed-while-reading', { table: entry.table });
  return {
    source,
    rows,
    columns: [...columns].map(([name, { type, maxLength, precision, scale }]) => ({
      ...{ name, type, maxLength, precision, scale },
      ...(secrets.has(name) ? { secret: true } : {}),
    })),
    chunks,
  };
}

/** Runs the extraction over two adapters. Files go through `write(name, content)`; the index is written last. */
export async function runExtract(options) {
  const { year, main, coCode, write, leaveOutOtherEditions = false } = options;
  const { knowledge = loadKnowledge() } = options;
  literal(coCode);
  const plans = [
    ['main', await planDatabase(guarded(main), 'main', coCode, knowledge)],
    ['year', await planDatabase(guarded(year), 'year', coCode, knowledge)],
  ];
  if (!plans[0][1].tables.find(({ entry }) => entry.table === 'CO_MAST')?.rows)
    throw new InventoryError('company-not-in-database');
  const all = (pick) => Object.assign({}, ...plans.map(([, plan]) => pick(plan)));
  const otherEditions = all((plan) => plan.problems.mustBeEmptyRows);
  const refused = {
    mustBeEmptyRows: leaveOutOtherEditions ? {} : otherEditions,
    unknownColumnRows: all((plan) => plan.problems.unknownColumnRows),
  };
  const report = {
    kind: 'datacare.cutover-extract/1',
    complete: false,
    tables: 0,
    rows: 0,
    files: 0,
    absentTables: plans.flatMap(([, plan]) => plan.absent).sort(),
    unknownTablesWithRows: plans.reduce((n, [, plan]) => n + plan.unknownTablesWithRows, 0),
    leftOutRows: all((plan) => plan.leftOutRows),
    noCompanyRows: all((plan) => plan.noCompanyRows),
    leftOutTables: leaveOutOtherEditions ? otherEditions : {},
  };
  if (Object.values(refused).some((counts) => Object.keys(counts).length)) report.refused = refused;
  else {
    const tables = {};
    for (const [source, { query, tables: list }] of plans)
      for (const { entry, columns, rows } of list)
        tables[entry.table] = await extractTable({
          ...{ query, entry, columns, rows, coCode, write, source },
        });
    report.complete = true;
    for (const { rows, chunks } of Object.values(tables)) {
      report.tables += 1;
      report.rows += rows;
      report.files += chunks.length;
    }
    // Written last: a folder without it is an extraction that did not finish.
    write(INDEX_FILE, `${JSON.stringify({ ...report, coCode, extracted: tables }, null, 1)}\n`);
  }
  assertTotalsOnly(report, new Set([...knowledge.vocabulary, ...WORDS]));
  return report;
}

export function parseArguments(args) {
  if (args[0] !== 'extract') throw new InventoryError('extract-usage');
  const options = {};
  let leaveOutOtherEditions = false;
  for (const argument of args.slice(1)) {
    if (argument === '--leave-out-other-editions') {
      leaveOutOtherEditions = true;
      continue;
    }
    const match = argument.match(/^--(db|main|co|local-dir)=(.*)$/s);
    if (!match || options[match[1]] !== undefined) throw new InventoryError('argument-not-allowed');
    options[match[1]] = match[2].trim();
  }
  checkDatabaseName(options.db);
  checkDatabaseName(options.main);
  literal(options.co ?? '');
  if (!options['local-dir']) throw new InventoryError('local-dir-missing');
  return {
    year: options.db,
    main: options.main,
    coCode: options.co,
    localDirectory: resolve(options['local-dir']),
    leaveOutOtherEditions,
  };
}

/** The command. 0: complete; 2: the checks refused the database and no file was written; 1: stopped by an error. */
export async function main(args, env, { open = openAdapter, out, err, platform } = {}) {
  const adapters = [];
  try {
    const { main: mainDatabase, localDirectory, ...asked } = parseArguments(args);
    const connection = connectionFromEnvironment(env, platform);
    const write = prepareLocalDirectory(
      localDirectory,
      (name) => name === INDEX_FILE || name.endsWith('.ndjson.gz'),
    );
    for (const database of [mainDatabase, asked.year])
      adapters.push(await open(connection, database));
    const report = await runExtract({ ...asked, main: adapters[0], year: adapters[1], write });
    out(`${JSON.stringify(report, null, 1)}\n`);
    err(
      report.complete
        ? 'Done. The files in the local folder are the shop’s own data: keep them on this machine. Only the text above may be shared.\n'
        : 'Refused, nothing was written: see "refused" above.\n',
    );
    return report.complete ? 0 : 2;
  } catch (error) {
    err(
      `${(error instanceof InventoryError ? error : new InventoryError('unexpected')).message}\n`,
    );
    return 1;
  } finally {
    for (const adapter of adapters)
      try {
        await adapter.close();
      } catch {
        // A failing close has nothing safe to add.
      }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stop = () => {
    process.stderr.write(`${new InventoryError('unexpected').message}\n`);
    process.exit(1);
  };
  process.on('uncaughtException', stop);
  process.on('unhandledRejection', stop);
  process.exitCode = await main(process.argv.slice(2), process.env, {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
}
