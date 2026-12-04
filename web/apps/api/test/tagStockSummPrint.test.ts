import { describe, expect, it } from 'vitest';
import {
  buildSummPrint,
  summPrintHtml,
  type SummPrintRow,
} from '../src/modules/reports/tagStockSummPrint.js';

/**
 * The Summ print of Report -> Tag Stock (desktop RP_TAG `BtnSumm_Click` :8755-8850, G206). `Stk_Insert()` copies the
 * tag rows of the grid on screen into TAG_STOCK_PRINT (:8523), then "Product Wise Group Report" Yes prints
 * TagStkSummRpt and No TagStkItemSumRpt. The expected layouts are read from the templates themselves
 * (extraction_output/rpt_xml/TagStkSummRpt.xml and TagStkItemSumRpt.xml) and checked against the desktop's own
 * previews (C7-rt-tag-summ-yes-viewer-desk.png, C7-rt-tag-summ-no-viewer-desk.png):
 *
 * TagStkSummRpt (Yes): groups ITEM_MAST.PR_CODE > GR_CODE > TAG_STOCK_PRINT.IT_CODE > TAG_NO, each ascending (:194-204);
 * record selection TAG_NO <> "" and VCH_DATE <= To (:8836-8840); page columns TagNo, Design, Size, Item Name, Tag Pcs
 * (1 per tag), Item Pcs (ITM_PCS), Gross Wt, Net Wt.
 *   Section4  product header: PRODUCT_MAST.PR_NAME
 *   Section5  group header: GROUP_MAST.GR_NAME
 *   Section8  the tag lines: Area7 is "Hide (Drill-Down OK)", so no tag is listed
 *   Section10 item footer: IT_CODE under TagNo, ITEM_MAST.IT_NAME, the four sums of the item
 *   Section11 group footer: the four sums of the group, no label
 *   Section13 product footer: "<product> TOTAL :" and the four sums
 *   Section14 report footer: "TOTAL :" and the four sums
 * TagStkItemSumRpt (No): groups ITEM_MAST.IT_TYPE > IT_NAME > TAG_NO (:222-230); the header is @ItType (Gold for G,
 * Silver for S, the letter itself otherwise), then the same item footer, "<type> TOTAL :" and the report "TOTAL :".
 *
 * Expected figures are summed by hand from the tags listed, never from the builder.
 */
let seq = 0;
const tag = (
  itCode: string,
  itName: string,
  itType: string,
  prCode: string,
  prName: string,
  grCode: string,
  grName: string,
  pcs: number,
  grossWt: number,
  netWt: number,
  tagNo = `T${String((seq += 1)).padStart(3, '0')}`,
  vchDate = '2024-03-01',
): SummPrintRow => ({
  tagNo,
  itCode,
  itName,
  itType,
  prCode,
  prName,
  grCode,
  grName,
  pcs,
  grossWt,
  netWt,
  vchDate,
});

const rowsOf = (html: string, kind: string): string[] =>
  [...html.matchAll(new RegExp(`<tr data-row="${kind}"[^>]*>(.*?)</tr>`, 'gs'))].map((m) => m[1]!);
const cellsOf = (row: string): string[] =>
  [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((m) => m[1]!);
const kindsOf = (html: string): string[] =>
  [...html.matchAll(/<tr data-row="([a-z-]+)"/g)].map((m) => m[1]!);
const page = (rows: SummPrintRow[], layout: 'product' | 'item', toDate?: string) =>
  summPrintHtml({
    company: 'DATACARE SOFTECH',
    title: 'Tag Wise Stock Summary As on Date 01/04/2023 To 31/03/2024',
    template: layout === 'product' ? 'TagStkSummRpt' : 'TagStkItemSumRpt',
    model: buildSummPrint(rows, layout, toDate),
  });

/** The desktop's own preview: eleven tags of ORG GOLD ORNAMETNS (sic) in ORNAMENTS / GOLD ORNAMENTS. */
const desktop = (): SummPrintRow[] => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    tag(
      'ORG',
      'GOLD ORNAMETNS',
      'G',
      'OR',
      'ORNAMENTS',
      'GO',
      'GOLD ORNAMENTS',
      1,
      5,
      4.95,
      `ORG${i + 1}`,
    ),
  );
  rows.push(
    tag(
      'ORG',
      'GOLD ORNAMETNS',
      'G',
      'OR',
      'ORNAMENTS',
      'GO',
      'GOLD ORNAMENTS',
      1,
      1.25,
      1,
      'ORG11',
    ),
  );
  return rows;
};

