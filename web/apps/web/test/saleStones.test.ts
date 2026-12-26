import { describe, expect, it } from 'vitest';
import {
  karigarNetAfterGross,
  recalcSaleStone,
  saleStoneItem,
  saleStonesForSave,
  saleStoneTotals,
} from '../lib/saleStones';
import { estimateBankLocked, saleDuplicateTag, saleFreeNameAccount } from '../lib/saleEntryRules';

/**
 * U209: the Sales stone sub-grid figures, worked by hand from CommPassTotal_Idtl (TR_SALE.cs:8556-8640) and the save's
 * row filter (:15561-15600).
 */
describe('recalcSaleStone (CommPassTotal_Idtl)', () => {
  it('prices by weight when P/W is blank and the row has a weight', () => {
    // 1.25 ct x Con 0.2 = 0.250 g; ItAmt 1.25 x 4000 = 5000.00; NetAmt = 5000.00; KrWt takes the weight.
    const r = recalcSaleStone({
      IT_PCS: '2',
      IT_GWT: '1.25',
      IT_CON_PRC: '0.2',
      IT_RATE: '4000',
    });
    expect(r).toMatchObject({ KR_WT: 1.25, IT_CON_WT: 0.25, KR_CON_WT: 0.25, IT_AMT: 5000 });
    expect(r.IT_NET_AMT).toBe(5000);
  });
  it('KrWt takes the whole typed weight on leaving the cell, not its first digit (:8559-8562)', () => {
    const entered = { IT_CODE: 'DIA01' };
    const first = recalcSaleStone({ ...entered, IT_GWT: '1' }, entered);
    expect(recalcSaleStone({ ...first, IT_GWT: '1.25' }, entered).KR_WT).toBe(1.25);
    const own = { IT_GWT: '1', KR_WT: 0.9 };
    expect(recalcSaleStone({ ...own, IT_GWT: '1.25' }, own).KR_WT).toBe(0.9);
  });
  it('prices by pieces when P/W is blank and there is no weight, or P/W is P', () => {
    expect(recalcSaleStone({ IT_PCS: '3', IT_RATE: '150' }).IT_AMT).toBe(450);
    expect(
      recalcSaleStone({ IT_PCS: '3', IT_GWT: '0.6', IT_RATE_TYPE: 'P', IT_RATE: '150' }).IT_AMT,
    ).toBe(450);
    // P/W W (anything but P) is by weight: 0.6 x 150 = 90.00.
    expect(
      recalcSaleStone({ IT_PCS: '3', IT_GWT: '0.6', IT_RATE_TYPE: 'W', IT_RATE: '150' }).IT_AMT,
    ).toBe(90);
  });
  it('keeps a typed ItAmt when there is no rate, and NetAmt follows ItAmt + LbrAmt', () => {
    const r = recalcSaleStone({ IT_PCS: '1', IT_AMT: '725.5' });
    expect(r.IT_AMT).toBe('725.5');
    expect(r.IT_NET_AMT).toBe(725.5);
    // A labour rate by pieces: 2 x 10 = 20.00; NetAmt 100 + 20.
    expect(recalcSaleStone({ IT_PCS: '2', IT_AMT: '100', IT_LBR_RATE: '10' })).toMatchObject({
      IT_LBR_AMT: 20,
      IT_NET_AMT: 120,
    });
  });
  it('rounds half away from zero, as Strings.Format "0.00" does', () => {
    // 0.125 x 0.3 = 0.0375 -> 0.038; 0.125 x 1234.5 = 154.3125 -> 154.31.
    const r = recalcSaleStone({ IT_GWT: '0.125', IT_CON_PRC: '0.3', IT_RATE: '1234.5' });
    expect(r.IT_CON_WT).toBe(0.038);
    expect(r.IT_AMT).toBe(154.31);
  });
});

describe('saleStoneTotals (:8610-8640)', () => {
  it('writes Ls Wt, Net Wt, KrNwt and Oth Amt from the row sums', () => {
    const stones = [
      recalcSaleStone({ IT_PCS: '2', IT_GWT: '1.25', IT_CON_PRC: '0.2', IT_RATE: '4000' }),
      recalcSaleStone({ IT_PCS: '1', IT_GWT: '0.5', IT_CON_PRC: '0.2', IT_RATE: '1000' }),
    ];
    // ConWt 0.250 + 0.100 = 0.350; Net 10 - 0.35 = 9.650; Oth Amt 5000 + 500 = 5500.00.
    expect(saleStoneTotals(stones, '10')).toEqual({
      lessWt: '0.350',
      netWt: '9.650',
      karigarNetWt: '9.650',
      othAmt: '5500.00',
    });
  });
  it('leaves the item row alone when the sums are 0', () => {
    expect(saleStoneTotals([{ IT_CODE: 'DIA' }], '10')).toEqual({});
  });
});

