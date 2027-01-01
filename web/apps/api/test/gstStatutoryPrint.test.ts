import { describe, expect, it } from 'vitest';
import {
  assembleBills,
  assembleReturn,
  partyType,
  type GstTaxRecord,
} from '../src/modules/reports/gstPrintFigures.js';
import {
  gstBillsHtml,
  gstPrintTitle,
  gstr3Html,
  type GstPrintContext,
} from '../src/modules/reports/gstPrintHtml.js';
import { gstr1Selection } from '../src/modules/reports/gstPrintData.js';
import { parseGstPrintRequest } from '../src/modules/reports/gstPrintRequest.js';
import { printRowsOf } from './printRows.js';

/**
 * The statutory GST prints (RP_GST Gstr 1, Gstr 2, Gstr 3; Gstr_1.RPT, Gstr_2.RPT, GSTR_3.RPT). Every expected figure is
 * worked out by hand from the layouts' formulas (web/apps/api/report-specs/Gstr_*.spec.json) and their grouping and
 * sort order (extraction_output/rpt_xml/Gstr_*.xml), with the Win(2) Lite print as the authority where it differs
 * (plan rows B224, B225, U244; the divergences are recorded in orchestration/LITE-FINISH-PLAN.md):
 *
 *   groups      Gstr 1 and Gstr 2: VCH_DATE, then @VchGroup = CO_YEAR+CO_BOOK+VCH_NO+TAX_CODE+NET_AMT+ISR_NO; a line is
 *               printed per group, from its first record, with the group's sums of @IGST, @CGST and @SGST
 *   @GrossVal   Gstr 1: NET_AMT - DISC_AMT, negated unless TAX_SIGN = '+'.  Gstr 2: NET_AMT (B224: the taxable value the
 *               Lite desktop prints, not the Jun 2026 Gstr_2.xml's TOT_AMT), negated unless TAX_SIGN = '-'
 *   Gstr 3      B225: the Lite desktop prints the outward group first, every figure positive on both sides, and
 *               Balance Tax = inward - outward; the Jun 2026 Gstr_3.xml signs and orders are not followed
 *   zero cells   U244: a zero rate or amount prints '-' in the bill rows and the Gstr 3 summary lines
 *   grand total {#RTotal1} and {#RTotal0} add the first record of each group; Sum({@IGST}) adds every record
 */
const rec = (over: Partial<GstTaxRecord> = {}): GstTaxRecord => ({
  order: 1,
  lcCode: '01',
  coYear: '2024-2025',
  coBook: 'GSL',
  vchNo: '00001',
  vchDate: '2024-04-05',
  taxCode: '91',
  taxType: 'CGST',
  taxSign: '+',
  taxPrc: '1.5000',
  netAmt: '1000.00',
  taxAmt: '14.85',
  discAmt: '10.00',
  totAmt: '1019.70',
  isrNo: '0',
  partyName: '',
  billNo: '',
  bookSrName: 'S',
  acName: 'BUYER ONE',
  acGstNo: '',
  acGstType: 'L',
  stateShort: 'GJ',
  stateCode: '24',
  ...over,
});

/**
 * The cells of the first row that starts with the given text, as the print wrote them. The bill and summary rows
 * start with a bare `<td>`; the form header above them has rows that start with `1` and `2` too (`<td class="n">`),
 * so a bare cell is asked for unless the caption carries attributes (Grand Total).
 */
