import { describe, expect, it } from 'vitest';
import { photoQuality, photoScale } from '../lib/shrinkPhoto';
import { tagStoneItem } from '../app/(app)/txn/tag-opening/tagOpeningGrid';

describe('a photograph before it is sent (TR_TAG_OPBL.cs:11851-11885)', () => {
  it('is scaled by its width', () => {
    expect([5001, 4501, 4001, 3501, 3001, 2501, 2001, 2000].map(photoScale)).toEqual([
      0.5, 0.6, 0.7, 0.8, 0.75, 0.8, 0.9, 1,
    ]);
  });
  it('takes its quality from the whole megabytes of the scaled file', () => {
    const mb = (size: number) => photoQuality(size * 1_000_000);
    expect([31, 26, 21, 16, 11, 8, 6, 4, 3, 2, 1.5, 1].map(mb)).toEqual([
      20, 30, 35, 40, 50, 55, 70, 75, 80, 85, 90, 100,
    ]);
  });
});

describe('a stone item entered on a tag (TR_TAG_OPBL.cs:4331-4361, U306)', () => {
  const item = { code: 'DIA', IT_TYPE: 'D', CON_PRC: 20, OTH_RATE: 450, OTH_RATE_TYPE: 'C' };
  const empty = { itCode: 'DIA' } as never;
  it('brings Con%, Rate and P/W on a new row', () => {
    expect(tagStoneItem(empty, item, true)).toMatchObject({
      itType: 'D',
      conPct: '20.000',
      rate: '450.00',
      rateType: 'C',
    });
  });
  it('brings a fixed amount as the NetAmt', () => {
    const got = tagStoneItem(empty, { ...item, OTH_RATE_TYPE: 'F' }, true);
    expect(got.netAmount).toBe('450.00');
    expect([got.rate, got.rateType]).toEqual([undefined, undefined]);
  });
  it('keeps typed figures, and on a saved tag brings the Con% only', () => {
    const typed = { itCode: 'DIA', conPct: '5', rate: '9', rateType: 'P' } as never;
    expect(tagStoneItem(typed, item, true)).toMatchObject({
      conPct: '5',
      rate: '9',
      rateType: 'P',
    });
    const saved = tagStoneItem(empty, item, false);
    expect(saved.conPct).toBe('20.000');
    expect(saved.rate).toBeUndefined();
  });
});
