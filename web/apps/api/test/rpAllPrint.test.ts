import { describe, expect, it } from 'vitest';
import { APPROVAL_SPECS } from '../src/modules/reports/rpAll/approvalLayouts.js';
import { runLayout } from '../src/modules/reports/rpAll/engine.js';
import { ORDER_SPECS } from '../src/modules/reports/rpAll/orderLayouts.js';
import { PRINT_FORMS } from '../src/modules/reports/rpAll/printForms.js';
import { rpAllPrintHtml } from '../src/modules/reports/rpAll/printHtml.js';
import { PURCHASE_SPECS } from '../src/modules/reports/rpAll/purchaseLayouts.js';
import { SALES_SPECS } from '../src/modules/reports/rpAll/index.js';
import type { RpAllLayout, RpAllRecord } from '../src/modules/reports/rpAll/types.js';

/** U391, G340: the RP_ALL prints stand as the desktop's Crystal files place them (docs/tools/rpt_print_forms.py). */
const layouts = new Map<string, RpAllLayout>();
const collect = (value: unknown): void => {
  if (!value || typeof value !== 'object') return;
  const layout = value as RpAllLayout;
  if (layout.template && layout.columns && layout.groups) {
    if (!layouts.has(layout.template)) layouts.set(layout.template, layout);
    return;
  }
  Object.values(value).forEach(collect);
};
[SALES_SPECS, PURCHASE_SPECS, ORDER_SPECS, APPROVAL_SPECS].forEach(collect);

const print = (layout: RpAllLayout, records: RpAllRecord[]) => {
  const run = runLayout(layout, records);
  return rpAllPrintHtml(
    {
      template: layout.template,
      title: `${layout.titlePrefix} From 01/12/2026 To 31/12/2026`,
      columns: [...layout.columns],
      groups: run.groups,
      groupLevels: [...layout.groups],
      rows: run.rows,
      totals: run.totals,
      grandTotal: layout.grandTotal,
    },
    { name: 'A & B Jewellers', address: 'Market Road AHMEDABAD-380001' },
  );
};
/** The bands of the body in order: their name and the texts they print. */
const bands = (html: string) =>
  [...html.split('<tbody>')[1]!.matchAll(/<div class="(\w+)">(.*?)<\/div>/g)].map((m) => [
    m[1],
    ...[...m[2]!.matchAll(/<b [^>]*>([^<]*)<\/b>/g)].map((t) => t[1]),
  ]);

describe('RP_ALL prints in the desktop layout', () => {
  it.each(Object.keys(PRINT_FORMS))('%s: every printed field has a value behind it', (template) => {
    const layout = layouts.get(template);
    expect(layout, 'the web has this layout').toBeDefined();
    const known = new Set([
      ...layout!.columns.map((c) => c.key),
      ...layout!.groups.flatMap((g) => (g.labelFields || g.labelInColumns ? g.labelKeys : [])),
      ...['@key', '@name', '@company', '@address', '@title'],
    ]);
    const lost = Object.entries(PRINT_FORMS[template]!.bands).flatMap(([band, [, ...items]]) =>
      items
        .filter((item) => item.startsWith('F|'))
        .map((item) => item.split('|').pop()!)
        .filter((content) => !content.split(',').some((key) => known.has(key)))
        .map((content) => `${band}: ${content}`),
    );
    expect(lost).toEqual([]);
  });

  it('Approval Isu: party, voucher, item, voucher sums and Party Total (AprPartyWise)', () => {
    const line = {
      acCode: 'C1',
      acName: 'RAMESH <1>',
      vchGroup: 'APR1',
      lcCode: '01',
      coYear: '2026',
      coBook: 'APR',
      vchNo: '00001',
      vchDate: '2026-12-01',
      bookName: 'Approval Issue',
      itemCode: 'ORG',
      itemName: 'GOLD ORNAMENTS',
      status: 'N',
      netAmount: 2462,
      labourAmount: 2362,
      otherAmount: 100,
      itemAmount: 0,
      pcs: 1,
      grossWt: 5.25,
      netWt: 5,
    };
    const html = print(layouts.get('AprPartyWise')!, [
      { ...line, srNo: 1, tagNo: 'ORG00002' },
      { ...line, srNo: 2, tagNo: 'ORG00003' },
    ]);
    const item = (tag: string) => [
      'line',
      'ORG',
      'GOLD ORNAMENTS',
      tag,
      '1',
      '5.250',
      '5.000',
      '2362.00',
      '100.00',
      '2462.00',
    ];
    const sums = ['2', '10.500', '10.000', '0.00', '4724.00', '200.00'];
    expect(bands(html)).toEqual([
      ['g0', 'RAMESH &lt;1&gt;'],
      ['g1', '00001', '01/12/2026', 'Approval Issue'],
      item('ORG00002'),
      item('ORG00003'),
      ['f1', ...sums],
      ['f0', 'Party Total :', ...sums],
    ]);
    expect(html).toContain('A &amp; B Jewellers');
    expect(html).toContain('Party Wise Approval Issue From 01/12/2026 To 31/12/2026');
    // The web's own columns (Party Code, Book, Sr No, Status) are for the grid, not for the paper.
    expect(html).not.toContain('Status');
  });

  it('no digit of a wide amount is cut: numbers stand by their right edge', () => {
    const html = print(layouts.get('PurcReport')!, []);
    expect(html).toMatch(/\.voucher \.i3\{[^}]*translateX\(-100%\)/);
  });
});
