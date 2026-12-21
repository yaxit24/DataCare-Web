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
import { printResultOf } from '../src/routes/huidReport.js';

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
    expect(html).toContain('P&amp;Q TOTAL :');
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
    const printed = printResultOf(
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
    expect(Object.keys(printed)).toEqual([
      'Gold Ring / Plain',
      'Gold Ring / Stone',
      'Gold Ring TOTAL :',
      'Chain / Plain',
      'Chain TOTAL :',
      'TOTAL :',
    ]);
    const rowsOf = (key: string) => printed[key] as Array<Record<string, unknown>>;
    const g11 = rowsOf('Gold Ring / Plain');
    // TagHuIdRpt.xml Section3/Section8: TagNo, Pcs, Gr Wt, Net Wt, HuId, HuWt, HuId2 ... HuWt4 only.
    expect(Object.keys(g11[0]!)).toEqual([
      'TagNo',
      'Pcs',
      'Gr Wt',
      'Net Wt',
      'HuId',
      'HuWt',
      'HuId2',
      'HuWt2',
      'HuId3',
      'HuWt3',
      'HuId4',
      'HuWt4',
    ]);
    expect(g11.map((r) => r.TagNo)).toEqual(['T1', 'T9', '']);
    // Pcs print whole (RP_HUID.cs:2068-2078 `{0}`), weights keep their three decimals.
    expect(g11[0]).toMatchObject({ Pcs: '1', 'Gr Wt': '1.000', HuWt: '0.100' });
    // Section11 group footer carries no caption; its sums are the group's.
    expect(g11[2]).toMatchObject({
      _footer: true,
      Pcs: '2',
      'Gr Wt': '10.000',
      'Net Wt': '10.000',
      HuWt: '0.200',
    });
    // Section13 product footer: "TOTAL :", Section14 report footer: "TOTAL :".
    expect(rowsOf('Gold Ring TOTAL :')[0]).toMatchObject({
      _footer: true,
      TagNo: 'TOTAL :',
      Pcs: '3',
      'Gr Wt': '12.000',
    });
    expect(rowsOf('TOTAL :')[0]).toMatchObject({
      _footer: true,
      TagNo: 'TOTAL :',
      Pcs: '4',
      'Gr Wt': '15.000',
      HuWt: '0.400',
    });
  });
  it('whole-number Pcs text (RP_HUID.cs:2068-2078 format {0})', () => {
    expect(pcsText('1.000')).toBe('1');
    expect(pcsText('3.000')).toBe('3');
    expect(pcsText('2.500')).toBe('2.5');
    expect(pcsText('')).toBe('');
    expect(pcsText(null)).toBe('');
  });
});
