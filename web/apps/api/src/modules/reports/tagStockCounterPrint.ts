import { round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { escapeHtml } from './render.js';

/**
 * The Counter print of Report -> Tag Stock (desktop RP_TAG `BtnDelete_Click`, caption "Counter", :2336, :3254-3330).
 *
 * The desktop asks "'Yes' Then Counter Wise Summ Report?" (:3266): Yes prints the CntrTagSumRpt template, No
 * CntrTagStkRpt (:3279, :3293), titled "Counter Wise Tag Stock As on Date " + From + " To " + To (:3269, :3315).
 * Both read TAG_STOCK_PRINT, which `Stk_Insert` (:8523) refills from the rows of the grid on screen, so the print
 * is of the rows the last mode button listed. The templates (web/apps/api/report-specs/CntrTagStkRpt.spec.json and
 * CntrTagSumRpt.spec.json) print, per tag, TagNo, Design, Size, Item Name, Tag Pcs (the formula `@TagPcs` is 1 per
 * tag), Item Pcs (ITM_PCS), Gross Wt and Net Wt, grouped by counter (TABLE_MAST.TABLE_NAME), product
 * (PRODUCT_MAST.PR_NAME) and item (IT_CODE):
 *   - an item footer with Item Pcs, Gross Wt and Net Wt (Section10);
 *   - a product footer "<product> TOTAL :" with all four sums (CntrTagStkRpt Section13);
 *   - a counter footer and a report footer "TOTAL :" with all four sums (Section11, Section14).
 * CntrTagSumRpt moves the product sums up to the product header line (Section4); its tag lines and item footers are
 * not part of the summary. The extracted spec does not record Crystal's suppress flags, so that the summary leaves the
 * tag lines out is inferred from the moved sums (docs/handbook/web/desktop-adaptations.md).
 *
 * The web builds the page from the report rows and the counter names, so nothing is staged in the shared
 * TAG_STOCK_PRINT table (the desktop deletes and refills it for every run, :8525). The Crystal positions and fonts
 * are not reproduced (D8: same content, a clean web layout).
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

const zero = (): CounterSums => ({ tagPcs: 0, itemPcs: 0, grossWt: 0, netWt: 0 });
const add = (into: CounterSums, row: CounterPrintRow): void => {
  into.tagPcs += 1;
  into.itemPcs += row.pcs;
  into.grossWt += row.grossWt;
  into.netWt += row.netWt;
};
const settle = (s: CounterSums): CounterSums => ({
  tagPcs: s.tagPcs,
  itemPcs: round(s.itemPcs, 3),
  grossWt: round(s.grossWt, 3),
  netWt: round(s.netWt, 3),
});
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Group the rows as the templates do: counters by code, products by PR_CODE, items by IT_CODE; the tags of an
 * item keep the order of the rows given (the grid's order). `counterNames` maps TABLE_MAST codes to names.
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
  const grand = zero();
  const out: CounterPrintCounter[] = [...counters.keys()].sort(byCode).map((code) => {
    const counterSums = zero();
    const products: CounterPrintProduct[] = [...counters.get(code)!.keys()]
      .sort(byCode)
      .map((prCode) => {
        const productSums = zero();
        const items: CounterPrintItem[] = [...counters.get(code)!.get(prCode)!.keys()]
          .sort(byCode)
          .map((itCode) => {
            const tags = counters.get(code)!.get(prCode)!.get(itCode)!;
            const itemSums = zero();
            for (const t of tags) {
              add(itemSums, t);
              add(productSums, t);
              add(counterSums, t);
              add(grand, t);
            }
            return {
              itCode,
              itName: itemNames.get(itCode) ?? itCode,
              tags,
              totals: settle(itemSums),
            };
          });
        return {
          prCode,
          prName: productNames.get(prCode) ?? prCode,
          items,
          totals: settle(productSums),
        };
      });
    return {
      code,
      name: counterNames.get(code) || code,
      products,
      totals: settle(counterSums),
    };
  });
  return { counters: out, totals: settle(grand) };
}

/** TABLE_MAST code -> name of the company (the group header of both templates, `{TABLE_MAST.TABLE_NAME}`). */
export async function counterNameMap(
  prisma: any,
  tenantId: string,
  coCode: string,
): Promise<Map<string, string>> {
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const rows: Array<{ code: string | null; name: string | null }> = await tx.$queryRawUnsafe(
      `SELECT btrim("TABLE_CODE") AS code, max(btrim("TABLE_NAME")) AS name FROM "TABLE_MAST"
        WHERE "CO_CODE"=$1 GROUP BY btrim("TABLE_CODE")`,
      coCode,
    );
    return new Map(rows.map((r) => [String(r.code ?? ''), String(r.name ?? '')]));
  });
}

