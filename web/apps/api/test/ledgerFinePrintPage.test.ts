import { describe, expect, it } from 'vitest';
import type { InOutResult } from '../src/modules/reports/ledgerInOut.js';
import { inOutPrintHtml } from '../src/modules/reports/ledgerInOutPrint.js';
import { finePrintHtml } from '../src/modules/reports/ledgerFinePrintPage.js';
import type { FinePrintResult, FinePrintRow } from '../src/modules/reports/ledgerFinePrints.js';
import { halfRowsOf, printField, printHeads, printRowsOf } from './printRows.js';

/**
 * Gold, Silver and JmaUdr with "Vch Summ" off, drawn from their Crystal files (G342): extraction_output/rpt_xml/JmUdFineHz.xml,
 * JmUdFineSlHz.xml, JmUdFine.xml, JmUdFineSl.xml, JmUdAmt.xml. Every expected figure is worked out by hand from the rows.
 */
const row = (o: Partial<FinePrintRow>): FinePrintRow => ({
  section: 1,
  coYear: '2023-2024',
  lcCode: '01',
  vchType: 'TGSL',
  ldName: null,
  itName: null,
  othAmt: 0,
  dataType: 'A',
  coBook: '026',
  vchNo: '00001',
  bookName: 'SALES',
  date: '2023-12-01',
  label: '',
  ldCode: '',
  itCode: '',
  itDesc: '',
  tagNo: '',
  pcs: 0,
  grossWt: 0,
  netWt: 0,
  touch: 0,
  west: 0,
  fine: 0,
  rate: 0,
  amount: 0,
  crAmt: 0,
  drAmt: 0,
  sign: '+',
  ...o,
});

const sale = row({
  sign: '-',
  itCode: 'CH',
  itName: 'CHAIN',
  itDesc: 'CHAIN 22K',
  grossWt: 10.5,
  netWt: 10,
  touch: 92,
  west: 2,
  fine: 9.4,
  othAmt: 260,
});
const cash = row({
  section: 11,
  sign: '+',
  ldCode: '00001',
  ldName: 'CASH ON HAND',
  crAmt: 5000,
});
const bank = { ...cash, ldCode: '00021', ldName: 'HDFC BANK', crAmt: 700 };
const cut = row({
  section: 6,
  coBook: '046',
  vchNo: '00002',
  vchType: 'RCUT',
  date: '2023-12-02',
  label: 'RATE CUT',
  ldCode: '00003',
  ldName: 'SALES A/C',
  fine: 2,
  rate: 6000,
});
const cutMoney = { ...cut, section: 7, fine: 0, sign: '-', drAmt: 12000 };

const result = (report: string, o: Partial<FinePrintResult> = {}): FinePrintResult => ({
  report,
  question: null,
  title: 'Ledr With Gold Fine Report As On 31/12/2023',
  parameters: [],
  period: { fromDate: '2023-04-01', toDate: '2023-12-31' },
  account: { acCode: '000203', acName: 'RAMESH', city: 'RAJKOT' },
  opening: { amount: -500, fine: 1.5 },
  closing: { amount: -6800, fine: -5.9 },
  rows: [sale, cash, bank, cut, cutMoney],
  totals: { rows: 5, fineIn: 2, fineOut: 9.4, crAmt: 5700, drAmt: 12000 },
  company: { name: 'DEMO JEWELLERS', address: '12 MARKET ROAD' },
  dataType: 'C',
  stones: [],
  ...o,
});
/** The filled fields of a line by name; a name that stands twice keeps its text. */
const fields = (html: string, kind: string): Array<Record<string, string>> =>
  [
    ...html.matchAll(new RegExp(`<tr(?: class="np")? data-row="${kind}"[^>]*>(.*?)</tr>`, 'gs')),
  ].map((m) =>
    Object.fromEntries(
      [...m[1]!.matchAll(/data-col="(\w+)"[^>]*>(.*?)<\/b>/g)]
        .filter((c) => c[2] !== '')
        .map((c) => [c[1]!, c[2]!]),
    ),
  );

