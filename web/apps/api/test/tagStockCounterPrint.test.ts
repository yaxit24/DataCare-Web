import { describe, expect, it } from 'vitest';
import {
  COUNTER_PRINT_TITLE,
  buildCounterPrint,
  counterPrintHtml,
  counterPrintTemplate,
} from '../src/modules/reports/tagStockCounterPrint.js';

/**
 * The Counter print of Report -> Tag Stock (desktop RP_TAG BtnDelete_Click :3254-3330): after "'Yes' Then Counter Wise
 * Summ Report?" Yes prints CntrTagSumRpt, No CntrTagStkRpt, over the grid rows copied into TAG_STOCK_PRINT (Stk_Insert
 * :8523). The expected layout is read from the templates themselves, extraction_output/rpt_xml/CntrTagStkRpt.xml and
 * CntrTagSumRpt.xml (the same Sections in both): four groups TBL_CODE (counter), ITEM_MAST.PR_CODE (product),
 * IT_CODE (item), TAG_NO (:229-232), each sorted ascending (:235-238); page columns TagNo, Design, Size, Item Name,
 * Tag Pcs (1 per tag), Item Pcs (ITM_PCS), Gross Wt, Net Wt; and these sections:
 *   Section5  counter header, the counter name                          shown in both
 *   Section4  product header: the name; in the summary also its four sums   shown in both
 *   Section8  detail, one line per tag                                      CntrTagSumRpt :675 EnableSuppress=True
 *   Section10 item footer: Item Pcs, Gross Wt, Net Wt, no label            hidden in both: Area9 has
 *             EnableHideForDrillDown=True (CntrTagStkRpt.xml:736, CntrTagSumRpt.xml:794), the "Hide (Drill-Down OK)" of
 *             Crystal, so the viewer and the print show no item line (G204; C7-tag3-counter-no-viewer-desk.png and
 *             C7-tag3-counter-yes-viewer-desk.png). Its `{@NewBal} = 0` suppress formula is not the cause: @NewBal has
 *             no body, and TagStkSummRpt.xml has the same formula on a Section10 that does print.
 *   Section13 product footer "<product> TOTAL :" with the four sums        CntrTagSumRpt :855 EnableSuppress=True
 *   Section11 counter footer: the four sums, no label                      shown in both (:867 / :893)
 *   Section14 report footer "TOTAL :" with the four sums                    shown in both
 * Expected figures below are summed by hand from the tags listed, never from the builder.
 */
const tag = (
  tagNo: string,
  counter: string,
  itCode: string,
  itName: string,
  prCode: string,
  prName: string,
  pcs: number,
  grossWt: number,
  netWt: number,
  design = '',
  size = '',
) => ({ tagNo, counter, itCode, itName, prCode, prName, pcs, grossWt, netWt, design, size });

const rows = [
  tag('T4', 'C2', 'SB', 'Silver Bowl', 'P2', 'UTENSIL', 1, 10, 9),
  tag('T2', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 2, 3, 2.7, 'D2', '8'),
  tag('T3', 'C1', 'GC', 'Gold Chain', 'P1', 'JEWELLERY', 1, 5, 4.5),
  tag('T1', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 2, 1.8, 'D1', '7'),
];
const names = new Map([
  ['C1', 'COUNTER ONE'],
  ['C2', 'COUNTER TWO'],
]);

