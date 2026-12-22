import { describe, expect, it } from 'vitest';
import { blankApprovalLine } from '../components/ApprovalGrid';
import { DEFAULT_APPROVAL_ROW_SETTINGS, workApprovalRow } from '../lib/approvalRow';
import {
  applyApprovalStones,
  approvalTagStones,
  repriceTagStones,
  workApprovalStone,
} from '../lib/approvalStones';

/** Figures worked by hand from TR_APR_ISU.cs CommPassTotal_Idtl (:2902-2988) and MSG_RowColChange (:6985-7028). */
describe('Approval Isu stones', () => {
  it('works a typed stone: conversion weight, amount by P/W, labour and net', () => {
    // Weight 1.250 fills the empty KrWt; ConWt = 1.250 x 0.20 = 0.250; ItAmt = 1.250 x 400 = 500.00;
    // LbrAmt = 3 pcs x 15 = 45.00; NetAmt = 545.00.
    expect(
      workApprovalStone({
        itCode: 'dia01',
        pcs: '3',
        grossWt: '1.250',
        conPct: '0.20',
        rateType: 'w',
        rate: '400',
        lbrRate: '15',
      }),
    ).toMatchObject({
      itCode: 'DIA01',
      rateType: 'W',
      karigarWt: '1.25',
      conWt: '0.25',
      karigarConWt: '0.25',
      amount: '500',
      lbrAmount: '45',
      netAmount: '545',
    });
  });

  it('prices by pieces for P, and a KrWt does not fill the Weight on this form', () => {
    // P: 4 pcs x 125 = 500; :2905-2912 fills KrWt from Weight only, so the Weight stays empty.
    const stone = workApprovalStone({
      itCode: 'RUBY',
      pcs: '4',
      karigarWt: '0.5',
      rateType: 'P',
      rate: '125',
    });
    expect(stone).toMatchObject({ amount: '500', netAmount: '500', karigarWt: '0.5' });
    expect(Number(stone.grossWt || 0)).toBe(0);
  });

  it('passes the sums to LsWt, NetWt, OthAmt and through the row to Fine', () => {
    // GrWt 10.000, ConWt 0.250 + 0.100 = 0.350: LsWt 0.350, NetWt 9.650; OthAmt 545 + 200 = 745.00;
    // Fine = 9.650 x (91.60 + 0) / 100 = 8.8394 -> 8.839.
    const line = {
      ...blankApprovalLine(),
      itCode: 'GOLD',
      grossWt: '10',
      netWt: '10',
      touch: '91.6',
    };
    const next = applyApprovalStones(line, [
      { itCode: 'DIA01', conWt: '0.25', netAmount: '545' },
      { itCode: 'RUBY', conWt: '0.1', netAmount: '200' },
    ]);
    expect(next).toMatchObject({ lessWt: '0.35', netWt: '9.65', otherAmount: '745.00' });
    expect(workApprovalRow(next, line, DEFAULT_APPROVAL_ROW_SETTINGS).fineWt).toBe('8.839');
  });

  it('leaves the row as it is when the sums are 0, as when the last stone is taken off', () => {
    // :2954-2988 writes each cell only for a sum that is not 0.
    const line = { ...blankApprovalLine(), grossWt: '10', lessWt: '0.35', otherAmount: '745.00' };
    expect(applyApprovalStones(line, [{}])).toEqual(line);
  });

  it('prices a picked tag with the party rate, in whole rupees', () => {
    // :5172-5194: DIA01 at the party's 410 instead of the tag's 400: 1.255 x 410 = 514.55 -> Math.Round = 515;
    // + labour 45 = 560. RUBY has no party rate: 1.250 x 402 = 502.5 -> 502 (Math.Round goes to the even rupee).
    const [dia, ruby] = approvalTagStones(
      [
        {
          itCode: 'DIA01',
          grossWt: '1.255',
          rateType: 'W',
          rate: '400',
          amount: '502',
          lbrAmount: '45',
        },
        { itCode: 'RUBY', grossWt: '1.25', rateType: 'W', rate: '402', amount: '502.5' },
      ],
      { DIA01: 410 },
    );
    expect(dia).toMatchObject({ rate: '410', amount: '515', netAmount: '560' });
    expect(ruby).toMatchObject({ rate: '402', amount: '502', netAmount: '502' });
  });
});

describe("the party's stone rates arriving after the pick (:5172-5194)", () => {
  const tag = (isrNo: string) => ({
    isrNo,
    itCode: 'DIA',
    grossWt: '0.25',
    rateType: 'W',
    rate: '5000',
    amount: '1250',
    lbrAmount: '25',
    netAmount: '1275',
  });
  const picked = [tag('1'), tag('2'), tag('3')];

  it('prices an untouched stone as the pick does, and nothing without a rate', () => {
    expect(repriceTagStones(picked, picked, { DIA: 410 })?.[0]).toMatchObject({
      rate: '410',
      amount: '102',
      netAmount: '127',
    });
    expect(repriceTagStones(picked, picked, { OTHER: 410 })).toBeUndefined();
  });

  it('keeps a typed weight, a typed rate, a removed and an added stone', () => {
    const typedWeight = { ...tag('1'), grossWt: '0.3' };
    const typedRate = { ...tag('3'), rate: '600' };
    const added = { itCode: 'DIA', grossWt: '1', rate: '5000' };
    const rows = repriceTagStones([typedWeight, typedRate, added], picked, { DIA: 410 });
    expect(rows).toHaveLength(3);
    // 0.3 x 410 = 123; + 25 labour = 148.
    expect(rows?.[0]).toMatchObject({
      grossWt: '0.3',
      rate: '410',
      amount: '123',
      netAmount: '148',
    });
    expect(rows?.[1]).toBe(typedRate);
    expect(rows?.[2]).toBe(added);
  });
});
