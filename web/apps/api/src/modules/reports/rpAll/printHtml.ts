import { withTxBudget } from '../../shared/txBudget.js';
import { escapeHtml } from '../render.js';
import { formatColumn } from './engine.js';
import { exportTable, printedBands, type ExportableResult } from './exportRows.js';
import { PRINT_FORMS, type PrintForm } from './printForms.js';
import { rpAllReportHtml } from './reportHtml.js';
import type { RpAllBand, RpAllColumn, RpAllGroup, RpAllRow } from './types.js';

/**
 * The print of an RP_ALL report as the desktop's Crystal preview draws it (RP_ALL.cs:7665-7677): company, address and
 * title on every page, the two heading lines, and each value at the place, size and colour its template gives
 * (printForms.ts, written from the .rpt files). The figures are those of the screen (exportRows.ts).
 */
export interface PrintCompany {
  name: string;
  address: string;
}

export interface PrintableResult extends ExportableResult {
  template: string;
  title: string;
}

/** Room between the side margins, in points: A4 less 10 pt on each side. */
const ROOM = { portrait: 575, landscape: 822 };

interface Item {
  kind: 'T' | 'F' | 'L';
  x: number;
  y: number;
  width: number;
  size: number;
  bold: boolean;
  align: string;
  colour: string;
  content: string;
}

function parseItem(text: string): Item {
  const [kind, x, y, width, ...rest] = text.split('|');
  const at = { kind: kind as Item['kind'], x: Number(x), y: Number(y), width: Number(width) };
  if (kind === 'L')
    return { ...at, size: 0, bold: false, align: 'l', colour: rest[0]!, content: '' };
  const [size, bold, align, colour, ...content] = rest;
  return {
    ...at,
    size: Number(size),
    bold: bold === 'b',
    align: align!,
    colour: colour!,
    content: content.join('|'),
  };
}

/** The width of a text in twips, near enough: Arial's capitals are about 0.7 of the font size wide, the rest 0.56. */
const textWidth = (text: string, item: Item): number =>
  [...text].reduce((sum, c) => sum + (/[A-Z&@]/.test(c) ? 14 : c === ' ' ? 5.6 : 11.2), 0) *
  item.size *
  (item.bold ? 1.05 : 1);

const ALIGN: Record<string, string> = { l: 'left', r: 'right', c: 'center' };

/** CO_MAST name and {@CoAdd}: ADD1 + ' ' + ADD2 + ' ' + ADD3 + ' ' + city + '-' + pin (rpt_xml/PurcReport.xml). */
async function printCompany(
  prisma: any,
  scope: { tenantId: string; coCode: string },
): Promise<PrintCompany> {
  const rows: Record<string, unknown>[] = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PIN" AS pin
           FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      ),
  );
  const r = rows[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  const lines = [t(r.a1), t(r.a2), t(r.a3), t(r.city)].filter(Boolean).join(' ');
  return { name: t(r.n), address: [lines, t(r.pin)].filter(Boolean).join('-') };
}

/** The print of a run: the desktop's layout, or the plain table for a list without a template of its own (Sales Bill). */
export async function rpAllPrintPage(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  result: PrintableResult & { caption: string },
): Promise<string> {
  if (!PRINT_FORMS[result.template]) return rpAllReportHtml(result, exportTable(result));
  return rpAllPrintHtml(result, await printCompany(prisma, scope));
}

