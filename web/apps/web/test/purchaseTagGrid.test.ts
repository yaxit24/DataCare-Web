import { describe, expect, it } from 'vitest';
import {
  blankTagRow,
  tagItemLocked,
  tagLabour,
  tagPhotoKey,
  tagRowsFromView,
  withLabourCode,
  tagsBodyFor,
  weightNotInStock,
} from '../components/PurchaseTagGrid';
import { stoneItemCells } from '../components/PurchaseTagStones';
import { grossFromHuIds, withOrder } from '../components/PurchaseTagHuIds';

describe('the Purchase tag grid (TR_PURC MSG)', () => {
  const row = { ...blankTagRow(0, 'G'), pcs: '2', grossWt: '10', lessWt: '1' };
  const code = (category: string, value: number) => ({ code: 'L1', category, value });

  it('U490: the weight of a WthStk N line that its tags leave over enters no stock', () => {
    const line = (withStock: string, netWt: number, more = {}) => ({
      ...{ itCode: 'GOLD', tagNo: '', withStock, grid: { netWt }, ...more },
    });
    const tag = (on: number, grossWt: string) => ({
      ...{ ...blankTagRow(on, 'G'), itCode: 'GOLD', grossWt },
    });
    const tags = [tag(0, '500'), tag(0, '250'), blankTagRow(0, 'G')];
    expect(weightNotInStock([line('N', 2000)], tags)).toBe(1250);
    expect(weightNotInStock([line('Y', 2000)], tags)).toBe(0);
    // A blank cell is saved as Y on a loose line and as N on a line with tags.
    expect(weightNotInStock([line('', 2000)], tags)).toBe(1250);
    expect(weightNotInStock([line('', 2000)], [])).toBe(0);
    // Each line for itself: what one line's tags have too much does not hide another's.
    expect(weightNotInStock([line('N', 700), line('N', 10.5)], tags)).toBe(10.5);
    expect(
      weightNotInStock([line('N', 5, { tagNo: 'A1' }), line('N', 5, { itCode: '' })], []),
    ).toBe(0);
  });

  it("U337: the stone item's rate and P/W come on a tag row not saved yet (TR_PURC.cs:7867-7886, :8744, :12246)", () => {
    const stone = { itCode: 'SN' };
    const item = { itType: 'O', conPct: 20, rate: 450, rateType: 'W' };
    expect(stoneItemCells(stone, item, true)).toMatchObject({
      ...{ itType: 'O', conPct: '20', rate: '450', rateType: 'W' },
    });
    const typed = { ...stone, rate: '9', rateType: 'P' };
    expect(stoneItemCells(typed, item, true)).toMatchObject({ rate: '9', rateType: 'P' });
    const fixed = stoneItemCells(stone, { ...item, rateType: 'F' }, true);
    expect([fixed.netAmount, fixed.rate, fixed.rateType]).toEqual(['450', undefined, undefined]);
    // A reopened tag ('E') takes the Con% only.
    const saved = stoneItemCells(stone, item, false);
    expect([saved.conPct, saved.rate, saved.rateType]).toEqual(['20', undefined, undefined]);
  });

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

  const ORDER = {
    ...{ ordNo: '00012', ordSrno: 3, ordYrcd: '2026-2027', ordDbcd: 'SO', ordAc: 'C9' },
    ordLcCode: '02',
  };

  it('PUR-098, 207: an opened tag goes back with its order, employee and HuId weights', () => {
    const tag = {
      ...{ itCode: 'ORG', tagNo: 'T1', vchSrno: 7, grossWt: 10, netWt: 10, empCode: 'E07' },
      ...{ huid2: 'HU2', huid3: '', huid4: '', huidWt: 1.25, huid2Wt: 0.5, ...ORDER },
    };
    const rows = tagRowsFromView([{ tags: [tag] }], 'G');
    expect(tagsBodyFor(rows, 0)![0]).toMatchObject({
      ...{ ...ORDER, empCode: 'E07', huid2: 'HU2', huidWt: 1.25, huid2Wt: 0.5 },
    });
    // Without its number the order's key does not go, so the order is open again.
    rows[0]!.ordNo = '';
    expect(tagsBodyFor(rows, 0)![0]).not.toHaveProperty('ordSrno');
    // The next row is a new tag: it copies neither the order nor the weights (CommPassAdd, :9022-9090).
    expect(rows[1]).toMatchObject({ ordNo: '', empCode: '', huid2: '', huidWt: '' });
  });

  it('PUR-111: a picked order fills item, design, size, karigar and its key (:10040-10053)', () => {
    const picked = {
      ...{ code: '00012', name: 'ASHA', itCode: 'ORG', srNo: 3, year: '2026-2027', book: 'SO' },
      ...{ acCode: 'C9', lcCode: '02', design: 'D7', size: '12', krCode: 'AK' },
    };
    expect(withOrder(row, picked)).toMatchObject({
      ...{ ...ORDER, itCode: 'ORG', designNo: 'D7', itmSize: '12', krCode: 'AK' },
    });
  });

  it('PUR-144: F1 in GrWt adds the four weights, only when the first is typed (:9992-9995)', () => {
    expect(grossFromHuIds({ ...row, huidWt: '1.25', huid2Wt: '0.5', huid4Wt: '0.125' })).toBe(
      '1.875',
    );
    expect(grossFromHuIds({ ...row, huid2Wt: '0.5' })).toBeNull();
  });
});
