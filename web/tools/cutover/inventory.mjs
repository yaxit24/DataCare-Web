#!/usr/bin/env node
/**
 * `cutover inventory` (WP-53 slice S0): a read-only profile of one restored desktop database, in totals only.
 *
 * The output is posted in a public repository, so it can hold nothing from a row: see safe-output.mjs for the rules
 * and section 7.1 of orchestration/work/WP-53/cutover-design.md for how to run it.
 *
 *   node tools/cutover/inventory.mjs inventory --db=<database name> --local-dir=<new folder outside any repository>
 */
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadBaseline, loadDesktopUpdates, loadManifest, loadWebSchema } from './schemas.mjs';
import {
  assertTotalsOnly,
  createLabels,
  InventoryError,
  sqlErrorNumber,
  toCount,
} from './safe-output.mjs';
import * as sql from './inventory-queries.mjs';
import { connectionFromEnvironment, openAdapter } from './sql-adapters.mjs';

const EXPRESSIONS_PER_QUERY = 150;
const SQL_TYPES =
  'varchar nvarchar char nchar text ntext float real int smallint tinyint bigint bit decimal numeric money smallmoney date datetime datetime2 smalldatetime time image varbinary binary uniqueidentifier timestamp xml sql_variant'.split(
    ' ',
  );
/** Every word the report may use besides table names, column names and labels. */
const WORDS =
  `kind datacare.cutover-inventory/1 database year main other server majorVersion compatibilityLevel codePage
  expectedCollation isReadOnly summary tables missingTables missingColumns unknownTables unknownTablesWithRows
  unknownColumns disposition rows byScope c l y rounding over2 over3 changedByWeb trimmedKeys keys columns
  duplicateRows collidingKeys widths sourceBytes longest webWidth tooLong firstOf1900 noWebHome mustBeEmptyRows schema
  differsFromBaseline type maxLength precision scale nullable identity hasDefault primaryKey unknown
  roundingRows duplicateKeyRows collidingKeyRows trimmedKeyRows tooLongRows firstOf1900Rows noWebHomeRows
  tablesWithRows mustBeEmptyTablesWithRows settingNotOnWeb settingNotOnWebRows`
    .split(/\s+/)
    .concat(SQL_TYPES);

/**
 * Company settings that open a desktop function the web does not have. A shop that uses one must hear of it before it moves.
 * CARD_COM_ADJ Y: the card commission receipt after a Sales Order save (TR_SALE_ORD.cs:11064-11100; SOR-149).
 */
const SETTINGS_NOT_ON_WEB = [{ table: 'CO_SET', column: 'CARD_COM_ADJ', letter: 'Y' }];

const isText = (type) => /^n?(var)?char$/.test(type);
const isDate = (type) => /^(small)?date(time2?)?$/.test(type);
const isFloat = (type) => type === 'float' || type === 'real';

/** What our own files know: manifest entries, column names per table, and the web's column shapes. */
export function loadKnowledge() {
  const baseline = loadBaseline();
  const updates = loadDesktopUpdates();
  const web = loadWebSchema();
  const manifest = loadManifest();
  const entries = new Map(manifest.tables.map((entry) => [entry.table, entry]));
  const columns = new Map(
    manifest.tables.map(({ table }) => {
      const names = new Set([
        ...Object.keys(baseline[table]?.columns ?? {}),
        ...Object.keys(updates[table] ?? {}),
        ...Object.keys(web[table]?.columns ?? {}),
      ]);
      names.delete('tenant_id');
      names.delete('row_id');
      return [table, new Map([...names].map((name) => [name.toUpperCase(), name]))];
    }),
  );
  const vocabulary = new Set([
    ...WORDS,
    ...Object.keys(manifest.dispositions),
    ...entries.keys(),
    ...[...columns.values()].flatMap((names) => [...names.values()]),
  ]);
  return { baseline, web, manifest, entries, columns, vocabulary };
}

/** Splits the database's catalog into what we know by name and what we may only count. */
export function readCatalog(rows, knowledge) {
  const known = new Map();
  const unknown = { tables: new Set(), columns: new Map() };
  const structure = new Map();
  for (const row of rows) {
    const shape = {
      type: SQL_TYPES.includes(row.typeName) ? row.typeName : 'other',
      maxLength: toCount(row.maxLength),
      precision: toCount(row.numericPrecision),
      scale: toCount(row.numericScale),
      nullable: toCount(row.isNullable) === 1,
      identity: toCount(row.isIdentity) === 1,
      hasDefault: toCount(row.hasDefault) === 1,
      primaryKey: toCount(row.inPrimaryKey) > 0,
    };
    const isDbo = String(row.schemaName).toLowerCase() === 'dbo';
    const table = isDbo ? String(row.tableName).toUpperCase() : null;
    const label = isDbo ? String(row.tableName) : `${row.schemaName}.${row.tableName}`;
    if (!structure.has(label)) structure.set(label, {});
    structure.get(label)[row.columnName] = shape;
    if (!table || !knowledge.entries.has(table)) {
      unknown.tables.add(label);
      continue;
    }
    if (!known.has(table)) known.set(table, new Map());
    const column = knowledge.columns.get(table).get(String(row.columnName).toUpperCase());
    if (column) known.get(table).set(column, shape);
    else unknown.columns.set(table, [...(unknown.columns.get(table) ?? []), row.columnName]);
  }
  return { known, unknown, structure };
}

