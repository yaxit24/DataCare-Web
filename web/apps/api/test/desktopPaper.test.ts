import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { docShell, gstBillBody, saleBillFooter } from '../src/modules/documents/docChrome.js';
import {
  PAPER_COLOURS,
  PAPER_CSS,
  paperPages,
  textLines,
} from '../src/modules/documents/desktopPaper.js';
import { lineHeightLost } from './support/paperCss.js';

const header = { NET_AMT: 1000, CGST_TAX: 15, SGST_TAX: 15, TAX_PRC: 3, TOT_AMT: 1030 };
const line = (n: number) => ({
  IT_CODE: `R${n}`,
  HSN_CODE: '7113',
  ITM_PCS: 1,
  ITM_GWT: 2,
  ITM_NWT: 2,
  ITM_RATE: 500,
  ITM_AMT: 1000,
  NET_AMT: 1000,
});
const bill = (lines: number, paper?: 'web' | 'desktop') =>
  docShell({
    title: 'Gold Tax Invoice',
    copy: 'ORIGINAL FOR RECIPIENT',
    company: { CO_NAME: 'Co', CO_ADD1: 'A1', CO_GST_NO: '24X' },
    billTo: { cap: 'Billed to', name: 'P', addr: ['x'] },
    meta: [{ k: 'Invoice No', v: 'T1-1' }],
    body: gstBillBody(
      header,
      Array.from({ length: lines }, (_, i) => line(i + 1)),
      { sale: true },
    ),
    footer: saleBillFooter({ CO_NAME: 'Co' }),
    ...(paper ? { paper } : {}),
  });

