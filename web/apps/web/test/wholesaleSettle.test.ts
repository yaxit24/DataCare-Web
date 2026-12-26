import { describe, expect, it } from 'vitest';
import { commitSettleField, setSettleField, type SettleField } from '../lib/wholesaleSettle';
import {
  itemRatePlaces,
  lineFromTag,
  lineWithItem,
  spareLine,
  withTypedFine,
  withTypedItemAmount,
} from '../lib/wholesalePicks';
import {
  ISSUE_BASE,
  ISSUE_EXTENDED,
  RECEIVE_BASE,
  RECEIVE_EXTENDED,
  columnName,
  columnTitle,
  repeatedFields,
  shownColumns,
} from '../lib/wholesaleColumns';
import {
  blankLine,
  editLine,
  isActiveLine,
  linePayload,
  previewVoucher,
  voucherFromSaved,
  wholesaleSettings,
  withoutHiddenCells,
  type VoucherState,
} from '../lib/wholesaleVoucher';

const settings = wholesaleSettings(null);
/** Ac Amt Dr 100000 against Ac Fine Cr 16 at 6250, reopened. */
const opened = () =>
  voucherFromSaved({
    voucherNo: '00001',
    fineRate: 6250,
    settleDrAmt: 100000,
    settleCrFine: 16,
  });
const type = (state: VoucherState, field: SettleField, ...texts: string[]) =>
  commitSettleField(
    texts.reduce((s, text) => setSettleField(s, field, text), state),
    field,
  );
const cut = (state: VoucherState) => {
  const { drAmt, crFine, fineRate } = previewVoucher(state, settings).settlement;
  return [drAmt, crFine, fineRate];
};

describe('WHS-228, 232, 233: the rate-cut boxes of a reopened voucher always agree', () => {
  it('a changed amount works the rate out again (TR_WH_SALE.cs:15853-15883)', () => {
    // 120000 / 16 = 7500; keeping 6250 would store an amount, a fine and a rate that disagree.
    expect(cut(type(opened(), 'settleDrAmt', '1', '12', '120000'))).toEqual([120000, 16, 7500]);
  });
  it('typing the old figure back leaves the rate as it was', () => {
    expect(cut(type(opened(), 'settleDrAmt', '1000', '100000'))).toEqual([100000, 16, 6250]);
  });
  it.each([
    ['settleCrFine', 'settleDrAmt'],
    ['settleDrFine', 'settleCrAmt'],
  ] as const)('%s: the amount follows a changed fine after Enter on the rate', (fine, amount) => {
    // Every box that nobody entered is emptied and worked out again (:15963-15980, :16017-16036).
    const amt = (state: VoucherState) =>
      previewVoucher(state, settings).settlement[amount === 'settleDrAmt' ? 'drAmt' : 'crAmt'];
    const blank = voucherFromSaved({ voucherNo: '00001' });
    let state = type(type(blank, fine, '2'), 'fineRate', '6200');
    expect(amt(state)).toBe(12400);
    // Enter on the rate writes "6200.00".
    state = type(state, 'fineRate', '6200.00');
    expect(amt(state)).toBe(12400);
    expect(amt(type(state, fine, '4'))).toBe(24800);
    // The same with Convrt Rate and its %.
    state = type(type(type(blank, fine, '2'), 'convPct', '100'), 'convRate', '6200');
    expect(amt(state)).toBe(12400);
    expect(amt(type(state, fine, '4'))).toBe(24800);
    expect(amt(type(state, 'convRate', '6300'))).toBe(12600);
  });
  it('Enter on a rate worked out from both figures leaves them', () => {
    const blank = voucherFromSaved({ voucherNo: '00001' });
    const state = type(type(blank, 'settleDrAmt', '10000'), 'settleCrFine', '3.1');
    expect(cut(state)).toEqual([10000, 3.1, 3225.806]);
    expect(cut(type(state, 'fineRate', '3225.81'))).toEqual([10000, 3.1, 3225.81]);
  });
  it('a changed fine does the same (:15886-15915)', () => {
    expect(cut(type(opened(), 'settleCrFine', '20'))).toEqual([100000, 20, 5000]);
  });
  it('Convrt Rate replaces the rate, and clearing it clears the rate (:15328-15334, :16116-16152)', () => {
    // 7000 / 99.5 × 100 = 7035.1758… → 7035.18
    const converted = type(type(opened(), 'convPct', '99.5'), 'convRate', '7000');
    expect(cut(converted)[2]).toBe(7035.18);
    // cleared: 100000 / 16 again
    expect(cut(type(converted, 'convRate', ''))).toEqual([100000, 16, 6250]);
  });
  it('a pair with one figure keeps the typed rate', () => {
    const one = voucherFromSaved({ voucherNo: '1', fineRate: 6250, settleDrAmt: 100000 });
    expect(cut(type(one, 'settleDrAmt', '50000'))).toEqual([50000, 8, 6250]);
  });
});

