import { describe, expect, it } from 'vitest';
import { LEDGER_ZOOM_SCREENS, LEDGER_ZOOM_TARGETS } from '../src/modules/reports/ledgerZoom.js';

/**
 * The Ledger Report's voucher zoom (RP_LEDR.cs DGV_VCH_DoubleClick :10624-11119 and DGV_DETL_DoubleClick :11120-11594)
 * opens the entry form of the clicked row's book family, chosen by BOOK_DATA.MAIN_BOOK. The web opens the same
 * family's screen, and only where that screen can open a voucher by number from the address (`?vchNo=&coBook=`,
 * lib/voucherZoom.ts; Fine Jv reads `?vch=&book=`, txn/fine-jv/page.tsx:163-171). A family whose screen cannot yet
 * answers no target and the row opens nothing, as it did before.
 */
describe('Ledger Report zoom table', () => {
  it('maps the desktop families whose web screen opens a voucher by number', () => {
    const family = (mainBook: string) => {
      const t = LEDGER_ZOOM_TARGETS[mainBook];
      return t ? { path: t.path, form: t.form } : undefined;
    };
    // RP_LEDR.cs:10674 SALES -> TR_SALE, :10865 SALES RETURNE -> TR_SALE_RTN, :10691 PURCHASE -> TR_PURC,
    // :10708 PURC RETURN -> TR_KR_ISU, :11022 TAG PURCHASE -> TR_PURC_HM, :10788 FINE JV -> TR_CONTRA,
    // :10931 TAG TRFR -> TR_TAG_CAN.
    expect(family('SALES')).toEqual({ path: '/txn/sales', form: 'Sales/Sales Invoice' });
    expect(family('SALES RETURNE')).toEqual({
      path: '/txn/sale-return',
      form: 'Sales/Sales Return',
    });
    expect(family('PURCHASE')).toEqual({
      path: '/txn/purchase',
      form: 'Purchase/Purchase Invoice',
    });
    expect(family('PURC RETURN')).toEqual({
      path: '/txn/purchase-return',
      form: 'Purchase/Purchase Return',
    });
    expect(family('TAG PURCHASE')).toEqual({
      path: '/txn/purchase-hm',
      form: 'Purchase/Hallmark Purchase',
    });
    expect(family('FINE JV')).toEqual({
      path: '/txn/fine-jv',
      form: 'Cash / Bank/Fine JV (metal transfer)',
    });
    expect(family('TAG TRFR')).toEqual({
      path: '/txn/tag-transfer',
      form: 'Inventory/Tag Transfer',
    });
    expect(Object.keys(LEDGER_ZOOM_TARGETS).sort()).toEqual([
      'FINE JV',
      'PURC RETURN',
      'PURCHASE',
      'SALES',
      'SALES RETURNE',
      'TAG PURCHASE',
      'TAG TRFR',
    ]);
  });

  it('opens only screens that read the zoom address', () => {
    for (const target of Object.values(LEDGER_ZOOM_TARGETS))
      expect(LEDGER_ZOOM_SCREENS).toContain(target.path);
  });

  it('never maps a family that RP_LEDR does not dispatch (opening, tag generation, stock adjust)', () => {
    for (const mainBook of ['OPSTK', 'TAG OPENING', 'TAG GEN', 'STOCK ADJUST', 'TAG CANCEL'])
      expect(LEDGER_ZOOM_TARGETS[mainBook]).toBeUndefined();
  });

  it('families whose screens cannot open a voucher yet have no target', () => {
    // The desktop opens these (RP_LEDR.cs:10667-11100); the web screens do not read the zoom address yet.
    for (const mainBook of ['CASH REC', 'CASH PAY', 'BANK REC', 'BANK PAY', 'CONTRA', 'WH SALES'])
      expect(LEDGER_ZOOM_TARGETS[mainBook]).toBeUndefined();
  });
});
