import { roundHalfEven } from '@datacare/core';
import {
  PAGE_HEIGHT_TWIPS,
  SUB_FIELD_TWIPS,
  SUB_LINE_TWIPS,
  TAG_LABEL_LAYOUTS,
  pt,
  type TagLabelLayout,
  type TagLabelObject,
} from './tagLabelLayouts.js';
import {
  BAR_INSET_DOTS,
  code39Dots,
  dotPx,
  fitFontSize,
  labelDpi,
  mmToTwips,
  nearestDot,
  paginate,
  shiftMm,
  textEm,
  twipsToPx,
  type LabelDpi,
} from './tagLabelFit.js';
import {
  LabelRollValidationError,
  labelRoll,
  placeOnRoll,
  type LabelRoll,
  type RollPlace,
} from './tagLabelRoll.js';
import { esc, tagLabelFile, tagLabelLines, type PrintableTag } from './tagPrint.js';

/** The printer of this device (web additions, desktop-adaptations.md "Label printer setup"). */
export interface LabelPrinterOptions {
  /** Millimetres to the right (negative: left) and down (negative: up). Default 0. */
  x?: unknown;
  y?: unknown;
  /** The printer's resolution: 203 (default) or 300. The bars and the QR land on its dots. */
  dpi?: unknown;
  /** The Test Label: a frame round the first label, then the settings and a 40 mm line in the next position. */
  test?: boolean;
  /** `roll`: every page is one label of `width` x `height` mm, printed on its first `printed` mm. Else the file's A4. */
  paper?: unknown;
  width?: unknown;
  height?: unknown;
  printed?: unknown;
}

/** The device's setup as a request carries it (query or body); the Test Label is asked for separately. */
export const labelPrinterOf = (from: any): LabelPrinterOptions => ({
  ...{ x: from?.x, y: from?.y, dpi: from?.dpi, paper: from?.paper },
  ...{ width: from?.width, height: from?.height, printed: from?.printed },
});

const QR_MODULES = 29; // 21 modules of a version 1 symbol and the 4-module quiet zone on each side
const n4 = (value: number): string => String(Number(value.toFixed(4)));

/** Where one object prints on one label: the Crystal box, and what the neighbours leave free of it. */
interface Placed {
  object: TagLabelObject;
  text: string;
  /** Twips from the box's left edge where the text starts when a neighbour's text reaches into the box. */
  indent: number;
  size: number;
}

/**
 * The text objects of one label. Crystal prints each at its place and size. Two files let boxes overlap, so with the
 * longest values the desktop prints one text over the next; the web keeps every place and size as long as the texts are
 * clear of each other, and otherwise starts the later text after the earlier one, or sets it smaller.
 */
function placeTexts(
  t: PrintableTag,
  objects: TagLabelObject[],
  subLines: string[],
  qrRight: number,
  scale = 1,
): Placed[] {
  const lines = tagLabelLines(t);
  const textOf: Partial<Record<TagLabelObject['field'], string>> = {
    tagNo: t.tagNo,
    gross: lines.gross,
    net: lines.net,
    less: lines.less,
    labour: lines.labour,
    krName: t.krName ?? '',
    shopName: t.shopName ?? '',
    grCode: t.grCode ?? '',
  };
  const sub = objects.find((o) => o.field === 'sub');
  const subBottom = sub ? sub.top + subLines.length * SUB_LINE_TWIPS * scale : 0;
  let tagEnd = 0;
  const placed: Placed[] = [];
  for (const object of objects) {
    const text = textOf[object.field];
    if (text === undefined || !object.size) continue;
    let width = object.width;
    if (
      sub &&
      subLines.length &&
      object.left < sub.left &&
      object.top + object.height > sub.top + 20 * scale &&
      object.top < subBottom
    )
      width = Math.min(width, sub.left - object.left - 10);
    let size = fitFontSize(text, object.size, Boolean(object.bold), width);
    let indent = 0;
    const clear =
      object.field === 'krName' ? tagEnd : object.field === 'shopName' && qrRight ? qrRight : 0;
    if (text && clear > object.left) {
      const printed = textEm(text, object.bold) * size * 20;
      const start = object.align === 'center' ? object.left + (width - printed) / 2 : object.left;
      if (start < clear) {
        indent = clear - object.left;
        size = fitFontSize(text, object.size, Boolean(object.bold), width - indent);
      }
    }
    if (object.field === 'tagNo') tagEnd = object.left + textEm(text, object.bold) * size * 20 + 20;
    placed.push({ object, text, indent, size });
  }
  return placed;
}

