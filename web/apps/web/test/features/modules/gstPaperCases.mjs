import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { businessToday } from '../fixtures/businessClock.mjs';

const apiRequire = createRequire(new URL('../../../../api/package.json', import.meta.url));

/**
 * G502 (Mac, 1 Jan 2027): the Gstr 1 and Gstr 2 paper as the March Gstr_1.xml / Gstr_2.xml draw it. The lab's A4
 * pictures (E-gstr1-a4-p1..p4) printed the full-period Grand Total at the foot of every page (a tfoot), the head as
 * loose text, a one-row tax head, the invoice number over two lines and Indian thousand separators; the desktop
 * (D10-gstr1-desk) prints none of that.
 *
 * The case seeds enough tax bills of the session year for a print of several A4 pages (a Sales book and a Purchase
 * book of its own, removed afterwards), presses Gstr 1 and Gstr 2 on the screen, keeps the PDF the browser saved and
 * reads it with PDFium: every page is kept as a picture at 96 dpi, whole, and its text tells on which page the Grand
 * Total stands. The HTML of the same request is laid out at the printed width to check the rest.
 */
const SALE_BOOK = 'ZG5';
const PURC_BOOK = 'ZG6';
const SALES = 44;
const PURCHASES = 34;

const cents2 = (v) => Math.round(v * 100) / 100;

