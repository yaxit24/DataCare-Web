import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  applyPurchaseItem,
  applyStoneTotals,
  blankPurchaseLine,
  editPurchaseLine,
  leavePurchaseCell,
  purchaseLineCounts,
  purchaseLineFromView,
  purchaseLinesBody,
  purchaseLineWithoutItem,
  type PurchaseLine,
} from '../lib/purchaseGridLine';

const policy = {
  amountType: 'F' as const,
  rateDecimals: 0,
  labourDecimals: 0,
  labourRateGeneration: false,
  lType: 'G',
};
const type = (line: PurchaseLine, cells: Array<[keyof PurchaseLine, string]>) =>
  cells.reduce(
    (l, [key, value]) => leavePurchaseCell(editPurchaseLine(l, key, value, policy)),
    line,
  );
const item = (over: object) => ({
  itCode: 'X1',
  itName: 'Item One',
  itType: 'G',
  prCode: 'PR',
  rateType: 'G',
  touch: 0,
  west: 0,
  ...over,
});
const asked = { touch: '', west: '' };

test('a typed fine or amount gives way to a later weight or rate (TR_PURC.cs:7090-7190)', () => {
  let line = type(blankPurchaseLine(), [
    ['itCode', 'X1'],
    ['grossWt', '10'],
    ['touch', '91.6'],
    ['rate', '6000'],
  ]);
  assert.equal(line.fineWt, '9.16');
  assert.equal(line.metalAmount, '54960');
  line = type(line, [['metalAmount', '55000']]);
  assert.equal(line.metalAmount, '55000');
  line = type(line, [['rate', '6100']]);
  assert.equal(line.metalAmount, '55876');
});

test('the item brings its touch and wastage, not over a cell typed since (TR_PURC.cs:6601-6620)', () => {
  const line = type(blankPurchaseLine(), [['itCode', 'X1']]);
  const loaded = applyPurchaseItem(line, item({ touch: 91.6, west: 2 }), asked, true, policy);
  assert.deepEqual([loaded.touch, loaded.westPct, loaded.itDesc], ['91.6', '2', 'Item One']);
  const typed = type(line, [['touch', '75']]);
  assert.equal(applyPurchaseItem(typed, item({ touch: 91.6 }), asked, true, policy).touch, '75');
  // U498: the lot of the item before goes, one typed while the answer was on its way stays.
  const lots = { ...asked, lotNo: 'OLD', itmLot: '' };
  const late = applyPurchaseItem({ ...line, lotNo: 'L77' }, item({}), lots, true, policy);
  assert.equal(late.lotNo, 'L77');
  const before = applyPurchaseItem({ ...line, lotNo: 'OLD' }, item({}), lots, true, policy);
  assert.equal(before.lotNo, '');
});

test('a per piece item answered after its rate was typed is charged per piece', () => {
  const line = type(blankPurchaseLine(), [
    ['itCode', 'X1'],
    ['pcs', '4'],
    ['grossWt', '10'],
    ['rate', '250'],
  ]);
  assert.equal(line.metalAmount, '2500');
  const loaded = applyPurchaseItem(line, item({ rateType: 'P' }), asked, true, policy);
  assert.deepEqual([loaded.metalAmount, loaded.lType], ['1000', 'P']);
});

test('stone totals reach the item line and its net weight (TR_PURC.cs:5942-5960)', () => {
  const line = type(blankPurchaseLine(), [
    ['itCode', 'X1'],
    ['grossWt', '10'],
  ]);
  const next = applyStoneTotals(line, { otherAmount: 500, otherWt: 0.4 }, policy);
  assert.deepEqual([next.otherAmount, next.lessWt, next.netWt], ['500', '0.4', '9.6']);
});

test('a row with an amount only is saved, and one without an item is told', () => {
  const amount = type(blankPurchaseLine(), [['metalAmount', '900']]);
  assert.equal(purchaseLineWithoutItem(amount), true);
  const named = type(amount, [['itCode', 'X1']]);
  assert.equal(purchaseLineCounts(named), true);
  assert.equal(purchaseLineWithoutItem(named), false);
});

const sent = (line: PurchaseLine) =>
  purchaseLinesBody([line], () => undefined)[0] as unknown as Record<string, unknown>;

test('B347: an emptied LRate or a changed L Type of a saved line is what the update sends (TR_PURC.cs:12723)', () => {
  const saved = purchaseLineFromView({
    ...{
      itCode: 'X1',
      itDesc: 'Item One',
      metal: 'G',
      pcs: 1,
      grossWt: 10,
      netWt: 10,
      touch: 91.6,
    },
    ...{ rate: 6000, lType: 'G', labourType: 'G', labourRate: 100, labourAmount: 1000 },
  });
  const kept = sent(saved);
  assert.deepEqual([kept.labourType, kept.labourRate], ['G', 100]);
  const emptied = sent(type(saved, [['making', '']]));
  assert.deepEqual([emptied.labourType, emptied.labourRate ?? 0], ['G', 0]);
  const other = sent(
    type(saved, [
      ['making', ''],
      ['lType', 'N'],
    ]),
  );
  assert.deepEqual([other.labourType, other.labourRate ?? 0], ['N', 0]);
  // The reader names L Type only; the old rate must not come along from the saved line.
  const read = purchaseLineFromView({
    ...{ itCode: 'X1', metal: 'G', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6 },
    ...{ rate: 6000, lType: 'G', labourRate: 100, labourAmount: 1000 },
  });
  assert.equal(sent(type(read, [['making', '']])).labourRate ?? 0, 0);
});

test('B348: an emptied item name is sent blank; before the item is known the server names it (TR_PURC.cs:12700)', () => {
  const line = type(blankPurchaseLine(), [
    ['itCode', 'X1'],
    ['grossWt', '10'],
  ]);
  assert.equal(sent(line).itDesc, undefined);
  const named = applyPurchaseItem(line, item({}), asked, true, policy);
  assert.equal(sent(named).itDesc, 'Item One');
  assert.equal(sent(type(named, [['itDesc', '']])).itDesc, '');
});