export const databaseKind = (known) =>
  known.has('AC_DATA')
    ? 'year'
    : known.has('USER_SET') || known.has('MENU_DATA')
      ? 'main'
      : 'other';

/** The counters of one table and where each result belongs in the report. */
function planProfile(entry, columns, web) {
  const plan = [];
  const add = (expression, section, column, field) =>
    plan.push({ expression, section, column, field });
  const secret = new Set(entry.secretColumns ?? []);
  const keyColumns = new Set([...entry.keys, ...(entry.webUnique ?? []).flat()]);
  for (const { table, column, letter } of SETTINGS_NOT_ON_WEB)
    if (table === entry.table && columns.has(column) && !secret.has(column))
      add(sql.letterCount(column, letter), 'settingNotOnWeb', column);
  for (const [name, { type, maxLength }] of columns) {
    if (secret.has(name)) continue;
    const target = web?.columns[name];
    if (isFloat(type)) {
      add(sql.roundingCount(name, 2), 'rounding', name, 'over2');
      add(sql.roundingCount(name, 3), 'rounding', name, 'over3');
      const scale = target?.scale;
      if (typeof scale === 'number')
        add(sql.roundingCount(name, scale), 'rounding', name, 'changedByWeb');
    }
    if (isDate(type)) add(sql.firstOf1900Count(name), 'firstOf1900', name);
    if (isText(type)) {
      if (keyColumns.has(name)) add(sql.trimmedCount(name), 'trimmedKeys', name);
      const characters = /^n/.test(type) ? maxLength / 2 : maxLength;
      if (target?.width && (maxLength === 0 || characters > target.width)) {
        add(sql.longest(name, type), 'widths', name, 'longest');
        add(sql.longerThan(name, type, target.width), 'widths', name, 'tooLong');
      }
    }
    if (web && !target) add(sql.filledCount(name, type), 'noWebHome', name);
  }
  return plan;
}

const add = (total, value) => total + value;
const sumOf = (object, pick = (v) => v) =>
  Object.values(object ?? {})
    .map(pick)
    .reduce(add, 0);
const isEmpty = (value) =>
  value === undefined || (typeof value === 'object' && Object.keys(value).length === 0);
const withoutEmpty = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => !isEmpty(value)));

async function profileTable(query, entry, columns, web) {
  const sections = {};
  const plan = planProfile(entry, columns, web);
  for (let start = 0; start < plan.length; start += EXPRESSIONS_PER_QUERY) {
    const part = plan.slice(start, start + EXPRESSIONS_PER_QUERY);
    const [row] = await query(
      sql.profileSql(
        entry.table,
        part.map((item) => item.expression),
      ),
      entry.table,
    );
    part.forEach(({ section, column, field }, index) => {
      const value = toCount(row?.[`c${index}`]);
      sections[section] ??= {};
      if (field) (sections[section][column] ??= {})[field] = value;
      else if (value > 0) sections[section][column] = value;
    });
  }
  for (const [column, counts] of Object.entries(sections.rounding ?? {}))
    if (sumOf(counts) === 0) delete sections.rounding[column];
  for (const [column, widths] of Object.entries(sections.widths ?? {})) {
    widths.sourceBytes = columns.get(column).maxLength;
    widths.webWidth = web.columns[column].width;
  }
  return sections;
}

async function checkKeys(query, entry, columns, rows) {
  const checks = [];
  const secret = new Set(entry.secretColumns ?? []);
  for (const key of [entry.keys, ...(entry.webUnique ?? [])]) {
    if (!key.length || key.some((name) => !columns.has(name) || secret.has(name))) continue;
    const shapes = key.map((name) => ({ name, ...columns.get(name) }));
    const [row] = await query(sql.keySql(entry.table, shapes), entry.table);
    const exact = toCount(row?.exactKeys);
    const normal = toCount(row?.normalKeys);
    if (exact > rows || normal > exact) throw new InventoryError('result-not-a-count');
    checks.push({ columns: key, duplicateRows: rows - exact, collidingKeys: exact - normal });
  }
  return checks;
}

