// G393 (decided by the Mac, 1 Jan 2027): the Sales Order print (OrderBill.xml) on A4 as the desktop prints it. Area8's
// sections are 'print at bottom of page' (EnablePrintAtBottomOfPage, OrderBill.xml:1629), so Net Amount / Cash / Card /
// Chq stand at the foot of the page above the page footer; the item columns (Line6-Line14) start in the page header and
// end in Section7, the frame (Line18, Line20) 735 twips into the page footer; the head row box is Silver and the
// captions and balances Navy / Blue.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { pdfGrey } from './desktopPaperCases.mjs';

const LONG =
  'Handcrafted bridal ring: keep the engraved initials, match the old clasp, polish twice and pack in the red box.';

/** Where the print's bands, spans and footer stand on each A4 sheet, in CSS pixels from the top of the sheet. */
const measure = (printed) =>
  printed.evaluate(() =>
    [...document.querySelectorAll('article.order-page')].map((sheet) => {
      const top = sheet.getBoundingClientRect().top;
      const y = (el) => (el ? el.getBoundingClientRect() : null);
      const at = (rect, edge) => (rect ? Math.round(rect[edge] - top) : null);
      const bands = [...sheet.querySelectorAll('.order-main > .order-band')];
      const footer = y(sheet.querySelector('.order-footer'));
      const totals = y(sheet.querySelector('.order-band[data-section="Section7"]'));
      const column = y(sheet.querySelector('.order-span[data-object="Line7"]'));
      const frame = y(sheet.querySelector('.order-span[data-object="Line20"]'));
      const style = (name, property) => {
        const el = sheet.querySelector(`[data-object="${name}"]`);
        return el ? getComputedStyle(el)[property] : null;
      };
      return {
        sheet: Math.round(sheet.getBoundingClientRect().height),
        lastBand: at(y(bands.at(-1)), 'bottom'),
        footerTop: at(footer, 'top'),
        footerBottom: at(footer, 'bottom'),
        totalsTop: at(totals, 'top'),
        columnBottom: at(column, 'bottom'),
        frameBottom: at(frame, 'bottom'),
        headFill: style('Box2', 'backgroundColor'),
        rupees: style('Text20', 'color'),
        opening: style('Text31', 'color'),
        text: sheet.innerText.replace(/\s+/g, ' '),
      };
    }),
  );

