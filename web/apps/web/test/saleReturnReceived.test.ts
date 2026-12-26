import { describe, expect, it } from 'vitest';
import { resolveRoundingPolicy, type SaleReturnGridRules } from '@datacare/core';
import {
  applyReceivedStones,
  blankReceivedLine,
  importedLine,
  itemChosen,
  leaveReceivedCell,
  pickedBillLine,
  RECEIVED_COLUMNS,
  receivedLength,
  receivedLinePayload,
  savedReceivedLine,
  type ReceivedKey,
} from '../lib/saleReturnReceived';
import { recalcReturnStone } from '../lib/saleReturnStones';

const rules: SaleReturnGridRules = {
  amountType: 'N',
  fineShown: false,
  labourWithGhat: true,
  labourRateFromAmount: false,
  policy: resolveRoundingPolicy({ LBR_ROF: 0 }),
};
const type = (line = blankReceivedLine(), typed: Array<[ReceivedKey, string]> = []) =>
  typed.reduce((at, [key, value]) => leaveReceivedCell(at, key, value, rules), line);

const SOLD = {
  IT_CODE: 'GLD22',
  TAG_NO: 'ORG00010',
  SR_NO: 2,
  OLD_SRNO: 2,
  itemName: 'GOLD 22',
  pcs: 1,
  grossWt: 5.5,
  netWt: 5,
  rate: 0,
  labourCode: 'G',
  labourRate: 0,
  labourAmount: 25000,
  mrp: 0,
  totalAmount: 25000,
  net: 25000,
};

