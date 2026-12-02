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
 * B132: SalesBillA4Gst places, per line, `@ItemName` (TAG_NO + ' - ' + IT_NAME), HSN, Pcs, Gr Wt., Net Wt, Rate,
 * Amount (ITM_AMT), Other Charg (LBR_AMT + OTH_AMT) and Taxable Value (NET_AMT), and its page footer
 * "Terms & conditions :", the certification line, 'For : ' + CO_NAME, "Party signatory" and "Authorised signatory".
 * The QA line: tag K1TG01 of K1 GOLD ITEM, 10 g at 6,500 = 65,000, labour 4,500, taxable 69,500.
 */
describe('B132: the sale bill prints the desktop line columns and footer', () => {
  const line = {
    SR_NO: 1,
    IT_CODE: 'K1G1',
    IT_NAME: 'K1 GOLD ITEM',
    TAG_NO: 'K1TG01',
    HSN_CODE: '7113',
    ITM_PCS: 1,
    ITM_GWT: 10.5,
    ITM_NWT: 10,
    ITM_RATE: 6500,
    ITM_AMT: 65000,
    LBR_AMT: 4500,
    OTH_AMT: 0,
    NET_AMT: 69500,
  };
  const header = {
    VCH_NO: '00001',
    CO_BOOK: 'SL',
    NET_AMT: 69500,
    CGST_TAX: 1042.5,
    SGST_TAX: 1042.5,
    TOT_AMT: 71585,
  };
  for (const [name, render] of [
    ['invoiceHtml', () => invoiceHtml(header, [line], { company: CO })],
    ['salesBillHtml', () => salesBillHtml(header, [line], { company: CO })],
  ] as const)
    it(`${name}: tag - name, Amount, Other Charg and Taxable Value; the desktop footer`, () => {
      const html = render();
      expect(html).toContain(
        '<th>SNo</th><th style="width:30%">Product</th><th>HSN Code</th><th>Pcs</th><th>Gr Wt.</th><th>Net Wt</th><th>Rate</th><th>Amount</th><th>Other Charg</th><th>Taxable Value</th>',
      );
      expect(html).toContain('<td>K1TG01 - K1 GOLD ITEM</td>');
      expect(html).toContain(
        '<td class="r">6,500.00</td><td class="r">65,000.00</td><td class="r">4,500.00</td><td class="r">69,500.00</td>',
      );
      expect(html).toContain('Terms &amp; conditions :');
      expect(html).toContain('Certified that the particulars given above are true and correct');
      expect(html).toContain('For : E2E JEWELLERS');
      expect(html).toContain('Party signatory');
      expect(html).toContain('Authorised signatory');
      expect(html).not.toContain('Goods once sold');
    });
  it('an untagged line prints the item name alone; other charges add LBR_AMT and OTH_AMT', () => {
    const html = invoiceHtml(header, [{ ...line, TAG_NO: '', OTH_AMT: 250, NET_AMT: 69750 }], {
      company: CO,
    });
    expect(html).toContain('<td>K1 GOLD ITEM</td>');
    expect(html).toContain('<td class="r">4,750.00</td><td class="r">69,750.00</td>');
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
    // SalesBillA4Gst footer captions and order (Section25-34).
    expect(saleSettlementRows(sale)).toEqual([
      ['Cash Amount :', '10,000.00'],
      ['Card Amount :', '20,000.00'],
      ['UPI Amount :', '2,000.00'],
      ['SBI Chq No : 123456 Chq Amount :', '3,000.00'],
      // TotalRecAmt = CASH_AMT + CARD_AMT + CHQ_AMT = 10,000 + 20,000 + 3,000
      ['Total Received :', '33,000.00'],
      ['Advance Amt :', '5,000.00'],
      ['Gold Amount :', '6,000.00'],
      ['Kasar Amount :', '500.00'],
      ['Bill Outstanding :', '5,000.00'],
    ]);
  });

  it('the counter cash party 00045 shows the bill less old gold, old silver and kasar as cash (Cashamt)', () => {
    // 51,500 − 6,000 − 0 − 500 = 45,000
    const rows = saleSettlementRows({ ...sale, AC_CODE: '00045', CASH_AMT: 0 });
    expect(rows).toContainEqual(['Cash Amount :', '45,000.00']);
  });

  it('DrownBank is the bank name alone without a cheque number', () => {
    const rows = saleSettlementRows({ ...sale, CHQ_NO: '' });
    expect(rows).toContainEqual(['SBI Chq Amount :', '3,000.00']);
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
      expect(html).toContain('<td>Total Received :</td><td class="r">33,000.00</td>');
      expect(html).toContain('<td>Bill Outstanding :</td><td class="r">5,000.00</td>');
      expect(html).toContain('<td>Ledger Opening Bal :</td><td class="r">1,000.00 Dr</td>');
      expect(html).toContain('<td>Ledger Closing Bal :</td><td class="r">6,000.00 Dr</td>');
    }
  });
});
