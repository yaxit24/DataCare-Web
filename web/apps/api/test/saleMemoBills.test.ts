import { describe, expect, it } from 'vitest';
import { saleMemoBillHtml, type SaleMemoLayout } from '../src/modules/sales/saleMemoBills.js';
import { chooseSaleTemplate } from '../src/modules/sales/salePrintChoice.js';

/** W9 (B356): the captions, columns and conditions of SalesBillHz.rpt and SalesBillVr.rpt (extraction_output/rpt_xml). */
const header = {
  ...{
    VCH_NO: '00007',
    VCH_DATE: '2026-12-28',
    BILL_NO: 'B-9',
    AC_CODE: '00100',
    AC_NAME: 'RAMESH',
  },
  ...{
    VCH_DESC: 'RING LOT',
    NET_AMT: 12000,
    DISC_AMT: 0,
    TAX_PRC: 3,
    TAX_AMT: 360,
    TOT_AMT: 12360,
  },
  ...{ CASH_AMT: 2000, SCHM_AMT: 300, BILL_OS: 10060, MOBILE: '900', CGST_TAX: 180, SGST_TAX: 180 },
};
const line = {
  ...{ SR_NO: 1, TAG_NO: 'T1', IT_NAME: 'GOLD RING', ITM_REMARK: 'WITH STONE', HSN_CODE: '7113' },
  ...{ ITM_PCS: 1, ITM_GWT: 2.5, ITM_NWT: 2, ITM_RATE: 5000, LBR_RATE: 750, LBR_AMT: 1500 },
  ...{ OTH_AMT: 500, NET_AMT: 12000 },
  SUB_ITEMS: [{ name: 'Ruby', pcs: 3, grossWt: 0.5, rate: 0, amount: 450, netAmount: 500 }],
};
const bill = {
  ...{ header, lines: [line], bookName: 'Estimate', party: { AC_CITY: 'SURAT', AC_MOBILE: '800' } },
  company: { CO_NAME: 'SHOP', CO_GST_NO: 'GST-NUMBER', CO_CITY: 'SURAT' },
  balances: { opAmt: -500, clAmt: 700 },
};
const print = (layout: SaleMemoLayout, patch: object = {}) =>
  saleMemoBillHtml(layout, { ...bill, header: { ...header, ...patch } }, 'DUPLICATE');
const cells = (html: string, row: number) =>
  [
    ...html
      .split('<tbody>')[1]!
      .split('</tr>')
      [row]!.matchAll(/<td[^>]*>([^<]*)/g),
  ].map((m) => m[1]);
const heads = (html: string) => [...html.matchAll(/<th(?: [^>]*)?>([^<]*)/g)].map((m) => m[1]);
const totals = (html: string) =>
  [...html.split('class="tot"')[1]!.matchAll(/<tr><td>([^<]*)<\/td><td class="r">([^<]*)/g)].map(
    (m) => [m[1], m[2]],
  );

describe('SalesBillHz', () => {
  it('has its own columns, with the remark behind the tag, and no stones (U435)', () => {
    const html = print('hz');
    expect(heads(html)).toEqual([
      'SNO',
      'Item Name',
      'Pcs.',
      'Gr Wt.',
      'Net Wt',
      'Rate',
      'Lbr Rate',
      'Oth Amt',
      'Net Amount',
    ]);
    expect(cells(html, 0)).toEqual([
      '1',
      'T1 - WITH STONE',
      '1',
      '2.500',
      '2.000',
      '5,000.00',
      '750.00',
      '500.00',
      '12,000.00',
    ]);
    expect(html).not.toContain('Ruby');
  });
  it('adds up with one Tax row, leaves out what is 0 and prints the words in capitals', () => {
    expect(totals(print('hz'))).toEqual([
      ['Net Amount :', '12,000.00'],
      ['Tax : 3%', '360.00'],
      ['Total Amount :', '12,360.00'],
      ['Cash Amount :', '2,000.00'],
      ['Scheme Amount :', '300.00'],
      ['Bill Oustanding :', '10,060.00'],
    ]);
    expect(totals(print('hz', { DISC_AMT: 100, TAX_AMT: 0 })).slice(0, 3)).toEqual([
      ['Net Amount :', '12,000.00'],
      ['Discount Amt :', '100.00'],
      ['Total Amount :', '12,360.00'],
    ]);
    expect(print('hz')).toContain('TWELVE THOUSAND THREE HUNDRED SIXTY ONLY');
  });
  it('holds the Ref No, the copy, both balances and signatures, and nothing of the GST bill', () => {
    const html = print('hz');
    for (const text of [
      'Ref No :',
      'B-9',
      'DUPLICATE',
      'Mo : 900',
      'For : SHOP',
      'Party signature.',
    ])
      expect(html, text).toContain(text);
    expect(html).toContain('<b>Ledger Opening Bal :</b> -500.00 Dr');
    expect(html).toContain('<b>Ledger Closing Bal :</b> 700.00 Cr');
    for (const absent of ['GST', '7113', 'HSN', 'Terms'])
      expect(html, absent).not.toContain(absent);
  });
});

describe('SalesBillVr', () => {
  it('has no Oth Amt column, names the item and prints the stone amount under Lbr Rate (U436)', () => {
    const html = print('vr');
    expect(heads(html)).not.toContain('Oth Amt');
    expect(cells(html, 0)).toEqual([
      '1',
      'T1 - GOLD RING',
      '1',
      '2.500',
      '2.000',
      '5,000.00',
      '750.00',
      '12,000.00',
    ]);
    expect(cells(html, 1)).toEqual(['', 'Ruby', '3', '0.50', '', '', '500.00', '']);
  });
  it('prints Amt Bal in the head and Os Bal at the foot, small words, and no Ref No', () => {
    const html = print('vr');
    expect(html).toContain('<td class="k">Amt Bal :</td><td>-500.00 Dr</td>');
    expect(html).toContain('<b>Os Bal :</b> 700.00 Cr');
    expect(html).toContain('</b> twelve thousand three hundred sixty<');
    expect(html).not.toContain('Ref No');
    expect(totals(html)[0]).toEqual(['Net Amt :', '12,000.00']);
    expect(html).toContain('Mo : 800'); // the bill has no address of its own, so its mobile is not taken
  });
});

it.each(['hz', 'vr'] as const)('%s: the counter cash party has no balances', (layout) => {
  const html = print(layout, { AC_CODE: '00045' });
  expect(html).not.toContain('Bal :');
});

it('the installer file names choose their layouts (TR_SALE.cs:16288-16315)', () => {
  const template = (file: string) => chooseSaleTemplate({ coBook: '032', file }).template;
  expect(template('SalesBillHz')).toBe('memo-hz');
  expect(template('SalesBillVr')).toBe('memo-vr');
  expect(template('SalesBillA4')).toBe('tax-invoice');
});