describe('cells typed on the grid', () => {
  const row = (cells: Record<string, string>) => ({ ...blankLine(), itCode: 'LR916', ...cells });
  const result = (line: ReturnType<typeof blankLine>, side: 'issue' | 'receive' = 'issue') => {
    const state = opened();
    const view = previewVoucher(
      side === 'issue' ? { ...state, issued: [line] } : { ...state, received: [line] },
      settings,
    );
    return (side === 'issue' ? view.issued : view.received).lines[0]!;
  };

  it('WHS-092: Pcs × PsWt is the gross, and the net follows (:9156-9190)', () => {
    let line = row({ pcs: '12', othWt: '0.5' });
    line = editLine(line, 'pieceWt', '2.125');
    expect([line.grossWt, line.netWt]).toEqual(['25.5', '25']);
  });
  it('WHS-107: LTouch gives LessWt from the net (:9302-9306)', () => {
    const line = editLine(row({ grossWt: '10', netWt: '10' }), 'lessTouch', '2.5');
    expect(line.lessWt).toBe('0.25');
    expect(editLine(line, 'grossWt', '20').lessWt).toBe('0.5');
  });
  it("a silver company's BagWt × Pcs comes off the net (:9196-9222)", () => {
    const line = editLine(row({ grossWt: '100', pcs: '4', netWt: '100' }), 'bagWt', '1.5', {
      side: 'issue',
      bagInto: 'othWt',
    });
    expect([line.othWt, line.netWt]).toEqual(['6', '94']);
  });
  it('WHS-113: a typed ItAmt stands and the rate is worked back (:9690-9738)', () => {
    const line = row({ grossWt: '10', netWt: '10', touch: '92', rate: '6000' });
    expect(result(line).itemAmount).toBe(55200);
    const typed = withTypedItemAmount(line, '55000', 'issue', result(line), settings, 2);
    // 55000 / 9.2 = 5978.26
    expect(typed.rate).toBe('5978.26');
    expect(linePayload(typed, 'issue')).toMatchObject({ rate: 5978.26, itemAmount: 55000 });
    expect(result(typed)).toMatchObject({ itemAmount: 55000, netAmount: 55000 });
    // a new rate prices the row again
    expect(result(editLine(typed, 'rate', '6000')).itemAmount).toBe(55200);
  });
  it('on the receive grid the row is priced again from the worked-back rate (:6934-6972)', () => {
    const line = row({ grossWt: '10', netWt: '10', touch: '92', rate: '6000' });
    const typed = withTypedItemAmount(
      line,
      '55000',
      'receive',
      result(line, 'receive'),
      settings,
      0,
    );
    expect(typed.rate).toBe('5978');
    expect(result(typed, 'receive').itemAmount).toBe(54998);
  });
  it('a typed Fine stands until weight or purity moves; without a purity it is worked out (:9436-9532)', () => {
    const line = row({ grossWt: '10', netWt: '10', touch: '92' });
    const typed = withTypedFine(line, '9.25', 'issue', result(line));
    expect(result(typed).fine).toBe(9.25);
    expect(result(editLine(typed, 'touch', '90')).fine).toBe(9);
    const bare = row({ grossWt: '10', netWt: '10' });
    expect(result(withTypedFine(bare, '9', 'issue', result(bare))).fine).toBe(10);
  });
  it('WHS-080 to 082: an item brings its labour, bag weight and piece basis once (:11092-11230)', () => {
    const item = { code: 'CHN', name: 'CHAIN', RATE_TYPE: 'P', IT_LBR_RATE: 35, IT_BAG_WT: 0.5 };
    const all = { side: 'issue' as const, last: true, shown: () => true };
    const picked = lineWithItem({ ...blankLine(), lbrAmt: '90' }, item, all);
    expect(picked).toMatchObject({
      rateType: 'P',
      lbrType: 'P',
      lbrRate: '35',
      lbrAmt: '',
      bagWt: '0.5',
    });
    expect(lineWithItem({ ...picked, lbrRate: '40' }, item, all).lbrRate).toBe('40');
    const hidden = lineWithItem(blankLine(), item, { ...all, shown: () => false });
    expect([hidden.lbrRate, hidden.bagWt]).toEqual(['', '']);
  });
  it('the decimals of a worked-back rate (MS_OPNCOMP.cs:705, :837-839, :1306)', () => {
    expect([itemRatePlaces('2', false), itemRatePlaces(5, false), itemRatePlaces(0, true)]).toEqual(
      [2, 0, 2],
    );
  });
});