async function seedBills(ctx, sale) {
  const book = (code, name, prefix) =>
    ctx.owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
       VALUES($1,'01',$2,$3,$4::text,$4::text,'T',$5,'Y')`,
      ctx.tenantId,
      sale.lc,
      code,
      name,
      prefix,
    );
  await book(SALE_BOOK, 'SALES', 'T1');
  await book(PURC_BOOK, 'PURCHASE', 'ZP');
  const row = (code, tran, vch, type, rate, net, sign, bill) => {
    const tax = cents2((net * rate) / 100);
    const total = type === 'IGST' ? net + tax : net + 2 * tax;
    return ctx.owner.$executeRawUnsafe(
      `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TRAN_TYPE","VCH_DATE","AC_CODE","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","DISC_AMT","TOT_AMT","TAX_SIGN","BILL_NO","ISR_NO")
       VALUES($1,'01',$2,$3,$4,$5,1,$6,$7,$8::date,'E2ELOC','91',$9,$10,$11,$12,0,$13,$14,$15,0)`,
      ctx.tenantId,
      sale.lc,
      sale.year,
      code,
      vch,
      tran === 'S' ? 'SALES' : 'PURCHASE',
      tran,
      sale.date,
      type,
      rate,
      net,
      tax,
      cents2(total),
      sign,
      bill,
    );
  };
  for (let i = 0; i < SALES; i += 1) {
    const vch = `9${String(i + 1).padStart(4, '0')}`;
    // The first bill is large (126975.00: 1,26,975.00 in the Indian grouping); the third is a minus line.
    const net = i === 0 ? 126975 : 30000 + i * 1037;
    const sign = i === 2 ? '-' : '+';
    if (i === 1) await row(SALE_BOOK, 'S', vch, 'IGST', 3, net, sign, '');
    else
      for (const type of ['CGST', 'SGST']) await row(SALE_BOOK, 'S', vch, type, 1.5, net, sign, '');
  }
  for (let i = 0; i < PURCHASES; i += 1) {
    const vch = `8${String(i + 1).padStart(4, '0')}`;
    for (const type of ['CGST', 'SGST'])
      await row(PURC_BOOK, 'P', vch, type, 1.5, 250000 + i * 713, '-', `ZG6-INV-${i + 1}`);
  }
}

/** Every page of the PDF: its text and its picture at 96 dpi (an A4 landscape page is 1123 x 794), kept whole. */
async function pdfPages(ctx, page, pdf, name) {
  const { PDFiumLibrary } = apiRequire('@hyzyla/pdfium');
  const sharp = apiRequire('sharp');
  const pdfium = await PDFiumLibrary.init();
  try {
    const doc = await pdfium.loadDocument(pdf);
    try {
      const pages = [];
      for (let i = 0; i < doc.getPageCount(); i += 1) {
        const sheet = doc.getPage(i);
        const size = sheet.getOriginalSize();
        const image = await sheet.render({
          width: Math.round((size.originalWidth * 96) / 72),
          height: Math.round((size.originalHeight * 96) / 72),
          render: async ({ data }) => data,
        });
        const png = await sharp(Buffer.from(image.data), {
          raw: { width: image.width, height: image.height, channels: 4 },
        })
          .flatten({ background: '#ffffff' })
          .png()
          .toBuffer();
        const view = await page.context().newPage();
        try {
          await view.setViewportSize({ width: image.width, height: image.height });
          await view.setContent(
            `<body style="margin:0"><img style="display:block" src="data:image/png;base64,${png.toString('base64')}"></body>`,
          );
          await ctx.shot(view, `${name}-a4-p${i + 1}`);
        } finally {
          await view.close();
        }
        pages.push({ text: sheet.getText(), width: image.width, height: image.height });
      }
      return pages;
    } finally {
      doc.destroy();
    }
  } finally {
    pdfium.destroy();
  }
}

/** The paper laid out at the printed width (A4 landscape less the 8 mm side margins: 281 mm, 1062 px). */
async function laidOut(page, query) {
  const sheet = await page.context().newPage();
  try {
    await sheet.setViewportSize({ width: 1062, height: 794 });
    const response = await sheet.goto(`/api/reports/gst-report/print?${query}&format=html`);
    assert.equal(response.status(), 200);
    await sheet.emulateMedia({ media: 'print' });
    return await sheet.evaluate(() => {
      const bills = document.querySelector('table.bills');
      const lineRows = [...bills.tBodies[0].rows];
      // One line: the text of the cell has one client rect (a wrapped number has two).
      const lines = (cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      };
      const head = [...bills.tHead.rows].map((tr) =>
        [...tr.cells].map((c) => ({
          text: c.textContent.replace(/\s+/g, ' ').trim(),
          colSpan: c.colSpan,
          rowSpan: c.rowSpan,
        })),
      );
      const form = document.querySelector('table.form');
      const formRows = [...form.rows].map((tr) =>
        [...tr.cells].map((c) => {
          const s = getComputedStyle(c);
          return {
            text: c.textContent.replace(/\s+/g, ' ').trim(),
            ruled: ['Top', 'Right', 'Bottom', 'Left'].every(
              (side) =>
                s[`border${side}Style`] === 'solid' && parseFloat(s[`border${side}Width`]) > 0,
            ),
          };
        }),
      );
      const grand = bills.tBodies[1];
      return {
        tfoot: bills.tFoot !== null,
        bodies: bills.tBodies.length,
        grandRows: grand ? grand.rows.length : 0,
        grandText: grand ? grand.textContent.replace(/\s+/g, ' ').trim() : '',
        invoices: lineRows.map((tr) => ({
          text: tr.cells[0].textContent,
          lines: lines(tr.cells[0]),
        })),
        cells: lineRows.flatMap((tr) => [...tr.cells].map((c) => c.textContent)),
        grandCells: grand ? [...grand.rows[0].cells].map((c) => c.textContent) : [],
        head,
        formRows,
      };
    });
  } finally {
    await sheet.close();
  }
}

export const gstPaperCases = (C, { openOn, pressPrintForm, cleanTax, printOracle, printedRow }) => [
  C(
    'print.gstr1-paper-as-gstr1-xml',
    'T16',
    'output',
    'G502 (Mac, 1 Jan 2027): Gstr_1.xml:1503-1608 the Grand Total is the ReportFooter (the PageFooter :1706-1709 is empty); :383-664 Box1, the head in ruled cells with {@CurMonth} in 3b; :817-1240 IGST/CGST/SGST over Rate/Amount (Line21) and the column rules (Invoice 240-1313); rpt_formats.json useThousandsSeparator false. Gstr_2.xml draws the same.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const today = businessToday();
      const [year] = await ctx.rows(
        `SELECT "CO_YEAR" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
            AND left("OP_DATE",10)::date<=$2::date AND "CL_DATE"::date>=$2::date ORDER BY "CO_YEAR" DESC LIMIT 1`,
        today,
      );
      assert(year, `a financial year holds ${today}`);
      const sale = { year: year.CO_YEAR, lc: '01', date: today };
      for (const book of [SALE_BOOK, PURC_BOOK]) await cleanTax(ctx, book);
      await seedBills(ctx, sale);
      const seen = {};
      try {
        await openOn(page);
        for (const [doc, label] of [
          ['gstr1', 'Gstr 1'],
          ['gstr2', 'Gstr 2'],
        ]) {
          const { query, download, html } = await pressPrintForm(page, label);
          const pdf = await readFile(await download.path());
          const pages = await pdfPages(ctx, page, pdf, doc);
          const paper = await laidOut(page, query.toString());
          const month = Number(query.get('toDate').slice(5, 7));
          const title = `YEAR : ${Number(query.get('fromDate').slice(0, 4))} / MONTH : ${month}`;

          // (1) No tfoot; one Grand Total, in its own body after the bills' body.
          assert.ok(!html.includes('<tfoot'), `${doc}: no tfoot`);
          assert.equal(html.match(/Grand Total :/g)?.length, 1, `${doc}: one Grand Total`);
          assert.match(
            html,
            /<tbody>[^]*<\/tbody><tbody class="grand"><tr class="total">[^]*?Grand Total :[^]*?<\/tbody><\/table>/,
            `${doc}: the Grand Total follows the last bill`,
          );
          assert.equal(paper.tfoot, false);
          assert.equal(paper.bodies, 2);
          assert.equal(paper.grandRows, 1);
          // (2) On the paper: several pages, the Grand Total on one of them only, the page of the last bill (a page
          // after it holds only the verification block, as the desktop's report footer runs on).
          assert.ok(pages.length >= 2, `${doc}: the seeded bills fill ${pages.length} pages`);
          const grandOn = pages.flatMap((p, i) => (/Grand\s*Total/.test(p.text) ? [i] : []));
          const lastBill = paper.invoices.at(-1).text.trim();
          const lastBillOn = pages.findLastIndex((p) => p.text.includes(lastBill));
          assert.deepEqual(
            grandOn,
            [lastBillOn],
            `${doc}: the Grand Total stands once, on the page of the last bill ${lastBill}`,
          );
          assert.ok(lastBillOn > 0, `${doc}: the last bill is past page 1`);
          // A4 landscape at 96 dpi, 297 x 210 mm: 1123 x 794 px, the PDF's points rounded (595 pt gives 793).
          pages.forEach((p, i) =>
            assert.ok(
              Math.abs(p.width - 1123) <= 1 && Math.abs(p.height - 794) <= 1,
              `${doc} page ${i + 1} is A4 landscape: ${p.width} x ${p.height}`,
            ),
          );
          // (3) Every invoice number on one line.
          const broken = paper.invoices.filter((cell) => cell.lines !== 1);
          assert.deepEqual(broken, [], `${doc}: every invoice number on one line`);
          // (4) No thousand separator in a bill or total cell, nor on the paper.
          const grouped = [...paper.cells, ...paper.grandCells].filter((t) => /\d,\d/.test(t));
          assert.deepEqual(grouped, [], `${doc}: no thousand separator`);
          assert.ok(
            !pages.some((p) => /\d,\d\d\d\.\d\d/.test(p.text)),
            `${doc}: no grouped figure on the paper`,
          );
          // (5) The two-row tax head under the band row.
          assert.equal(paper.head.length, 3, `${doc}: three head rows`);
          const spans = paper.head[1].filter((c) => c.colSpan === 2).map((c) => c.text);
          assert.deepEqual(spans, ['IGST', 'CGST', 'SGST']);
          assert.deepEqual(
            paper.head[1].filter((c) => c.rowSpan === 2).map((c) => c.text),
            ['Invoice', 'Date', 'Party Name', 'Gst No', 'Value OfGoods', 'Total', 'StateCode'],
          );
          assert.deepEqual(
            paper.head[2].map((c) => c.text),
            ['Rate', 'Amount', 'Rate', 'Amount', 'Rate', 'Amount'],
          );
          // (6) The head in ruled cells: the YEAR / MONTH band first, MONTH in the 3b label cell (Gstr 1).
          assert.deepEqual(
            paper.formRows[0].map((c) => c.text),
            [title],
          );
          assert.ok(
            paper.formRows.every((r) => r.every((c) => c.ruled)),
            `${doc}: every head cell is ruled`,
          );
          assert.equal(paper.formRows.length, doc === 'gstr1' ? 6 : 4, `${doc}: head rows`);
          if (doc === 'gstr1') {
            const b3 = paper.formRows[5];
            assert.deepEqual(
              b3.map((c) => c.text),
              ['b', `Aggregate Turnover - MONTH : ${month}`, ''],
            );
            assert.ok(html.includes('126975.00'), 'the large bill prints 126975.00');
          }
          // The figures are the SQL sums over TAX_DATA, as the G57 cases hold them.
          const oracle = await printOracle(ctx, {
            doc,
            year: sale.year,
            from: query.get('fromDate'),
            to: query.get('toDate'),
          });
          const total = printedRow(html, 'Grand Total :')
            .slice(1)
            .map((t) => (t === '' ? 0 : Number(t)));
          for (const [i, key] of [
            [0, 'goods'],
            [2, 'igst'],
            [4, 'cgst'],
            [6, 'sgst'],
            [7, 'total'],
          ])
            assert.ok(
              Math.abs(total[i] - oracle[key]) < 0.0051,
              `${doc} ${key}: ${total[i]} is not ${oracle[key]}`,
            );
          assert.equal(paper.invoices.length, oracle.lines, `${doc}: one line per bill group`);
          seen[doc] = {
            pages: pages.length,
            grandTotalOnPages: pages.flatMap((p, i) =>
              /Grand\s*Total/.test(p.text) ? [i + 1] : [],
            ),
            lines: paper.invoices.length,
            invoiceColumnOneLine: broken.length === 0,
            grandTotal: paper.grandCells.filter(Boolean),
          };
        }
        return {
          observation: JSON.stringify(seen),
          expected:
            'Grand Total once on the last page; invoice on one line; no separators; two-row tax head; ruled head',
          output: Buffer.from(JSON.stringify(seen, null, 2)),
        };
      } finally {
        for (const book of [SALE_BOOK, PURC_BOOK]) await cleanTax(ctx, book);
      }
    },
    { expected: { grandTotal: 'last page only', separators: 'none' } },
  ),
];
