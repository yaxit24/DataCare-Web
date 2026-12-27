import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { exactText, main, parseArguments } from '../extract.mjs';
import * as sql from '../inventory-queries.mjs';
import { InventoryError } from '../safe-output.mjs';
import { openWindowsAdapter } from '../sql-adapters.mjs';

const MARK = 'ZZMARKER';
const folder = mkdtempSync(join(tmpdir(), 'cutover-extract-'));
after(() => rmSync(folder, { recursive: true, force: true }));
let folderNumber = 0;

const column = (tableName, columnName, typeName = 'varchar', maxLength = 10) => ({
  ...{ schemaName: 'dbo', tableName, columnName, typeName, maxLength },
  ...{ numericPrecision: 0, numericScale: 0, isNullable: 1, isIdentity: 0, hasDefault: 0 },
  inPrimaryKey: 0,
});
const MAIN = [
  column('USER_SET', 'CO_CODE'),
  column('CO_MAST', 'CO_CODE'),
  column('CO_MAST', 'CO_NAME'),
  column('CO_MAST', 'URL_PWD'),
  column('LOGIN_MAST', 'CO_CODE'),
  column('LOGIN_MAST', 'LOGIN_NAME'),
  column('LOGIN_MAST', 'LOGIN_PWD'),
  column('LOGIN_MAST', 'PC_W', 'int', 4),
];
const YEAR = [
  column('AC_DATA', 'CO_CODE'),
  column('AC_DATA', 'VCH_DATE', 'date', 3),
  column('AC_DATA', 'DR_AMT', 'float', 8),
  column('AC_DATA', 'BOOK_NAME'),
  // The same table is in both databases; the main one counts.
  column('CO_MAST', 'CO_CODE'),
  column('KR_DATA', 'CO_CODE'),
  column('STATE_MAST', 'STATE_NAME'),
];
const LEDGER = [
  ['01', '2024-04-01', '1.0000000000000001e+000', 'SALES  '],
  ['01', '1900-01-01', '1.2345678901234501e+007', ''],
  ['01', null, null, `${MARK} "quoted" \n गहना`],
];

/** A fake database: `rows` answers the reading of a table, `count` overrides a COUNT by a part of its text. */
function database(catalog, rows, { counts = {}, seen = [], collation = 1, later = {} } = {}) {
  const read = new Set();
  return {
    seen,
    close: async () => {},
    async query(text, onRow) {
      seen.push(text);
      if (text === sql.SERVER_SQL) return [{ expectedCollation: collation }];
      if (text === sql.CATALOG_SQL) return catalog;
      if (text === sql.TABLE_ROWS_SQL)
        return [{ schemaName: 'dbo', tableName: `BAK_${MARK}`, n: '3' }];
      const table = text.match(/FROM \[dbo\]\.\[(\w+)\]/)[1];
      if (onRow) {
        read.add(table);
        for (const row of rows[table] ?? [])
          onRow(Object.fromEntries(row.map((value, i) => [`c${i}`, value])));
        return [];
      }
      const special = Object.entries(counts).find(([part]) => text.includes(part));
      if (special) return [{ n: special[1] }];
      if (/IS NULL OR|CASE WHEN/.test(text)) return [{ n: '0' }];
      return [
        { n: String((rows[table] ?? []).length + (read.has(table) ? (later[table] ?? 0) : 0)) },
      ];
    },
  };
}
const mainRows = {
  CO_MAST: [['01', `${MARK} JEWELLERS`, null]],
  LOGIN_MAST: [['01', MARK, null, '800']],
};