/** Runs the inventory over `rawQuery(sql) => rows` and returns the public report and the local-only files. */
export async function runInventory(rawQuery, knowledge = loadKnowledge()) {
  const query = async (text, table) => {
    sql.assertReadOnly(text);
    try {
      return await rawQuery(text);
    } catch (error) {
      const code = error instanceof InventoryError ? error.code : 'query-failed';
      throw new InventoryError(code, { table, sqlError: sqlErrorNumber(error) });
    }
  };
  const [server] = await query(sql.SERVER_SQL);
  const { known, unknown, structure } = readCatalog(await query(sql.CATALOG_SQL), knowledge);
  const kind = databaseKind(known);

  const rowsOfUnknown = (await query(sql.TABLE_ROWS_SQL)).filter((row) => {
    const isDbo = String(row.schemaName).toLowerCase() === 'dbo';
    return !isDbo || !knowledge.entries.has(String(row.tableName).toUpperCase());
  });

  const scopes = new Map();
  for (const [table, columns] of known) {
    const scope = ['CO_CODE', 'LC_CODE', 'CO_YEAR'].filter((name) => columns.has(name));
    scopes.set(table, { scope, groups: await query(sql.scopeSql(table, scope), table) });
  }
  const codes = (alias) =>
    [...scopes.values()].flatMap(({ groups }) => groups.map((g) => g[alias]));
  const labels = {
    CO_CODE: ['c', 'co', createLabels('C', codes('co'))],
    LC_CODE: ['l', 'lc', createLabels('L', codes('lc'))],
    CO_YEAR: ['y', 'yr', createLabels('Y', codes('yr'))],
  };

  const tables = {};
  for (const [table, columns] of [...known].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const entry = knowledge.entries.get(table);
    const { scope, groups } = scopes.get(table);
    const byScope = groups.map((group) => ({
      ...Object.fromEntries(
        scope.map((name) => {
          const [key, alias, label] = labels[name];
          return [key, label(group[alias])];
        }),
      ),
      rows: toCount(group.n),
    }));
    const rows = byScope.map((group) => group.rows).reduce(add, 0);
    const baseline = knowledge.baseline[table]?.columns ?? {};
    const differs = {};
    for (const [name, shape] of columns) {
      const expected = baseline[name];
      if (!expected?.type) continue;
      const length = isText(shape.type) ? shape.maxLength : 0;
      const factor = /^n/.test(expected.type) ? 2 : 1;
      const expectedLength = isText(expected.type) ? Math.max(expected.length, 0) * factor : 0;
      if (shape.type !== expected.type || length !== expectedLength)
        differs[name] = { type: shape.type, maxLength: shape.maxLength };
    }
    const carried = entry.disposition.startsWith('carry');
    const web = knowledge.web[table];
    tables[table] = withoutEmpty({
      disposition: entry.disposition,
      rows,
      byScope: scope.length && rows ? byScope : undefined,
      missingColumns:
        kind === 'year' ? Object.keys(baseline).filter((name) => !columns.has(name)) : undefined,
      unknownColumns: unknown.columns.get(table)?.length,
      differsFromBaseline: differs,
      schema: kind === 'main' ? Object.fromEntries(columns) : undefined,
      ...(carried && rows ? await profileTable(query, entry, columns, web) : {}),
      keys: carried && rows ? await checkKeys(query, entry, columns, rows) : undefined,
    });
  }

  const expected = knowledge.manifest.tables.filter((entry) =>
    kind === 'main'
      ? entry.sourceDatabase === 'main'
      : kind === 'year' &&
        entry.schema === 'baseline' &&
        (entry.sourceDatabase === 'year' || entry.alsoInYearDatabase),
  );
  const all = Object.values(tables);
  const total = (pick) => all.map(pick).reduce(add, 0);
  const mustBeEmpty = Object.entries(tables).filter(
    ([, table]) => table.disposition === 'must-be-empty' && table.rows > 0,
  );
  const report = {
    kind: 'datacare.cutover-inventory/1',
    database: kind,
    server: {
      majorVersion: toCount(server?.majorVersion),
      compatibilityLevel: toCount(server?.compatibilityLevel),
      codePage: toCount(server?.codePage),
      expectedCollation: toCount(server?.expectedCollation) === 1,
      isReadOnly: toCount(server?.isReadOnly) === 1,
    },
    summary: {
      tables: known.size,
      tablesWithRows: all.filter((table) => table.rows > 0).length,
      rows: total((table) => table.rows),
      unknownTables: unknown.tables.size,
      unknownTablesWithRows: rowsOfUnknown.filter((row) => toCount(row.n) > 0).length,
      unknownColumns: total((table) => table.unknownColumns ?? 0),
      mustBeEmptyTablesWithRows: mustBeEmpty.length,
      roundingRows: total((table) => sumOf(table.rounding, (c) => c.changedByWeb ?? 0)),
      duplicateKeyRows: total((table) => sumOf(table.keys, (k) => k.duplicateRows)),
      collidingKeyRows: total((table) => sumOf(table.keys, (k) => k.collidingKeys)),
      trimmedKeyRows: total((table) => sumOf(table.trimmedKeys)),
      tooLongRows: total((table) => sumOf(table.widths, (w) => w.tooLong)),
      firstOf1900Rows: total((table) => sumOf(table.firstOf1900)),
      noWebHomeRows: total((table) => sumOf(table.noWebHome)),
      settingNotOnWebRows: total((table) => sumOf(table.settingNotOnWeb)),
    },
    mustBeEmptyRows: Object.fromEntries(mustBeEmpty.map(([name, table]) => [name, table.rows])),
    missingTables: expected.map((entry) => entry.table).filter((table) => !known.has(table)),
    tables,
  };
  assertTotalsOnly(report, knowledge.vocabulary);

  const localFiles = {
    'LOCAL-ONLY-unknown-names.json': {
      note: 'Names our schema files do not have. Read them before sharing: a name can hold a shop or person name.',
      tables: [...unknown.tables].sort(),
      columns: Object.fromEntries(unknown.columns),
    },
  };
  if (kind === 'main')
    localFiles['LOCAL-ONLY-nextmain-schema.json'] = {
      note: 'Structure only, but it includes unknown names. After a person has read it, it becomes project-memory/parity/DESKTOP-REAL-SCHEMA-NEXTMAIN.json.',
      tables: Object.fromEntries(structure),
    };
  return { report, localFiles };
}

