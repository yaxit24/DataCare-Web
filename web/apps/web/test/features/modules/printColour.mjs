import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

const apiRequire = createRequire(new URL('../../../../api/package.json', import.meta.url));

/**
 * G396 (decided by the Mac, 1 Jan 2027): a print keeps its head row without "Background graphics". G394b printed a web
 * bill to a real PDF with `printBackground: false` (the browser's default) and the blue head row of the items table
 * (docChrome.ts DOC_CSS, `#0b5cab` with white captions) printed white on white. Every print page now carries
 * `print-color-adjust:exact` (apps/api/test/printColourAdjust.test.ts holds the list of prints).
 *
 * `headRowOnPaper` opens a print page, reads the head row's fill from the page (`selector`, the first head cell), prints
 * the page to a real PDF without background graphics, renders its first page with PDFium at 96 dpi (as G394's pdfGrey),
 * and finds the head row on the paper by its fill: the first band of rows where the fill runs across. Inside that band
 * it counts the caption pixels (far from the fill: white on blue, black on grey). A crop around the band is kept as a
 * picture. Before the line the band is not found at all: the paper is white where the head row stands.
 */
export async function headRowOnPaper(ctx, page, url, selector, name) {
  const response = await page.goto(url);
  assert.equal(response.status(), 200, `${name}: ${url}`);
  await page.setViewportSize({ width: 794, height: 1123 });
  const head = await page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const fill = getComputedStyle(el).backgroundColor;
      const rgb = fill.match(/\d+/g).slice(0, 3).map(Number);
      const row = el.closest('tr');
      // The width the fill runs across on its row: the cells of the row that share it.
      const wide = [...row.cells]
        .filter((cell) => getComputedStyle(cell).backgroundColor === fill)
        .reduce((sum, cell) => sum + cell.getBoundingClientRect().width, 0);
      return { rgb, wide, text: row.textContent.replace(/\s+/g, ' ').trim() };
    });
  await page.emulateMedia({ media: 'print' });
  // Where the row stands in the print layout: the crop is taken there when its fill is not on the paper.
  const printedY = await page
    .locator(selector)
    .first()
    .evaluate((el) => Math.round(el.closest('tr').getBoundingClientRect().top + scrollY));
  const pdf = await page.pdf({ printBackground: false, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  const { PDFiumLibrary } = apiRequire('@hyzyla/pdfium');
  const pdfium = await PDFiumLibrary.init();
  try {
    const doc = await pdfium.loadDocument(pdf);
    try {
      const first = doc.getPage(0);
      const size = first.getOriginalSize();
      const image = await first.render({
        width: Math.round((size.originalWidth * 96) / 72),
        height: Math.round((size.originalHeight * 96) / 72),
        render: async ({ data }) => data,
      });
      const { width, height, data } = image;
      const px = (x, y) => {
        const i = (y * width + x) * 4;
        return [data[i], data[i + 1], data[i + 2]];
      };
      const near = (c, tol) => c.every((v, k) => Math.abs(v - head.rgb[k]) <= tol);
      // A row of the paper belongs to the head row when the fill runs across at least half the width it has on the screen.
      const filled = [];
      for (let y = 0; y < height; y += 1) {
        let n = 0;
        for (let x = 0; x < width; x += 1) if (near(px(x, y), 6)) n += 1;
        filled.push(n);
      }
      // The first run of such rows at least 8 px high: a rule in the fill's colour (the blue line under the company
      // head, 2 px) is not the head row.
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < height && top < 0; y += 1) {
        if (filled[y] < head.wide / 2) continue;
        let end = y;
        while (end + 1 < height && filled[end + 1] >= head.wide / 4) end += 1;
        if (end - y + 1 >= 8) [top, bottom] = [y, end];
        y = end;
      }
      let band = null;
      let captions = 0;
      let fill = 0;
      if (top >= 0) {
        let left = width;
        let right = 0;
        for (let y = top; y <= bottom; y += 1)
          for (let x = 0; x < width; x += 1)
            if (near(px(x, y), 6)) {
              left = Math.min(left, x);
              right = Math.max(right, x);
            }
        band = { top, bottom, left, right, height: bottom - top + 1 };
        for (let y = top; y <= bottom; y += 1)
          for (let x = left; x <= right; x += 1) {
            const c = px(x, y);
            if (near(c, 6)) fill += 1;
            else if (c.reduce((s, v, k) => s + Math.abs(v - head.rgb[k]), 0) >= 150) captions += 1;
          }
      }
      const cropTop = Math.max(0, (band ? band.top : printedY) - 50);
      const cropHeight = Math.min(height - cropTop, (band ? band.height : 30) + 110);
      const sharp = apiRequire('sharp');
      const crop = await sharp(Buffer.from(data), { raw: { width, height, channels: 4 } })
        .extract({ left: 0, top: cropTop, width, height: cropHeight })
        .png()
        .toBuffer();
      const view = await page.context().newPage();
      try {
        await view.setViewportSize({ width, height: cropHeight });
        await view.setContent(
          `<body style="margin:0"><img style="display:block" src="data:image/png;base64,${crop.toString('base64')}"></body>`,
        );
        await ctx.shot(view, `${name}-pdf-no-background-head-row`);
      } finally {
        await view.close();
      }
      const area = band ? (band.right - band.left + 1) * band.height : 1;
      return {
        name,
        headFill: `rgb(${head.rgb.join(', ')})`,
        headText: head.text.slice(0, 120),
        band,
        fillShare: Math.round((fill / area) * 1000) / 1000,
        captionPixels: captions,
        pages: doc.getPageCount(),
        pdfBytes: pdf.length,
      };
    } finally {
      doc.destroy();
    }
  } finally {
    pdfium.destroy();
  }
}

