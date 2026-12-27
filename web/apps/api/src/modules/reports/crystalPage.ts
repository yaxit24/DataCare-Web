import type { PrintForm } from './rpAll/printForms.js';
import { escapeHtml } from './render.js';

/**
 * A page of a Crystal layout: each text, value and rule of a band at the place, size and colour the .rpt file gives
 * (rpAll/printForms.ts and listForms.ts, written by docs/tools/rpt_print_forms.py), the heading with the page number on
 * every page.
 */
/** Room between the side margins, in points: A4 less 10 pt on each side. */
const ROOM = { portrait: 575, landscape: 822 };

export interface Item {
  kind: 'T' | 'F' | 'L' | 'V';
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
  if (kind === 'L' || kind === 'V')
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

/** Names of the heading fields, for a reader of the page. */
const HEADING: Record<string, string> = {
  '@company': ' data-section="company" data-testid="print-company"',
  '@address': ' data-section="address"',
  '@title': ' data-section="title" data-testid="print-title"',
};

/** The text of a field, undefined when it has none. */
export type Value = (item: Item) => string | undefined;

export interface CrystalPage {
  /** One band as a line of the page, '' when the layout has no such band; `kind` names the line for a reader. */
  line(name: string, value: Value, options?: { kind?: string; newPage?: boolean }): string;
  /** The whole document. */
  html(input: {
    title: string;
    heading: Record<string, string>;
    body: string;
    template?: string;
  }): string;
}

export function crystalPage(form: PrintForm, isNumber: (item: Item) => boolean): CrystalPage {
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
      if (item.kind === 'V') {
        css.push(
          `.${name} .i${i}{left:${pt(item.x)};top:${pt(item.y)};bottom:0;` +
            `border-left:.6pt solid #${item.colour || '000000'}}`,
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
        .filter(
          (o) => (o.kind === 'T' || o.kind === 'F') && o.x > item.x && Math.abs(o.y - item.y) < 120,
        )
        .map((o) => o.x),
    );
    const room = next - item.x - 30;
    const size = item.size * scale * Math.max(0.6, Math.min(1, room / needs));
    return ` style="width:${pt(room)};text-align:left;font-size:${size.toFixed(1)}pt"`;
  };

  /** One band: `value` gives the text of a field, undefined when it has none. */
  const draw = (name: string, value: Value): string => {
    const band = bands.get(name);
    if (!band) return '';
    const items = band.items.map((item, i) => {
      if (item.kind === 'L' || item.kind === 'V') return `<i class="i${i}"></i>`;
      const text = item.kind === 'T' ? item.content : value(item);
      const field = item.kind === 'F' ? HEADING[item.content] : undefined;
      return text
        ? `<b class="i${i}"${wide(band, item, text)}${field ?? ''}>${escapeHtml(text)}</b>`
        : '';
    });
    return `<div class="${name}">${items.join('')}</div>`;
  };
  let begun = false;
  /**
   * The number stands at the right end of the title line; a register has none (SalesSumm, PurcSumm). The margin box
   * is only as high as the margin, so an empty first line of the right height carries the number down to the title.
   */
  const numberAt = (item?: Item): string => {
    if (!item) return '';
    const middle = 24 + (item.y / 20 + item.size * 0.57) * scale;
    const right =
      ROOM[form.landscape ? 'landscape' : 'portrait'] - ((item.x + item.width) / 20) * scale;
    return (
      `content:"\\A" counter(page);white-space:pre;vertical-align:top;text-align:right;` +
      `font:${(item.size * scale).toFixed(1)}pt Arial,sans-serif;line-height:${(middle / 1.5).toFixed(1)}pt;` +
      `color:#${item.colour || '000000'};padding-right:${right.toFixed(1)}pt`
    );
  };
  return {
    line(name, value, { kind, newPage = false } = {}) {
      const drawn = draw(name, value);
      if (!drawn) return '';
      const cls = newPage && begun ? ' class="np"' : '';
      begun = true;
      return `<tr${cls}${kind ? ` data-row="${kind}"` : ''}><td>${drawn}</td></tr>`;
    },
    html({ title, heading, body, template }) {
      return (
        `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>` +
        `@page{size:A4${form.landscape ? ' landscape' : ''};margin:24pt 10pt 24pt 10pt}` +
        `@page{@top-right{${numberAt(number)}}}` +
        `body{margin:0;font-family:Arial,sans-serif;color:#000}table{border-collapse:collapse;width:100%}` +
        `td{padding:0}tr{break-inside:avoid}thead{display:table-header-group}` +
        `.np{break-before:page}td>div{position:relative;overflow:hidden}` +
        `td b,td i{position:absolute;font-weight:normal;white-space:pre;overflow:hidden}` +
        `${css.join('')}</style></head><body${template ? ` data-template="${escapeHtml(template)}"` : ''}>` +
        `<table><thead><tr><td>${draw('head', (item) => heading[item.content])}</td></tr></thead>` +
        `<tbody>${body}</tbody></table></body></html>`
      );
    },
  };
}
