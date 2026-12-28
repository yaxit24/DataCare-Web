import { describe, expect, it } from 'vitest';
import { saleBillFooter } from '../src/modules/documents/docChrome.js';
import { headLines } from '../src/modules/documents/billFormats.js';
import { cashBankBillHtml } from '../src/modules/documents/cashBankBill.js';
import { prRtnBillHtml } from '../src/modules/documents/purchaseReturnBill.js';
import { locationHeader } from '../src/modules/documents/voucherDocument.js';
import { purchaseGstBillHtml } from '../src/modules/purchase/purchasePrint.js';
import { orderNumberText } from '../src/modules/reports/orderReportValues.js';
import { chooseSaleTemplate } from '../src/modules/sales/salePrintChoice.js';
import { salesBillHtml } from '../src/modules/sales/salesBill.js';
import { rateCutBillHtml } from '../src/modules/sales/wholesaleBillLayouts.js';

/** W8: each expected value is read from the shipped Crystal file named in the test, not from the web. */
const company = {
  CO_NAME: 'MAIN SHOP',
  CO_ADD1: 'MAIN ROAD',
  CO_CITY: 'SURAT',
  CO_PIN: '395001',
  CO_GST_NO: 'GST-OF-COMPANY',
};
const location = {
  LC_NAME: 'BRANCH TWO',
  LC_ADD1: 'RING ROAD',
  LC_ADD2: 'FLOOR 1',
  LC_ADD3: '',
  LC_CITY: 'RAJKOT',
  LC_MOBILE: '9800000002',
  LC_PHONE: '0281',
};

describe('B358: Report Hader = Location heads the bill with the location (@CoName, @CoAdd1, @CoAdd2, @CoCity)', () => {
  const branch = locationHeader({ ...company, REP_ADD_TYPE: 'L' }, location);
  it.each(['C', 'B', '', undefined])('%s keeps the company', (REP_ADD_TYPE) => {
    expect(locationHeader({ ...company, REP_ADD_TYPE }, location).CO_NAME).toBe('MAIN SHOP');
  });
  it('L prints the location, the company GSTIN and "For : " the company (@for)', () => {
    const html = cashBankBillHtml([{ SR_NO: 1, REC_AMT: 1 }], { company: branch });
    expect(html).toContain('<div class="co-name">BRANCH TWO</div>');
    expect(html).toContain('RING ROAD<br/>FLOOR 1 , <br/>RAJKOT Mo : 9800000002 Ph : 0281');
    expect(html).not.toContain('395001');
    // The number stays the company's own; CashBankBill has no field for it, the GST files do (U470).
    expect(html).not.toContain('GST-OF-COMPANY');
    expect(headLines(branch, true)).toContain('GSTIN : GST-OF-COMPANY');
    expect(html).toContain('For : MAIN SHOP');
    expect(saleBillFooter(branch)).toContain('For : MAIN SHOP');
  });
  it('a location that is missing keeps the company', () => {
    expect(locationHeader({ ...company, REP_ADD_TYPE: 'L' }, undefined).CO_NAME).toBe('MAIN SHOP');
  });
});

describe('B356: SalesBillA4 has a Labour column where SalesBillA4Gst has Amount', () => {
  const line = { SR_NO: 1, IT_NAME: 'RING', ITM_AMT: 50000, OTH_AMT: 250, NET_AMT: 51250 };
  const print = (patch: object, file = 'SalesBillA4') =>
    salesBillHtml({ VCH_NO: '00001' }, [{ ...line, LBR_AMT: 1000, ...patch }], {
      a4Labour: chooseSaleTemplate({ coBook: '032', file }).a4Labour,
    });
  const cells = (labour: string) =>
    `<td class="r">${labour}</td><td class="r">250.00</td><td class="r">51250.00</td>`;
  it('@LbrAmt: the per cent, else the rate, else the amount; Other Charg is OTH_AMT alone', () => {
    const html = print({ LBR_PRC: 2 });
    expect(html).toContain('<th>Labour</th><th>Other Charg</th>');
    expect(html).not.toContain('<th>Amount</th>');
    expect(html).toContain(cells('2.00%'));
    expect(print({ LBR_RATE: 100 })).toContain(cells('100.00'));
    expect(print({})).toContain(cells('1000.00'));
  });
  it('a silver line leaves Labour empty (IT_TYPE = S), and the total row adds ITM_AMT (RTotal7)', () => {
    const html = print({ ITEM_TYPE: 'S' });
    expect(html).toContain(cells(''));
    expect(html).toContain('<td class="r">50000.00</td><td class="r">250.00</td>');
  });
  it('SalesBillA4Gst keeps Amount, with the labour in Other Charg', () => {
    const html = print({}, 'SalesBillA4Gst');
    expect(html).toContain('<th>Amount</th>');
    expect(html).toContain('<td class="r">50000.00</td><td class="r">1250.00</td>');
  });
});

