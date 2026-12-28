import { sumRounded } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';
import { counterNameRows } from './tagStockSql.js';

/**
 * The Counter print of Report -> Tag Stock (desktop RP_TAG `BtnDelete_Click`, caption "Counter", :2336, :3254-3330).
 *
 * The desktop asks "'Yes' Then Counter Wise Summ Report?" (:3266): Yes prints the CntrTagSumRpt template, No
 * CntrTagStkRpt (:3279, :3293), titled "Counter Wise Tag Stock As on Date " + To (U290: the CRYSTAL_RPT 'O' branch,
 * NextDm RP_TAG.cs:3279-3286; the 'N' branch's From-To title, :3259-3270, is not the running Lite desktop's).
 * Both read TAG_STOCK_PRINT, which `Stk_Insert` (:8523) refills from the rows of the grid on screen, so the print
 * is of the rows the last mode button listed.
 *
 * The layout below is read from the templates themselves (extraction_output/rpt_xml/CntrTagStkRpt.xml and
 * CntrTagSumRpt.xml, which share their sections): four groups, TBL_CODE (counter, header Section5), ITEM_MAST.PR_CODE
 * (product, Section4), IT_CODE (item) and TAG_NO, each sorted ascending (:229-238), with TagNo, Design, Size, Item
 * Name, Tag Pcs (`@TagPcs` is 1 per tag), Item Pcs (`@TagQty` = ITM_PCS), Gross Wt and Net Wt:
 *   - Section8 prints one line per tag in CntrTagStkRpt and is suppressed in CntrTagSumRpt (:675-676);
 *   - Section10, the item footer, is hidden in both: its Area9 is "Hide (Drill-Down OK)" (:736, :794, G204);
 *   - Section13, the product footer "<product> TOTAL :" with the four sums, prints in CntrTagStkRpt only: it is
 *     suppressed in CntrTagSumRpt (:855), whose Section4 product line carries the four sums instead (:564-637);
 *   - Section11, the counter footer, prints the four sums with no label, and Section14 the report "TOTAL :".
 *
 * The web builds the page from the report rows and the counter names, so nothing is staged in the shared
 * TAG_STOCK_PRINT table (the desktop deletes and refills it for every run, :8525). The page is drawn from the files
 * (U429), as the desktop printed it on C7-tag3-counter-yes-viewer-desk.png.
 */
export const COUNTER_PRINT_TITLE = 'Counter Wise Tag Stock As on Date ';

/** The Yes/No question the desktop asks before it prints (RP_TAG.cs:3266). */
export const COUNTER_PRINT_QUESTION = "'Yes' Then Counter Wise Summ Report?";

/** Yes (:3275) is the summary, No (:3289) the detail. */
export const counterPrintTemplate = (summary: boolean): 'CntrTagSumRpt' | 'CntrTagStkRpt' =>
  summary ? 'CntrTagSumRpt' : 'CntrTagStkRpt';

/** The columns of a Tag Stock row the print reads. */
export interface CounterPrintRow {
  tagNo: string;
  counter: string | null;
  itCode: string;
  itName: string | null;
  prCode: string | null;
  prName: string | null;
  design: string | null;
  size: string | null;
  pcs: number;
  grossWt: number;
  netWt: number;
}

export interface CounterSums {
  /** One per tag (the `@TagPcs` formula). */
  tagPcs: number;
  itemPcs: number;
  grossWt: number;
  netWt: number;
}
export interface CounterPrintItem {
  itCode: string;
  itName: string;
  tags: CounterPrintRow[];
  totals: CounterSums;
}
export interface CounterPrintProduct {
  prCode: string;
  prName: string;
  items: CounterPrintItem[];
  totals: CounterSums;
}
export interface CounterPrintCounter {
  code: string;
  name: string;
  products: CounterPrintProduct[];
  totals: CounterSums;
}
export interface CounterPrintModel {
  counters: CounterPrintCounter[];
  totals: CounterSums;
}

/** The four sums of a group, each added exactly in decimal and rounded once (engineering-standards section 4). */
const sumsOf = (tags: readonly CounterPrintRow[]): CounterSums => ({
  tagPcs: tags.length,
  itemPcs: sumRounded(
    tags.map((t) => t.pcs),
    3,
  ),
  grossWt: sumRounded(
    tags.map((t) => t.grossWt),
    3,
  ),
  netWt: sumRounded(
    tags.map((t) => t.netWt),
    3,
  ),
});
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Group the rows as the templates do: counters by code, products by PR_CODE, items by IT_CODE, and the tags of an item
 * by TAG_NO, every level ascending (CntrTagStkRpt.xml:235-238). `counterNames` maps TABLE_MAST codes to names. Every
 * total is summed from the tags of its own group, not from the rounded totals below it.
 */
