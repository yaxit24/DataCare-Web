import { sumRounded } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import { escapeHtml, everyPage } from './render.js';

/**
 * The Summ print of Report -> Tag Stock (desktop RP_TAG `BtnSumm_Click` :8755-8850, G206). `Stk_Insert()` (:8523)
 * copies the tag rows of the grid on screen into TAG_STOCK_PRINT; "Product Wise Group Report" Yes then prints
 * TagStkSummRpt and No TagStkItemSumRpt (:8847, :8851). The layouts are read from the templates
 * (extraction_output/rpt_xml/TagStkSummRpt.xml, TagStkItemSumRpt.xml):
 *   - TagStkSummRpt groups ITEM_MAST.PR_CODE > GR_CODE > IT_CODE > TAG_NO (:194-204), each ascending. The tag lines
 *     (Section8) are hidden for drill-down, so the page shows the product header, the group header, one line per item
 *     (Section10: item code under TagNo, item name, the four sums), the group sums (Section11, no label), the product
 *     sums "<product> TOTAL :" (Section13) and the report "TOTAL :" (Section14).
 *   - TagStkItemSumRpt groups IT_TYPE > IT_NAME > TAG_NO (:222-230): the header is @ItType (Gold, Silver, else the
 *     letter), the same item line, "<type> TOTAL :" and "TOTAL :".
 * The record selection is TAG_NO <> "" and VCH_DATE <= To (:8836-8840). Tag Pcs is one per tag, Item Pcs the ITM_PCS.
 * The Crystal positions are not reproduced.
 */
export interface SummPrintRow {
  tagNo: string;
  itCode: string;
  itName: string | null;
  itType: string | null;
  prCode: string | null;
  prName: string | null;
  grCode: string | null;
  grName: string | null;
  pcs: number;
  grossWt: number;
  netWt: number;
  vchDate: string | null;
}

export interface SummSums {
  tagPcs: number;
  itemPcs: number;
  grossWt: number;
  netWt: number;
}

export type SummLine =
  | { kind: 'product' | 'group' | 'item-type'; label: string }
  | { kind: 'item'; code: string; name: string; sums: SummSums }
  | {
      kind: 'group-total' | 'product-total' | 'item-type-total' | 'grand-total';
      label: string;
      sums: SummSums;
    };

export interface SummPrintModel {
  lines: SummLine[];
}

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sumsOf = (rows: readonly SummPrintRow[]): SummSums => ({
  tagPcs: rows.length,
  itemPcs: sumRounded(
    rows.map((r) => r.pcs),
    3,
  ),
  grossWt: sumRounded(
    rows.map((r) => r.grossWt),
    3,
  ),
  netWt: sumRounded(
    rows.map((r) => r.netWt),
    3,
  ),
});
const text = (v: string | null | undefined): string => String(v ?? '').trim();
/** `@ItType` of TagStkItemSumRpt: G is Gold, S Silver, anything else its letter. */
const itemTypeName = (t: string): string => (t === 'G' ? 'Gold' : t === 'S' ? 'Silver' : t);

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return [...map.entries()].sort((a, b) => byCode(a[0], b[0]));
}

/** `toDate` is the ISO date of the To box; rows without a TagNo or dated after it are not printed (:8836-8840). */
export function buildSummPrint(
  allRows: readonly SummPrintRow[],
  layout: 'product' | 'item',
  toDate?: string,
): SummPrintModel {
  const rows = allRows.filter(
    (r) => text(r.tagNo) !== '' && (!toDate || !r.vchDate || r.vchDate.slice(0, 10) <= toDate),
  );
  const lines: SummLine[] = [];
  const itemLine = (items: readonly SummPrintRow[]): SummLine => ({
    kind: 'item',
    code: text(items[0]!.itCode),
    name: text(items[0]!.itName) || text(items[0]!.itCode),
    sums: sumsOf(items),
  });
  if (layout === 'product') {
    for (const [prCode, inProduct] of groupBy(rows, (r) => text(r.prCode))) {
      lines.push({ kind: 'product', label: text(inProduct[0]!.prName) || prCode });
      for (const [grCode, inGroup] of groupBy(inProduct, (r) => text(r.grCode))) {
        lines.push({ kind: 'group', label: text(inGroup[0]!.grName) || grCode });
        for (const [, inItem] of groupBy(inGroup, (r) => text(r.itCode)))
          lines.push(itemLine(inItem));
        lines.push({ kind: 'group-total', label: '', sums: sumsOf(inGroup) });
      }
      lines.push({
        kind: 'product-total',
        label: `${text(inProduct[0]!.prName) || prCode} TOTAL :`,
        sums: sumsOf(inProduct),
      });
    }
  } else {
    for (const [type, inType] of groupBy(rows, (r) => text(r.itType))) {
      const name = itemTypeName(type);
      lines.push({ kind: 'item-type', label: name });
      for (const [, inItem] of groupBy(inType, (r) => text(r.itName) || text(r.itCode)))
        lines.push(itemLine(inItem));
      lines.push({ kind: 'item-type-total', label: `${name} TOTAL :`, sums: sumsOf(inType) });
    }
  }
  lines.push({ kind: 'grand-total', label: 'TOTAL :', sums: sumsOf(rows) });
  return { lines };
}