export function rpAllPrintHtml(result: PrintableResult, company: PrintCompany): string {
  const form: PrintForm = PRINT_FORMS[result.template]!;
  const columns = new Map(result.columns.map((c) => [c.key, c]));
  const bands = new Map(
    Object.entries(form.bands).map(([name, [height, ...items]]) => [
      name,
      { height, items: items.map(parseItem) },
    ]),
  );
  // The outermost item decides the scale, so nothing is cut at the right edge of the paper.
  const extent = Math.max(
    ...[...bands.values()].flatMap((b) => b.items.map((i) => (i.x + i.width) / 20)),
  );
  const scale = Math.min(1, ROOM[form.landscape ? 'landscape' : 'portrait'] / extent);
  const pt = (twips: number) => `${((twips / 20) * scale).toFixed(1)}pt`;

  const columnOf = (item: Item, level?: string): RpAllColumn | undefined =>
    item.content
      .split(',')
      .map((key) => columns.get(key))
      .find((c) => c !== undefined && (level === undefined || c.level === level));

  const isNumber = (item: Item): boolean => {
    const kind = item.kind === 'F' ? columnOf(item)?.kind : undefined;
    return kind !== undefined && kind !== 'text' && kind !== 'date';
  };
  const alignOf = (item: Item) => (item.align !== 'd' ? item.align : isNumber(item) ? 'r' : 'l');

  // `@page` is the page number, which only the page's own margin box can count.
  const number = bands.get('head')?.items.find((i) => i.content === '@page');

  // One class per item keeps a year's report small.
  const css: string[] = [];
  for (const [name, band] of bands) {
    css.push(`.${name}{height:${pt(band.height)}}`);
    band.items.forEach((item, i) => {
      if (item.kind === 'L') {
        css.push(
          `.${name} .i${i}{left:${pt(item.x)};top:${pt(item.y)};width:${pt(item.width)};` +
            `border-top:.6pt solid #${item.colour || '000000'}}`,
        );
        return;
      }
      const align = alignOf(item);
      // A number stands by its right edge and may grow to the left, so no digit is ever cut.
      const place =
        align === 'r' && isNumber(item)
          ? `left:${pt(item.x + item.width)};transform:translateX(-100%)`
          : `left:${pt(item.x)};width:${pt(item.width)};text-align:${ALIGN[align]}`;
      css.push(
        `.${name} .i${i}{top:${pt(item.y)};${place};font-size:${(item.size * scale).toFixed(1)}pt` +
          `${item.bold ? ';font-weight:bold' : ''}${item.colour ? `;color:#${item.colour}` : ''}}`,
      );
    });
  }

  /**
   * A text wider than its box runs on to the next item of its band, and prints smaller where that is not enough: the
   * desktop cuts the end of a mobile or a Gst number.
   */
  const wide = (band: { items: Item[] }, item: Item, text: string): string => {
    if (item.kind === 'T' || isNumber(item) || item.align === 'c') return '';
    const needs = textWidth(text, item);
    if (needs <= item.width) return '';
    const next = Math.min(
      extent * 20,
      ...band.items
        .filter((o) => o.kind !== 'L' && o.x > item.x && Math.abs(o.y - item.y) < 120)
        .map((o) => o.x),
    );
    const room = next - item.x - 30;
    const size = item.size * scale * Math.max(0.6, Math.min(1, room / needs));
    return ` style="width:${pt(room)};text-align:left;font-size:${size.toFixed(1)}pt"`;
  };

  /** One band: `value` gives the text of a field, undefined when it has none. */
  const draw = (name: string, value: (item: Item) => string | undefined): string => {
    const band = bands.get(name);
    if (!band) return '';
    const items = band.items.map((item, i) => {
      if (item.kind === 'L') return `<i class="i${i}"></i>`;
      const text = item.kind === 'T' ? item.content : value(item);
      return text ? `<b class="i${i}"${wide(band, item, text)}>${escapeHtml(text)}</b>` : '';
    });
    return `<div class="${name}">${items.join('')}</div>`;
  };
  // Some templates start each party, book or employee on a new page (EnableNewPageBefore), but for the first.
  const newPage = new Set(form.newPage);
  let begun = false;
  let turn = false;
  const line = (html: string) => {
    if (!html) return '';
    const cls = turn && begun ? ' class="np"' : '';
    begun = true;
    turn = false;
    return `<tr${cls}><td>${html}</td></tr>`;
  };

  const rowValue = (row: RpAllRow) => (item: Item) => {
    const column = columnOf(item, row.level);
    return column ? formatColumn(column, row.cells[column.key] ?? null, 'row') : undefined;
  };
  const totalValue = (totals: Record<string, number>, where: RpAllBand, item: Item) => {
    const column = columnOf(item);
    const total = column && totals[column.key];
    return column && total !== undefined ? formatColumn(column, total, where) : undefined;
  };
  // The first row under a group holds the fields its bands print beside the sums (voucher number, date, tag).
  const firstRow = new Map<string, RpAllRow>();
  const pathKey = (path: readonly string[]) => path.join('\u0000');
  for (const row of result.rows)
    for (let depth = 1; depth <= row.groupPath.length; depth += 1) {
      const key = pathKey(row.groupPath.slice(0, depth));
      if (!firstRow.has(key)) firstRow.set(key, row);
    }
  const groupValue = (group: RpAllGroup, where: RpAllBand) => (item: Item) => {
    if (item.content === '@key') return group.key;
    if (item.content === '@name')
      return group.label.startsWith(`${group.key} `)
        ? group.label.slice(group.key.length + 1)
        : group.label;
    const total = totalValue(group.totals, where, item);
    if (total !== undefined) return total;
    const first = firstRow.get(pathKey(group.groupPath));
    for (const key of item.content.split(',')) {
      const own = group.cells?.[key] ?? group.fields?.[key];
      if (own !== undefined) return own;
      const column = columns.get(key);
      if (column && first?.cells[key] !== undefined)
        return formatColumn(column, first.cells[key] ?? null, 'row');
    }
    return undefined;
  };

  const voucherOf = new Map(
    result.rows.filter((r) => r.level === 'voucher').map((r) => [r.voucherKey, r]),
  );
  let openVoucher: string | undefined;
  const body = printedBands(result)
    .map((band) => {
      if (band.at === 'grand')
        return line(draw('grand', (item) => totalValue(result.totals, 'grand', item)));
      if (band.at !== 'row') {
        if (band.at === 'header' && newPage.has(band.group.depth)) turn = true;
        const name = `${band.at === 'header' ? 'g' : 'f'}${band.group.depth}`;
        return line(draw(name, groupValue(band.group, band.at)));
      }
      const { row } = band;
      const opens = row.voucherKey !== openVoucher && voucherOf.get(row.voucherKey);
      openVoucher = row.voucherKey;
      return (
        (opens ? line(draw('vhead', rowValue(opens))) : '') +
        line(draw(row.level, rowValue(row))) +
        (row.level === 'voucher' && Number(row.cells.rofAmt ?? 0) !== 0
          ? line(draw('rof', rowValue(row)))
          : '')
      );
    })
    .join('');

  /**
   * The number stands at the right end of the title line; without a place in the template, in the corner. The margin box
   * is only as high as the margin, so an empty first line of the right height carries the number down to the title.
   */
  const numberAt = (item?: Item): string => {
    if (!item) return 'content:counter(page);font:9pt Arial,sans-serif';
    const middle = 24 + (item.y / 20 + item.size * 0.57) * scale;
    const right =
      ROOM[form.landscape ? 'landscape' : 'portrait'] - ((item.x + item.width) / 20) * scale;
    return (
      `content:"\\A" counter(page);white-space:pre;vertical-align:top;text-align:right;` +
      `font:${(item.size * scale).toFixed(1)}pt Arial,sans-serif;line-height:${(middle / 1.5).toFixed(1)}pt;` +
      `color:#${item.colour || '000000'};padding-right:${right.toFixed(1)}pt`
    );
  };
  const heading: Record<string, string> = {
    '@company': company.name,
    '@address': company.address,
    '@title': result.title,
  };
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(result.title)}</title><style>` +
    `@page{size:A4${form.landscape ? ' landscape' : ''};margin:24pt 10pt 24pt 10pt}` +
    `@page{@top-right{${numberAt(number)}}}` +
    `body{margin:0;font-family:Arial,sans-serif;color:#000}table{border-collapse:collapse;width:100%}` +
    `td{padding:0}tr{break-inside:avoid}thead{display:table-header-group}` +
    `.np{break-before:page}td>div{position:relative;overflow:hidden}` +
    `td b,td i{position:absolute;font-weight:normal;white-space:pre;overflow:hidden}` +
    `${css.join('')}</style></head><body>` +
    `<table><thead><tr><td>${draw('head', (item) => heading[item.content])}</td></tr></thead>` +
    `<tbody>${body}</tbody></table></body></html>`
  );
}