export const salesOrderPrintLayoutCases = ({
  C,
  createOrder,
  openRecentOrders,
  listRow,
  ADVANCE,
}) => [
  C(
    'print.a4-layout-foot',
    'T16',
    'output',
    'G393: on A4 the order totals stand at the foot of the page above Rupees, the item columns end at the totals and the frame closes below Delevery, with the grey head row and the blue captions; 1, 12 and 40 items, with and without an advance, cash + cheque + card, a long description; G394 mend: the grey head row is grey in a real PDF printed without background graphics',
    async (ctx) => {
      const { page } = await ctx.session();
      const saved = page.waitForRequest(
        (r) => new URL(r.url()).pathname === '/api/sales-orders' && r.method() === 'POST',
      );
      const one = await createOrder(ctx, page, { advance: ADVANCE });
      const request = await saved;
      const body = JSON.parse(request.postData());
      const headers = Object.fromEntries(
        Object.entries(request.headers()).filter(
          ([name]) => !['content-length', 'idempotency-key', 'cookie'].includes(name),
        ),
      );
      // The variants are the same order saved again through the same route, with other lines and tenders.
      const variant = async (change) => {
        const next = change(structuredClone(body));
        delete next.requestedVchNo;
        const response = await page.request.post(request.url(), {
          data: next,
          headers: { ...headers, 'idempotency-key': randomUUID() },
        });
        assert.equal(response.status(), 201, await response.text());
        const answer = await response.json();
        if (answer.vchNo == null)
          throw new Error(`variant saved as ${JSON.stringify(answer).slice(0, 400)}`);
        return String(answer.vchNo).padStart(5, '0');
      };
      const lines = (count, remark) =>
        Array.from({ length: count }, (_, index) => ({
          ...body.lines[0],
          srNo: index + 1,
          ...(remark ? { remark } : {}),
        }));
      const orders = {
        'one-item-cash': one,
        'twelve-cash-cheque-card': await variant((o) => ({
          ...o,
          lines: lines(12),
          advanceAmount: 1000,
          chequeAmount: 2000,
          bankAc: PARTIES.bank.code,
          chequeNo: '123456',
          cardAmount: 1500,
          cardAc: PARTIES.bank.code,
        })),
        'forty-no-advance': await variant((o) => ({ ...o, lines: lines(40), advanceAmount: 0 })),
        'long-description': await variant((o) => ({
          ...o,
          lines: lines(1, LONG),
          vchDesc: LONG,
        })),
      };
      await openRecentOrders(page);
      const row = listRow(page, one);
      await row.waitFor();
      const href = await row.getByRole('link', { name: 'Print', exact: true }).getAttribute('href');
      const printed = await page.context().newPage();
      await printed.setViewportSize({ width: 794, height: 1123 });
      await printed.emulateMedia({ media: 'print' });
      const seen = {};
      for (const [name, vchNo] of Object.entries(orders)) {
        const answer = await printed.goto(href.replace(/vchNo=[^&]*/, `vchNo=${vchNo}`));
        if (!answer.ok())
          throw new Error(`${name} print: ${answer.status()} ${await answer.text()}`);
        await printed.locator('article.order-page').first().waitFor();
        await ctx.shot(printed, `a4-${name}`);
        const sheets = await measure(printed);
        const last = sheets.at(-1);
        // A4 sheet: 297 mm = 1122.5 px, the page footer ends at its foot less the xml's 24 px bottom margin.
        for (const sheet of sheets) {
          assert.ok(Math.abs(sheet.sheet - 1122) <= 1, `${name}: sheet ${sheet.sheet} px`);
          assert.ok(
            Math.abs(sheet.footerBottom - 1098) <= 1,
            `${name}: footer ${sheet.footerBottom}`,
          );
          assert.equal(sheet.headFill, 'rgb(192, 192, 192)', `${name}: head row`);
          assert.ok(
            Math.abs(sheet.frameBottom - (sheet.footerTop + 49)) <= 1,
            `${name}: frame ${sheet.frameBottom} / footer ${sheet.footerTop}`,
          );
        }
        // The totals (the last 'print at bottom' band) touch the page footer, far below the last item of a short order.
        assert.ok(
          Math.abs(last.lastBand - last.footerTop) <= 1,
          `${name}: ${JSON.stringify(last)}`,
        );
        assert.ok(Math.abs(last.columnBottom - (last.totalsTop + 1)) <= 1, `${name}: columns`);
        assert.equal(last.rupees, 'rgb(0, 0, 128)');
        assert.match(last.text, /Net Amount :/);
        for (const sheet of sheets.slice(0, -1)) {
          assert.equal(sheet.totalsTop, null, `${name}: totals only on the last sheet`);
          assert.ok(Math.abs(sheet.columnBottom - sheet.footerTop) <= 1, `${name}: columns run on`);
        }
        seen[name] = {
          vchNo,
          sheets: sheets.length,
          totalsTop: last.totalsTop,
          footerTop: last.footerTop,
        };
      }
      // G394 (the Mac's mend, 1 Jan 2027): the grey head row (Box2, Silver) reaches the paper in a real PDF printed
      // without background graphics.
      await printed.goto(href.replace(/vchNo=[^&]*/, `vchNo=${orders['one-item-cash']}`));
      await printed.locator('article.order-page').first().waitFor();
      const pdf = await pdfGrey(
        ctx,
        printed,
        'article.order-page [data-object="Box2"]',
        'a4-head-row',
      );
      assert.ok(pdf.grey >= 0.7, `the order head row is Silver on paper: ${JSON.stringify(pdf)}`);
      seen.pdfWithoutBackgrounds = pdf;
      await printed.close();
      assert.equal(seen['one-item-cash'].sheets, 1);
      assert.equal(seen['twelve-cash-cheque-card'].sheets, 1);
      assert.equal(seen['forty-no-advance'].sheets, 3); // 15 items a sheet: each item line and its remark band
      return {
        observation: `A4 order prints: ${JSON.stringify(seen)}`,
        expected:
          'each order on A4, totals against the page footer at the foot of its last sheet, columns ending there',
        output: { orders: seen },
      };
    },
    {
      expected: {
        totals: 'at the foot of the last A4 sheet, directly above Rupees',
        columns: 'end at the totals; on an earlier sheet at the page footer',
        colours: 'Silver head row, Navy captions',
      },
    },
  ),
];
