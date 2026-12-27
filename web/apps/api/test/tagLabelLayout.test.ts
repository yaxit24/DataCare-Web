import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TAG_LABEL_LAYOUTS } from '../src/modules/stock/tagLabelLayouts.js';
import { renderTagLabels, type PrintableTag } from '../src/modules/stock/tagPrint.js';
import { labelOrder } from '../src/modules/stock/tagPrintScreen.js';

/**
 * G29 (WP-P1): the web tag labels place every field where the Crystal file does. The expected positions are read
 * here from the extracted desktop report definitions (extraction_output/rpt_xml/<file>.xml), not from the web's
 * own table: the main report's Detail section, its ReportObjects with a non-zero width, and the PageMargins.
 */
const here = dirname(fileURLToPath(import.meta.url));
const xmlOf = (file: string) =>
  readFileSync(resolve(here, '../../../../extraction_output/rpt_xml', `${file}.xml`), 'utf8');

interface Placed {
  kind: string;
  top: number;
  left: number;
  width: number;
  height: number;
  size?: number;
  bold?: boolean;
}

function desktopDetail(file: string): { height: number; margins: number[]; objects: Placed[] } {
  const xml = xmlOf(file);
  // The main report follows its sub-reports (BarPrint13 has none: `<SubReports />`).
  const end = xml.indexOf('</SubReports>');
  const main = xml.slice(end >= 0 ? end : xml.indexOf('<SubReports />'));
  const area = main.slice(main.indexOf('<Area Kind="Detail"'));
  const section = area.slice(0, area.indexOf('</Area>'));
  const height = Number(/<Section Height="(\d+)" Kind="Detail"/.exec(section)?.[1]);
  const m =
    /<PageMargins bottomMargin="(\d+)" leftMargin="(\d+)" rightMargin="(\d+)" topMargin="(\d+)"/.exec(
      xml,
    )!;
  const objects: Placed[] = [];
  const re =
    /<(FieldObject|TextObject|SubreportObject|BlobFieldObject) Name="[^"]*" Kind="[^"]*" Top="(\d+)" Left="(\d+)" Width="(\d+)" Height="(\d+)"[^>]*>([\s\S]*?)<\/\1>/g;
  for (const o of section.matchAll(re)) {
    if (Number(o[4]) === 0) continue; // Field3 (IT_CODE) is 0 twips wide: it prints nothing
    const font = /<Font Bold="(True|False)"[^>]*SizeinPoints="([\d.]+)"/.exec(o[6] ?? '');
    objects.push({
      kind: o[1]!,
      top: Number(o[2]),
      left: Number(o[3]),
      width: Number(o[4]),
      height: Number(o[5]),
      ...(font && o[1] !== 'SubreportObject'
        ? { size: Number(font[2]), bold: font[1] === 'True' }
        : {}),
    });
  }
  return { height, margins: [Number(m[4]), Number(m[3]), Number(m[1]), Number(m[2])], objects };
}

const key = (o: { top: number; left: number; width: number; height: number }) =>
  `${o.top}/${o.left}/${o.width}/${o.height}`;

