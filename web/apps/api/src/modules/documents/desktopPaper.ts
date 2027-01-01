import { round } from '@datacare/core';
import { escapeHtml as esc } from '../reports/render.js';
import type { DocMeta, DocParty } from './docChrome.js';

/**
 * G394 (decided by the Mac, 1 Jan 2027): "the desktop's paper". The web bills already carry their figures, rules and
 * tests; what differed from the desktop was the paper. This is one shared framed page in HTML and CSS, into which the
 * existing content goes. It is no formula engine and no renderer of the xml: the caller keeps its own rows and
 * figures and hands them in as HTML.
 *
 * - A sheet is an A4 page (`@page{size:A4;margin:0}`); the page of the layout sits on it at the xml's margins and
 *   size (`PrintOptions PageContentWidth/Height`, `PageMargins`), so a half-page layout (TagCanBill, OrderCancelVch)
 *   leaves the lower half blank as the desktop prints it.
 * - The frame is closed (a 30-twip line, 2 px), square or rounded; the head goes at its top on every sheet.
 * - The item box fills the page between the head and the foot (flex, `min-height`): the grey head row (Silver),
 *   column rules from the head row down to the totals band, the totals band at the foot of the last sheet only.
 *   Rows are split over sheets as Crystal places them: `perSheet` rows on a sheet, at most `onLastSheet` on the last
 *   one where the totals band takes its room (a group footer printed at the bottom of the page).
 * - The colours are the xml's: Black lines, Silver head row and band, Navy, Blue and Maroon pieces (`.dp-navy`,
 *   `.dp-blue`, `.dp-maroon`). The sheet carries `print-color-adjust:exact`: a browser leaves backgrounds out when it
 *   prints unless the clerk ticks 'Background graphics', and the Silver head row would come out white (the Mac's
 *   first mend, 1 Jan 2027).
 * - A field the xml lets grow (`EnableCanGrow`, e.g. TagCanBill's `{@ItemName}`) wraps in a cell of class `w`; the
 *   split counts the places its lines take (`textLines`, `PaperItems.places`), so a two-line name takes two of the
 *   sheet's places (the Mac's second mend).
 *
 * A bill takes it by one switch, `docShell({ paper: 'desktop' })`; no bill is switched but the two faults that print
 * through it directly, TagCanBill and OrderCancelVch (G394).
 */

/** A caption with its colon once: the purchase and credit-note bills already end theirs with ' :'. */
const colon = (caption: string): string =>
  caption.trim().endsWith(':') ? caption.trim() : `${caption.trim()} :`;

/** Twips to CSS px at 96 dpi (1440 twips an inch, 15 to the px). */
export const twipsPx = (twips: number): number => round(twips / 15, 2);
const px = (twips: number): string => `${twipsPx(twips)}px`;

/** The page of a layout on its A4 sheet, in twips (`PrintOptions` and `PageMargins` of the xml). */
export interface PaperGeometry {
  widthTw: number;
  heightTw: number;
  topTw: number;
  leftTw: number;
}

/** SalesBillA4Gst.xml:6-7 (PageContentWidth 11510, PageContentHeight 16499, margins 170 / 227): a full A4 bill. */
export const A4_BILL_GEOMETRY: PaperGeometry = {
  widthTw: 11510,
  heightTw: 16499,
  topTw: 170,
  leftTw: 227,
};

/** The xml's colours (Crystal's named colours). */
export const PAPER_COLOURS = {
  line: '#000000',
  silver: '#c0c0c0',
  gray: '#808080',
  navy: '#000080',
  blue: '#0000ff',
  maroon: '#800000',
} as const;