describe('Counter print model (CntrTagStkRpt / CntrTagSumRpt)', () => {
  const model = buildCounterPrint(rows, names);

  it('groups by counter, then product, then item, in code order', () => {
    expect(model.counters.map((c) => c.name)).toEqual(['COUNTER ONE', 'COUNTER TWO']);
    expect(model.counters[0]!.products.map((p) => p.prName)).toEqual(['JEWELLERY']);
    expect(model.counters[0]!.products[0]!.items.map((i) => i.itCode)).toEqual(['GC', 'GR']);
    // The fourth group is TAG_NO, sorted ascending (CntrTagStkRpt.xml:232, :238): T1 before T2 although the grid
    // listed T2 first.
    expect(model.counters[0]!.products[0]!.items[1]!.tags.map((t) => t.tagNo)).toEqual([
      'T1',
      'T2',
    ]);
  });

  it('sums Tag Pcs (one per tag), Item Pcs, Gross and Net at every level', () => {
    const c1 = model.counters[0]!;
    const jewellery = c1.products[0]!;
    // GR: T2 (2 pcs, 3.000, 2.700) + T1 (1 pc, 2.000, 1.800); GC: T3 (1 pc, 5.000, 4.500).
    expect(jewellery.items[1]!.totals).toEqual({ tagPcs: 2, itemPcs: 3, grossWt: 5, netWt: 4.5 });
    expect(jewellery.items[0]!.totals).toEqual({ tagPcs: 1, itemPcs: 1, grossWt: 5, netWt: 4.5 });
    expect(jewellery.totals).toEqual({ tagPcs: 3, itemPcs: 4, grossWt: 10, netWt: 9 });
    expect(c1.totals).toEqual({ tagPcs: 3, itemPcs: 4, grossWt: 10, netWt: 9 });
    expect(model.counters[1]!.totals).toEqual({ tagPcs: 1, itemPcs: 1, grossWt: 10, netWt: 9 });
    // The report TOTAL :
    expect(model.totals).toEqual({ tagPcs: 4, itemPcs: 5, grossWt: 20, netWt: 18 });
  });

  it('a counter without a master name prints its code; a blank counter is its own group', () => {
    const m = buildCounterPrint(
      [tag('X1', 'C9', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 1, 1)],
      names,
    );
    expect(m.counters[0]!.name).toBe('C9');
    const blank = buildCounterPrint(
      [tag('X2', '', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 1, 1)],
      names,
    );
    expect(blank.counters).toHaveLength(1);
    expect(blank.counters[0]!.name).toBe('');
  });

  it('rounds the weights to three decimals so float noise never shows', () => {
    const m = buildCounterPrint(
      [
        tag('A', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 0.1, 0.1),
        tag('B', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 0.2, 0.2),
      ],
      names,
    );
    expect(m.totals.grossWt).toBe(0.3);
    expect(m.totals.netWt).toBe(0.3);
  });

  it('adds in exact decimal and rounds each total once (1.0002 + 0.0353 is 1.036, a float sum says 1.035)', () => {
    const m = buildCounterPrint(
      [
        tag('A', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 1.0002, 0.0353),
        tag('B', 'C1', 'GR', 'Gold Ring', 'P1', 'JEWELLERY', 1, 0.0353, 1.0002),
      ],
      names,
    );
    // gross 1.0355 and net 1.0355 are exact midpoints of the three-place stage: half-up gives 1.036.
    expect(m.totals.grossWt).toBe(1.036);
    expect(m.totals.netWt).toBe(1.036);
    expect(m.counters[0]!.products[0]!.items[0]!.totals.grossWt).toBe(1.036);
  });
});