const box = (o: TagLabelObject): string =>
  `top:${pt(o.top)};left:${pt(o.left)};width:${pt(o.width)};height:${pt(o.height)}`;

/** On a roll nothing is cut: a text still too long at the smallest readable size is set narrower at that height. */
function whole(text: string, size: number, bold: boolean, room: number, roll: boolean): string {
  const width = textEm(text, bold) * size * 20;
  if (!roll || width <= room) return esc(text);
  return `<span class="narrow" style="transform:scaleX(${n4((room * 0.97) / width)})">${esc(text)}</span>`;
}

function textBox({ object: o, text, indent, size }: Placed, roll: boolean): string {
  const align = indent ? 'left' : (o.align ?? 'left');
  return (
    `<div class="o ${o.field}" style="${box(o)};font-size:${size}pt;font-weight:${o.bold ? 700 : 400};text-align:${align}` +
    `${indent ? `;padding-left:${pt(Number(indent.toFixed(1)))}` : ''}">${whole(text, size, Boolean(o.bold), o.width - indent, roll)}</div>`
  );
}

/**
 * An SVG canvas over an object's box whose corner is a whole CSS pixel of the page. A browser moves an SVG to whole CSS
 * pixels (two printer dots) before it draws it, which would undo the dot positions inside it.
 */