/** The head row stands on the paper: its fill found as a band of the row's height, with the captions inside it. */
export function assertHeadRowKept(found) {
  assert.ok(found.band, `${found.name}: the head row's fill ${found.headFill} is on the paper`);
  assert.ok(
    found.band.height >= 10,
    `${found.name}: the band is a row high (${found.band.height} px)`,
  );
  assert.ok(found.fillShare >= 0.5, `${found.name}: the fill covers the band (${found.fillShare})`);
  assert.ok(
    found.captionPixels >= 50,
    `${found.name}: the captions show (${found.captionPixels} px)`,
  );
}

const today = () => businessToday();
const LINE = {
  itCode: ITEMS.gold.code,
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  touch: 100,
  metalAmount: 1000,
};
const no = async (response) => {
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
};

/** Mock company lines for the pictures (no real address), put back after the case. */
const MOCK_HEAD = {
  CO_ADD1: '12, MOCK ARCADE',
  CO_ADD2: 'STATION ROAD',
  CO_CITY: 'MOCKPUR',
  CO_GST_NO: '24AAAAA0000A1Z5',
};
async function withCompanyHead(ctx, run) {
  const columns = Object.keys(MOCK_HEAD);
  const where = `tenant_id=$1 AND "CO_CODE"='01'`;
  const [before] = await ctx.rows(
    `SELECT ${columns.map((c) => `"${c}"`).join(',')} FROM "CO_MAST" WHERE ${where}`,
  );
  const put = (values) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET ${columns.map((c, i) => `"${c}"=$${i + 2}`).join(',')} WHERE ${where}`,
      ctx.tenantId,
      ...columns.map((c) => values[c] ?? null),
    );
  await put(MOCK_HEAD);
  try {
    return await run();
  } finally {
    await put(before ?? {});
  }
}

/** The test shop has the Credit Note book switched off (fixtures/catalogue.mjs); the case needs it in use. */
const useCreditNote = (ctx, on) =>
  ctx.owner.$executeRawUnsafe(
    `UPDATE "BOOK_DATA" SET "CUR_USE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='346'`,
    ctx.tenantId,
    on ? 'Y' : 'N',
  );

/**
 * G396: four bills of the web's docShell page printed to a real PDF without background graphics: the sale on
 * SalesBillA4Gst, the Credit Note (346, SalesRtnA4Gst), a purchase (PR) and a cash receipt (RCT, CashBankBill). Each
 * head row keeps its fill and its captions.
 */
export async function billHeadRows(ctx) {
  const { page } = await ctx.session();
  const party = PARTIES.local.code;
  const tax = { taxRatePct: 3, taxCode: '10', interState: false };
  await useCreditNote(ctx, true);
  try {
    return await withCompanyHead(ctx, async () => {
      const sale = await no(
        await page.request.post('/api/sales', {
          data: { coBook: 'SL', acCode: party, vchDate: today(), ...tax, lines: [LINE] },
        }),
      );
      const note = await no(
        await page.request.post('/api/sales-returns?coBook=346', {
          data: { acCode: party, vchDate: today(), ...tax, lines: [LINE] },
        }),
      );
      const purchase = await no(
        await page.request.post('/api/purchases', {
          data: { coBook: 'PR', acCode: party, vchDate: today(), ...tax, lines: [LINE] },
        }),
      );
      const receipt = await no(
        await page.request.post('/api/receipts', {
          data: { coBook: 'RCT', partyAc: party, amount: 5000, mode: 'cash', vchDate: today() },
        }),
      );
      const prints = [
        ['sale-A4Gst', `/api/sales/${sale}/print?coBook=SL&format=html&copy=O&file=SalesBillA4Gst`],
        ['credit-note-346', `/api/sales-returns/${note}/print?coBook=346&format=html`],
        ['purchase-PR', `/api/purchases/${purchase}/print?coBook=PR&format=html`],
        [
          'receipt-RCT',
          `/api/finance/receipt-voucher?coBook=RCT&vchNo=${receipt}&format=html`,
          '.meta td.k',
        ],
      ];
      const found = [];
      // The receipt (CashBankBill) has no head row of items: its fill is the keys of the Vch Date / Vch No box.
      for (const [name, url, selector = 'table.items th'] of prints)
        found.push(await headRowOnPaper(ctx, page, url, selector, name));
      for (const f of found) assertHeadRowKept(f);
      for (const f of found.slice(0, 3))
        assert.equal(f.headFill, 'rgb(11, 92, 171)', `${f.name}: the blue head row of DOC_CSS`);
      return {
        observation: JSON.stringify(found),
        output: Buffer.from(JSON.stringify(found, null, 2)),
      };
    });
  } finally {
    await useCreditNote(ctx, false);
  }
}

/** A taxed sale on SL (3%, code 10) for the GST prints. */
export async function postTaxedSale(page) {
  return no(
    await page.request.post('/api/sales', {
      data: {
        coBook: 'SL',
        acCode: PARTIES.local.code,
        vchDate: today(),
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        lines: [LINE],
      },
    }),
  );
}
