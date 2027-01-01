import { describe, expect, it, vi } from 'vitest';

let lineCount = 1;
let vchDesc = '';
const line = (n: number) => ({
  SR_NO: n,
  tag: `T${n}`,
  name: 'RING',
  pcs: 1,
  gwt: 2,
  nwt: 2,
  rate: 0,
  amt: 0,
  oth: 1200,
});

vi.mock('../src/modules/shared/txBudget.js', () => ({
  withTxBudget: (
    _prisma: unknown,
    _tenant: string,
    _profile: unknown,
    fn: (tx: unknown) => unknown,
  ) =>
    fn({
      $queryRawUnsafe: async (sql: string) => {
        if (sql.includes('"BAR_CAN_DATA"'))
          return [{ VCH_DATE: '2026-04-03', VCH_NO: '00008', AC_CODE: '', VCH_DESC: vchDesc }];
        if (sql.includes('"BOOK_DATA"')) return [{ name: 'TAG CANCEL' }];
        if (sql.includes('"CO_MAST"')) return [{ CO_NAME: 'Company', REP_ADD_TYPE: 'C' }];
        if (sql.includes('"BAR_CAN_DETL"'))
          return Array.from({ length: lineCount }, (_, i) => line(i + 1));
        return [];
      },
    }),
}));

const { tagCancelBillHtml } = await import('../src/modules/stock/tagCancelBill.js');

const print = async (lines: number, desc = 'LOOSE STONE') => {
  lineCount = lines;
  vchDesc = desc;
  return tagCancelBillHtml(
    {},
    { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027', coBook: 'TGC' } as never,
    '8',
  );
};
const sheets = (html: string) => html.split('<div class="dp-sheet"').slice(1);

describe('TagCanBill on the desktop paper (G394)', () => {
  it('is a 765 px page (PageContentWidth 11475 twips) at the xml margins on an A4 sheet, frame closed', async () => {
    const html = await print(1);
    expect(html).toContain('data-paper="desktop"');
    expect(html).toContain('@page{size:A4;margin:0}');
    // TagCanBill.xml:6-7: 11475 x 8199 twips, margins top 288 and left 288.
    expect(html).toContain('style="padding:19.2px 0 0 19.2px"');
    expect(html).toContain('style="width:765px;min-height:546.6px"');
    expect(html).toMatch(/\.dp-frame\{[^}]*border:2px solid #000000/);
    expect(sheets(html)).toHaveLength(1);
    expect(html).toContain('T1 - RING');
  });

  it('prints the grey head row (Box2 Silver) and the column rules of Line7 .. Line15 to the totals band', async () => {
    const html = await print(1);
    expect(html).toMatch(/\.dp-items th\{background:#c0c0c0/);
    expect(html).toMatch(/\.dp-items th\+th,\.dp-items td\+td\{border-left:1px solid #000000/);
    // Rules at 810, 3960, 4522, 5565, 6645, 7680, 8797, 9720 from the frame at 105 to 11100: nine columns.
    expect(html).toContain(
      '<colgroup><col style="width:47px"><col style="width:210px"><col style="width:37.47px"><col style="width:69.53px">' +
        '<col style="width:72px"><col style="width:69px"><col style="width:74.47px"><col style="width:61.53px"><col style="width:92px"></colgroup>',
    );
    // The filler row carries the rules from the last line to the totals band.
    expect(html).toContain(
      '<tr class="dp-fill"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>',
    );
    expect(html).toContain('<table style="--dp-head:27px;--dp-row:18.73px;--dp-tot:29px">');
    expect(html).toMatch(/<tfoot><tr><td><\/td><td class="r">Total :<\/td>/);
  });

  it('keeps the Vch Desc box in the frame and For / the two signatures under it (Section8, Section2)', async () => {
    const html = await print(1);
    expect(html).toContain(
      '<div class="dp-foot tgc-desc"><span>Vch Desc :</span><span>LOOSE STONE</span></div>',
    );
    expect(html).toContain('For : Company');
    expect(html).toContain('Party signature.');
    expect(html).toContain('>signature.<');
  });

  it('splits 12 lines over two sheets (11, then 1 with the totals) and repeats the head', async () => {
    const html = await print(12);
    const pages = sheets(html);
    expect(pages).toHaveLength(2);
    expect(pages.map((p) => (p.match(/<tr class="grp"/g) ?? []).length)).toEqual([11, 1]);
    expect(pages.map((p) => p.includes('<tfoot>'))).toEqual([false, true]);
    for (const p of pages) {
      expect(p).toContain('Vch No : ');
      expect(p).toContain('<th class="l">Item Name</th>');
      expect(p).toContain('Vch Desc :');
    }
    expect(pages.map((p) => /<div class="dp-pg">(\d+)<\/div>/.exec(p)?.[1])).toEqual(['1', '2']);
  });

  it('splits 40 lines 11, 11, 11, 7 with the totals on the last sheet only', async () => {
    const html = await print(40);
    const pages = sheets(html);
    expect(pages.map((p) => (p.match(/<tr class="grp"/g) ?? []).length)).toEqual([11, 11, 11, 7]);
    expect(pages.map((p) => (p.match(/<tfoot>/g) ?? []).length)).toEqual([0, 0, 0, 1]);
    expect(pages[3]).toContain('>40</td>');
  });
});
