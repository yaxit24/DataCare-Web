import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TAG_LABEL_LAYOUTS } from '../src/modules/stock/tagLabelLayouts.js';
import { renderTagLabels, type PrintableTag } from '../src/modules/stock/tagPrint.js';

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
    subLines: ['GLD1 / 1235', 'GLD2 / 99'],
    ...over,
  });

  it('renders each object at its twips as points, with the A4 page margins of the file', () => {
    const html = renderTagLabels([tag()], 0, 'BarPrint10');
    // BarPrint10 Field5 TAG_NO: Top 20, Left 40, Width 960, Height 226 twips, Arial 9 bold.
    expect(html).toContain(
      'style="top:1pt;left:2pt;width:48pt;height:11.3pt;font-size:9pt;font-weight:700;text-align:left"',
    );
    expect(html).toMatch(/@page\{size:A4;margin:23\.75pt 115\.2pt 338\.4pt 158\.4pt\}/);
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

  it('prints the sub-report lines 150 twips apart, Arial 6', () => {
    const html = renderTagLabels([tag()], 0, 'GhatTagPrnt');
    expect(html).toContain('<div class="sl" style="height:7.5pt">GLD1 / 1235</div>');
    expect(html).toContain('<div class="sl" style="height:7.5pt">GLD2 / 99</div>');
  });
});
