import { round } from '@datacare/core';
import { textWidth as arialWidth } from '../documents/desktopPaper.js';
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
  kind: 'T' | 'F' | 'L' | 'V' | 'B';
  x: number;
  y: number;
  width: number;
  /** Of a rule down or a box; 0 = to the end of the band. */
  height: number;
  size: number;
  bold: boolean;
  align: string;
  /** The number format: decimals, `b` or `-` for what a zero prints, `,` for thousands; undefined for a text. */
  format?: string;
  colour: string;
  content: string;
  /** The end of a longer text is cut at the box, as the desktop does; `!` after the align. */
  cut?: boolean;
  /** A tag number or a HUID, always printed whole in its own box (G397); `~` after the align. */
  whole?: boolean;
}

function parseItem(text: string): Item {
  const [kind, x, y, width, ...rest] = text.split('|');
  const at = {
    kind: kind as Item['kind'],
    x: Number(x),
    y: Number(y),
    width: Number(width),
    height: 0,
  };
  const drawn = { size: 0, bold: false, align: 'l', content: '' };
  if (kind === 'V') return { ...at, ...drawn, width: 0, height: at.width, colour: rest[0]! };
  if (kind === 'B') return { ...at, ...drawn, height: Number(rest[0]), colour: rest[1]! };
  if (kind === 'L') return { ...at, ...drawn, colour: rest[0]! };
  const [size, bold, align, colour, ...content] = rest;
  const cut = align!.endsWith('!');
  const whole = align!.endsWith('~');
  const [side, format] = align!.replace(/[!~]$/, '').split(':');
  return {
    ...at,
    size: Number(size),
    bold: bold === 'b',
    align: side!,
    format,
    colour: colour!,
    content: content.join('|'),
    ...(cut ? { cut } : {}),
    ...(whole ? { whole } : {}),
  };
}

/** The smallest size a whole number prints at before it takes a second line of its box (G397). */
const WHOLE_MIN_PT = 6;
/** The room a whole number keeps before the next text of its line: 90 twips, 6 px (G397). */
const WHOLE_GAP_TWIPS = 90;

/** The width of a text in twips, near enough: Arial's capitals are about 0.7 of the font size wide, the rest 0.56. */
const textWidth = (text: string, item: Item): number =>
  [...text].reduce((sum, c) => sum + (/[A-Z&@]/.test(c) ? 14 : c === ' ' ? 5.6 : 11.2), 0) *
  item.size *
  (item.bold ? 1.05 : 1);

/**
 * The letters that fit in the box, whole ones only: `GLUR` for GLURD (V-G111-silver-hz-desk.png). Measured with Arial's own
 * widths, so the cut falls where the desktop's does (G398b, decided by the Mac, 1 Jan 2027).
 */
const cutAt = (text: string, item: Item): string => {
  const fits = (part: string) =>
    arialWidth(part, { sizePt: item.size, bold: item.bold }) * 15 <= item.width;
  let end = text.length;
  while (end > 1 && !fits(text.slice(0, end))) end -= 1;
  return text.slice(0, end);
};

const ALIGN: Record<string, string> = { l: 'left', r: 'right', c: 'center' };

/** Names of the heading fields, for a reader of the page. */
const HEADING: Record<string, string> = {
  '@company': ' data-section="company" data-testid="print-company"',
  '@address': ' data-section="address"',
  '@title': ' data-section="title" data-testid="print-title"',
};

/** The text of a field, undefined when it has none. */
export type Value = (item: Item) => string | undefined;

/** A number as the layout prints it; the thousands are groups of three, as on W1-gst3-print-desk.png (1,322,147.00). */
export function printed(value: number, format: string): string {
  const places = Number(format[0]);
  const n = round(value, places);
  if (n === 0 && format.includes('b')) return '';
  if (n === 0 && format.includes('-')) return '-';
  return format.includes(',')
    ? n.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places })
    : n.toFixed(places);
}

/** The values of a band by the names the form gives its fields; a number prints in the format of its field. */
export const fieldsOf =
  (values: Readonly<Record<string, unknown>>): Value =>
  (item) => {
    const v = values[item.content];
    if (v === null || v === undefined) return undefined;
    return typeof v === 'number' ? printed(v, item.format ?? '3') : String(v);
  };

export const headingOf = (company: { name: string; address: string }, title: string) => ({
  '@company': company.name,
  '@address': company.address,
  '@title': title,
});

