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
 * :8523). The templates group the rows by counter (TABLE_MAST.TABLE_NAME), then product (PRODUCT_MAST.PR_NAME), then
 * item (IT_CODE), and print TagNo, Design, Size, Item Name, Tag Pcs (1 per tag), Item Pcs, Gross Wt and Net Wt
 * (web/apps/api/report-specs/CntrTagStkRpt.spec.json, CntrTagSumRpt.spec.json). Totals: per item (Item Pcs, Gross, Net),
 * per product ("<product> TOTAL :"), per counter, and a report "TOTAL :". Expected figures below are summed by hand
 * from the tags listed, never from the builder.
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
    // The tags of an item keep the grid order they came in (T2 before T1).
    expect(model.counters[0]!.products[0]!.items[1]!.tags.map((t) => t.tagNo)).toEqual([
      'T2',
      'T1',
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
});

describe('Counter print document', () => {
  const model = buildCounterPrint(rows, names);
  const input = { company: 'ACME JEWELLERS', title: 'T', model };

  it('the title and template follow the answer to the Yes/No question (:3268-3297)', () => {
    expect(COUNTER_PRINT_TITLE).toBe('Counter Wise Tag Stock As on Date ');
    expect(counterPrintTemplate(true)).toBe('CntrTagSumRpt');
    expect(counterPrintTemplate(false)).toBe('CntrTagStkRpt');
  });

  it('the detail print lists every tag, the item sums, the product, counter and report totals', () => {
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
    for (const text of [
      'COUNTER ONE',
      'COUNTER TWO',
      'JEWELLERY',
      'UTENSIL',
      'T1',
      'T2',
      'T3',
      'T4',
    ])
      expect(html).toContain(text);
    expect(html).toContain('JEWELLERY TOTAL :');
    // Report TOTAL : 4 tags, 5 pcs, 20.000 gross, 18.000 net
    expect(html).toMatch(
      /data-row="grand-total"[^>]*>.*TOTAL :.*<td class="num">4<\/td><td class="num">5<\/td><td class="num">20\.000<\/td><td class="num">18\.000<\/td>/s,
    );
  });

  it('the summary print drops the tag lines and keeps one line per product with its sums (:CntrTagSumRpt Section4)', () => {
    const html = counterPrintHtml({ ...input, summary: true, template: 'CntrTagSumRpt' });
    expect(html).toContain('data-template="CntrTagSumRpt"');
    expect(html).not.toContain('>T1<');
    expect(html).toContain('JEWELLERY');
    expect(html).toMatch(
      /data-row="product"[^>]*>.*JEWELLERY.*<td class="num">3<\/td><td class="num">4<\/td><td class="num">10\.000<\/td><td class="num">9\.000<\/td>/s,
    );
  });
});
