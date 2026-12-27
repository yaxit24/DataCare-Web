import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { compareCarry, main } from '../carry.mjs';
import { FIGURES, FIGURES_FILE, FIGURES_KIND } from '../figures.mjs';

const row = (key, ...values) => [JSON.stringify(key), JSON.stringify(values)];
const figures = (rows) => ({
  kind: FIGURES_KIND,
  coCode: '01',
  figures: { ...Object.fromEntries(Object.keys(FIGURES).map((name) => [name, []])), ...rows },
  vouchers: {},
});
const old = (account, metal, sign, dr, cr, fine) =>
  row(['00', '2023-2024', account, metal, sign], '1', dr, cr, fine);
const previous = () =>
  figures({
    accountGroups: [
      row(['P01', '1'], '1'),
      row(['P02', '2'], '1'),
      row(['SALES', '3'], '1'),
      row(['ZERO', '1'], '1'),
    ],
    ledgerPerAccount: [
      // P01 owes 600.25 and is owed 10.345 g of gold less 2 g, and 100 g of silver.
      old('P01', 'G', '+', '1000.5000', '0.0000', '10.3450'),
      old('P01', 'G', '-', '0.0000', '400.2500', '2.0000'),
      old('P01', 'S', '-', '0.0000', '0.0000', '100.0000'),
      old('P02', '', '', '0.0000', '75.0000', '0.0000'),
      old('ZERO', '', '', '5.0000', '5.0000', '0.0000'),
      old('SALES', '', '', '0.0000', '900.0000', '0.0000'),
    ],
    stockPerItem: [
      row(['00', '2023-2024', 'GR', 'A', 'N'], '4', '3', '20.5000', '20.1250', '18.0000'),
      row(['00', '2023-2024', 'GR', 'B', 'N'], '1', '1', '2.0000', '2.0000', '1.8000'),
      row(['00', '2023-2024', 'GR', 'A', 'Y'], '1', '1', '5.0000', '5.0000', '4.6000'),
      row(['00', '2023-2024', 'OUT', '', 'N'], '2', '0.0000', '0.0000', '0.0000', '0.0000'),
    ],
    tagsInStock: [row(['00', 'GR00001', 'GR', '100404000001.0000'], '1', '1', '5', '5', '4.6')],
  });
const live = () =>
  figures({
    openingBalances: [
      row(['00', '2024-2025', 'P01', 'D', 'C', 'D'], '1', '600.2500', '8.3450', '100.0000'),
      row(['00', '2024-2025', 'P02', 'C', 'D', 'D'], '1', '75.0000', '0.0000', '0.0000'),
    ],
    openingStock: [row(['00', '2024-2025', 'GR'], '1', '4.0000', '22.5000', '22.1250')],
    tagsSeen: [
      row(['00', 'GR00001', '100404000001.0000'], '2'),
      row(['00', 'NEW', '100404000002.0000'], '1'),
    ],
  });

test('a year that began with what the last one ended with is equal', () => {
  const { report, local } = compareCarry(previous(), live());
  assert.deepEqual(report, {
    kind: 'datacare.cutover-carry/1',
    equal: true,
    balances: { closing: 2, opening: 2, different: 0, notCarried: 1, withoutAccount: 0 },
    items: { closing: 1, opening: 1, different: 0 },
    tags: { closing: 1, different: 0 },
  });
  assert.deepEqual(local, { balances: [], withoutAccount: [], items: [], tags: [] });
});

test('names a paisa, a milligram, a tag, a party left out and a code without an account', () => {
  const [before, now] = [previous(), live()];
  before.figures.ledgerPerAccount.push(old('GHOST', '', '', '12.0000', '0.0000', '0.0000'));
  now.figures.openingBalances[0] = row(
    ['00', '2024-2025', 'P01', 'D', 'C', 'D'],
    ...['1', '600.2600', '8.3450', '100.0000'],
  );
  now.figures.openingBalances.pop();
  now.figures.openingStock = [row(['00', '2024-2025', 'GR'], '1', '4.0000', '22.5000', '22.1260')];
  now.figures.tagsSeen.shift();
  const { report, local } = compareCarry(before, now);
  assert.equal(report.equal, false);
  assert.deepEqual(report.balances, {
    ...{ closing: 2, opening: 1, different: 2, notCarried: 1, withoutAccount: 1 },
  });
  assert.equal(report.items.different, 1);
  assert.equal(report.tags.different, 1);
  assert.deepEqual(local.balances, [
    {
      key: ['00', 'P01'],
      closing: ['-600.25', '8.345', '-100'],
      opening: ['-600.26', '8.345', '-100'],
    },
    { key: ['00', 'P02'], closing: ['75', '0', '0'], opening: null },
  ]);
  assert.deepEqual(local.withoutAccount, [{ key: ['00', 'GHOST'], closing: ['-12', '0', '0'] }]);
  assert.deepEqual(local.tags, [['00', 'GR00001', '100404000001.0000']]);
});

test('refuses the years the wrong way round, two years in one folder and another company', () => {
  assert.throws(() => compareCarry(live(), previous()), /years-not-in-order/);
  const two = live();
  two.figures.openingBalances.push(
    row(['00', '2025-2026', 'P02', 'C', 'D', 'D'], '1', '1', '0', '0'),
  );
  assert.throws(() => compareCarry(previous(), two), /more-than-one-year/);
  assert.throws(() => compareCarry(previous(), { ...live(), coCode: '02' }), /other-company/);
  const old = live();
  delete old.figures.tagsSeen;
  assert.throws(() => compareCarry(previous(), old), /figures-not-complete/);
});

const folder = mkdtempSync(join(tmpdir(), 'cutover-carry-'));
after(() => rmSync(folder, { recursive: true, force: true }));
test('the command prints totals only; names stay in the local folder', () => {
  const put = (content) => {
    const at = mkdtempSync(join(folder, 'f-'));
    writeFileSync(join(at, FIGURES_FILE), JSON.stringify(content));
    return at;
  };
  const now = live();
  now.figures.openingBalances.pop();
  const said = [];
  const io = { out: (text) => said.push(text), err: (text) => said.push(text) };
  const result = join(folder, 'result');
  const run = (content, to) =>
    main(
      ['carry', `--previous=${put(previous())}`, `--live=${put(content)}`, `--local-dir=${to}`],
      io,
    );
  assert.equal(run(now, result), 2);
  assert.doesNotMatch(said.join(''), /P02/);
  assert.match(readFileSync(join(result, 'LOCAL-ONLY-carry.json'), 'utf8'), /P02/);
  assert.equal(run(live(), join(folder, 'equal')), 0);
  assert.equal(main(['carry', '--live=x'], io), 1);
  assert.equal(existsSync(join(folder, 'none')), false);
});