describe('Tag Stock Summ print, Yes: TagStkSummRpt (product > group > item)', () => {
  it('reproduces the desktop preview: 11 tags of one item, 11 / 11 / 51.250 / 50.500 at every level', () => {
    const html = page(desktop(), 'product');
    expect(html).toContain('data-template="TagStkSummRpt"');
    expect(html).toContain('Tag Wise Stock Summary As on Date 01/04/2023 To 31/03/2024');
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
    // Section4, Section5, Section10, Section11, Section13, Section14, in the order the desktop prints them.
    expect(kindsOf(html)).toEqual([
      'product',
      'group',
      'item',
      'group-total',
      'product-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'product').map(cellsOf)).toEqual([['ORNAMENTS']]);
    expect(rowsOf(html, 'group').map(cellsOf)).toEqual([['GOLD ORNAMENTS']]);
    // The item line: IT_CODE under TagNo, IT_NAME, Tag Pcs 11 = Item Pcs 11, gross 10 x 5 + 1.25, net 10 x 4.95 + 1.
    expect(rowsOf(html, 'item').map(cellsOf)).toEqual([
      ['ORG', 'GOLD ORNAMETNS', '11', '11', '51.250', '50.500'],
    ]);
    expect(rowsOf(html, 'group-total').map(cellsOf)).toEqual([
      ['', '11', '11', '51.250', '50.500'],
    ]);
    expect(rowsOf(html, 'product-total').map(cellsOf)).toEqual([
      ['ORNAMENTS TOTAL :', '11', '11', '51.250', '50.500'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '11', '11', '51.250', '50.500'],
    ]);
    // Area7 is hidden for drill-down: no tag is listed.
    expect(html).not.toContain('>ORG1<');
    expect(html).not.toContain('data-row="tag"');
  });

  it('groups product > group > item, each in code order, with the sums of every level (Tag Pcs is one per tag)', () => {
    const rows = [
      tag('SB', 'Silver Bowl', 'S', 'P2', 'UTENSIL', 'G3', 'SILVER WARE', 3, 30, 29),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 2, 5, 4.8),
      tag('CN', 'Gold Coin', 'G', 'P1', 'JEWELLERY', 'G2', 'GOLD COINS', 1, 10, 9.99),
      tag('GC', 'Gold Chain', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 6, 5.8),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 3, 2.9),
      tag('SB', 'Silver Bowl', 'S', 'P2', 'UTENSIL', 'G3', 'SILVER WARE', 1, 10, 9.5),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 2, 1.9),
    ];
    const html = page(rows, 'product');
    expect(kindsOf(html)).toEqual([
      'product', // JEWELLERY
      'group', // GOLD ORNAMENTS
      'item', // GC
      'item', // GR
      'group-total',
      'group', // GOLD COINS
      'item', // CN
      'group-total',
      'product-total',
      'product', // UTENSIL
      'group', // SILVER WARE
      'item', // SB
      'group-total',
      'product-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'product').map(cellsOf)).toEqual([['JEWELLERY'], ['UTENSIL']]);
    expect(rowsOf(html, 'group').map(cellsOf)).toEqual([
      ['GOLD ORNAMENTS'],
      ['GOLD COINS'],
      ['SILVER WARE'],
    ]);
    // Chain: 1 tag, 1 pc. Ring: 3 tags, 2 + 1 + 1 pcs, 5 + 3 + 2 gross, 4.8 + 2.9 + 1.9 net.
    expect(rowsOf(html, 'item').map(cellsOf)).toEqual([
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['GR', 'Gold Ring', '3', '4', '10.000', '9.600'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['SB', 'Silver Bowl', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'group-total').map(cellsOf)).toEqual([
      ['', '4', '5', '16.000', '15.400'],
      ['', '1', '1', '10.000', '9.990'],
      ['', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'product-total').map(cellsOf)).toEqual([
      ['JEWELLERY TOTAL :', '5', '6', '26.000', '25.390'],
      ['UTENSIL TOTAL :', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '7', '10', '66.000', '63.890'],
    ]);
  });

  it('applies the template record selection: a blank TagNo and a voucher after To are not printed (:8836-8840)', () => {
    const rows = [
      tag(
        'GR',
        'Gold Ring',
        'G',
        'P1',
        'JEWELLERY',
        'G1',
        'GOLD ORNAMENTS',
        1,
        5,
        4.8,
        'A1',
        '2024-03-31',
      ),
      tag(
        'GR',
        'Gold Ring',
        'G',
        'P1',
        'JEWELLERY',
        'G1',
        'GOLD ORNAMENTS',
        1,
        7,
        6.8,
        'A2',
        '2024-04-01',
      ),
      tag(
        'GR',
        'Gold Ring',
        'G',
        'P1',
        'JEWELLERY',
        'G1',
        'GOLD ORNAMENTS',
        1,
        9,
        8.8,
        '',
        '2024-03-01',
      ),
    ];
    const html = page(rows, 'product', '2024-03-31');
    expect(rowsOf(html, 'item').map(cellsOf)).toEqual([
      ['GR', 'Gold Ring', '1', '1', '5.000', '4.800'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '1', '1', '5.000', '4.800'],
    ]);
  });

  it('adds the weights in exact decimal and rounds each total once (1.0002 + 0.0353 is 1.036)', () => {
    const rows = [
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 1.0002, 0.0353),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 0.0353, 1.0002),
    ];
    const html = page(rows, 'product');
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '2', '2', '1.036', '1.036'],
    ]);
  });

  it('escapes stored text in names and codes', () => {
    const html = page(
      [tag('<i>', '<b>x</b>', 'G', 'P', '<script>', 'G', 'A&B', 1, 1, 1)],
      'product',
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A&amp;B');
  });
});

