import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadKnowledge, main, parseArguments, runInventory } from '../inventory.mjs';
import * as sql from '../inventory-queries.mjs';
import { assertTotalsOnly, createLabels, InventoryError, toCount } from '../safe-output.mjs';
import { connectionFromEnvironment, openWindowsAdapter } from '../sql-adapters.mjs';

const knowledge = loadKnowledge();
const folder = mkdtempSync(join(tmpdir(), 'cutover-inventory-'));
after(() => rmSync(folder, { recursive: true, force: true }));
let folderNumber = 0;
const newFolder = () => join(folder, `run-${(folderNumber += 1)}`);

const MARK = 'ZZMARKER';
const catalogRow = (tableName, columnName, typeName = 'varchar', maxLength = 10, extra = {}) => ({
  schemaName: 'dbo',
  tableName,
  columnName,
  typeName,
  maxLength,
  numericPrecision: 0,
  numericScale: 0,
  isNullable: 1,
  isIdentity: 0,
  hasDefault: 0,
  inPrimaryKey: 0,
  ...extra,
});
const YEAR_CATALOG = [
  catalogRow('AC_DATA', 'CO_CODE', 'varchar', 2),
  catalogRow('AC_DATA', 'LC_CODE', 'varchar', 2),
  catalogRow('AC_DATA', 'CO_YEAR', 'varchar', 9),
  catalogRow('AC_DATA', 'LEDR_KEY', 'varchar', 60),
  catalogRow('AC_DATA', 'VCH_DATE', 'date', 3),
  catalogRow('AC_DATA', 'DR_AMT', 'float', 8),
  catalogRow('AC_DATA', `${MARK}_COLUMN`),
  catalogRow('SL_DETL_RTN', 'CO_CODE', 'varchar', 2),
  catalogRow('SL_DETL_RTN', 'ITM_STYLE', 'varchar', 50),
  catalogRow('CO_MAST', 'CO_CODE', 'varchar', 2),
  catalogRow('CO_MAST', 'CO_NAME', 'varchar', 50),
  catalogRow('CO_MAST', 'URL_PWD', 'varchar', 25),
  catalogRow('GROUP_MAST', 'CO_CODE', 'varchar', 2),
  catalogRow('GROUP_MAST', 'ADD_TOUCH', 'float', 8),
  catalogRow('KR_DATA', 'CO_CODE', 'varchar', 2),
  catalogRow(`BAK_${MARK}_SHOP`, 'X'),
];

/**
 * A fake SQL Server. `values` answers the counters by the column they read; codes, names and every extra field carry
 * the marker, as a driver returning more than was asked would.
 */
