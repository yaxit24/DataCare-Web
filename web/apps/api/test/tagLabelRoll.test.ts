import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFiumLibrary } from '@hyzyla/pdfium';
import { chromium, type Browser, type Page } from 'playwright';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tagQrSvg } from '../src/modules/integrations/barcode.js';
import { TAG_LABEL_LAYOUTS } from '../src/modules/stock/tagLabelLayouts.js';
import { placeOnRoll } from '../src/modules/stock/tagLabelRoll.js';
import { TEST_TAG } from '../src/modules/stock/tagLabelSheet.js';
import { renderTagLabels, type PrintableTag } from '../src/modules/stock/tagPrint.js';

/**
 * C12: labels on a roll, without a label printer. Every preset of the screen is printed to PDF by Chromium as the browser
 * prints it; the page must be the label, one label a page, nothing cut or on the tail, and the code must read back from the
 * dots of a 203 dpi printer. The code is looked for in the whole picture, as a scanner does.
 */
const FILES = ['BarPrint10', 'GhatTagPrnt', 'BarPrint13', 'QrPrint10'] as const;
// The presets as the screen has them, read from its source so that the two cannot part.
const PRESETS = [
  ...readFileSync(new URL('../../web/lib/labelPrinter.ts', import.meta.url), 'utf8').matchAll(
    /\{ width: ([\d.]+), height: ([\d.]+), printed: ([\d.]+) \}/g,
  ),
].map(([, width, height, printed]) => ({
  width: Number(width),
  height: Number(height),
  printed: Number(printed),
}));
const TAG_NOS = ['ORG00014', 'ORG100034', 'WMG987650', 'TP0001', 'MWM888888'];

let browser: Browser;
let page: Page;
let pdfium: PDFiumLibrary;
beforeAll(async () => {
  const wasm = readFileSync(
    createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'),
  );
  prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });
  browser = await chromium.launch();
  page = await browser.newPage();
  pdfium = await PDFiumLibrary.init();
}, 60_000);
afterAll(async () => {
  pdfium?.destroy();
  await browser?.close();
});

const tagsOf = (nos: string[], stones = 3): Promise<PrintableTag[]> =>
  Promise.all(
    nos.map(async (tagNo) => ({
      ...TEST_TAG,
      tagNo,
      grossWt: 9999.999,
      netWt: 9888.888,
      krName: 'KWMW9',
      shopName: 'SHREE MAHALAXMI JEWELLERS',
      grCode: 'WMG',
      subLines: ['WMWMW / 99999', 'DIAMD / 12345', 'STONE / 1250', 'PEARL / 88'].slice(0, stones),
      qrSvg: await tagQrSvg(tagNo),
    })),
  );

interface Dots {
  widthMm: number;
  heightMm: number;
  width: number;
  height: number;
  black: Uint8Array;
}
async function printed(html: string, dpi: number): Promise<Dots[]> {
  await page.setContent(html);
  const doc = await pdfium.loadDocument(await page.pdf({ preferCSSPageSize: true }));
  try {
    const pages: Dots[] = [];
    for (const p of doc.pages()) {
      const { originalWidth, originalHeight } = p.getOriginalSize();
      const image = await p.render({
        width: Math.round((originalWidth * dpi) / 72),
        height: Math.round((originalHeight * dpi) / 72),
        render: async ({ data }: { data: Uint8Array }) => data,
      });
      const black = new Uint8Array(image.width * image.height);
      for (let i = 0; i < black.length; i += 1) black[i] = image.data[i * 4]! < 128 ? 1 : 0;
      pages.push({
        widthMm: (originalWidth * 25.4) / 72,
        heightMm: (originalHeight * 25.4) / 72,
        ...{ width: image.width, height: image.height, black },
      });
    }
    return pages;
  } finally {
    doc.destroy();
  }
}

/** The edges of the print in mm from the label's top left corner; null for an empty label. */
function inkMm(d: Dots, dpi: number) {
  const at = [...d.black.keys()].filter((i) => d.black[i]);
  if (!at.length) return null;
  const xs = at.map((i) => i % d.width);
  const ys = at.map((i) => Math.floor(i / d.width));
  const mm = (dots: number) => (dots * 25.4) / dpi;
  const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b));
  const most = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
  return {
    left: mm(least(xs)),
    right: mm(most(xs) + 1),
    top: mm(least(ys)),
    bottom: mm(most(ys) + 1),
  };
}

/** The bar code's height of the label, between two places across it: what a fold there would go through. */
function only(d: Dots, dpi: number, from: number, to: number): Dots {
  const black = d.black.map((v, i) => {
    const x = ((i % d.width) * 25.4) / dpi;
    const y = Math.floor(i / d.width) / d.height;
    return v && x >= from && x <= to && y > 0.35 && y < 0.65 ? 1 : 0;
  });
  return { ...d, black };
}

