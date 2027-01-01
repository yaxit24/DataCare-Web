import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { docShell, gstBillBody, saleBillFooter } from '../src/modules/documents/docChrome.js';
import { paperPages, PAPER_COLOURS } from '../src/modules/documents/desktopPaper.js';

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
    // Taken from docShell on origin/main 966332789 before G394.
    expect(digest(bill(1))).toBe(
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
});
