import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFiumLibrary } from '@hyzyla/pdfium';
import { chromium, type Browser, type Page } from 'playwright';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tagQrSvg } from '../src/modules/integrations/barcode.js';
import { TAG_LABEL_LAYOUTS } from '../src/modules/stock/tagLabelLayouts.js';
import { TEST_TAG, type LabelPrinterOptions } from '../src/modules/stock/tagLabelSheet.js';
import { renderTagLabels, type PrintableTag } from '../src/modules/stock/tagPrint.js';

/**
 * G29 (WP-P5): what can be proven about the tag labels without a label printer. The sheet is printed to PDF by Chromium as
 * the browser prints it, the PDF is turned into the black and white dots of a 203 or 300 dpi label printer, and a real
 * decoder (ZXing) reads the barcode or QR back from those dots.
 *
 * Two print paths are modelled, because a driver may do either: PDFium's own (a dot is black when the shape touches it) and
 * centre sampling (a dot is black when the shape covers its centre).
 */
const FILES = ['BarPrint10', 'GhatTagPrnt', 'BarPrint13', 'QrPrint10'] as const;
/** Page content height / Detail height of each file (`PageContentHeight` 9,596, 9,970 for BarPrint13). */
const PER_PAGE = { BarPrint10: 12, GhatTagPrnt: 12, BarPrint13: 15, QrPrint10: 9 };
const DPIS = [203, 300] as const;
type Path = 'touch' | 'centre';

let browser: Browser;
let page: Page;
let pdfium: PDFiumLibrary;

beforeAll(async () => {
  const wasm = readFileSync(
    createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'),
  );
  prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(wasm).buffer },
  });
  browser = await chromium.launch();
  page = await browser.newPage();
  pdfium = await PDFiumLibrary.init();
}, 60_000);
afterAll(async () => {
  pdfium?.destroy();
  await browser?.close();
});

/** Tag numbers as the shops have them: 8 characters at location 00, 9 at location 01, and the wide letters W and M. */
const TAG_NOS = ['ORG00014', 'ORG100034', 'WMG987650', 'TP0001', 'RNG123456', 'MWM888888'];
async function longest(count: number, tagNos = TAG_NOS): Promise<PrintableTag[]> {
  const tags: PrintableTag[] = [];
  for (let i = 0; i < count; i += 1) {
    const tagNo = tagNos[i % tagNos.length]!;
    tags.push({
      ...TEST_TAG,
      tagNo,
      grossWt: 9999.999,
      netWt: 9888.888,
      mrp: 1234567,
      // KR_NAME is 5 characters, BAR_IDTL.IT_CODE 5, CO_NAME up to 50.
      krName: 'KWMW9',
      shopName: 'SHREE MAHALAXMI JEWELLERS',
      grCode: 'WMG',
      subLines: ['WMWMW / 99,999', 'DIAMD / 12,345'],
      qrSvg: await tagQrSvg(tagNo),
    });
  }
  return tags;
}

async function pdfOf(html: string, options: Parameters<Page['pdf']>[0] = {}): Promise<Buffer> {
  await page.setContent(html);
  return page.pdf({ preferCSSPageSize: true, ...options });
}

interface Bitmap {
  width: number;
  height: number;
  black: Uint8Array;
}
/** The pages of a PDF as printer dots. */
async function dotsOf(pdf: Buffer, dpi: number, path: Path = 'touch'): Promise<Bitmap[]> {
  const doc = await pdfium.loadDocument(pdf);
  try {
    const pages: Bitmap[] = [];
    // Centre sampling reads the middle of every dot from a picture 5 times as fine.
    const fine = path === 'centre' ? 5 : 1;
    for (const p of doc.pages()) {
      const image = await p.render({
        // The page in whole dots, as a driver gives it (the library's own scale cuts the page to whole points first).
        width: Math.round((p.getOriginalSize().originalWidth * dpi) / 72) * fine,
        height: Math.round((p.getOriginalSize().originalHeight * dpi) / 72) * fine,
        render: async ({ data }: { data: Uint8Array }) => data,
      });
      const width = Math.floor(image.width / fine);
      const height = Math.floor(image.height / fine);
      const black = new Uint8Array(width * height);
      const middle = (fine - 1) / 2;
      for (let y = 0; y < height; y += 1)
        for (let x = 0; x < width; x += 1)
          black[y * width + x] =
            image.data[((y * fine + middle) * image.width + x * fine + middle) * 4]! < 128 ? 1 : 0;
      pages.push({ width, height, black });
    }
    return pages;
  } finally {
    doc.destroy();
  }
}

