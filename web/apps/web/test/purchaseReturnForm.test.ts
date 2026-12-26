import { describe, expect, it } from 'vitest';
import {
  blank,
  changedLineFields,
  discountOfLabour,
  gridTotals,
  isSavedLine,
  leaveCell,
  lineCommand,
  lineFromView,
  linesFromPurchase,
  pickItem,
  pickTag,
  skippedRows,
  tagPickLabour,
  typeCell,
  walkHiddenReturnCells,
  type Line,
  type TextKey,
} from '../lib/purchaseReturnForm';

/** Lite TR_KR_ISU.cs line numbers; the figures are worked by hand from its CommPassTotal (:3850-4075). */
const settings = { itemRateDecimals: 2, labourRateFromNet: false };
/** Type a value one key at a time, then leave the cell, as the operator does. */
const type = (line: Line, key: TextKey, value: string): Line => {
  let next = typeCell(line, key, '', settings);
  for (let i = 1; i <= value.length; i++) next = typeCell(next, key, value.slice(0, i), settings);
  return leaveCell(next, settings);
};
const typeAll = (line: Line, cells: Array<[TextKey, string]>): Line =>
  cells.reduce((next, [key, value]) => type(next, key, value), line);
const GOLD = { code: 'GOLD', name: 'GOLD ORNAMENT', IT_TYPE: 'G', RATE_TYPE: 'G' };

/**
 * A line of `GET /purchase-returns/:vchNo` for a per-gram tagged line and an untagged line with the return-only
 * columns. Values follow the desktop rules: fine = (net + ghat) x touch / 100 = 5 x 80 / 100 = 4, metal =
 * 4 x 1500 = 6000, per-gram labour = 5 x 40 = 200, net = 6200 (+ other 0).
 */
const taggedView = {
  srNo: 1,
  itCode: 'GOLD',
  metal: 'G',
  tagNo: 'TGR1',
  vchSrno: 1,
  pcs: 1,
  grossWt: 5.2,
  netWt: 5,
  touch: 80,
  ghtWt: 0,
  westPct: 0,
  fineWt: 4,
  otherFineWt: 0,
  silverFineWt: 0,
  rate: 1500,
  metalAmount: 6000,
  labourType: 'N',
  labourPct: 0,
  labourRate: 40,
  labourAmount: 200,
  otherAmount: 0,
  netAmount: 6200,
  huid: '',
  designNo: '',
  tblCode: '',
  rateType: 'F',
  stones: [],
};
const untaggedView = {
  srNo: 2,
  itCode: 'GOLD',
  metal: '',
  tagNo: '',
  vchSrno: 0,
  pcs: 2,
  grossWt: 2.5,
  netWt: 2.5,
  touch: 80,
  fineWt: 2,
  rate: 1900,
  metalAmount: 3800,
  labourAmount: 0,
  otherAmount: 25,
  netAmount: 3825,
  lotNo: 'LT1',
  commissionAmount: 12.5,
  prCode: 'PC',
  stones: [],
};

