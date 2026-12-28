import { describe, expect, it } from 'vitest';
import {
  columnTotal,
  editCell,
  leaveCell,
  leavesGroup,
  proposedTagNo,
  rowFine,
  withCompanyLabour,
  withItem,
  workCosts,
  type ItemFacts,
  type WorkContext,
} from '../app/(app)/txn/tag-opening/tagOpeningWork';
import {
  blank,
  fromSaved,
  lineInput,
  newRow,
  type Line,
} from '../app/(app)/txn/tag-opening/tagOpeningLine';
import { visibleTagColumns } from '../app/(app)/txn/tag-opening/tagOpeningColumns';
import { withHelpPick } from '../app/(app)/txn/tag-opening/tagCellHelp';

/**
 * The Tag Opening / Only Tag Entry row (docs/parity/functions/tag-opening.md). The figures are worked by hand from
 * CommPassAdd (NextDm TR_TAG_OPBL.cs:5452-5530), CommPassTotal (:6290-7040) and the item cell (:8015-8140).
 */
const shown: WorkContext = { lbrWithGht: true, hiddenPurity: [], mainMrpShown: false };
const hidden: WorkContext = { ...shown, hiddenPurity: ['touch', 'westPct'] };
const row = (cells: Partial<Line> = {}): Line => ({ ...blank('G'), ...cells });
const type = (line: Line, cells: Array<[keyof Line, string]>, ctx = shown): Line =>
  leaveCell(
    cells.reduce((at, [key, value]) => editCell(at, key, value, ctx), line),
    ctx,
  );
const ITEM: ItemFacts = {
  itCode: 'GR22',
  itName: 'GENTS RING',
  lbrRate: 450,
  lbrPct: 0,
  touch: 91.6,
  westPct: 0,
  rateType: '1',
  prCode: 'GR',
  tagType: 'A',
  bagWt: 0.35,
  tagHead: 'GRA1',
  nextSerial: 8,
};
const plain = visibleTagColumns([]);

describe('a new row (CommPassAdd)', () => {
  it('TOP-019: has one piece, the company labour type and no counter', () => {
    expect(newRow('N', undefined, plain, { touch: '', westPct: '' })).toMatchObject({
      pcs: '1',
      lbrType: 'N',
      tblCode: '',
    });
  });

  it('TOP-020: brings down the marked cells of the row above and no other', () => {
    const mark = (name: string) => ({ name, newName: name, visible: true, repeat: true });
    const columns = visibleTagColumns([
      ...['Counter', 'Size', 'KrCod', 'LType', 'LbrRate'].map(mark),
      // Marked but hidden: the cursor empties the cell again (:5567-5590).
      { ...mark('KrTouch'), visible: false },
      { name: 'LbrAmt', newName: 'LbrAmt', visible: true, repeat: false },
    ]);
    const above = row({
      itCode: 'GR22',
      tblCode: '007',
      itmSize: '16',
      karigarName: 'RAM',
      lbrType: 'P',
      lbrRate: '450.00',
      lbrAmt: '4500.00',
      grossWt: '10',
      karigarTouch: '92',
    });
    const next = newRow('G', above, columns, { touch: '', westPct: '' });
    expect(next).toEqual(
      row({
        tblCode: '007',
        itmSize: '16',
        karigarName: 'RAM',
        lbrType: 'P',
        lbrRate: '450.00',
      }),
    );
  });

  it('takes the touch and wastage of the lot once it has one (:5483-5489)', () => {
    expect(newRow('G', undefined, plain, { touch: '92', westPct: '1.5' })).toMatchObject({
      karigarTouch: '92.00',
      karigarWestPct: '1.50',
    });
  });
});

describe('the fine and the weights', () => {
  it('TOP-023: 10 g at 91.6 is 9.160 with Touch shown, and 10.000 with Touch and West% hidden', () => {
    const cells: Array<[keyof Line, string]> = [
      ['grossWt', '10'],
      ['netWt', '10'],
    ];
    const line = row({ touch: '91.60', westPct: '2.00' });
    expect(rowFine(type(line, cells))).toBe(9.36);
    const net = type(line, cells, hidden);
    expect([net.touch, net.westPct]).toEqual(['', '']);
    expect(rowFine(net)).toBe(10);
  });

  it('a cell that is no weight leaves a hidden touch and the saved fine as they are', () => {
    const saved = fromSaved({ itCode: 'GR22', vchSrno: 7, netWt: 10, touch: 91.6, fineWt: 9.16 });
    const edited = type(saved, [['itmSize', '18']], hidden);
    // ITM_TOUCH reopens as "0.00" (NextDm TR_TAG_OPBL.cs:10317).
    expect(edited.touch).toBe('91.60');
    expect(rowFine(edited)).toBe(9.16);
  });

  it('TOP-040: GhtWt = 10 x 2.5 / 100 = 0.250, and the fine takes it: 10.250 x 91.6 / 100 = 9.389', () => {
    const line = type(row(), [
      ['grossWt', '10'],
      ['netWt', '10'],
      ['ghtPct', '2.5'],
      ['touch', '91.6'],
    ]);
    expect(line.ghtWt).toBe('0.250');
    expect(rowFine(line)).toBe(9.389);
  });
});

