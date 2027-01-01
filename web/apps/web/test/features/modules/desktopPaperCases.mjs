import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const apiRequire = createRequire(new URL('../../../../api/package.json', import.meta.url));

/**
 * G394 (decided by the Mac, 1 Jan 2027): the prints on the desktop's paper (apps/api/src/modules/documents/
 * desktopPaper.ts). Each sheet is measured in the browser: the frame closed on its four sides, the grey head row, the
 * lines of the sheet, the column rules running down to the totals band, the totals band at the foot of the last sheet
 * only, the head and the page number repeated.
 */
export async function measurePaper(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.dp-sheet')].map((sheet) => {
      const box = (el) => (el ? el.getBoundingClientRect() : null);
      const style = (el) => (el ? getComputedStyle(el) : null);
      const frame = sheet.querySelector('.dp-frame');
      const f = style(frame);
      const items = sheet.querySelector('.dp-items');
      const fill = sheet.querySelector('tr.dp-fill');
      const tfoot = sheet.querySelector('tfoot');
      const th = sheet.querySelector('.dp-items th');
      const afterItems = items?.nextElementSibling;
      return {
        sheetWidth: Math.round(box(sheet).width),
        pageWidth: Math.round(box(sheet.querySelector('.dp-page')).width * 100) / 100,
        frameSides: ['Top', 'Right', 'Bottom', 'Left'].map(
          (side) => `${f[`border${side}Width`]} ${f[`border${side}Style`]}`,
        ),
        frameRadius: f.borderTopLeftRadius,
        headRow: th ? style(th).backgroundColor : null,
        lines: sheet.querySelectorAll('.dp-items tbody tr:not(.dp-fill)').length,
        rule: fill ? style(fill.cells[1] ?? fill.cells[0]).borderLeftWidth : null,
        fillBottom: fill ? Math.round(box(fill).bottom) : null,
        tfootTop: tfoot ? Math.round(box(tfoot).top) : null,
        tfootBottom: tfoot ? Math.round(box(tfoot).bottom) : null,
        itemsBottom: items ? Math.round(box(items).bottom) : null,
        footTop: afterItems ? Math.round(box(afterItems).top) : null,
        frameBottom: Math.round(box(frame).bottom),
        page: sheet.querySelector('.dp-pg')?.textContent ?? null,
        text: sheet.textContent.replace(/\s+/g, ' '),
      };
    }),
  );
}

/** The paper's own promises for every sheet; `lines` is the lines expected on each sheet. */
export function assertPaper(sheets, { lines, head = [], rounded = false, pageNumbers = true }) {
  assert.deepEqual(
    sheets.map((s) => s.lines),
    lines,
    'the lines split over the sheets as Crystal places them',
  );
  sheets.forEach((s, i) => {
    const last = i === sheets.length - 1;
    const where = `sheet ${i + 1} of ${sheets.length}`;
    assert.equal(s.sheetWidth, 794, `${where}: an A4 sheet, 210 mm`);
    assert.deepEqual(s.frameSides, Array(4).fill('2px solid'), `${where}: the frame is closed`);
    assert.equal(s.frameRadius !== '0px', rounded, `${where}: frame corners`);
    for (const text of head) assert.ok(s.text.includes(text), `${where}: the head repeats ${text}`);
    if (pageNumbers) assert.equal(s.page, String(i + 1), `${where}: page number`);
    if (s.headRow === null) return;
    assert.equal(s.headRow, 'rgb(192, 192, 192)', `${where}: the head row is Silver`);
    assert.equal(s.rule, '1px', `${where}: the column rules run through the filler row`);
    assert.ok(
      Math.abs(s.itemsBottom - s.footTop) <= 1,
      `${where}: the item box fills down to the foot`,
    );
    if (last) {
      assert.ok(s.tfootTop !== null, `${where}: the totals band is on the last sheet`);
      assert.ok(
        Math.abs(s.fillBottom - s.tfootTop) <= 1,
        `${where}: the rules reach the totals band`,
      );
      assert.ok(
        Math.abs(s.tfootBottom - s.itemsBottom) <= 1,
        `${where}: the totals band at the foot`,
      );
    } else {
      assert.equal(s.tfootTop, null, `${where}: no totals before the last sheet`);
      assert.ok(Math.abs(s.fillBottom - s.itemsBottom) <= 1, `${where}: the rules reach the foot`);
    }
  });
}

/** One picture a sheet, as printed: print media, 794 px wide, each A4 sheet alone (1123 px). */
export async function shootSheets(ctx, page, name) {
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  const count = await page.locator('.dp-sheet').count();
  for (let i = 0; i < count; i++) {
    await page.evaluate((keep) => {
      document.querySelectorAll('.dp-sheet').forEach((s, j) => {
        s.style.display = j === keep ? '' : 'none';
      });
    }, i);
    await ctx.shot(page, `${name}-sheet${i + 1}`);
  }
  await page.evaluate(() =>
    document.querySelectorAll('.dp-sheet').forEach((s) => {
      s.style.display = '';
    }),
  );
  await page.emulateMedia({ media: 'screen' });
  return count;
}

/** Mock company lines for the pictures (no real address), put back after the case. */
const MOCK_HEAD = {
  CO_ADD1: '12, MOCK ARCADE',
  CO_ADD2: 'STATION ROAD',
  CO_ADD3: 'NEAR CITY GARDEN',
  CO_CITY: 'AHMEDABAD',
  CO_GST_NO: '24AAAAA0000A1Z5',
};

