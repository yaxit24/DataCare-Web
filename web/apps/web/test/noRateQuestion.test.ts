import { describe, expect, it, vi } from 'vitest';
import {
  confirmNoRate,
  issuedNoRateLines,
  noRateCandidates,
  noRateQuestion,
  noRateRows,
  type ItemDayRate,
  type NoRateLine,
} from '../lib/noRateQuestion';

/** G505, decided by the Mac on 2 Jan 2027: one question at Save when a gold or silver row has no rate for its group. */
const line = (over: Partial<NoRateLine> = {}): NoRateLine => ({
  ...{ row: 1, itCode: 'BNG', netWt: 15.3, rate: 0, metalAmount: 0, mrp: 0 },
  ...over,
});
const item = (over: Partial<ItemDayRate> = {}): ItemDayRate => ({
  ...{ itCode: 'BNG', itType: 'G', rateType: 'G', grCode: 'DJB', rate: 0 },
  ...over,
});
const DATE = '2027-01-02';

describe('G505 which lines ask', () => {
  it('a gold row with net weight, no rate and no amount is a candidate', () => {
    expect(noRateCandidates([line()], {})).toHaveLength(1);
  });
  it('not a row with a rate, an amount typed, an MRP, a piece price, no weight, no item, or unchanged', () => {
    const rows = [
      line({ rate: 6500 }),
      line({ metalAmount: 90000 }),
      line({ mrp: 1200 }),
      line({ byPiece: true }),
      line({ netWt: 0 }),
      line({ itCode: ' ' }),
      line({ unchanged: true }),
    ];
    expect(noRateCandidates(rows, {})).toEqual([]);
  });
  it('not on a bill whose rate is left open (Rate Unfix)', () => {
    expect(noRateCandidates([line()], { rateUnfix: true })).toEqual([]);
  });
  it('an Estimate asks too: its book takes the tag out of stock and posts to the party; Yes saves as today', async () => {
    // A bill of the Estimate book (BOOK_TYPE M) is no different to the rule: the bill facts carry no book.
    expect(noRateCandidates([line()], { rateUnfix: false })).toHaveLength(1);
    const ask = vi.fn(async () => true);
    const saved = await confirmNoRate([line()], { rateUnfix: false }, DATE, {
      read: async () => ({ items: [item()] }),
      ask,
      toRate: vi.fn(),
    });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(saved).toBe(true);
  });
  it('gold and silver items whose group has no rate that day; not other metal, a rate type P, or a day with a rate', () => {
    const c = [line({ row: 0 }), line({ row: 1, itCode: 'CHN' })];
    expect(noRateRows(c, [item(), item({ itCode: 'CHN', itType: 'S', grCode: 'SLV' })])).toEqual([
      { row: 0, itCode: 'BNG', netWt: 15.3, grCode: 'DJB' },
      { row: 1, itCode: 'CHN', netWt: 15.3, grCode: 'SLV' },
    ]);
    expect(noRateRows(c, [item({ itType: 'O' })])).toEqual([]);
    expect(noRateRows(c, [item({ rateType: 'P' })])).toEqual([]);
    // The day has a rate and the operator emptied the box: a making-only bill on purpose.
    expect(noRateRows(c, [item({ rate: 71000 })])).toEqual([]);
    expect(noRateRows(c, [])).toEqual([]);
  });
});

describe('G505 the question', () => {
  it('names one row in the decided words', () => {
    expect(noRateQuestion([{ row: 1, itCode: 'BNG', netWt: 15.3, grCode: 'DJB' }], DATE)).toBe(
      'Row 2, BNG, 15.300 g: there is no rate for DJB on 02/01/2027, so only the making is charged. ' +
        'Save the bill like this?',
    );
  });
  it('names several rows in one question, a clause per group', () => {
    const text = noRateQuestion(
      [
        { row: 1, itCode: 'BNG', netWt: 15.3, grCode: 'DJB' },
        { row: 3, itCode: 'RNG', netWt: 4, grCode: 'DJB' },
        { row: 4, itCode: 'CHN', netWt: 20.125, grCode: 'SLV' },
      ],
      DATE,
    );
    expect(text).toBe(
      'Row 2, BNG, 15.300 g; Row 4, RNG, 4.000 g: there is no rate for DJB on 02/01/2027. ' +
        'Row 5, CHN, 20.125 g: there is no rate for SLV on 02/01/2027, so only the making is charged. ' +
        'Save the bill like this?',
    );
  });
});

describe('G505 confirmNoRate', () => {
  const io = (answer: boolean, items: ItemDayRate[] = [item()]) => ({
    read: vi.fn(async () => ({ items })),
    ask: vi.fn(async () => answer),
    toRate: vi.fn(),
  });
  it('reads nothing and saves when no line is a candidate', async () => {
    const x = io(false);
    expect(await confirmNoRate([line({ rate: 6500 })], {}, DATE, x)).toBe(true);
    expect(x.read).not.toHaveBeenCalled();
  });
  it('reads the items once, asks, and No puts the cursor in the first named row', async () => {
    const x = io(false);
    const rows = [line({ row: 2 }), line({ row: 5 })];
    expect(await confirmNoRate(rows, {}, DATE, x)).toBe(false);
    expect(x.read).toHaveBeenCalledWith('/rate?items=BNG&date=2027-01-02');
    expect(x.ask).toHaveBeenCalledTimes(1);
    expect(x.toRate).toHaveBeenCalledWith(2);
  });
  it('Yes saves as it is', async () => {
    const x = io(true);
    expect(await confirmNoRate([line()], {}, DATE, x)).toBe(true);
    expect(x.toRate).not.toHaveBeenCalled();
  });
  it('does not ask when the day has the rate', async () => {
    const x = io(false, [item({ rate: 71000 })]);
    expect(await confirmNoRate([line()], {}, DATE, x)).toBe(true);
    expect(x.ask).not.toHaveBeenCalled();
  });
});

describe('G505 Sales Return items given', () => {
  const given = {
    ...{ itCode: 'BNG', tagNo: 'T1', netWt: '15.300', rate: '', metalAmount: '', mrp: '' },
  };
  it('a new row is not unchanged; a reopened row as stored is; an edited one is not', () => {
    const saved = { itCode: 'BNG', tagNo: 'T1', netWt: 15.3, rate: 0, metalAmount: 0, mrp: 0 };
    const [fresh, stored, edited] = issuedNoRateLines([
      given,
      { ...given, saved },
      { ...given, netWt: '16', saved },
    ]);
    expect(fresh).toMatchObject({ row: 0, netWt: 15.3, unchanged: false });
    expect(stored).toMatchObject({ row: 1, unchanged: true });
    expect(edited).toMatchObject({ row: 2, unchanged: false });
  });
  it('a tag whose MRP the Lite walk moved into LbrAmt is still an Mrp line: no question', () => {
    const [walked] = issuedNoRateLines([{ ...given, extra: { mrpTag: 'T1' } }]);
    expect(walked.mrp).toBe(1);
    expect(noRateCandidates([walked], {})).toEqual([]);
  });
});
