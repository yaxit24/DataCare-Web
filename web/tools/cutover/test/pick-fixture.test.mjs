import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openExtract } from '../transform.mjs';
import { writeExtraction } from './extraction.mjs';
import { pickFixture } from './pick-fixture.mjs';

const t = 'varchar';
const TABLES = {
  AC_MAST: {
    columns: { AC_CODE: t, AC_NAME: t, AC_MOBILE: t, BR_DATE: 'datetime' },
    rows: [
      ['00001', 'CASH ON HAND', '', null],
      ['000926', 'Ramesh Shah', '9800000000', '1980-01-01T00:00:00'],
      ['000927', 'Not Picked', '9811111111', null],
    ],
  },
  LOGIN_MAST: {
    columns: { LOGIN_NAME: t, LOGIN_PWD: t },
    rows: [['Anil', null]],
    secret: ['LOGIN_PWD'],
  },
  SL_DATA: {
    columns: {
      CO_YEAR: t,
      CO_BOOK: t,
      VCH_NO: t,
      AC_CODE: t,
      AC_NAME: t,
      MAIN_USER: t,
      VCH_DESC: t,
    },
    rows: [
      ['2023-2024', '026', '00001', '000926', 'Ramesh Shah', 'ANIL', 'for ramesh shah, 9800'],
      ['2023-2024', '026', '00002', '000927', 'Not Picked', 'ANIL', ''],
      ['2022-2023', '026', '00001', '000926', 'Ramesh Shah', 'ANIL', ''],
    ],
  },
  BAR_DETL: {
    columns: { CO_YEAR: t, CO_BOOK: t, VCH_NO: t, TAG_NO: t },
    rows: [
      ['2023-2024', '000', '00009', 'GR00001'],
      ['2023-2024', '000', '00009', 'GR00002'],
    ],
  },
};

const picked = (picks) => {
  const folder = mkdtempSync(join(tmpdir(), 'pick-'));
  try {
    writeExtraction(folder, TABLES);
    return pickFixture(openExtract(folder), picks, new Set(['00001']));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

test('takes the named bills and tags with their party, and nobody can be recognised', () => {
  const { tables, text } = picked({
    year: '2023-2024',
    vouchers: ['026/00001'],
    tags: ['GR00001'],
  });
  assert.deepEqual(tables.SL_DATA.rows, [
    ['2023-2024', '026', '00001', '000926', 'PARTY 1', 'USER 2', 'FOR PARTY 1, 9800'],
  ]);
  assert.deepEqual(tables.BAR_DETL.rows, [['2023-2024', '000', '00009', 'GR00001']]);
  assert.deepEqual(tables.AC_MAST.rows, [
    ['00001', 'CASH ON HAND', '', null],
    ['000926', 'PARTY 1', '', null],
  ]);
  assert.deepEqual(tables.LOGIN_MAST, {
    columns: { LOGIN_NAME: t, LOGIN_PWD: t },
    rows: [['USER 2', null]],
    secret: ['LOGIN_PWD'],
  });
  assert.doesNotMatch(JSON.stringify(tables), /ramesh|shah|anil|98000/i);
  // What a person still has to read: a note can hold anything.
  assert.deepEqual([...text['SL_DATA.VCH_DESC']], ['FOR PARTY 1, 9800']);
});

test('a bill that is not there is an error, not an empty shop', () => {
  assert.throws(
    () => picked({ year: '2023-2024', vouchers: ['026/00001', '041/00003'] }),
    /041\/00003/,
  );
});
