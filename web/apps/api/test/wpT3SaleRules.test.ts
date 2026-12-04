import { describe, expect, it } from 'vitest';
import { tagScanRate } from '../src/modules/sales/saleTagScan.js';
import {
  amountLimitEdition,
  creditNoteValueMessage,
  minLabourMessage,
  partyAmountLimitRefusal,
  upiIdUsedMessage,
} from '../src/modules/sales/saleSaveChecks.js';
import { approvalImportLabour } from '../src/modules/sales/approvalImport.js';
import {
  postedSaleLine,
  saleLineBasis,
  saleLineBasisQuantity,
} from '../src/modules/sales/saleLinePosting.js';
import { resolveRoundingPolicy } from '@datacare/core';
import { orderCashLimitMessage } from '../src/modules/sales/salesOrderSaveChecks.js';
import { saleStockSet } from '../src/modules/sales/saleStockRows.js';

describe('saleStockSet (B27, Ac_Stock.cs:104-121)', () => {
  const ctx = {
    key: { CO_CODE: '01', VCH_NO: '00001' },
    vchDate: new Date('2026-06-15T00:00:00Z'),
    bookPolicy: { vchType: 'SL', bookName: 'SALES' },
    acCode: 'P1',
    mainUser: 'u',
  };
  const line = {
    SR_NO: 1,
    IT_CODE: 'GLD01',
    TAG_NO: 'T1',
    VCH_SRNO: 7,
    ITM_GWT: 10.5,
    ITM_NWT: 10,
    ITM_MRP: 99,
    TAG_COST: 5,
    EMP_CODE: 'E1',
    ITM_LOT: 'L1',
    ISU_NO: '00009',
  };
  const old = { SR_NO: 1, IT_CODE: 'OG', NET_AMT: 900, ITM_NWT: 2 };
  const set = (companyType: string) =>
    saleStockSet({
      companyType,
      details: [line],
      oldMetal: [old],
      weightOf: () => ({ grossWt: 11, netWt: 10.4 }),
      acItemOf: () => 'ACI01',
      ctx,
    });
  it('writes 3, the approval stock-back 5 and old metal 4 for any company but P', () => {
    const rows = set('');
    expect(rows.map((r) => [r.SR_NO, r.IT_CODE, r.TAG_NO, r.ITM_GWT])).toEqual([
      [3, 'GLD01', 'T1', 11],
      [5, 'GLD01', 'T1', 10.5],
      [4, 'OG', 'N', undefined],
    ]);
    expect(rows[2]!.KR_COST).toBe(900);
  });
  it('writes 1 (AC_ITEM, no tag, the line weights, MRP and cost 0) and 2 for a P company, no stock-back', () => {
    const rows = set('p');
    expect(
      rows.map((r) => [
        r.SR_NO,
        r.IT_CODE,
        r.TAG_NO,
        r.VCH_SRNO,
        r.ITM_GWT,
        r.ITM_MRP,
        r.KR_COST,
        r.EMP_CODE,
        r.ITM_LOT,
      ]),
    ).toEqual([
      [1, 'ACI01', '', 0, 10.5, 0, 0, '', ''],
      [2, 'OG', 'N', 0, undefined, 0, 0, '', ''],
    ]);
  });
});

/** WP-T3 pure rules, expected values worked from the cited desktop lines. */
describe('tagScanRate (TR_SALE.cs:12545-12579)', () => {
  it('converts the group rate by rate type', () => {
    expect(tagScanRate('G', 0, true, 72345, undefined)).toBe(7234.5); // Round(72345 / 10, 2)
    expect(tagScanRate('K', 0, true, 72.3456, undefined)).toBe(723); // Round(72.3456 x 10, 0)
    expect(tagScanRate('1', 0, true, 905.5, undefined)).toBe(906); // Round(905.5, 0), half to even
    expect(tagScanRate('1', 0, true, 904.5, undefined)).toBe(904);
  });
  it('prefers the voucher date rate and falls back to the rate view', () => {
    expect(tagScanRate('G', 0, true, undefined, 71000)).toBe(7100);
    expect(tagScanRate('G', 0, true, 72000, 71000)).toBe(7200);
  });
  it('does not touch the cell for an MRP tag, without a rate view, or for another rate type', () => {
    expect(tagScanRate('G', 12500, true, 72000, 71000)).toBeUndefined();
    expect(tagScanRate('G', 0, false, 72000, 71000)).toBeUndefined();
    expect(tagScanRate('', 0, true, 72000, 71000)).toBeUndefined();
  });
  it('blanks the cell when the group has no rate', () => {
    expect(tagScanRate('G', 0, true, undefined, undefined)).toBeNull();
    expect(tagScanRate('G', 0, true, 0, undefined)).toBeNull();
  });
});

