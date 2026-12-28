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
 * on 89,000: 2670.00, CGST 1,335 and SGST 1,335. The HSN summary must print 89,000, the value taxed.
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
      '<td>7113</td><td>89000.00</td><td>1335.00</td><td>1335.00</td><td>2670.00</td>',
    );
    // The totals keep the desktop's order: the value before discount, then the discount.
    expect(html).toContain('<td>Net Amount :</td><td class="r">90000.00</td>');
    expect(html).toContain('<td>Discount Amt :</td><td class="r">1000.00</td>');
  });

  it('two groups share the discount by taxable value, the last takes the remainder', () => {
    // 1,000 × 60,000 / 90,000 = 666.666… → 666.67; the last group 1,000 − 666.67 = 333.33.
    // Taxable 59333.33 and 29666.67 (sum 89000.00). CGST 1,335 split by those: 1,335 × 59333.33 / 89,000 =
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
      '<td>7113</td><td>59333.33</td><td>890.00</td><td>890.00</td><td>1780.00</td>',
    );
    expect(html).toContain(
      '<td>7114</td><td>29666.67</td><td>445.00</td><td>445.00</td><td>890.00</td>',
    );
  });

  it('the purchase bill follows the same rule (TR_PURC taxes net − discount as well)', () => {
    const html = purchaseBillHtml(
      { ...header, CGST_TAX: 1335, SGST_TAX: 1335 },
      [{ IT_CODE: 'BAR', ITM_AMT: 90000, HSN_CODE: '7108' }],
      { company: CO },
    );
    expect(html).toContain('<td>7108</td><td>89000.00</td>');
  });

  it('a bill without a discount is unchanged', () => {
    const html = invoiceHtml(
      { ...header, DISC_AMT: 0, CGST_TAX: 1350, SGST_TAX: 1350, TAX_AMT: 2700 },
      [{ IT_CODE: 'RING', ITM_AMT: 90000, HSN_CODE: '7113' }],
      { company: CO },
    );
    expect(html).toContain('<td>7113</td><td>90000.00</td><td>1350.00</td>');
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
        '<td class="r">6500.00</td><td class="r">65000.00</td><td class="r">4500.00</td><td class="r">69500.00</td>',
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
    expect(html).toContain('<td class="r">4750.00</td><td class="r">69750.00</td>');
  });

  /**
   * Review finding 7: SalesBillA4Gst's Detail section (Section5) prints one row per SL_IDTL record under its line:
   * `ITEM_MAST_IDTL.IT_NAME` under Product (left 840), `SL_IDTL.IT_PCS` under Pcs (4477), `IT_GWT` under Gr Wt. (5050),
   * `IT_RATE` under Rate (7020) and `IT_AMT` under Amount (7993); nothing sits under HSN, Net Wt, Other Charg or Taxable
   * Value. Worked by hand: a ring with a 0.250 carat diamond (2 pcs) at 40,000 = 10000.00 and a 1 pc stone at
   * 1500.00 on line 1; line 2 has none.
   */
  for (const [name, render] of [
    [
      'invoiceHtml',
      (lines: any[]) => invoiceHtml({ ...header, TOT_AMT: 71585 }, lines, { company: CO }),
    ],
    [
      'salesBillHtml',
      (lines: any[]) => salesBillHtml({ ...header, TOT_AMT: 71585 }, lines, { company: CO }),
    ],
  ] as const)
    it(`${name}: each SL_IDTL row prints under its own line, in the columns of Section5`, () => {
      const second = { ...line, SR_NO: 2, TAG_NO: 'K1TG02', IT_NAME: 'PLAIN BAND', NET_AMT: 100 };
      const html = render([
        {
          ...line,
          SUB_ITEMS: [
            { name: 'DIAMOND', pcs: 2, grossWt: 0.25, rate: 40000, amount: 10000 },
            { name: 'RUBY', pcs: 1, grossWt: 0.5, rate: 3000, amount: 1500 },
          ],
        },
        second,
      ]);
      const diamond =
        '<tr class="idtl"><td></td><td style="padding-left:16px">DIAMOND</td><td></td><td class="r">2</td><td class="r">0.25</td><td></td><td class="r">40000.00</td><td class="r">10000.00</td><td></td><td></td></tr>';
      const ruby =
        '<tr class="idtl"><td></td><td style="padding-left:16px">RUBY</td><td></td><td class="r">1</td><td class="r">0.50</td><td></td><td class="r">3000.00</td><td class="r">1500.00</td><td></td><td></td></tr>';
      expect(html).toContain(diamond + ruby);
      // Between its own line and the next one.
      expect(html.indexOf('K1TG01 - K1 GOLD ITEM')).toBeLessThan(html.indexOf(diamond));
      expect(html.indexOf(ruby)).toBeLessThan(html.indexOf('K1TG02 - PLAIN BAND'));
      // The totals row adds the lines only: the sub-items are part of their line, not extra pieces or weight.
      expect(html).toContain(
        '<td class="c" colspan="3">Total</td><td class="r">2</td><td class="r">21.000</td>',
      );
    });
  it('a line without SL_IDTL rows prints no sub-item row', () => {
    expect(invoiceHtml(header, [line], { company: CO })).not.toContain('class="idtl"');
  });
});

