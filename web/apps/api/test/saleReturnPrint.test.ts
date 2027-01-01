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
      '<td>Total Amount :</td><td class="r">12900.00</td><td class="r">7000.00</td>',
    );
    expect(html).toContain('<td>Cash Amount :</td><td class="r">5900.00</td><td class="r"></td>');
    expect(html).toContain('<b>Os Bal :</b> 0.00 Dr');
    expect(html).toContain('Party signature.');
    expect(html).not.toContain('class="hsn"');
  });

  /** Issue #480, W10: SalesRtnA4.xml:1561, 1616, 1671, 1726 suppress the Received amounts at NET_AMT = 0, :1738 Paid kasar at RTN_NET_AMT = 0. */
  it('SalesRtnA4 leaves the Received tenders empty when nothing was sold, and Paid kasar when nothing came back (U438)', () => {
    const d = data('F');
    const plain = saleReturnPrintHtml({
      ...d,
      sold: [],
      header: { ...d.header, NET_AMT: 0, KASAR_AMT: 10 },
    });
    const line = (html: string, caption: string) =>
      html.match(new RegExp(`<td>${caption} :</td>(<td class="r">[^<]*</td>){2}`))?.[0];
    for (const [caption, paid] of [
      ['Cash Amount', '5900.00'],
      ['Card Amount', '0.00'],
      ['Chq Amount', '0.00'],
      ['Kasar Amount', '10.00'],
    ])
      expect(line(plain, caption!)).toBe(
        `<td>${caption} :</td><td class="r">${paid}</td><td class="r"></td>`,
      );
    expect(line(plain, 'Total Amount')).toContain('<td class="r">0.00</td>');
    const sold = saleReturnPrintHtml({
      ...d,
      header: { ...d.header, RTN_NET_AMT: 0, KASAR_AMT: 10 },
    });
    expect(line(sold, 'Kasar Amount')).toBe(
      '<td>Kasar Amount :</td><td class="r"></td><td class="r">10.00</td>',
    );
  });

  /** SalesRtnA4Gst.xml:2198, 2241, 2284, 2339: the condition reads the sale column, the field the RTN one. */
  it('SalesRtnA4Gst prints a tender only when the sale has an amount of it (U439)', () => {
    const d = data('T');
    const html = saleReturnPrintHtml({
      ...d,
      header: { ...d.header, CASH_AMT: 100, RTN_CARD_AMT: 50, RTN_KASAR_AMT: 5 },
    });
    expect(html).toContain('<td>Cash Amount :</td><td class="r">5900.00</td>');
    for (const hidden of ['Card Amount :', 'Chq Amount :', 'Kasar Amount :'])
      expect(html).not.toContain(hidden);
    expect(html).toContain('<td>Bill Outstanding :</td><td class="r">0.00</td>');
  });

  it('a T book prints SalesRtnA4Gst: the returned lines with HSN, RTN totals and the GST footer', () => {
    const html = saleReturnPrintHtml(data('T'));
    expect(html).toContain('<title>CREDIT NOTE</title>');
    expect(html).toContain('CRNOT-00002');
    expect(html).toContain('Against Invoice No :');
    expect(html).toContain('<td>GOLD CHAIN</td>');
    expect(html).not.toContain('GOLD RING');
    expect(html).toContain(
      '<td class="r">12000.00</td><td class="r"></td><td class="r">12900.00</td>',
    );
    // U331: @LbrPrint = 'N' hides Other Charg on the lines and in the total; the party's mobile is printed.
    expect(html).not.toContain('900.00</td><td class="r">12900.00');
    expect(html).toContain('Mobile : 9800000001');
    // U439: the sale's CASH_AMT is 0, which hides the section although RTN_CASH_AMT is 5,900.
    expect(html).not.toContain('Cash Amount :');
    expect(html).toContain('Authorised signatory');
  });

  it('SalesRtnA4Gst takes address and mobile from the voucher when it has an address, else from the party', () => {
    const d = data('T');
    const party = { AC_ADD1: 'Party Road', AC_CITY: 'Rajkot', AC_PHONE: '0281' };
    const own = { ...d.header, ADD1: 'Typed Lane', CITY: 'Surat', MOBILE: '97777' };
    const typed = saleReturnPrintHtml({ ...d, party, header: own });
    expect(typed).toContain('Typed Lane');
    expect(typed).toContain('Mobile : 97777');
    expect(typed).not.toContain('Party Road');
    const blank = saleReturnPrintHtml({ ...d, party, header: { ...own, ADD1: '', CITY: '' } });
    expect(blank).toContain('Party Road');
    expect(blank).toContain('Mobile : 0281');
  });

  /**
   * SalesRtnA4Gst.xml Section1: "Ledger Opening Bal :", "Ledger Closing Bal :" and their amounts are suppressed by
   * `{SL_DATA.AC_CODE} = '00045' OR {@OsPrint} = 'N'`, and `@OsPrint` is the constant 'N' (SalesRtnA4Gst.spec.json
   * formula OsPrint; no desktop form ever sets it: `grep OsPrint unified/src/csharp/DataCareNext/*.cs` finds nothing).
   * The desktop passes OpAmt / ClAmt (TR_SALE_RTN.cs:13613-13621) but the credit note never shows them.
   */
  it('SalesRtnA4Gst prints no Ledger Opening / Closing Bal: the layout suppresses them (@OsPrint = N)', () => {
    const html = saleReturnPrintHtml({ ...data('T'), balances: { opAmt: -1000, clAmt: 4900 } });
    expect(html).not.toContain('Ledger Opening Bal');
    expect(html).not.toContain('Ledger Closing Bal');
    expect(html).not.toContain('1000.00 Dr');
  });

  it('SalesRtnA4Gst has the "Date Of Invoice :" caption (no field beside it) and "Ref By :" with the party ref', () => {
    const d = data('T');
    const html = saleReturnPrintHtml({ ...d, party: { ...d.party, AC_REF_CODE: '00077' } });
    expect(html).toContain('<td class="k">Date Of Invoice :</td><td></td>');
    // Section34: "Ref By :" {AC_MAST.AC_REF_CODE} beside "Bill Outstanding :" RTN_BILL_OS, which has no suppress condition.
    expect(html).toContain('Ref By : 00077');
    expect(html).toContain('<td>Bill Outstanding :</td><td class="r">0.00</td>');
  });

  /**
   * Review finding 3. The web writer keeps the return's OWN header discount in SL_DATA.DISC_AMT (salesReturn.ts: the
   * discount is applied to the returned lines' net, `billTotals({ lineNetTotal, discountAmount })`), RTN_NET_AMT before
   * that discount and the tax on (net - discount). A return of 12,900 with a 100 discount at 3% therefore has tax
   * 384.00 (192 + 192) and total 13,184. The HSN summary prints the value taxed: 12,900 - 100 = 12,800, and its tax
   * column adds up to the 384 of the footer. A desktop return has DISC_AMT = 0 (TR_SALE_RTN.cs:12631), so nothing moves.
   */
  it('a discounted return: the HSN summary adds up to the value taxed and the tax of the footer', () => {
    const d = data('T');
    const html = saleReturnPrintHtml({
      ...d,
      header: {
        ...d.header,
        DISC_AMT: 100,
        TAX_PRC: 3,
        CGST_TAX: 192,
        SGST_TAX: 192,
        RTN_TOT_AMT: 13184,
        RTN_CASH_AMT: 13184,
      },
    });
    expect(html).toContain(
      '<td>7113</td><td>12800.00</td><td>192.00</td><td>192.00</td><td>384.00</td>',
    );
    expect(html).toContain('<td>Discount Amt :</td><td class="r">100.00</td>');
    expect(html).toContain('<td>CGST : 1.50% :</td><td class="r">192.00</td>');
    expect(html).toContain('<td>Total Amount :</td><td class="r">13184.00</td>');
  });

  it('a desktop return (DISC_AMT 0) keeps the returned value as the HSN taxable value', () => {
    const d = data('T');
    const html = saleReturnPrintHtml({
      ...d,
      header: { ...d.header, DISC_AMT: 0, CGST_TAX: 193.5, SGST_TAX: 193.5, RTN_TOT_AMT: 13287 },
    });
    expect(html).toContain(
      '<td>7113</td><td>12900.00</td><td>193.50</td><td>193.50</td><td>387.00</td>',
    );
  });

  it('always prints the IGST, CGST and SGST rows, at 0 too (U449, SalesRtnA4Gst.xml Sections 23, 13, 14)', () => {
    const d = data('T');
    const taxRows = (taxes: Record<string, number>) =>
      [
        ...saleReturnPrintHtml({ ...d, header: { ...d.header, ...taxes } }).matchAll(
          /<td>([CSI]GST) : [\d.]+% :<\/td><td class="r">([^<]*)<\/td>/g,
        ),
      ].map((m) => [m[1], m[2]]);
    expect(taxRows({ IGST_TAX: 0, CGST_TAX: 0, SGST_TAX: 0 })).toEqual([
      ['IGST', '-'],
      ['CGST', '-'],
      ['SGST', '-'],
    ]);
    expect(taxRows({ IGST_TAX: 387, CGST_TAX: 0, SGST_TAX: 0 })).toEqual([
      ['IGST', '387.00'],
      ['CGST', '-'],
      ['SGST', '-'],
    ]);
  });
});

