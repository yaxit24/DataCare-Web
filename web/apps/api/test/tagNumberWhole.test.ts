import { describe, expect, it } from 'vitest';
import { textWidth } from '../src/modules/documents/desktopPaper.js';
import { crystalPage, type Item } from '../src/modules/reports/crystalPage.js';
import { LIST_FORMS } from '../src/modules/reports/listForms.js';
import { PRINT_FORMS, type PrintForm } from '../src/modules/reports/rpAll/printForms.js';

/**
 * G397 (WEB-CHANGE, decided by the Mac, 1 Jan 2027): a tag number or a HUID always prints whole, in its own box, in
 * smaller letters until it really fits (measured with Arial's own widths), and on a second line at 6 pt when it does
 * not fit even there. A cut number is the number of another tag; a number that runs on covers the next column
 * (Approval Panding `ORG100009VD1`, Z20-aprp-print-web.png).
 */
const WHOLE = /^(tagNo|huId\d?)$/;
const fields = Object.entries({ ...PRINT_FORMS, ...LIST_FORMS }).flatMap(([report, form]) =>
  Object.entries(form.bands).flatMap(([band, [, ...items]]) =>
    items
      .map((item, i) => ({ item: item.split('|'), i }))
      .filter(({ item }) => item[0] === 'F' && WHOLE.test(item.at(-1)!))
      .map(({ item, i }) => ({
        report,
        band,
        form,
        i,
        width: Number(item[3]),
        size: Number(item[4]),
        bold: item[5] === 'b',
        content: item.at(-1)!,
        next: Math.min(
          ...items
            .map((o) => o.split('|'))
            .filter(
              (o) =>
                (o[0] === 'T' || o[0] === 'F') &&
                Number(o[1]) > Number(item[1]) &&
                Math.abs(Number(o[2]) - Number(item[2])) < 120,
            )
            .map((o) => Number(o[1]) - Number(item[1])),
          99999,
        ),
      })),
  ),
);

/** The scale crystalPage prints a form at: the outermost item fits 575 pt (portrait) or 822 pt (landscape). */
const scaleOf = (form: PrintForm): number => {
  const ends = Object.values(form.bands).flatMap(([, ...items]) =>
    items.map((item) => {
      const [kind, x, , width] = item.split('|');
      return (kind === 'V' ? Number(x) + 20 : Number(x) + Number(width)) / 20;
    }),
  );
  return Math.min(1, (form.landscape ? 822 : 575) / Math.max(...ends));
};

/** The `<b>` of item `i` of `band`, drawn with `text` in every field. */
const drawn = (form: PrintForm, band: string, i: number, text: string): string => {
  const list = Object.values(LIST_FORMS).includes(form);
  const page = crystalPage(form, (item: Item) => item.format !== undefined, list);
  const html = page.line(band, () => text);
  return html.match(new RegExp(`<b class="i${i}"[^>]*>[^<]*</b>`))![0];
};

describe('G397: a tag number or a HUID prints whole in its own box', () => {
  it('every tag and HUID field of the Crystal prints is known', () => {
    expect(fields.map((f) => `${f.report}.${f.band}.${f.content}`)).toEqual([
      'SaleReport.line.tagNo',
      'SaleRtnReport.line.tagNo',
      'PurcReport.line.tagNo',
      'SalesWithOrder.line.tagNo',
      'CounterSale.line.tagNo',
      'AprPartyWise.line.tagNo',
      'AprInOut.f3.tagNo',
      'AprPan.f3.tagNo',
      'TagHuIdRpt.line.tagNo',
      'TagHuIdRpt.line.huId',
      'TagHuIdRpt.line.huId2',
      'TagHuIdRpt.line.huId3',
      'TagHuIdRpt.line.huId4',
      'TagStkRpt.line.tagNo',
      'CntrTagStkRpt.line.tagNo',
    ]);
  });

  it.each(fields.map((f) => [`${f.report}.${f.band}.${f.content}`, f] as const))(
    '%s: a long number prints whole and fits its own box',
    (_, f) => {
      for (const text of ['ORG100009', 'ORG1000099', 'SLV0000123', 'HU12AB']) {
        const b = drawn(f.form, f.band, f.i, text);
        expect(b).toContain(`>${text}<`);
        // The printed size is the file's size times the page's scale; the box is scaled alike.
        const scale = scaleOf(f.form);
        const printed = Number(b.match(/font-size:([\d.]+)pt/)?.[1] ?? f.size * scale) / scale;
        const width = textWidth(text, { sizePt: printed, bold: f.bold }) * 15;
        expect(width).toBeLessThanOrEqual(f.width);
        // 90 twips (6 px) short of the next text of its line, also where the file lets the two boxes overlap (AprPan).
        expect(width).toBeLessThanOrEqual(f.next - 90);
        expect(printed).toBeGreaterThanOrEqual(5.95);
        // Its own box: no wider room up to the next column.
        expect(b).not.toMatch(/width:/);
      }
    },
  );

  it('AprPan keeps 90 twips before the Design (7.4 pt); AprInOut, whose next text is 120 twips behind its box, fits its box (8.2 pt)', () => {
    const size = (report: string) => {
      const f = fields.find((x) => x.report === report)!;
      return drawn(f.form, f.band, f.i, 'ORG100009').match(/font-size:([\d.]+)pt/)![1];
    };
    expect(size('AprPan')).toBe('7.4');
    expect(size('AprInOut')).toBe('8.2');
  });

  it('a number too long for its box even at 6 pt takes a second line of it (AprPan)', () => {
    const f = fields.find((x) => x.report === 'AprPan')!;
    const b = drawn(f.form, f.band, f.i, 'ORG10000000000099');
    expect(b).toContain('>ORG10000000000099<');
    expect(b).toContain('font-size:6.0pt');
    expect(b).toContain('white-space:normal');
    expect(b).toContain('overflow-wrap:anywhere');
  });
});