/** One line of a half: its band, its values, and the names a reader finds it by. */
export interface HalfLine {
  band: string;
  value: Value;
  half: string;
  kind: string;
}

export interface CrystalPage {
  /**
   * One band as a line of the page, '' when the layout has no such band; `kind` names the line for a reader, `height` (twips)
   * makes it higher than its layout.
   */
  line(
    name: string,
    value: Value,
    options?: { kind?: string; newPage?: boolean; attrs?: string; height?: number },
  ): string;
  /**
   * A line of a page of two halves: a band of the left one beside a band of the right one, or only room of `height` twips.
   * The band `pair` of the layout has the rules down that pass them.
   */
  pair(left?: HalfLine, right?: HalfLine, height?: number): string;
  /** The height of a band, in twips. */
  heightOf(name: string): number;
  /**
   * The whole document; without a heading the caller draws the band `head` itself on each page. `frame`: the rules down
   * of the heading run to the foot of every page, where the band `foot` (the page footer) stands, as Crystal draws a line
   * of the page header that ends in the page footer.
   */
  html(input: {
    title: string;
    heading?: Record<string, string>;
    body: string;
    template?: string;
    frame?: boolean;
  }): string;
}

/** `columns` draws every field, an empty one too, with its name in data-col, so a reader finds the columns of a line. */
export function crystalPage(
  form: PrintForm,
  isNumber: (item: Item) => boolean = (item) => item.format !== undefined,
  columns = false,
): CrystalPage {
  const bands = new Map(
    Object.entries(form.bands).map(([name, [height, ...items]]) => [
      name,
      { height, items: items.map(parseItem) },
    ]),
  );
  // The outermost item decides the scale, so nothing is cut at the right edge of the paper.
  const extent = Math.max(
    ...[...bands.values()].flatMap((b) =>
      b.items.map((i) => (i.kind === 'V' ? i.x + 20 : i.x + i.width) / 20),
    ),
  );
  const scale = Math.min(1, ROOM[form.landscape ? 'landscape' : 'portrait'] / extent);
  const pt = (twips: number) => `${((twips / 20) * scale).toFixed(1)}pt`;

  const alignOf = (item: Item) => (item.align !== 'd' ? item.align : isNumber(item) ? 'r' : 'l');

  const grows = (item: Item): boolean =>
    alignOf(item) === 'r' && (isNumber(item) || (columns && item.kind === 'T'));

  // `@page` is the page number, which only the page's own margin box can count.
  const number = bands.get('head')?.items.find((i) => i.content === '@page');

  // One class per item keeps a year's report small.
  const css: string[] = [];
  for (const [name, band] of bands) {
    css.push(`.${name}{height:${pt(band.height)}}`);
    band.items.forEach((item, i) => {
      if (item.kind === 'L') {
        css.push(
          `.${name}>.i${i}{margin:${pt(item.y)} 0 0 ${pt(item.x)};width:${pt(item.width)};` +
            `border-top:.6pt solid #${item.colour || '000000'}}`,
        );
        return;
      }
      if (item.kind === 'V') {
        css.push(
          `.${name}>.i${i}{margin:${pt(item.y)} 0 ${item.height ? `0 ${pt(item.x)};height:${pt(item.height)}` : `-1pt ${pt(item.x)};align-self:stretch`};` +
            `border-left:.6pt solid #${item.colour || '000000'}}`,
        );
        return;
      }
      if (item.kind === 'B') {
        css.push(
          `.${name}>.i${i}{margin:${pt(item.y)} 0 0 ${pt(item.x)};width:${pt(item.width)};height:${pt(item.height)};` +
            `border:.6pt solid #000;box-sizing:border-box${item.colour ? `;background:#${item.colour}` : ''}}`,
        );
        return;
      }
      // A number stands by its right edge and may grow to the left, so no digit is ever cut; so does a heading of a list.
      const place = grows(item)
        ? `margin:${pt(item.y)} 0 0 -200pt;width:${(200 + parseFloat(pt(item.x + item.width))).toFixed(1)}pt;text-align:right`
        : `margin:${pt(item.y)} 0 0 ${pt(item.x)};width:${pt(item.width)};text-align:${ALIGN[alignOf(item)]}`;
      css.push(
        `.${name}>.i${i}{${place};font-size:${(item.size * scale).toFixed(1)}pt` +
          `${item.bold ? ';font-weight:bold' : ''}${item.colour ? `;color:#${item.colour}` : ''}}`,
      );
    });
  }

  /**
   * A text wider than its box runs on to the next item of its band, and prints smaller where that is not enough: the
   * desktop cuts the end of a mobile or a Gst number.
   */
  const wide = (band: { items: Item[] }, item: Item, text: string): string => {
    // A tag number or a HUID prints whole in its own box (WEB-CHANGE, decided by the Mac, 1 Jan 2027, G397): a cut one
    // would be the number of another tag, one that runs on covers the next column. Smaller letters, measured with
    // Arial's own widths, until it fits; below 6 pt, at 6 pt on a second line of the box.
    if (item.whole) {
      // Its own box, and 90 twips (6 px) short of the next text of its line, so the eye sees two values: AprPan's Tag No
      // box ends at L3000 and its Design starts at L2985 (decided by the Mac, 1 Jan 2027). A next text 90 twips or more
      // behind the box changes nothing; the other fields keep U399's 30.
      const next = Math.min(
        ...band.items
          .filter(
            (o) =>
              (o.kind === 'T' || o.kind === 'F') && o.x > item.x && Math.abs(o.y - item.y) < 120,
          )
          .map((o) => o.x - item.x - WHOLE_GAP_TWIPS),
      );
      const room = Math.min(item.width, next);
      const exact = arialWidth(text, { sizePt: item.size, bold: item.bold }) * 15;
      if (exact <= room) return '';
      const size = Math.floor(((item.size * room) / exact) * 10) / 10;
      return size >= WHOLE_MIN_PT
        ? ` style="font-size:${(size * scale).toFixed(1)}pt"`
        : ` style="font-size:${(WHOLE_MIN_PT * scale).toFixed(1)}pt;white-space:normal;overflow-wrap:anywhere;line-height:1"`;
    }
    const needs = textWidth(text, item);
    // Only a text that may be wider than its box is clipped: see the note at `html`.
    const clipped =
      needs > item.width && !grows(item) && !(columns && item.kind === 'T')
        ? ' style="overflow:clip"'
        : '';
    if (item.cut || item.align === 'c') return clipped;
    if (isNumber(item)) {
      if (!columns) return clipped;
      // A figure as wide as its box touches the one before it (Net wt and Lbr of In Out, U410): narrower letters keep a gap.
      const right = item.x + item.width;
      const before = Math.max(
        0,
        ...band.items
          .filter((o) => o.kind === 'F' && isNumber(o) && Math.abs(o.y - item.y) < 60)
          .map((o) => o.x + o.width)
          .filter((end) => end < right && end > item.x - 60),
      );
      const fits = before ? (right - before - 50) / needs : 1;
      return fits < 1
        ? ` style="transform:scaleX(${Math.max(0.5, fits).toFixed(2)});transform-origin:100% 50%"`
        : clipped;
    }
    // `Dr` or `Cr` in a box too small for it stands beside its figure at the height of the line (AcWithWtGold, U413).
    if (item.kind === 'F' && needs > item.width && text.length <= 2)
      return ' style="position:relative;left:2pt"';
    // A right-hand heading of a list wider than its box is in Arial Narrow on the desktop: letters of the same height,
    // 0.82 as wide (U409). textWidth guesses about an eighth too much, which is taken off here.
    if (columns && item.kind === 'T' && item.align === 'r') {
      const fits = (1.14 * item.width) / needs;
      return fits < 1
        ? ` style="transform:scaleX(${Math.min(0.82, fits).toFixed(2)});transform-origin:100% 50%"`
        : '';
    }
    // The declaration of a GST return is the one caption of more than a line.
    if (item.kind === 'T')
      return item.width > 5000 && needs > 1.5 * item.width
        ? ' style="white-space:normal"'
        : clipped;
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
    return ` style="width:${pt(room)};text-align:left;${room < 0.6 * needs ? 'overflow:clip;' : ''}font-size:${size.toFixed(1)}pt"`;
  };

  /** One band: `value` gives the text of a field, undefined when it has none. */
  const draw = (name: string, value: Value, height?: number): string => {
    const band = bands.get(name);
    if (!band) return '';
    const items = band.items.map((item, i) => {
      if (item.kind !== 'T' && item.kind !== 'F') return `<i class="i${i}"></i>`;
      const whole = item.kind === 'T' ? item.content : value(item);
      const text = item.cut && whole ? cutAt(whole, item) : whole;
      const field = item.kind === 'F' ? HEADING[item.content] : undefined;
      if (!text && !(columns && item.kind === 'F' && !HEADING[item.content])) return '';
      const col = columns && item.kind === 'F' && !field ? ` data-col="${item.content}"` : '';
      return `<b class="i${i}"${wide(band, item, text ?? '')}${field ?? ''}${col}>${escapeHtml(text ?? '')}</b>`;
    });
    const style = height ? ` style="height:${pt(height)}"` : '';
    return `<div class="${name}"${style}>${items.join('')}</div>`;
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
  /**
   * One fixed layer, which the printer repeats on every sheet: the rules down of the heading from where they start to the
   * rule of the page footer, and that footer at the foot of the page (in a cell, where a band's items are laid out). The
   * rules of the bands lie under them.
   */
  const frameOf = (): { layer: string; room: string } => {
    const foot = bands.get('foot');
    const high = foot?.height ?? 0;
    const downs = (bands.get('head')?.items ?? [])
      .filter((i) => i.kind === 'V' && i.height === 0)
      .map(
        (i) =>
          `<i style="left:${pt(i.x)};top:${pt(i.y)};bottom:${pt(high)};position:absolute;` +
          `border-left:.6pt solid #${i.colour || '000000'}"></i>`,
      );
    const footer = foot
      ? `<div style="position:absolute;left:0;right:0;bottom:0"><table><tbody><tr><td>${draw('foot', () => undefined)}</td></tr></tbody></table></div>`
      : '';
    return {
      layer: `<div data-frame="page" style="position:fixed;inset:0">${downs.join('')}${footer}</div>`,
      room: high ? `<tfoot><tr><td style="height:${pt(high)}"></td></tr></tfoot>` : '',
    };
  };
  return {
    heightOf: (name) => bands.get(name)?.height ?? 0,
    line(name, value, { kind, newPage = false, attrs = '', height } = {}) {
      const drawn = draw(name, value, height);
      if (!drawn) return '';
      const cls = newPage && begun ? ' class="np"' : '';
      begun = true;
      return `<tr${cls}${kind ? ` data-row="${kind}"` : ''}${attrs}><td>${drawn}</td></tr>`;
    },
    pair(left, right, height) {
      const halves = [left, right].filter((h) => h !== undefined);
      const high = height ?? Math.max(...halves.map((h) => bands.get(h.band)?.height ?? 0));
      const lines = halves.map((h) =>
        draw(h.band, h.value).replace(
          '<div ',
          `<div data-half="${escapeHtml(h.half)}" data-row="${escapeHtml(h.kind)}" `,
        ),
      );
      const rules = draw('pair', () => undefined, high).replace(/<\/div>$/, '');
      return `<tr><td>${rules}${lines.join('')}</div></td></tr>`;
    },
    /**
     * Every item lies in the one cell of its band's grid, moved by its margins. An absolute place, a transform or an
     * `overflow` on each, or on each band, would be a layer of its own, and Chromium walks every layer of the document
     * for every sheet: a year's Sales Report took two minutes.
     */
    html({ title, heading, body, template, frame }) {
      const page = frame ? frameOf() : { layer: '', room: '' };
      return (
        `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>` +
        `@page{size:A4${form.landscape ? ' landscape' : ''};margin:24pt 10pt 24pt 10pt}` +
        (heading ? `@page{@top-right{${numberAt(number)}}}` : '') +
        `body{margin:0;font-family:Arial,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}table{border-collapse:collapse;width:100%}` +
        `td{padding:0}tr{break-inside:avoid}thead{display:table-header-group}` +
        `.np{break-before:page}td div{display:grid;grid-template:100%/100%;place-items:start}` +
        `.pair>div{width:100%}td div>*{grid-area:1/1}td b,td i{font-weight:normal;white-space:pre}` +
        `${css.join('')}</style></head><body${template ? ` data-template="${escapeHtml(template)}"` : ''}>` +
        `${page.layer}<table${template ? ' data-testid="print-table"' : ''}>${
          heading
            ? `<thead><tr><td>${draw('head', (item) => heading[item.content])}</td></tr></thead>`
            : ''
        }` +
        `${page.room}<tbody>${body}</tbody></table></body></html>`
      );
    },
  };
}