describe('TOP-043: amounts, cost, margin and MRP (:6859-7018)', () => {
  const weights: Array<[keyof Line, string]> = [
    ['grossWt', '10.5'],
    ['netWt', '10'],
    ['karigarOthWt', '0.5'],
  ];

  it('ItAmt by rate type: karigar fine 10 x 61005 / 10 = 61005; K / 1000 = 610; P pieces x rate', () => {
    // KrNwt = 10.5 - 0.5 = 10, and with no karigar touch KrFine = KrNwt = 10.
    const amount = (rateType: string, rate = '61005') =>
      type(row({ rateType, pcs: '2' }), [...weights, ['rate', rate]]).itmAmt;
    expect(amount('1')).toBe('61005.00');
    expect(amount('K')).toBe('610.00');
    expect(amount('P', '750')).toBe('1500.00');
    expect(amount('', '6100.5')).toBe('61005.00');
  });

  it('KrLAmt by L Type, PrCost and TagCost their sum, and Mrp from the margin', () => {
    // G: gross 10.5 x 45 = 472.5 -> 472 (half to even). Cost 472 + 28 + 61000 = 61500; + 10 % = 67650.
    const line = type(row({ rateType: '1' }), [
      ...weights,
      ['rate', '61000'],
      ['karigarLbrRate', '45'],
      ['karigarOthAmt', '28'],
      ['itmMargin', '10'],
    ]);
    expect(line).toMatchObject({
      itmAmt: '61000.00',
      karigarLbrAmt: '472.00',
      karigarCost: '61500.00',
      tagCost: '61500.00',
      mrp: '67650.00',
    });
  });

  it('a typed Mrp stands until the margin changes, and a typed PrCost without amounts stays', () => {
    const line = type(row({ karigarCost: '1200' }), [
      ['itmMargin', '25'],
      ['mrp', '1999'],
    ]);
    expect(line).toMatchObject({ karigarCost: '1200', tagCost: '', mrp: '1999' });
    expect(type(line, [['itmMargin', '50']]).mrp).toBe('1800.00');
  });

  it('MainMrp from the main margin while its column shows', () => {
    const line = row({ karigarCost: '1000', mainMarginPct: '20' });
    expect(workCosts(line, shown).mainMrp).toBe('');
    expect(workCosts(line, { ...shown, mainMrpShown: true }).mainMrp).toBe('1200.00');
  });

  it('a voucher read back keeps its prices when a cell is left unchanged', () => {
    const saved = fromSaved({
      itCode: 'GR22',
      vchSrno: 7,
      karigarCost: 1000,
      tagCost: 1000,
      itmMargin: 10,
      mrp: 1500,
    });
    // ITM_MRP reopens as "0.00" (NextDm TR_TAG_OPBL.cs:10346).
    expect(leaveCell(saved, shown).mrp).toBe('1500.00');
  });

  it('V17-01: a reopened row shows the decimals of the desktop, 0 as an empty cell', () => {
    // DISPLAY_DATA, NextDm TR_TAG_OPBL.cs:10293-10346: weights and fine "0.000", purity, labour and prices "0.00".
    const saved = fromSaved({
      itCode: 'GR22',
      vchSrno: 7,
      pcs: 1,
      grossWt: 5,
      lessWt: 0,
      netWt: 5,
      touch: 92,
      fineWt: 4.6,
      lbrRate: 500,
      lbrAmt: 2500,
      mrp: 500,
      hallmarkIdWt: 5,
    });
    expect(saved).toMatchObject({
      pcs: '1',
      grossWt: '5.000',
      lessWt: '',
      netWt: '5.000',
      touch: '92.00',
      fineWt: '4.600',
      lbrRate: '500.00',
      lbrAmt: '2500.00',
      mrp: '500.00',
      hallmarkIdWt: '5.000',
    });
    // The save sends the same figures.
    expect(lineInput(saved)).toMatchObject({ grossWt: 5, netWt: 5, touch: 92, mrp: 500 });
    // A figure stored with more decimals than the format goes back as it was.
    expect(lineInput(fromSaved({ itCode: 'GR22', touch: 91.666 }))).toMatchObject({
      touch: 91.666,
    });
  });
});