export const PAPER_CSS = `
  @page{size:A4;margin:0}
  *{box-sizing:border-box}
  body{margin:0;background:#e6e6e6;color:#000;font:9pt Arial,sans-serif}
  .dp-sheet{width:210mm;min-height:297mm;margin:12px auto;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25);overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .dp-page{display:flex;flex-direction:column}
  .dp-above{position:relative;text-align:center}
  .dp-title{font:bold 14pt Tahoma,Arial,sans-serif}
  .dp-pg{position:absolute;right:0;top:0;font:bold 10pt Arial,sans-serif}
  .dp-frame{flex:1 1 auto;display:flex;flex-direction:column;border:2px solid ${PAPER_COLOURS.line}}
  .dp-frame.dp-round{border-radius:10px}
  .dp-boxes{display:flex;border-bottom:1px solid ${PAPER_COLOURS.line}}
  .dp-boxes>div{flex:1 1 0;padding:4px 8px}.dp-boxes>div+div{border-left:1px solid ${PAPER_COLOURS.line}}
  .dp-band{background:${PAPER_COLOURS.silver};border-bottom:2px solid ${PAPER_COLOURS.line};text-align:center;font:bold 14pt Tahoma,Arial,sans-serif;padding:2px}
  .dp-grid{display:grid;grid-template-columns:max-content 1fr;border-bottom:1px solid ${PAPER_COLOURS.line}}
  .dp-grid>div{padding:2px 6px;border-bottom:1px solid ${PAPER_COLOURS.line}}.dp-grid>.k{text-align:right;border-right:1px solid ${PAPER_COLOURS.line}}
  .dp-items{flex:1 1 auto;display:flex;flex-direction:column}
  .dp-items>table{flex:1 1 auto;width:100%;height:100%;border-collapse:collapse;table-layout:fixed}
  .dp-items th{background:${PAPER_COLOURS.silver};border-bottom:2px solid ${PAPER_COLOURS.line};font-weight:bold;padding:0 4px}
  .dp-items th+th,.dp-items td+td{border-left:1px solid ${PAPER_COLOURS.line}}
  .dp-items td{padding:0 4px;vertical-align:top;white-space:nowrap;overflow:hidden}
  .dp-items td.w{white-space:normal;overflow:visible;overflow-wrap:anywhere}
  .dp-items thead tr{height:var(--dp-head,auto)}.dp-items tbody tr{height:var(--dp-row,1px)}.dp-items tfoot tr{height:var(--dp-tot,auto)}
  .dp-items tbody tr.dp-fill{height:auto}
  .dp-items tfoot td{border-top:2px solid ${PAPER_COLOURS.line};font-weight:bold;vertical-align:middle}
  .dp-items .r{text-align:right}.dp-items .c{text-align:center}.dp-items .l{text-align:left}
  .dp-foot{border-top:1px solid ${PAPER_COLOURS.line}}
  .dp-navy{color:${PAPER_COLOURS.navy}}.dp-blue{color:${PAPER_COLOURS.blue}}.dp-maroon{color:${PAPER_COLOURS.maroon}}
  .dp-terms{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid ${PAPER_COLOURS.line}}
  .dp-terms>div{padding:4px 6px;min-height:22px}.dp-terms>div:nth-child(even){border-left:1px solid ${PAPER_COLOURS.line}}
  .dp-terms>.dp-sign{border-top:1px solid ${PAPER_COLOURS.line};text-align:center;font-weight:bold}
  .noprint{max-width:210mm;margin:8px auto 0}
  @media print{body{background:#fff}.dp-sheet{margin:0;box-shadow:none;break-after:page}.dp-sheet:last-child{break-after:auto}.noprint{display:none!important}}
`;

/** One column of the item box: its head, its width in twips (the xml's rules) and its alignment. */
export interface PaperColumn {
  head: string;
  widthTw?: number;
  align?: 'l' | 'c' | 'r';
}

/** The item box: the caller's own rows (`<tr>…</tr>`, with its own figures), split over sheets. */
export interface PaperItems {
  /** The columns, for the colgroup and the grey head row. */
  cols?: PaperColumn[];
  /** Or the head row as the caller already prints it (`<tr><th>…</th></tr>`). */
  headRow?: string;
  rows: string[];
  /** The places each row takes (its lines, e.g. a wrapped name or a HUID line under it); 1 each when left out. */
  places?: number[];
  /** The totals band (`<tr>…</tr>`), on the last sheet only. */
  totals?: string;
  /** Height of the head row, of a line and of the totals band, in twips. */
  headTw?: number;
  rowTw?: number;
  totalsTw?: number;
  /** Lines on a sheet, and at most on the last sheet (where the totals band takes its room). */
  perSheet: number;
  onLastSheet?: number;
}

/** What goes on one sheet: above the frame, in the frame (head, items or body, foot) and under it. */
export interface PaperSheet {
  above?: string;
  head?: string;
  items?: string;
  body?: string;
  foot?: string;
  after?: string;
  /** Extra attributes of the sheet (e.g. a data marker). */
  attrs?: string;
}

/**
 * Split rows over sheets by the places they take (`places`, 1 a row when left out): `perSheet` places a sheet while
 * more than `onLastSheet` places remain; a row of more places than a sheet holds goes alone; always one sheet at least.
 */