function fakeQuery({ catalog = YEAR_CATALOG, values = {}, seen = [], keys } = {}) {
  return async (text) => {
    seen.push(text);
    const noise = { extra: MARK, [`${MARK}_FIELD`]: MARK };
    if (text === sql.SERVER_SQL)
      return [
        {
          majorVersion: 16,
          compatibilityLevel: 100,
          codePage: 1252,
          expectedCollation: 1,
          isReadOnly: 1,
          ...noise,
        },
      ];
    if (text === sql.CATALOG_SQL) return catalog.map((row) => ({ ...row, ...noise }));
    if (text === sql.TABLE_ROWS_SQL)
      return [
        { schemaName: 'dbo', tableName: `BAK_${MARK}_SHOP`, n: '7', ...noise },
        { schemaName: MARK, tableName: 'AC_DATA', n: null, ...noise },
        { schemaName: 'dbo', tableName: 'AC_DATA', n: 5, ...noise },
      ];
    if (text.includes('exactKeys')) return [keys ?? { exactKeys: '7', normalKeys: '7', ...noise }];
    if (text.includes('COUNT_BIG(*) AS n'))
      return [
        { co: `${MARK}2`, lc: `${MARK}L`, yr: `${MARK}Y`, n: '4', ...noise },
        { co: `${MARK}1 `, lc: `${MARK}l`, yr: null, n: 3, ...noise },
      ];
    const row = { ...noise };
    for (const [, expression, index] of text.matchAll(
      /((?:COUNT_BIG|MAX)\(.*?) AS c(\d+)(?=,| FROM)/g,
    ))
      row[`c${index}`] =
        Object.entries(values).find(([part]) => expression.includes(part))?.[1] ?? 0;
    return [row];
  };
}

async function runCommand(query, extra = {}) {
  const printed = { out: '', err: '' };
  const directory = extra.directory ?? newFolder();
  const code = await main(
    ['inventory', `--db=${extra.database ?? 'Next24'}`, `--local-dir=${directory}`],
    { CUTOVER_SOURCE_HOST: `${MARK}HOST`, CUTOVER_SOURCE_AUTH: 'windows' },
    {
      platform: 'win32',
      open: extra.open ?? (async () => ({ query, close: async () => {} })),
      out: (text) => (printed.out += text),
      err: (text) => (printed.err += text),
    },
  );
  return { code, directory, ...printed };
}

test('no value of a row reaches stdout, the report or the messages', async () => {
  const { code, out, err, directory } = await runCommand(fakeQuery());
  assert.equal(code, 0, err);
  const report = readFileSync(join(directory, 'inventory-report.json'), 'utf8');
  assert.equal(report, out);
  for (const text of [out, err, report]) assert.ok(!text.includes(MARK), 'marker leaked');
  assert.ok(!`${out}${err}`.includes(directory), 'the local path is not printed');
  // The unknown names exist, but only in the local-only file.
  const local = readFileSync(join(directory, 'LOCAL-ONLY-unknown-names.json'), 'utf8');
  assert.match(local, new RegExp(`BAK_${MARK}_SHOP`));
  assert.match(local, new RegExp(`${MARK}_COLUMN`));
  const parsed = JSON.parse(out);
  assert.equal(parsed.summary.unknownTables, 1);
  assert.equal(parsed.summary.unknownTablesWithRows, 1);
  assert.equal(parsed.summary.unknownColumns, 1);
});

test('codes become labels in ascending code order, blank codes stay visible as blank', async () => {
  const { report } = await runInventory(fakeQuery(), knowledge);
  assert.deepEqual(report.tables.AC_DATA.byScope, [
    { c: 'C2', l: 'L1', y: 'Y1', rows: 4 },
    { c: 'C1', l: 'L1', y: 'Y-blank', rows: 3 },
  ]);
  const label = createLabels('C', ['02', '01', '01 ', null]);
  assert.deepEqual(
    [label('01'), label('02'), label(''), label('new')],
    ['C1', 'C2', 'C-blank', 'C-blank'],
  );
});

test('the counters land where they belong', async () => {
  const { report } = await runInventory(
    fakeQuery({
      values: {
        'ROUND([DR_AMT], 2)': '3',
        'ROUND([DR_AMT], 3)': '1',
        '[VCH_DATE]': 2,
        'RTRIM([LEDR_KEY])': 1,
        'MAX(DATALENGTH([ITM_STYLE])': 31,
        'DATALENGTH([ITM_STYLE]) > 20': 6,
        '[ADD_TOUCH] <> 0': 5,
      },
      keys: { exactKeys: 6, normalKeys: 4 },
    }),
    knowledge,
  );
  const ledger = report.tables.AC_DATA;
  assert.deepEqual(ledger.rounding, { DR_AMT: { over2: 3, over3: 1, changedByWeb: 3 } });
  assert.deepEqual(ledger.firstOf1900, { VCH_DATE: 2 });
  assert.deepEqual(ledger.trimmedKeys, { LEDR_KEY: 1 });
  assert.deepEqual(ledger.keys, [{ columns: ['LEDR_KEY'], duplicateRows: 1, collidingKeys: 2 }]);
  assert.deepEqual(report.tables.SL_DETL_RTN.widths, {
    ITM_STYLE: { longest: 31, tooLong: 6, sourceBytes: 50, webWidth: 20 },
  });
  assert.deepEqual(report.tables.GROUP_MAST.noWebHome, { ADD_TOUCH: 5 });
  assert.deepEqual(report.mustBeEmptyRows, { KR_DATA: 7 });
  assert.equal(report.summary.roundingRows, 3);
  assert.equal(report.summary.noWebHomeRows, 5);
  assert.equal(report.database, 'year');
  assert.ok(report.missingTables.includes('SL_DATA'));
  assert.ok(!report.missingTables.includes('USER_SET'));
});

test('a setting of a function the web does not have is counted (SOR-149)', async () => {
  const catalog = [
    catalogRow('CO_SET', 'CO_CODE', 'varchar', 2),
    catalogRow('CO_SET', 'CARD_COM_ADJ', 'varchar', 1),
  ];
  const run = async (values) =>
    (await runInventory(fakeQuery({ catalog, values }), knowledge)).report;
  const used = await run({ "[CARD_COM_ADJ] = 'Y'": 2 });
  assert.deepEqual(used.tables.CO_SET.settingNotOnWeb, { CARD_COM_ADJ: 2 });
  assert.equal(used.summary.settingNotOnWebRows, 2);
  const unused = await run({});
  assert.equal(unused.tables.CO_SET.settingNotOnWeb, undefined);
  assert.equal(unused.summary.settingNotOnWebRows, 0);
  assert.throws(() => sql.letterCount('CARD_COM_ADJ', "Y' OR 1=1"));
});

test('every statement is a SELECT and no secret column is ever named in one', async () => {
  const seen = [];
  const catalog = knowledge.manifest.tables.flatMap(({ table, secretColumns = [] }) => [
    catalogRow(table, 'CO_CODE', 'varchar', 2),
    ...secretColumns.map((name) => catalogRow(table, name, 'varchar', 255)),
  ]);
  await runInventory(fakeQuery({ catalog, seen }), knowledge);
  assert.ok(seen.length > 100);
  for (const text of seen) {
    sql.assertReadOnly(text);
    for (const { secretColumns = [] } of knowledge.manifest.tables)
      for (const name of secretColumns) assert.ok(!text.includes(`[${name}]`), `${name} was read`);
  }
});

test('statements that are not one plain SELECT are refused', () => {
  for (const text of [
    'DELETE FROM [dbo].[AC_DATA]',
    'SELECT 1; DROP TABLE x',
    'SELECT * INTO x FROM y',
    'WITH a AS (SELECT 1) SELECT * FROM a',
    'SELECT * FROM OPENROWSET(BULK 1)',
    'SELECT 1 -- note',
  ])
    assert.throws(() => sql.assertReadOnly(text), { code: 'statement-not-read-only' });
  // A table whose name contains such a word is an identifier, not a statement.
  sql.assertReadOnly(sql.scopeSql('DELETE_DATA', ['CO_CODE']));
  assert.throws(() => sql.quote('AC_DATA] x'), InventoryError);
});

test('a row value in the place of a count stops the run without being shown', async () => {
  for (const wrong of [MARK, '9.5', -1, 1.5, {}, '98765432101234567890']) {
    assert.throws(() => toCount(wrong), { code: 'result-not-a-count' });
    const { code, out, err, directory } = await runCommand(
      fakeQuery({ values: { '[DR_AMT]': wrong } }),
    );
    assert.equal(code, 1);
    assert.equal(out, '');
    assert.match(err, /^result-not-a-count: /);
    assert.ok(!err.includes(MARK));
    assert.deepEqual(readdirSync(directory), [], 'nothing is written for a refused run');
  }
});

test('a driver error is reduced to its number', async () => {
  const failing = (at) => {
    const query = fakeQuery();
    return async (text) => {
      if (!text.includes(at)) return query(text);
      const error = new Error(`Conversion failed when converting '${MARK}' to int`);
      error.number = 245;
      error.stack = `${MARK} stack`;
      error.lineContent = MARK;
      throw error;
    };
  };
  const { code, out, err } = await runCommand(failing('[DR_AMT]'));
  assert.equal(code, 1);
  assert.equal(out, '');
  assert.equal(err, 'query-failed: SQL Server refused a query [table AC_DATA] [SQL error 245]\n');

  const refused = await runCommand(null, {
    open: async () => {
      throw new Error(`Login failed for user '${MARK}'`);
    },
  });
  assert.match(refused.err, /^unexpected: /);
  assert.ok(!refused.err.includes(MARK));
});

test('the report check refuses any string outside the vocabulary', () => {
  const { vocabulary } = knowledge;
  assertTotalsOnly({ tables: { AC_DATA: { rows: 1, byScope: [{ c: 'C1' }] } } }, vocabulary);
  for (const bad of [
    { tables: MARK },
    { [MARK]: 1 },
    { rows: 1.25 },
    { rows: null },
    { tables: [{ c: 'C1x' }] },
    { rows: NaN },
  ])
    assert.throws(() => assertTotalsOnly(bad, vocabulary), { code: 'report-not-totals-only' });
});

test('the database must be named, and arguments are never repeated or used for the connection', () => {
  const base = ['inventory', '--db=Next24', '--local-dir=x'];
  assert.equal(parseArguments(base).database, 'Next24');
  const refuse = (args, code) =>
    assert.throws(
      () => parseArguments(args),
      (error) => error.code === code && !error.message.includes(MARK),
    );
  refuse([], 'usage');
  refuse(['inventory', '--local-dir=x'], 'database-not-named');
  refuse(['inventory', '--db=', '--local-dir=x'], 'database-not-named');
  refuse(['inventory', '--db=Master', '--local-dir=x'], 'system-database');
  refuse(['inventory', `--db=a;Password=${MARK}`, '--local-dir=x'], 'database-name-invalid');
  refuse(['inventory', '--db=Next24'], 'local-dir-missing');
  refuse([...base, `--password=${MARK}`], 'argument-not-allowed');
  refuse([...base, MARK], 'argument-not-allowed');
  refuse([...base, '--db=Other'], 'argument-not-allowed');
});

test('connection details come from the environment only', () => {
  const problem = (env, platform = 'win32') => {
    try {
      return connectionFromEnvironment(env, platform);
    } catch (error) {
      assert.ok(!error.message.includes(MARK));
      return error.code;
    }
  };
  assert.deepEqual(problem({ CUTOVER_SOURCE_HOST: '.\\SQLEXPRESS' }), {
    auth: 'windows',
    host: '.\\SQLEXPRESS',
  });
  assert.equal(problem({}), 'environment-incomplete');
  assert.equal(problem({ CUTOVER_SOURCE_HOST: 'h' }, 'darwin'), 'windows-login-needs-windows');
  const login = {
    CUTOVER_SOURCE_HOST: MARK,
    CUTOVER_SOURCE_AUTH: 'sql',
    CUTOVER_SOURCE_USER: MARK,
  };
  assert.equal(problem(login), 'environment-incomplete');
  assert.equal(
    problem({ ...login, CUTOVER_SOURCE_PASSWORD: MARK, CUTOVER_SOURCE_PORT: MARK }),
    'environment-invalid',
  );
  assert.equal(problem({ ...login, CUTOVER_SOURCE_PASSWORD: MARK }).encrypt, true);
});

test('the local folder must be outside a repository and hold no earlier result', async () => {
  const repository = newFolder();
  mkdirSync(join(repository, '.git'), { recursive: true });
  const inside = await runCommand(fakeQuery(), { directory: join(repository, 'out') });
  assert.match(inside.err, /^local-dir-in-repository: /);
  const first = await runCommand(fakeQuery());
  const second = await runCommand(fakeQuery(), { directory: first.directory });
  assert.match(second.err, /^local-dir-has-results: /);
});

test('NextMain: the known structure is in the report, the full structure only in the local file', async () => {
  const catalog = [
    catalogRow('USER_SET', 'CO_CODE', 'varchar', 2, { inPrimaryKey: 1 }),
    catalogRow('USER_SET', `${MARK}_NEW`),
    catalogRow('MENU_DATA', 'SM_NAME', `${MARK}_TYPE`, 40),
    catalogRow(`${MARK}_TABLE`, 'X'),
  ];
  const { out, directory, code, err } = await runCommand(fakeQuery({ catalog }));
  assert.equal(code, 0, err);
  assert.ok(!out.includes(MARK));
  const report = JSON.parse(out);
  assert.equal(report.database, 'main');
  assert.equal(report.tables.USER_SET.schema.CO_CODE.primaryKey, true);
  assert.equal(report.tables.MENU_DATA.schema.SM_NAME.type, 'other');
  assert.ok(report.missingTables.includes('TILE_DATA'));
  const captured = JSON.parse(
    readFileSync(join(directory, 'LOCAL-ONLY-nextmain-schema.json'), 'utf8'),
  );
  assert.ok(captured.tables.USER_SET[`${MARK}_NEW`]);
  assert.ok(captured.tables[`${MARK}_TABLE`]);
});

test('rounding counts allow for what a double can hold', () => {
  // The same comparison as the SQL, evaluated on doubles.
  const changed = (x, d) => Math.abs(x - Number(x.toFixed(d))) > 1e-9 + Math.abs(x) * 1e-15;
  assert.match(sql.roundingCount('DR_AMT', 2), /> 1E-9 \+ ABS\(\[DR_AMT\]\) \* 1E-15/);
  assert.equal(changed(0.1 + 0.2, 2), false);
  assert.equal(changed(98765432.1 + 0.02, 2), false);
  assert.equal(changed(1234.565, 2), true);
  assert.equal(changed(98765432.105, 2), true);
  assert.equal(changed(10.125, 3), false);
});

test('the Windows bridge protocol: rows, NULL, errors, a lost process', async () => {
  const b64 = (text) => `=${Buffer.from(text).toString('base64')}`;
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  const statements = [];
  child.stdin.setEncoding('utf8').on('data', (line) => {
    statements.push(Buffer.from(line.trim(), 'base64').toString());
    if (statements.length === 1)
      child.stdout.write(
        `C ${b64('n')} ${b64('co')}\r\nR ${b64('12')} -\r\nR ${b64('3')} =\r\nE\r\n`,
      );
    else if (statements.length === 2) child.stdout.write('X 208\n');
    else child.emit('close', 1);
  });
  child.stdout.write('E\n');
  child.stderr.write(MARK);
  const adapter = await openWindowsAdapter({ host: 'h' }, 'd', () => child);
  assert.deepEqual(await adapter.query('SELECT 1 AS n'), [
    { n: '12', co: null },
    { n: '3', co: '' },
  ]);
  assert.deepEqual(statements, ['SELECT 1 AS n']);
  await assert.rejects(
    adapter.query('SELECT 2'),
    /^InventoryError: query-failed: .* \[SQL error 208\]$/,
  );
  await assert.rejects(adapter.query('SELECT 3'), { code: 'query-failed' });
  await assert.rejects(adapter.query('SELECT 4'), { code: 'query-failed' });
});

test('the command line itself: refusals and a connection failure print one fixed line', () => {
  const script = fileURLToPath(new URL('../inventory.mjs', import.meta.url));
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [script, ...args], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, ...env },
    });
  const refused = run(['inventory', '--db=Next24', `--password=${MARK}`]);
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, '');
  assert.match(refused.stderr, /^argument-not-allowed: [^\n]*\n$/);
  assert.ok(!refused.stderr.includes(MARK));
  const failed = run(['inventory', '--db=Next24', `--local-dir=${newFolder()}`], {
    CUTOVER_SOURCE_AUTH: 'sql',
    CUTOVER_SOURCE_HOST: '127.0.0.1',
    CUTOVER_SOURCE_PORT: '1',
    CUTOVER_SOURCE_USER: MARK,
    CUTOVER_SOURCE_PASSWORD: MARK,
  });
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /^connection-failed: [^\n]*\n$/);
  assert.ok(!failed.stderr.includes(MARK));
});
