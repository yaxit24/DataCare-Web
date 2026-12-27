import { withTxBudget } from '../shared/txBudget.js';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';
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
  /** The one text of a header, or the twelve columns of COLUMNS. */
  cells: string[];
}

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
            text(r.grwt),
            text(r.netWt),
            text(r.huId),
            text(r.huWt),
            text(r.huId2),
            text(r.huWt2),
            text(r.huId3),
            text(r.huWt3),
            text(r.huId4),
            text(r.huWt4),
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
  // The formula joins the parts whether they are filled or not, so " Ph-" stands without a phone too (U407).
  return {
    name: t(r.n),
    address: `${t(r.a1)} ${t(r.a2)} ${t(r.a3)} ${t(r.city)} Ph-${t(r.phone)}`,
  };
}

/** The columns of a line in the order of HuidPrintLine.cells, under the names of the form of TagHuIdRpt.rpt. */
const COLUMNS = 'tagNo pcs gross net huId huWt huId2 huWt2 huId3 huWt3 huId4 huWt4'.split(' ');
const FIGURE = /^(pcs|gross|net|huWt\d?)$/;
const BAND: Record<HuidPrintKind, string> = {
  product: 'product',
  group: 'group',
  line: 'line',
  'group-total': 'groupTotal',
  'product-total': 'productTotal',
  'report-total': 'grand',
};

/** The printed page of TagHuIdRpt.rpt. */
export function huidPrintHtml(input: {
  company: { name: string; address: string };
  title: string;
  lines: readonly HuidPrintLine[];
}): string {
  const page = crystalPage(LIST_FORMS.TagHuIdRpt!, undefined, true);
  const body = input.lines.map(({ kind, cells }) => {
    const values =
      cells.length === 1
        ? { name: cells[0] }
        : Object.fromEntries(
            COLUMNS.map((c, i) => [c, FIGURE.test(c) ? Number(cells[i]) || 0 : cells[i]]),
          );
    return page.line(BAND[kind], fieldsOf(values), { kind });
  });
  return page.html({
    title: input.title,
    heading: headingOf(input.company, input.title),
    body: body.join(''),
    template: 'TagHuIdRpt',
  });
}