async function run({ year = {}, mainOptions = {}, yearCatalog = YEAR, rows = {}, args = [] } = {}) {
  const databases = {
    NextMain: database(MAIN, { ...mainRows, ...mainOptions.rows }, mainOptions),
    Next24: database(yearCatalog, { AC_DATA: LEDGER, STATE_MAST: [['GUJARAT']], ...rows }, year),
  };
  const directory = join(folder, `run-${(folderNumber += 1)}`);
  const printed = { out: '', err: '' };
  const code = await main(
    ['extract', '--db=Next24', '--main=NextMain', '--co=01', `--local-dir=${directory}`, ...args],
    { CUTOVER_SOURCE_HOST: MARK },
    {
      platform: 'win32',
      open: async (_connection, name) => databases[name],
      out: (text) => (printed.out += text),
      err: (text) => (printed.err += text),
    },
  );
  assert.ok(!`${printed.out}${printed.err}`.includes(MARK), 'nothing of a row is printed');
  return { code, directory, databases, ...printed };
}

test('the company is written exactly, with checksums, and only totals are printed', async () => {
  const { code, out, err, directory, databases } = await run();
  assert.equal(code, 0, err);
  const index = JSON.parse(readFileSync(join(directory, 'extract.json'), 'utf8'));
  const ledger = index.extracted.AC_DATA;
  assert.deepEqual([ledger.source, ledger.rows, ledger.chunks.length], ['year', 3, 1]);
  const text = gunzipSync(readFileSync(join(directory, ledger.chunks[0].file))).toString('utf8');
  assert.deepEqual(
    text
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line)),
    LEDGER,
  );
  assert.equal(ledger.chunks[0].sha256, createHash('sha256').update(text).digest('hex'));
  const report = JSON.parse(out);
  assert.equal(report.complete, true);
  // AC_DATA 3, STATE_MAST 1, CO_MAST 1, LOGIN_MAST 1.
  assert.deepEqual([report.tables, report.rows], [4, 6]);
  assert.equal(report.unknownTablesWithRows, 2, 'one in each database');
  assert.ok(
    report.absentTables.includes('SL_DATA'),
    'a missing table is named, not taken as empty',
  );
  assert.equal(index.extracted.CO_MAST.source, 'main');
  assert.equal(index.extracted.USER_SET, undefined, 'a table the web builds itself is not read');
  assert.ok(databases.Next24.seen.every((q) => !/\[CO_MAST\]/.test(q)));
});

test('only this company is asked for, and no password leaves the server', async () => {
  const { databases, directory } = await run();
  const reads = [...databases.NextMain.seen, ...databases.Next24.seen].filter((q) =>
    / AS c0/.test(q),
  );
  assert.equal(reads.length, 4);
  for (const text of reads) {
    sql.assertReadOnly(text);
    if (!text.includes('[STATE_MAST]')) assert.match(text, /WHERE \[CO_CODE\] = '01'$/);
    assert.ok(!/\[(LOGIN_PWD|URL_PWD)\]/.test(text));
  }
  const { extracted } = JSON.parse(readFileSync(join(directory, 'extract.json'), 'utf8'));
  assert.equal(extracted.LOGIN_MAST.columns.find((c) => c.name === 'LOGIN_PWD').secret, true);
  assert.equal(
    extracted.LOGIN_MAST.columns.find((c) => c.name === 'PC_W'),
    undefined,
  );
});

test('each type is read as its exact text', () => {
  assert.equal(exactText('DR_AMT', 'float'), 'CONVERT(varchar(32), [DR_AMT], 3)');
  assert.equal(exactText('VCH_DATE', 'date'), 'CONVERT(char(10), [VCH_DATE], 23)');
  assert.equal(exactText('ADD_DATE', 'datetime'), 'CONVERT(varchar(27), [ADD_DATE], 126)');
  assert.equal(exactText('AC_NAME', 'varchar'), '[AC_NAME]');
  assert.match(exactText('PIC', 'image'), /varbinary\(max\)/);
  assert.throws(() => exactText('X', 'sql_variant'), InventoryError);
});

