import { describe, expect, it } from 'vitest';
import {
  resolveRoundingPolicy,
  saleItemAmountWhole,
  saleReturnIssuedAmountBasis,
  saleReturnLabourAmount,
  saleReturnLabourRateFor,
  saleReturnSettlement,
  salesReturnRoundingPolicy,
} from '../src/index.js';

/**
 * G202 vectors. Every expected figure is worked by hand from TR_SALE_RTN.cs, never computed by the function under test:
 *
 *   BILL_TOTAL (:16381-16429): nAcDrAmt = round(issued net, 0), nAcCrAmt = round(returned net, 0), num = Cr - Dr;
 *   num >= 0 -> column 3 "Payment" = num, tax = round(num x rate / 100, TAX_ROF), total = round(num + tax, 0);
 *   num < 0 -> column 4 "Received" = |num|, no tax, total = |num|.
 *   The issued grid's item amount (CommPassTotal :6799-6825): round(((G ? gross : net) + ghat) x rate, 0).
 */
const policy = salesReturnRoundingPolicy(resolveRoundingPolicy({ TAX_ROF: '2' }));

describe('Sales Return settlement (BILL_TOTAL)', () => {
  it('the Win(2) exchange 046/00002: 6,450 given, 12,900 back, Payment 6,450 on a tax-free book', () => {
    // Given: 1 pc 4 g at 1,500 = 6,000 + labour 450 = 6,450. Back: 2 g at 6,000 = 12,000 + 2 x 450 = 900 = 12,900.
    expect(
      saleReturnSettlement(
        { issuedLineNet: 6450, returnedLineNet: 12900, taxRatePct: 0, interState: false },
        policy,
      ),
    ).toEqual({
      issuedNet: 6450,
      returnedNet: 12900,
      side: 'payment',
      net: 6450,
      tax: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 6450,
    });
  });

  it('taxes the Payment side only: 6,450 at 3% is 193.50 and a total of round(6,643.50, 0) = 6,644 (half to even)', () => {
    expect(
      saleReturnSettlement(
        { issuedLineNet: 6450, returnedLineNet: 12900, taxRatePct: 3, interState: false },
        policy,
      ),
    ).toMatchObject({
      side: 'payment',
      net: 6450,
      tax: 193.5,
      cgst: 96.75,
      sgst: 96.75,
      total: 6644,
    });
    expect(
      saleReturnSettlement(
        { issuedLineNet: 6450, returnedLineNet: 12900, taxRatePct: 3, interState: true },
        policy,
      ),
    ).toMatchObject({ tax: 193.5, cgst: 0, sgst: 0, igst: 193.5, total: 6644 });
  });

  it('the customer pays the difference on the Received side, with no tax (columns 3 rows 2-8 cleared)', () => {
    expect(
      saleReturnSettlement(
        { issuedLineNet: 20000, returnedLineNet: 12900, taxRatePct: 3, interState: false },
        policy,
      ),
    ).toEqual({
      issuedNet: 20000,
      returnedNet: 12900,
      side: 'received',
      net: 7100,
      tax: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 7100,
    });
  });

  it('a return-only voucher is the whole return on the Payment side: 63,609 at 3% = 1,908.27, total 65,517', () => {
    expect(
      saleReturnSettlement(
        { issuedLineNet: 0, returnedLineNet: 63609, taxRatePct: 3, interState: false },
        policy,
      ),
    ).toMatchObject({ side: 'payment', net: 63609, tax: 1908.27, total: 65517 });
  });

  it('rounds each grid to whole rupees, half to even, before netting (:16385-16386)', () => {
    // 100.5 -> 100 and 300.5 -> 300 (Math.Round), so the Payment net is 200, not 200 or 201 from the raw difference.
    expect(
      saleReturnSettlement(
        { issuedLineNet: 100.5, returnedLineNet: 300.5, taxRatePct: 0, interState: false },
        policy,
      ),
    ).toMatchObject({ issuedNet: 100, returnedNet: 300, net: 200, total: 200 });
    // Equal sides: Payment 0.
    expect(
      saleReturnSettlement(
        { issuedLineNet: 500, returnedLineNet: 500, taxRatePct: 3, interState: false },
        policy,
      ),
    ).toMatchObject({ side: 'payment', net: 0, tax: 0, total: 0 });
  });
});