async function readCode(d: Dots, file: string): Promise<string> {
  const data = new Uint8ClampedArray(d.width * d.height * 4).fill(255);
  for (let i = 0; i < d.black.length; i += 1) if (d.black[i]) data.fill(0, i * 4, i * 4 + 3);
  const found = await readBarcodes(
    { data, width: d.width, height: d.height, colorSpace: 'srgb' } as never,
    { formats: [file === 'QrPrint10' ? 'QRCode' : 'Code39'], tryHarder: true },
  );
  return found[0]?.text ?? '';
}

/** Runs in the browser: texts that are cut by their box or print over another text or the code. */
const FAULTS = `(() => {
  const faults = [];
  for (const label of document.querySelectorAll('.page')) {
    const texts = [...label.querySelectorAll('.o, .sl')]
      .filter((el) => !el.matches('.sub, .barcode, .qr') && el.textContent)
      .map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const ink = (el.querySelector('.narrow') ?? range).getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const em = parseFloat(getComputedStyle(el).fontSize);
        return { text: el.textContent, l: ink.left, r: ink.right, box,
          t: ink.top + 0.19 * em, b: ink.bottom - 0.24 * em };
      });
    const codes = [...label.querySelectorAll('.dots rect, .dots path')].map((el) => {
      const c = el.getBoundingClientRect();
      return { text: 'the code', l: c.left, r: c.right, t: c.top, b: c.bottom };
    });
    texts.forEach((a, i) => {
      if (a.r > a.box.right + 0.5 || a.l < a.box.left - 0.5) faults.push(a.text + ' is cut');
      for (const b of [...texts.slice(i + 1), ...codes])
        if (a.l < b.r - 0.3 && b.l < a.r - 0.3 && a.t < b.b - 0.3 && b.t < a.b - 0.3)
          faults.push(a.text + ' over ' + b.text);
    });
  }
  return [...new Set(faults)];
})()`;