function canvas(at: { left: number; top: number }, o: TagLabelObject, content: string): string {
  const x = twipsToPx(at.left + o.left);
  const y = twipsToPx(at.top + o.top);
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const w = Math.ceil(twipsToPx(o.width)) + 2;
  const h = Math.ceil(twipsToPx(o.height)) + 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="dots" viewBox="${x0} ${y0} ${w} ${h}" width="${w}" height="${h}" ` +
    `style="left:${n4(x0 - x)}px;top:${n4(y0 - y)}px">${content}</svg>`
  );
}

/** `*TAG_NO*` as bars on the printer's dots, centred in the `{@TagNo}` box and as high as it. */
function barcodeBox(
  t: PrintableTag,
  o: TagLabelObject,
  at: { left: number; top: number },
  dpi: LabelDpi,
): string {
  const { bars, total } = code39Dots(t.tagNo, o.width, dpi);
  const dot = dotPx(dpi);
  const boxDots = (o.width * dpi) / 1440;
  const start = nearestDot(at.left + o.left + ((boxDots - total) / 2) * (1440 / dpi), dpi);
  const y = n4(twipsToPx(at.top + o.top));
  const h = n4(twipsToPx(o.height));
  const rects = bars
    .map(
      ([x, w]) =>
        `<rect x="${n4((start + x + BAR_INSET_DOTS) * dot)}" y="${y}" width="${n4((w - 2 * BAR_INSET_DOTS) * dot)}" height="${h}"/>`,
    )
    .join('');
  return `<div class="o barcode" style="${box(o)}">${canvas(at, o, rects)}<span class="bctext">${esc(tagLabelLines(t).barcodeText)}</span></div>`;
}

/** The QR square in twips: whole dots a module, as large as the picture's height allows. */
const qrSide = (o: TagLabelObject, dpi: LabelDpi): number =>
  (Math.floor((Math.min(o.width, o.height) * dpi) / 1440 / QR_MODULES) * QR_MODULES * 1440) / dpi;

function qrBox(
  t: PrintableTag,
  o: TagLabelObject,
  at: { left: number; top: number },
  dpi: LabelDpi,
): string {
  const side = qrSide(o, dpi);
  const px = (dots: number) => n4(dots * dotPx(dpi));
  const x = px(nearestDot(at.left + o.left + (o.width - side) / 2, dpi));
  const y = px(nearestDot(at.top + o.top + (o.height - side) / 2, dpi));
  const size = n4(twipsToPx(side));
  const picture = t.qrSvg
    ? `<div class="qr" data-qr="${esc(t.tagNo)}">${canvas(at, o, `<svg x="${x}" y="${y}" width="${size}" height="${size}">${t.qrSvg}</svg>`)}</div>`
    : '';
  return `<div class="o qr" style="${box(o)}">${picture}</div>`;
}

/**
 * The stone lines a label has room for. Every label is one Detail section high, however many stones the tag has (measured on
 * the live desktop, though the file says EnableCanGrow), so the next label still starts on its own sticker.
 */
function linesThatFit(place: TagLabelLayout, t: PrintableTag): string[] {
  const sub = place.objects.find((o) => o.field === 'sub');
  if (!sub) return [];
  return (t.subLines ?? []).slice(0, Math.floor((place.height - sub.top) / SUB_LINE_TWIPS));
}

function labelObjects(
  place: TagLabelLayout,
  t: PrintableTag,
  at: { left: number; top: number },
  dpi: LabelDpi,
  subLines: string[],
  scale = 1,
  roll = false,
): string {
  const objects = place.objects.filter(
    (o) =>
      !(
        (o.suppress === 'nwt' && !(Number(t.netWt) || 0)) ||
        (o.suppress === 'pcs' && !(Number(t.pcs) || 0)) ||
        (o.suppress === 'tag' && !t.tagNo)
      ),
  );
  const qr = objects.find((o) => o.field === 'qr');
  // The right edge of the symbol itself and one module: the shop name's box reaches over the QR picture.
  const qrRight =
    qr && t.qrSvg
      ? qr.left + qr.width / 2 + (qrSide(qr, dpi) / QR_MODULES) * (QR_MODULES / 2 - 4 + 1)
      : 0;
  const texts = new Map(
    placeTexts(t, objects, subLines, qrRight, scale).map((p) => [p.object, textBox(p, roll)]),
  );
  return objects
    .map((o) => {
      if (o.field === 'barcode') return barcodeBox(t, o, at, dpi);
      if (o.field === 'qr') return qrBox(t, o, at, dpi);
      if (o.field !== 'sub') return texts.get(o) ?? '';
      const step = SUB_LINE_TWIPS * scale;
      const room = SUB_FIELD_TWIPS * scale;
      const height = Math.max(o.height, subLines.length * step);
      const lines = subLines
        .map((line) => {
          const size = fitFontSize(line, 6 * scale, false, room);
          return `<div class="sl" style="height:${pt(step)}${size === 6 ? '' : `;font-size:${size}pt`}${roll ? `;line-height:${n4(7.5 * scale)}pt` : ''}">${whole(line, size, false, room, roll)}</div>`;
        })
        .join('');
      return `<div class="o sub" style="${box({ ...o, height })}">${lines}</div>`;
    })
    .join('');
}

/** The narrowest bar printed on a roll: 0.12 mm (one dot at 203 dpi, two at 300), about the least a hand scanner reads. */
const MIN_BAR_MM = 0.12;

/** The bar code with bars that can be scanned fits this many twips. */
function codeFits(tagNo: string, width: number, dpi: LabelDpi): boolean {
  const { total, narrow } = code39Dots(tagNo, width, dpi);
  return total <= Math.floor((width * dpi) / 1440) && (narrow * 25.4) / dpi >= MIN_BAR_MM;
}

/**
 * The layout with a code that can be read: in its own box, else in the whole half of the tag right of the fold. A label
 * too small for that is refused: without its code it is worth nothing.
 */
function withCode(t: PrintableTag, at: RollPlace, file: string, roll: LabelRoll, dpi: LabelDpi) {
  const objects = at.place.objects.map((o) => {
    if (o.field === 'qr' && qrSide(o, dpi) >= (2 * QR_MODULES * 1440) / dpi) return o;
    if (o.field === 'barcode' && codeFits(t.tagNo, o.width, dpi)) return o;
    if (o.field === 'barcode' && codeFits(t.tagNo, at.codeRoom.width, dpi))
      return { ...o, ...at.codeRoom };
    if (o.field !== 'barcode' && o.field !== 'qr') return o;
    throw new LabelRollValidationError(
      `The label (${roll.printed} x ${roll.height} mm printed) is too small for the code of tag ${t.tagNo} in ${file} at ${dpi} dpi. Choose a larger label${o.field === 'qr' ? '' : ' or the print file QrPrint10'}.`,
    );
  });
  return { ...at.place, objects };
}

/** The Test Label's edges on a roll. Only the corners: a line down the side would stand in the bar code's quiet zone. */
const CORNERS = ['top:0;left:0', 'top:0;right:0', 'bottom:0;left:0', 'bottom:0;right:0']
  .map((at) => {
    const sides = at.replaceAll(':0', '').split(';');
    return `<div class="corner" style="${at};${sides.map((side) => `border-${side}:0.5pt solid #000`).join(';')}"></div>`;
  })
  .join('');

/** The labels of a roll: one page a label, the page as large as the label. */
function rollPages(
  tags: Array<PrintableTag | null>,
  file: string,
  roll: LabelRoll,
  shift: { x: number; y: number },
  dpi: LabelDpi,
  test: boolean,
): string {
  const layout = TAG_LABEL_LAYOUTS[file]!;
  const pages = tags.map((t) => {
    if (!t) return '<div class="page"><div class="lbl blank" aria-hidden="true"></div></div>';
    const subLines = linesThatFit(layout, t);
    const at = placeOnRoll(file, layout, subLines.length, roll, shift);
    const place = withCode(t, at, file, roll, dpi);
    const { scale } = at;
    const [left, top] = [n2(at.left), n2(at.top)];
    return (
      `<div class="page"><div class="lbl" data-file="${esc(file)}" style="top:${pt(top)};left:${pt(left)}">` +
      `${labelObjects(place, t, { left, top }, dpi, subLines, scale, true)}</div>` +
      `${test ? CORNERS : ''}</div>`
    );
  });
  // The Test Label's second label: the settings, and a line to measure that a short label has room for.
  const line = roll.width >= 45 ? 40 : 15;
  if (test)
    pages.push(
      `<div class="page"><div class="o" style="top:3pt;left:4pt;font-size:5pt">${esc(file)} ${dpi} dpi, right ${shift.x.toFixed(1)}, down ${shift.y.toFixed(1)} mm</div>` +
        `<div class="scale" style="top:11pt;left:4pt;width:${line}mm"></div>` +
        `<div class="o" style="top:12pt;left:6pt;font-size:5pt">this line is ${line} mm</div></div>`,
    );
  return pages.join('');
}
const n2 = (value: number): number => Number(value.toFixed(2));

/** The Test Label's frame (the label's own edges) and the line of the next position: settings and a 40 mm scale. */
function testMarks(place: TagLabelLayout, layoutName: string, x: number, y: number, dpi: LabelDpi) {
  // A little right of the last object, so the frame stays out of the barcode's quiet zone.
  const right = Math.max(...place.objects.map((o) => o.left + o.width)) + 200;
  return {
    frame: `<div class="frame" style="width:${pt(right)};height:${pt(place.height)}"></div>`,
    note:
      `<div class="o" style="top:2pt;left:2pt;font-size:7pt">${esc(layoutName)} ${dpi} dpi</div>` +
      `<div class="o" style="top:11pt;left:2pt;font-size:7pt">right ${x.toFixed(1)} mm, down ${y.toFixed(1)} mm</div>` +
      `<div class="scale" style="top:21pt;left:2pt"></div>` +
      `<div class="o" style="top:22pt;left:4pt;font-size:6pt">this line is 40 mm</div>`,
  };
}

/**
 * Render a print-ready HTML sheet of jewellery tag labels in the layout of the chosen Crystal file (QrPrint10,
 * BarPrint10, BarPrint13, GhatTagPrnt; `tagLabelFile`). G29: every object sits at the Crystal file's position and
 * size, in its font size and weight (`TAG_LABEL_LAYOUTS`, from extraction_output/rpt_xml/<file>.xml), one label per
 * Detail section down an A4 page with the file's margins, and each object's suppress condition applies. None of the
 * files places the hallmark id or (with a non-zero width) the item code, so neither is printed.
 *
 * The sheet makes its own pages: the file's margins are space inside an A4 page whose browser margins are 0. So "Margins:
 * None" and "Default" in the print dialog give the same labels, and there is no room for the browser's date, title and
 * page number, which it would otherwise print on the labels' margins.
 *
 * A `null` in `tags` is a Lable Skip blank at that place; `labelSkip` puts that many first.
 */
export function renderTagLabels(
  tags: Array<PrintableTag | null>,
  labelSkip = 0,
  file?: string,
  printer: LabelPrinterOptions = {},
): string {
  const layout = tagLabelFile(file);
  const place = TAG_LABEL_LAYOUTS[layout.name] ?? TAG_LABEL_LAYOUTS.BarPrint10!;
  const dpi = labelDpi(printer.dpi);
  const [x, y] = [shiftMm(printer.x), shiftMm(printer.y)];
  const [mt, , mb, ml] = place.margins;
  // The adjustment moves the whole sheet; it cannot move past the paper's edge.
  const left = x ? Math.max(0, ml + mmToTwips(x)) : ml;
  const topEdge = y ? Math.max(0, mt + mmToTwips(y)) : mt;
  // Blank stickers before the first real label, so a part-used sheet can be reused. Eleven TR_* forms plus
  // UT_TAG_PRINT expose this as `nLableSkip`; the desktop stages placeholder rows with IT_CODE='00'
  // (TR_TAG_OPBL.cs:11485-11492). The count uses .NET banker's rounding, so 2.5 skips 2, not 3.
  const skip = Math.max(0, roundHalfEven(Number(labelSkip) || 0, 0));
  const labels = [...Array<null>(skip).fill(null), ...tags].map((t) => ({
    t,
    height: place.height,
  }));
  const count = tags.filter(Boolean).length;
  const roll = labelRoll(printer);
  if (roll) {
    const body = rollPages(
      labels.map(({ t }) => t),
      layout.name,
      roll,
      { x, y },
      dpi,
      Boolean(printer.test),
    );
    return sheetHtml(body, count, roll);
  }
  const marks = printer.test ? testMarks(place, layout.name, x, y, dpi) : null;
  const pages = paginate(labels, PAGE_HEIGHT_TWIPS - mt - mb)
    .map((page) => {
      let top = topEdge;
      const cells = page.map(({ t, height }) => {
        const at = { left, top };
        top += height;
        const style = `style="height:${pt(height)}"`;
        return t
          ? `<div class="lbl" data-file="${esc(layout.name)}" ${style}>${labelObjects(place, t, at, dpi, linesThatFit(place, t))}${marks?.frame ?? ''}</div>`
          : `<div class="lbl blank" aria-hidden="true" ${style}></div>`;
      });
      const note = marks
        ? `<div class="note" style="height:${pt(place.height)}">${marks.note}</div>`
        : '';
      return `<div class="page" style="padding:${pt(Number(topEdge.toFixed(2)))} 0 0 ${pt(Number(left.toFixed(2)))}">${cells.join('')}${note}</div>`;
    })
    .join('');
  return sheetHtml(pages, count, null);
}

/** The page box is a hair lower than the paper, as on A4, so no empty label follows a rounded-up page. */
const rollCss = (roll: LabelRoll): string =>
  `      .page{position:relative;width:${roll.width}mm;height:${n2(roll.height - 0.2)}mm}
      .page .lbl{position:absolute}
      .narrow{display:inline-block;transform-origin:0 50%}
      .corner{position:absolute;width:4mm;height:1.5mm}
`;

/** The document round the pages: A4, or a page of one label. */
function sheetHtml(pages: string, count: number, roll: LabelRoll | null): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tag Labels (${count})</title>
    <style>
      *{box-sizing:border-box;font-family:Arial,Helvetica,sans-serif}
      @page{size:${roll ? `${roll.width}mm ${roll.height}mm` : 'A4'};margin:0}
      body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .page{width:210mm;height:296mm;overflow:hidden;break-after:page}
      .page:last-child{break-after:auto}
      .lbl,.note{position:relative;break-inside:avoid}
      .o{position:absolute;overflow-x:clip;overflow-y:visible;white-space:nowrap;line-height:1.15}
      .o.barcode,.o.qr{overflow:visible}
      .dots{position:absolute;display:block;overflow:visible}
      .sl{font-size:6pt;line-height:7.5pt}
      .qr{width:100%;height:100%}
      .bctext{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
      .frame{position:absolute;top:0;left:0;border:0.5pt solid #000}
      .scale{position:absolute;width:40mm;height:4pt;border:solid #000;border-width:0.75pt 0.75pt 0}
${roll ? rollCss(roll) : ''}      @media screen{.page{background:#fff;outline:1px solid #ccc;margin-bottom:8px}.lbl{outline:1px dashed #bbb}}
      @media print{.noprint{display:none}}
    </style></head><body>
    <div class="noprint" style="margin-bottom:8px"><button onclick="window.print()">Print</button> ${count} label(s)</div>
    <div class="sheet">${pages || '<i>no tags</i>'}</div>
    </body></html>`;
}

/** The tag the Test Label prints: the longest usual values, so the whole label area is used. */
export const TEST_TAG: PrintableTag = {
  tagNo: 'TEST00001',
  itCode: '',
  designNo: null,
  tblCode: null,
  netWt: 987.654,
  grossWt: 999.999,
  touch: 0,
  mrp: 0,
  rate: 0,
  hmId: null,
  pcs: 1,
  lbrRate: 1250,
  krName: 'K0001',
  grCode: 'GO',
  subLines: ['STONE / 1,250', 'DIAMD / 9,999'],
};