describe('purchase return form: reopen and save', () => {
  it('sends an unchanged loaded line back as loaded, without read-only or blank fields', () => {
    const line = lineFromView(taggedView);
    expect(changedLineFields(line)).toEqual([]);
    const {
      srNo: _sr,
      netAmount: _net,
      stones: _stones,
      huid: _h,
      designNo: _d,
      tblCode: _t,
      ...kept
    } = taggedView;
    expect(lineCommand(line)).toEqual(kept);
  });

  it('keeps the fields the grid never shows, and a stored blank code stays blank', () => {
    const command = lineCommand(lineFromView({ ...untaggedView, rateType: '', labourType: 'G' }));
    expect(command).toMatchObject({
      otherAmount: 25,
      lotNo: 'LT1',
      commissionAmount: 12.5,
      prCode: 'PC',
      fineWt: 2,
      metalAmount: 3800,
      metal: '',
      rateType: '',
      labourType: 'G',
    });
    // A blank tag is omitted so the writer stores the desktop "N".
    expect(command).not.toHaveProperty('tagNo');
  });

  it('PRT-205, 207: a stored G line shows its L Rate and is sent back with its type', () => {
    const line = lineFromView({
      ...taggedView,
      labourType: 'G',
      labourRate: 100,
      labourAmount: 520,
    });
    expect(line).toMatchObject({ lType: 'G', making: '100.00', labourAmount: '520.00' });
    expect(lineCommand(line)).toMatchObject({
      labourType: 'G',
      labourRate: 100,
      labourAmount: 520,
    });
    // PRT-208: a new rate charges on gross again, 5.2 x 110 = 572.
    expect(type(line, 'making', '110').labourAmount).toBe('572.00');
  });

  it('PRT-083, 094: a changed gross moves net, fine and labour and keeps the item amount', () => {
    const line = type(lineFromView(taggedView), 'grossWt', '6');
    // net 6, fine 6 x 80% = 4.8, labour 6 x 40 = 240; ItAmt stays 6,000 until the rate is typed.
    expect(line).toMatchObject({
      netWt: '6.000',
      fineWt: '4.800',
      metalAmount: '6000.00',
      labourAmount: '240.00',
      netAmount: '6240.00',
    });
    expect(lineCommand(line)).toMatchObject({
      grossWt: 6,
      netWt: 6,
      fineWt: 4.8,
      metalAmount: 6000,
      labourAmount: 240,
      tagNo: 'TGR1',
      vchSrno: 1,
    });
    expect(type(line, 'rate', '1600').metalAmount).toBe('7680.00');
  });

  it('clearing a cell sends a zero, not the loaded figure and not a value for the server to work out', () => {
    const cleared = type(type(lineFromView(taggedView), 'making', ''), 'labourAmount', '');
    expect(lineCommand(cleared)).toMatchObject({ labourRate: 0, labourAmount: 0 });
  });

  it('a different tag drops the loaded tag serial', () => {
    const command = lineCommand(type(lineFromView(taggedView), 'tagNo', 'TGR2'));
    expect(command.tagNo).toBe('TGR2');
    expect(command).not.toHaveProperty('vchSrno');
  });
});

describe('purchase return form: new lines', () => {
  it('matches the G198 whole-rupee fixture and sends every cell as it stands', () => {
    const line = typeAll(pickItem(blank(), GOLD), [
      ['pcs', '1'],
      ['grossWt', '10.25'],
      ['netWt', '10'],
      ['touch', '91.6'],
      ['rate', '6123.45'],
      ['lType', 'N'],
      ['making', '237.5'],
    ]);
    // fine 9.16; 9.16 x 6,123.45 = 56,090.802 -> 56,091; 10 x 237.5 = 2,375.
    expect(line).toMatchObject({
      fineWt: '9.160',
      metalAmount: '56091.00',
      labourAmount: '2375.00',
      netAmount: '58466.00',
    });
    expect(lineCommand(line)).toMatchObject({
      itCode: 'GOLD',
      itDesc: 'GOLD ORNAMENT',
      metal: 'G',
      rateType: 'G',
      pcs: 1,
      grossWt: 10.25,
      netWt: 10,
      fineWt: 9.16,
      rate: 6123.45,
      metalAmount: 56091,
      labourType: 'N',
      labourRate: 237.5,
      labourAmount: 2375,
    });
  });

  it('PRT-080 to 082: the item rate type prices the row', () => {
    const priced = (RATE_TYPE: string, rate: string) =>
      typeAll(pickItem(blank(), { ...GOLD, RATE_TYPE }), [
        ['pcs', '2'],
        ['grossWt', '100'],
        ['touch', '90'],
        ['rate', rate],
      ]).metalAmount;
    expect(priced('P', '150')).toBe('300.00');
    expect(priced('1', '800')).toBe('7200.00');
    expect(priced('K', '80000')).toBe('7200.00');
    expect(priced('G', '80')).toBe('7200.00');
  });

  it('an item code that was never resolved leaves the amount to the writer', () => {
    const line = typeAll({ ...blank(), itCode: 'SILV' }, [
      ['grossWt', '100'],
      ['rate', '80000'],
    ]);
    const command = lineCommand(line);
    expect(command).not.toHaveProperty('metalAmount');
    expect(command).not.toHaveProperty('rateType');
  });

  it('PRT-050, 143: a row starts without pieces; a row with labour alone is kept, one with pieces alone is told', () => {
    expect(blank().pcs).toBe('');
    const labourOnly = type(pickItem(blank(), GOLD), 'labourAmount', '500');
    const piecesOnly = type(pickItem(blank(), GOLD), 'pcs', '3');
    expect(isSavedLine(labourOnly)).toBe(true);
    expect(isSavedLine(piecesOnly)).toBe(false);
    expect(skippedRows([labourOnly, piecesOnly, blank()])).toEqual([2]);
    // PRT-142: weights and an amount without an item code (:5090).
    const noItem = { ...labourOnly, itCode: '' };
    expect(isSavedLine(noItem)).toBe(false);
    expect(skippedRows([noItem])).toEqual([1]);
  });
});