describe('V15-01: a tag with a ghat weight and no percent (TR_WH_SALE.cs:10653-10692)', () => {
  const tag = {
    code: 'T1',
    IT_CODE: 'LR916',
    ITM_GWT: 10,
    ITM_NWT: 9.4,
    ITM_GHT_PRC: 0,
    ITM_GHT_WT: 0.1,
    ITM_TOUCH: 92,
    ITM_FINE: 8.74,
    source: 'BAR_DETL',
  };
  it('keeps the tag fine while GhtWt shows, and drops both when the walk blanks it', () => {
    const line = lineFromTag(tag);
    expect(linePayload(line, 'issue')).toMatchObject({ ghtWt: 0.1, fine: 8.74 });
    const walked = withoutHiddenCells(line, new Set(['GHT%', 'GHTWT']), settings);
    const sent = linePayload(walked, 'issue');
    expect(sent).toMatchObject({ ghtPct: 0 });
    expect([sent.ghtWt, sent.fine]).toEqual([undefined, undefined]);
    const view = previewVoucher({ ...opened(), issued: [walked] }, settings);
    // 9.4 × 92 / 100
    expect(view.issued.lines[0]!.fine).toBe(8.648);
  });
  it('a header West % leaves the ghat out of the fine (:10690)', () => {
    // 9.4 × (92 + 1) / 100
    expect(linePayload(lineFromTag(tag, blankLine(), '1'), 'issue').fine).toBe(8.742);
  });
});

describe('the company column setup (COL_MAST)', () => {
  const setup = [
    { name: 'COUNTER', caption: 'Counter', hidden: true, repeat: false },
    { name: 'TOUCH', caption: 'Purity', hidden: false, repeat: true },
    { name: 'ITCODE', caption: 'ItCode', hidden: false, repeat: true },
  ];
  it('hides, renames and repeats columns (:8228-8245, :8375-8390)', () => {
    const columns = [...ISSUE_BASE, ...ISSUE_EXTENDED];
    const names = shownColumns(columns, setup).map(columnName);
    expect(names).not.toContain('Counter');
    expect(names).toEqual(expect.arrayContaining(['PsWt', 'FixWst%', 'Touch']));
    const touch = columns.find((column) => columnName(column) === 'Touch')!;
    expect(columnTitle(touch, setup)).toBe('Purity');
    const above = { ...blankLine(), itCode: 'LR916', touch: '92', grossWt: '10' };
    const next = spareLine(above, repeatedFields(columns, setup), '3.00');
    expect([next.itCode, next.touch, next.grossWt, next.westPct]).toEqual([
      'LR916',
      '92',
      '',
      '3.00',
    ]);
    // The row is nobody's until something is typed on it.
    expect(isActiveLine(next)).toBe(false);
    expect(isActiveLine(editLine(next, 'grossWt', '5'))).toBe(true);
  });
  it('WHS-327: the receive grid has the counter and sends it', () => {
    expect([...RECEIVE_BASE, ...RECEIVE_EXTENDED].map(columnName)).toContain('Counter');
    expect(linePayload({ ...blankLine(), itCode: 'T999', tblCode: '001' }, 'receive').tblCode).toBe(
      '001',
    );
  });
});