describe('G29 tag label positions follow the Crystal files', () => {
  for (const file of ['BarPrint10', 'BarPrint13', 'QrPrint10', 'GhatTagPrnt']) {
    it(`${file}: section height, page margins and every placed object`, () => {
      const desk = desktopDetail(file);
      const web = TAG_LABEL_LAYOUTS[file]!;
      expect(web.height).toBe(desk.height);
      expect(web.margins).toEqual(desk.margins);
      expect(web.objects.map(key).sort()).toEqual(desk.objects.map(key).sort());
      for (const d of desk.objects) {
        const w = web.objects.find((o) => key(o) === key(d))!;
        // The barcode's 17 pt "Free 3 of 9 Extended" glyphs are drawn as an SVG filling the box.
        if (d.size != null && w.field !== 'barcode') {
          expect(w.size ?? 0, `${file} ${w.field} size`).toBe(d.size);
          expect(Boolean(w.bold), `${file} ${w.field} bold`).toBe(d.bold);
        }
      }
    });
  }

  const tag = (over: Partial<PrintableTag> = {}): PrintableTag => ({
    tagNo: 'TP0001',
    itCode: 'TPG1',
    designNo: null,
    tblCode: null,
    netWt: 10,
    grossWt: 10.5,
    touch: 91.6,
    mrp: 0,
    rate: 0,
    hmId: null,
    pcs: 1,
    lbrRate: 600,
    krName: 'KARI1',
    shopName: 'E2E SHOP',
    grCode: 'E1',
    subLines: ['GLD1 / 1,235', 'GLD2 / 99'],
    ...over,
  });

  it('renders each object at its twips as points, with the A4 page margins of the file', () => {
    const html = renderTagLabels([tag()], 0, 'BarPrint10');
    // BarPrint10 Field5 TAG_NO: Top 20, Left 40, Width 960, Height 226 twips, Arial 9 bold.
    expect(html).toContain(
      'style="top:1pt;left:2pt;width:48pt;height:11.3pt;font-size:9pt;font-weight:700;text-align:left"',
    );
    // The file's margins (top 475, left 3168 twips) are inside the page, and the browser's own margins are 0, so the
    // print dialog's Margins choice cannot move the labels.
    expect(html).toContain('@page{size:A4;margin:0}');
    expect(html).toContain('<div class="page" style="padding:23.75pt 0 0 158.4pt">');
    // One label is the 780-twip Detail section.
    expect(html).toContain('class="lbl" data-file="BarPrint10" style="height:39pt"');
    // The item code (0 twips wide) is not printed.
    expect(html).not.toContain('TPG1');
  });

  it('applies the suppress conditions: no weights when ITM_NWT = 0, no shop name when ITM_PCS = 0', () => {
    const html = renderTagLabels([tag({ netWt: 0, pcs: 0 })], 0, 'BarPrint10');
    expect(html).not.toContain('G.10.500');
    expect(html).not.toContain('N.0.000');
    expect(html).not.toContain('E2E SHOP');
    expect(html).toContain('KARI1');
    expect(html).toContain('LP: 600');
  });

  /**
   * BarPrint13.xml Text1 (Top 45, Left 1958, 6 pt bold, suppressed when ITM_NWT = 0) is a TextObject holding the shop
   * name of the client the file was made for. The web serves every company, so that slot prints the company's own name
   * (CO_MAST.CO_NAME, as the shop-name field of the other three files does), never one tenant's literal.
   */
  it('BarPrint13 places only its own objects: no labour, karigar or sub-report line', () => {
    const html = renderTagLabels([tag({ mrp: 55000 })], 0, 'BarPrint13');
    for (const t of ['G.10.500', 'L.0.500', 'N.10.000', 'E2E SHOP', '*TP0001*', '>E1<'])
      expect(html).toContain(t);
    for (const t of ['SUVARN LAXMI JEW', 'MRP', 'KARI1', 'GLD1']) expect(html).not.toContain(t);
  });

  it("BarPrint13's shop slot prints the company's name, at the file's position, and hides with the weights", () => {
    const html = renderTagLabels([tag({ shopName: 'ACME JEWELS' })], 0, 'BarPrint13');
    // Text1: Top 45, Left 1958, Width 1282, Height 120 twips = 2.25 / 97.9 / 64.1 / 6 pt, Arial 6 bold.
    expect(html).toContain(
      '<div class="o shopName" style="top:2.25pt;left:97.9pt;width:64.1pt;height:6pt;font-size:6pt;font-weight:700;text-align:left">ACME JEWELS</div>',
    );
    expect(html).not.toContain('SUVARN LAXMI JEW');
    // Suppress: {TAG_PRINT_DATA.ITM_NWT} = 0 hides it with the weights (not ITM_PCS = 0, the other files' condition).
    const noWeight = renderTagLabels([tag({ shopName: 'ACME JEWELS', netWt: 0 })], 0, 'BarPrint13');
    expect(noWeight).not.toContain('ACME JEWELS');
    const noPcs = renderTagLabels([tag({ shopName: 'ACME JEWELS', pcs: 0 })], 0, 'BarPrint13');
    expect(noPcs).toContain('ACME JEWELS');
  });

  /**
   * U283 (Win(2) workflow W1-02): BarPrint10 Field5 TAG_NO is 960 twips (48 pt) at Arial 9 bold. An 8-character number
   * (`ORG00014`, about 45.5 pt) keeps 9 pt as on the desktop label (`WF-1-8-desk.png`); a 9-character location 01 number
   * (`ORG100034`, about 50.5 pt at 9 pt) gets a smaller size that fits the same box instead of losing its last digit.
   */
  it('U283: a tag number longer than its Crystal box is set small enough to fit; one that fits keeps the file size', () => {
    const eight = renderTagLabels([tag({ tagNo: 'ORG00014' })], 0, 'BarPrint10');
    expect(eight).toContain(
      '<div class="o tagNo" style="top:1pt;left:2pt;width:48pt;height:11.3pt;font-size:9pt;font-weight:700;text-align:left">ORG00014</div>',
    );
    const nine = renderTagLabels([tag({ tagNo: 'ORG100034' })], 0, 'BarPrint10');
    const size = Number(/class="o tagNo"[^>]*font-size:([\d.]+)pt[^>]*>ORG100034</.exec(nine)?.[1]);
    expect(size).toBeGreaterThan(7.5);
    expect(size).toBeLessThan(9);
    // Arial Bold O 778, R 722, G 778, digits 556 (1/1000 em): the whole number fits the 48 pt box.
    expect(((778 + 722 + 778 + 6 * 556) / 1000) * size).toBeLessThanOrEqual(48);
    // The box keeps its Crystal place and size.
    expect(nine).toContain('class="o tagNo" style="top:1pt;left:2pt;width:48pt;height:11.3pt;');
  });

  it('prints the sub-report lines one SubTagPrint Detail section (172 twips) apart, Arial 6', () => {
    const html = renderTagLabels([tag()], 0, 'GhatTagPrnt');
    expect(xmlOf('GhatTagPrnt')).toContain('<Section Height="172" Kind="Detail"');
    expect(html).toContain(
      // With its comma (U339) the amount is a little wider than the box: the line is made smaller, never cut.
      '<div class="sl" style="height:8.6pt;font-size:5.8pt">GLD1 / 1,235</div>',
    );
    expect(html).toContain('<div class="sl" style="height:8.6pt">GLD2 / 99</div>');
  });

  /**
   * Measured on the live desktop: a tag with many stones does not make its label longer, although the file marks the sub-report
   * and its section EnableCanGrow. The labels lie on stickers of one height, so a longer one would move every label after it.
   */
  it('a label with more stone lines than fit keeps its height; the lines that fit are printed', () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `ST${i} / 10`);
    const labels = (n: number, file: string) => {
      const html = renderTagLabels([tag({ subLines: lines(n) }), tag()], 0, file);
      return {
        heights: [...html.matchAll(/class="lbl"[^>]*height:([\d.]+)pt/g)].map((m) => Number(m[1])),
        printed: [...html.matchAll(/ST(\d+) \/ 10/g)].length,
      };
    };
    // BarPrint10: 780 twips = 39 pt; from 240 three lines of 172 fit (756), a fourth needs 928.
    for (const n of [2, 3, 4, 12]) expect(labels(n, 'BarPrint10').heights).toEqual([39, 39]);
    expect([2, 3, 4, 12].map((n) => labels(n, 'BarPrint10').printed)).toEqual([2, 3, 3, 3]);
    // QrPrint10: 998 twips = 49.9 pt; four lines fit (928).
    expect(labels(5, 'QrPrint10')).toEqual({ heights: [49.9, 49.9], printed: 4 });
  });

  it("prints in each file's own record order", () => {
    for (const file of ['BarPrint10', 'BarPrint13', 'QrPrint10', 'GhatTagPrnt']) {
      const xml = xmlOf(file);
      const main = xml.slice(Math.max(xml.indexOf('</SubReports>'), xml.indexOf('<SubReports />')));
      const desk = [
        ...main.matchAll(/<SortField Field="\{TAG_PRINT_DATA\.(\w+)\}" SortDirection="(\w+)"/g),
      ];
      expect(desk.every((m) => m[2] === 'AscendingOrder')).toBe(true);
      expect(TAG_LABEL_LAYOUTS[file]!.sort).toEqual(desk.map((m) => m[1]));
    }
    const rows = [
      { TAG_NO: 'B2', SR_NO: 1 },
      { TAG_NO: 'A1', SR_NO: 2 },
      { TAG_NO: null, SR_NO: 1 },
      { TAG_NO: null, SR_NO: 2 },
    ];
    const order = (file: string) =>
      [...rows]
        .sort(labelOrder(TAG_LABEL_LAYOUTS[file]!.sort))
        .map((r) => r.TAG_NO ?? `blank ${r.SR_NO}`);
    expect(order('BarPrint10')).toEqual(['blank 1', 'blank 2', 'A1', 'B2']);
    expect(order('BarPrint13')).toEqual(['blank 1', 'B2', 'blank 2', 'A1']);
  });
});