describe('saleStonesForSave (:15561-15600)', () => {
  it('drops rows with Pcs + Weight + NetAmt = 0, numbers ISR_NO 1..n and drops the screen-only cells', () => {
    const out = saleStonesForSave(
      [
        { IT_CODE: 'DIA', IT_NAME: 'DIAMOND', IT_PCS: '2', IT_GWT: '1.25', KR_CON_WT: 0.25 },
        { IT_CODE: 'X' },
        { IT_CODE: 'RUB', IT_NET_AMT: '50' },
      ],
      7,
    );
    expect(out).toEqual([
      { IT_CODE: 'DIA', IT_PCS: 2, IT_GWT: 1.25, ISR_NO: 1, VCH_SRNO: 7 },
      { IT_CODE: 'RUB', IT_NET_AMT: 50, ISR_NO: 2, VCH_SRNO: 7 },
    ]);
  });
  it("sends an emptied grid as an empty list, so the tag's own rows are not written instead", () => {
    expect(saleStonesForSave([{ IT_CODE: 'X' }], 0)).toEqual([]);
    expect(saleStonesForSave(undefined, 0)).toEqual([]);
  });
});

describe('saleStoneItem (:8253-8288)', () => {
  it('fills name and type, and on the last row a 0 Rate / Con% from OTH_RATE / CON_PRC', () => {
    const item = { code: 'DIA', name: 'DIAMOND', IT_TYPE: 'D', OTH_RATE: '4000', CON_PRC: '0.2' };
    expect(saleStoneItem({}, item, true)).toEqual({
      IT_CODE: 'DIA',
      IT_NAME: 'DIAMOND',
      IT_TYPE: 'D',
      IT_RATE: 4000,
      IT_CON_PRC: 0.2,
    });
    expect(saleStoneItem({ IT_RATE: '10' }, item, false)).toEqual({
      IT_CODE: 'DIA',
      IT_NAME: 'DIAMOND',
      IT_TYPE: 'D',
      IT_RATE: '10',
    });
  });
});

describe('Sales entry rules', () => {
  it('free-name parties: 00045, 00040, 00100 and the web WALKIN (TR_SALE.cs:19474-19480)', () => {
    expect(['00045', '00040', '00100', 'walkin', '00050'].map(saleFreeNameAccount)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });
  it('Duplicate Tag No compares the other rows only (:12431-12440)', () => {
    const lines = [{ tagNo: 'ORG00001' }, { tagNo: '' }];
    expect(saleDuplicateTag(lines, 1, 'ORG00001')).toBe(true);
    // Ordinal, as CompareString(..., false): another case is another text.
    expect(saleDuplicateTag(lines, 1, 'org00001')).toBe(false);
    expect(saleDuplicateTag(lines, 0, 'ORG00001')).toBe(false);
    expect(saleDuplicateTag(lines, 1, '')).toBe(false);
  });
  it('ESTMATE_BANK_LOCK locks Card and Cheque outside a T book (:18187-18194)', () => {
    expect(estimateBankLocked(true, 'M')).toBe(true);
    expect(estimateBankLocked(true, 'T')).toBe(false);
    expect(estimateBankLocked(false, 'M')).toBe(false);
  });
});

describe('KrNwt after a changed GrWt (TR_SALE.cs:10334)', () => {
  const row = { grossWt: '10', karigarNetWt: '9.500', tagNo: '', stones: [{ KR_CON_WT: 0.5 }] };
  const gross = (before: Parameters<typeof karigarNetAfterGross>[0], value: string) =>
    karigarNetAfterGross({ ...before, grossWt: value }, before, 'grossWt').karigarNetWt;
  it('is GrWt less the karigar weight of the stones', () => {
    expect(gross(row, '12.25')).toBe('11.750');
    expect(gross({ ...row, stones: [] }, '12.25')).toBe('12.250');
  });
  it('keeps what a tag without stone rows was below its gross', () => {
    expect(gross({ ...row, tagNo: 'T1', stones: [] }, '11')).toBe('10.500');
  });
  it('leaves a blank KrNwt to the save, and other cells do not touch it', () => {
    expect(gross({ ...row, karigarNetWt: '' }, '11')).toBe('');
    expect(karigarNetAfterGross({ ...row, grossWt: '11' }, row, 'netWt').karigarNetWt).toBe(
      '9.500',
    );
  });
});
