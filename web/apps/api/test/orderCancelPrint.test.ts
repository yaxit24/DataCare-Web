import { describe, expect, it, vi } from 'vitest';
import { lineHeightLost, styleOf } from './support/paperCss.js';

let rows = 1;
let desc = '';

vi.mock('../src/modules/shared/txBudget.js', () => ({
  withTxBudget: (
    _prisma: unknown,
    _tenant: string,
    _profile: unknown,
    fn: (tx: unknown) => unknown,
  ) =>
    fn({
      $queryRawUnsafe: async (sql: string) => {
        if (sql.includes('"SL_ORD_ADJ"'))
          return Array.from({ length: rows }, (_, i) => ({
            SR_NO: i + 1,
            VCH_DATE: '2024-01-14',
            VCH_NO: '00010',
            AC_CODE: 'E3',
            AC_NAME: 'E3 CUSTOMER ONE',
            IT_DESC: desc,
            paid: 5000,
          }));
        if (sql.includes('"BOOK_DATA"')) return [{ name: 'Order Cancel' }];
        if (sql.includes('"CO_MAST"')) return [{ CO_NAME: 'Company', REP_ADD_TYPE: 'C' }];
        if (sql.includes('"AC_MAST"')) return [{ AC_MOBILE: '' }];
        return [];
      },
    }),
}));

const { orderCancelVoucherHtml } = await import('../src/modules/sales/orderCancelPrint.js');

const print = async (n: number, itDesc = '') => {
  rows = n;
  desc = itDesc;
  return orderCancelVoucherHtml(
    {},
    { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2023-2024', coBook: 'OC' } as never,
    '10',
  );
};

describe('OrderCancelVch on the desktop paper (G394)', () => {
  it('is an 11476 x 7835 twip page at the xml margins on an A4 sheet, in a rounded closed frame (Box1)', async () => {
    const html = await print(1);
    expect(html).toContain('data-paper="desktop"');
    // OrderCancelVch.xml:6-7: PageContentWidth 11476, PageContentHeight 7835, margins top 357 and left 289.
    expect(html).toContain('style="padding:23.8px 0 0 19.27px"');
    expect(html).toContain('style="width:765.07px;min-height:522.33px"');
    expect(html).toContain('<div class="dp-frame dp-round">');
    expect(html.split('<div class="dp-sheet"').length - 1).toBe(1);
  });

  it('prints the title above the frame, not in a box of its own', async () => {
    const html = await print(1);
    expect(html).toContain('<div class="dp-above"><div class="dp-title">Order Cancel</div></div>');
    expect(html).not.toContain('<h1>');
  });

  it('keeps the Rs box (Box2), the words under it and the stamp box (Box3) beside For', async () => {
    const html = await print(1);
    expect(html).toContain('<div class="occ-rs"><b>Rs :</b><b>5000.00</b></div>');
    expect(html).toMatch(/\.occ-rs\{[^}]*border:1px solid #000000/);
    expect(html).toContain('Ruppes : FIVE THOUSAND');
    expect(html).toContain('<div class="occ-stamp"></div>');
    expect(html).toMatch(/\.occ-stamp\{[^}]*width:77px;height:58px/);
    // The section of the page number is suppressed (OrderCancelVch.xml:357, U440).
    expect(html).not.toContain('class="dp-pg"');
  });

  it('puts the Net Due band at the foot of the frame, the head and party boxes at its top', async () => {
    const html = await print(1);
    const frame = html.slice(html.indexOf('<div class="dp-frame'));
    const order = [
      'Party Name :',
      'Rs :',
      'Net Due Amount :',
      'Vch Desc :',
      'For : Company',
      'Party signature.',
    ];
    const at = order.map((t) => frame.indexOf(t));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain('<section class="rcpt" data-sr="1">');
  });

  it('prints each grid row on its own sheet (group footer at the bottom of the page)', async () => {
    const html = await print(2);
    expect(html.split('<div class="dp-sheet"').length - 1).toBe(2);
    expect((html.match(/<section class="rcpt"/g) ?? []).length).toBe(2);
  });

  // The Mac's mends of 1 Jan 2027.
  it('prints its boxes without "Background graphics" and keeps every line height', async () => {
    const html = await print(1);
    expect(styleOf(html)).toMatch(
      /\.dp-sheet\{[^}]*-webkit-print-color-adjust:exact;print-color-adjust:exact/,
    );
    expect(lineHeightLost(styleOf(html))).toEqual([]);
  });

  it('wraps a long Vch Desc (Field8, 9330 twips, EnableCanGrow) in its 622 px and lets the Net Due band grow', async () => {
    const long = 'Cancelled at the counter: '.repeat(12).trim();
    const html = await print(1, long);
    expect(html).toContain(`<span class="w">${long}</span>`);
    expect(styleOf(html)).toMatch(/\.occ-due \.desc \.w\{[^}]*width:622px;white-space:normal/);
    expect(styleOf(html)).toMatch(/\.occ-due\{min-height:52px/);
  });
});
