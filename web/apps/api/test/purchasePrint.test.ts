import { describe, expect, it } from 'vitest';
import {
  purchasePrintFile,
  purchasePrintHtml,
  PURCHASE_INVOICE_TYPES,
  type PurchasePrintData,
} from '../src/modules/purchase/purchasePrint.js';

/**
 * G04 (WP-P1F): TR_PURC.BtnPrint_Click picks the Crystal file from the book (TR_PURC.cs:13978-14062); layouts from
 * report-specs/PurcBillA4Gst, PurcBillA4, KrRecVch, KrRecVchGst, OldItmSaleVch.spec.json.
 */
const data = (file: PurchasePrintData['file']): PurchasePrintData => ({
  file,
  header: {
    VCH_NO: '00007',
    VCH_DATE: '2026-07-15',
    AC_CODE: '00012',
    AC_NAME: 'K1 SUPPLIER',
    BILL_NO: 'B-9',
    NET_AMT: 10000,
    DISC_AMT: 0,
    CGST_TAX: 150,
    SGST_TAX: 150,
    IGST_TAX: 0,
    TAX_PRC: 3,
    TAX_AMT: 300,
    TOT_AMT: 10300,
    CASH_AMT: 4000,
    CARD_AMT: 0,
    CHQ_AMT: 0,
    KASAR_AMT: 0,
    BILL_OS: 6300,
    VCH_DESC: 'RING LOT',
  },
  lines: [
    {
      SR_NO: 1,
      IT_CODE: 'RNG',
      IT_NAME: 'GOLD RING',
      TAG_NO: 'T0001',
      HSN_CODE: '7113',
      ITM_PCS: 2,
      ITM_GWT: 5,
      ITM_NWT: 4.5,
      ITM_TOUCH: 92,
      ITM_WEST_PRC: 1,
      ITM_FINE: 4.14,
      ITM_RATE: 6000,
      ITM_AMT: 9000,
      LBR_AMT: 1000,
      OTH_AMT: 0,
      NET_AMT: 10000,
    },
  ],
  company: { CO_NAME: 'TEST JEWELLERS', CO_STATE: 'Gujarat' },
  party: {
    AC_NAME: 'K1 SUPPLIER',
    AC_MOBILE: '9999900000',
    AC_ADD1: 'MAIN ROAD',
    AC_CITY: 'SURAT',
  },
  bookName: 'PURCHASE',
  bookSrName: 'PR',
  bookType: file.endsWith('Gst') ? 'T' : '',
  mainBook: 'PURCHASE',
  silverThreeDigit: false,
  balances: { opAmt: -500, clAmt: 5800, opGold: 1.25, clGold: -2.5, opSilver: 0, clSilver: 0 },
});

describe('purchasePrintFile', () => {
  it.each([
    ['T', 'PurcBillA4Gst'],
    ['', 'PurcBillA4'],
    ['M', 'PurcBillA4'],
  ])('a %j book prints %s', (type, file) => {
    expect(purchasePrintFile(type)).toBe(file);
  });
});

describe('PurcBillA4Gst', () => {
  const html = purchasePrintHtml(data('PurcBillA4Gst'), { copy: PURCHASE_INVOICE_TYPES.D });
  it('names the copy, the reference and the receiver block', () => {
    expect(html).toContain('DUPLICATE FOR SUPPLIER');
    expect(html).toContain('PR-00007 / Ref No : B-9');
    expect(html).toContain('Details of Receiver (Billed to) :');
  });
  it('prints the product without its tag number and hides the line Other Charg value', () => {
    expect(html).toContain('GOLD RING');
    expect(html).not.toContain('T0001 - GOLD RING');
    expect(html).toMatch(
      /<td class="r">9,000\.00<\/td><td class="r"><\/td><td class="r">10,000\.00<\/td>/,
    );
  });
  it('prints no ledger balances and no advance rows; Ref By and Bill Outstanding always', () => {
    expect(html).not.toContain('Ledger Opening Bal');
    expect(html).not.toContain('Advance Amt');
    expect(html).toContain('Cash Amount :');
    expect(html).not.toContain('Card Amount :');
    expect(html).toContain('Ref By :');
    expect(html).toContain('Bill Outstanding :');
  });
  it('counter party 00050 pays TOT_AMT - KASAR_AMT in cash', () => {
    const d = data('PurcBillA4Gst');
    d.header.AC_CODE = '00050';
    d.header.KASAR_AMT = 10;
    expect(purchasePrintHtml(d)).toContain('10,290.00');
  });
});

describe('PurcBillA4', () => {
  for (const file of ['PurcBillA4'] as const) {
    it(`${file}: Touch/West/Fine columns, tax, receive and balances; the copy is always ORIGINAL`, () => {
      const html = purchasePrintHtml(data(file), { copy: PURCHASE_INVOICE_TYPES.T });
      expect(html).toContain('Touch%');
      expect(html).toContain('West%');
      expect(html).toContain('Fine Wt');
      expect(html).toContain('Tax : 3%');
      expect(html).toContain('Receive Amt :');
      expect(html).toContain('Oustanding Amt :');
      expect(html).toContain('-500.00 Dr');
      expect(html).toContain('5,800.00 Cr');
      expect(html).toContain('1.250 Cr');
      expect(html).toContain('-2.500 Dr');
      expect(html).toContain('>ORIGINAL<');
      expect(html).not.toContain('TRIPLICATE');
    });
  }
  it('hides the Tax row at 0', () => {
    const d = data('PurcBillA4');
    d.header.TAX_AMT = 0;
    expect(purchasePrintHtml(d)).not.toContain('Tax : ');
  });
  it('PUR-286: the silver balances have two decimals, three when SILVER_THREE_DIGIT is Y (TR_PURC.cs:13618-13619)', () => {
    const d = data('PurcBillA4');
    Object.assign(d.balances, { opSilver: -1.234, clSilver: 2.345 });
    const two = purchasePrintHtml(d);
    expect(two).toContain('<b>Silver Bal :</b> -1.23 Dr');
    expect(two).toMatch(/<b>Silver Bal :<\/b> 2\.3[45] Cr/);
    expect(two).toContain('1.250 Cr'); // gold keeps three
    const three = purchasePrintHtml({ ...d, silverThreeDigit: true });
    expect(three).toContain('<b>Silver Bal :</b> -1.234 Dr');
    expect(three).toContain('<b>Silver Bal :</b> 2.345 Cr');
  });
});