describe('C12 labels on a roll', () => {
  it('the screen offers the presets this file proves', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(5);
  });

  for (const roll of PRESETS)
    for (const file of FILES)
      it(`${roll.width} x ${roll.height} mm, ${roll.printed} printed, ${file}: one whole label a page, its code reads at 203 and 300 dpi`, async () => {
        const tags = await tagsOf(TAG_NOS);
        for (const dpi of [203, 300]) {
          const sheet = (some: PrintableTag[]) =>
            renderTagLabels(some, 0, file, { paper: 'roll', ...roll, dpi });
          // The one gap: at 300 dpi a 40 mm part has no room for 8 characters in bars of two dots (one is 0.085 mm).
          if (dpi === 300 && roll.printed === 40 && file !== 'QrPrint10') {
            expect(() => sheet(tags.slice(0, 1))).toThrow(/ORG00014 .* at 300 dpi.*QrPrint10/);
            continue;
          }
          const html = sheet(tags);
          const pages = await printed(html, dpi);
          expect(pages).toHaveLength(tags.length);
          for (const [i, d] of pages.entries()) {
            // Chromium rounds a page to whole CSS pixels (0.26 mm).
            expect(Math.abs(d.widthMm - roll.width)).toBeLessThan(0.4);
            expect(Math.abs(d.heightMm - roll.height)).toBeLessThan(0.4);
            const ink = inkMm(d, dpi)!;
            expect(ink.left).toBeGreaterThan(0.2);
            expect(ink.right).toBeLessThan(roll.printed);
            expect(ink.top).toBeGreaterThan(0.2);
            expect(ink.bottom).toBeLessThan(roll.height - 0.2);
            // A tag folds in the middle of its printed part: the code stands wholly on one side of it.
            const bars = inkMm(only(d, dpi, roll.printed / 2 - 0.2, roll.printed / 2 + 0.2), dpi);
            expect(bars, 'nothing on the fold').toBeNull();
            expect(await readCode(d, file), `${tags[i]!.tagNo} at ${dpi} dpi`).toBe(tags[i]!.tagNo);
          }
          await page.emulateMedia({ media: 'print' });
          expect(await page.evaluate(FAULTS)).toEqual([]);
          await page.emulateMedia({ media: null });
        }
      }, 60_000);

  it('a fourth stone line of QrPrint10 is on the label too', async () => {
    const html = renderTagLabels(await tagsOf(['TP0001'], 4), 0, 'QrPrint10', {
      ...{ paper: 'roll', width: 100, height: 15, printed: 55 },
    });
    expect(html).toContain('PEARL / 88');
    const [d] = await printed(html, 203);
    expect(inkMm(d!, 203)!.bottom).toBeLessThan(14.8);
    expect(await readCode(d!, 'QrPrint10')).toBe('TP0001');
  });

  it('the G., N. and labour lines of QrPrint10 have room for their letters on 66 x 10 mm', () => {
    const roll = { width: 66, height: 10, printed: 66 };
    const file = TAG_LABEL_LAYOUTS.QrPrint10!;
    const { place, scale } = placeOnRoll('QrPrint10', file, 3, roll, { x: 0, y: 0 });
    const line = (field: string) => place.objects.find((o) => o.field === field)!;
    // A line of Arial needs 1.15 of its size: 8 pt is 184 twips in the file's own measure.
    for (const [upper, lower] of [
      ['gross', 'net'],
      ['net', 'labour'],
    ] as const)
      expect((line(lower).top - line(upper).top) / scale, `${upper} to ${lower}`).toBeGreaterThan(
        180,
      );
  });

  it('a label with room prints the file at its own size', async () => {
    const html = renderTagLabels(await tagsOf(['ORG00014'], 2), 0, 'BarPrint10', {
      ...{ paper: 'roll', width: 100, height: 20, printed: 65 },
    });
    expect(html).toContain('width:48pt;height:11.3pt;font-size:9pt');
  });

  it('Lable Skip leaves empty labels, each a page', async () => {
    const html = renderTagLabels(await tagsOf(['TP0001']), 2, 'BarPrint10', {
      ...{ paper: 'roll', width: 81, height: 12, printed: 55 },
    });
    const pages = await printed(html, 203);
    expect(pages.map((d) => inkMm(d, 203) !== null)).toEqual([false, false, true]);
  });

  it('the adjustment moves the print, and never over an edge of the label', async () => {
    const roll = { paper: 'roll', width: 100, height: 15, printed: 55 };
    const tags = await tagsOf(['ORG00014']);
    const at = async (x: number, y: number) => {
      const [d] = await printed(
        renderTagLabels(tags, 0, 'BarPrint10', { ...roll, x, y, dpi: 300 }),
        300,
      );
      expect(await readCode(d!, 'BarPrint10')).toBe('ORG00014');
      return inkMm(d!, 300)!;
    };
    const zero = await at(0, 0);
    expect((await at(40, 0)).left - zero.left).toBeCloseTo(40, 0);
    const far = await at(60, 60);
    expect(far.right).toBeLessThan(100);
    expect(far.bottom).toBeLessThan(15);
    const back = await at(-60, -60);
    expect(back.left).toBeGreaterThan(0.2);
    expect(back.top).toBeGreaterThan(0.2);
  });

  it('refuses a size no label has, and a label too small for the code', async () => {
    const tags = await tagsOf(['ORG100034']);
    const sheet = (width: unknown, height: unknown, printedMm?: unknown, file = 'BarPrint10') =>
      renderTagLabels(tags, 0, file, { paper: 'roll', width, height, printed: printedMm });
    for (const [w, h] of [
      ['', ''],
      [19, 15],
      [121, 15],
      [60, 7],
      [60, 101],
      ['abc', 15],
    ])
      expect(() => sheet(w, h)).toThrow('Label roll: the width is 20 to 120 mm');
    expect(() => sheet(60, 15, 61)).toThrow('Label roll: the printed part');
    expect(() => sheet(30, 15)).toThrow(/too small for the code of tag ORG100034 in BarPrint10/);
    expect(() => sheet(30, 15, 30, 'QrPrint10')).toThrow(/too small for the code/);
  });

  it('A4 stays as it was, whatever size is kept beside it', async () => {
    const tags = await tagsOf(['ORG00014']);
    const plain = renderTagLabels(tags, 0, 'BarPrint10');
    expect(renderTagLabels(tags, 0, 'BarPrint10', { paper: 'A4', width: 60, height: 12 })).toBe(
      plain,
    );
    expect(plain).toContain('@page{size:A4;margin:0}');
  });

  it('the Test Label is the framed label and a second one with a line to measure', async () => {
    for (const roll of [...PRESETS, { width: 40, height: 10, printed: 40 }]) {
      const html = renderTagLabels(await tagsOf(['TEST00001'], 2), 0, 'BarPrint10', {
        ...{ paper: 'roll', ...roll, test: true },
      });
      const pages = await printed(html, 203);
      expect(pages).toHaveLength(2);
      expect(await readCode(pages[0]!, 'BarPrint10'), `${roll.width} mm`).toBe('TEST00001');
      const line = roll.width >= 45 ? 40 : 15;
      expect(html).toContain(`this line is ${line} mm`);
      const px = await page.evaluate<number>(
        `document.querySelector('.scale').getBoundingClientRect().width`,
      );
      expect((px * 25.4) / 96).toBeCloseTo(line, 0);
      expect(inkMm(pages[1]!, 203)!.bottom).toBeLessThan(roll.height);
    }
  }, 60_000);
});
