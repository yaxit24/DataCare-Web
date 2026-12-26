import { describe, expect, it } from 'vitest';
import { tagWeightDiffRows } from '../src/modules/sales/tagWeightDiffStock.js';

const line = (over: Record<string, unknown>) => ({
  SR_NO: 1,
  IT_CODE: 'G',
  TAG_NO: 'T1',
  TBL_CODE: '002',
  DESIGN_NO: 'D1',
  ITM_SIZE: 'S2',
  ITM_GWT: 10.5,
  ITM_NWT: 10.25,
  TAG_GWT: 10.5,
  TAG_NWT: 10.25,
  ...over,
});
const base = { CO_BOOK: 'WS', VCH_NO: '00001', AC_CODE: 'CUST' };
const run = (over: Record<string, unknown>) =>
  tagWeightDiffRows([line(over)], base, { short: 5, over: 6 }, () => 0);

describe('tagWeightDiffRows (SL_TAG_WT_DIFF, Ac_Stock.cs:125-131, :158-164)', () => {
  it('takes out what a tag weighs above the sold line, under serial 111', () => {
    expect(run({ TAG_GWT: 10.6, TAG_NWT: 10.3 })).toEqual([
      expect.objectContaining({
        ...base,
        SR_NO: 5,
        ISR_NO: 1,
        TAG_NO: 'T1',
        VCH_SRNO: 111,
        TBL_CODE: '002',
        TR_TYPE: 'O',
        ITM_SIGN: '-',
        ITM_QTY: 0,
        ITM_PCS: 0,
        ITM_GWT: 0.1,
        ITM_NWT: 0.05,
        NET_AMT: 0,
        EMP_CODE: '',
      }),
    ]);
  });
  it('brings in what a line weighs above its tag, under serial 222 and no counter', () => {
    expect(run({ TAG_GWT: 10.4, TAG_NWT: 10.2 })).toEqual([
      expect.objectContaining({
        SR_NO: 6,
        VCH_SRNO: 222,
        TBL_CODE: '',
        TR_TYPE: 'I',
        ITM_SIGN: '+',
        ITM_GWT: 0.1,
        ITM_NWT: 0.05,
      }),
    ]);
  });
  it('decides by gross plus net together, so one of the two weights may be negative', () => {
    expect(run({ TAG_GWT: 10.8, TAG_NWT: 10.15 })[0]).toMatchObject({
      ITM_GWT: 0.3,
      ITM_NWT: -0.1,
    });
  });
  it('writes nothing for equal weights or a line without a tag weight', () => {
    expect(run({})).toEqual([]);
    expect(run({ TAG_GWT: 0, TAG_NWT: 0 })).toEqual([]);
    // Binary floats: 10.3 + 10.1 against 10.2 + 10.2 is no difference.
    expect(run({ ITM_GWT: 10.3, ITM_NWT: 10.1, TAG_GWT: 10.2, TAG_NWT: 10.2 })).toEqual([]);
  });
});