describe('partyAmountLimitRefusal (TR_SALE.cs:14930-14966)', () => {
  const message =
    ' You Cant Save Entry Because This Party Amount Os Limit Is 50000...Please Change It';
  it('measures a party without ledger rows by the bill alone', () => {
    expect(partyAmountLimitRefusal(50000, null, 61800)).toBe(message);
    expect(partyAmountLimitRefusal(50000, null, 50000)).toBeNull();
  });
  it('nets a credit balance off the bill and adds a debit balance to it', () => {
    expect(partyAmountLimitRefusal(50000, 20000, 61800)).toBeNull(); // 61,800 - 20,000 = 41,800
    expect(partyAmountLimitRefusal(50000, -10000, 41000)).toBe(message); // 10,000 + 41,000 = 51,000
  });
  it('is off without a positive limit', () => {
    expect(partyAmountLimitRefusal(0, null, 1e9)).toBeNull();
  });
  it('runs in the A and E editions only (TR_SALE.cs:14920 MsSoftType)', () => {
    expect(amountLimitEdition(undefined)).toBe(false);
    expect(amountLimitEdition('A')).toBe(true);
    expect(amountLimitEdition('E')).toBe(true);
    expect(amountLimitEdition('L')).toBe(false);
  });
});

describe('desktop texts', () => {
  it('copies the messages verbatim', () => {
    expect(creditNoteValueMessage(1000)).toBe(
      'Cant Insert Mor Then CreditNot Value CreditNot Value Is 1000 Please Insert Less Value...',
    );
    expect(creditNoteValueMessage(1234.5)).toContain('Is 1234.5 Please');
    expect(upiIdUsedMessage('SL', '00003')).toBe(
      'This UpiId already Exist In Book No =  SL AND VchNo = 00003 Please Change Upi Id ...',
    );
    expect(minLabourMessage(10)).toBe('You Cant Insert Lbr% Less then  10....');
    expect(orderCashLimitMessage(1000, 800, 1100)).toBe(
      'Cash Recieved Limit Amount = 1000 \r\nOld Ledr Value Is 800 \r\nAnd Total Cash Amount Is 1100 You Can Not Receive More Then Cash Limit ...',
    );
  });
});

describe('approvalImportLabour (B114, TR_SALE.cs:20245-20257)', () => {
  it('carries the rate with its LBR_TYPE, per piece for P, and a rate-less amount as fixed', () => {
    expect(approvalImportLabour('G', 500)).toEqual({
      labourType: 'per_gram',
      labourRate: 500,
      labourBasis: 'G',
    });
    expect(approvalImportLabour('K', 45000)).toEqual({
      labourType: 'per_gram',
      labourRate: 45000,
      labourBasis: 'K',
    });
    expect(approvalImportLabour('P', 75)).toEqual({
      labourType: 'per_piece',
      labourRate: 75,
      labourBasis: 'P',
    });
  });
  it('copies column 25 as the approval stored it, blank included, with a fixed amount or no labour (:20249)', () => {
    // :20249 val[i, 25] = APR LBR_TYPE as stored; a blank code stays blank (CommPassTotal's default branch prices it).
    expect(approvalImportLabour('', 500)).toEqual({
      labourType: 'per_gram',
      labourRate: 500,
      labourBasis: '',
    });
    // :20253-20257: a zero LBR_RATE leaves the copied LBR_AMT as a fixed amount; its LType is kept beside it.
    expect(approvalImportLabour('G', 0, 1250)).toEqual({
      labourType: 'fixed',
      labourRate: 0,
      labourFixed: 1250,
      labourBasis: 'G',
    });
    expect(approvalImportLabour('k', 0, 900)).toEqual({
      labourType: 'fixed',
      labourRate: 0,
      labourFixed: 900,
      labourBasis: 'K',
    });
    expect(approvalImportLabour('G', 0)).toEqual({ labourRate: 0, labourBasis: 'G' });
    expect(approvalImportLabour('', 0)).toEqual({ labourRate: 0, labourBasis: '' });
  });
});

