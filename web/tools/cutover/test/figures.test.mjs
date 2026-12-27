import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { compareFigure, parseArguments as compareArguments } from '../compare.mjs';
import {
  desktopSql,
  FIGURES,
  FIGURES_FILE,
  main,
  parseArguments,
  voucherFigures,
  webSql,
} from '../figures.mjs';
import { assertReadOnly } from '../inventory-queries.mjs';
import { loadKnowledge } from '../inventory.mjs';

const knowledge = loadKnowledge();
const folder = mkdtempSync(join(tmpdir(), 'cutover-figures-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const all = { ...FIGURES, ...voucherFigures(knowledge) };
const columnsOf = (table) => new Set(knowledge.columns.get(table).values());

test('every figure is one read-only SELECT of the company, with the same keys and values on both sides', () => {
  for (const figure of Object.values(all)) {
    const desktop = desktopSql(figure, knowledge.web, columnsOf(figure.table), '01');
    const web = webSql(figure, knowledge.web);
    assertReadOnly(desktop);
    assert.match(desktop, /WHERE \[CO_CODE\] = '01'/);
    assert.match(web, /WHERE "CO_CODE" = \$1/);
    const names = (text) => text.match(/ AS [kv]\d+/g);
    assert.deepEqual(names(desktop), names(web));
  }
  assert.throws(
    () => desktopSql(FIGURES.ledgerPerDay, knowledge.web, new Set(), "1'"),
    /company-code-invalid/,
  );
});

test('a value is rounded to the decimals of its web column before it is added', () => {
  const text = desktopSql(FIGURES.taxPerMonth, knowledge.web, columnsOf('TAX_DATA'), '01');
  assert.match(text, /SUM\(ROUND\(CAST\(COALESCE\(\[NET_AMT\], 0\) AS decimal\(38,10\)\), 2\)\)/);
  assert.match(text, /SUM\(ROUND\(CAST\(COALESCE\(\[TAX_AMT\], 0\) AS decimal\(38,10\)\), 3\)\)/);
});

test('a column an old desktop does not have reads as empty and is not grouped by', () => {
  const columns = columnsOf('BAR_DETL');
  columns.delete('TAG_TYPE');
  columns.delete('ITM_MRP');
  const text = desktopSql(FIGURES.tagDetails, knowledge.web, columns, '01');
  assert.doesNotMatch(text, /TAG_TYPE|ITM_MRP/);
  assert.match(text, /'' AS k3/);
  assert.doesNotMatch(text.split('GROUP BY')[1], /''\s*(,|$)/);
});

test('differences are counted both ways and named for the local file', () => {
  const row = (key, ...values) => [JSON.stringify([key]), JSON.stringify(values)];
  const { totals, examples } = compareFigure(
    [row('A', '1', '5.0000'), row('B', '1', '2.0000')],
    [row('A', '1', '5.0100'), row('C', '1', '0.0000')],
  );
  assert.deepEqual(totals, { desktop: 2, web: 2, different: 3 });
  assert.deepEqual(examples[0], {
    ...{ key: ['A'], desktop: ['1', '5.0000'], web: ['1', '5.0100'] },
  });
  assert.equal(examples[2].desktop, null);
  assert.throws(() => compareFigure([row('A', '1'), row('A', '2')], []), /figures-not-complete/);
});

test('the command prints counts only and keeps codes and amounts in the local file', async () => {
  const catalog = [...knowledge.columns]
    .filter(([table]) => knowledge.entries.get(table).sourceDatabase === 'year')
    .flatMap(([tableName, columns]) =>
      [...columns.values()].map((columnName) => ({
        ...{ schemaName: 'dbo', tableName, columnName, typeName: 'float', maxLength: 8 },
        ...{ numericPrecision: 53, numericScale: 0, isNullable: 1, isIdentity: 0, hasDefault: 0 },
        inPrimaryKey: 0,
      })),
    );
  const adapter = {
    query: async (text, onRow) => {
      if (/sys\.columns/.test(text)) return catalog;
      if (/\[AC_DATA\]/.test(text)) onRow({ k0: '01', k1: 'SECRETCODE', v0: '1', v1: '77.0000' });
      return [];
    },
    close: async () => {},
  };
  const said = [];
  const io = { out: (t) => said.push(t), err: (t) => said.push(t), open: async () => adapter };
  const status = await main(
    ['figures', '--db=Next24', '--co=01', `--local-dir=${folder}`],
    { CUTOVER_SOURCE_HOST: 'h' },
    { ...io, platform: 'win32' },
  );
  assert.equal(status, 0, said.join(''));
  assert.doesNotMatch(said.join(''), /SECRETCODE|77/);
  const kept = JSON.parse(readFileSync(join(folder, FIGURES_FILE), 'utf8'));
  assert.deepEqual(kept.figures.ledgerPerDay, [['["01","SECRETCODE"]', '["1","77.0000"]']]);
  assert.deepEqual(kept.figures.ordersOpen, []);
});

test('arguments', () => {
  assert.throws(() => parseArguments(['figures', '--db=Next24', '--co=01']), /local-dir-missing/);
  assert.throws(() => compareArguments(['compare', '--tenant=trial-a']), /compare-usage/);
  assert.throws(() => compareArguments(['compare', '--password=x']), /argument-not-allowed/);
});