/**
 * G106 / review findings 1, 2, 7 (WP-P1): the sale bill is SalesBillA4Gst (report-specs/SalesBillA4Gst.spec.json,
 * extraction_output/rpt_xml/SalesBillA4Gst.xml), so its settlement block is that file's footer, section by section
 * (Section25-34). Each tender section is suppressed by `{SL_DATA.<column>} = 0` of its OWN column (Cash CASH_AMT, Card
 * CARD_AMT, Chq CHQ_AMT, Advance ADV_AMT, Gold OLD_GL_AMT, Silver OLD_SL_AMT, Scheme SCHM_AMT, Cash Paid CASH_PAID,
 * Kasar KASAR_AMT); Section34 ("Ref By :", "Bill Outstanding :" BILL_OS) has no suppress condition. The file has no
 * Total Received row (`@TotalRecAmt` exists in the file but no object uses it) and no UPI row. `@Cashamt` is
 * `if AC_CODE = '00045' then TOT_AMT - ADV_AMT - OLD_GL_AMT - OLD_SL_AMT - KASAR_AMT else CASH_AMT`. The Ledger
 * Opening / Closing Bal objects sit in the page header (Section1) and are suppressed when AC_CODE = '00045'.
 * TR_SALE.cs:16503-16507 passes OpAmt / ClAmt as the party's Sum(CR_AMT − DR_AMT).
 */
