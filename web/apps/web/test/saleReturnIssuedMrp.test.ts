import { describe, expect, it } from 'vitest';
import { hiddenColumnSet, resolveRoundingPolicy } from '@datacare/core';
import {
  blankIssuedLine,
  issuedLineFromSaved,
  issuedLineFromTag,
  issuedLinePayload,
  issuedLinePreview,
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