describe('Sales Return received line', () => {
  it('a new row has one piece and the company LType, G without one (TR_SALE_RTN.cs:3777-3797)', () => {
    expect(blankReceivedLine()).toMatchObject({ pcs: '1', labourCode: 'G' });
    expect(blankReceivedLine('N').labourCode).toBe('N');
  });

  it('shows the cells as the desktop formats them and sends them', () => {
    const line = type(undefined, [
      ['itCode', 'GLD22'],
      ['grossWt', '10.25'],
      ['netWt', '10'],
      ['rate', '6123.45'],
      ['labourRate', '237.5'],
    ]);
    // Round(10.25 x 237.5 = 2434.375) = 2434 on the gross weight (:4913-4914); 61234 + 2434 = 63668.
    expect(line).toMatchObject({
      grossWt: '10.250',
      metalAmount: '61234.00',
      labourAmount: '2434.00',
      netAmount: '63668.00',
    });
    expect(receivedLinePayload(line)).toMatchObject({
      labourType: 'G',
      labourRate: 237.5,
      labourFixed: 2434,
      lineTotal: 63668,
      lineNet: 63668,
    });
  });

  it('a tag sold as one labour amount comes back with it (SRT-107, :16474-16477)', () => {
    const line = importedLine(SOLD);
    expect(line).toMatchObject({ labourRate: '', labourAmount: '25000.00', netAmount: '25000.00' });
    expect(receivedLinePayload(line)).toMatchObject({
      labourFixed: 25000,
      lineNet: 25000,
      oldSrNo: 2,
      tagNo: 'ORG00010',
    });
    // The F1 pick works the row out and keeps it too (:4891-4918).
    expect(pickedBillLine(SOLD, rules).netAmount).toBe('25000.00');
  });

  it('SRT-097: a sold line without a karigar fine brings back the fine the sale took out (Ac_Stock.cs:108)', () => {
    const sale = { ...SOLD, touch: 91.6, westPct: 8, fine: 4.98 };
    const loose = receivedLinePayload(importedLine({ ...sale, karigarTouch: 92, karigarFine: 0 }));
    expect(loose).toMatchObject({ touch: 91.6, westPct: 8, fineWt: 4.98 });
    // A karigar fine is copied with its touch, as on the desktop (TR_SALE_RTN.cs:16464-16470).
    const tagged = { ...sale, karigarTouch: 92, karigarWestPct: 0, karigarFine: 4.6 };
    expect(receivedLinePayload(importedLine(tagged))).toMatchObject({ touch: 92, fineWt: 4.6 });
  });

  it('an imported MRP line and a taxed line keep the sold total (:16487-16499)', () => {
    expect(
      importedLine({ ...SOLD, labourAmount: 0, mrp: 9999, totalAmount: 9999, net: 9999 }),
    ).toMatchObject({ mrp: '9999.00', tagMrp: '9999.00', netAmount: '9999.00' });
    const taxed = importedLine({ ...SOLD, lineTaxPct: 3, totalAmount: 25750, net: 25000 });
    expect(taxed).toMatchObject({ totalAmount: '25000.00', taxPct: '', netAmount: '25000.00' });
  });

  it('a reopened row is not worked out again until a cell is left', () => {
    const saved = {
      itCode: 'GLD22',
      tagNo: 'N',
      pcs: 1,
      grossWt: 4,
      netWt: 4,
      rate: 1000,
      metalAmount: 4000,
      storedLabourCode: 'N',
      storedLabourRate: 50,
      labourAmount: 210,
      totalAmount: 4210,
      netAmount: 4210,
      vchSrno: 77,
    };
    const line = savedReceivedLine(saved);
    expect(line).toMatchObject({ labourCode: 'N', labourAmount: '210.00', netAmount: '4210.00' });
    expect(receivedLinePayload(line)).toMatchObject({
      vchSrno: 77,
      labourFixed: 210,
      lineNet: 4210,
    });
    // Another cell leaves the typed amount, a weight too, until LRate changes (SRT-106, TR_SALE_RTN.cs:4891-4918).
    expect(type(line, [['otherAmount', '10']]).netAmount).toBe('4220.00');
    expect(type(line, [['grossWt', '4.5']]).labourAmount).toBe('210.00');
  });

  it('choosing an item of another product clears the tag (:4137-4179)', () => {
    const line = { ...blankReceivedLine(), tagNo: 'ORG00001', prCode: 'OR', tagType: 'G' };
    const same = itemChosen(line, { code: 'A', name: 'Ring', PR_CODE: 'OR', TAG_TYPE: 'G' });
    expect(same).toMatchObject({ itCode: 'A', remark: 'Ring', tagNo: 'ORG00001' });
    expect(itemChosen(line, { code: 'B', name: 'Chain', PR_CODE: 'CH', TAG_TYPE: 'G' }).tagNo).toBe(
      '',
    );
  });

  it('a picked bill line keeps its tag when its own item is resolved again (B261)', () => {
    const sold = importedLine({ IT_CODE: 'GLD22', TAG_NO: 'SRP000004', itType: 'O', net: 60080 });
    const gold = { code: 'GLD22', name: 'GOLD', IT_TYPE: 'O', TAG_TYPE: 'G', PR_CODE: 'GO' };
    expect(itemChosen(sold, gold).tagNo).toBe('SRP000004');
    const other = itemChosen({ ...sold, itCode: 'SLV' }, { ...gold, code: 'SLV', PR_CODE: 'SI' });
    expect(other.tagNo).toBe('');
  });

  it('stones go to OthWt and OthAmt and lower the net (:3414-3489)', () => {
    // 5 pcs, 0.500 g x 0.2 = 0.100 to take off; 0.500 x 3000 = 1500.
    const stone = recalcReturnStone({
      IT_CODE: 'STN',
      IT_PCS: '5',
      IT_GWT: '0.5',
      IT_CON_PRC: '0.2',
      IT_RATE: '3000',
    });
    expect(stone).toMatchObject({ KR_WT: 0.5, IT_CON_WT: 0.1, IT_AMT: 1500, IT_NET_AMT: 1500 });
    const line = applyReceivedStones(
      type(undefined, [
        ['itCode', 'GLD22'],
        ['grossWt', '10'],
        ['rate', '1000'],
      ]),
      [stone],
      rules,
    );
    // 10 - 0.1 = 9.9 g x 1000 = 9900, + 1500.
    expect(line).toMatchObject({
      otherWt: '0.100',
      netWt: '9.900',
      otherAmount: '1500.00',
      netAmount: '11400.00',
    });
    expect(receivedLinePayload(line).stones).toHaveLength(1);
  });

  it('KrWt takes the whole typed weight and keeps a value it already had (:3414-3425)', () => {
    const typed = ['1', '1.', '1.5'].reduce(
      (row, text) => recalcReturnStone({ ...row, IT_GWT: text }, {}),
      {} as Record<string, unknown>,
    );
    expect(typed).toMatchObject({ KR_WT: 1.5, IT_GWT: '1.5' });
    expect(recalcReturnStone({ ...typed, IT_GWT: '2' }, typed).KR_WT).toBe(1.5);
  });

  it('a stone priced by pieces, and labour by pieces only (:3440-3475)', () => {
    expect(
      recalcReturnStone({
        IT_PCS: '4',
        IT_GWT: '0.3',
        IT_RATE_TYPE: 'P',
        IT_RATE: '25',
        IT_LBR_RATE: 5,
      }),
    ).toMatchObject({ IT_AMT: 100, IT_LBR_AMT: 20, IT_NET_AMT: 120 });
    expect(recalcReturnStone({ IT_PCS: '4', IT_RATE: '25' }).IT_AMT).toBe(100);
  });
});

describe('the received grid cells take the desktop number of characters (SRT-091, TR_SALE_RTN.cs:4427-4511)', () => {
  it('text cells, Pcs and the figures', () => {
    const length = Object.fromEntries(
      RECEIVED_COLUMNS.map((column) => [column.key, receivedLength(column)]),
    );
    expect(length).toMatchObject({
      itCode: 5,
      tagNo: 15,
      remark: 50,
      tblCode: 3,
      designNo: 20,
      itmSize: 20,
      huid: 10,
      labourCode: 1,
      karigarName: 5,
      pcs: 8,
    });
    for (const column of RECEIVED_COLUMNS)
      if (column.places !== undefined && column.key !== 'pcs') expect(length[column.key]).toBe(10);
  });
});