test('rows of another edition stop the run before a file is written, unless they are left out on purpose', async () => {
  const rows = { KR_DATA: [['01'], ['01']] };
  const refused = await run({ rows });
  assert.equal(refused.code, 2);
  assert.deepEqual(JSON.parse(refused.out).refused.mustBeEmptyRows, { KR_DATA: 2 });
  assert.deepEqual(readdirSync(refused.directory), []);
  const agreed = await run({ rows, args: ['--leave-out-other-editions'] });
  assert.equal(agreed.code, 0, agreed.err);
  assert.deepEqual(JSON.parse(agreed.out).leftOutTables, { KR_DATA: 2 });
  assert.ok(!readdirSync(agreed.directory).some((name) => name.startsWith('KR_DATA')));
});

test('a column we do not know stops the run when it holds something', async () => {
  const yearCatalog = [...YEAR, column('AC_DATA', 'NEW_COLUMN')];
  const filled = await run({ yearCatalog, year: { counts: { 'LEN([NEW_COLUMN])': '2' } } });
  assert.equal(filled.code, 2);
  assert.deepEqual(JSON.parse(filled.out).refused.unknownColumnRows, { AC_DATA: 2 });
  assert.equal((await run({ yearCatalog })).code, 0, 'an empty one is no loss');
});

test('rows without a company are counted in the report', async () => {
  const { out } = await run({ year: { counts: { 'IS NULL OR': '4' } } });
  assert.deepEqual(JSON.parse(out).noCompanyRows, { AC_DATA: 4 });
});

test('a table that changes while it is read, a wrong database or collation stop the run', async () => {
  const changed = await run({ year: { later: { AC_DATA: 1 } } });
  assert.equal(changed.code, 1);
  assert.match(changed.err, /^rows-changed-while-reading: .*\[table AC_DATA\]/);
  assert.ok(!readdirSync(changed.directory).includes('extract.json'), 'unfinished stays visible');
  assert.match((await run({ yearCatalog: MAIN })).err, /^not-a-year-database: /);
  assert.match((await run({ year: { collation: 0 } })).err, /^collation-not-expected: /);
  assert.match(
    (await run({ mainOptions: { rows: { CO_MAST: [] } } })).err,
    /^company-not-in-database: /,
  );
});

test('the arguments are checked and never repeated', () => {
  const base = ['extract', '--db=Next24', '--main=NextMain', '--co=01', '--local-dir=x'];
  assert.equal(parseArguments(base).leaveOutOtherEditions, false);
  const refuse = (args, code) =>
    assert.throws(
      () => parseArguments(args),
      (error) => error.code === code && !error.message.includes(MARK),
    );
  refuse([], 'extract-usage');
  refuse([...base, `--password=${MARK}`], 'argument-not-allowed');
  refuse(
    base.map((a) => (a.startsWith('--co') ? "--co=1'" : a)),
    'company-code-invalid',
  );
  refuse(
    base.map((a) => (a.startsWith('--main') ? '--main=master' : a)),
    'system-database',
  );
  refuse(base.slice(0, 4), 'local-dir-missing');
});

test('the Windows bridge hands rows over one by one and goes on after a refused row', async () => {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const cell = (text) => `=${Buffer.from(text).toString('base64')}`;
  child.stdin.on('data', () =>
    child.stdout.write(`C ${cell('c0')}\nR ${cell('a ')}\nR -\nR ${cell('')}\nE\n`),
  );
  child.stdout.write('E\n');
  const adapter = await openWindowsAdapter({ host: 'h' }, 'Next24', () => child);
  const rows = [];
  assert.deepEqual(await adapter.query('SELECT 1', (row) => rows.push(row.c0)), []);
  assert.deepEqual(rows, ['a ', null, '']);
  await assert.rejects(
    adapter.query('SELECT 1', () => {
      throw new InventoryError('unexpected');
    }),
    { code: 'unexpected' },
  );
  assert.equal((await adapter.query('SELECT 1')).length, 3, 'the next question is answered');
});