const row = (html: string, first: string, plain = true): string[] => {
  const start = plain ? '<td>' : '<td[^>]*>';
  const hit = new RegExp(
    `<tr[^>]*>${start}${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</td>.*?</tr>`,
  ).exec(html);
  expect(hit, `a row starting ${first}`).not.toBeNull();
  return [...hit![0].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((cell) => cell[1] ?? '');
};

describe('Gstr 1 (Gstr_1.RPT): one line per bill group', () => {
  it("prints a CGST + SGST bill as one line with the first record's rates and the group sums", () => {
    // Taxable 1000 - 10 = 990; 3% = 29.70 as CGST 14.85 + SGST 14.85; the bill is 1,019.70.
    const out = assembleBills('gstr1', [rec({ order: 1 }), rec({ order: 2, taxType: 'SGST' })]);
    expect(out.lines).toEqual([
      {
        vchNo: 'S-00001',
        date: '2024-04-05',
        party: 'BUYER ONE',
        gstNo: '',
        goods: 990,
        igstRate: 0,
        igst: 0,
        cgstRate: 1.5,
        cgst: 14.85,
        sgstRate: 1.5,
        sgst: 14.85,
        total: 1019.7,
        state: 'GJ',
      },
    ]);
    expect(out.totals).toEqual({ goods: 990, igst: 0, cgst: 14.85, sgst: 14.85, total: 1019.7 });
  });

  it('prints an IGST bill with its IGST rate and the party name typed on the bill', () => {
    const out = assembleBills('gstr1', [
      rec({
        vchNo: '00002',
        taxType: 'IGST',
        taxPrc: '3.0000',
        netAmt: '500.00',
        discAmt: '0.00',
        taxAmt: '15.00',
        totAmt: '515.00',
        partyName: 'WALK-IN',
        stateShort: 'MH',
      }),
    ]);
    expect(out.lines[0]).toMatchObject({
      vchNo: 'S-00002',
      party: 'WALK-IN',
      goods: 500,
      igstRate: 3,
      igst: 15,
      cgstRate: 0,
      cgst: 0,
      sgstRate: 0,
      total: 515,
      state: 'MH',
    });
  });

  it('negates a sales return (TAX_SIGN -) and lists it by date before the later sale', () => {
    const out = assembleBills('gstr1', [
      rec({ order: 1, vchNo: '00001', vchDate: '2024-04-05' }),
      rec({ order: 2, vchNo: '00001', vchDate: '2024-04-05', taxType: 'SGST' }),
      rec({
        order: 3,
        coBook: 'GSR',
        bookSrName: 'SR',
        vchNo: '00005',
        vchDate: '2024-04-03',
        taxSign: '-',
        netAmt: '100.00',
        discAmt: '0.00',
        taxAmt: '1.50',
        totAmt: '103.00',
      }),
      rec({
        order: 4,
        coBook: 'GSR',
        bookSrName: 'SR',
        vchNo: '00005',
        vchDate: '2024-04-03',
        taxSign: '-',
        taxType: 'SGST',
        netAmt: '100.00',
        discAmt: '0.00',
        taxAmt: '1.50',
        totAmt: '103.00',
      }),
    ]);
    expect(
      out.lines.map((line) => [
        line.vchNo,
        line.date,
        line.goods,
        line.cgst,
        line.sgst,
        line.total,
      ]),
    ).toEqual([
      ['SR-00005', '2024-04-03', -100, -1.5, -1.5, -103],
      ['S-00001', '2024-04-05', 990, 14.85, 14.85, 1019.7],
    ]);
    // Goods 990 - 100; CGST and SGST 14.85 - 1.50; total 1,019.70 - 103.
    expect(out.totals).toEqual({ goods: 890, igst: 0, cgst: 13.35, sgst: 13.35, total: 916.7 });
  });

  it("prints a bill with two tax slabs as two lines, and the totals add each group's first record", () => {
    // One voucher, two slabs (TAX_CODE 91 on 200.00 and 92 on 300.00); TOT_AMT repeats the bill's 506.00 on both.
    const out = assembleBills('gstr1', [
      rec({
        order: 1,
        vchNo: '00003',
        taxCode: '91',
        netAmt: '200.00',
        discAmt: '0.00',
        taxAmt: '3.00',
        totAmt: '506.00',
      }),
      rec({
        order: 2,
        vchNo: '00003',
        taxCode: '91',
        taxType: 'SGST',
        netAmt: '200.00',
        discAmt: '0.00',
        taxAmt: '3.00',
        totAmt: '506.00',
      }),
      rec({
        order: 3,
        vchNo: '00003',
        taxCode: '92',
        taxPrc: '2.5000',
        netAmt: '300.00',
        discAmt: '0.00',
        taxAmt: '7.50',
        totAmt: '506.00',
      }),
      rec({
        order: 4,
        vchNo: '00003',
        taxCode: '92',
        taxPrc: '2.5000',
        taxType: 'SGST',
        netAmt: '300.00',
        discAmt: '0.00',
        taxAmt: '7.50',
        totAmt: '506.00',
      }),
    ]);
    expect(
      out.lines.map((line) => [line.goods, line.cgstRate, line.cgst, line.sgst, line.total]),
    ).toEqual([
      // Groups sort on the text of @VchGroup: ...91200.00... before ...92300.00...
      [200, 1.5, 3, 3, 506],
      [300, 2.5, 7.5, 7.5, 506],
    ]);
    expect(out.totals).toEqual({ goods: 500, igst: 0, cgst: 10.5, sgst: 10.5, total: 1012 });
  });

  it('shows no CGST or SGST rate when the first record carries no such tax', () => {
    // A zero-tax row (TAX_AMT 0): @CGST + @SGST = 0, so the rate formula returns its default 0.
    const out = assembleBills('gstr1', [
      rec({ taxAmt: '0.00', taxPrc: '0.0000', totAmt: '990.00' }),
    ]);
    expect(out.lines[0]).toMatchObject({ cgstRate: 0, sgstRate: 0, cgst: 0, total: 990 });
  });

  it('adds three-decimal tax exactly and shows it at two', () => {
    // 0.125 + 0.125 = 0.250 -> 0.25; a single 4.125 shows 4.13 (half up).
    const out = assembleBills('gstr1', [
      rec({ order: 1, taxAmt: '0.125' }),
      rec({ order: 2, taxType: 'CGST', taxAmt: '0.125' }),
      rec({ order: 3, vchNo: '00004', taxAmt: '4.125' }),
    ]);
    expect(out.lines.map((line) => line.cgst)).toEqual([0.25, 4.13]);
    expect(out.totals.cgst).toBe(4.38);
  });
});

describe('two locations with one number and amount (B425)', () => {
  const pair = (over: Partial<GstTaxRecord>) => [rec(over), rec({ ...over, taxType: 'SGST' })];
  // 1000 - 10 = 990, tax 14.85 + 14.85 at 01; 1000, tax 15 + 15 at 02: the same number, tax code and NET_AMT.
  const second = { lcCode: '02', acName: 'BUYER TWO', discAmt: '0', taxAmt: '15', totAmt: '1030' };

  it.each(['gstr1', 'gstr2'] as const)('%s prints both bills, 01 before 02', (doc) => {
    const sign = { taxSign: doc === 'gstr1' ? '+' : '-' };
    const first = pair(sign);
    const out = assembleBills(doc, [...pair({ ...sign, ...second }), ...first]);
    const goods = doc === 'gstr1' ? 990 : 1000; // Gstr 2 leaves the discount out (B224)
    expect(out.lines.map((l) => [l.party, l.vchNo, l.goods, l.cgst, l.sgst, l.total])).toEqual([
      ['BUYER ONE', 'S-00001', goods, 14.85, 14.85, 1019.7],
      ['BUYER TWO', 'S-00001', 1000, 15, 15, 1030],
    ]);
    expect(out.totals).toEqual({
      goods: goods + 1000,
      igst: 0,
      cgst: 29.85,
      sgst: 29.85,
      total: 2049.7,
    });
  });

  it('keeps the order of the numbers before the location', () => {
    const out = assembleBills('gstr1', [
      ...pair({ vchNo: '00002' }),
      ...pair({ vchNo: '00001', lcCode: '02' }),
      ...pair({ vchNo: '00001' }),
    ]);
    expect(out.lines.map((l) => l.vchNo)).toEqual(['S-00001', 'S-00001', 'S-00002']);
  });
});

describe('Gstr 2 (Gstr_2.RPT): purchases with the input-side sign', () => {
  it("prints the supplier's bill number, GST number, state code and NET_AMT as the goods value", () => {
    // B224: the Lite desktop prints the taxable value 400.00, not the bill total 412.00; the Total column keeps TOT_AMT.
    const out = assembleBills('gstr2', [
      rec({
        coBook: 'GPR',
        bookSrName: 'P',
        vchNo: '00009',
        vchDate: '2024-04-07',
        taxSign: '-',
        billNo: 'INV-77',
        netAmt: '400.00',
        discAmt: '0.00',
        taxAmt: '6.00',
        totAmt: '412.00',
        acName: 'SUPPLIER ONE',
        acGstNo: '24ABCDE1234F1Z5',
      }),
      rec({
        coBook: 'GPR',
        bookSrName: 'P',
        vchNo: '00009',
        vchDate: '2024-04-07',
        taxSign: '-',
        taxType: 'SGST',
        billNo: 'INV-77',
        netAmt: '400.00',
        discAmt: '0.00',
        taxAmt: '6.00',
        totAmt: '412.00',
      }),
    ]);
    expect(out.lines).toEqual([
      {
        vchNo: 'INV-77',
        date: '2024-04-07',
        party: 'SUPPLIER ONE',
        gstNo: '24ABCDE1234F1Z5',
        goods: 400,
        igstRate: 0,
        igst: 0,
        cgstRate: 1.5,
        cgst: 6,
        sgstRate: 1.5,
        sgst: 6,
        total: 412,
        state: '24',
      },
    ]);
    // B224: the Value grand total is the sum of NET_AMT per bill, no longer equal to the Total column.
    expect(out.totals).toEqual({ goods: 400, igst: 0, cgst: 6, sgst: 6, total: 412 });
  });

  it('falls back to the book prefix and number when there is no bill number or the book is 220', () => {
    const out = assembleBills('gstr2', [
      rec({ coBook: 'GPR', bookSrName: 'P', vchNo: '00010', taxSign: '-', billNo: '' }),
      rec({ coBook: '220', bookSrName: 'KR', vchNo: '00011', taxSign: '-', billNo: 'X-1' }),
    ]);
    // The groups sort on the text of @VchGroup, which starts with the book: '220' before 'GPR'.
    expect(out.lines.map((line) => line.vchNo)).toEqual(['KR-00011', 'P-00010']);
  });

  it('negates a purchase return (TAX_SIGN +), the other way round from Gstr 1', () => {
    const out = assembleBills('gstr2', [
      rec({ taxSign: '+', netAmt: '100.00', discAmt: '0.00', totAmt: '103.00', taxAmt: '1.50' }),
    ]);
    expect(out.lines[0]).toMatchObject({ goods: -100, cgst: -1.5, total: -103 });
  });
});

describe('Gstr 3 (GSTR_3.RPT): outward and inward supplies by party type', () => {
  const records = [
    // Outward, registered intra-state: CGST 15 + SGST 15 on 1000 (the taxable value counts on the SGST row only).
    rec({
      order: 1,
      vchNo: '30001',
      netAmt: '1000.00',
      taxAmt: '15.00',
      acGstNo: '24ABCDE1234F1Z5',
    }),
    rec({
      order: 2,
      vchNo: '30001',
      taxType: 'SGST',
      netAmt: '1000.00',
      taxAmt: '15.00',
      acGstNo: '24ABCDE1234F1Z5',
    }),
    // Outward, unregistered inter-state: IGST 15 on 500.
    rec({
      order: 3,
      vchNo: '30002',
      taxType: 'IGST',
      netAmt: '500.00',
      taxAmt: '15.00',
      acGstType: 'I',
    }),
    // Inward, registered inter-state: IGST 20 on 800.
    rec({
      order: 4,
      vchNo: '30003',
      taxType: 'IGST',
      taxSign: '-',
      netAmt: '800.00',
      taxAmt: '20.00',
      acGstType: 'I',
      acGstNo: '27ABCDE1234F1Z5',
    }),
  ];

  it('classifies the party as the layout does', () => {
    expect(partyType({ acGstType: 'I', acGstNo: '27X' })).toBe('Inter State Registered Taxpayer');
    expect(partyType({ acGstType: 'I', acGstNo: '' })).toBe('Inter State Consumers');
    expect(partyType({ acGstType: 'L', acGstNo: '24X' })).toBe('Intra State Registered Taxpayer');
    expect(partyType({ acGstType: '', acGstNo: '' })).toBe('Intra State Consumers');
  });

  it('prints the outward set first, then the inward set, every figure positive, numbered through', () => {
    // B225: the Lite desktop prints Outward first and all figures positive (WIN2-BATCH-10 #c7-13); the sales return
    // (TAX_SIGN -) joins the purchases in the inward set and a purchase return (TAX_SIGN +) the outward set, as the
    // layouts' TAX_SIGN grouping puts them.
    const out = assembleReturn(records);
    expect(out.sets.map((set) => set.caption)).toEqual([
      'Detail Of Outward Supplies From GSTR - 1',
      'Detail Of Inward Supplies From GSTR - 2',
    ]);
    expect(
      out.sets.flatMap((set) =>
        set.lines.map((line) => [
          line.srNo,
          line.name,
          line.taxable,
          line.igst,
          line.cgst,
          line.sgst,
        ]),
      ),
    ).toEqual([
      [1, 'Intra State Registered Taxpayer', 1000, 0, 15, 15],
      [2, 'Inter State Consumers', 500, 15, 0, 0],
      [3, 'Inter State Registered Taxpayer', 800, 20, 0, 0],
    ]);
    // The set totals, both sides positive: outward 1500 / 15 / 15 / 15; inward 800 / 20.
    expect(out.sets.map((set) => [set.taxable, set.igst, set.cgst, set.sgst])).toEqual([
      [1500, 15, 15, 15],
      [800, 20, 0, 0],
    ]);
    // The net the footer works from: outward minus inward (taxable 700, IGST 15 - 20 = -5, CGST 15, SGST 15).
    expect(out.net).toEqual({ taxable: 700, igst: -5, cgst: 15, sgst: 15 });
  });
});

describe('the printed documents', () => {
  const context: GstPrintContext = {
    company: { CO_NAME: 'SHREE <JEWELLERS>', CO_GST_NO: '24AAAAA0000A1Z5' },
    fromDate: '2024-04-01',
    toDate: '2024-04-30',
    sectionTitle: 'Summary For B2B(4)',
  };

  it('titles the print as RP_GST does: the year of From, the month of To, not zero padded', () => {
    expect(gstPrintTitle('2024-04-01', '2024-04-30')).toBe('YEAR : 2024 / MONTH : 4');
    expect(gstPrintTitle('2024-01-01', '2024-12-31')).toBe('YEAR : 2024 / MONTH : 12');
  });

  it('prints Gstr 1 with its form text, section heading, columns, lines and grand total', () => {
    const html = gstBillsHtml(
      'gstr1',
      assembleBills('gstr1', [rec({ order: 1 }), rec({ order: 2, taxType: 'SGST' })]),
      context,
    );
    expect(html).toContain('FORM GSTR 1');
    expect(html).toContain('Details of outward supplies of goods or services');
    expect(html).toContain('YEAR : 2024 / MONTH : 4');
    expect(html).toContain('24AAAAA0000A1Z5');
    expect(html).toContain('SHREE &lt;JEWELLERS&gt;');
    expect(html).not.toContain('SHREE <JEWELLERS>');
    expect(html).toContain('Summary For B2B(4)');
    expect(html).toContain('TurnOver Of Outword Taxable Goods');
    // The two heading bands cover the thirteen columns: four for the party, nine for the figures and the state.
    expect(html).toContain('<th colspan="4">Name With GST No Of The Registered/UnRegistered</th>');
    expect(html).toContain('<th colspan="9">TurnOver Of Outword Taxable Goods</th>');
    // G502: the seven columns that stand over both head rows, then IGST, CGST and SGST each over Rate and Amount.
    expect(
      html.match(/<tr><th rowspan="2">Invoice<\/th>[\s\S]*?<\/tr>/)?.[0].match(/<th/g),
    ).toHaveLength(10);
    expect(html).toContain('S-00001');
    expect(html).toContain('05/04/2024');
    // U244: the bill row prints '-' for a zero rate or amount (the desktop's C1 PUNE row shows the same in the
    // CGST / SGST cells); the Grand Total row keeps its numbers.
    expect(html).toMatch(
      /<tr><td>S-00001<\/td><td>05\/04\/2024<\/td><td>BUYER ONE<\/td><td><\/td><td class="r">990\.00<\/td><td class="r">-<\/td><td class="r">-<\/td><td class="r">1\.50<\/td><td class="r">14\.85<\/td><td class="r">1\.50<\/td><td class="r">14\.85<\/td><td class="r">1019\.70<\/td><td>GJ<\/td><\/tr>/,
    );
    expect(html).toMatch(
      /Grand Total :<\/td><td class="r">990\.00<\/td><td><\/td><td class="r">0\.00<\/td><td><\/td><td class="r">14\.85<\/td><td><\/td><td class="r">14\.85<\/td><td class="r">1019\.70<\/td>/,
    );
    expect(html).toContain('Full Singature of the authorised signatory');
    expect(html).toContain('be passed on to the recipient of supply');
  });

  it("prints '-' in the CGST / SGST cells of an inter-state bill (U244, the desktop's C1 PUNE row)", () => {
    const html = gstBillsHtml(
      'gstr1',
      assembleBills('gstr1', [
        rec({
          vchNo: '00002',
          taxType: 'IGST',
          taxPrc: '3.0000',
          netAmt: '500.00',
          discAmt: '0.00',
          taxAmt: '15.00',
          totAmt: '515.00',
          partyName: 'WALK-IN',
          stateShort: 'MH',
        }),
      ]),
      context,
    );
    expect(html).toMatch(
      /<tr><td>S-00002<\/td><td>05\/04\/2024<\/td><td>WALK-IN<\/td><td><\/td><td class="r">500\.00<\/td><td class="r">3\.00<\/td><td class="r">15\.00<\/td><td class="r">-<\/td><td class="r">-<\/td><td class="r">-<\/td><td class="r">-<\/td><td class="r">515\.00<\/td><td>MH<\/td><\/tr>/,
    );
  });

  it('prints Gstr 1 with the total-entry heading when no section is chosen', () => {
    const html = gstBillsHtml('gstr1', assembleBills('gstr1', []), {
      ...context,
      sectionTitle: undefined,
    });
    expect(html).toContain('Gstr 1 Total Entry');
  });

  it('prints Gstr 2 with its own heading, caption and verification line', () => {
    const html = gstBillsHtml('gstr2', assembleBills('gstr2', []), context);
    expect(html).toContain('FORM GSTR 2');
    expect(html).toContain('Details of inward supplies of goods or services');
    expect(html).toContain('TurnOver Of Inword Taxable Goods');
    expect(html).toContain(
      'Inward supplies received from a registered person other than the supplies attracting reverse charge',
    );
    expect(html).toContain('Verification (by authorized signatory)');
  });

  it('prints Gstr 3 outward first with positive figures, Payable from zero up and Balance as inward - outward', () => {
    const html = gstr3Html(assembleReturn(records()), context);
    expect(html).toContain('FORM GSTR 3');
    expect(html).toContain('Monthly Return');
    // U409: the one heading wider than its box stands in narrow letters of the full size, the others as they are.
    const narrowed = [...html.matchAll(/<b class="i\d+" style="([^"]*scaleX[^"]*)">([^<]*)</g)];
    expect(new Set(narrowed.map((found) => found[2]))).toEqual(new Set(['Total Taxable Value']));
    expect(narrowed.every((found) => !found[1]!.includes('font-size'))).toBe(true);
    // B225: the outward caption comes first (the Lite desktop's order), the inward second.
    expect(html.indexOf('Detail Of Outward Supplies From GSTR - 1')).toBeGreaterThan(-1);
    expect(html.indexOf('Detail Of Outward Supplies From GSTR - 1')).toBeLessThan(
      html.indexOf('Detail Of Inward Supplies From GSTR - 2'),
    );
    // U244: the summary lines print '-' in a zero cell; every figure is positive (B225).
    expect(printRowsOf(html, 'line')).toEqual(
      expect.arrayContaining([
        ['1', 'Intra State Registered Taxpayer', '1,000.00', '-', '15.00', '15.00'],
        ['3', 'Inter State Registered Taxpayer', '800.00', '20.00', '-', '-'],
      ]),
    );
    // Net (outward - inward): taxable 700, IGST 15 - 20 = -5, CGST 15, SGST 15: IGST is a balance, the rest payable.
    expect(printRowsOf(html, 'payable')).toEqual([
      ['Payable Tax :', '700.00', '', '15.00', '15.00'],
    ]);
    // B225: Balance Tax = inward - outward, printed positive (the desktop's 1,372,075.00-style line), not -5.00.
    expect(printRowsOf(html, 'balance')).toEqual([['Balance Tax :', '', '5.00', '', '']]);
  });

  function records(): GstTaxRecord[] {
    return [
      rec({
        order: 1,
        vchNo: '30001',
        netAmt: '1000.00',
        taxAmt: '15.00',
        acGstNo: '24ABCDE1234F1Z5',
      }),
      rec({
        order: 2,
        vchNo: '30001',
        taxType: 'SGST',
        netAmt: '1000.00',
        taxAmt: '15.00',
        acGstNo: '24ABCDE1234F1Z5',
      }),
      rec({
        order: 3,
        vchNo: '30002',
        taxType: 'IGST',
        netAmt: '500.00',
        taxAmt: '15.00',
        acGstType: 'I',
      }),
      rec({
        order: 4,
        vchNo: '30003',
        taxType: 'IGST',
        taxSign: '-',
        netAmt: '800.00',
        taxAmt: '20.00',
        acGstType: 'I',
        acGstNo: '27ABCDE1234F1Z5',
      }),
    ];
  }
});

/**
 * What the Lite desktop printed on the Win(2) laptop (2 Dec 2026, Lite NextDm, From 01/04/2023 To 02/12/2026, Section
 * Type blank; WIN2-BATCH-10 #c7-12 to #c7-15, orchestration/compare/evidence/C7/C7-gst-gstr{1,2,3}-*desk.png). These
 * are the expected values of B224, B225 and U244, read off the desktop's screens, not the web's output. The inputs are
 * the TAX_DATA rows the finding quotes (NET_AMT 562000 / TOT_AMT 578860 / TAX_AMT 8430 for bill 00001, and so on);
 * the one with a discount is Gstr 1's T1-00001, whose taxable value reads 64,000.00 on Gstr 1 (NET_AMT less DISC_AMT)
 * and 64,500.00 on Gstr 3 (NET_AMT alone, GSTR_3.RPT's @GrossVal).
 */
describe('the Win(2) Lite desktop prints (C7-12 to C7-15)', () => {
  const day = { coYear: '2023-2024', vchDate: '2023-12-01' };
  /** A bill of CGST + SGST rows (the SGST row is SR_NO 1, as the desktop stores it), or one IGST row. */
  const bill = (head: Partial<GstTaxRecord>, rows: Array<'CGST' | 'SGST' | 'IGST'>) =>
    rows.map((taxType, index) =>
      rec({ ...day, ...head, taxType, order: Number(head.vchNo) * 10 + index }),
    );
  const sale = (
    vchNo: string,
    head: Partial<GstTaxRecord>,
    rows: Array<'CGST' | 'SGST' | 'IGST'>,
  ) => bill({ coBook: 'T1S', bookSrName: 'T1', vchNo, taxSign: '+', ...head }, rows);
  const purchase = (
    vchNo: string,
    head: Partial<GstTaxRecord>,
    rows: Array<'CGST' | 'SGST' | 'IGST'>,
  ) =>
    bill(
      { coBook: 'T1P', bookSrName: '', vchNo, taxSign: '-', billNo: '', discAmt: '0.00', ...head },
      rows,
    );

  const sales = [
    // T1-00001 C1 RAMESH: taxable 64,500 less a discount of 500, CGST and SGST 960.00 at 1.50, bill 65,920.00, GJ.
    ...sale(
      '00001',
      {
        acName: 'C1 RAMESH',
        acGstType: 'L',
        netAmt: '64500.00',
        discAmt: '500.00',
        taxAmt: '960.00',
        taxPrc: '1.5000',
        totAmt: '65920.00',
        stateShort: 'GJ',
        stateCode: '24',
      },
      ['SGST', 'CGST'],
    ),
    // T1-00002 C1 PUNE: 32,000 with IGST 960.00 at 3.00, bill 32,960.00, MH.
    ...sale(
      '00002',
      {
        acName: 'C1 PUNE',
        acGstType: 'I',
        netAmt: '32000.00',
        discAmt: '0.00',
        taxAmt: '960.00',
        taxPrc: '3.0000',
        totAmt: '32960.00',
        stateShort: 'MH',
        stateCode: '27',
      },
      ['IGST'],
    ),
  ];
  const purchases = [
    ...purchase(
      '00001',
      {
        acName: 'C2 MEHTA',
        acGstType: 'L',
        netAmt: '562000.00',
        taxAmt: '8430.00',
        taxPrc: '1.5000',
        totAmt: '578860.00',
        stateCode: '24',
      },
      ['SGST', 'CGST'],
    ),
    ...purchase(
      '00002',
      {
        acName: 'C2 MEHTA',
        acGstType: 'L',
        netAmt: '562000.00',
        taxAmt: '8415.00',
        taxPrc: '1.5000',
        totAmt: '577830.00',
        stateCode: '24',
      },
      ['SGST', 'CGST'],
    ),
    ...purchase(
      '00003',
      {
        acName: 'C2 PUNE',
        acGstType: 'I',
        netAmt: '276000.00',
        taxAmt: '8280.00',
        taxPrc: '3.0000',
        totAmt: '284280.00',
        stateCode: '27',
      },
      ['IGST'],
    ),
    ...purchase(
      '00004',
      {
        acName: 'C2 MEHTA',
        acGstType: 'L',
        netAmt: '68575.00',
        taxAmt: '1028.63',
        taxPrc: '1.5000',
        totAmt: '70632.00',
        stateCode: '24',
      },
      ['SGST', 'CGST'],
    ),
  ];
  const context: GstPrintContext = {
    company: { CO_NAME: 'DATACARE SOFTECH', CO_GST_NO: '24ALOPV4774H2ZF' },
    fromDate: '2023-04-01',
    toDate: '2023-12-31',
  };

  it('Gstr 2 prints the taxable value in Value Of Goods and the bill total in Total (B224, C7-12)', () => {
    const print = assembleBills('gstr2', purchases);
    // -00001 562000.00 | CGST 1.50 8430.00 | SGST 1.50 8430.00 | 578860.00 | 24, and the other three rows of the screen.
    expect(
      print.lines.map((line) => [
        line.vchNo,
        line.goods,
        line.igstRate,
        line.igst,
        line.cgstRate,
        line.cgst,
        line.sgstRate,
        line.sgst,
        line.total,
        line.state,
      ]),
    ).toEqual([
      ['-00001', 562000, 0, 0, 1.5, 8430, 1.5, 8430, 578860, '24'],
      ['-00002', 562000, 0, 0, 1.5, 8415, 1.5, 8415, 577830, '24'],
      ['-00003', 276000, 3, 8280, 0, 0, 0, 0, 284280, '27'],
      ['-00004', 68575, 0, 0, 1.5, 1028.63, 1.5, 1028.63, 70632, '24'],
    ]);
    // Grand Total 1468575.00 | 8280.00 | 17873.63 | 17873.63 | 1511602.00: the Value column is the sum of NET_AMT.
    expect(print.totals).toEqual({
      goods: 1468575,
      igst: 8280,
      cgst: 17873.63,
      sgst: 17873.63,
      total: 1511602,
    });
  });

  it('Gstr 2 takes NET_AMT as the goods value also when the row carries a discount, unlike Gstr 1 (B224)', () => {
    // The finding: Value Of Goods = NET_AMT "also when DISC_AMT is 1,000". The purchase side never takes the discount
    // off (RP_GST.cs:3217 reads A.NET_AMT and A.TOT_AMT, no DISC_AMT), where the sale side does (:2665 NET_AMT - DISC_AMT).
    const rows = (doc: 'gstr1' | 'gstr2') =>
      assembleBills(doc, [
        rec({
          ...day,
          taxSign: doc === 'gstr1' ? '+' : '-',
          netAmt: '562000.00',
          discAmt: '1000.00',
          taxAmt: '8430.00',
          totAmt: '578860.00',
        }),
      ]).lines[0]!;
    expect(rows('gstr2')).toMatchObject({ goods: 562000, total: 578860 });
    expect(rows('gstr1')).toMatchObject({ goods: 561000, total: 578860 });
  });

  it('Gstr 2 shows the zero rate and amount cells as - and keeps the Grand Total numbers (U244, C7-15)', () => {
    const html = gstBillsHtml('gstr2', assembleBills('gstr2', purchases), context);
    // -00001: IGST rate and amount '-', CGST and SGST 1.50 / 8430.00 (G502: no thousand separator, as rpt_formats.json
    // has Gstr_2's figures).
    expect(row(html, '-00001')).toEqual([
      '-00001',
      '01/12/2023',
      'C2 MEHTA',
      '',
      '562000.00',
      '-',
      '-',
      '1.50',
      '8430.00',
      '1.50',
      '8430.00',
      '578860.00',
      '24',
    ]);
    // -00003 (C2 PUNE): IGST 3.00 / 8,280.00, and '-' in all four CGST and SGST cells.
    expect(row(html, '-00003').slice(4)).toEqual([
      '276000.00',
      '3.00',
      '8280.00',
      '-',
      '-',
      '-',
      '-',
      '284280.00',
      '27',
    ]);
    expect(row(html, 'Grand Total :', false).filter(Boolean)).toEqual([
      'Grand Total :',
      '1468575.00',
      '8280.00',
      '17873.63',
      '17873.63',
      '1511602.00',
    ]);
  });

  it('Gstr 1 shows C1 PUNE with - in the CGST and SGST cells and the state short name (U244, B226, C7-14)', () => {
    const print = assembleBills('gstr1', sales);
    expect(print.totals).toEqual({ goods: 96000, igst: 960, cgst: 960, sgst: 960, total: 98880 });
    const html = gstBillsHtml('gstr1', print, context);
    // T1-00002 C1 PUNE 32000.00 | 3.00 960.00 | - - | - - | 32960.00 | MH
    expect(row(html, 'T1-00002')).toEqual([
      'T1-00002',
      '01/12/2023',
      'C1 PUNE',
      '',
      '32000.00',
      '3.00',
      '960.00',
      '-',
      '-',
      '-',
      '-',
      '32960.00',
      'MH',
    ]);
    // T1-00001 C1 RAMESH 64000.00 | - - | 1.50 960.00 | 1.50 960.00 | 65920.00 | GJ
    expect(row(html, 'T1-00001')).toEqual([
      'T1-00001',
      '01/12/2023',
      'C1 RAMESH',
      '',
      '64000.00',
      '-',
      '-',
      '1.50',
      '960.00',
      '1.50',
      '960.00',
      '65920.00',
      'GJ',
    ]);
  });

  it('Gstr 3 prints Outward first, Inward second, all positive, Balance Tax = inward - outward (B225, C7-13)', () => {
    const print = assembleReturn([...sales, ...purchases]);
    expect(print.sets.map((set) => set.caption)).toEqual([
      'Detail Of Outward Supplies From GSTR - 1',
      'Detail Of Inward Supplies From GSTR - 2',
    ]);
    // Sr 1 Intra State Consumers 64,500.00 | - | 960.00 | 960.00; Sr 2 Inter State Consumers 32,000.00 | 960.00 | - | -
    // Sr 3 Intra State Consumers 1,192,575.00 | - | 17873.63 | 17873.63; Sr 4 Inter State Consumers 276,000.00 | 8280.00
    expect(
      print.sets.flatMap((set) =>
        set.lines.map((line) => [
          line.srNo,
          line.name,
          line.taxable,
          line.igst,
          line.cgst,
          line.sgst,
        ]),
      ),
    ).toEqual([
      [1, 'Intra State Consumers', 64500, 0, 960, 960],
      [2, 'Inter State Consumers', 32000, 960, 0, 0],
      [3, 'Intra State Consumers', 1192575, 0, 17873.63, 17873.63],
      [4, 'Inter State Consumers', 276000, 8280, 0, 0],
    ]);
    // The two totals: 96,500.00 / 960.00 / 960.00 / 960.00 and 1,468,575.00 / 8,280.00 / 17,873.63 / 17,873.63.
    expect(print.sets.map((set) => [set.taxable, set.igst, set.cgst, set.sgst])).toEqual([
      [96500, 960, 960, 960],
      [1468575, 8280, 17873.63, 17873.63],
    ]);
  });

  it('Gstr 3 leaves Payable Tax blank and prints Balance Tax 1,372,075.00 / 7,320.00 / 16,913.63 (B225, U244)', () => {
    const html = gstr3Html(assembleReturn([...sales, ...purchases]), context);
    // The summary lines show '-' in a zero cell, as the screen does (Sr 1: '-' under Total IGST). GSTR_3.RPT groups the
    // thousands by three, in the taxable value of a line and in every total; the taxes of a line have no comma.
    expect(printRowsOf(html, 'line')).toEqual([
      ['1', 'Intra State Consumers', '64,500.00', '-', '960.00', '960.00'],
      ['2', 'Inter State Consumers', '32,000.00', '960.00', '-', '-'],
      ['3', 'Intra State Consumers', '1,192,575.00', '-', '17873.63', '17873.63'],
      ['4', 'Inter State Consumers', '276,000.00', '8280.00', '-', '-'],
    ]);
    expect(printRowsOf(html, 'set-total')).toEqual([
      ['96,500.00', '960.00', '960.00', '960.00'],
      ['1,468,575.00', '8,280.00', '17,873.63', '17,873.63'],
    ]);
    // Payable Tax has no figure (every net sum is below zero); Balance Tax is inward minus outward, positive.
    expect(printRowsOf(html, 'payable')).toEqual([['Payable Tax :', '', '', '', '']]);
    expect(printRowsOf(html, 'balance')).toEqual([
      ['Balance Tax :', '1,372,075.00', '7,320.00', '16,913.63', '16,913.63'],
    ]);
  });
});

describe('Gstr 1 section box (RP_GST.cs:2025-2130)', () => {
  it('names each section as the desktop does and treats the rest as the total entry', () => {
    expect(
      [
        'B2B',
        'B2CL',
        'B2CS',
        'CDNR',
        'CDNUR',
        'EXP',
        'AT',
        'ATADJ',
        'EXEMP',
        'HSN',
        'DOCS',
        '',
      ].map((section) => gstr1Selection(section).title),
    ).toEqual([
      'Summary For B2B(4)',
      'Summary For B2CL(5)',
      'Summary For B2CS(7)',
      // CDNR prints its own name (RP_GST.cs:2020); only the CRYSTAL_RPT N branch, not reached in Lite, says B2CS(7).
      'Summary For CDNR(9B)',
      'Summary For CDNR(9B)',
      'Summary For EXP(6)',
      'Summary For Advance Adjust(11B)',
      'Gstr 1 Total Entry',
      'Gstr 1 Total Entry',
      'Gstr 1 Total Entry',
      'Gstr 1 Total Entry',
      'Gstr 1 Total Entry',
    ]);
  });

  it('adds the record selection of the section, its books bound as parameters', () => {
    const params: unknown[] = [];
    const sql = gstr1Selection('B2CL').where(params);
    expect(sql).toContain(`coalesce(m."AC_GSTNO",'')=''`);
    expect(sql).toContain('a."TOT_AMT">=250000');
    expect(params).toEqual(['SALES', 'LABOUR WORK', 'SERVICE INC', 'E INVOICE']);
    expect(gstr1Selection('B2CS').where([])).toContain('a."TOT_AMT"<250000');
    expect(gstr1Selection('B2B').where([])).toContain(`coalesce(m."AC_GSTNO",'')<>''`);
    const note: unknown[] = [];
    gstr1Selection('CDNUR').where(note);
    expect(note).toEqual(['SALES RETURNE', 'PURC RETURN']);
    const exp: unknown[] = [];
    gstr1Selection('EXP').where(exp);
    expect(exp).toEqual(['EXPORT']);
    expect(gstr1Selection('HSN').where([])).toBe('');
  });
});

/**
 * The request of the three print buttons, parsed once at the edge: which form, the Section Type box (Gstr 1 only), the
 * dates, the Book and Party boxes and the format. The dates go through the Gst Report's own parser, so a print is held to
 * the session year and to From before To exactly as the grids are.
 */
describe('the print request (parseGstPrintRequest)', () => {
  const scope = { tenantId: 't1', coCode: '01', lcCode: '01', coYear: '2024-2025' };
  const dates = { fromDate: '2024-04-01', toDate: '2024-04-30' };

  it('reads the form, the section and the boxes, and prints a PDF unless HTML is asked for', () => {
    expect(parseGstPrintRequest(scope, { doc: 'gstr1', section: ' b2b ', ...dates })).toMatchObject(
      {
        doc: 'gstr1',
        section: 'B2B',
        format: 'pdf',
        input: { ...scope, ...dates, view: 'gstr3b' },
      },
    );
    expect(
      parseGstPrintRequest(scope, {
        doc: 'gstr3',
        ...dates,
        format: 'html',
        bookCode: 'GSL',
        partyCode: 'CREG',
      }),
    ).toMatchObject({
      doc: 'gstr3',
      section: '',
      format: 'html',
      input: { bookCode: 'GSL', partyCode: 'CREG' },
    });
  });

  it("accepts the platform's own dataType key and ignores it", () => {
    // app.ts sessionReportQuery adds it to every /reports request of an A or B session, after the schema was checked.
    expect(parseGstPrintRequest(scope, { doc: 'gstr2', ...dates, dataType: 'A' }).doc).toBe(
      'gstr2',
    );
  });

  it.each([
    [{ doc: 'gstr9', ...dates }, 'invalid-query'],
    [{ ...dates }, 'invalid-query'],
    [{ doc: ['gstr1', 'gstr2'], ...dates }, 'invalid-query'],
    [{ doc: 'gstr1', ...dates, format: 'docx' }, 'invalid-query'],
    [{ doc: 'gstr1', ...dates, section: 'NOPE' }, 'invalid-section'],
    [{ doc: 'gstr1', ...dates, bogus: '1' }, 'invalid-query'],
    [null, 'invalid-query'],
    ['doc=gstr1', 'invalid-query'],
  ])('refuses %j with %s', (query, code) => {
    expect(() => parseGstPrintRequest(scope, query)).toThrowError(
      expect.objectContaining({ code, statusCode: 400 }),
    );
  });

  it('names the keys it does not know, sorted', () => {
    expect(() =>
      parseGstPrintRequest(scope, { doc: 'gstr1', zed: '1', acCode: 'x', ...dates }),
    ).toThrowError(expect.objectContaining({ details: { fields: ['acCode', 'zed'] } }));
  });
});

/**
 * G502: the Gstr 1 and Gstr 2 paper as the March Gstr_1.xml / Gstr_2.xml draw it (the lab's A4 pictures
 * E-gstr1-a4-p1..p4 against the desktop's D10-gstr1-desk).
 *   Grand Total  Gstr_1.xml:1503-1608 (Gstr_2.xml:1423-1513): a ReportFooter section, printed once after the last bill;
 *                the PageFooter (Gstr_1.xml:1706-1709) is empty.
 *   head grid    Gstr_1.xml:383-664: Box1 with the YEAR / MONTH band, rows 1, 2a, 2b, 3a, 3b in ruled cells; the number
 *                cells of 2 and 3 span their a and b rows (Line17 and Line19 start at Left 683 / 690); {@CurMonth} stands
 *                in the label cell of 3b (Field14, Left 3270), not in the value cell.
 *   column head  Gstr_1.xml:817-1240: IGST, CGST and SGST over Line21 (Top 765), Rate and Amount under it; Invoice, Date,
 *                Party Name, Gst No, Value Of Goods, Total and State Code stand over both rows.
 *   widths       the column rules of Section4 (Line2 1313, Line3 2460, Line8 6090, Line5 7800, Line12 9000, Line24 9610,
 *                Line23 10680, Line13 11320, Line14 12360, Line20 13010, Line15 13995, Line25 15435; Box2 240-16275).
 *   numbers      rpt_formats.json, Gstr_1 and Gstr_2: every figure useThousandsSeparator false, LeadingMinus; the Grand
 *                Total's Sum({@CGST}) (Field29) suppressIfZero, the other totals print 0.00.
 */
describe('G502: the Gstr 1 / Gstr 2 paper as Gstr_1.xml and Gstr_2.xml draw it', () => {
  const context: GstPrintContext = {
    company: { CO_NAME: 'DEMO', CO_GST_NO: '24AAAAA0000A1Z5' },
    fromDate: '2026-03-01',
    toDate: '2026-03-31',
  };
  const big = [
    rec({
      order: 1,
      vchNo: '00001',
      netAmt: '126975.00',
      discAmt: '0.00',
      taxAmt: '1904.63',
      totAmt: '130784.00',
    }),
    rec({
      order: 2,
      vchNo: '00001',
      netAmt: '126975.00',
      discAmt: '0.00',
      taxAmt: '1904.63',
      totAmt: '130784.00',
      taxType: 'SGST',
    }),
    rec({
      order: 3,
      vchNo: '00002',
      vchDate: '2024-04-06',
      taxSign: '-',
      bookSrName: 'CR',
      netAmt: '75663.00',
      discAmt: '0.00',
      taxType: 'IGST',
      taxPrc: '3.0000',
      taxAmt: '2269.89',
      totAmt: '77933.00',
    }),
  ];
  const html1 = () => gstBillsHtml('gstr1', assembleBills('gstr1', big), context);

  it('prints the Grand Total once, after the last bill row, in no repeating tfoot (Gstr_1.xml:1506 ReportFooter)', () => {
    const html = html1();
    expect(html).not.toContain('<tfoot');
    expect(html.match(/Grand Total :/g)).toHaveLength(1);
    const lastBill = html.lastIndexOf('<tr><td>CR-00002</td>');
    expect(lastBill).toBeGreaterThan(0);
    expect(html.indexOf('Grand Total :')).toBeGreaterThan(lastBill);
    // Its own body after the bills' body: a thead repeats on every page, a tbody does not.
    expect(html).toMatch(
      /<\/tbody><tbody class="grand"><tr class="total">[^]*?Grand Total :[^]*?<\/tr><\/tbody><\/table>/,
    );
  });

  it('prints every figure without thousand separators, as rpt_formats.json has them (useThousandsSeparator false)', () => {
    const html = html1();
    expect(html).not.toMatch(/\d,\d/);
    expect(row(html, 'S-00001').slice(4, 12)).toEqual([
      '126975.00',
      '-',
      '-',
      '1.50',
      '1904.63',
      '1.50',
      '1904.63',
      '130784.00',
    ]);
    expect(row(html, 'CR-00002').slice(4, 8)).toEqual(['-75663.00', '3.00', '-2269.89', '-']);
    expect(row(html, 'Grand Total :', false).filter(Boolean)).toEqual([
      'Grand Total :',
      '51312.00',
      '-2269.89',
      '1904.63',
      '1904.63',
      '52851.00',
    ]);
  });

  it('leaves a zero CGST total blank (Field29 suppressIfZero) and prints the other zero totals as 0.00', () => {
    const html = gstBillsHtml('gstr1', assembleBills('gstr1', [big[2]!]), context);
    expect(row(html, 'Grand Total :', false)).toEqual([
      'Grand Total :',
      '-75663.00',
      '',
      '-2269.89',
      '',
      '',
      '',
      '0.00',
      '-77933.00',
      '',
    ]);
  });

  it('keeps the invoice number on one line in the column width of Gstr_1.xml (Line2 at 1313 of 240-16275)', () => {
    const html = html1();
    const widthsOf = (page: string) =>
      [
        ...page
          .split('<table class="bills">')[1]!
          .split('</colgroup>')[0]!
          .matchAll(/<col style="width:([\d.]+)%">/g),
      ].map((m) => Number(m[1]));
    const widths = widthsOf(html);
    expect(widths).toEqual([
      6.69, 7.15, 22.64, 10.66, 7.48, 3.8, 6.67, 3.99, 6.49, 4.05, 6.14, 8.98, 5.24,
    ]);
    expect(html).toContain('table.bills{table-layout:fixed}');
    expect(html).toMatch(/table\.bills tbody td:nth-child\(-n\+2\)\{white-space:nowrap\}/);
    const two = gstBillsHtml('gstr2', assembleBills('gstr2', []), context);
    expect(widthsOf(two)).toEqual([
      6.69, 7.15, 23.2, 10.41, 7.42, 3.87, 6.61, 3.8, 6.8, 3.84, 6.83, 8.54, 4.83,
    ]);
  });

  it('draws the two-row tax head: IGST, CGST and SGST over Rate and Amount (Gstr_1.xml Line21, Top 765)', () => {
    const html = html1();
    const head = html.split('<thead>')[1]!.split('</thead>')[0]!;
    const rows = head.split('</tr>').filter(Boolean);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toBe(
      '<tr><th rowspan="2">Invoice</th><th rowspan="2">Date</th><th rowspan="2">Party Name</th>' +
        '<th rowspan="2">Gst No</th><th rowspan="2" class="r">Value Of<br>Goods</th>' +
        '<th colspan="2">IGST</th><th colspan="2">CGST</th><th colspan="2">SGST</th>' +
        '<th rowspan="2" class="r">Total</th><th rowspan="2">State<br>Code</th>',
    );
    expect(rows[2]).toBe(`<tr>${'<th class="r">Rate</th><th class="r">Amount</th>'.repeat(3)}`);
  });

  it('closes the head in a ruled grid: the YEAR / MONTH band, then rows 1, 2a-2b, 3a-3b (Gstr_1.xml:383-664)', () => {
    const html = html1();
    const grid = html.match(/<table class="form">[^]*?<\/table>/)?.[0] ?? '';
    const rows = grid.split('</tr>').filter((r) => r.includes('<tr'));
    expect(
      rows.map((r) => [...r.matchAll(/<td([^>]*)>(.*?)<\/td>/g)].map((c) => `${c[1]}|${c[2]}`)),
    ).toEqual([
      [' colspan="4" class="c"|<b>YEAR : 2026 / MONTH : 3</b>'],
      [' class="n"|1', ' colspan="2" class="l1"|GST No :', '|<b>24AAAAA0000A1Z5</b>'],
      [
        ' class="n" rowspan="2"|2',
        ' class="k"|a',
        '|Legal name of the registered person',
        '|<b>DEMO</b>',
      ],
      [' class="k"|b', '|Trade name, if any', '|<b></b>'],
      [
        ' class="n" rowspan="2"|3',
        ' class="k"|a',
        '|Aggregate Turnover in the preceding Financial Year',
        '|<b></b>',
      ],
      [' class="k"|b', '|Aggregate Turnover - <span class="cm">MONTH : 3</span>', '|<b></b>'],
    ]);
    // Every cell is ruled (Box1 and its lines), not the loose text the web printed before.
    expect(html).toContain('.form td{border:1px solid #000');
    expect(html).not.toContain('<div class="title">');
    // Gstr_2.xml Box1 (374-561): the YEAR / MONTH band and rows 1, 2a, 2b only.
    const two = gstBillsHtml('gstr2', assembleBills('gstr2', []), context);
    const grid2 = two.match(/<table class="form">[^]*?<\/table>/)?.[0] ?? '';
    expect(grid2.split('</tr>').filter((r) => r.includes('<tr'))).toHaveLength(4);
  });
});
