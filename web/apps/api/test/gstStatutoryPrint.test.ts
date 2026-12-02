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

/**
 * The statutory GST prints (RP_GST Gstr 1, Gstr 2, Gstr 3; Gstr_1.RPT, Gstr_2.RPT, GSTR_3.RPT). Every expected figure is
 * worked out by hand from the layouts' formulas (web/apps/api/report-specs/Gstr_*.spec.json) and their grouping and
 * sort order (extraction_output/rpt_xml/Gstr_*.xml):
 *
 *   groups      Gstr 1 and Gstr 2: VCH_DATE, then @VchGroup = CO_YEAR+CO_BOOK+VCH_NO+TAX_CODE+NET_AMT+ISR_NO; a line is
 *               printed per group, from its first record, with the group's sums of @IGST, @CGST and @SGST
 *   @GrossVal   Gstr 1: NET_AMT - DISC_AMT, negated unless TAX_SIGN = '+'.  Gstr 2: TOT_AMT, negated unless TAX_SIGN = '-'
 *   grand total {#RTotal1} and {#RTotal0} add the first record of each group; Sum({@IGST}) adds every record
 */
const rec = (over: Partial<GstTaxRecord> = {}): GstTaxRecord => ({
  order: 1,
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

describe('Gstr 2 (Gstr_2.RPT): purchases with the input-side sign', () => {
  it("prints the supplier's bill number, GST number, state code and TOT_AMT as the goods value", () => {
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
        goods: 412,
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
    const out = assembleBills('gstr2', [rec({ taxSign: '+', totAmt: '103.00', taxAmt: '1.50' })]);
    expect(out.lines[0]).toMatchObject({ goods: -103, cgst: -1.5, total: -103 });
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

  it('prints the inward set first, then the outward set, party types in descending order, numbered through', () => {
    const out = assembleReturn(records);
    expect(out.sets.map((set) => set.caption)).toEqual([
      'Detail Of Inward Supplies From GSTR - 2',
      'Detail Of Outward Supplies From GSTR - 1',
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
      [1, 'Inter State Registered Taxpayer', -800, -20, 0, 0],
      [2, 'Intra State Registered Taxpayer', 1000, 0, 15, 15],
      [3, 'Inter State Consumers', 500, 15, 0, 0],
    ]);
    // The set totals: inward -800 / -20; outward 1500 / 15 / 15 / 15.
    expect(out.sets.map((set) => [set.taxable, set.igst, set.cgst, set.sgst])).toEqual([
      [-800, -20, 0, 0],
      [1500, 15, 15, 15],
    ]);
    // Net: taxable 700, IGST 15 - 20 = -5, CGST 15, SGST 15.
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
    expect(html.match(/<tr><th>Invoice<\/th>[\s\S]*?<\/tr>/)?.[0].match(/<th/g)).toHaveLength(13);
    expect(html).toContain('S-00001');
    expect(html).toContain('05/04/2024');
    expect(html).toMatch(
      /Grand Total :<\/td><td class="r">990\.00<\/td><td><\/td><td class="r">0\.00<\/td><td><\/td><td class="r">14\.85<\/td><td><\/td><td class="r">14\.85<\/td><td class="r">1,019\.70<\/td>/,
    );
    expect(html).toContain('Full Singature of the authorised signatory');
    expect(html).toContain('be passed on to the recipient of supply');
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

  it('prints Gstr 3 with Payable Tax from zero up and Balance Tax from zero down', () => {
    const html = gstr3Html(assembleReturn(records()), context);
    expect(html).toContain('FORM GSTR 3');
    expect(html).toContain('Monthly Return');
    expect(html).toContain('Detail Of Inward Supplies From GSTR - 2');
    expect(html).toContain('Detail Of Outward Supplies From GSTR - 1');
    // Net taxable 700, IGST -5, CGST 15, SGST 15: IGST is a balance, the rest are payable.
    expect(html).toMatch(
      /Payable Tax :<\/td><td class="r">700\.00<\/td><td class="r"><\/td><td class="r">15\.00<\/td><td class="r">15\.00<\/td>/,
    );
    expect(html).toMatch(
      /Balance Tax :<\/td><td class="r"><\/td><td class="r">-5\.00<\/td><td class="r"><\/td><td class="r"><\/td>/,
    );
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
      // CDNR prints its own name; the desktop's new-viewer branch says B2CS(7) (:2080), a slip its old branch (:2075) lacks.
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
    [{ doc: 'gstr1', fromDate: '2024-04-30', toDate: '2024-04-01' }, 'invalid-date-range'],
    [{ doc: 'gstr1', fromDate: '2024-03-31', toDate: '2024-04-30' }, 'date-outside-year'],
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
