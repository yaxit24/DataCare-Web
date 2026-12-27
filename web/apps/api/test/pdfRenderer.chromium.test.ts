import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  everyPage,
  pdfRenderFailure,
  PdfRenderLimitError,
  PdfRendererBusyError,
  PdfRenderTimeoutError,
  PlaywrightPdfRenderer,
  type PdfRenderInspection,
} from '../src/modules/reports/render.js';

/**
 * N54 / G32 on real headless Chromium (installed in CI by the quality job). Stored business text reaches the
 * renderer inside server-built documents, so the renderer must not run scripts or make network requests even
 * when such text slips past escaping. A local HTTP server stands in for an internal service (for example the
 * cloud metadata endpoint) and counts every request it receives.
 */
describe('isolated PDF renderer (real Chromium)', () => {
  let server: Server;
  let hits: string[] = [];
  let origin = '';

  beforeAll(async () => {
    server = createServer((req, res) => {
      hits.push(String(req.url));
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('runs no script and lets no request leave the page, while embedded data images still render', async () => {
    hits = [];
    let inspection: PdfRenderInspection | undefined;
    let ran: unknown = 'not-read';
    const renderer = new PlaywrightPdfRenderer({
      inspect: async (page) => {
        ran = await page.evaluate("document.body.getAttribute('data-ran')");
      },
      onInspection: (seen) => (inspection = seen),
    });
    const pixel =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const pdf = await renderer.render(`<!doctype html><html><head>
      <link rel="stylesheet" href="${origin}/style.css">
      <script src="${origin}/script.js"></script>
      </head><body>
      <script>document.body.setAttribute('data-ran', 'yes')</script>
      <img src="${origin}/remote.png"><iframe src="${origin}/frame"></iframe>
      <img src="${pixel}"><p>Static content</p></body></html>`);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(ran).toBeNull();
    expect(hits).toEqual([]);
    expect(inspection?.blockedRequests.length).toBeGreaterThan(0);
    for (const url of inspection?.blockedRequests ?? []) expect(url.startsWith(origin)).toBe(true);
  }, 30_000);

  it('has a glyph for the Gujarati, Hindi and rupee text of a bill, not one empty box for all', async () => {
    const shapes: string[] = [];
    const letters = ['અ', 'ક', 'બ', 'આ', 'क', 'ब', '₹', '\u{10ffff}'];
    const renderer = new PlaywrightPdfRenderer({
      inspect: async (page) => {
        for (const el of await page.locator('b').all())
          shapes.push((await el.screenshot()).toString('base64'));
      },
    });
    await renderer.render(
      `<body style="font:40px Arial,Helvetica,sans-serif">${letters
        .map((l) => `<p><b style="display:inline-block;width:80px;height:60px">${l}</b></p>`)
        .join('')}</body>`,
    );
    // A letter without a font is the box the unassigned last character shows.
    expect(new Set(shapes).size).toBe(letters.length);
  }, 30_000);

  it('refuses oversized HTML before starting a browser (413)', async () => {
    const renderer = new PlaywrightPdfRenderer({ limits: { maxHtmlBytes: 1024 } });
    const error = await renderer.render('x'.repeat(1025)).catch((e) => e);
    expect(error).toBeInstanceOf(PdfRenderLimitError);
    expect(pdfRenderFailure(error)).toMatchObject({
      status: 413,
      body: { error: 'html-too-large' },
    });
  });

  it('refuses an oversized PDF (422)', async () => {
    const renderer = new PlaywrightPdfRenderer({ limits: { maxPdfBytes: 100 } });
    const error = await renderer
      .render('<p>more than one hundred bytes of PDF</p>')
      .catch((e) => e);
    expect(error).toBeInstanceOf(PdfRenderLimitError);
    expect(pdfRenderFailure(error)).toMatchObject({
      status: 422,
      body: { error: 'pdf-too-large' },
    });
  }, 30_000);

  it('stops a render that exceeds its time limit (retryable 503)', async () => {
    const renderer = new PlaywrightPdfRenderer({ limits: { timeoutMs: 1 } });
    const error = await renderer.render('<p>slow</p>').catch((e) => e);
    expect(error).toBeInstanceOf(PdfRenderTimeoutError);
    expect(pdfRenderFailure(error)).toMatchObject({
      status: 503,
      body: { error: 'pdf-render-timeout', retryable: true },
      retryAfter: 2,
    });
  }, 30_000);

  it('answers busy instead of queueing without bound (retryable 503)', async () => {
    const renderer = new PlaywrightPdfRenderer({ limits: { maxConcurrent: 1, maxQueued: 0 } });
    const first = renderer.render('<p>first</p>');
    const second = await renderer.render('<p>second</p>').catch((e) => e);
    expect(second).toBeInstanceOf(PdfRendererBusyError);
    expect(pdfRenderFailure(second)).toMatchObject({
      status: 503,
      body: { error: 'pdf-renderer-busy' },
    });
    expect((await first).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  }, 30_000);

  const longReport = (rows: number) => {
    const line = (i: number) =>
      `<tr><td>${i}</td><td>GOLD 22K ORNAMENT ${i % 97}</td><td class="n">${(i * 1.5).toFixed(2)}</td></tr>`;
    const lines = Array.from({ length: rows }, (_, i) => line(i));
    const half = Math.floor(rows / 3);
    return `<!doctype html><html><head><style>table{width:100%;border-collapse:collapse}td,th{border:1px solid #999}</style></head>
      <body><table><thead><tr><th>Sr</th><th>Item</th><th>Amount</th></tr></thead>
      <tbody class="a">${lines.slice(0, half).join('')}</tbody><tbody class="b">${lines.slice(half).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total</td><td>1</td></tr></tfoot></table></body></html>`;
  };

  it('prints a whole year in pieces: every row once and in order, one heading a piece, equal columns, one total', async () => {
    let seen: any;
    const renderer = new PlaywrightPdfRenderer({
      inspect: async (page) => {
        seen = await page.evaluate(`(() => {
          const tables = [...document.querySelectorAll('table')];
          const rows = [...document.querySelectorAll('tbody tr')];
          return {
            tables: tables.length,
            rows: rows.length,
            inOrder: rows.every((r, i) => r.cells[0].textContent === String(i)),
            heads: tables.every((t) => t.tHead && t.tHead.rows.length === 1),
            feet: tables.map((t) => (t.tFoot ? 1 : 0)).reduce((a, b) => a + b, 0),
            lastHasFoot: Boolean(tables.at(-1).tFoot),
            bodies: [...new Set([...document.querySelectorAll('tbody')].map((b) => b.className))],
            widths: new Set(tables.map((t) => [...t.tHead.rows[0].cells].map((c) => Math.round(c.getBoundingClientRect().width)).join())).size,
          };
        })()`);
      },
    });
    const pdf = await renderer.render(longReport(40_000));
    expect(seen).toEqual({
      tables: 40,
      rows: 40_000,
      inOrder: true,
      heads: true,
      feet: 1,
      lastHasFoot: true,
      bodies: ['a', 'b'],
      widths: 1,
    });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(400);
  }, 120_000);

  it('prints a total once, and cuts a long table under a heading of every page too (U428)', async () => {
    let seen: unknown;
    const renderer = new PlaywrightPdfRenderer({
      inspect: async (page) => {
        seen = await page.evaluate(`({
          foot: getComputedStyle(document.querySelector('tfoot')).display,
          head: getComputedStyle(document.querySelector('table.sheet').tHead).display,
          sheets: document.querySelectorAll('table.sheet').length,
          pieces: document.querySelectorAll('table.sheet table').length,
        })`);
      },
    });
    const table = /<body>(.*)<\/body>/s.exec(longReport(2_500))![1]!;
    await renderer.render(
      `<!doctype html><html><head></head><body>${everyPage('<h1>COMPANY</h1>', table)}</body></html>`,
    );
    // Chromium repeats a footer that stays a table-footer-group on every sheet.
    expect(seen).toEqual({
      foot: 'table-row-group',
      head: 'table-header-group',
      sheets: 1,
      pieces: 3,
    });
  }, 60_000);

  it('leaves a short report as it is', async () => {
    let tables = 0;
    const renderer = new PlaywrightPdfRenderer({
      inspect: async (page) => {
        tables = await page.evaluate("document.querySelectorAll('table').length");
      },
    });
    await renderer.render(longReport(900));
    expect(tables).toBe(1);
  }, 30_000);
});
