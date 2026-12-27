import { withTxBudget } from '../shared/txBudget.js';
import { escapeHtml as esc } from './render.js';
import { huidTagTotals, pcsText, type HuidTagReport } from './huidTagReport.js';

/** The product and group names a print shows in its headers. */
export interface HuidPrintNames {
  products: ReadonlyMap<string, string>;
  groups: ReadonlyMap<string, string>;
}

export type HuidPrintKind =
  'product' | 'group' | 'line' | 'group-total' | 'product-total' | 'report-total';

export interface HuidPrintLine {
  kind: HuidPrintKind;
  /** The one text of a header, or the twelve columns of HEAD. */
  cells: string[];
}

/** Section3 of TagHuIdRpt.xml. */
export const HUID_PRINT_HEAD = [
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
];
/** The columns that print to the right: Pcs and the weights. */
const NUMERIC = new Set([1, 2, 3, 5, 7, 9, 11]);

/**
 * The lines of the desktop's print. The desktop print selection (RP_HUID.cs:2219 `{TAG_STOCK_PRINT.VCH_DATE} <=
 * #...#`) filters the voucher date, which for the Stock view can drop a row the grid still shows (the grid filters
 * the stock date, RP_HUID.cs:1838). Applied to the resolved rows - never a second query, and never a staging table:
 * the desktop's `TAG_STOCK_PRINT` shared-list weakness (study 2-4) is not ported, nor its join on the tag's weight
 * that prints a returned tag two to four times.
 *
 * TagHuIdRpt (extraction_output/rpt_xml/TagHuIdRpt.xml): groups on ITEM_MAST.PR_CODE then ITEM_MAST.GR_CODE, both
 * ascending, records sorted by TAG_NO (SortFields :315-319); the headers print PR_NAME (Section4) and GR_NAME
 * (Section5); Section11 is the group's sums without a caption, Section13 "TOTAL :" of the product, Section14 "TOTAL :"
 * of the report (SummaryFields :360-380). Pcs prints whole (RP_HUID.cs:2068-2078 `{0}`), a weight with three decimals
 * (D19), and a zero weight on a tag's line as `-` (U389, seen on the desktop's print).
 */
export function huidPrintLines(
  result: Pick<HuidTagReport, 'rows' | 'to'>,
  names: HuidPrintNames = { products: new Map(), groups: new Map() },
): HuidPrintLine[] {
  type Rows = HuidTagReport['rows'];
  const text = (v: string | null | undefined) => String(v ?? '');
  const wt = (v: string | null | undefined) => (Number(text(v)) === 0 ? '-' : text(v));
  const rows = result.rows
    .filter((row) => row.vchDate != null && row.vchDate <= result.to)
    .sort(
      (a, b) =>
        text(a.prCode).localeCompare(text(b.prCode)) ||
        text(a.grCode).localeCompare(text(b.grCode)) ||
        text(a.tagNo).localeCompare(text(b.tagNo)),
    );
  const lines: HuidPrintLine[] = [];
  const total = (kind: HuidPrintKind, label: string, part: Rows) => {
    const t = huidTagTotals(part);
    lines.push({
      kind,
      cells: [
        label,
        pcsText(t.pcs),
        t.grwt,
        t.netWt,
        '',
        t.huWt,
        '',
        t.huWt2,
        '',
        t.huWt3,
        '',
        t.huWt4,
      ],
    });
  };
  const parts = (of: Rows, key: (r: Rows[number]) => string): [string, Rows][] => {
    const map = new Map<string, Rows>();
    for (const row of of) {
      const part = map.get(key(row));
      if (part) part.push(row);
      else map.set(key(row), [row]);
    }
    return [...map];
  };
  for (const [product, inProduct] of parts(rows, (r) => text(r.prCode))) {
    lines.push({ kind: 'product', cells: [names.products.get(product) || product] });
    for (const [group, inGroup] of parts(inProduct, (r) => text(r.grCode))) {
      lines.push({ kind: 'group', cells: [names.groups.get(group) || group] });
      for (const r of inGroup)
        lines.push({
          kind: 'line',
          cells: [
            text(r.tagNo),
            pcsText(r.pcs),
            wt(r.grwt),
            wt(r.netWt),
            text(r.huId),
            wt(r.huWt),
            text(r.huId2),
            wt(r.huWt2),
            text(r.huId3),
            wt(r.huWt3),
            text(r.huId4),
            wt(r.huWt4),
          ],
        });
      total('group-total', '', inGroup);
    }
    total('product-total', 'TOTAL :', inProduct);
  }
  total('report-total', 'TOTAL :', rows);
  return lines;
}

/** The company of the heading: @CoAdd is the three address lines, the city and " Ph-" with the phone. */
export async function huidPrintCompany(
  prisma: any,
  scope: { tenantId: string; coCode: string },
): Promise<{ name: string; address: string }> {
  const rows: Record<string, unknown>[] = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PHONE" AS phone
           FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      ),
  );
  const t = (v: unknown): string => String(v ?? '').trim();
  const r = rows[0] ?? {};
  const lines = [r.a1, r.a2, r.a3, r.city].map(t).filter(Boolean).join(' ');
  return { name: t(r.n), address: [lines, t(r.phone)].filter(Boolean).join(' Ph-') };
}

/** The printed page: Section2 (company, address, title), then the lines, in the sizes and colours of TagHuIdRpt.xml. */
export function huidPrintHtml(input: {
  company: { name: string; address: string };
  title: string;
  lines: readonly HuidPrintLine[];
}): string {
  const cls = (i: number) => (NUMERIC.has(i) ? ' class="num"' : '');
  const body = input.lines
    .map((l) =>
      l.cells.length === 1
        ? `<tr data-row="${l.kind}"><th colspan="${HUID_PRINT_HEAD.length}">${esc(l.cells[0]!)}</th></tr>`
        : `<tr data-row="${l.kind}">${l.cells.map((c, i) => `<td${cls(i)}>${esc(c)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(input.title)}</title><style>
@page{size:A4;margin:10mm;@top-right{content:counter(page);font:9pt Arial}}
body{font:9pt Arial,Helvetica,sans-serif;color:#000;margin:0}
h1{font-size:14pt;margin:0;text-align:center}.sub{font-size:10pt;text-align:center}h2{font-size:10pt;margin:2px 0 4px;text-align:center}
table{border-collapse:collapse;width:100%}th,td{padding:2px 4px;white-space:nowrap;text-align:left}
thead th{border-top:1px solid #000;border-bottom:1px solid #000}td.num,th.num{text-align:right}
thead th:nth-child(5),thead th:nth-child(7),thead th:nth-child(9),thead th:nth-child(11){color:#f00}tr{page-break-inside:avoid}tr[data-row="line"] td{border-bottom:1px solid #999}tr[data-row="line"] td:first-child{color:#f00}
tr[data-row="product"] th{font-size:10pt;color:#800000}tr[data-row="group"] th{font-size:10pt;color:#000080;padding-left:14px}
tr[data-row$="total"] td{font-weight:bold}tr[data-row="group-total"] td{color:#000080}
tr[data-row="product-total"] td{color:#800000;border-top:1px solid #000}tr[data-row="report-total"] td{border-top:1px solid #000;border-bottom:1px solid #000}
</style></head><body data-template="TagHuIdRpt">
<h1>${esc(input.company.name)}</h1>
<div class="sub">${esc(input.company.address)}</div>
<h2>${esc(input.title)}</h2>
<table><thead><tr>${HUID_PRINT_HEAD.map((h, i) => `<th${cls(i)}>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
</body></html>`;
}