export async function withCompanyHead(ctx, run) {
  const columns = Object.keys(MOCK_HEAD);
  const list = columns.map((c) => `"${c}"`).join(',');
  const [before] = await ctx.rows(
    `SELECT ${list} FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  const set = (values) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET ${columns.map((c, i) => `"${c}"=$${i + 2}`).join(',')} WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
      ...columns.map((c) => values[c] ?? null),
    );
  await set(MOCK_HEAD);
  try {
    return await run();
  } finally {
    await set(before ?? {});
  }
}

/**
 * The Mac's second mend (1 Jan 2027): nothing of a printed text is cut. Every cell of the item box and every wrapping
 * text (`.w`) shows all of itself (its scroll size within its box), stays inside the frame, and the frame does not grow
 * the page: each sheet is still one A4 page.
 */
export async function measureCuts(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.dp-sheet')].map((sheet) => {
      const frame = sheet.querySelector('.dp-frame').getBoundingClientRect();
      const pageBox = sheet.querySelector('.dp-page');
      const cut = [...sheet.querySelectorAll('.dp-items td, .w')]
        .filter(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 ||
            el.scrollHeight > el.clientHeight + 1 ||
            (el.textContent.trim() &&
              (el.getBoundingClientRect().right > frame.right - 1 ||
                el.getBoundingClientRect().bottom > frame.bottom - 1)),
        )
        .map((el) => el.textContent.trim().slice(0, 40));
      const rows = [...sheet.querySelectorAll('.dp-items tbody tr:not(.dp-fill)')].map((tr) => ({
        name: tr.cells[1]?.textContent.trim() ?? '',
        height: Math.round(tr.getBoundingClientRect().height * 100) / 100,
      }));
      const desc = sheet.querySelector('.tgc-desc .w');
      return {
        cut,
        rows,
        pageHeight: Math.round(pageBox.getBoundingClientRect().height * 100) / 100,
        pageMin: parseFloat(pageBox.style.minHeight),
        sheetHeight: Math.round(sheet.getBoundingClientRect().height),
        desc: desc
          ? {
              lines: Math.round(desc.getBoundingClientRect().height / 14),
              inFrame:
                desc.getBoundingClientRect().bottom <= frame.bottom - 2 &&
                desc.getBoundingClientRect().right <= frame.right - 2,
            }
          : null,
      };
    }),
  );
}

/**
 * The Mac's first mend (1 Jan 2027): the grey reaches the paper. The page is printed to a real PDF without background
 * graphics (`printBackground: false`, the browser's default), its first page rendered by PDFium at 96 dpi, and the pixels
 * inside the box of `selector` (on the first sheet) counted: most of them are the xml's Silver. A crop of the rendered
 * page around the box is kept as a picture.
 */
export async function pdfGrey(ctx, page, selector, name) {
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  const box = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
  }, selector);
  const pdf = await page.pdf({ printBackground: false, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  const { PDFiumLibrary } = apiRequire('@hyzyla/pdfium');
  const pdfium = await PDFiumLibrary.init();
  try {
    const doc = await pdfium.loadDocument(pdf);
    try {
      const first = doc.getPage(0);
      const size = first.getOriginalSize();
      const width = Math.round((size.originalWidth * 96) / 72);
      const height = Math.round((size.originalHeight * 96) / 72);
      const image = await first.render({ width, height, render: async ({ data }) => data });
      const at = (x, y) => (y * image.width + x) * 4;
      let grey = 0;
      let all = 0;
      const seen = {};
      for (let y = Math.ceil(box.y) + 2; y < Math.floor(box.y + box.h) - 2; y += 1)
        for (let x = Math.ceil(box.x) + 2; x < Math.floor(box.x + box.w) - 2; x += 1) {
          const i = at(x, y);
          const [r, g, b] = [image.data[i], image.data[i + 1], image.data[i + 2]];
          all += 1;
          if ([r, g, b].every((c) => Math.abs(c - 192) <= 8)) grey += 1;
          const key = `rgb(${r}, ${g}, ${b})`;
          seen[key] = (seen[key] ?? 0) + 1;
        }
      const sharp = apiRequire('sharp');
      const top = Math.max(0, Math.floor(box.y) - 40);
      const crop = await sharp(Buffer.from(image.data), {
        raw: { width: image.width, height: image.height, channels: 4 },
      })
        .extract({
          left: 0,
          top,
          width: image.width,
          height: Math.min(image.height - top, Math.ceil(box.h) + 80),
        })
        .png()
        .toBuffer();
      const view = await page.context().newPage();
      try {
        await view.setViewportSize({ width: image.width, height: Math.ceil(box.h) + 80 });
        await view.setContent(
          `<body style="margin:0"><img style="display:block" src="data:image/png;base64,${crop.toString('base64')}"></body>`,
        );
        await ctx.shot(view, `${name}-pdf-no-background`);
      } finally {
        await view.close();
      }
      const main = Object.entries(seen).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return {
        pages: doc.getPageCount(),
        grey: Math.round((grey / all) * 1000) / 1000,
        main,
        pdfBytes: pdf.length,
      };
    } finally {
      doc.destroy();
    }
  } finally {
    pdfium.destroy();
  }
}
