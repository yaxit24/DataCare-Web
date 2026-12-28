import { describe, expect, it } from 'vitest';
import { prRtnBillHtml } from '../src/modules/documents/purchaseReturnBill.js';
import { purchaseGstBillHtml } from '../src/modules/purchase/purchasePrint.js';

/**
 * B133 (WP-P1): PrRtnBill (web/apps/api/report-specs/PrRtnBill.spec.json). Values worked by hand: one line 10.000 g net,
 * touch 91.6, fine 9.160, rate 6,200 = 62,000; receive = cash 2,000 + card 0 + chq 1,000 = 3,000.
 */
describe('B133: a non-tax Purchase Return prints PrRtnBill', () => {
  const bill = {
    header: {
      VCH_NO: '00004',
      VCH_DATE: '2026-07-15',
      AC_NAME: 'RETURN SUPPLIER',
      TAX_PRC: 0,
      TAX_AMT: 0,
      TOT_AMT: 62000,
      CASH_AMT: 2000,
      CHQ_AMT: 1000,
      KASAR_AMT: 5,
      BILL_OS: 58995,
      VCH_DESC: 'BACK TO MAKER',
    },
    lines: [
      {
        SR_NO: 1,
        IT_CODE: 'GLD',
        IT_NAME: 'GOLD CHAIN',
        ITM_PCS: 1,
        ITM_GWT: 10.5,
        ITM_NWT: 10,
        ITM_TOUCH: 91.6,
        ITM_WEST_PRC: 2,
        ITM_FINE: 9.16,
        ITM_RATE: 6200,
        NET_AMT: 62000,
      },
    ],
    company: { CO_NAME: 'E2E JEWELLERS' },
    party: { AC_ADD1: 'A1', AC_ADD2: 'A2', AC_CITY: 'SURAT', AC_MOBILE: '9800000001' },
    bookName: 'PURC RETURN',
    balances: { opAmt: 1000, clAmt: -57995, opGold: 0, clGold: 9.16, opSilver: 0, clSilver: -1.5 },
  };
  const html = prRtnBillHtml(bill);

  it('prints the PrRtnBill columns in order with the line values and totals', () => {
    expect(html).toContain('<title>PURC RETURN</title>');
    expect(html).toContain(
      '<td class="c">1</td><td>GOLD CHAIN</td><td class="r">1</td><td class="r">10.500</td><td class="r">10.000</td><td class="r">91.60</td><td class="r">2.00</td><td class="r">9.160</td><td class="r">6,200.00</td><td class="r">62,000.00</td>',
    );
    expect(html).toContain('<td>Total :</td>');
    expect(html).not.toContain('class="hsn"');
    expect(html).not.toContain('HSN');
  });

  it('prints the Tax row only when the bill has tax (U448, PrRtnBill.xml:1210)', () => {
    expect(html).not.toContain('Tax : ');
    const taxed = prRtnBillHtml({ ...bill, header: { ...bill.header, TAX_PRC: 3, TAX_AMT: 1860 } });
    expect(taxed).toContain('<td>Tax : 3.00%</td><td class="r">1860.00</td>');
  });

  it('prints the amount in the words of ToWords, small letters with a hyphen (U474, PrRtnBill.xml:434)', () => {
    const words = prRtnBillHtml({ ...bill, header: { ...bill.header, TOT_AMT: 64500 } });
    expect(words).toContain('<b>Rupees :</b> sixty-four thousand five hundred</div>');
  });

  it('prints Receive Amt, Vch Desc, Kasar, Outstanding and the six balances with Cr/Dr', () => {
    expect(html).toContain('<td>Receive Amt :</td><td class="r">3000.00</td>');
    expect(html).toContain('<td>Kasar Amt :</td><td class="r">5.00</td>');
    expect(html).toContain('<td>Oustanding Amt :</td><td class="r">58995.00</td>');
    expect(html).toContain('<b>Vch Desc :</b> BACK TO MAKER');
    expect(html).toContain('Opning Bal : 1000.00 Cr');
    expect(html).toContain('Closing Bal : 57995.00 Dr');
    expect(html).toContain('Closing Gold : 9.160 Cr');
    // PRT-247, U360: the form passes the silver balances (TR_KR_ISU.cs:5461-5462), the file suppresses both.
    expect(html).not.toContain('Silver Bal');
    expect(html).toContain('Mo : 9800000001');
    expect(html).toContain('ORIGINAL');
  });
});

describe('PRT-249, 250, 252: a tax Purchase Return prints PrRtnBillGst', () => {
  // Item 55,000 + labour 1,000 + other 250 = 56,250; tax 3% 1687.50, total 57,938 after rounding.
  const line = {
    SR_NO: 1,
    TAG_NO: 'T1',
    IT_CODE: 'GLD',
    IT_NAME: 'GOLD CHAIN',
    HSN_CODE: '7113',
    ITM_AMT: 55000,
    LBR_AMT: 1000,
    OTH_AMT: 250,
    NET_AMT: 56250,
  };
  const head = {
    AC_CODE: '00100',
    VCH_NO: '00004',
    VCH_DATE: '2026-07-15',
    NET_AMT: 56250,
    CGST_TAX: 843.75,
    SGST_TAX: 843.75,
    TOT_AMT: 57938,
    CASH_AMT: 2000,
    CARD_AMT: 0,
    CHQ_AMT: 5000,
    CHQ_NO: '123456',
    BANK_NAME: 'CITY BANK',
    KASAR_AMT: 38,
    BILL_OS: 50900,
    VCH_DESC: 'BACK TO MAKER',
  };
  const print = (patch = {}) =>
    purchaseGstBillHtml({
      ...{ header: { ...head, ...patch }, lines: [line], company: {}, party: {} },
      ...{ bookName: 'DEBIT NOTE', bookSrName: 'DN' },
    } as any);

  it('prints Amount, Other Charg and Taxable Value with the name alone', () => {
    const html = print();
    expect(html).toContain('<th>Amount</th><th>Other Charg</th><th>Taxable Value</th>');
    expect(html).toContain('<tr><td>Net Amount :</td>'); // PrRtnBillGst's caption of NET_AMT
    expect(html).toContain('<td>GOLD CHAIN</td>');
    expect(html).toContain('<td class="r">1250.00</td><td class="r">56250.00</td></tr></tfoot>');
    expect(html).toContain(
      // The line's Other Charg is suppressed (`@LbrPrint` = 'N'); its total prints (RTotal8).
      '<td class="r">55000.00</td><td class="r"></td><td class="r">56250.00</td>',
    );
  });
  it('prints the payments that are not 0, the outstanding amount and the narration', () => {
    const html = print();
    expect(html).toContain('<td>Cash Amount :</td><td class="r">2000.00</td>');
    expect(html).not.toContain('Card Amount');
    expect(html).toContain(
      '<td>CITY BANK Chq No : 123456 Chq Amount :</td><td class="r">5000.00</td>',
    );
    expect(html).toContain('<td>Kasar Amount :</td><td class="r">38.00</td>');
    expect(html).toContain('<td>Bill Outstanding :</td><td class="r">50900.00</td>');
    expect(html).toContain('<b>Vch Desc :</b> BACK TO MAKER');
    // @Cashamt: the walk-in's cash is the total less kasar.
    expect(print({ AC_CODE: '00050' })).toContain(
      '<td>Cash Amount :</td><td class="r">57900.00</td>',
    );
  });
});