/** The edges of the black dots, in twips from the page's top left corner; null for a blank page. */
function inkOf({ width, height, black }: Bitmap, dpi: number) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (black[y * width + x]) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  const twips = 1440 / dpi;
  return right < 0
    ? null
    : { left: left * twips, top: top * twips, right: right * twips, bottom: bottom * twips };
}

/** Read the code in one label of the page, from the printer's dots alone. */
async function decode(
  bitmap: Bitmap,
  dpi: number,
  file: string,
  index: number,
  shift = { x: 0, y: 0 },
): Promise<string> {
  const place = TAG_LABEL_LAYOUTS[file]!;
  const code = place.objects.find((o) => o.field === 'barcode' || o.field === 'qr')!;
  const dot = (twips: number) => Math.round((twips * dpi) / 1440);
  const x0 = dot(place.margins[3] + code.left + (shift.x * 1440) / 25.4 - 60);
  const y0 = dot(place.margins[0] + index * place.height + code.top + (shift.y * 1440) / 25.4 - 30);
  const width = dot(code.width + 120);
  const height = dot(code.height + 60);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (bitmap.black[(y0 + y) * bitmap.width + x0 + x])
        data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  const found = await readBarcodes({ data, width, height, colorSpace: 'srgb' } as never, {
    formats: [code.field === 'qr' ? 'QRCode' : 'Code39'],
    tryHarder: true,
  });
  return found[0]?.text ?? '';
}

describe('G29 the printed page of each label file', () => {
  for (const file of FILES)
    it(`${file}: A4, ${PER_PAGE[file]} labels a page, no blank page at the end`, async () => {
      const full = PER_PAGE[file];
      for (const [count, pages] of [
        [1, 1],
        [full, 1],
        [full + 1, 2],
      ] as const) {
        const pdf = await pdfOf(renderTagLabels(await longest(count), 0, file));
        const doc = await pdfium.loadDocument(pdf);
        const sizes = [...doc.pages()].map((p) => p.getOriginalSize());
        doc.destroy();
        expect(sizes).toHaveLength(pages);
        for (const size of sizes) {
          // A4 is 595.28 x 841.89 pt; Chromium rounds a page to whole points or device pixels.
          expect(Math.abs(size.originalWidth - 595.28)).toBeLessThan(0.75);
          expect(Math.abs(size.originalHeight - 841.89)).toBeLessThan(0.75);
        }
        const place = TAG_LABEL_LAYOUTS[file]!;
        const right = Math.max(...place.objects.map((o) => o.left + o.width));
        const bitmaps = await dotsOf(pdf, 203);
        bitmaps.forEach((bitmap, i) => {
          const labels = i < pages - 1 ? full : count - (pages - 1) * full;
          const ink = inkOf(bitmap, 203)!;
          expect(ink, `${file} page ${i + 1} is not blank`).not.toBeNull();
          // Nothing prints outside the labels: the file's margins stay empty (a dot is 7 twips).
          expect(ink.left).toBeGreaterThanOrEqual(place.margins[3] - 8);
          expect(ink.right).toBeLessThanOrEqual(place.margins[3] + right + 8);
          expect(ink.top).toBeGreaterThanOrEqual(place.margins[0] - 8);
          expect(ink.bottom).toBeLessThanOrEqual(place.margins[0] + labels * place.height + 8);
          // The last label of the page is where the file puts it.
          expect(ink.bottom).toBeGreaterThan(place.margins[0] + (labels - 1) * place.height + 400);
        });
      }
    }, 60_000);

  it('the print dialog cannot move or mark the labels: margins None and headers and footers change no dot', async () => {
    const html = renderTagLabels(await longest(2), 0, 'BarPrint10');
    const plain = (await dotsOf(await pdfOf(html), 203))[0]!;
    const none = (await dotsOf(await pdfOf(html, { margin: { top: 0, left: 0 } }), 203))[0]!;
    const headed = (await dotsOf(await pdfOf(html, { displayHeaderFooter: true }), 203))[0]!;
    expect(Buffer.compare(none.black, plain.black)).toBe(0);
    expect(Buffer.compare(headed.black, plain.black)).toBe(0);
  });
});