describe('the desktop paper (G394)', () => {
  it('splits lines as Crystal places them: full sheets, then at most onLastSheet with the totals', () => {
    expect(paperPages([], 11, 10).map((p) => p.length)).toEqual([0]);
    expect(paperPages(Array(1).fill(0), 11, 10).map((p) => p.length)).toEqual([1]);
    expect(paperPages(Array(11).fill(0), 11, 10).map((p) => p.length)).toEqual([11, 0]);
    expect(paperPages(Array(12).fill(0), 11, 10).map((p) => p.length)).toEqual([11, 1]);
    expect(paperPages(Array(40).fill(0), 11, 10).map((p) => p.length)).toEqual([11, 11, 11, 7]);
  });

  it("uses the xml's named colours", () => {
    expect(PAPER_COLOURS).toMatchObject({
      silver: '#c0c0c0',
      navy: '#000080',
      blue: '#0000ff',
      maroon: '#800000',
    });
  });

  it('leaves every bill of docShell as it was: no switch, or paper "web", is byte-identical to main', () => {
    const digest = (html: string) => createHash('sha256').update(html).digest('hex');
    // Taken from docShell on origin/main 966332789 before G394. G396 adds only print-color-adjust:exact to its body (the
    // blue head row on paper without 'Background graphics'); without those 58 bytes the bill is the same as then.
    const g396 = ';-webkit-print-color-adjust:exact;print-color-adjust:exact';
    expect(bill(1).split(g396).length).toBe(2);
    expect(digest(bill(1).replace(g396, ''))).toBe(
      '618099b2d6874ba40bcd47d3632091cb08a9ec45ee588052e43e0d0ce353f3ec',
    );
    expect(bill(1, 'web')).toBe(bill(1));
  });

  it('puts the same content on the desktop paper by one switch: head boxes, band, grid, item box, foot', () => {
    const html = bill(30, 'desktop');
    expect(html).toContain('data-paper="desktop"');
    const pages = html.split('<div class="dp-sheet"').slice(1);
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) {
      expect(p).toContain('<div class="dp-boxes dp-head3">');
      expect(p).toContain('<div class="dp-band">Gold Tax Invoice</div>');
      expect(p).toContain('Invoice No :');
      expect(p).toContain('<th>SNo</th>');
    }
    expect(pages.map((p) => p.includes('<tfoot>'))).toEqual(
      pages.map((_, i) => i === pages.length - 1),
    );
    expect(pages.at(-1)).toContain('Total Amount :');
    expect(pages.at(-1)).toContain('>R30<');
    expect(pages[0]).not.toContain('Total Amount :');
    expect(html).not.toContain(': :');
  });

  it('prints its greys without "Background graphics": print-color-adjust exact on the sheet (mend 1)', () => {
    expect(PAPER_CSS).toMatch(
      /\.dp-sheet\{[^}]*-webkit-print-color-adjust:exact;print-color-adjust:exact/,
    );
  });

  it('lets a wrapping cell grow: nowrap and overflow hidden only on the cells that do not wrap (mend 2)', () => {
    expect(PAPER_CSS).toMatch(
      /\.dp-items td\.w\{white-space:normal;overflow:visible;overflow-wrap:anywhere\}/,
    );
  });

  it("counts the lines of a wrapped text from Arial's widths: words, then letters of a word too long", () => {
    expect(textLines('', 202, { sizePt: 9, bold: true })).toBe(1);
    expect(textLines('T1 - RING', 202, { sizePt: 9, bold: true })).toBe(1);
    // The browser case's tag line fits its 202 px on one line in Chromium (the picture of G394).
    expect(textLines('TCE00001 - GOLD 22K ORNAMENT', 202, { sizePt: 9, bold: true })).toBe(1);
    // Bold 9pt Arial: 'T1 - 22K GOLD BRIDAL NECKLACE SET' is some 250 px, two lines in the 202 px Item Name.
    expect(textLines('T1 - 22K GOLD BRIDAL NECKLACE SET', 202, { sizePt: 9, bold: true })).toBe(2);
    expect(textLines('W'.repeat(40), 202, { sizePt: 9, bold: true })).toBe(3);
    // The regular face is narrower than the bold one: 70 i are 186 px regular, 234 px bold.
    expect(textLines('i'.repeat(70), 202, { sizePt: 9 })).toBe(1);
    expect(textLines('i'.repeat(70), 202, { sizePt: 9, bold: true })).toBe(2);
  });

  it('splits by the places the lines take: a two-line name takes two of the 11 (mend 2)', () => {
    const one = Array(11).fill(1);
    expect(paperPages(Array(11).fill(0), 11, 10, one).map((p) => p.length)).toEqual([11, 0]);
    const two = [1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1];
    expect(paperPages(Array(11).fill(0), 11, 10, two).map((p) => p.length)).toEqual([10, 1]);
    expect(paperPages(Array(10).fill(0), 11, 10, two.slice(1)).map((p) => p.length)).toEqual([
      10, 0,
    ]);
    // A line of more places than a sheet holds goes alone on its sheet.
    expect(paperPages([0, 0, 0], 11, 10, [1, 14, 1]).map((p) => p.length)).toEqual([1, 1, 1]);
  });

  it('keeps every line height: no font shorthand after line-height in the paper (mend 3)', () => {
    expect(lineHeightLost(PAPER_CSS)).toEqual([]);
    expect(lineHeightLost('.a{height:29px;line-height:29px;font:bold 11pt Arial}')).toEqual(['.a']);
    expect(lineHeightLost('.a{font:bold 11pt Arial;line-height:29px}')).toEqual([]);
  });

  it('counts the HUID line under a name as a place of its own in the bills on the desktop paper', () => {
    const html = docShell({
      title: 'Gold Tax Invoice',
      company: { CO_NAME: 'Co' },
      meta: [{ k: 'Invoice No', v: 'T1-1' }],
      body: gstBillBody(
        header,
        Array.from({ length: 14 }, (_, i) => ({ ...line(i + 1), HM_ID: `H${i + 1}` })),
        { sale: true, huidLines: true },
      ),
      paper: 'desktop',
    });
    const pages = html.split('<div class="dp-sheet"').slice(1);
    // 24 places a sheet, 14 on the last: 14 lines of two places go 12 and 2.
    expect(pages.map((p) => (p.match(/>R\d+</g) ?? []).length)).toEqual([12, 2]);
  });
});