const SYSTEM_DATABASES = ['master', 'model', 'msdb', 'tempdb'];

export function checkDatabaseName(database) {
  if (!database) throw new InventoryError('database-not-named');
  if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,127}$/.test(database))
    throw new InventoryError('database-name-invalid');
  if (SYSTEM_DATABASES.includes(database.toLowerCase()))
    throw new InventoryError('system-database');
}

export function parseArguments(args) {
  if (args[0] !== 'inventory') throw new InventoryError('usage');
  const options = {};
  for (const argument of args.slice(1)) {
    const match = argument.match(/^--(db|local-dir)=(.*)$/s);
    if (!match || options[match[1]] !== undefined) throw new InventoryError('argument-not-allowed');
    options[match[1]] = match[2].trim();
  }
  const database = options.db;
  checkDatabaseName(database);
  if (!options['local-dir']) throw new InventoryError('local-dir-missing');
  return { database, localDirectory: resolve(options['local-dir']) };
}

const REPORT_FILE = 'inventory-report.json';
const RESULT_FILES = [
  REPORT_FILE,
  'LOCAL-ONLY-unknown-names.json',
  'LOCAL-ONLY-nextmain-schema.json',
];

/** Creates the folder outside any repository; refuses one that has a file `isResult` knows. Returns the writer. */
export function prepareLocalDirectory(directory, isResult) {
  let real;
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    real = realpathSync(directory);
  } catch {
    throw new InventoryError('local-dir-not-writable');
  }
  for (let at = real; ; at = dirname(at)) {
    if (existsSync(resolve(at, '.git'))) throw new InventoryError('local-dir-in-repository');
    if (dirname(at) === at) break;
  }
  if (readdirSync(real).some(isResult)) throw new InventoryError('local-dir-has-results');
  return (name, content) => {
    try {
      writeFileSync(resolve(real, name), content, { flag: 'wx', mode: 0o600 });
    } catch {
      throw new InventoryError('local-dir-not-writable');
    }
  };
}

/** The command. Returns the exit code; everything it prints has passed safe-output.mjs. */
export async function main(args, env, { open = openAdapter, out, err, platform } = {}) {
  let adapter;
  try {
    const { database, localDirectory } = parseArguments(args);
    const connection = connectionFromEnvironment(env, platform);
    const write = prepareLocalDirectory(localDirectory, (name) => RESULT_FILES.includes(name));
    adapter = await open(connection, database);
    const { report, localFiles } = await runInventory((text) => adapter.query(text));
    const text = `${JSON.stringify(report, null, 1)}\n`;
    for (const [name, content] of Object.entries(localFiles))
      write(name, `${JSON.stringify(content, null, 1)}\n`);
    write(REPORT_FILE, text);
    out(text);
    err(
      'Done. Only inventory-report.json may be shared; the LOCAL-ONLY files stay on this machine until a person has read them.\n',
    );
    return 0;
  } catch (error) {
    const safe = error instanceof InventoryError ? error : new InventoryError('unexpected');
    err(`${safe.message}\n`);
    return 1;
  } finally {
    try {
      await adapter?.close();
    } catch {
      // The result is already written; a failing close has nothing safe to add.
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
