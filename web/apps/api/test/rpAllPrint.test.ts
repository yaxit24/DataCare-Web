import { describe, expect, it } from 'vitest';
import { APPROVAL_SPECS } from '../src/modules/reports/rpAll/approvalLayouts.js';
import { textWidth } from '../src/modules/documents/desktopPaper.js';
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
      ...['@key', '@name', '@company', '@address', '@title', '@page'],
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

  // U394, U397, G341: the rules the Crystal files carry besides the places of their fields.
  const bill = { lcCode: '01', coBook: '046', bookName: 'Purchase', vchDate: '2026-12-01' };
  const purchase = (over: Partial<Record<string, string | number>>) => ({
    ...bill,
    ...{ vchNo: '00001', vchGroup: '04600001', acName: 'RAMESH', srNo: 1, subSrNo: 1 },
    ...{ tagNo: 'ORG00002', itName: 'GOLD ORNAMENTS', subItName: 'RUBY', othAmt: 100, subPcs: 1 },
    ...over,
  });

  /** Areas that are "Hide (Drill-Down OK)": on the desktop's screen after a double click, never on its paper. */
  it('Party Summ prints no item lines, and its totals stay (AcPurcSummRpt.xml:966, U442)', () => {
    const layout = layouts.get('AcPurcSummRpt')!;
    const records = [
      { srNo: 1, nwt: 7.25 },
      { srNo: 2, nwt: 5.5 },
    ].map((l) =>
      purchase({
        ...{ acCode: 'C1', partyName: 'RAMESH', inOut: 'I', nwtS: l.nwt, itCode: 'ORG' },
        ...{ bookParty: 'Purchase', totAmt: 39503, vNwt: 12.75, ...l },
      }),
    ) as RpAllRecord[];
    // The grid and the Excel keep them.
    expect(runLayout(layout, records).rows.filter((r) => r.level === 'line')).toHaveLength(2);
    const printed = bands(print(layout, records));
    const names = printed.map(([name]) => name);
    // Section7, the voucher with its sums and its bill amount (:905-964); the suppressed Section9 is not it (U473).
    expect(printed.find(([name]) => name === 'voucher')).toEqual(
      expect.arrayContaining(['00001', '01/12/26', 'Purchase', '12.750', '39503.00']),
    );
    expect(names).not.toContain('line');
    for (const total of ['f1', 'f0', 'grand'])
      expect(printed.find(([name]) => name === total)).toContain('12.750');
  });

  it('Employ Sales prints no stones, and the total of the employee stays (EmpSaleReport.xml:998, U443)', () => {
    const layout = layouts.get('EmpSaleReport')!;
    const records = [1, 2].map((subSrNo) =>
      purchase({
        ...{ empCode: 'E01', empName: 'RAVI', itCode: 'ORG', totAmt: 900, kasarAmt: 10 },
        ...{ vchAmt: 890, subGwt: 0.25, subRate: 77, subNetAmt: 19.25, subSrNo },
      }),
    ) as RpAllRecord[];
    expect(runLayout(layout, records).rows.filter((r) => r.level === 'sub')).toHaveLength(2);
    const printed = bands(print(layout, records));
    expect(printed.map(([name]) => name)).toEqual(['g0', 'voucher', 'f0']);
    expect(printed[2]).toEqual(expect.arrayContaining(['900.00', '10.00', '890.00']));
    expect(JSON.stringify(printed)).not.toContain('19.25');
  });

  it('a purchase line without a tag prints no N, and its stones only with an Other Amt (PurcReport)', () => {
    const printed = (record: RpAllRecord) => bands(print(layouts.get('PurcReport')!, [record]));
    const names = (record: RpAllRecord) => printed(record).map(([name]) => name);
    expect(printed(purchase({})).find(([name]) => name === 'line')).toContain('ORG00002');
    expect(printed(purchase({ tagNo: 'N' })).find(([name]) => name === 'line')).not.toContain('N');
    expect(names(purchase({}))).toContain('sub');
    expect(names(purchase({ othAmt: 0 }))).not.toContain('sub');
  });

  it('every party starts on a new page but the first (AprPartyWise)', () => {
    const issue = (acName: string, vchNo: string) => ({
      ...bill,
      ...{ acCode: acName, acName, vchNo, vchGroup: vchNo, coYear: '2026', srNo: 1, status: 'N' },
    });
    const html = print(layouts.get('AprPartyWise')!, [
      issue('AMIT', '1'),
      issue('AMIT', '2'),
      issue('BHARAT', '3'),
      issue('CHETAN', '4'),
    ]);
    const starts = [...html.matchAll(/<tr class="np"><td><div class="(\w+)">.*?<\/b>/g)];
    expect(starts.map((m) => m[1])).toEqual(['g0', 'g0']);
    expect(starts.map((m) => m[0].replace(/<[^>]+>/g, ''))).toEqual(['BHARAT', 'CHETAN']);
    expect(
      print(layouts.get('PurcReport')!, [purchase({}), purchase({ vchNo: '2' })]),
    ).not.toContain('class="np"');
  });

  it('the page number stands on the title line, not in the corner of the paper', () => {
    const rule = (template: string) =>
      print(layouts.get(template)!, []).match(/@top-right\{([^}]*)\}/)![1]!;
    expect(rule('SaleReport')).toMatch(/content:"\\A" counter\(page\).*line-height:\d/);
    const names = Object.keys(PRINT_FORMS);
    const named = names.filter((t) =>
      PRINT_FORMS[t]!.bands.head!.some((item) => String(item).endsWith('|@page')),
    );
    expect(named.length).toBeGreaterThan(20);
    expect(names.filter((t) => rule(t).includes('"\\A"'))).toEqual(named);
    // The registers print no number at all (Q-purch2-purc-reg-viewer-desk.png).
    expect(names.filter((t) => !named.includes(t))).toEqual([
      'SalesSumm',
      'SalesRtnSumm',
      'PurcSumm',
    ]);
    expect(rule('PurcSumm')).toBe('');
  });

  /** The `<b>` of a band that prints `text` at its start, with its attributes. */
  const itemOf = (html: string, band: string, start: string): string =>
    html
      .split('<tbody>')[1]!
      .match(new RegExp(`<div class="${band}">.*?</div>`, 'g'))!
      .flatMap((div) => div.match(new RegExp(`<b [^>]*>${start}[^<]*</b>`, 'g')) ?? [])[0]!;

  it('G397: a tag of Approval Panding prints whole in its own box, smaller until it fits (WEB-CHANGE, decided by the Mac, 1 Jan 2027)', () => {
    // Field12 TAG_NO L2055 W945, Arial 9, CanGrow False; Field11 DESIGN_NO starts at L2985 (Z20-aprp-print-web.png: ORG100009VD1).
    const tag = (tagNo: string, designNo: string, srNo: number) => ({
      ...{ acCode: 'P1', acName: 'P1 RAMESH', lcCode: '01', coYear: '2026', coBook: 'APR' },
      ...{ vchGroup: 'APR00005', vchNo: '00005', vchDate: '2026-12-20', prCode: 'ORN' },
      ...{ productName: 'ORNAMENTS', itemCode: 'ORG', itemName: 'GOLD ORNAMETNS', srNo },
      ...{ tagNo, designNo, pcs: 1, grossWt: 5.25, netWt: 5, otherAmount: 100, pendingPcs: 1 },
    });
    const html = print(layouts.get('AprPan')!, [tag('ORG100009', 'VD1', 1), tag('ORG12', 'D3', 2)]);
    const tags = bands(html).filter(([name]) => name === 'f3');
    // The whole number: a cut one would be the number of another tag.
    expect(tags.map((t) => t[3])).toEqual(['ORG100009', 'ORG12']);
    expect(tags.map((t) => t[4])).toEqual(['VD1', 'D3']);
    // ORG100009 in Arial 9 is 1011 twips (Arial's own widths). Its box (945) overlaps the Design's (L2985), so it fits
    // 840 twips, 90 (6 px) short of the Design: 9 x 840 / 1011 = 7.48, so 7.4 pt (decided by the Mac, 1 Jan 2027).
    expect(itemOf(html, 'f3', 'ORG100009')).toContain('font-size:7.4pt');
    expect(itemOf(html, 'f3', 'ORG12')).not.toContain('font-size');
  });

  it('no digit of a wide amount is cut: numbers stand by their right edge', () => {
    const html = print(layouts.get('PurcReport')!, []);
    // The box starts 200 pt left of the paper, so a wide figure has room there, and nothing clips it.
    expect(html).toMatch(
      /\.voucher>\.i3\{margin:[\d.]+pt 0 0 -200pt;width:[\d.]+pt;text-align:right;/,
    );
    expect(html).not.toMatch(/td b[^}]*overflow/);
  });

  it('no text of a page is a layer of its own: Chromium walks every layer for every sheet (a year of sales)', () => {
    const records = [
      purchase({ acCode: 'C1', partyName: 'RAMESH', inOut: 'I', nwtS: 1, itCode: 'ORG' }),
    ];
    const html = print(layouts.get('PurcReport')!, records as RpAllRecord[]);
    expect(html).toContain('<b class=');
    expect(html).not.toMatch(/position:(absolute|relative)|transform|overflow/);
  });

  it.each(['SaleReport', 'SaleRtnReport', 'PurcReport'])(
    'G398b: %s cuts a long party at its box with whole letters at its own size, as the desktop (decided by the Mac, 1 Jan 2027)',
    (template) => {
      // Section4 Field7 AC_NAME L2280 W4200, Arial 10 bold (SaleReport.xml:1033; W1-sr-print-desk.png:
      // `P1 SHREE MAHALAXMI JEWELLERS AND O`). Measured with Arial's own widths, `AND` is the last whole word that fits.
      const long = 'P1 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADING';
      const record = {
        ...{ lcCode: '01', coBook: '026', bookName: 'Gold Tax Invoice', vchDate: '2026-12-17' },
        ...{ vchNo: '00028', vchGroup: '02600028', acName: long, srNo: 1, subSrNo: 1 },
        ...{ tagNo: 'ORG100064', itName: 'P1 GOLD CHAIN', itmAmt: 49748, vchAmt: 50440 },
      };
      const html = print(layouts.get(template)!, [record as RpAllRecord]);
      const item = html.split('<tbody>')[1]!.match(/<b [^>]*>P1 SHREE[^<]*<\/b>/)![0];
      const party = item.replace(/<[^>]+>/g, '');
      expect(party.trimEnd()).toBe('P1 SHREE MAHALAXMI JEWELLERS AND');
      expect(textWidth(party, { sizePt: 10, bold: true }) * 15).toBeLessThanOrEqual(4200);
      expect(item).not.toContain('font-size');
      expect(item).not.toContain('width:');
    },
  );
});
