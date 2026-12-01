import { describe, expect, it } from 'vitest';
import { invoiceHtml } from '../src/modules/sales/invoice.js';
import { salesBillHtml } from '../src/modules/sales/salesBill.js';
import { purchaseBillHtml } from '../src/modules/purchase/purchaseBill.js';
import { balanceText, saleSettlementRows } from '../src/modules/documents/saleSettlement.js';

const CO = { CO_NAME: 'E2E JEWELLERS', CO_GST_NO: '24AAAAA0000A1Z5' };

/**
 * B116 and G106 (WP-P1). Expected values are worked by hand from the desktop rules, not read from the web output.
 *
 * B116: TR_SALE.cs:19202 taxes (net − discount) × tax% / 100. A bill of 90,000 with a 1,000 discount at 3% is taxed
 * on 89,000: 2,670.00, CGST 1,335 and SGST 1,335. The HSN summary must print 89,000, the value taxed.
 */
describe('B116: the HSN summary prints the taxable value after the bill discount', () => {
  const header = {
    BILL_NO: '',
    VCH_NO: '00001',
    CO_BOOK: 'SL',
    NET_AMT: 90000,
    DISC_AMT: 1000,
    TAX_AMT: 2670,
    CGST_TAX: 1335,
    SGST_TAX: 1335,
    TOT_AMT: 91670,
  };

  it('one HSN group: 90,000 − 1,000 = 89,000 with the bill tax', () => {
    const html = invoiceHtml(header, [{ IT_CODE: 'RING', ITM_AMT: 90000, HSN_CODE: '7113' }], {
      company: CO,
    });
    expect(html).toContain(
      '<td>7113</td><td>89,000.00</td><td>1,335.00</td><td>1,335.00</td><td>2,670.00</td>',
    );
    // The totals keep the desktop's order: the value before discount, then the discount.
    expect(html).toContain('<td>Taxable Value</td><td class="r">90,000.00</td>');
    expect(html).toContain('<td>Discount</td><td class="r">-1,000.00</td>');
  });

  it('two groups share the discount by taxable value, the last takes the remainder', () => {
    // 1,000 × 60,000 / 90,000 = 666.666… → 666.67; the last group 1,000 − 666.67 = 333.33.
    // Taxable 59,333.33 and 29,666.67 (sum 89,000.00). CGST 1,335 split by those: 1,335 × 59,333.33 / 89,000 =
    // 889.999… → 890.00, the last 445.00.
    const html = invoiceHtml(
      header,
      [
        { IT_CODE: 'RING', ITM_AMT: 60000, HSN_CODE: '7113' },
        { IT_CODE: 'COIN', ITM_AMT: 30000, HSN_CODE: '7114' },
      ],
      { company: CO },
    );
    expect(html).toContain(
      '<td>7113</td><td>59,333.33</td><td>890.00</td><td>890.00</td><td>1,780.00</td>',
    );
    expect(html).toContain(
      '<td>7114</td><td>29,666.67</td><td>445.00</td><td>445.00</td><td>890.00</td>',
    );
  });

  it('the purchase bill follows the same rule (TR_PURC taxes net − discount as well)', () => {
    const html = purchaseBillHtml(
      { ...header, CGST_TAX: 1335, SGST_TAX: 1335 },
      [{ IT_CODE: 'BAR', ITM_AMT: 90000, HSN_CODE: '7108' }],
      { company: CO },
    );
    expect(html).toContain('<td>7108</td><td>89,000.00</td>');
  });

  it('a bill without a discount is unchanged', () => {
    const html = invoiceHtml(
      { ...header, DISC_AMT: 0, CGST_TAX: 1350, SGST_TAX: 1350, TAX_AMT: 2700 },
      [{ IT_CODE: 'RING', ITM_AMT: 90000, HSN_CODE: '7113' }],
      { company: CO },
    );
    expect(html).toContain('<td>7113</td><td>90,000.00</td><td>1,350.00</td>');
  });
});

/**
 * G106: SalesBillHzGst.spec.json formulas Cashamt, DrownBank, TotalRecAmt, OpAmtCrDr / ClAmtCrDr; TR_SALE.cs:16503-16507
 * passes OpAmt / ClAmt as the party's Sum(CR_AMT − DR_AMT).
 */
describe('G106: the sale bill prints the settlement lines and the opening and closing balance', () => {
  const sale = {
    VCH_NO: '00002',
    CO_BOOK: 'SL',
    AC_CODE: '100100',
    NET_AMT: 50000,
    CGST_TAX: 750,
    SGST_TAX: 750,
    TOT_AMT: 51500,
    ADV_AMT: 5000,
    OLD_GL_AMT: 6000,
    CASH_AMT: 10000,
    CARD_AMT: 20000,
    UPI_AMT: 2000,
    CHQ_AMT: 3000,
    BANK_NAME: 'SBI',
    CHQ_NO: '123456',
    KASAR_AMT: 500,
    BILL_OS: 5000,
  };

  it('lists every non-zero tender in the desktop formulas', () => {
    expect(saleSettlementRows(sale)).toEqual([
      ['Order Advance', '5,000.00'],
      ['Old Gold', '6,000.00'],
      ['Cash', '10,000.00'],
      ['Card', '20,000.00'],
      ['UPI', '2,000.00'],
      ['Cheque (SBI Chq No : 123456)', '3,000.00'],
      // TotalRecAmt = CASH_AMT + CARD_AMT + CHQ_AMT = 10,000 + 20,000 + 3,000
      ['Total Received', '33,000.00'],
      ['Kasar', '500.00'],
      ['Balance Due', '5,000.00'],
    ]);
  });

  it('the counter cash party 00045 shows the bill less old gold, old silver and kasar as cash (Cashamt)', () => {
    // 51,500 − 6,000 − 0 − 500 = 45,000
    const rows = saleSettlementRows({ ...sale, AC_CODE: '00045', CASH_AMT: 0 });
    expect(rows).toContainEqual(['Cash', '45,000.00']);
  });

  it('DrownBank is the bank name alone without a cheque number', () => {
    const rows = saleSettlementRows({ ...sale, CHQ_NO: '' });
    expect(rows).toContainEqual(['Cheque (SBI)', '3,000.00']);
  });

  it('balances print as amount and Cr/Dr: positive (credit) Cr, otherwise Dr', () => {
    expect(balanceText(1234.5)).toBe('1,234.50 Cr');
    expect(balanceText(-40000)).toBe('40,000.00 Dr');
    expect(balanceText(0)).toBe('0.00 Dr');
  });

  it('both sale documents print the lines and the balances', () => {
    const balances = { opAmt: -1000, clAmt: -6000 };
    for (const html of [
      invoiceHtml(sale, [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }], {
        company: CO,
        balances,
      }),
      salesBillHtml(sale, [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }], {
        company: CO,
        balances,
      }),
    ]) {
      expect(html).toContain('<td>Total Received</td><td class="r">33,000.00</td>');
      expect(html).toContain('<td>Balance Due</td><td class="r">5,000.00</td>');
      expect(html).toContain('<td>Opening Balance</td><td class="r">1,000.00 Dr</td>');
      expect(html).toContain('<td>Closing Balance</td><td class="r">6,000.00 Dr</td>');
    }
  });
});
