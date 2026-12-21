import { describe, expect, it } from 'vitest';
import { walkLiteHiddenLine, walkLiteMrpLine } from '../src/modules/sales/saleLiteMrp.js';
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

/** B157 (issue #480 D2): the other hidden cells the Lite Enter walk blanks (TR_SALE.cs:9214-9240). */
describe('walkLiteHiddenLine', () => {
  // The installer company 01's hidden SALES cells (fixtures/desktop-template/COL_MAST.json) the walk crosses.
  const D2_HIDDEN = new Set([
    'BAGWT',
    'COUNTER',
    'FINE',
    'GHT%',
    'GHTWT',
    'MRP',
    'STYLE',
    'TOUCH',
    'WEST%',
  ]);
  const d2: SaleLineInput = {
    itCode: 'ORG',
    tagNo: 'ORG00010',
    netWt: 5,
    tblCode: '001',
    style: 'RING',
    bagWt: 0.2,
    ghtPct: 1,
    ghtWt: 0.05,
    touch: 91.6,
    westPct: 2,
    fineWt: 4.727,
    metalAmount: 28362,
    rate: 6000,
    rateWith: 'F',
  };
  it('blanks Style, Bag, Ght%, GhtWt, Touch, West%; keeps Counter and RtWith; Fine and ItAmt worked out again', () => {
    expect(walkLiteHiddenLine(d2, D2_HIDDEN)).toEqual({
      ...d2,
      style: '',
      bagWt: 0,
      ghtPct: 0,
      ghtWt: 0,
      touch: 0,
      westPct: 0,
      fineWt: undefined,
      metalAmount: undefined,
    });
  });
  it('a carried ItAmt stays when the walk does not change the fine; imports are not walked', () => {
    const plain = { ...d2, ghtPct: 0, ghtWt: 0, touch: 0, westPct: 0, fineWt: undefined };
    expect(walkLiteHiddenLine(plain, D2_HIDDEN).metalAmount).toBe(28362);
    // Touch 100 and no ghat: (5 + 0) x 100% = 5 = NetWt, the fine the walk leaves, so ItAmt stays.
    const full = { ...plain, touch: 100, fineWt: undefined };
    expect(walkLiteHiddenLine(full, D2_HIDDEN)).toMatchObject({ touch: 0, metalAmount: 28362 });
    // No rate to price from: the carried ItAmt stays.
    expect(walkLiteHiddenLine({ ...d2, rate: 0 }, D2_HIDDEN).metalAmount).toBe(28362);
    expect(walkLiteHiddenLine({ ...d2, isuNo: '00004' }, D2_HIDDEN)).toEqual({
      ...d2,
      isuNo: '00004',
    });
    expect(walkLiteHiddenLine({ ...d2, ordNo: '00002' }, D2_HIDDEN)).toEqual({
      ...d2,
      ordNo: '00002',
    });
  });
  it('only the cells the company hides; none outside edition L', () => {
    expect(walkLiteHiddenLine(d2, new Set(['MRP']))).toEqual({ ...d2, style: '' });
    expect(walkLiteHiddenLine(d2, D2_HIDDEN, 'A')).toEqual(d2);
  });
});
