import { describe, expect, it } from 'vitest';
import { hiddenColumnSet, resolveRoundingPolicy } from '@datacare/core';
import {
  blankIssuedLine,
  issuedLineFromSaved,
  issuedLineFromTag,
  issuedLinePayload,
  issuedLinePreview,
  editIssuedLine,
  typeIssuedNet,
  walkIssuedMrp,
} from '../lib/saleReturnIssued';

const policy = resolveRoundingPolicy();
const TAG = {
  TAG_NO: 'ORG00009',
  IT_CODE: 'ORG',
  ITM_PCS: 1,
  ITM_GWT: 4,
  ITM_NWT: 4,
  ITM_RATE: 6000,
  OTH_AMT: 40,
  ITM_MRP: 25000,
};
const picked = issuedLineFromTag(blankIssuedLine('G'), TAG, 'G');

describe('SRT-131: a given MRP tag on a company that hides the Mrp column (TR_SALE_RTN.cs:6951-6991)', () => {
  it('is a labour of the MRP without any rate', () => {
    const row = walkIssuedMrp(picked, hiddenColumnSet(['Mrp']));
    const preview = issuedLinePreview(row, policy, 'N', true);
    expect(preview).toEqual({ metal: 0, labour: 25000, labourRate: 0, net: 25000 });
    expect(issuedLinePayload(row, preview)).toMatchObject({
      tagNo: 'ORG00009',
      rate: 0,
      labourType: 'G',
      labourRate: 0,
      labourFixed: 25000,
    });
  });
  it('stays an MRP row where the company shows Mrp', () => {
    const row = walkIssuedMrp(picked, hiddenColumnSet(['Style']));
    expect(row).toBe(picked);
    expect(issuedLinePreview(row, policy, 'N', true).net).toBe(25000);
  });
  it('reopens with rate 0, so an unchanged save keeps LBR_RATE 0', () => {
    const row = issuedLineFromSaved({
      tagNo: 'ORG00009',
      itCode: 'ORG',
      grossWt: 4,
      netWt: 4,
      labourType: 'G',
      labourRate: 0,
      labourFixed: 25000,
    });
    expect(issuedLinePreview(row, policy, 'N', true)).toMatchObject({
      labour: 25000,
      labourRate: 0,
    });
  });
});

describe('SRT-130: a typed NetAmt changes the labour (CommPassTotal, column 24, TR_SALE_RTN.cs:6982-7090)', () => {
  const view = (line: ReturnType<typeof blankIssuedLine>) =>
    issuedLinePreview(line, policy, 'N', true);
  const row = (code: string, rate: string) => ({
    ...blankIssuedLine(code),
    itCode: 'ORG',
    grossWt: '4',
    netWt: '4',
    rate: '1500',
    labourRate: rate,
    otherAmount: '50',
  });
  const typed = (line: ReturnType<typeof blankIssuedLine>, net: string) =>
    typeIssuedNet(line, view(line), net);

  it('gives the difference to LbrAmt, paise too, and its rate back', () => {
    // 4 x 1,500 = 6,000 and 50 other: 6,300.50 leaves 250.50, 62.625 a gram.
    const line = typed(row('G', '100'), '6300.5');
    const preview = view(line);
    expect(preview).toMatchObject({ metal: 6000, labour: 250.5, net: 6300.5 });
    expect(preview.labourRate).toBeCloseTo(62.63, 1);
    expect(issuedLinePayload(line, preview)).toMatchObject({ labourFixed: 250.5 });
    // Reopened, the stored paise stay; a new weight prices the labour again.
    const { labour, labourRate } = preview;
    const saved = issuedLineFromSaved({
      ...issuedLinePayload(line, preview),
      metalAmount: 6000,
      labourFixed: labour,
      labourRate,
    });
    expect(view(saved).net).toBe(6300.5);
    expect(view(editIssuedLine(saved, 'labourRate', '100')).labour).toBe(400);
  });
  it('a K rate is per kg, so the row prices the same again', () => {
    expect(view(typed(row('K', '50000'), '6300')).labourRate).toBe(62500);
  });
  it('no labour rate stays none; a price below the metal leaves no labour; the MRP is the net', () => {
    expect(view(typed(row('G', ''), '6300'))).toMatchObject({ labour: 250, labourRate: 0 });
    expect(view(typed(row('G', '100'), '5000'))).toMatchObject({ labour: 0, net: 6050 });
    expect(typed(picked, '100')).toBe(picked);
  });
  it('an unchanged or empty cell changes nothing', () => {
    const line = row('G', '100');
    expect(typed(line, String(view(line).net))).toBe(line);
    expect(typed(line, '')).toBe(line);
  });
});