describe('the item of a row (:8015-8140)', () => {
  const at = (line: Line, others: Line[] = [], columns = plain) =>
    withItem([...others, line], others.length, ITEM, 'N', columns, shown);

  it('TOP-026: a new row shows its number at once, one after the grid rows above', () => {
    expect(at(row({ itCode: 'GR22' }))).toMatchObject({ tagNo: 'GRA100008', tagNoProposed: true });
    const above = row({ itCode: 'GR22', tagNo: 'GRA100011', tagNoProposed: true });
    expect(at(row({ itCode: 'GR22' }), [above]).tagNo).toBe('GRA100012');
    expect(proposedTagNo({ ...ITEM, prCode: '' }, [])).toBe('');
  });

  it('C10: a BagWt and a labour type typed while the item was being read stay', () => {
    const asked = row({ itCode: 'GR22' });
    const shows = [...plain, { key: 'bagWt', caption: 'BagWt' }] as typeof plain;
    const late = { ...asked, bagWt: '0.35', lbrType: 'P' };
    expect(withItem([late], 0, ITEM, 'N', shows, shown, asked)).toMatchObject({
      bagWt: '0.35',
      lbrType: 'P',
    });
    // An untouched cell takes the item's.
    expect(withItem([asked], 0, { ...ITEM, bagWt: 0.2 }, 'N', shows, shown, asked)).toMatchObject({
      bagWt: '0.200',
      lbrType: 'N',
    });
  });

  it('a typed number stays, and typing over a proposed one makes it a typed one', () => {
    const line = at(row({ itCode: 'GR22', tagNo: 'MY-1' }));
    expect([line.tagNo, line.tagNoProposed]).toEqual(['MY-1', undefined]);
    expect(lineInput(editCell(at(row()), 'tagNo', 'MY-2', shown)).tagNoProposed).toBeUndefined();
  });

  it('proposes labour, touch and L Type into blank cells, and the bag weight only while its column shows', () => {
    expect(at(row({ lbrRate: '500' }))).toMatchObject({
      lbrRate: '500',
      touch: '91.60',
      lbrType: 'N',
      bagWt: '',
    });
    const withBag = visibleTagColumns([{ name: 'BagWt', newName: 'BagWt', visible: true }]);
    expect(at(row(), [], withBag).bagWt).toBe('0.350');
  });

  it('TOP-024: a saved tag moves only within its group; another product number is made at the save', () => {
    const saved = fromSaved({
      itCode: 'GR18',
      vchSrno: 7,
      tagNo: 'GRB100001',
      prCode: 'GR',
      tagType: 'B',
      lbrRate: 0,
    });
    expect(leavesGroup(saved, 'GR22')).toBe(false);
    expect(leavesGroup(saved, 'SR22')).toBe(true);
    expect(leavesGroup(row(), 'SR22')).toBe(false);
    const moved = at({ ...saved, itCode: 'GR22' });
    // No proposals for a saved row (:8074, :8088): only its number goes.
    expect(moved).toMatchObject({ tagNo: '', tagType: 'A', lbrRate: '', touch: '' });
  });
});

describe('the helps and the total line', () => {
  it('TOP-032: a design gives touch and labour to a new row, only size, style and karigar to a saved one', () => {
    const design = {
      code: 'D-7',
      style: 'PLAIN',
      size: '16',
      karigar: 'RAM',
      designImageId: 'IMG7',
      touch: 92,
      westPct: 0,
      lbrPct: 0,
      lbrRate: 450,
    };
    const taken = { designNo: 'D-7', itmStyle: 'PLAIN', itmSize: '16', karigarName: 'RAM' };
    expect(withHelpPick(row(), 'design', design, shown)).toMatchObject({
      ...taken,
      touch: '92.00',
      lbrRate: '450.00',
    });
    expect(withHelpPick(row({ vchSrno: 7 }), 'design', design, shown)).toMatchObject({
      ...taken,
      touch: '',
      lbrRate: '',
    });
    expect(withHelpPick(row(), 'design', design, hidden).touch).toBe('');
  });

  it('TOP-052: totals pieces, weights, fine and amounts, and nothing else (:5406-5448)', () => {
    const lines = [
      row({ pcs: '1', grossWt: '10.5', netWt: '10', touch: '91.6', lbrAmt: '450' }),
      row({ pcs: '2', grossWt: '5.25', netWt: '5', touch: '91.6', lbrAmt: '225.5' }),
    ];
    const total = (key: Parameters<typeof columnTotal>[1]) => columnTotal(lines, key);
    // 9.160 + 4.580 = 13.740
    expect(
      ['pcs', 'grossWt', 'netWt', 'fine', 'lbrAmt', 'touch', 'itmSize'].map((key) =>
        total(key as 'pcs'),
      ),
    ).toEqual(['3', '15.750', '15.000', '13.740', '675.50', '', '']);
  });
});

