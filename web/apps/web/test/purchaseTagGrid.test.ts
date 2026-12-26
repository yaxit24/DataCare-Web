import { describe, expect, it } from 'vitest';
import {
  blankTagRow,
  tagItemLocked,
  tagLabour,
  tagPhotoKey,
  tagRowsFromView,
  withLabourCode,
} from '../components/PurchaseTagGrid';

describe('the Purchase tag grid (TR_PURC MSG)', () => {
  const row = { ...blankTagRow(0, 'G'), pcs: '2', grossWt: '10', lessWt: '1' };
  const code = (category: string, value: number) => ({ code: 'L1', category, value });

  it('PUR-102, 103: LCode names the cell its value fills (:10408-10477)', () => {
    const typed = { ...row, lbrRate: '9', lbrAmt: '9', mrp: '9' };
    const cells = (category: string, value: number) => {
      const next = withLabourCode(typed, code(category, value));
      return [next.lType, next.lbrRate, next.lbrAmt, next.mrp, next.lbrCode];
    };
    expect(cells('01 RATE', 150)).toEqual(['G', '150', '', '', 'L1']);
    expect(cells('03 AMOUNT', 700)).toEqual(['G', '', '700', '', 'L1']);
    expect(cells('06 KG', 5000)).toEqual(['K', '5000', '', '', 'L1']);
    expect(cells('07 MRP', 25000)).toEqual(['G', '', '', '25000', 'L1']);
    // 9 g net at 5,000 a kilogram.
    expect(tagLabour(withLabourCode(typed, code('06 KG', 5000)))).toBe(45);
  });

  it('PUR-109: a stored tag keeps its item, but for a code with the same first two letters (:10181-10191)', () => {
    const [stored] = tagRowsFromView(
      [{ tags: [{ itCode: 'GLD22', tagNo: 'T1', vchSrno: 7, grossWt: 10, netWt: 10 }] }],
      'G',
    );
    expect(tagItemLocked(stored!)).toBe(false);
    expect(tagItemLocked({ ...stored!, itCode: 'GLD18' })).toBe(false);
    expect(tagItemLocked({ ...stored!, itCode: 'SLV92' })).toBe(true);
    expect(tagItemLocked({ ...row, itCode: 'SLV92' })).toBe(false);
  });

  it('G212: the photograph belongs to the tag row, by TagNo and VCH_SRNO (TR_PURC.cs:13951)', () => {
    const [stored] = tagRowsFromView(
      [{ tags: [{ itCode: 'GLD22', tagNo: 'T1', vchSrno: 7, grossWt: 10, netWt: 10 }] }],
      'G',
    );
    expect(tagPhotoKey(stored)).toEqual({ entityKey: 'T1', instance: 7 });
    // No serial before the save: no photograph under a made-up key.
    expect(tagPhotoKey({ ...row, tagNo: 'T2' }).entityKey).toBe('');
    expect(tagPhotoKey(undefined).entityKey).toBe('');
  });
});