export function paperPages<T>(
  rows: T[],
  perSheet: number,
  onLastSheet = perSheet,
  places?: number[],
): T[][] {
  const per = Math.max(1, perSheet);
  const last = Math.max(0, Math.min(onLastSheet, per));
  const size = rows.map((_, i) => Math.max(1, places?.[i] ?? 1));
  const pages: T[][] = [];
  let at = 0;
  let left = size.reduce((sum, n) => sum + n, 0);
  while (left > last) {
    let used = 0;
    const start = at;
    while (at < rows.length && (at === start || used + size[at]! <= per)) used += size[at++]!;
    pages.push(rows.slice(start, at));
    left -= used;
  }
  pages.push(rows.slice(at));
  return pages;
}

/**
 * Arial's advance widths (1/1000 em) of the printable ASCII letters, space to tilde: regular and bold (the AFM widths of
 * Helvetica, with which Arial and Liberation Sans agree). A letter outside them counts as a wide one.
 */
const ARIAL = {
  regular:
    '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584',
  bold: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584',
};
const ARIAL_WIDTHS = {
  regular: ARIAL.regular.split(' ').map(Number),
  bold: ARIAL.bold.split(' ').map(Number),
};

/** The width of a text in px, in Arial of `sizePt` points (96 dpi). */
export function textWidth(value: string, opts: { sizePt: number; bold?: boolean }): number {
  const widths = opts.bold ? ARIAL_WIDTHS.bold : ARIAL_WIDTHS.regular;
  const em = (opts.sizePt * 96) / 72;
  let sum = 0;
  for (const ch of value) sum += widths[(ch.codePointAt(0) ?? 0) - 32] ?? 1000;
  return (sum * em) / 1000;
}

/**
 * The lines a text takes wrapped in `widthPx`, as the browser breaks it (`overflow-wrap:anywhere`): whole words while
 * they fit, a word too long for a line broken between its letters. Arial's widths are the browser's own (Arial, or
 * Liberation Sans where Arial is missing), so the count is the browser's to the pixel.
 */
export function textLines(
  value: string,
  widthPx: number,
  opts: { sizePt: number; bold?: boolean },
): number {
  const room = widthPx + 0.01;
  const space = textWidth(' ', opts);
  let lines = 1;
  let used = 0;
  for (const word of value.trim().split(/\s+/).filter(Boolean)) {
    const w = textWidth(word, opts);
    if (used && used + space + w <= room) {
      used += space + w;
      continue;
    }
    if (used) lines += 1;
    used = 0;
    if (w <= room) {
      used = w;
      continue;
    }
    for (const ch of word) {
      const c = textWidth(ch, opts);
      if (used && used + c > room) {
        lines += 1;
        used = 0;
      }
      used += c;
    }
  }
  return lines;
}

/** The item box of one sheet: grey head row, its lines, a filler row the rules run through, the totals if last. */
export function paperItemBox(items: PaperItems, rows: string[], last: boolean): string {
  const cols = items.cols ?? [];
  const count = cols.length || (items.headRow?.match(/<th\b/g) ?? []).length || 1;
  const colgroup = cols.some((c) => c.widthTw)
    ? `<colgroup>${cols.map((c) => `<col${c.widthTw ? ` style="width:${px(c.widthTw)}"` : ''}>`).join('')}</colgroup>`
    : '';
  const headRow =
    items.headRow ??
    `<tr>${cols.map((c) => `<th class="${c.align ?? 'l'}">${c.head}</th>`).join('')}</tr>`;
  const fill = `<tr class="dp-fill">${'<td></td>'.repeat(count)}</tr>`;
  const totals = last && items.totals ? `<tfoot>${items.totals}</tfoot>` : '';
  // The heights of the head row, a line and the totals band, as custom properties the paper's CSS reads.
  const sizes = [
    items.headTw && `--dp-head:${px(items.headTw)}`,
    items.rowTw && `--dp-row:${px(items.rowTw)}`,
    items.totalsTw && `--dp-tot:${px(items.totalsTw)}`,
  ].filter(Boolean);
  return (
    `<div class="dp-items"><table${sizes.length ? ` style="${sizes.join(';')}"` : ''}>${colgroup}<thead>${headRow}</thead>` +
    `<tbody>${rows.join('')}${fill}</tbody>${totals}</table></div>`
  );
}

