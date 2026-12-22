import { describe, expect, it } from 'vitest';
import { unsupportedOrderEdit } from '../src/modules/sales/orderLifecyclePolicy.js';

/**
 * TR_SALE_ORD saves and deletes an order whatever its old metal cells hold (NextDm TR_SALE_ORD.cs:8925-9088, :9654-9746):
 * no check reads OLD_GL, SL_PR_DETL, SL_ORD_ADJ or MAIN_STOCK. What the save makes of typed old metal without rows is
 * in salesOrderOldMetal.db.test.ts and salesOrderLinkedPurchase.db.test.ts. The Tour Order editor keeps its refusal.
 */
describe('order edit guard', () => {
  it('never refuses a Sales Order for its old metal, settlement or stock rows', () => {
    for (const [gl, rcut] of [
      [5, 5],
      [8, 5],
      [3, 5],
    ])
      expect(
        unsupportedOrderEdit({ SL_ORD_DATA: [{ OLD_GL: gl, RCUT_FINE: rcut }] }, true),
      ).toBeUndefined();
    expect(
      unsupportedOrderEdit(
        { SL_ORD_ADJ: [{ ORD_SIGN: '-' }], MAIN_STOCK: [{ SR_NO: 9 }], SL_PR_DETL: [{}] },
        true,
      ),
    ).toBeUndefined();
  });

  it('refuses a Tour Order with rows its editor cannot rebuild', () => {
    expect(unsupportedOrderEdit({ SL_ORD_ADJ: [{ ORD_SIGN: '+' }] }, false)).toBeUndefined();
    expect(unsupportedOrderEdit({ SL_ORD_ADJ: [{ ORD_SIGN: '-' }] }, false)).toBeDefined();
    expect(unsupportedOrderEdit({ SL_PR_DETL: [{}] }, false)).toBeDefined();
    expect(unsupportedOrderEdit({ UPI_DATA: [{}] }, false)).toBeDefined();
  });
});