describe('Tag Stock Summ print, No: TagStkItemSumRpt (item type > item)', () => {
  it('reproduces the desktop preview: Gold, one item line, "Gold TOTAL :", "TOTAL :"', () => {
    const html = page(desktop(), 'item');
    expect(html).toContain('data-template="TagStkItemSumRpt"');
    expect(kindsOf(html)).toEqual(['item-type', 'item', 'item-type-total', 'grand-total']);
    expect(rowsOf(html, 'item-type').map(cellsOf)).toEqual([['Gold']]);
    expect(rowsOf(html, 'item').map(cellsOf)).toEqual([
      ['ORG', 'GOLD ORNAMETNS', '11', '11', '51.250', '50.500'],
    ]);
    expect(rowsOf(html, 'item-type-total').map(cellsOf)).toEqual([
      ['Gold TOTAL :', '11', '11', '51.250', '50.500'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '11', '11', '51.250', '50.500'],
    ]);
    expect(html).not.toContain('data-row="product"');
    expect(html).not.toContain('data-row="group"');
  });

  it('groups item type > item name, ascending, naming G Gold and S Silver and any other type by its letter (@ItType)', () => {
    const rows = [
      tag('SB', 'Silver Bowl', 'S', 'P2', 'UTENSIL', 'G3', 'SILVER WARE', 3, 30, 29),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 2, 5, 4.8),
      tag('DR', 'Diamond Ring', 'D', 'P1', 'JEWELLERY', 'G4', 'DIAMOND', 1, 2, 1.8),
      tag('CN', 'Gold Coin', 'G', 'P1', 'JEWELLERY', 'G2', 'GOLD COINS', 1, 10, 9.99),
      tag('GC', 'Gold Chain', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 6, 5.8),
      tag('GR', 'Gold Ring', 'G', 'P1', 'JEWELLERY', 'G1', 'GOLD ORNAMENTS', 1, 3, 2.9),
      tag('SB', 'Silver Bowl', 'S', 'P2', 'UTENSIL', 'G3', 'SILVER WARE', 1, 10, 9.5),
    ];
    const html = page(rows, 'item');
    // IT_TYPE ascending: D, G, S; inside Gold the items by name: Gold Chain, Gold Coin, Gold Ring.
    expect(kindsOf(html)).toEqual([
      'item-type',
      'item',
      'item-type-total',
      'item-type',
      'item',
      'item',
      'item',
      'item-type-total',
      'item-type',
      'item',
      'item-type-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'item-type').map(cellsOf)).toEqual([['D'], ['Gold'], ['Silver']]);
    expect(rowsOf(html, 'item').map(cellsOf)).toEqual([
      ['DR', 'Diamond Ring', '1', '1', '2.000', '1.800'],
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['GR', 'Gold Ring', '2', '3', '8.000', '7.700'],
      ['SB', 'Silver Bowl', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'item-type-total').map(cellsOf)).toEqual([
      ['D TOTAL :', '1', '1', '2.000', '1.800'],
      ['Gold TOTAL :', '4', '5', '24.000', '23.490'],
      ['Silver TOTAL :', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'grand-total').map(cellsOf)).toEqual([
      ['TOTAL :', '7', '10', '66.000', '63.790'],
    ]);
  });
});
