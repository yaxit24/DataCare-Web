import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { main } from '../check.mjs';
import { toNumeric } from '../decimal.mjs';
import { loadKnowledge } from '../inventory.mjs';
import { InventoryError } from '../safe-output.mjs';
import { convertValue, openExtract, prepare } from '../transform.mjs';

const MARK = 'ZZMARKER';
const knowledge = loadKnowledge();
const folder = mkdtempSync(join(tmpdir(), 'cutover-transform-'));
after(() => rmSync(folder, { recursive: true, force: true }));
let number = 0;

/** Writes a folder as the extractor does. `tables` = { NAME: { columns: { X: 'varchar' }, rows: [[...]] } }. */
function extraction(tables, { complete = true } = {}) {
  const directory = mkdtempSync(join(folder, `x${(number += 1)}-`));
  const extracted = {};
  for (const [table, { columns, rows, secret = [] }] of Object.entries(tables)) {
    const text = rows.map((row) => `${JSON.stringify(row)}\n`).join('');
    const file = `${table}.00001.ndjson.gz`;
    writeFileSync(join(directory, file), gzipSync(text));
    extracted[table] = {
      source: 'year',
      rows: rows.length,
      columns: Object.entries(columns).map(([name, type]) => ({
        name,
        type,
        ...(secret.includes(name) ? { secret: true } : {}),
      })),
      chunks: [
        { file, rows: rows.length, sha256: createHash('sha256').update(text).digest('hex') },
      ],
    };
  }
  if (complete)
    writeFileSync(
      join(directory, 'extract.json'),
      JSON.stringify({ kind: 'datacare.cutover-extract/1', complete, coCode: '01', extracted }),
    );
  return directory;
}
const check = (tables, options) => prepare(openExtract(extraction(tables)), knowledge, options);

const PARTY = {
  columns: {
    CO_CODE: 'varchar',
    AC_CODE: 'varchar',
    LCS_NO: 'varchar',
    AC_WITH_MEMB_COM: 'varchar',
    AC_SHARE_HOLDER_COM: 'varchar',
    BR_DATE: 'date',
  },
  rows: [['01', 'A01 ', '', 'N', 'N', '1980-12-25']],
};
const LEDGER_COLUMNS = {
  LEDR_KEY: 'varchar',
  CO_CODE: 'varchar',
  AC_CODE: 'varchar',
  DR_AMT: 'float',
  FINE_WT: 'float',
  VCH_DATE: 'date',
  IT_DESC: 'varchar',
};
const ledger = (...rows) => ({ columns: LEDGER_COLUMNS, rows });
const leg = (key, account, amount, weight = '0.0000000000000000e+000', text = 'x') => [
  ...[key, '01', account, amount, weight, '2024-04-01', text],
];

test('a float becomes the decimal the desktop shows, without passing through a number', () => {
  const of = (text, scale) => toNumeric(text, scale);
  assert.equal(of('1.0049999999999999e+000', 2).text, '1.01'); // 1.005 typed on the desktop
  assert.equal(of('-1.0049999999999999e+000', 2).text, '-1.01');
  assert.equal(of('1.2345678901234501e+007', 2).text, '12345678.90');
  assert.equal(of('9.8765432109999999e+012', 2).text, '9876543211000.00');
  assert.equal(of('0.0000000000000000e+000', 3).text, '0.000');
  assert.equal(of('1.0000000000000001e-001', 2).text, '0.10');
  assert.equal(of('5.0000000000000000e+000', null).text, '5');
  assert.equal(of('12.50', null).text, '12.5');
  // Noise is not a change; a third decimal is.
  assert.equal(of('1.0000000000000001e-001', 2).changed, false);
  assert.equal(of('1.2345678909999999e+007', 2).changed, false);
  assert.deepEqual(of('1.2340000000000000e+001', 2), { text: '12.34', changed: false, effect: 0n });
  assert.deepEqual(of('1.2344999999999999e+001', 2), {
    text: '12.35',
    changed: true,
    effect: 50000000n,
  });
  for (const bad of ['', 'abc', '1,5', 'NaN', '1e999'])
    assert.throws(() => of(bad, 2), { code: 'value-not-readable' });
});