it('G388: SalesRtnA4Gst of a book without a series prints the number alone', () => {
  const html = saleReturnPrintHtml({ ...data('T'), bookSrName: '' });
  expect(html).toMatch(/Invoice No :<\/td><td[^>]*>00002</);
  expect(html).not.toContain('-00002');
});

/**
 * G395: the Credit Note (book 346, a T book) prints the seller's head from CO_MAST as SalesRtnA4Gst places it: CO_NAME
 * (SalesRtnA4Gst.xml:622), CO_ADD1 (:634), `@CoAdd2` = CO_ADD2 ' , ' CO_ADD3 (:646), `@CoCity` = CO_CITY '   Mo : '
 * CO_MOBILE '  Ph : ' CO_PHONE (:658), `@GstNo` = 'GSTIN : ' CO_GST_NO (:710) and CO_STATE (:1200). SalesRtnA4, the
 * return of any other book, has the same head without `@GstNo` (SalesRtnA4.xml:547, 661, 927, 939).
 */
describe('G395: the return prints the company head of the company master', () => {
  const company = {
    CO_NAME: 'MOCK JEWELLERS',
    CO_ADD1: '12 MOCK ARCADE',
    CO_ADD2: 'MAIN ROAD',
    CO_ADD3: 'NEAR TOWER',
    CO_CITY: 'MOCKPUR',
    CO_MOBILE: '9000000001',
    CO_PHONE: '0790000001',
    CO_GST_NO: '24AAAAA0000A1Z5',
    CO_STATE: 'Gujarat',
  };
  const text = (html: string) =>
    html
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');

  it('the Credit Note (SalesRtnA4Gst) carries the name, address, mobile, phone, GSTIN and state', () => {
    const t = text(saleReturnPrintHtml({ ...data('T'), company }));
    expect(t).toContain('MOCK JEWELLERS');
    expect(t).toContain('12 MOCK ARCADE');
    expect(t).toContain('MAIN ROAD , NEAR TOWER');
    expect(t).toContain('MOCKPUR Mo : 9000000001 Ph : 0790000001');
    expect(t).toContain('GSTIN : 24AAAAA0000A1Z5');
    expect(t).toContain('State : Gujarat');
    expect(t).toContain('For : MOCK JEWELLERS');
  });

  it('the Sales Return (SalesRtnA4) carries the name, address, mobile and phone, and no company GSTIN', () => {
    const t = text(saleReturnPrintHtml({ ...data('N'), company }));
    expect(t).toContain('MOCK JEWELLERS');
    expect(t).toContain('12 MOCK ARCADE');
    expect(t).toContain('MAIN ROAD , NEAR TOWER');
    expect(t).toContain('MOCKPUR Mo : 9000000001 Ph : 0790000001');
    expect(t).not.toContain('24AAAAA0000A1Z5');
  });
});