describe('Gold and Silver, question No: JmUdFine, JmUdFineSl', () => {
  const html = finePrintHtml(
    result('JmUdFine', {
      stones: [
        { voucher: '2023-2024|01|026|00001', pcs: 3, gross: 0.5, net: 0.1, amount: 900 },
        { voucher: '2023-2024|01|026|00009', pcs: 8, gross: 1, net: 1, amount: 1 },
      ],
    }),
  );

  it('has the heading, the account with its city, and the columns of the file', () => {
    expect(printHeads(html).slice(-15)).toEqual(
      [
        'Book',
        'Vch Date',
        'Vch No',
        'Item Name',
        'Pcs',
        'Gr wt',
        'Net wt',
        'Tuch',
        'West',
        'OAmt',
      ].concat(['Cut Rate', 'Cr Fine', 'Dr Fine', 'Cr Amt', 'Dr Amt']),
    );
    expect(html).toContain('DEMO JEWELLERS');
    expect(html).toContain('>RAMESH ,RAJKOT<');
    expect(html).toContain('data-template="JmUdFine"');
  });

  it('prints a day, its lines and its Issue and Receive totals', () => {
    expect(fields(html, 'day').map((d) => d.date)).toEqual(['01/12/2023', '02/12/2023']); // D2-gold-no-off-p1-desk.png (U480)
    const lines = fields(html, 'line');
    // The number of the source stands in the key as text: the cash of source 11 comes after the item of source 1.
    expect(lines).toHaveLength(5);
    expect(lines[0]).toEqual({
      type: 'TGSL',
      date: '01/12/2023',
      vchNo: '00001',
      sign: '-',
      name: 'CHAIN',
      isuGross: '10.500',
      isuNet: '10.000',
      touch: '92.00',
      west: '2.00', // D2-gold-no-off-p1-desk.png (U480)
      oth: '260.00',
      drFine: '9.400',
    });
    // Two legs of a receipt: the desktop's key is the same for both and drops the second; the web prints both.
    expect(lines.slice(1, 3).map((l) => l.crAmt)).toEqual(['5000.00', '700.00']);
    expect(lines[3]).toMatchObject({ label: 'RATE CUT', cut: '6000.00', crFine: '2.000' });
    expect(fields(html, 'day-total')).toEqual([
      {
        date: '01/12/2023',
        isuGross: '10.500',
        isuNet: '10.000',
        oth: '260.00',
        drFine: '9.400',
        crAmt: '5700.00',
      },
      { date: '02/12/2023', crFine: '2.000', drAmt: '12000.00' },
    ]);
  });

  it('G398a: the frame and the column rules run down to the foot of every page, where the page footer stands', () => {
    // JmUdFine.xml:596, 648-698: Line3, Line11, Line4, Line7, Line8, Line15 and Line6 start in the page header and end in
    // Section15, the page footer (:1810), whose Line12 closes the frame (:1816); D2-gold-no-off-p1-desk.png.
    const frame = html.match(/<div data-frame="page"[^>]*>(.*?)<\/div><\/div>/s);
    expect(frame, 'a frame of the page').not.toBeNull();
    expect(frame![0]).toMatch(/^<div data-frame="page" style="position:fixed;inset:0"/);
    const downs = [
      ...frame![1]!.matchAll(/<i style="left:([\d.]+)pt;top:([\d.]+)pt;bottom:([\d.]+)pt/g),
    ];
    // Every rule down of the heading: the two sides from the account line, the columns from the heading line.
    expect(downs.map((d) => d[1])).toEqual([
      '6.0',
      '572.3',
      '110.3',
      '386.5',
      '426.0',
      '465.0',
      '519.0',
    ]);
    expect(downs.map((d) => d[2])).toEqual([
      '54.0',
      '54.0',
      '72.0',
      '72.0',
      '72.0',
      '72.0',
      '72.0',
    ]);
    // They end at the rule of the page footer (Section15 h=159, Line12 at its top).
    expect(new Set(downs.map((d) => d[3]))).toEqual(new Set(['8.0']));
    expect(frame![1]).toContain('<div class="foot">');
    // The foot is kept free on every page, and is no longer a line right under the closing.
    expect(html).toContain('<tfoot><tr><td style="height:8.0pt"></td></tr></tfoot>');
    expect(html.split('<div class="foot">')).toHaveLength(2); // once, in the frame: no row under the closing
  });

  it('G398a: the Silver file (JmUdFineSl) draws the same frame to the foot of the page', () => {
    // JmUdFineSl.xml:605, 657-707: the same seven rules end in Section15, the page footer (:1819), closed by Line12 (:1825).
    const silver = finePrintHtml(result('JmUdFineSl'));
    const frame = silver.match(/<div data-frame="page"[^>]*>(.*?)<\/div><\/div>/s);
    expect(frame, 'a frame of the page').not.toBeNull();
    const downs = [
      ...frame![1]!.matchAll(/<i style="left:([\d.]+)pt;top:([\d.]+)pt;bottom:([\d.]+)pt/g),
    ];
    expect(downs.map((d) => d[1])).toEqual([
      '6.0',
      '572.3',
      '110.3',
      '386.5',
      '426.0',
      '465.0',
      '519.0',
    ]);
    expect(silver).toContain('<tfoot><tr><td style="height:8.0pt"></td></tr></tfoot>');
    expect(silver.split('<div class="foot">')).toHaveLength(2);
  });

  it('prints the stones of a voucher once, under its first line', () => {
    expect(fields(html, 'stone')).toEqual([
      { pcs: '3', gross: '0.500', net: '0.100', amount: '900.00' },
    ]);
  });

  it('puts the opening on its side and adds it to the closing of that side', () => {
    expect(fields(html, 'opening')).toEqual([{ opFineJma: '1.500', opAmtUdr: '500.00' }]);
    expect(fields(html, 'closing')).toEqual([
      {
        fineJma: '3.500',
        fineUdr: '9.400',
        amtJma: '5700.00',
        amtUdr: '12500.00',
        clFine: '5.900',
        clFineSide: 'Udhar',
        clAmt: '6800.00',
        clAmtSide: 'Udhar',
      },
    ]);
  });

  it('closes the Cr fine with the fine also without an opening, where the Gold file reads the labour total', () => {
    const none = finePrintHtml(result('JmUdFine', { opening: { amount: 0, fine: 0 } }));
    expect(printField(none, 'fineJma')).toBe('2.000');
    expect(fields(none, 'opening')).toEqual([
      { opFineJma: '0.000', opFineUdr: '0.000', opAmtJma: '0.00', opAmtUdr: '0.00' },
    ]);
  });

  it('keeps an issue of book 032 out of the Dr fine (@DrFine), in the Silver file too', () => {
    const silver = finePrintHtml(result('JmUdFineSl', { rows: [{ ...sale, coBook: '032' }] }));
    expect(fields(silver, 'line')[0]).not.toHaveProperty('drFine');
    expect(printField(silver, 'fineUdr')).toBe('0.000');
    expect(silver).toContain('data-template="JmUdFineSl"');
  });

  it('prints no stones of book 032, the Estimate (JmUdFine.xml:1284, U445)', () => {
    const stones = (coBook: string) =>
      fields(
        finePrintHtml(
          result('JmUdFine', {
            rows: [{ ...sale, coBook }],
            stones: [
              {
                voucher: `2023-2024|01|${coBook}|00001`,
                pcs: 3,
                gross: 0.5,
                net: 0.1,
                amount: 900,
              },
            ],
          }),
        ),
        'stone',
      );
    expect(stones('026')).toHaveLength(1);
    expect(stones('032')).toEqual([]);
  });

  it('names the item of a line with a weight, and gives the text of the row to one without (JmUdFine.xml:1201, 1213, U445)', () => {
    const both = { ...sale, label: 'RATE CUT' };
    const [weight, none] = fields(
      finePrintHtml(result('JmUdFine', { rows: [both, { ...both, grossWt: 0 }] })),
      'line',
    );
    expect(weight).toMatchObject({ name: 'CHAIN' });
    expect(weight).not.toHaveProperty('label');
    expect(none).toMatchObject({ label: 'RATE CUT' });
    expect(none).not.toHaveProperty('name');
  });
});

describe('Gold and Silver, question Yes: JmUdFineHz, JmUdFineSlHz', () => {
  it('Gold: the item by its description, money by the text of the row, else by the account', () => {
    const html = finePrintHtml(result('JmUdFineHz'));
    expect(halfRowsOf(html, 'Udr', 'item')).toEqual([
      [
        'TGSL',
        '00001',
        '01/12/23',
        'CHAIN 22K',
        '10.500',
        '10.000',
        '92.00',
        '2.00',
        '260.00',
        '9.400',
      ],
    ]);
    expect(halfRowsOf(html, 'Jma', 'item').map((l) => [l[3], l.at(-2), l.at(-1)])).toEqual([
      ['RATE CUT', '6000.00', '2.000'],
    ]);
    expect(halfRowsOf(html, 'Jma', 'ledger').map((l) => l.slice(3))).toEqual([
      ['CASH ON HAND', '5000.00'],
      ['HDFC BANK', '700.00'],
    ]);
    expect(halfRowsOf(html, 'Udr', 'ledger').map((l) => l.slice(3))).toEqual([
      ['RATE CUT', '12000.00'],
    ]);
    expect(fields(html, 'closing')[0]).toMatchObject({ fineJma: '3.500', amtUdr: '12500' });
  });

  it('Gold: a cut and a bank leg of one voucher keep their own lines, whatever their order (U414)', () => {
    // WHS 00030: 0.970 at 7000 with 4000 by cheque; both rows have no item, touch or west.
    const leg = { coBook: '046', vchNo: '00030', vchType: 'WSALE', date: '2023-12-02' };
    const cheque = row({ ...leg, ldCode: '00002', ldName: 'BANK A/C', crAmt: 4000 });
    const fine = row({ ...cut, ...leg, fine: 0.97, rate: 7000 });
    for (const rows of [
      [cheque, fine],
      [fine, cheque],
    ]) {
      const html = finePrintHtml(result('JmUdFineHz', { rows }));
      expect(halfRowsOf(html, 'Jma', 'item').map((l) => [l[3], l.at(-2), l.at(-1)])).toEqual([
        ['RATE CUT', '7000.00', '0.970'],
      ]);
      expect(halfRowsOf(html, 'Jma', 'ledger').map((l) => l.slice(3))).toEqual([
        ['BANK A/C', '4000.00'],
      ]);
    }
  });

  it('Silver: the item by its name of the master, money by the account', () => {
    const html = finePrintHtml(result('JmUdFineSlHz'));
    expect(halfRowsOf(html, 'Udr', 'item')[0]![3]).toBe('CHAIN');
    expect(halfRowsOf(html, 'Udr', 'ledger')[0]![3]).toBe('SALES A/C');
  });

  it('cuts the name of the book at its box, as V-G111-silver-hz-desk.png shows (U411)', () => {
    const html = finePrintHtml(result('JmUdFineSlHz', { rows: [{ ...cash, vchType: 'WSALE' }] }));
    expect(html).toMatch(/<b class="i\d+" data-col="type">WSAL<\/b>/);
  });
});

describe('Prints of W7: figures and sides that keep their place', () => {
  const inOut = (over: Record<string, unknown>) =>
    ({
      report: 'LedrInOut',
      company: { name: 'DEMO JEWELLERS', address: '' },
      title: 'T',
      account: { acCode: '1', acName: 'RAMESH' },
      opening: { amount: 0, fine: 0 },
      closing: { amount: 0, fine: 0 },
      rows: [
        {
          vchType: 'TGSL',
          vchNo: '00001',
          date: '2026-12-02',
          coBook: '026',
          bookName: 'SALES',
          acCode: '1',
          itCode: 'CH',
          itDesc: 'CHAIN',
          pcs: 1,
          grossWt: 8.5,
          netWt: 8.25,
          touch: 92,
          west: 0,
          fine: 0,
          rate: 6500,
          lbrAmt: 4538,
          othAmt: 0,
          netAmt: 100,
          crAmt: 0,
          drAmt: 100,
          sign: '-',
          entryType: 'S',
          inOut: 'I',
          ...over,
        },
      ],
    }) as unknown as InOutResult;

  it('narrows a labour amount as wide as its box, so it does not touch the net weight (U410)', () => {
    const lbr = (html: string) => html.match(/<b class="i\d+"([^>]*)data-col="lbr"/)![1];
    expect(lbr(inOutPrintHtml(inOut({ lbrAmt: 1234567 })))).toMatch(/scaleX\(0\.[89]\d\)/);
    expect(lbr(inOutPrintHtml(inOut({ lbrAmt: 45 })))).not.toContain('scaleX');
  });

  it('In Out: a dash for no labour, other charge or fine, an empty cell for no rate (D2-inout-off-p1-desk.png, U479)', () => {
    const cells = (over: Parameters<typeof inOut>[0]) =>
      halfRowsOf(inOutPrintHtml(inOut(over)), 'Udr', 'item')[0]!.slice(3);
    expect(cells({ lbrAmt: 0, othAmt: 0, rate: 0 })).toEqual([
      'CHAIN',
      '8.500',
      '8.250',
      '-',
      '-',
      '',
      '-',
      '100.00',
    ]);
    expect(cells({ lbrAmt: 2750, othAmt: 0, rate: 5888 })).toEqual([
      'CHAIN',
      '8.500',
      '8.250',
      '2750',
      '-',
      '5888',
      '-',
      '100.00',
    ]);
  });

  it('prints the date of Ac Purc as dd/MM/yy, at the size of the line (U412)', () => {
    const purchase = inOutPrintHtml({ ...inOut({}), report: 'AcPurcRpt' });
    expect(purchase).toMatch(/font-size:9\.0pt" data-col="vchDate">02\/12\/26</);
  });
});

describe('JmaUdr: JmUdAmt', () => {
  it('leaves the opening line out when it is 0 (JmUdAmt.xml:1197, U446)', () => {
    const html = finePrintHtml(result('JmUdAmt', { opening: { amount: 0, fine: 0 } }));
    expect(fields(html, 'opening')).toEqual([]);
    expect(fields(html, 'closing')).toHaveLength(1);
  });

  it('lists the credits beside the debits by date and number, with their own totals', () => {
    const html = finePrintHtml(
      result('JmUdAmt', {
        title: 'Jama Udhar Report As On 31/12/2023',
        rows: [cutMoney, cash, bank],
      }),
    );
    expect(halfRowsOf(html, 'Jma', 'ledger')).toEqual([
      ['5000.00', '01/12/2023', '00001', 'TGSL', 'CASH ON HAND'],
      ['700.00', '01/12/2023', '00001', 'TGSL', 'HDFC BANK'],
    ]);
    expect(halfRowsOf(html, 'Udr', 'ledger')).toEqual([
      ['12000.00', '02/12/2023', '00002', 'RCUT', 'SALES A/C'],
    ]);
    expect(printRowsOf(html, 'account')).toEqual([['000203', 'RAMESH ,RAJKOT']]);
    expect(fields(html, 'opening')).toEqual([{ opAmtUdr: '500.00' }]);
    // The file's closing of a side is the sum of its lines; the opening is in the account's balance only.
    expect(fields(html, 'closing')).toEqual([
      { amtJma: '5700.00', amtUdr: '12000.00', clAmt: '6800.000', clAmtSide: 'Udhar' }, // three places: D2-jmaudr-off-p1-desk.png
    ]);
  });
});