it('B357: the GST bill of a purchase or a return prints Vch Desc (PrRtnBillGst, PurcBillA4Gst Section11)', () => {
  const html = purchaseGstBillHtml({
    ...{ header: { VCH_NO: '00004', VCH_DESC: 'BACK TO <MAKER>' }, lines: [], company },
    ...{ party: {}, bookName: 'DEBIT NOTE', bookSrName: 'DN' },
  } as any);
  expect(html).toContain('<b>Vch Desc :</b> BACK TO &lt;MAKER&gt;');
});

it('U360: PrRtnBill suppresses both Silver Bal fields', () => {
  const html = prRtnBillHtml({
    ...{ header: {}, lines: [], company, party: {}, bookName: 'RETURN' },
    balances: { opAmt: 1, clAmt: 1, opGold: 1, clGold: 1, opSilver: 5, clSilver: 5 },
  });
  expect(html).toContain('Opning Gold : 1.000 Cr');
  expect(html).not.toContain('Silver');
});

it('U359: RateCutBill leaves out each row that is 0', () => {
  const html = rateCutBillHtml({ voucherNo: '00001' }, {
    TOT_FINE_DR: 2,
    FINE_RATE: 6500,
    DR_AMT: 13000,
    SL_CASH_AMT: 13000,
  } as any);
  expect(html).toContain('Issue (Udhar) Fine :');
  expect(html).toContain('Cash Rec Amt :');
  for (const absent of ['Receive (Jama)', 'Cheque', 'Kasar', 'Kasr', 'Os Amt', 'Cash Pay'])
    expect(html, absent).not.toContain(absent);
  expect(html.match(/Total amount :/g)).toHaveLength(1);
});

it.each([
  ['{SL_ORD_DETL.ITM_GWT}', '5', '5.000'],
  ['{#RTotal0}', '3.3', '3.300'],
  ['{SL_ORD_IDTL.IT_GWT}', '0.101', '0.10'],
  ['{SL_ORD_DETL.NET_AMT}', '7700', '7700.00'],
  ['{SL_ORD_DETL.OTH_AMT}', '123456.5', '123,456.50'],
  ['{SL_ORD_DATA.CASH_AMT}', '0', '0.00'],
  ['{SL_ORD_DETL.ITM_PCS}', '1', '1'],
  ['{SL_ORD_DETL.NET_AMT}', '', ''],
])('U357: the order files print %s %s as %s', (field, value, shown) => {
  expect(orderNumberText('OrderBill', field, value)).toBe(shown);
});

it.each(['TourOrdVch', 'TourOrdImg'])(
  'U357: %s was not measured and prints as stored',
  (report) => {
    expect(orderNumberText(report, '{SL_ORD_IDTL.IT_GWT}', '0.123')).toBe('0.123');
  },
);

/** U450: OrderVch.rpt has both balances NotNegative with the separator; OrderBill and OrdVchImg without it. */
it.each([
  ['OrderVch', '{@OpAmt}', '-500', '500.00'],
  ['OrderVch', '{@ClAmt}', '1200', '1,200.00'],
  ['OrderVch', '{@ClAmt}', '0', '0.00'],
  ['OrderVch', '{SL_ORD_DATA.ADV_AMT}', '1200', '1200.00'],
  ['OrderBill', '{@OpAmt}', '-1500', '1500.00'],
  ['OrdVchImg', '{@ClAmt}', '0', ''],
])('%s prints %s %s as "%s"', (report, field, value, shown) => {
  expect(orderNumberText(report, field, value)).toBe(shown);
});
