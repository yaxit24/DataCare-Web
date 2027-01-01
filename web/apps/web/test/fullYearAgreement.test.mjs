import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Agreement,
  exact,
  looseMovement,
  milligrams,
  monthsOf,
  paisa,
  printedBills,
  printedRounding,
  shown,
  sum,
  wholeRupees,
} from './full-year-agreement.mjs';

/**
 * The arithmetic of the full-year comparison (full-year-agreement.mjs), and that the comparison can fail: one paisa or
 * one milligram more, a month that is missing, a named difference that is not there, two empty reports.
 */
const PERIODS = ['2026-04', '2026-05', 'year'];
const agreeing = () => ({
  '2026-04': { left: 10050, right: 10000, named: { returns: 50 } },
  '2026-05': { left: 20000, right: 20000, named: { returns: 0 } },
  year: { left: 30050, right: 30000, named: { returns: 50 } },
});
const compare = (figures, options) => {
  const a = new Agreement(PERIODS);
  a.compare('Sales', 'Sales Report', 'ledger', figures, options);
  return a.mismatches;
};

test('figures are read as whole paisa and milligrams, without floats', () => {
  assert.equal(paisa('1,23,456.78'), 12345678);
  assert.equal(paisa(0.1) + paisa(0.2), paisa(0.3));
  assert.equal(paisa(-4.5), -450);
  assert.equal(paisa('-0.00'), 0);
  assert.ok(Object.is(paisa('-0.00'), 0));
  assert.equal(paisa('-'), 0);
  assert.equal(paisa(null), 0);
  assert.equal(milligrams(3.217), 3217);
  assert.equal(exact('12', 0), 12);
  assert.throws(() => paisa(12.345), /more than 2 decimals/);
  assert.throws(() => paisa('abc'), /not a printed figure/);
  assert.throws(() => paisa('99999999999999999.00'), /too large/);
  assert.equal(shown(-5), '-0.05');
  assert.equal(shown(3217, 3), '3.217');
  assert.equal(shown(7, 0), '7');
  assert.equal(
    sum([{ a: 1 }, { a: 2 }], (r) => r.a),
    3,
  );
});

test('a half goes away from zero to the whole rupee', () => {
  assert.equal(wholeRupees(12349), 12300);
  assert.equal(wholeRupees(12350), 12400);
  assert.equal(wholeRupees(-12350), -12400);
  assert.ok(Object.is(wholeRupees(-20), 0));
});

