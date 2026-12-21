import { describe, expect, it } from 'vitest';
import { walkLiteMrpLine } from '../src/modules/sales/saleLiteMrp.js';
import type { SaleLineInput } from '../src/modules/sales/sales.js';

/** B157: which Sales lines the Lite MRP walk touches (saleLiteMrp.ts; rule in core saleLiteMrp.ts). */
const LITE = new Set(['MRP', 'LBR%', 'LDISC%', 'LDISCAMT']);
const tag: SaleLineInput = {
  itCode: 'ORG',
  tagNo: 'ORG00011',
  pcs: 1,
  grossWt: 5,
  netWt: 5,
  rate: 6000,
  labourPct: 5,
  otherAmount: 300,
  labourBasis: 'G',
  mrp: 25000,
};

describe('walkLiteMrpLine', () => {
  it('a picked tag on a Lite company becomes the MRP as fixed labour, the rest blank', () => {
    expect(walkLiteMrpLine(tag, LITE)).toEqual({
      ...tag,
      mrp: 0,
      rate: 0,
      metalAmount: 0,
      otherAmount: 0,
      labourType: 'fixed',
      labourFixed: 25000,
      labourRate: undefined,
      labourPct: 0,
      discountPct: 0,
      discountAmount: 0,
    });
  });
  it('an approval import (Isu No, TR_SALE.cs:20030) or an order-tag import (Ord No, :12012) is not walked', () => {
    expect(walkLiteMrpLine({ ...tag, isuNo: '00004' }, LITE)).toEqual({ ...tag, isuNo: '00004' });
    expect(walkLiteMrpLine({ ...tag, ordNo: '00002' }, LITE)).toEqual({ ...tag, ordNo: '00002' });
  });
  it('a line without a tag, a shown Mrp cell or a zero MRP is left alone', () => {
    const { tagNo: _t, ...loose } = tag;
    expect(walkLiteMrpLine(loose, LITE)).toEqual(loose);
    expect(walkLiteMrpLine(tag, new Set(['LBR%']))).toEqual(tag);
    expect(walkLiteMrpLine({ ...tag, mrp: 0 }, LITE)).toEqual({ ...tag, mrp: 0 });
  });
  it('Lbr% kept when the company shows it', () => {
    expect(walkLiteMrpLine(tag, new Set(['MRP']))).toMatchObject({
      labourPct: 5,
      labourFixed: 25000,
    });
  });
});