describe('Sales Return items given: the top grid quantity (CommPassTotal :6799-6825)', () => {
  const line = { pcs: 2, grossWt: 12, netWt: 10, ghtWt: 0.5, fineWt: 9.618 };
  it('net + ghat for N and F companies, gross + ghat for G, pieces for RATE_TYPE P', () => {
    expect(saleReturnIssuedAmountBasis(line, 'N')).toEqual({ quantity: 10.5, rateDivisor: 1 });
    // F does not price the given item on fine: the top grid has no F branch.
    expect(saleReturnIssuedAmountBasis(line, 'F')).toEqual({ quantity: 10.5, rateDivisor: 1 });
    expect(saleReturnIssuedAmountBasis(line, 'G')).toEqual({ quantity: 12.5, rateDivisor: 1 });
    expect(saleReturnIssuedAmountBasis(line, 'N', 'P')).toEqual({ quantity: 2, rateDivisor: 1 });
    expect(saleReturnIssuedAmountBasis(line, 'N', '1')).toEqual({
      quantity: 10.5,
      rateDivisor: 10,
    });
    expect(saleReturnIssuedAmountBasis(line, 'G', 'K')).toEqual({
      quantity: 12.5,
      rateDivisor: 1000,
    });
  });
  it('the Win(2) given item: 4 g at 1,500 is 6,000', () => {
    expect(
      saleItemAmountWhole(saleReturnIssuedAmountBasis({ pcs: 1, grossWt: 4, netWt: 4 }, 'N'), 1500),
    ).toBe(6000);
  });
});

describe("Sales Return labour by the line's LType (CommPassTotal :6922-6960, CommPassTotal_Pr :4975-4993)", () => {
  // 1 pc, 4.25 g gross, 4 g net, 0.1 g ghat; 112.5 per unit.
  const line = { pcs: 1, grossWt: 4.25, netWt: 4, ghtWt: 0.1 };
  it('G and any other code: gross x rate; N: (net + ghat) x rate, ghat off when LBR_WITH_GHT = N; K: /1000; P: pieces', () => {
    // Math.Round(x, 0) is half to even: 4.25 x 112.5 = 478.125 -> 478; 4.1 x 112.5 = 461.25 -> 461.
    expect(saleReturnLabourAmount('G', line, 112.5, true)).toBe(478);
    expect(saleReturnLabourAmount('', line, 112.5, true)).toBe(478);
    expect(saleReturnLabourAmount('N', line, 112.5, true)).toBe(461);
    // 4 x 112.5 = 450 exactly.
    expect(saleReturnLabourAmount('N', line, 112.5, false)).toBe(450);
    // (4 + 0.1) x 112,500 / 1000 = 461.25 -> 461.
    expect(saleReturnLabourAmount('K', line, 112500, true)).toBe(461);
    expect(saleReturnLabourAmount('P', line, 112.5, true)).toBe(112);
  });
  it('a typed LbrAmt gives back its rate: round(amount / quantity, LBR_ROF), 450 on 4 g gross is 112.5 -> 112 (Win(2) 046/00002)', () => {
    const lbr0 = salesReturnRoundingPolicy(resolveRoundingPolicy({ LBR_ROF: '0' }));
    const lbr2 = salesReturnRoundingPolicy(resolveRoundingPolicy({ LBR_ROF: '2' }));
    const given = { pcs: 1, grossWt: 4, netWt: 4 };
    expect(saleReturnLabourRateFor('G', given, 450, true, lbr0)).toBe(112);
    expect(saleReturnLabourRateFor('G', given, 450, true, lbr2)).toBe(112.5);
    expect(saleReturnLabourRateFor('P', given, 450, true, lbr2)).toBe(450);
    // A zero quantity leaves the rate at 0 (the desktop divides only by a non-zero weight, :7104-7144).
    expect(saleReturnLabourRateFor('G', { pcs: 1, grossWt: 0, netWt: 0 }, 450, true, lbr2)).toBe(0);
  });
});