test('dates keep the day and the clock of the shop, in the text the web screens read', () => {
  const as = (table, column, type, value) =>
    convertValue(value, { table, column, type, target: knowledge.web[table].columns[column] });
  assert.equal(as('AC_DATA', 'VCH_DATE', 'date', '2024-04-01').text, '2024-04-01');
  assert.equal(
    as('SL_DATA', 'VCH_TIME', 'datetime', '2024-04-01T10:05:09.123').text,
    '2024-04-01 10:05:09.123',
  );
  assert.equal(as('AC_MAST', 'BR_DATE', 'date', '1980-12-25').text, '25/12/1980');
  assert.equal(as('YEAR_MAST', 'OP_DATE', 'datetime', '2024-04-01T00:00:00').text, '2024-04-01');
  assert.equal(as('SL_ORD_DATA', 'DEL_DATE', 'date', '2024-06-30').text, '2024-06-30');
  assert.deepEqual(as('AC_DATA', 'VCH_DATE', 'date', '1900-01-01').problems, ['firstOf1900']);
  const zoned = { type: 'DateTime', native: 'Timestamptz' };
  const at = { table: 'X', column: 'Y', type: 'datetime', target: zoned };
  assert.equal(convertValue('2024-04-01T10:05:09', at).text, '2024-04-01 10:05:09+05:30');
  const day = { ...at, target: { type: 'DateTime', native: 'Date' } };
  assert.deepEqual(convertValue('2024-04-01T10:05:09', day).problems, ['timeLost']);
  assert.throws(() => convertValue('01/04/2024', day), { code: 'value-not-readable' });
});

test('a code in a voucher is written the way its master spells it, other text stays as it is', () => {
  const result = check({
    AC_MAST: PARTY,
    AC_DATA: ledger(leg('1 ', 'a01', '5.0000000000000000e+000', undefined, ' Cash  ')),
  });
  assert.equal(result.report.ready, true, JSON.stringify(result.report));
  const [row] = result.rows('AC_DATA');
  assert.deepEqual(
    [row.LEDR_KEY, row.AC_CODE, row.DR_AMT, row.FINE_WT, row.IT_DESC],
    ['1', 'A01', '5.00', '0.000', ' Cash  '],
  );
  assert.deepEqual([...result.rows('AC_MAST')][0].AC_CODE, 'A01');
  assert.deepEqual(result.report.findings.AC_DATA.respelled, { AC_CODE: 1 });
  assert.deepEqual(result.report.findings.AC_DATA.trimmed, { LEDR_KEY: 1 });
});

test('NULL, blank and zero stay three things', () => {
  const result = check({
    AC_DATA: ledger(leg('1', null, null, null, ''), leg('2', '', '0', '0', null)),
  });
  const [first, second] = result.rows('AC_DATA');
  assert.deepEqual([first.AC_CODE, first.DR_AMT, first.IT_DESC], [null, null, '']);
  assert.deepEqual([second.AC_CODE, second.DR_AMT, second.IT_DESC], ['', '0.00', null]);
});

test('a value with more decimals stops the run, and its effect is told per account on this machine only', () => {
  const tables = {
    AC_DATA: ledger(
      leg('1', MARK, '1.2344999999999999e+001'),
      leg('2', MARK, '1.0010000000000000e+000'),
      leg('3', 'B', '7.0000000000000000e+000'),
    ),
  };
  const refused = check(tables);
  assert.deepEqual(refused.report.stops, ['rounded']);
  assert.deepEqual(refused.report.findings.AC_DATA.rounded, {
    DR_AMT: { rows: 2, netMillionths: 4000, largestMillionths: 5000 },
  });
  assert.deepEqual(refused.local, { AC_DATA: { [MARK]: { DR_AMT: '0.004' } } });
  assert.throws(() => [...refused.rows('AC_DATA')], InventoryError);
  const accepted = check(tables, { acceptRounding: true });
  assert.equal(accepted.report.ready, true);
  assert.deepEqual(
    [...accepted.rows('AC_DATA')].map((r) => r.DR_AMT),
    ['12.35', '1.00', '7.00'],
  );
});