describe('saleLineBasis and the posted labour (B114, B36, B120; TR_SALE.cs:11084-11127)', () => {
  const policy = resolveRoundingPolicy({});
  const line = { itCode: 'X', pcs: 2, grossWt: 6.75, netWt: 6.6, touch: 91.6, rate: 7000 };
  const labour = (extra: Record<string, unknown>) =>
    postedSaleLine(
      { ...line, ...extra } as any,
      6.046,
      7000,
      'N',
      saleLineBasis(extra as any, ''),
      policy,
      true,
    ).labour;
  it('takes the line LBR_TYPE before the legacy vocabulary', () => {
    expect(saleLineBasis({ labourType: 'per_gram', labourBasis: 'g' }, 'N')).toBe('G');
    expect(saleLineBasis({ labourType: 'per_gram' }, 'G')).toBe('N');
    expect(saleLineBasis({ labourType: 'percentage' }, 'G')).toBe('G');
    expect(saleLineBasis({ labourType: 'per_piece', labourBasis: 'G' }, '')).toBe('P');
    // Another stored code is kept (CommPassTotal's default branch computes it on net + ghat).
    expect(saleLineBasis({ labourType: 'per_gram', labourBasis: 'w' }, '')).toBe('W');
    expect(() => saleLineBasis({ labourType: 'per_gram', labourBasis: 'XY' }, '')).toThrow(
      /labourBasis/,
    );
  });
  it('posts G on gross, K per kilogram, N on net', () => {
    expect(labour({ labourType: 'per_gram', labourRate: 450, labourBasis: 'G' })).toBe(3038);
    expect(labour({ labourType: 'per_gram', labourRate: 45000, labourBasis: 'K' })).toBe(297);
    expect(labour({ labourType: 'per_gram', labourRate: 450 })).toBe(2970);
    expect(labour({ labourType: 'fixed', labourFixed: 1250 })).toBe(1250);
  });
  it('G107/B36: a fixed LbrAmt keeps the LType beside it; without one the row has the company type (:9135)', () => {
    // TR_SALE.cs:15425 saves column 25 whatever priced the amount; a typed LbrAmt with LBR_RATE 0 is not recomputed
    // (CommPassTotal :11072-11077 prices only a non-zero, changed rate).
    expect(saleLineBasis({ labourType: 'fixed', labourBasis: 'P' }, 'G')).toBe('P');
    expect(saleLineBasis({ labourType: 'fixed', labourBasis: 'k' }, 'G')).toBe('K');
    expect(saleLineBasis({ labourType: 'fixed' }, 'G')).toBe('G');
    expect(saleLineBasis({}, 'N')).toBe('N');
  });
  it('B114: a blank column 25 is kept blank and priced by the default branch, (net + ghat) x rate (:11099-11100)', () => {
    expect(saleLineBasis({ labourType: 'per_gram', labourBasis: '' }, 'G')).toBe('');
    expect(saleLineBasis({ labourType: 'percentage', labourBasis: ' ' }, 'G')).toBe('');
    expect(saleLineBasis({ labourType: 'fixed', labourBasis: '' }, 'G')).toBe('');
    // A per-piece rate is P whatever the cell says.
    expect(saleLineBasis({ labourType: 'per_piece', labourBasis: '' }, 'G')).toBe('P');
    // 6.6 g net + 0.5 g ghat with LBR_WITH_GHT 'N': the blank code's default branch (:11099-11100) is
    // Math.Round((6.6 + 0.5) x 450, 0) = 3,195; the N basis would be 6.6 x 450 = 2,970.
    const ghat = { ...line, ghtWt: 0.5, labourType: 'per_gram', labourRate: 450 } as const;
    const posted = (basis: string) =>
      postedSaleLine(
        { ...ghat, labourBasis: basis } as any,
        6.5,
        7000,
        'N',
        saleLineBasis({ ...ghat, labourBasis: basis } as any, 'G'),
        policy,
        false,
      ).labour;
    expect(posted('')).toBe(3195);
    expect(posted('N')).toBe(2970);
  });
});

describe('saleLineBasisQuantity: what LBR_RATE_GEN divides LBR_AMT by (TR_SALE.cs:11138-11186)', () => {
  // 2 pieces, 6.75 g gross, 6.6 g net, 0.5 g ghat.
  const line = { pcs: 2, grossWt: 6.75, netWt: 6.6, ghtWt: 0.5 };
  it('P pieces (:11182), K (net + ghat) / 1000 (:11163)', () => {
    expect(saleLineBasisQuantity(line, 'P')).toBe(2);
    expect(saleLineBasisQuantity(line, 'K')).toBeCloseTo(0.0071, 12);
  });
  it('N net + ghat, or net alone when LBR_WITH_GHT is N (:11167-11179)', () => {
    expect(saleLineBasisQuantity(line, 'N', true)).toBeCloseTo(7.1, 12);
    expect(saleLineBasisQuantity(line, 'N', false)).toBe(6.6);
  });
  it('G, blank and any other code: the gross weight, the switch default branch (:11159-11160)', () => {
    expect(saleLineBasisQuantity(line, 'G')).toBe(6.75);
    expect(saleLineBasisQuantity(line, '')).toBe(6.75);
    expect(saleLineBasisQuantity(line, 'W')).toBe(6.75);
  });
});