describe('purchase return form: import (PRT-096 to 103)', () => {
  const bill = (patch: Record<string, unknown> = {}) => ({
    itCode: 'GOLD',
    itDesc: 'GOLD ORNAMENT',
    tagNo: 'TGR1',
    vchSrno: 1,
    pcs: 1,
    grossWt: 10.5,
    netWt: 10,
    touch: 92,
    fineWt: 9.2,
    rate: 6000,
    rateType: 'G',
    metal: 'G',
    metalAmount: 60000,
    lType: 'G',
    labourRate: 100,
    labourAmount: 1050,
    otherAmount: 25,
    bagWt: 0.75,
    designNo: 'D1',
    mrp: 999,
    ...patch,
  });
  it('copies the original figures, with Oth = gross - net and no design', () => {
    const [first, second] = linesFromPurchase([bill(), bill({ tagNo: 'TGR2' })], settings);
    expect(second).toMatchObject({
      tagNo: 'TGR2',
      lessWt: '0.500',
      fineWt: '9.200',
      metalAmount: '60000.00',
      lType: 'G',
      making: '100.00',
      labourAmount: '1050.00',
      otherAmount: '25.00',
      netAmount: '61075.00',
      bagWt: '0.750',
      rateType: 'G',
      designNo: '',
    });
    // The first row is the one the cursor is on, so the form calculates it: 9.2 x 6,000 = 55,200.
    expect(first).toMatchObject({ metalAmount: '55200.00', netAmount: '56275.00' });
  });
  it('PRT-104: every imported line has its NetAmt and counts in the total, not only the first', () => {
    // 55,200 + 1,050 + 25 (the calculated first row) and 60,000 + 1,050 + 25 (the copied second one).
    const lines = linesFromPurchase([bill(), bill({ tagNo: 'TGR2' })], settings);
    expect(lines.map((line) => line.netAmount)).toEqual(['56275.00', '61075.00']);
    expect(gridTotals(lines).netAmount).toBe(117350);
  });
  it('leaves out lines without a net weight', () => {
    expect(linesFromPurchase([bill({ netWt: 0 })], settings)).toEqual([]);
  });
});