export function buildCounterPrint(
  rows: CounterPrintRow[],
  counterNames: ReadonlyMap<string, string>,
): CounterPrintModel {
  const counters = new Map<string, Map<string, Map<string, CounterPrintRow[]>>>();
  const productNames = new Map<string, string>();
  const itemNames = new Map<string, string>();
  for (const row of rows) {
    const counter = String(row.counter ?? '').trim();
    const product = String(row.prCode ?? '').trim();
    const products = counters.get(counter) ?? new Map<string, Map<string, CounterPrintRow[]>>();
    const items = products.get(product) ?? new Map<string, CounterPrintRow[]>();
    const tags = items.get(row.itCode) ?? [];
    tags.push(row);
    items.set(row.itCode, tags);
    products.set(product, items);
    counters.set(counter, products);
    if (!productNames.has(product)) productNames.set(product, String(row.prName ?? product));
    if (!itemNames.has(row.itCode)) itemNames.set(row.itCode, String(row.itName ?? row.itCode));
  }
  const out: CounterPrintCounter[] = [...counters.keys()].sort(byCode).map((code) => {
    const products: CounterPrintProduct[] = [...counters.get(code)!.keys()]
      .sort(byCode)
      .map((prCode) => {
        const items: CounterPrintItem[] = [...counters.get(code)!.get(prCode)!.keys()]
          .sort(byCode)
          .map((itCode) => {
            const tags = [...counters.get(code)!.get(prCode)!.get(itCode)!].sort((a, b) =>
              byCode(a.tagNo, b.tagNo),
            );
            return {
              itCode,
              itName: itemNames.get(itCode) ?? itCode,
              tags,
              totals: sumsOf(tags),
            };
          });
        return {
          prCode,
          prName: productNames.get(prCode) ?? prCode,
          items,
          totals: sumsOf(items.flatMap((i) => i.tags)),
        };
      });
    return {
      code,
      name: counterNames.get(code) || code,
      products,
      totals: sumsOf(products.flatMap((p) => p.items.flatMap((i) => i.tags))),
    };
  });
  return {
    counters: out,
    totals: sumsOf(out.flatMap((c) => c.products.flatMap((p) => p.items.flatMap((i) => i.tags)))),
  };
}

/** TABLE_MAST code -> name of the company (the group header of both templates, `{TABLE_MAST.TABLE_NAME}`). */
export async function counterNameMap(
  prisma: TxBudgetPrisma,
  tenantId: string,
  coCode: string,
): Promise<Map<string, string>> {
  return withTxBudget(prisma, tenantId, 'read', async (tx) => {
    const rows = await counterNameRows(tx, coCode);
    return new Map(rows.map((r) => [String(r.code ?? ''), String(r.name ?? '')]));
  });
}

export function counterPrintHtml(input: {
  company: string;
  address: string;
  title: string;
  template: string;
  summary: boolean;
  model: CounterPrintModel;
}): string {
  const page = crystalPage(LIST_FORMS[input.template]!, undefined, true);
  const line = (band: string, kind: string, values: Record<string, unknown>) =>
    page.line(band, fieldsOf(values), { kind });
  const sums = (s: CounterSums) => ({
    tags: s.tagPcs,
    pcs: s.itemPcs,
    gross: s.grossWt,
    net: s.netWt,
  });
  const lines: string[] = [];
  for (const counter of input.model.counters) {
    lines.push(line('counter', 'counter', { name: counter.name }));
    for (const product of counter.products) {
      // The product line of CntrTagSumRpt carries its own sums; that of CntrTagStkRpt has no fields for them.
      lines.push(line('product', 'product', { name: product.prName, ...sums(product.totals) }));
      // Section10, the item sums, is hidden in both prints: Area9 EnableHideForDrillDown (CntrTagStkRpt.xml:736, G204).
      if (input.summary) continue;
      for (const item of product.items)
        for (const t of item.tags)
          lines.push(
            line('line', 'tag', {
              tagNo: t.tagNo,
              design: t.design,
              size: t.size,
              name: item.itName,
              tags: 1,
              pcs: Number(t.pcs || 0),
              gross: Number(t.grossWt || 0),
              net: Number(t.netWt || 0),
            }),
          );
      lines.push(
        line('productTotal', 'product-total', { name: product.prName, ...sums(product.totals) }),
      );
    }
    // Section11: the counter sums, unlabelled.
    lines.push(line('counterTotal', 'counter-total', sums(counter.totals)));
  }
  lines.push(line('grand', 'grand-total', sums(input.model.totals)));
  return page.html({
    title: input.title,
    heading: headingOf({ name: input.company, address: input.address }, input.title),
    body: lines.join(''),
    template: input.template,
  });
}