type Rect = { l: number; t: number; r: number; b: number };
interface LabelInk {
  label: Rect;
  texts: Array<{ text: string; size: number; box: Rect; ink: Rect }>;
  codes: Rect[];
}
/** Runs in the browser (a string, as this package has no DOM types): where each label's texts and codes are drawn. */
const LABEL_INK = `(() => {
  const rect = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  return [...document.querySelectorAll('.lbl')].map((label) => ({
    label: rect(label.getBoundingClientRect()),
    texts: [...label.querySelectorAll('.o, .sl')]
      .filter((el) => !el.matches('.sub, .barcode, .qr') && el.textContent)
      .map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return {
          text: el.textContent,
          size: parseFloat(getComputedStyle(el).fontSize) * 0.75,
          box: rect(el.getBoundingClientRect()),
          ink: rect(range.getBoundingClientRect()),
        };
      }),
    codes: [...label.querySelectorAll('.dots rect, .dots path')].map((el) =>
      rect(el.getBoundingClientRect()),
    ),
  }));
})()`;

describe('G29 no text is cut or printed over another with the longest values', () => {
  for (const file of FILES)
    for (const stones of [0, 2, 3])
      it(`${file} with ${stones} stone lines`, async () => {
        const [first, ...rest] = await longest(TAG_NOS.length);
        const tags = [first!, ...rest].map((t) => ({
          ...t,
          subLines: ['WMWMW / 99,999', 'DIAMD / 12,345', 'STONE / 1,250'].slice(0, stones),
        }));
        await page.setContent(renderTagLabels(tags, 0, file));
        await page.emulateMedia({ media: 'print' });
        const labels = await page.evaluate<LabelInk[]>(LABEL_INK);
        await page.emulateMedia({ media: null });
        expect(labels).toHaveLength(tags.length);
        for (const { label, texts, codes } of labels) {
          expect(texts.length).toBeGreaterThan(4);
          for (const [i, a] of texts.entries()) {
            expect(a.ink.r, `${a.text} is whole`).toBeLessThanOrEqual(a.box.r + 0.5);
            expect(a.ink.l, `${a.text} is whole`).toBeGreaterThanOrEqual(a.box.l - 0.5);
            // Capitals and digits stand on the baseline: 0.19 em from the line's top, 0.24 em from its bottom.
            const em = a.size / 0.75;
            const [top, bottom] = [a.ink.t + 0.19 * em, a.ink.b - 0.24 * em];
            expect(top, `${a.text} is on its label`).toBeGreaterThanOrEqual(label.t - 0.5);
            expect(bottom, `${a.text} is on its label`).toBeLessThanOrEqual(label.b + 0.5);
            for (const b of [
              ...texts.slice(i + 1).map((o) => ({
                text: o.text,
                l: o.ink.l,
                r: o.ink.r,
                t: o.ink.t + (0.19 * o.size) / 0.75,
                b: o.ink.b - (0.24 * o.size) / 0.75,
              })),
              ...codes.map((c) => ({ text: 'the code', ...c })),
            ]) {
              const over =
                a.ink.l < b.r - 0.3 && b.l < a.ink.r - 0.3 && top < b.b - 0.3 && b.t < bottom - 0.3;
              expect(over, `${a.text} over ${b.text}`).toBe(false);
            }
          }
        }
      });

  it('usual values keep the font size and place of the Crystal file', async () => {
    const usual = { ...TEST_TAG, tagNo: 'ORG00014', grossWt: 10.5, netWt: 10, shopName: 'ACME' };
    const html = renderTagLabels([{ ...usual, krName: '' }], 0, 'BarPrint10');
    expect(html).not.toContain('padding-left');
    expect([...html.matchAll(/class="o \w+" style="[^"]*font-size:([\d.]+)pt/g)].map((m) => m[1]))
      // tag number, gross, net, labour, karigar, shop, group (BarPrint10.xml:424-510)
      .toEqual(['9', '8', '8', '7', '7', '6.5', '7']);
  });
});

