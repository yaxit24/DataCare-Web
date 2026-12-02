import { describe, expect, it } from 'vitest';
import {
  saleReturnPrintHtml,
  type SaleReturnPrintData,
} from '../src/modules/sales/saleReturnPrint.js';

/**
 * G10 (WP-P1): TR_SALE_RTN prints SalesRtnA4Gst on a T book and SalesRtnA4 on any other (TR_SALE_RTN.cs:15198-15205;
 * web/apps/api/report-specs/SalesRtnA4Gst.spec.json, SalesRtnA4.spec.json). An exchange: ring K1TG01 (7,000) given,
 * chain (12,900) received; the customer is paid 5,900 in cash (RTN_CASH_AMT).
 */
const data = (bookType: string): SaleReturnPrintData => ({
  header: {
    VCH_NO: '00002',
    VCH_DATE: '2026-07-15',
    AC_NAME: 'C1 RAMESH',
    BILL_NO: '00001',
    NET_AMT: 7000,
    TOT_AMT: 7000,
    RTN_NET_AMT: 12900,
    RTN_TOT_AMT: 12900,
    RTN_CASH_AMT: 5900,
    CASH_AMT: 0,
    RTN_BILL_OS: 0,
    BILL_OS: 0,
    VCH_DESC: 'EXCHANGE',
  },
  sold: [
    {
      SR_NO: 1,
      IT_CODE: 'RNG',
      IT_NAME: 'GOLD RING',
      TAG_NO: 'K1TG01',
      ITM_PCS: 1,
      ITM_GWT: 4,
      ITM_NWT: 4,
      LBR_RATE: 0,
      LBR_AMT: 0,
      OTH_AMT: 0,
      NET_AMT: 7000,
    },
  ],
  returned: [
    {
      SR_NO: 1,
      IT_CODE: 'CHN',
      IT_NAME: 'GOLD CHAIN',
      TAG_NO: '',
      ITM_PCS: 1,
      ITM_GWT: 2,
      ITM_NWT: 2,
      ITM_RATE: 6000,
      ITM_AMT: 12000,
      LBR_RATE: 450,
      LBR_AMT: 900,
      OTH_AMT: 0,
      NET_AMT: 12900,
      HSN_CODE: '7113',
    },
  ],
  company: { CO_NAME: 'E2E JEWELLERS' },
  party: { AC_MOBILE: '9800000001' },
  bookName: bookType === 'T' ? 'CREDIT NOTE' : 'SALES RETURN',
  bookType,
  bookSrName: 'CRNOT',
  balances: { opAmt: 0, clAmt: 0 },
});

describe('G10: Sales Return print variants', () => {
  it('a book that is not T prints SalesRtnA4: Issue Item and Received Item, then Paid Amt / Received Amt', () => {
    const html = saleReturnPrintHtml(data('F'));
    expect(html).toContain('<title>SALES RETURN</title>');
    expect(html.indexOf('Issue Item')).toBeLessThan(html.indexOf('Received Item'));
    expect(html).toContain('<td class="c">1</td><td>K1TG01 - GOLD RING</td>');
    // @SrNo counts across both groups
    expect(html).toContain('<td class="c">2</td><td>GOLD CHAIN</td>');
    expect(html).toContain(
      '<td>Total Amount :</td><td class="r">12,900.00</td><td class="r">7,000.00</td>',
    );
    expect(html).toContain(
      '<td>Cash Amount :</td><td class="r">5,900.00</td><td class="r">0.00</td>',
    );
    expect(html).toContain('<b>Os Bal :</b> 0.00 Dr');
    expect(html).toContain('Party signature.');
    expect(html).not.toContain('class="hsn"');
  });

  it('a T book prints SalesRtnA4Gst: the returned lines with HSN, RTN totals and the GST footer', () => {
    const html = saleReturnPrintHtml(data('T'));
    expect(html).toContain('<title>CREDIT NOTE</title>');
    expect(html).toContain('CRNOT-00002');
    expect(html).toContain('Against Invoice No :');
    expect(html).toContain('<td>GOLD CHAIN</td>');
    expect(html).not.toContain('GOLD RING');
    expect(html).toContain(
      '<td class="r">12,000.00</td><td class="r">900.00</td><td class="r">12,900.00</td>',
    );
    expect(html).toContain('<td>Cash Amount :</td><td class="r">5,900.00</td>');
    expect(html).toContain('Ledger Opening Bal :');
    expect(html).toContain('Authorised signatory');
  });
});