describe('B361: a changed gross weight works the karigar weight out again (CommPassTotal, :6417-6432, :6605-6625)', () => {
  // A tag of 5 g as it was saved: KrTouch 92 and KrWst% 2 give KrFine 5 x 94 / 100 = 4.7.
  const saved = (cells: Record<string, unknown> = {}) =>
    fromSaved({
      tagNo: 'GRA100001',
      vchSrno: 7,
      itCode: 'GR22',
      grossWt: 5,
      netWt: 5,
      karigarNetWt: 5,
      karigarTouch: 92,
      karigarWestPct: 2,
      karigarFine: 4.7,
      ...cells,
    });

  it('5 g to 6 g gives KrNwt 6 and KrFine 5.64', () => {
    const line = type(saved(), [['grossWt', '6']]);
    expect(line).toMatchObject({ netWt: '6.000', karigarNetWt: '6.000', karigarFine: '5.640' });
    expect(lineInput(line)).toMatchObject({ netWt: 6, karigarNetWt: 6, karigarFine: 5.64 });
  });

  it('is saved also when the cursor never left the cell', () => {
    const line = editCell(saved(), 'grossWt', '6', shown);
    // KrFine goes blank and the save works it out from the new weight (tagKarigarColumns).
    expect(lineInput(line)).toMatchObject({ grossWt: 6, karigarNetWt: 6, karigarFine: undefined });
  });

  it('takes KrOthWt off, and not LsWt: 6 - 0.4 = 5.6 with LsWt 1', () => {
    expect(
      type(saved({ karigarOthWt: 0.4, karigarNetWt: 4.6, lessWt: 1, netWt: 4 }), [
        ['grossWt', '6'],
      ]),
    ).toMatchObject({ netWt: '5.000', karigarNetWt: '5.600' });
    expect(type(saved({ lessWt: 1, netWt: 4, karigarNetWt: 4 }), [['grossWt', '6']])).toMatchObject(
      {
        netWt: '5.000',
        karigarNetWt: '6.000',
      },
    );
  });

  it('a KrNwt typed by hand stays when the same gross is entered again, or another cell is left', () => {
    const typed = saved({ karigarNetWt: 4.9, karigarFine: 4.6 });
    const same = type(typed, [
      ['grossWt', ''],
      ['grossWt', '5'],
    ]);
    expect(same).toMatchObject({ karigarNetWt: '4.900', karigarFine: '4.600' });
    expect(type(typed, [['remark', 'X']])).toMatchObject({ karigarNetWt: '4.900' });
  });

  it('a KrNwt typed after the new gross stays', () => {
    const line = type(type(saved(), [['grossWt', '6']]), [['karigarNetWt', '5.8']]);
    expect(leaveCell(line, shown)).toMatchObject({ karigarNetWt: '5.800', karigarFine: '5.452' });
  });

  it('the karigar labour and the cost follow: 6 g x 45 = 270', () => {
    const line = type(saved({ lbrType: 'N', karigarLbrRate: 45, karigarLbrAmt: 225 }), [
      ['grossWt', '6'],
    ]);
    expect(line).toMatchObject({ karigarLbrAmt: '270.00', karigarCost: '270.00' });
  });

  it('a saved tag that is only opened stays as it was saved', () => {
    const line = saved({ karigarNetWt: 4.9 });
    expect(lineInput(line)).toEqual(lineInput(leaveCell(line, shown)));
    expect(lineInput(line)).not.toHaveProperty('grossApplied');
  });
});

it('B354: a row whose item was typed before the company settings came takes the company labour type', () => {
  const typed = { ...blank(''), itCode: 'GR22', grossWt: '10' };
  const own = { ...typed, lbrType: 'P' };
  const kept = { ...typed, vchSrno: 7 };
  expect(withCompanyLabour([typed, own, kept], 'N').map((line) => line.lbrType)).toEqual([
    ...['N', 'P', ''],
  ]);
  expect(withCompanyLabour([typed], '')[0]).toMatchObject({ itCode: 'GR22', lbrType: 'G' });
});