test('the months run from the first day of the year to today', () => {
  assert.deepEqual(monthsOf('2026-04-01', '2026-04-05'), [
    { name: '2026-04', from: '2026-04-01', to: '2026-04-05' },
  ]);
  const all = monthsOf('2027-04-01', '2028-03-31');
  assert.equal(all.length, 12);
  assert.deepEqual(all[10], { name: '2028-02', from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(all[11], { name: '2028-03', from: '2028-03-01', to: '2028-03-31' });
});

test('reports that agree pass, with their difference named', () => {
  assert.deepEqual(compare(agreeing()), []);
});

test('a changed paisa fails and says which month, both figures and the difference', () => {
  const figures = agreeing();
  figures['2026-04'].left += 1;
  figures.year.left += 1;
  assert.deepEqual(compare(figures), [
    'Sales, 2026-04: Sales Report 100.51, ledger 100.00, returns 0.50: they differ by 0.01',
    'Sales, year: Sales Report 300.51, ledger 300.00, returns 0.50: they differ by 0.01',
  ]);
});

test('a changed milligram fails', () => {
  const figures = agreeing();
  figures['2026-05'].right -= 1;
  figures.year.right -= 1;
  assert.match(compare(figures, { places: 3, unit: 'g' })[0], /2026-05: .*differ by 0\.001 g/);
});

test('a missing month fails, and a month that only the year knows', () => {
  const missing = agreeing();
  delete missing['2026-05'];
  assert.deepEqual(compare(missing), ['Sales, 2026-05: no figure of Sales Report']);
  const left = agreeing();
  left['2026-05'] = { left: 10000, right: 10000, named: {} };
  assert.deepEqual(compare(left), [
    'Sales, year: Sales Report 300.50, but its months add up to 200.50',
    'Sales, year: ledger 300.00, but its months add up to 200.00',
  ]);
  const nothing = agreeing();
  nothing['2026-05'].right = NaN;
  assert.match(compare(nothing)[0], /2026-05: no figure of ledger/);
});

test('a named difference that has no figure, or is wrong, fails', () => {
  const figures = agreeing();
  figures['2026-04'].named.returns = undefined;
  assert.match(compare(figures)[0], /no figure for "returns"/);
  const wrong = agreeing();
  wrong['2026-04'].named.returns = 49;
  assert.match(compare(wrong)[0], /differ by 0\.01/);
});

test('two empty reports prove nothing', () => {
  const figures = agreeing();
  figures['2026-05'] = { left: 0, right: 0 };
  figures.year = { left: 10050, right: 10000, named: { returns: 50 } };
  assert.deepEqual(compare(figures), ['Sales, 2026-05: both reports are empty']);
  assert.deepEqual(compare(figures, { mayBeEmpty: true }), []);
});

test('every mismatch is kept, and the report lists them', () => {
  const a = new Agreement(PERIODS);
  const bad = agreeing();
  bad['2026-04'].left += 1;
  a.compare('One', 'A', 'B', agreeing());
  a.compare('Two', 'A', 'B', bad, { adds: false });
  a.compare('Three', 'A', 'B', bad, { adds: false });
  assert.equal(a.mismatches.length, 2);
  const lines = [];
  a.report((text) => lines.push(text));
  assert.match(lines[0], /^agree {2}One/);
  assert.match(lines[1], /^DIFFER {2}Two/);
  assert.equal(lines.filter((l) => l.includes('MISMATCH')).length, 2);
});

test('two lists must hold the same entries, each as often', () => {
  const a = new Agreement(PERIODS);
  a.sameEntries('Cash', 'Cash Bank', 'ledger', 'year', ['x', 'y'], ['y', 'x']);
  assert.deepEqual(a.mismatches, []);
  a.sameEntries('Cash', 'Cash Bank', 'ledger', 'year', ['x', 'x'], ['x']);
  assert.deepEqual(a.mismatches, ['Cash, year: x only in Cash Bank']);
  a.compare('Cash', 'Cash Bank', 'ledger', agreeing());
  assert.equal(a.results[0].ok, false);
});

test('a figure that is rounded on the whole period need not be the sum of the months', () => {
  const figures = agreeing();
  figures['2026-04'] = { left: 10051, right: 10000, named: { returns: 50, half: 1 }, once: 1 };
  assert.deepEqual(compare(figures), []);
  delete figures['2026-04'].once;
  assert.match(compare(figures).join(), /its months add up to 300.51/);
});

test('the bills of the Gst print are read from its cells, and another layout is refused', () => {
  const cells = ['SL1', '', '', '', '1,000.50', '', '', '', '15.01', '', '15.01', '1,030.52', ''];
  const html = (of) =>
    `<tbody><tr>${of.map((c) => `<td class="x">${c}</td>`).join('')}</tr></tbody>`;
  assert.deepEqual(printedBills(html(cells)), [
    { no: 'SL1', goods: 100050, total: 103052, igst: 0, cgst: 1501, sgst: 1501 },
  ]);
  assert.throws(() => printedBills(html(cells.slice(1))), /12 cells/);
  assert.throws(() => printedBills('<p>'), /no list of bills/);
});

test('1B is what a bill total has over its parts, on the other side for a purchase', () => {
  const bill = { itmAmt: '100.00', discAmt: 1, taxAmt: 2.97, rofAmt: 0, vchAmt: 102 };
  const a = { sales: [bill], purchases: [] };
  assert.equal(printedRounding(a), 3);
  const bought = (book) => ({ sales: [], purchases: [{ ...bill, book }] });
  assert.equal(printedRounding(bought('PR')), -3);
  assert.equal(printedRounding(bought('PRT')), 3);
});

test('loose goods are the lines with no tag, in for a purchase and out for a sale', () => {
  const line = (nwt, more) => ({ itName: 'GOLD', nwt, tagNo: '', ...more });
  const wholesale = (entry, nwt) => ({ groupPath: [entry], cells: { itemName: 'GOLD', nwt } });
  const a = {
    purchaseLines: [line(10.5, { book: 'PR' }), line(1.411, { book: 'PRT' })],
    saleLines: [line(3.217), line(7, { tagNo: 'Y1' }), line(9, { itName: 'SILVER' })],
    returnLines: [line(1.037)],
    wholesaleLines: [wholesale('I', 2), wholesale('R', 1)],
  };
  const moved = looseMovement(a, 'GOLD', { cell: 'nwt', places: 3 });
  assert.equal(moved, 10500 - 1411 - 3217 + 1037 - 2000 + 1000);
});