const weight = (n: number): string =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const td = (text: string, num = false): string =>
  `<td${num ? ' class="num"' : ''}>${escapeHtml(text)}</td>`;
const sums = (s: CounterSums, tagPcs = true): string =>
  td(tagPcs ? String(s.tagPcs) : '', true) +
  td(String(s.itemPcs), true) +
  td(weight(s.grossWt), true) +
  td(weight(s.netWt), true);

export function counterPrintHtml(input: {
  company: string;
  title: string;
  template: string;
  summary: boolean;
  model: CounterPrintModel;
}): string {
  const lines: string[] = [];
  for (const counter of input.model.counters) {
    lines.push(`<tr data-row="counter"><th colspan="8">${escapeHtml(counter.name)}</th></tr>`);
    for (const product of counter.products) {
      if (input.summary) {
        // CntrTagSumRpt Section4: the product line carries its own sums.
        lines.push(
          `<tr data-row="product"><td colspan="4">${escapeHtml(product.prName)}</td>${sums(product.totals)}</tr>`,
        );
        continue;
      }
      lines.push(
        `<tr data-row="product"><th colspan="8" class="sub">${escapeHtml(product.prName)}</th></tr>`,
      );
      for (const item of product.items) {
        for (const t of item.tags)
          lines.push(
            `<tr data-row="tag">${td(t.tagNo)}${td(t.design ?? '')}${td(t.size ?? '')}${td(item.itName)}${td('1', true)}${td(String(t.pcs), true)}${td(weight(t.grossWt), true)}${td(weight(t.netWt), true)}</tr>`,
          );
        lines.push(
          `<tr data-row="item-total"><td colspan="4"></td>${sums(item.totals, false)}</tr>`,
        );
      }
      lines.push(
        `<tr data-row="product-total" class="total"><td colspan="4">${escapeHtml(product.prName)} TOTAL :</td>${sums(product.totals)}</tr>`,
      );
    }
    lines.push(
      `<tr data-row="counter-total" class="total"><td colspan="4">${escapeHtml(counter.name)} TOTAL :</td>${sums(counter.totals)}</tr>`,
    );
  }
  lines.push(
    `<tr data-row="grand-total" class="total"><td colspan="4">TOTAL :</td>${sums(input.model.totals)}</tr>`,
  );
  const head = ['TagNo', 'Design', 'Size', 'Item Name', 'Tag Pcs', 'Item Pcs', 'Gross Wt', 'Net Wt']
    .map((h, i) => `<th${i >= 4 ? ' class="num"' : ''}>${escapeHtml(h)}</th>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(input.title)}</title><style>
body{font:12px Arial,Helvetica,sans-serif;color:#111;margin:16px}
h1{font-size:15px;margin:0}h2{font-size:17px;margin:2px 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 5px;white-space:nowrap}
thead th{background:#eee;text-align:left}td.num,th.num{text-align:right}
tr[data-row="counter"] th{background:#dde6f0;text-align:left}tr[data-row="product"] th.sub{background:#f2f2f2;text-align:left}
tr.total td{font-weight:bold;background:#f5f5f5}
@media print{body{margin:0}}
</style></head><body data-template="${escapeHtml(input.template)}">
<h1 data-testid="print-company">${escapeHtml(input.company)}</h1>
<h2 data-testid="print-title">${escapeHtml(input.title)}</h2>
<table data-testid="print-table"><thead><tr>${head}</tr></thead><tbody>${lines.join('')}</tbody></table>
</body></html>`;
}