describe('a tag picked on Purchase Rtn (TR_KR_ISU.cs:3405-3465)', () => {
  const tag = {
    code: 'ORG4',
    VCH_SRNO: 1,
    IT_CODE: 'GOLD',
    IT_NAME: 'GOLD ORNAMENT',
    IT_TYPE: 'G',
    RATE_TYPE: '1',
    ITM_PCS: 1,
    ITM_GWT: 10.5,
    KR_OTH_WT: 0.5,
    KR_NET_WT: 10,
    ITM_GHT_WT: 0.2,
    KR_TOUCH: 92,
    KR_WEST_PRC: 0,
    KR_FINE: 9.25,
    KR_OTH_AMT: 25,
    LBR_TYPE: 'G',
    KR_LBR_RATE: 100,
    KR_LBR_AMT: 1050,
    ITM_MRP: 0,
    KR_COST: 0,
    ITM_AMT: 5000,
    DESIGN_IMG_ID: 'IMG7',
  };
  it('PRT-040 to 043: takes the amount, ghat, rate type and design image of the tag', () => {
    const line = pickTag(blank(), tag, settings);
    expect(line).toMatchObject({
      ghtWt: '0.200',
      fineWt: '9.250',
      metalAmount: '5000.00',
      labourAmount: '1050.00',
      netAmount: '6075.00',
      rate: '',
      rateType: '1',
    });
    expect(lineCommand(line)).toMatchObject({
      vchSrno: 1,
      rateType: '1',
      designImgId: 'IMG7',
      fineWt: 9.25,
      metalAmount: 5000,
      rate: 0,
    });
    expect(pickTag(blank(), { ...tag, ITM_MRP: 9000 }, settings).metalAmount).toBe('9000.00');
    expect(pickTag(blank(), { ...tag, ITM_MRP: 9000, KR_COST: 7000 }, settings).metalAmount).toBe(
      '7000.00',
    );
  });
  it('PRT-080: a web purchase marker P or A is not a rate type; the item decides (TR_PURC.cs:10208, :13010)', () => {
    const marked = (RATE_TYPE: string, ITEM_RATE_TYPE: string) =>
      type(pickTag(blank(), { ...tag, RATE_TYPE, ITEM_RATE_TYPE }, settings), 'rate', '1500');
    // Fine 9.25 x 1500; the same per 10 g; one piece x 1500 only for an item priced per piece.
    expect(marked('P', 'G')).toMatchObject({ rateType: 'G', metalAmount: '13875.00' });
    expect(marked('A', '1')).toMatchObject({ rateType: '1', metalAmount: '1388.00' });
    expect(marked('P', 'P').rateType).toBe('P');
    expect(marked('K', 'G').rateType).toBe('K');
  });
  it('blanks a hidden GhtWt as the Enter walk does, and labour on the net weight follows (PRT-257, :3677-3700)', () => {
    const line = pickTag(
      blank(),
      { ...tag, BAG_WT: 0.5, LBR_TYPE: 'N', KR_LBR_RATE: 100, KR_LBR_AMT: 1020 },
      settings,
    );
    // (10 + 0.2) x 100 = 1,020 before the walk, 10 x 100 = 1,000 after it. The fine of the tag stays: with a purity it is
    // worked out only when net, touch or west% changes (:3895-3927). BagWt stands after NetAmt, where the walk ends.
    expect(line).toMatchObject({ ghtWt: '0.200', labourAmount: '1020.00', fineWt: '9.250' });
    const walked = walkHiddenReturnCells(line, new Set(['GHTWT', 'BAGWT']), settings);
    expect(walked).toMatchObject({ labourAmount: '1000.00', fineWt: '9.250', bagWt: '0.500' });
    expect(Number(walked.ghtWt)).toBe(0);
    expect(walkHiddenReturnCells(line, new Set(['BAGWT']), settings)).toBe(line);
  });

  it('PRT-078, 094: a new touch moves the fine, a new L Rate the labour', () => {
    const line = pickTag(blank(), tag, settings);
    // (10 + 0.2) x 91% = 9.282; gross 10.5 x 120 = 1,260.
    expect(type(line, 'touch', '91').fineWt).toBe('9.282');
    expect(type(line, 'making', '120').labourAmount).toBe('1260.00');
  });
});

describe('purchase return form: totals', () => {
  it('PRT-068, 109: the total row, the unpriced fine and the discount on labour', () => {
    const priced = typeAll(pickItem(blank(), GOLD), [
      ['grossWt', '10'],
      ['rate', '6000'],
      ['lType', 'N'],
      ['making', '101'],
    ]);
    const fineOnly = typeAll(pickItem(blank(), { ...GOLD, IT_TYPE: 'S' }), [
      ['grossWt', '50'],
      ['touch', '90'],
    ]);
    const totals = gridTotals([priced, fineOnly]);
    expect(totals).toMatchObject({
      grossWt: 60,
      fineWt: 55,
      metalAmount: 60000,
      labourAmount: 1010,
      netAmount: 61010,
      unpricedGold: 0,
      unpricedSilver: 45,
    });
    expect(discountOfLabour(totals.labourAmount, 5)).toBe('50.50');
  });
});

describe('B232: the tag pick labour (TR_KR_ISU.cs:3430-3431, :3457-3458)', () => {
  // A Purchase tag-grid tag (purchaseTagGrid.ts writes KR_LBR_RATE 0): Win(2) ORG00004 on the Lite desktop,
  // LBR_TYPE G, LBR_RATE 100, LBR_AMT 550 for 5.5 g; the return row shows LRate 100.00.
  it('takes LBR_RATE / LBR_AMT when the tag has no karigar labour', () => {
    expect(tagPickLabour({ LBR_RATE: 100, LBR_AMT: 550, KR_LBR_RATE: 0, KR_LBR_AMT: 0 })).toEqual({
      making: '100.00',
      labourAmount: '550.00',
    });
  });
  it('keeps KR_LBR_RATE / KR_LBR_AMT when the tag has them (opening and karigar tags)', () => {
    expect(
      tagPickLabour({ LBR_RATE: 100, LBR_AMT: 550, KR_LBR_RATE: 40, KR_LBR_AMT: 180 }),
    ).toEqual({ making: '40.00', labourAmount: '180.00' });
  });
  it('leaves the cells blank for a tag with no labour at all', () => {
    expect(tagPickLabour({ LBR_RATE: 0, LBR_AMT: 0, KR_LBR_RATE: 0 })).toEqual({
      making: '',
      labourAmount: '',
    });
  });
});