/** The whole document: one A4 sheet per page, the layout's page placed at its margins. */
export function paperDocument(opts: {
  title: string;
  geometry: PaperGeometry;
  sheets: PaperSheet[];
  rounded?: boolean;
  css?: string;
  /** The screen's Print button (docShell's bills have one). */
  printButton?: boolean;
}): string {
  const g = opts.geometry;
  const sheets = opts.sheets
    .map(
      (s) =>
        `<div class="dp-sheet"${s.attrs ? ` ${s.attrs}` : ''} style="padding:${px(g.topTw)} 0 0 ${px(g.leftTw)}">` +
        `<div class="dp-page" style="width:${px(g.widthTw)};min-height:${px(g.heightTw)}">` +
        (s.above ?? '') +
        `<div class="dp-frame${opts.rounded ? ' dp-round' : ''}">${s.head ?? ''}${s.items ?? ''}${s.body ?? ''}${s.foot ?? ''}</div>` +
        (s.after ?? '') +
        `</div></div>`,
    )
    .join('');
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(opts.title)}</title>` +
    `<style>${PAPER_CSS}${opts.css ?? ''}</style></head><body data-paper="desktop">` +
    (opts.printButton
      ? `<div class="noprint"><button onclick="window.print()">🖨 Print</button></div>`
      : '') +
    `${sheets}</body></html>`
  );
}

/** A paged bill: the same head on every sheet, the item box split over sheets, the totals on the last sheet only. */
export function desktopPaper(opts: {
  title: string;
  geometry: PaperGeometry;
  rounded?: boolean;
  css?: string;
  printButton?: boolean;
  /** Above the frame on every sheet (page number given as 1-based, with the count). */
  above?: (page: number, pages: number) => string;
  head: string;
  items: PaperItems;
  /** In the frame under the items: on every sheet, and on the last sheet only. */
  foot?: string;
  lastFoot?: string;
  /** Under the frame on every sheet. */
  after?: string;
}): string {
  const pages = paperPages(
    opts.items.rows,
    opts.items.perSheet,
    opts.items.onLastSheet,
    opts.items.places,
  );
  return paperDocument({
    title: opts.title,
    geometry: opts.geometry,
    rounded: opts.rounded,
    css: opts.css,
    printButton: opts.printButton,
    sheets: pages.map((rows, i) => {
      const last = i === pages.length - 1;
      return {
        attrs: `data-sheet="${i + 1}"`,
        above: opts.above?.(i + 1, pages.length),
        head: opts.head,
        items: paperItemBox(opts.items, rows, last),
        foot: (last ? (opts.lastFoot ?? '') : '') + (opts.foot ?? ''),
        after: opts.after,
      };
    }),
  });
}

/** Three head boxes side by side (left, centre, right), each its own HTML. */
export const paperHeadBoxes = (left: string, centre: string, right: string): string =>
  `<div class="dp-boxes dp-head3"><div class="dp-hl">${left}</div><div class="dp-hc" style="flex:2 1 0;text-align:center">${centre}</div><div class="dp-hr">${right}</div></div>`;

/** The title on a grey band (Silver). */
export const paperBand = (title: string): string => `<div class="dp-band">${esc(title)}</div>`;

/** A label / value grid: right-aligned labels, a rule under each pair. */
export const paperGrid = (pairs: Array<[string, string]>): string =>
  pairs.length
    ? `<div class="dp-grid">${pairs.map(([k, v]) => `<div class="k">${esc(k)}</div><div>${esc(v)}</div>`).join('')}</div>`
    : '';

/** Terms / Certified / For boxes with the two signature boxes under them (SalesBillA4Gst PageFooter Section2). */
export const paperTermsBoxes = (
  forName: string,
  left = 'Party signatory',
  right = 'Authorised signatory',
): string =>
  `<div class="dp-terms"><div><b>Terms &amp; conditions :</b></div>` +
  `<div style="text-align:center">Certified that the particulars given above are true and correct` +
  `<div style="margin:10px 0 34px;font-weight:bold">For : ${esc(forName)}</div></div>` +
  `<div class="dp-sign">${esc(left)}</div><div class="dp-sign">${esc(right)}</div></div>`;

/**
 * `docShell({ paper: 'desktop' })`: the same content as the web's shell, on the desktop's paper. The company block
 * goes into the centre of the three head boxes (the voucher number at the left, the copy and the page at the right),
 * the title onto the grey band, the meta and the party into the label / value grid, the body's `table.items` into the
 * item box (split over sheets, its totals on the last), and the rest of the body (HSN summary, totals, words) and
 * the footer at the foot of the last sheet. No bill is switched (G394): each waits for the owner's word.
 */
export function desktopShell(opts: {
  title: string;
  copy?: string;
  company?: any;
  head?: string[];
  fallbackName?: string;
  billTo?: DocParty;
  shipTo?: DocParty;
  meta?: DocMeta[];
  body: string;
  footer?: string;
  perSheet?: number;
  onLastSheet?: number;
}): string {
  const c = opts.company ?? {};
  const address = [c.CO_ADD1, c.CO_ADD2, c.CO_ADD3, [c.CO_CITY, c.CO_PIN].filter(Boolean).join(' ')]
    .filter(Boolean)
    .map((line) => String(line));
  const lines = opts.head ?? [...address, ...(c.CO_GST_NO ? [`GSTIN : ${c.CO_GST_NO}`] : [])];
  const centre =
    `<div style="font:bold 14pt Verdana,Arial,sans-serif">${esc(c.CO_NAME ?? opts.fallbackName ?? 'COMPANY')}</div>` +
    lines.map((l) => `<div>${esc(l)}</div>`).join('');
  const meta = opts.meta ?? [];
  const left = `<div style="font-weight:bold;text-align:center;margin-top:24px">${esc(meta[0]?.v ?? '')}</div>`;
  const party = (p?: DocParty): Array<[string, string]> =>
    p
      ? [
          ['Name :', p.name ?? ''],
          ...(p.addr ?? [])
            .filter(Boolean)
            .map((l, i): [string, string] => [i ? '' : 'Address :', l]),
          ...(p.extra ?? []).filter(Boolean).map((l): [string, string] => ['', l]),
          ['GSTIN :', [p.gstin, p.state && `State : ${p.state}`].filter(Boolean).join('    ')],
        ]
      : [];
  const receiver = opts.billTo
    ? `<div style="padding:2px 6px;font-weight:bold;border-bottom:1px solid #000">${esc(colon(opts.billTo.cap))}</div>${paperGrid(party(opts.billTo))}`
    : '';
  const shipTo = opts.shipTo
    ? `<div style="padding:2px 6px;font-weight:bold;border-bottom:1px solid #000">${esc(colon(opts.shipTo.cap))}</div>${paperGrid(party(opts.shipTo))}`
    : '';
  const table = /<table class="items">([\s\S]*?)<\/table>/.exec(opts.body);
  const rest = table ? opts.body.replace(table[0], '') : opts.body;
  const inner = table?.[1] ?? '';
  const headRow = /<thead>([\s\S]*?)<\/thead>/.exec(inner)?.[1]?.trim() ?? '';
  const tbody = /<tbody>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? '';
  const rows = tbody.match(/<tr\b[\s\S]*?<\/tr>/g) ?? [];
  const totals = /<tfoot>([\s\S]*?)<\/tfoot>/.exec(inner)?.[1]?.trim();
  const geometry = A4_BILL_GEOMETRY;
  return desktopPaper({
    title: opts.title,
    geometry,
    printButton: true,
    css: `.dp-lower{display:flex;gap:0;border-top:1px solid #000}.dp-lower .hsn,.dp-lower .tot{flex:1;padding:4px}
      .dp-lower table{width:100%;border-collapse:collapse}.dp-lower td,.dp-lower th{padding:1px 4px}.dp-lower td.r{text-align:right}
      .dp-lower tr.grand td{font-weight:bold;color:${PAPER_COLOURS.navy}}.words{padding:2px 6px;color:${PAPER_COLOURS.navy};font-weight:bold}
      .hu{display:block;font-size:8pt;color:${PAPER_COLOURS.gray}}.dp-footweb .foot{display:flex;justify-content:space-between;padding:4px 6px;border-top:1px solid #000}`,
    above: () => '',
    head:
      paperHeadBoxes(
        left,
        centre,
        `<div style="text-align:right;font-weight:bold" class="dp-pgno"></div><div style="font-weight:bold;text-align:center;margin-top:18px">${esc(opts.copy ?? '')}</div>`,
      ) +
      paperBand(opts.title) +
      paperGrid(meta.map((m): [string, string] => [colon(m.k), m.v])) +
      receiver +
      shipTo,
    items: {
      headRow,
      rows,
      // A line under the name (HUID, design, remark: `.hu`) takes a place of its own.
      places: rows.map((row) => 1 + (row.match(/class="hu"/g) ?? []).length),
      totals,
      perSheet: opts.perSheet ?? 24,
      onLastSheet: opts.onLastSheet ?? 14,
    },
    lastFoot: rest.trim()
      ? `<div class="dp-lowerwrap">${rest.replace('<div class="lower">', '<div class="lower dp-lower">')}</div>`
      : '',
    foot: opts.footer ? `<div class="dp-footweb dp-foot">${opts.footer}</div>` : '',
  });
}