describe('G106: the sale bill prints SalesBillA4Gst settlement rows and the opening and closing balance', () => {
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

  it('lists the rows SalesBillA4Gst has, in its order, each hidden when its own column is 0', () => {
    expect(saleSettlementRows(sale)).toEqual([
      ['Cash Amount :', '10000.00'],
      ['Card Amount :', '20000.00'],
      ['SBI Chq No : 123456 Chq Amount :', '3000.00'],
      ['Advance Amt :', '5000.00'],
      ['Gold Amount :', '6000.00'],
      ['Kasar Amount :', '500.00'],
      ['Bill Outstanding :', '5000.00'],
    ]);
  });

  it('has no Total Received and no UPI row: SalesBillA4Gst has neither', () => {
    const captions = saleSettlementRows(sale).map(([caption]) => caption);
    expect(captions.some((c) => /Total Received/i.test(c))).toBe(false);
    expect(captions.some((c) => /UPI/i.test(c))).toBe(false);
    // The two rows of the other sale files stay out of both web sale documents.
    const html = invoiceHtml(sale, [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }], {
      company: CO,
    });
    expect(html).not.toContain('Total Received');
    expect(html).not.toContain('UPI Amount');
  });

  it('prints the name, address and number of the bill (SalesBillA4Gst Name, @AcAdd1, @AcMobile, @RefNo)', () => {
    const party = { AC_NAME: 'CASH SALES A/C', AC_ADD1: 'Shop', AC_CITY: 'Surat', AC_MOBILE: '1' };
    const lines = [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }];
    const typed = { ...sale, BILL_NO: 'B-7', AC_NAME: 'Synthetic Buyer', ADD1: 'Ring Road' };
    const blank = { ...sale, BILL_NO: '', AC_NAME: 'Synthetic Buyer', ADD1: '' };
    for (const render of [invoiceHtml, salesBillHtml]) {
      const own = render({ ...typed, CITY: 'Vapi', MOBILE: '2' }, lines, { company: CO, party });
      expect(own).not.toContain('CASH SALES A/C');
      expect(own).not.toContain('Shop');
      for (const text of [
        'Synthetic Buyer',
        'Ring Road',
        'Vapi',
        'Mobile : 2',
        '00002 / Ref No : B-7',
      ])
        expect(own).toContain(text);
      const master = render(blank, lines, { company: CO, party });
      for (const text of ['Synthetic Buyer', 'Shop', 'Surat', 'Mobile : 1'])
        expect(master).toContain(text);
      expect(master).toMatch(/Invoice No<\/td><td>00002</);
    }
  });

  it('prints every remaining row the layout has: Silver, Scheme and Cash Paid when not 0', () => {
    const rows = saleSettlementRows({ ...sale, OLD_SL_AMT: 700, SCHM_AMT: 800, CASH_PAID: 900 });
    expect(rows).toEqual([
      ['Cash Amount :', '10000.00'],
      ['Card Amount :', '20000.00'],
      ['SBI Chq No : 123456 Chq Amount :', '3000.00'],
      ['Advance Amt :', '5000.00'],
      ['Gold Amount :', '6000.00'],
      ['Silver Amount :', '700.00'],
      ['Scheme Amt :', '800.00'],
      ['Cash Paid :', '900.00'],
      ['Kasar Amount :', '500.00'],
      ['Bill Outstanding :', '5000.00'],
    ]);
  });

  it('Bill Outstanding (Section34, no suppress condition) prints even at 0.00; the other rows do not', () => {
    const rows = saleSettlementRows({ AC_CODE: '100100', TOT_AMT: 1000 });
    expect(rows).toEqual([['Bill Outstanding :', '0.00']]);
    // Outside the sale bill the row is listed only when it is not 0.
    expect(saleSettlementRows({ AC_CODE: '100100' }, { a4gst: false })).toEqual([]);
    expect(saleSettlementRows({ AC_CODE: '100100', BILL_OS: 5 }, { a4gst: false })).toEqual([
      ['Bill Outstanding :', '5.00'],
    ]);
  });

  it.each(['00045', 'WALKIN'])(
    'the cash party %s shows the bill less advance, old gold, old silver and kasar as cash',
    (AC_CODE) => {
      // @Cashamt (SalesBillA4Gst): 51,500 − ADV_AMT 5,000 − 6,000 − 0 − 500 = 40,000. HzGst's formula, without
      // ADV_AMT, would print 45,000 beside the Advance row and the tender lines would add up wrong.
      const cashOnly = { ...sale, AC_CODE, CASH_AMT: 1, CARD_AMT: 0, UPI_AMT: 0, CHQ_AMT: 0 };
      expect(saleSettlementRows(cashOnly)).toContainEqual(['Cash Amount :', '40000.00']);
      // With card 20,000, UPI 2,000 and cheque 3,000 the cash taken is 15,000; the file's formula would print 40,000
      // beside them. The web takes the tenders off (desktop-adaptations.md, "Cash party's Cash").
      expect(saleSettlementRows({ ...sale, AC_CODE, CASH_AMT: 1 })).toContainEqual([
        'Cash Amount :',
        '15000.00',
      ]);
    },
  );

  it.each(['00045', 'WALKIN'])(
    'the cash party %s prints no opening or closing balance',
    (AC_CODE) => {
      const balances = { opAmt: -1000, clAmt: -6000 };
      const lines = [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }];
      const ctx = { company: CO, balances, a4gstFooter: true };
      for (const html of [
        invoiceHtml({ ...sale, AC_CODE }, lines, ctx),
        salesBillHtml({ ...sale, AC_CODE }, lines, ctx),
      ])
        expect(html).not.toContain('Ledger Opening Bal :');
    },
  );

  it('a Cash section with CASH_AMT = 0 is suppressed, even for 00045 (the condition reads the column)', () => {
    const captions = saleSettlementRows({ ...sale, AC_CODE: '00045', CASH_AMT: 0 }).map(
      ([caption]) => caption,
    );
    expect(captions).not.toContain('Cash Amount :');
  });

  it('DrownBank is the bank name alone without a cheque number', () => {
    const rows = saleSettlementRows({ ...sale, CHQ_NO: '' });
    expect(rows).toContainEqual(['SBI Chq Amount :', '3000.00']);
  });

  it('balances print as amount and Cr/Dr: positive (credit) Cr, otherwise Dr', () => {
    expect(balanceText(1234.5, '2')).toBe('1234.50 Cr');
    // The field's own setting decides on the minus (U450): kept on SalesBillVr, dropped where it is NotNegative.
    expect(balanceText(-500, '2n')).toBe('500.00 Dr');
    expect(balanceText(-500, '2')).toBe('-500.00 Dr');
    expect(balanceText(-40000, '2')).toBe('-40000.00 Dr');
    expect(balanceText(0, '2')).toBe('0.00 Dr');
    expect(balanceText(0, '2b')).toBe(' Dr');
  });

  it('both sale documents print the rows, "Ref By :", and the balances in the header, not under the totals', () => {
    const balances = { opAmt: -1000, clAmt: -6000 };
    for (const html of [
      invoiceHtml(sale, [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }], {
        company: CO,
        balances,
        a4gstFooter: true,
      }),
      salesBillHtml(sale, [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }], {
        company: CO,
        balances,
        a4gstFooter: true,
      }),
    ]) {
      expect(html).toContain('<td>Bill Outstanding :</td><td class="r">5000.00</td>');
      expect(html).toContain('Ref By :');
      // Page header (Section1): beside the invoice number and date, before the line table.
      const header = html.slice(0, html.indexOf('<table class="items">'));
      expect(header).toContain('<td class="k">Ledger Opening Bal :</td><td>1000.00 Dr</td>');
      expect(header).toContain('<td class="k">Ledger Closing Bal :</td><td>6000.00 Dr</td>');
      expect(html).not.toContain('<td>Ledger Opening Bal :</td>');
    }
  });

  it('only the sale bill carries the always-printed rows: a quotation, a credit note or an e-bill keeps its non-zero tenders', () => {
    const header = {
      VCH_NO: '00003',
      CO_BOOK: 'QT',
      AC_CODE: '100100',
      NET_AMT: 1000,
      TOT_AMT: 1030,
    };
    const lines = [{ IT_CODE: 'RING', ITM_AMT: 1000, HSN_CODE: '7113' }];
    // The same body without the sale bill's footer: nothing under the totals when no tender is set.
    const quotation = invoiceHtml(header, lines, { company: CO, title: 'Estimate / Quotation' });
    expect(quotation).not.toContain('Bill Outstanding');
    expect(quotation).not.toContain('Ref By');
    expect(quotation).not.toContain('class="lower settle"');
    // A tender such a document carries is still listed, and Bill Outstanding stays out at 0.
    const credit = invoiceHtml({ ...header, CASH_AMT: 500 }, lines, {
      company: CO,
      title: 'Credit Note — Sales Return',
    });
    expect(credit).toContain('<td>Cash Amount :</td><td class="r">500.00</td>');
    expect(credit).not.toContain('Bill Outstanding');
    // The sale bill (SalesBillA4Gst footer) prints Bill Outstanding and Ref By at 0.00.
    const bill = invoiceHtml(header, lines, { company: CO, a4gstFooter: true });
    expect(bill).toContain('<td>Bill Outstanding :</td><td class="r">0.00</td>');
    expect(bill).toContain('Ref By :');
  });

  /**
   * `/sales/:vchNo/print` is TR_SALE's BtnPrint (TR_SALE.cs:16482-16495): book 099 prints SalesQuotation, whose Section34
   * ("Ref By :", "Bill Outstanding :" BILL_OS) has no suppress condition either (extraction_output/rpt_xml/
   * SalesQuotation.xml), and whose tender sections are suppressed by the same columns as SalesBillA4Gst. The sale bill
   * print therefore carries the footer for every template of that route, the quotation included.
   */
  it('the sale print of book 099 (SalesQuotation) ends with the same Section34 as the sale bill', () => {
    const quotation = {
      VCH_NO: '00003',
      CO_BOOK: '099',
      AC_CODE: '100100',
      NET_AMT: 1000,
      TOT_AMT: 1030,
    };
    const lines = [{ IT_CODE: 'RING', ITM_AMT: 1000, HSN_CODE: '7113' }];
    const html = salesBillHtml(quotation, lines, { company: CO, title: 'Quotation' });
    expect(html).toContain('<td>Bill Outstanding :</td><td class="r">0.00</td>');
    expect(html).toContain('Ref By :');
    // The tender sections stay hidden at 0, as in SalesQuotation.
    expect(html).not.toContain('Cash Amount');
  });

  it('the counter cash party 00045 prints no opening or closing balance (suppressed in the layout)', () => {
    const html = invoiceHtml(
      { ...sale, AC_CODE: '00045' },
      [{ IT_CODE: 'RING', ITM_AMT: 50000, HSN_CODE: '7113' }],
      { company: CO, balances: { opAmt: -1000, clAmt: -6000 } },
    );
    expect(html).not.toContain('Ledger Opening Bal');
    expect(html).not.toContain('Ledger Closing Bal');
  });
});