/** GROUP_MAST names and ITEM_MAST group codes, which the Tag Stock rows do not carry. */
export async function itemGroupMap(
  prisma: TxBudgetPrisma,
  tenantId: string,
  coCode: string,
): Promise<Map<string, { grCode: string; grName: string }>> {
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const rows: Array<{ itCode: string; grCode: string | null; grName: string | null }> =
      await tx.$queryRawUnsafe(
        `SELECT i."IT_CODE" AS "itCode", i."GR_CODE" AS "grCode",
                (SELECT g."GR_NAME" FROM "GROUP_MAST" g WHERE g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE" LIMIT 1) AS "grName"
           FROM "ITEM_MAST" i WHERE i."CO_CODE"=$1`,
        coCode,
      );
    return new Map(
      rows.map((r) => [String(r.itCode), { grCode: text(r.grCode), grName: text(r.grName) }]),
    );
  });
}

const weight = (n: number): string =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const td = (t: string, num = false, colspan = 0): string =>
  `<td${num ? ' class="num"' : ''}${colspan ? ` colspan="${colspan}"` : ''}>${escapeHtml(t)}</td>`;
const sumCells = (s: SummSums): string =>
  td(String(s.tagPcs), true) +
  td(String(s.itemPcs), true) +
  td(weight(s.grossWt), true) +
  td(weight(s.netWt), true);

export function summPrintHtml(input: {
  company: string;
  title: string;
  template: string;
  model: SummPrintModel;
}): string {
  const lines = input.model.lines.map((l) => {
    switch (l.kind) {
      case 'product':
      case 'group':
      case 'item-type':
        return `<tr data-row="${l.kind}"><th colspan="8" class="${l.kind}">${escapeHtml(l.label)}</th></tr>`;
      case 'item':
        return `<tr data-row="item">${td(l.code)}${td(l.name, false, 3)}${sumCells(l.sums)}</tr>`;
      case 'group-total':
        return `<tr data-row="group-total" class="sub">${td('', false, 4)}${sumCells(l.sums)}</tr>`;
      default:
        return `<tr data-row="${l.kind}" class="total">${td(l.label, false, 4)}${sumCells(l.sums)}</tr>`;
    }
  });
  const head = ['TagNo', 'Design', 'Size', 'Item Name', 'Tag Pcs', 'Item Pcs', 'Gross Wt', 'Net Wt']
    .map((h, i) => `<th${i >= 4 ? ' class="num"' : ''}>${escapeHtml(h)}</th>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(input.title)}</title><style>
body{font:12px Arial,Helvetica,sans-serif;color:#111;margin:16px}
h1{font-size:15px;margin:0}h2{font-size:17px;margin:2px 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 5px;white-space:nowrap}
thead th{background:#eee;text-align:left}td.num,th.num{text-align:right}
tr th.product{background:#dde6f0;text-align:left}tr th.group,tr th.item-type{background:#f2f2f2;text-align:left}
tr.total td,tr.sub td{font-weight:bold;background:#f5f5f5}
@media print{body{margin:0}}
</style></head><body data-template="${escapeHtml(input.template)}">
${everyPage(
  `<h1 data-testid="print-company">${escapeHtml(input.company)}</h1>
<h2 data-testid="print-title">${escapeHtml(input.title)}</h2>`,
  `<table data-testid="print-table"><thead><tr>${head}</tr></thead><tbody>${lines.join('')}</tbody></table>`,
)}
</body></html>`;
}
