import { describe, expect, it } from 'vitest';
import {
  cellCount,
  LABOUR_CODE_LOCKS,
  moreFields,
  TAG_COLUMNS,
  visibleTagColumns,
} from '../app/(app)/txn/tag-opening/tagOpeningColumns';
import { labourCodeCells, labourPickCells } from '../app/(app)/txn/tag-opening/tagOpeningGrid';

/**
 * Tag Opening / Only Tag Entry main row (U227). The expected values come from the desktop, not from the web:
 * the column indexes of MSG_CLEAR (NextDm TR_TAG_OPBL.cs:4982-5187), the company column setup (:5385-5400) and the LCode cell
 * (:8993-9062).
 */

/** MSG column index of each caption the web shows, from MSG_CLEAR: mSG[n] widths and mSG[0, n] captions. */
const DESKTOP_COLUMN: Record<string, number> = {
  ItCode: 3,
  OrdNo: 4,
  TagNo: 5,
  Counter: 6,
  Design: 7,
  Style: 8,
  Color: 9,
  Size: 10,
  HuId: 11,
  BagWt: 12,
  Pcs: 13,
  GrWt: 14,
  LsWt: 15,
  NetWt: 16,
  KrOthWt: 17,
  KrNwt: 18,
  'KrGht%': 19,
  KrGht: 20,
  KrTouch: 21,
  'KrWst%': 22,
  KrFine: 23,
  LCode: 24,
  'Ght%': 25,
  GhtWt: 26,
  Touch: 27,
  'West%': 28,
  Fine: 29,
  'Lbr%': 30,
  LType: 31,
  LbrRate: 32,
  LbrAmt: 33,
  OthAmt: 34,
  KrLRate: 35,
  KrLAmt: 36,
  KrOthAmt: 37,
  ItRate: 43,
  ItAmt: 44,
  PrCost: 45,
  TagCost: 46,
  MMargin: 47,
  MainMrp: 48,
  Margin: 49,
  Mrp: 50,
  Image: 51,
  Remark: 52,
  KrCod: 53,
};