describe('Counter print document', () => {
  const model = buildCounterPrint(rows, names);
  const input = { company: 'ACME JEWELLERS', title: 'T', model };

  it('the title and template follow the answer to the Yes/No question (:3268-3297)', () => {
    expect(COUNTER_PRINT_TITLE).toBe('Counter Wise Tag Stock As on Date ');
    expect(counterPrintTemplate(true)).toBe('CntrTagSumRpt');
    expect(counterPrintTemplate(false)).toBe('CntrTagStkRpt');
  });

  const rowsOf = (html: string, kind: string): string[] =>
    [...html.matchAll(new RegExp(`<tr data-row="${kind}"[^>]*>(.*?)</tr>`, 'gs'))].map(
      (m) => m[1]!,
    );
  const cellsOf = (row: string): string[] =>
    [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((m) => m[1]!);

  it('the detail print lists every tag in TagNo order, then the product, counter and report totals, with no item line (CntrTagStkRpt Section10 is hidden)', () => {
    const html = counterPrintHtml({ ...input, summary: false, template: 'CntrTagStkRpt' });
    expect(html).toContain('data-template="CntrTagStkRpt"');
    for (const head of [
      'TagNo',
      'Design',
      'Size',
      'Item Name',
      'Tag Pcs',
      'Item Pcs',
      'Gross Wt',
      'Net Wt',
    ])
      expect(html).toContain(`>${head}</th>`);
    // COUNTER ONE holds GC (T3) then GR (T1, T2), COUNTER TWO holds SB (T4).
    expect(rowsOf(html, 'tag').map((r) => cellsOf(r)[0])).toEqual(['T3', 'T1', 'T2', 'T4']);
    expect(rowsOf(html, 'counter').map((r) => cellsOf(r)[0])).toEqual([
      'COUNTER ONE',
      'COUNTER TWO',
    ]);
    // Section10, the unlabelled item sums, is hidden (Area9 EnableHideForDrillDown): no line follows an item's tags
    // (G204; the desktop's No print of two tags of one item reads tag, tag, "ORNAMENTS TOTAL :", counter sums, "TOTAL :").
    expect(rowsOf(html, 'item-total')).toEqual([]);
    expect(html).not.toContain('data-row="item-total"');
    // Section13: "<product> TOTAL :" with Tag Pcs, Item Pcs, Gross, Net.
    expect(rowsOf(html, 'product-total').map(cellsOf)).toEqual([
      ['JEWELLERY TOTAL :', '3', '4', '10.000', '9.000'],
      ['UTENSIL TOTAL :', '1', '1', '10.000', '9.000'],
    ]);
    // Section11: the counter sums carry no label.
    expect(rowsOf(html, 'counter-total').map(cellsOf)).toEqual([
      ['', '3', '4', '10.000', '9.000'],
      ['', '1', '1', '10.000', '9.000'],
    ]);
    // Section14: report TOTAL : 4 tags, 5 pcs, 20.000 gross, 18.000 net.
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '4', '5', '20.000', '18.000'],
    ]);
  });

  it('in the detail print the line after the last tag of an item is the next item, the product total or the counter total, never an unlabelled item sum', () => {
    const html = counterPrintHtml({ ...input, summary: false, template: 'CntrTagStkRpt' });
    const kinds = [...html.matchAll(/<tr data-row="([a-z-]+)"/g)].map((m) => m[1]);
    // COUNTER ONE: product JEWELLERY with GC (T3) and GR (T1, T2); COUNTER TWO: product UTENSIL with SB (T4).
    expect(kinds).toEqual([
      'counter',
      'product',
      'tag',
      'tag',
      'tag',
      'product-total',
      'counter-total',
      'counter',
      'product',
      'tag',
      'product-total',
      'counter-total',
      'grand-total',
    ]);
  });

  it('the summary print drops the tag lines, carries the product sums in the product line, has no item line and no product total (CntrTagSumRpt Sections 4, 8, 10, 13)', () => {
    const html = counterPrintHtml({ ...input, summary: true, template: 'CntrTagSumRpt' });
    expect(html).toContain('data-template="CntrTagSumRpt"');
    expect(rowsOf(html, 'tag')).toEqual([]);
    expect(html).not.toContain('>T1<');
    // Section4: the product line holds its name and Tag Pcs, Item Pcs, Gross, Net.
    expect(rowsOf(html, 'product').map((r) => [cellsOf(r)[0], ...cellsOf(r).slice(1)])).toEqual([
      ['JEWELLERY', '3', '4', '10.000', '9.000'],
      ['UTENSIL', '1', '1', '10.000', '9.000'],
    ]);
    // Section10 is hidden here too (the same Area9 flag, CntrTagSumRpt.xml:794): the desktop's Yes print has no line
    // between the product line and the counter sums (C7-tag3-counter-yes-viewer-desk.png).
    expect(rowsOf(html, 'item-total')).toEqual([]);
    // Section13 is suppressed: its sums moved to the product line.
    expect(rowsOf(html, 'product-total')).toEqual([]);
    expect(rowsOf(html, 'counter-total').map(cellsOf)).toEqual([
      ['', '3', '4', '10.000', '9.000'],
      ['', '1', '1', '10.000', '9.000'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '4', '5', '20.000', '18.000'],
    ]);
  });
});