describe('G29 the printed codes read back as the tag number', () => {
  for (const file of FILES)
    for (const dpi of DPIS)
      for (const path of ['touch', 'centre'] as const)
        it(`${file} at ${dpi} dpi (${path}), every label of a full page`, async () => {
          const tags = await longest(PER_PAGE[file]);
          const html = renderTagLabels(tags, 0, file, { dpi });
          const [bitmap] = await dotsOf(await pdfOf(html), dpi, path);
          const read: string[] = [];
          for (const i of tags.keys()) read.push(await decode(bitmap!, dpi, file, i));
          expect(read).toEqual(tags.map((t) => t.tagNo));
        }, 60_000);

  it('a position adjustment keeps the bars on whole dots', async () => {
    const tags = await longest(3);
    for (const dpi of DPIS)
      for (const shift of [
        { x: 0.1, y: 0 },
        { x: -1.3, y: 0.7 },
        { x: -40, y: -1 },
        { x: 2.5, y: 12.4 },
      ])
        for (const file of ['BarPrint10', 'QrPrint10']) {
          const html = renderTagLabels(tags, 0, file, { dpi, ...shift });
          const [bitmap] = await dotsOf(await pdfOf(html), dpi);
          for (const [i, t] of tags.entries())
            expect(
              await decode(bitmap!, dpi, file, i, shift),
              `${file} ${dpi} dpi ${shift.x}/${shift.y}`,
            ).toBe(t.tagNo);
        }
  }, 60_000);
});

describe('G29 the position adjustment and the Test Label', () => {
  it('no adjustment is byte-equal to a sheet without one', async () => {
    const tags = await longest(2);
    for (const file of FILES) {
      const plain = renderTagLabels(tags, 1, file);
      for (const printer of [{ x: 0, y: 0 }, { x: '', y: '' }, { x: 'abc' }, { dpi: 203 }])
        expect(renderTagLabels(tags, 1, file, printer as LabelPrinterOptions)).toBe(plain);
    }
  });

  it('moves every dot by the millimetres asked for, and not past the edge of the paper', async () => {
    const tags = await longest(1);
    const ink = async (printer: LabelPrinterOptions) =>
      inkOf(
        (await dotsOf(await pdfOf(renderTagLabels(tags, 0, 'BarPrint10', printer)), 300))[0]!,
        300,
      )!;
    const mm = (twips: number) => (twips * 25.4) / 1440;
    const zero = await ink({});
    const moved = await ink({ x: 3.5, y: -2 });
    expect(mm(moved.left - zero.left)).toBeCloseTo(3.5, 0);
    expect(Math.abs(mm(moved.left - zero.left) - 3.5)).toBeLessThan(0.2);
    expect(Math.abs(mm(moved.top - zero.top) + 2)).toBeLessThan(0.2);
    const edge = await ink({ x: -60, y: -60 });
    expect(edge.left).toBeGreaterThanOrEqual(0);
    expect(mm(edge.left)).toBeLessThan(1.5);
    expect(mm(edge.top)).toBeLessThan(1.5);
  });

  it('the Test Label is one page: the label with its frame, its settings and a 40 mm line', async () => {
    for (const file of FILES) {
      const html = renderTagLabels(
        [{ ...TEST_TAG, shopName: 'ACME JEWELS', qrSvg: await tagQrSvg(TEST_TAG.tagNo) }],
        0,
        file,
        { x: 1.5, y: -0.5, dpi: 300, test: true },
      );
      expect(html).toContain(`${file} 300 dpi`);
      expect(html).toContain('right 1.5 mm, down -0.5 mm');
      const pdf = await pdfOf(html);
      const bitmaps = await dotsOf(pdf, 300);
      expect(bitmaps).toHaveLength(1);
      expect(await decode(bitmaps[0]!, 300, file, 0, { x: 1.5, y: -0.5 })).toBe('TEST00001');
      const line = await page.evaluate<number>(
        `document.querySelector('.scale').getBoundingClientRect().width`,
      );
      expect(line).toBeCloseTo((40 * 96) / 25.4, 0);
    }
  });
});