describe('Tag Opening main row: the desktop columns in the desktop order', () => {
  it('lists the columns by their desktop index, ItCode first', () => {
    const desktopOrder = Object.entries(DESKTOP_COLUMN)
      .sort(([, a], [, b]) => a - b)
      .map(([name]) => name);
    expect(TAG_COLUMNS.map((column) => column.desktopName)).toEqual(desktopOrder);
    expect(TAG_COLUMNS[0]?.key).toBe('itCode');
    expect(TAG_COLUMNS[2]?.key).toBe('tagNo');
  });

  it('numbers the cells that take the cursor, leaving Fine out', () => {
    const columns = visibleTagColumns([]);
    expect(columns.map((column) => column.caption)).toEqual([
      'Item',
      'Tag No',
      'Ctr',
      'Design',
      'Size',
      'HuId',
      'Pcs',
      'Gross',
      'Ls Wt',
      'Net',
      'LCode',
      'Touch%',
      'Fine',
      'Lbr%',
      'LType',
      'LbrRate',
      'LbrAmt',
      'OthAmt',
      'PrCost',
      'MRP',
      'Image',
      'KrCod',
    ]);
    expect(columns.map((column) => column.cell)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
    expect(cellCount(columns)).toBe(21);
  });
});

describe('Tag Opening main row: the company column setup (TR_TAG_OPBL.cs:5385-5400)', () => {
  const setting = (name: string, visible: boolean, newName = name) => ({ name, newName, visible });

  it('hides a column whose COL_MAST row says N and keeps the cells numbered without a gap', () => {
    const columns = visibleTagColumns([
      setting('Touch', false),
      setting('Fine', false),
      setting('Lbr%', false),
    ]);
    expect(columns.map((column) => column.key)).toEqual([
      'itCode',
      'tagNo',
      'tblCode',
      'designNo',
      'itmSize',
      'hallmarkId',
      'pcs',
      'grossWt',
      'lessWt',
      'netWt',
      'lbrCode',
      'lbrType',
      'lbrRate',
      'lbrAmt',
      'othAmt',
      'karigarCost',
      'mrp',
      'image',
      'karigarName',
    ]);
    expect(columns.map((column) => column.cell)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);
    expect(cellCount(columns)).toBe(19);
  });

  it("shows the company's own caption for a renamed column and keeps the web's for a blank one", () => {
    const columns = visibleTagColumns([
      setting('Mrp', true, 'Sale Mrp'),
      setting('Size', true, ''),
    ]);
    const caption = (key: string) => columns.find((column) => column.key === key)?.caption;
    expect(caption('mrp')).toBe('Sale Mrp');
    expect(caption('itmSize')).toBe('Size');
    expect(caption('grossWt')).toBe('Gross');
  });

  it('never hides ItCode, where the row starts', () => {
    const columns = visibleTagColumns([setting('ItCode', false)]);
    expect(columns[0]?.key).toBe('itCode');
    expect(columns[0]?.cell).toBe(0);
  });

  it("without a row, shows a column the installer's setup shows and keeps one it hides in the more fields", () => {
    const shown = visibleTagColumns([]);
    expect(shown.map((column) => column.desktopName)).not.toContain('Remark');
    const fields = [
      ['remark', 'Remark', 'Remark'],
      ['karigarName', 'Karigar Name', 'KrCod'],
      ['westPct', 'West Pct', 'West%'],
      ['sfNo', 'Sf No'],
    ] as const;
    expect(moreFields(fields, shown, []).map(([key]) => key)).toEqual([
      'remark',
      'westPct',
      'sfNo',
    ]);
  });

  it('TOP-017: a column the company shows is in the row, one it hides is nowhere', () => {
    const settings = [setting('Remark', true, 'Note'), setting('West%', false)];
    const shown = visibleTagColumns(settings);
    expect(shown.find((column) => column.key === 'remark')?.caption).toBe('Note');
    const fields = [
      ['remark', 'Remark', 'Remark'],
      ['westPct', 'West Pct', 'West%'],
    ] as const;
    expect(moreFields(fields, shown, settings)).toEqual([]);
  });
});

describe('Tag Opening LCode: a labour code found in LBR_MAST (TR_TAG_OPBL.cs:8993-9062)', () => {
  /** Gross 5.250, net 5.000 (Ls 0.250), 1 piece, type G, as the desktop sample (C4-tag-opening.md section 3). */
  const row = {
    lbrCodeApplied: '',
    lbrType: 'G',
    lbrRate: '',
    lbrAmt: '',
    lbrPct: '',
    westPct: '',
    ghtPct: '',
    mrp: '',
    pcs: '1',
    grossWt: '5.250',
    netWt: '5.000',
    ghtWt: '',
  };
  const pick = (category: string, value: number, code = 'Z1') => ({ code, category, value });

  it('01 - 1 GM WISE gives the rate and works the labour out on the gross: 5.250 x 450 = 2362.5 -> 2362', () => {
    expect(labourCodeCells(row, pick('01 - 1 GM WISE', 450), true)).toMatchObject({
      lbrCode: 'Z1',
      lbrType: 'G',
      lbrRate: '450.00',
      lbrAmt: '2362.00',
    });
  });

  it('02 gives Lbr%, 04 gives West% and 07 gives Mrp, each "0.00", with no labour rate to work out', () => {
    expect(labourCodeCells(row, pick('02 - LBR % WISE', 12.5), true)).toMatchObject({
      lbrPct: '12.50',
      lbrRate: '',
      lbrAmt: '',
    });
    expect(labourCodeCells(row, pick('04 - WESTAGE % WISE', 3), true).westPct).toBe('3.00');
    expect(labourCodeCells(row, pick('07 - MRP WISE', 15000), true).mrp).toBe('15000.00');
  });

  it('03 - FIX LABOUR gives the amount itself', () => {
    expect(labourCodeCells(row, pick('03 - FIX LABOUR', 700), true)).toMatchObject({
      lbrRate: '',
      lbrAmt: '700.00',
    });
  });

  it('06 - 1 KG WISE sets type K and works out net x rate / 1000: 5.000 x 90000 / 1000 = 450', () => {
    expect(labourCodeCells(row, pick('06 - 1 KG WISE', 90000), true)).toMatchObject({
      lbrType: 'K',
      lbrRate: '90000.00',
      lbrAmt: '450.00',
    });
  });

  it('05 - GHAT % WISE gives Ght% (NextDm :8920-8922)', () => {
    expect(labourCodeCells(row, pick('05 - GHAT % WISE', 2), true)).toEqual({
      lbrCode: 'Z1',
      lbrCodeApplied: 'Z1',
      lbrType: 'G',
      lbrRate: '',
      lbrAmt: '',
      lbrPct: '',
      westPct: '',
      ghtPct: '2.00',
      mrp: '',
    });
  });

  it("a code that differs from the row's own clears the rate, amount, Lbr%, West% and Mrp first", () => {
    const worked = {
      ...row,
      lbrCodeApplied: 'Z1',
      lbrRate: '450.00',
      lbrAmt: '2362.00',
      lbrPct: '5.00',
      westPct: '1.00',
      mrp: '999.00',
    };
    expect(labourCodeCells(worked, pick('03 - FIX LABOUR', 700, 'Z2'), true)).toMatchObject({
      lbrCode: 'Z2',
      lbrRate: '',
      lbrPct: '',
      westPct: '',
      mrp: '',
      lbrAmt: '700.00',
    });
    // The same code again keeps what the row has and only sets the cell its category names.
    expect(labourCodeCells(worked, pick('01 - 1 GM WISE', 450), true)).toMatchObject({
      lbrPct: '5.00',
      westPct: '1.00',
      mrp: '999.00',
      lbrAmt: '2362.00',
    });
  });

  it('a pick from the lookup row also clears the stored fine, as West% may have changed', () => {
    const cells = labourPickCells(
      row,
      { code: 'Z1', name: '01 - 1 GM WISE', LBR_VAL: '450' },
      true,
    );
    expect(cells).toMatchObject({ lbrRate: '450.00', lbrAmt: '2362.00', fineWt: '' });
  });

  it('locks the five cells the labour master gives while a code stands', () => {
    expect([...LABOUR_CODE_LOCKS].sort()).toEqual([
      'lbrAmt',
      'lbrPct',
      'lbrRate',
      'mrp',
      'westPct',
    ]);
  });
});
