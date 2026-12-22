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
      'BANK PAY',
      'BANK REC',
      'CARD ADJUST',
      'CASH PAY',
      'CASH REC',
      'CONTRA',
      'DHIRAN ISSUE',
      'DHIRAN RECEIPT',
      'FINE JV',
      'INTREST RECIVED',
      'JDTR ISU',
      'JDTR REC',
      'KARIGAR ISSUE',
      'KARIGAR RECEIPT',
      'LOAN ISSUE',
      'LOAN REC',
      'OLD ITEM SALES',
      'ORDER CANCEL',
      'OTH COMM',
      'OTH EXP',
      'OTH INC',
      'PAYMENT',
      'PURC RETURN',
      'PURCHASE',
      'RATE CUT',
      'RECEIPT',
      'SALES',
      'SALES ORDER',
      'SALES RETURNE',
      'TAG PURCHASE',
      'TAG TRFR',
      'TOUR SALES',
      'WH RTN',
      'WH SALES',
    ]);
  });

  it('opens the Cash/Bank, Contra, Wh Sales, Rate Cut and Order Cancel vouchers on their own screens (G110)', () => {
    const family = (mainBook: string) => {
      const t = LEDGER_ZOOM_TARGETS[mainBook];
      return t ? { path: t.path, query: t.query, form: t.form } : undefined;
    };
    // RP_LEDR.cs:10746 CASH REC, :10753 CASH PAY, :10760 BANK REC and :10767 BANK PAY all open TR_CASH. The web serves
    // the four desktop menus on two screens: Bank Received / Bank Payment are the same screens in bank mode
    // (lib/financeBooks.ts, MDI_FORM.cs:8052-8099), each menu with its own right (MDI_FORM.cs:13963, :13992, :15882, :15911).
    const receipt = { path: '/txn/receipt', query: {}, form: 'Cash / Bank/Cash Received' };
    const payment = { path: '/txn/payment', query: {}, form: 'Cash / Bank/Cash Payment' };
    expect(family('CASH REC')).toEqual(receipt);
    expect(family('CASH PAY')).toEqual(payment);
    const bank = { query: { mode: 'BANK' } };
    expect(family('BANK REC')).toEqual({ ...receipt, ...bank, form: 'Cash / Bank/Bank Received' });
    expect(family('BANK PAY')).toEqual({ ...payment, ...bank, form: 'Cash / Bank/Bank Payment' });
    // The receipt and payment books a new web company gets (seedCompany RCT / PAY) carry the MAIN_BOOK names
    // RECEIPT / PAYMENT; they are TR_CASH books too (lib/financeBooks.ts), so a Cash Received row of such a company opens.
    expect(family('RECEIPT')).toEqual(receipt);
    expect(family('PAYMENT')).toEqual(payment);
    // :10781 CONTRA -> TR_CONTRA.
    expect(family('CONTRA')).toEqual({
      path: '/txn/contra',
      query: {},
      form: 'Cash / Bank/Contra',
    });
    // :10774 WH SALES and RATE CUT -> TR_WH_SALE, which the web serves on two pages with their own rights (Wh Sales,
    // and Rate Cut from Ctrl+F6, MDI_FORM.cs:16107-16121).
    expect(family('WH SALES')).toEqual({
      path: '/txn/wholesale-sale',
      query: {},
      form: 'Sales/Wholesale Sale',
    });
    expect(family('RATE CUT')).toEqual({
      path: '/txn/rate-cut',
      query: {},
      form: 'Cash / Bank/Rate Cut (price fixing)',
    });
    // :10809 ORDER CANCEL -> TR_SL_ORD_ADJ.
    expect(family('ORDER CANCEL')).toEqual({
      path: '/txn/order-cancel',
      query: {},
      form: 'Sales/Order Cancel',
    });
  });

  it('opens only screens that read the zoom address', () => {
    for (const target of Object.values(LEDGER_ZOOM_TARGETS))
      expect(LEDGER_ZOOM_SCREENS).toContain(target.path);
  });

  it('never maps a family that RP_LEDR does not dispatch (opening, tag generation, stock adjust)', () => {
    for (const mainBook of ['OPSTK', 'TAG OPENING', 'TAG GEN', 'STOCK ADJUST', 'TAG CANCEL'])
      expect(LEDGER_ZOOM_TARGETS[mainBook]).toBeUndefined();
  });

  it('opens the Karigar, Old Item Sales, Dhiran, Loan, Other Exp/Inc/Comm, Wh Rtn, Tour Sales and Card Adjust vouchers (WP-Z1, G110)', () => {
    const at = (mainBook: string) => {
      const t = LEDGER_ZOOM_TARGETS[mainBook];
      return t ? [t.path, t.form] : undefined;
    };
    // RP_LEDR.cs:10795 KARIGAR ISSUE, :10802 KARIGAR RECEIPT, :10903 OLD ITEM SALES, :10987 JDTR ISU / JDTR REC.
    expect(at('KARIGAR ISSUE')).toEqual(['/txn/karigar-issue', 'Manufacturing/Karigar Issue']);
    expect(at('KARIGAR RECEIPT')).toEqual([
      '/txn/karigar-receive',
      'Manufacturing/Karigar Receive',
    ]);
    expect(at('OLD ITEM SALES')).toEqual(['/txn/old-item-sales', 'ExtraTran/Old Item Sales']);
    expect(at('JDTR ISU')).toEqual(['/txn/jobwork-issue', 'Manufacturing/Job-work Issue']);
    expect(at('JDTR REC')).toEqual(['/txn/jobwork-receive', 'Manufacturing/Job-work Receive']);
    // :10837 DHIRAN ISSUE, :10844 DHIRAN RECEIVED, :10851 INTREST RECIVED, :10882 LOAN REC (TR_DHRN_ISU), :10896 LOAN ISSUE.
    expect(at('DHIRAN ISSUE')).toEqual(['/txn/dhrn-issue', 'Loans (Dhrn)/Pledge Issue']);
    expect(at('DHIRAN RECEIPT')).toEqual(['/txn/dhrn-receipt', 'Loans (Dhrn)/Pledge Receipt']);
    expect(at('INTREST RECIVED')).toEqual(['/txn/dhrn-interest', 'Loans (Dhrn)/Interest Receipt']);
    expect(at('LOAN REC')).toEqual(['/txn/loan-received', 'Loans (Dhrn)/Loan Received']);
    expect(at('LOAN ISSUE')).toEqual(['/txn/loan-issue', 'Loans (Dhrn)/Loan Issue']);
    // :10910 OTH EXP, :10917 OTH INC, :10994 OTH COMM, :11084 WH RTN, :11008 TOUR SALES, :10966 CARD ADJUST.
    expect(at('OTH EXP')).toEqual(['/txn/other-purchase', 'Purchase/Other Purchase']);
    expect(at('OTH INC')).toEqual(['/txn/other-income', 'Purchase/Other Income']);
    expect(at('OTH COMM')).toEqual([
      '/txn/other-commission',
      'Purchase/Other Commission / Expense Voucher',
    ]);
    expect(at('WH RTN')).toEqual(['/txn/wholesale-sale-return', 'Sales/Wholesale Sale Return']);
    expect(at('TOUR SALES')).toEqual(['/txn/tour-sales', 'Sales/Wholesale Sale']);
    expect(at('CARD ADJUST')).toEqual(['/txn/card-receipt', 'Cash / Bank/Card / UPI Receipt']);
  });

  it('families whose screens cannot open a voucher yet have no target', () => {
    // The desktop opens these (RP_LEDR.cs:10823 MEMB ENTRY, :10924 BILL REC, :11001 TAG SPLIT, :10858 LABOUR WORK,
    // :11091 FINE SALE); their web screens do not open a voucher by book and number yet (plan item G110).
    for (const mainBook of [
      'MEMB ENTRY',
      'DHIRAN RECEIVED',
      'BILL REC',
      'TAG SPLIT',
      'LABOUR WORK',
      'FINE SALE',
    ])
      expect(LEDGER_ZOOM_TARGETS[mainBook]).toBeUndefined();
  });
});