test('whatever the web cannot hold as it is stops the run', () => {
  const stops = (rows) => check({ AC_DATA: ledger(...rows) }).report.stops;
  const key = 'K'.repeat(400);
  assert.deepEqual(stops([leg(key, 'A', '1')]), ['tooLong']);
  assert.deepEqual(stops([leg('1', 'A', '1.0000000000000000e+020')]), ['tooLarge']);
  assert.deepEqual(stops([leg('1', 'A', '1', '0', 'a\0b')]), ['zeroByte']);
  assert.deepEqual(stops([leg('k1', 'A', '1'), leg('K1 ', 'A', '1')]), ['duplicateKeys']);
  const noCode = { ...PARTY, rows: [[...PARTY.rows[0].slice(0, 2), null, 'N', 'N', null]] };
  assert.deepEqual(check({ AC_MAST: noCode }).report.findings.AC_MAST.missing, { LCS_NO: 1 });
});

test('a filled column without a home on the web stops the run, an empty one does not', () => {
  const table = (value) => ({
    GROUP_MAST: {
      columns: { CO_CODE: 'varchar', GR_CODE: 'varchar', ADD_TOUCH: 'float' },
      rows: [['01', 'G', value]],
    },
  });
  const filled = check(table('2.0000000000000000e+000')).report;
  assert.deepEqual(
    [filled.stops, filled.findings.GROUP_MAST.noWebHome],
    [['noWebHome'], { ADD_TOUCH: 1 }],
  );
  assert.equal(check(table('0.0000000000000000e+000')).report.ready, true);
  assert.equal(check(table(null)).report.ready, true);
});

test('a desktop column the web does without is counted, and only with the value that says nothing', () => {
  const table = (reset, flag) => ({
    CO_MAST: {
      columns: { CO_CODE: 'varchar', CO_NAME: 'varchar', RTGS_TYPE: 'varchar' },
      rows: [['01', 'Shop', reset]],
    },
    BAR_DATA: { columns: { CO_CODE: 'varchar', RE_TRFR: 'varchar' }, rows: [['01', flag]] },
  });
  const plain = check(table('N', 'Y')).report;
  assert.equal(plain.ready, true, JSON.stringify(plain));
  assert.deepEqual(plain.findings.CO_MAST.leftOut, { RTGS_TYPE: 1 });
  assert.deepEqual(plain.findings.BAR_DATA.leftOut, { RE_TRFR: 1 });
  // This shop's desktop would empty the company at the next login: nobody should carry that over unseen.
  assert.deepEqual(check(table('Y', 'N')).report.findings.CO_MAST.noWebHome, { RTGS_TYPE: 1 });
});

test('a password column is not handed over at all', () => {
  const result = check({
    CO_MAST: {
      columns: { CO_CODE: 'varchar', CO_NAME: 'varchar', URL_PWD: 'varchar' },
      rows: [['01', 'Shop', null]],
      secret: ['URL_PWD'],
    },
  });
  assert.deepEqual(result.columns('CO_MAST'), ['CO_CODE', 'CO_NAME']);
  assert.deepEqual([...result.rows('CO_MAST')], [{ CO_CODE: '01', CO_NAME: 'Shop' }]);
});

test('the command prints totals only and refuses an unfinished or changed folder', () => {
  const run = (directory, ...more) => {
    const printed = { out: '', err: '' };
    const code = main(['check', `--from=${directory}`, ...more], {
      out: (text) => (printed.out += text),
      err: (text) => (printed.err += text),
    });
    assert.ok(!`${printed.out}${printed.err}`.includes(MARK));
    return { code, ...printed };
  };
  const tables = { AC_DATA: ledger(leg('1', MARK, '1.2344999999999999e+001', undefined, MARK)) };
  const directory = extraction(tables);
  assert.equal(run(directory).code, 2);
  assert.match(readFileSync(join(directory, 'LOCAL-ONLY-rounding.json'), 'utf8'), new RegExp(MARK));
  const accepted = run(directory, '--accept-rounding');
  assert.deepEqual([accepted.code, JSON.parse(accepted.out).rows], [0, 1]);

  const unfinished = extraction(tables, { complete: false });
  assert.match(run(unfinished).err, /^extract-not-complete: /);
  assert.ok(!existsSync(join(unfinished, 'LOCAL-ONLY-rounding.json')));
  writeFileSync(join(directory, 'AC_DATA.00001.ndjson.gz'), gzipSync('["1"]\n'));
  assert.match(run(directory).err, /^extract-damaged: .*\[table AC_DATA\]/);
  assert.match(run(directory, `--x=${MARK}`).err, /^argument-not-allowed: /);
});
