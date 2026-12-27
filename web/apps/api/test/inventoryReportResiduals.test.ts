import { describe, expect, it } from 'vitest';
import {
  buildTagStkRpt,
  tagStkRptHtml,
  tagStockPrintTitle,
} from '../src/modules/reports/tagStockPrint.js';
import {
  applyHuidSearch,
  huidTagTotals,
  pcsText,
  type HuidTagRow,
} from '../src/modules/reports/huidTagReport.js';
import { huidPrintHtml, huidPrintLines } from '../src/modules/reports/huidPrint.js';
import { printHeads, printRowsOf } from './printRows.js';

describe('inventory report output contracts', () => {
  it('RP_TAG:8847/8851 chooses the product or item summary template and dated title', () => {
    for (const [kind, template] of [
      ['summ-product', 'TagStkSummRpt'],
      ['summ-item', 'TagStkItemSumRpt'],
    ] as const) {
      expect(
        tagStockPrintTitle({
          kind,
          view: 'tag',
          lcCode: '01',
          fromDate: '2026-04-01',
          toDate: '2026-05-31',
        }),
      ).toEqual({
        title: 'Branch - 01 Tag Wise Stock Summary As on Date 31/05/2026',
        template,
      });
    }
  });
  it('U290: the Print titles carry the To date only, the CRYSTAL_RPT O branch (NextDm RP_TAG.cs:8585-8589, :8690-8694)', () => {
    const dates = { fromDate: '2026-04-01', toDate: '2026-12-21' };
    expect(tagStockPrintTitle({ kind: 'print', view: 'tag', ...dates })).toEqual({
      title: 'Tag Wise Stock As on Date 21/12/2026',
      template: 'TagStkRpt',
    });
    expect(tagStockPrintTitle({ kind: 'print', view: 'item', ...dates })).toEqual({
      title: 'Tag Wise Stock Summary As on Date 21/12/2026',
      template: 'TagItmSumm',
    });
  });
  it('escapes stored text in printed rows and headings (the TagStkRpt page, G121)', () => {
    const html = tagStkRptHtml({
      company: '<script>x</script>',
      address: 'A&B',
      title: 'A&B',
      lines: buildTagStkRpt([
        {
          tagNo: '<img src=x>',
          design: null,
          size: null,
          itCode: 'I1',
          itName: '<Tag>',
          prCode: 'P',
          prName: 'P&Q',
          grCode: 'G',
          grName: 'G',
          pcs: 1,
          grossWt: 1.25,
          netWt: 1,
          vchDate: null,
        },
      ]),
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;Tag&gt;');
    expect(html).toContain('A&amp;B');
    expect(html).toContain('>P&amp;Q<');
    // the tag line, the group sums, the product TOTAL and the report TOTAL
    expect(html.match(/1\.250/g)).toHaveLength(4);
  });
  it('RP_HUID:1669-1689 searches the first matching HUID slot, never a tag prefix', () => {
    const rows = [
      { tagNo: 'JT001', huId: 'HU0001', huId2: 'HU0002' },
      { tagNo: 'JT002', huId: 'HU0002' },
    ] as HuidTagRow[];
    expect(applyHuidSearch(rows, 'JT')).toEqual([]);
    expect(applyHuidSearch(rows, 'HU0002')).toEqual([rows[1]]);
  });
  it('RP_HUID:2068-2096 sums stored thousandths without floating-point drift', () => {
    const rows = ['0.100', '0.200', '-0.001'].map((n) => ({
      pcs: '1.000',
      grwt: n,
      netWt: n,
      huWt: n,
      huWt2: '',
      huWt3: '',
      huWt4: '',
    })) as HuidTagRow[];
    expect(huidTagTotals(rows)).toEqual({
      qty: 3,
      pcs: '3.000',
      grwt: '0.299',
      netWt: '0.299',
      huWt: '0.299',
      huWt2: '0.000',
      huWt3: '0.000',
      huWt4: '0.000',
    });
  });
  it('TagHuIdRpt.xml: prints product > group sections with names, the report columns and TOTAL : lines', () => {
    const row = (
      tagNo: string,
      prCode: string,
      grCode: string,
      grwt: string,
      vchDate = '2026-05-01',
    ) =>
      ({
        coCode: '01',
        vchTyp: 'TG',
        vchNo: '7',
        tagNo,
        prCode,
        grCode,
        vchDate,
        pcs: '1.000',
        grwt,
        netWt: grwt,
        huId: `H${tagNo}`,
        huWt: '0.100',
        huId2: null,
        huWt2: '',
        huId3: null,
        huWt3: '',
        huId4: null,
        huWt4: '',
      }) as HuidTagRow;
    const lines = huidPrintLines(
      {
        view: 'stock',
        from: '2026-04-01',
        to: '2026-05-31',
        rows: [
          row('T3', 'P2', 'G1', '3.000'),
          row('T2', 'P1', 'G2', '2.000'),
          row('T9', 'P1', 'G1', '9.000'),
          row('T1', 'P1', 'G1', '1.000'),
          // RP_HUID.cs:2219: the print selects VCH_DATE <= To, so a later voucher is not printed.
          row('T0', 'P1', 'G1', '5.000', '2026-06-01'),
        ],
      } as never,
      {
        products: new Map([
          ['P1', 'Gold Ring'],
          ['P2', 'Chain'],
        ]),
        groups: new Map([
          ['G1', 'Plain'],
          ['G2', 'Stone'],
        ]),
      },
    );
    // Pcs print whole (RP_HUID.cs:2068-2078 `{0}`), weights with three decimals.
    const tag = (no: string, wt: string) => [
      'line',
      no,
      '1',
      wt,
      wt,
      `H${no}`,
      '0.100',
      ...['', '', '', '', '', ''],
    ];
    const sums = (kind: string, label: string, pcs: string, wt: string, huWt: string) => [
      kind,
      label,
      pcs,
      wt,
      wt,
      '',
      huWt,
      '',
      '0.000',
      '',
      '0.000',
      '',
      '0.000',
    ];
    expect(lines.map((l) => [l.kind, ...l.cells])).toEqual([
      ['product', 'Gold Ring'],
      ['group', 'Plain'],
      tag('T1', '1.000'),
      tag('T9', '9.000'),
      // Section11 has no caption; Section13 and Section14 say "TOTAL :".
      sums('group-total', '', '2', '10.000', '0.200'),
      ['group', 'Stone'],
      tag('T2', '2.000'),
      sums('group-total', '', '1', '2.000', '0.100'),
      sums('product-total', 'TOTAL :', '3', '12.000', '0.300'),
      ['product', 'Chain'],
      ['group', 'Plain'],
      tag('T3', '3.000'),
      sums('group-total', '', '1', '3.000', '0.100'),
      sums('product-total', 'TOTAL :', '1', '3.000', '0.100'),
      sums('report-total', 'TOTAL :', '4', '15.000', '0.400'),
    ]);
    const html = huidPrintHtml({
      company: { name: 'A & B', address: '1 MARKET ROAD' },
      title: 'Tag Wise Huid Report As on Date 31/05/2026',
      lines,
    });
    expect(html).toContain('>A &amp; B</b>');
    expect(html).toContain('1 MARKET ROAD');
    expect(printHeads(html)).toEqual([
      ...['TagNo', 'Pcs', 'Gr  Wt', 'Net  Wt', 'HuId', 'HuWt', 'HuId2', 'HuWt2'],
      ...['HuId3', 'HuWt3', 'HuId4', 'HuWt4'],
    ]);
    // A zero weight prints `-` on a tag's line and 0.000 in a total (U389 and the formats of TagHuIdRpt.rpt).
    expect(printRowsOf(html, 'line')[0]!.filter((t) => t === '-')).toHaveLength(3);
    expect(printRowsOf(html, 'report-total')).toEqual([
      ['TOTAL :', '4', '15.000', '15.000', '0.400', '0.000', '0.000', '0.000'],
    ]);
    expect(html.match(/<tr data-row/g)).toHaveLength(lines.length);
  });
  it('whole-number Pcs text (RP_HUID.cs:2068-2078 format {0})', () => {
    expect(pcsText('1.000')).toBe('1');
    expect(pcsText('3.000')).toBe('3');
    expect(pcsText('2.500')).toBe('2.5');
    expect(pcsText('')).toBe('');
    expect(pcsText(null)).toBe('');
  });
});
