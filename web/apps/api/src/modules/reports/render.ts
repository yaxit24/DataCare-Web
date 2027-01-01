import { companyWriteScope } from '../shared/companyWriteScope.js';
import { splitLongTables } from './longTables.js';
import type { Register } from './reports.js';

/**
 * Report rendering: open-source replacement for the desktop's Crystal Reports (.rpt) print pipeline.
 * Pure HTML templating (dataset → HTML string, fully testable) + PDF generation behind an injected
 * PdfRenderer. FakePdfRenderer emits real %PDF bytes for tests; PlaywrightPdfRenderer is the real
 * headless-Chromium renderer (guarded dynamic import/launch) — a drop-in once Chromium is installed.
 * No Windows / Crystal / .NET runtime.
 */

/** Escape text for safe HTML interpolation. */
export function escapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const money = (n: number): string =>
  Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d: Date | string | null): string => {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return escapeHtml(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

const PAGE_CSS = `body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px}
th{background:#eee;text-align:left}td.r,th.r{text-align:right}tfoot td{font-weight:bold;background:#f5f5f5}
h1{font-size:16px;margin:0 0 8px}.muted{color:#666}`;

function doc(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${PAGE_CSS}</style></head><body>${body}</body></html>`;
}

/** Render a sales/purchase register dataset to HTML (Req 19/20). */
export function renderRegisterHtml(
  title: string,
  register: Register,
  opts: { showGst?: boolean } = {},
): string {
  const showGst = opts.showGst ?? true;
  const head =
    `<tr><th>Date</th><th>Vch No</th><th>Bill No</th><th>Party</th>` +
    `<th class="r">Net</th><th class="r">Tax</th>` +
    (showGst ? `<th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th>` : '') +
    `<th class="r">Total</th></tr>`;
  const rows = register.rows
    .map(
      (r) =>
        `<tr><td>${fmtDate(r.vchDate)}</td><td>${escapeHtml(r.vchNo)}</td><td>${escapeHtml(r.billNo)}</td><td>${escapeHtml(r.party)}</td>` +
        `<td class="r">${money(r.netAmt)}</td><td class="r">${money(r.taxAmt)}</td>` +
        (showGst
          ? `<td class="r">${money(r.cgst)}</td><td class="r">${money(r.sgst)}</td><td class="r">${money(r.igst)}</td>`
          : '') +
        `<td class="r">${money(r.totAmt)}</td></tr>`,
    )
    .join('');
  const t = register.totals;
  const span = showGst ? 4 : 4;
  const foot =
    `<tr><td colspan="${span}">Total (${register.rows.length} rows)</td>` +
    `<td class="r">${money(t.netAmt)}</td><td class="r">${money(t.taxAmt)}</td>` +
    (showGst
      ? `<td class="r">${money(t.cgst)}</td><td class="r">${money(t.sgst)}</td><td class="r">${money(t.igst)}</td>`
      : '') +
    `<td class="r">${money(t.totAmt)}</td></tr>`;
  const body =
    register.rows.length === 0
      ? `<h1>${escapeHtml(title)}</h1><p class="muted">No records for the selected period.</p>`
      : `<h1>${escapeHtml(title)}</h1><table><thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>`;
  return doc(title, body);
}

export interface InvoiceView {
  sellerName: string;
  buyerName: string;
  billNo: string;
  vchDate: Date | string;
  items: { desc: string; qty: number; rate: number; amount: number }[];
  netAmt: number;
  taxAmt: number;
  totAmt: number;
  irn?: string;
  qr?: string;
}

/** Render a tax invoice to HTML (with IRN/QR when e-invoiced). */
export function renderInvoiceHtml(inv: InvoiceView): string {
  const items = inv.items
    .map(
      (it, i) =>
        `<tr><td>${i + 1}</td><td>${escapeHtml(it.desc)}</td><td class="r">${money(it.qty)}</td><td class="r">${money(it.rate)}</td><td class="r">${money(it.amount)}</td></tr>`,
    )
    .join('');
  const irn = inv.irn ? `<p class="muted">IRN: ${escapeHtml(inv.irn)}</p>` : '';
  const qr = inv.qr ? `<p class="muted">QR: ${escapeHtml(inv.qr)}</p>` : '';
  const body =
    `<h1>Tax Invoice ${escapeHtml(inv.billNo)}</h1>` +
    `<p><b>${escapeHtml(inv.sellerName)}</b> &rarr; ${escapeHtml(inv.buyerName)} &nbsp; <span class="muted">${fmtDate(inv.vchDate)}</span></p>` +
    `<table><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead>` +
    `<tbody>${items}</tbody>` +
    `<tfoot><tr><td colspan="4">Taxable</td><td class="r">${money(inv.netAmt)}</td></tr>` +
    `<tr><td colspan="4">Tax</td><td class="r">${money(inv.taxAmt)}</td></tr>` +
    `<tr><td colspan="4">Total</td><td class="r">${money(inv.totAmt)}</td></tr></tfoot></table>${irn}${qr}`;
  return doc(`Invoice ${inv.billNo}`, body);
}

export class PdfRendererUnavailableError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'PdfRendererUnavailableError';
  }
}

export interface PdfRenderer {
  render(html: string): Promise<Buffer>;
}

export interface PdfRendererReadiness {
  available: boolean;
  engine: 'playwright-chromium';
  error?: 'playwright-unavailable' | 'chromium-unavailable';
}

/**
 * Rendering limits and isolation (N54 / G32).
 *
 * Every document reaching Chromium is built by the server from its own data; no route accepts HTML from a
 * client any more. The renderer still treats that HTML as untrusted, because it carries stored business text
 * (party names, remarks, descriptions):
 *  - JavaScript is disabled and the context is offline. Every network request is aborted before the
 *    content is set, so a stored `<img src="http://…">` or `<link>` cannot reach the network or the
 *    instance metadata service. Embedded `data:` images (order photographs) still render.
 *  - A long document (a whole year's report) is cut into pieces (longTables.ts) and made one at a time.
 *  - HTML, output size and time are bounded, and at most `maxConcurrent` renders run at once.
 *  - Renders are queued per shop (FairGate): one shop runs at most `perShopConcurrent` at once, and the free places
 *    go to the shops in turn, so one shop's prints wait for its own queue while the other shops go on. Beyond
 *    `perShopQueued` waiting renders of one shop the server answers that shop 503 instead of queueing without limit.
 *  - Chromium's OS sandbox is opt-in with PDF_RENDERER_SANDBOX=1. It needs kernel support (user namespaces,
 *    or a seccomp profile inside containers) that has not been verified for the deployment image. Without it
 *    Playwright starts Chromium with --no-sandbox, as before.
 */
export interface PdfRenderLimits {
  maxHtmlBytes: number;
  maxPdfBytes: number;
  timeoutMs: number;
  maxConcurrent: number;
  maxQueued: number;
  /** Renders of one shop running at once, inside `maxConcurrent` (PDF_RENDER_PER_SHOP_CONCURRENT; all of it unless lowered). */
  perShopConcurrent: number;
  /** Renders of one shop waiting; its next one is answered busy (PDF_RENDER_PER_SHOP_QUEUED; `maxQueued` unless lowered). */
  perShopQueued: number;
  /** From this size on a document is a long one (a whole year's report): made one at a time, with its own time limit. */
  longHtmlBytes: number;
  longTimeoutMs: number;
  maxLongQueued: number;
}
const SERVER_RENDER_LIMITS = {
  maxHtmlBytes: 64 * 1024 * 1024,
  maxPdfBytes: 64 * 1024 * 1024,
  timeoutMs: 15_000,
  maxConcurrent: 2,
  maxQueued: 8,
  longHtmlBytes: 2 * 1024 * 1024,
  longTimeoutMs: 120_000,
  maxLongQueued: 3,
};

/**
 * The per-shop numbers a configuration may lower: a shop may take every place of the server unless they say less, so a
 * shop alone (single mode) prints as many at once, with as many waiting, as the server allows. The turn alone keeps the
 * shops fair (FairGate).
 */
const PER_SHOP_ENV = {
  perShopConcurrent: {
    name: 'PDF_RENDER_PER_SHOP_CONCURRENT',
    least: 1,
    most: SERVER_RENDER_LIMITS.maxConcurrent,
  },
  perShopQueued: {
    name: 'PDF_RENDER_PER_SHOP_QUEUED',
    least: 0,
    most: SERVER_RENDER_LIMITS.maxQueued,
  },
} as const;

const perShopValue = (
  env: Record<string, string | undefined>,
  key: keyof typeof PER_SHOP_ENV,
): number | undefined => {
  const { name, least, most } = PER_SHOP_ENV[key];
  const text = env[name]?.trim();
  if (!text) return undefined;
  const value = Number(text);
  return /^\d+$/.test(text) && value >= least && value <= most ? value : Number.NaN;
};

/** The configuration's per-shop numbers that are not whole numbers in their range (checked at start). */
export function pdfRenderLimitProblems(env: Record<string, string | undefined>): string[] {
  return (Object.keys(PER_SHOP_ENV) as Array<keyof typeof PER_SHOP_ENV>)
    .filter((key) => Number.isNaN(perShopValue(env, key)))
    .map((key) => {
      const { name, least, most } = PER_SHOP_ENV[key];
      return `${name} must be a whole number from ${least} to ${most}`;
    });
}

/** The render limits with the configuration's per-shop numbers; a missing or wrong one is the server's own. */
export function pdfRenderLimitsFrom(
  env: Record<string, string | undefined>,
): Readonly<PdfRenderLimits> {
  const value = (key: keyof typeof PER_SHOP_ENV, fallback: number) => {
    const given = perShopValue(env, key);
    return given === undefined || Number.isNaN(given) ? fallback : given;
  };
  return Object.freeze({
    ...SERVER_RENDER_LIMITS,
    perShopConcurrent: value('perShopConcurrent', SERVER_RENDER_LIMITS.maxConcurrent),
    perShopQueued: value('perShopQueued', SERVER_RENDER_LIMITS.maxQueued),
  });
}

export const PDF_RENDER_LIMITS: Readonly<PdfRenderLimits> = pdfRenderLimitsFrom(process.env);

/** The document is outside a size limit: 413 for oversized input, 422 for an oversized result. */
export class PdfRenderLimitError extends Error {
  constructor(
    readonly code: 'html-too-large' | 'pdf-too-large',
    readonly limitBytes: number,
  ) {
    super(`${code}: limit ${limitBytes} bytes`);
    this.name = 'PdfRenderLimitError';
  }
}

/** Too many renders are already running or waiting: retryable 503. */
export class PdfRendererBusyError extends Error {
  constructor() {
    super('pdf renderer busy');
    this.name = 'PdfRendererBusyError';
  }
}

/** The render did not finish within the time limit: retryable 503. */
export class PdfRenderTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`pdf render exceeded ${timeoutMs} ms`);
    this.name = 'PdfRenderTimeoutError';
  }
}

const chromiumLaunchOptions = (): Record<string, unknown> => ({
  ...(process.env.PDF_RENDERER_SANDBOX === '1' ? { chromiumSandbox: true } : {}),
  ...(process.env.CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
    : {}),
});

const loadPlaywright = async (): Promise<any> => {
  const moduleName = 'playwright';
  try {
    return await import(moduleName);
  } catch {
    throw new PdfRendererUnavailableError('playwright module is unavailable');
  }
};

let readinessCache: { expiresAt: number; result: PdfRendererReadiness } | undefined;

/** Launches the production browser, then caches the result briefly to keep /ready inexpensive. */
export async function playwrightRendererReadiness(now = Date.now()): Promise<PdfRendererReadiness> {
  if (readinessCache && readinessCache.expiresAt > now) return readinessCache.result;

  let result: PdfRendererReadiness;
  try {
    const playwright = await loadPlaywright();
    const browser = await playwright.chromium.launch(chromiumLaunchOptions());
    await browser.close();
    result = { available: true, engine: 'playwright-chromium' };
  } catch (error) {
    result = {
      available: false,
      engine: 'playwright-chromium',
      error:
        error instanceof PdfRendererUnavailableError
          ? 'playwright-unavailable'
          : 'chromium-unavailable',
    };
  }
  readinessCache = { expiresAt: now + 60_000, result };
  return result;
}

/** Deterministic fake renderer: emits minimal valid PDF bytes (no browser). For tests only. */
export class FakePdfRenderer implements PdfRenderer {
  async render(html: string): Promise<Buffer> {
    const text = `Report (${html.length} bytes of HTML)`;
    const pdf =
      `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n` +
      `2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n` +
      `3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\n` +
      `% ${text}\n%%EOF`;
    return Buffer.from(pdf, 'utf8');
  }
}

export type FairGateLimits = Pick<
  PdfRenderLimits,
  'maxConcurrent' | 'maxQueued' | 'perShopConcurrent' | 'perShopQueued'
>;

interface ShopLine {
  running: number;
  waiting: Array<() => void>;
  /** When the shop last took a place (0: not yet); the free place goes to the shop served longest ago. */
  served: number;
}

/**
 * A counting gate shared by shops: at most `maxConcurrent` holders at once, and at most `perShopConcurrent` of one shop.
 * A free place goes to the shops in turn (round robin), so a shop with many waiting renders is served once per round like
 * a shop with one. A shop may keep `perShopQueued` renders waiting; beyond that its next one is refused. When
 * `maxQueued` renders wait in all, only a shop that already has one running or waiting is refused: a shop with nothing in
 * the gate always gets its place in the line.
 */
export class FairGate {
  private active = 0;
  private waitingTotal = 0;
  /** The shops with a render running or waiting, in the order they came. */
  private readonly shops = new Map<string, ShopLine>();
  private tick = 0;

  constructor(private readonly limits: () => FairGateLimits) {}

  async acquire(shop: string): Promise<() => void> {
    const limits = this.limits();
    const line = this.line(shop);
    // A free place with no waiting shop that may take it (dispatch hands every other one out at once).
    if (this.active < limits.maxConcurrent && line.running < this.perShop(limits)) {
      this.take(line);
    } else {
      const busy = line.running > 0 || line.waiting.length > 0;
      if (
        line.waiting.length >= limits.perShopQueued ||
        (busy && this.waitingTotal >= limits.maxQueued)
      ) {
        this.forget(shop);
        throw new PdfRendererBusyError();
      }
      await new Promise<void>((resolve) => {
        line.waiting.push(resolve);
        this.waitingTotal += 1;
        this.dispatch();
      });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active -= 1;
      line.running -= 1;
      this.forget(shop);
      this.dispatch();
    };
  }

  /** What the gate holds now, for tests. */
  snapshot(): {
    active: number;
    waiting: number;
    shops: Record<string, { running: number; waiting: number }>;
  } {
    const shops: Record<string, { running: number; waiting: number }> = {};
    for (const [shop, line] of this.shops)
      shops[shop] = { running: line.running, waiting: line.waiting.length };
    return { active: this.active, waiting: this.waitingTotal, shops };
  }

  private perShop(limits: FairGateLimits): number {
    return Math.max(1, Math.min(limits.perShopConcurrent, limits.maxConcurrent));
  }

  private line(shop: string): ShopLine {
    let line = this.shops.get(shop);
    if (!line) {
      line = { running: 0, waiting: [], served: 0 };
      this.shops.set(shop, line);
    }
    return line;
  }

  /** The shop takes a place; it is now the shop served last. */
  private take(line: ShopLine): void {
    this.active += 1;
    line.running += 1;
    this.tick += 1;
    line.served = this.tick;
  }

  /** A shop with nothing running or waiting leaves the gate. */
  private forget(shop: string): void {
    const line = this.shops.get(shop);
    if (!line || line.running > 0 || line.waiting.length > 0) return;
    this.shops.delete(shop);
  }

  /** Give every free place to the shop served longest ago that has a render waiting and room of its own. */
  private dispatch(): void {
    const limits = this.limits();
    const perShop = this.perShop(limits);
    while (this.active < limits.maxConcurrent && this.waitingTotal > 0) {
      let next: ShopLine | undefined;
      for (const line of this.shops.values())
        if (
          line.waiting.length > 0 &&
          line.running < perShop &&
          (!next || line.served < next.served)
        )
          next = line;
      if (!next) return;
      const start = next.waiting.shift()!;
      this.waitingTotal -= 1;
      this.take(next);
      start();
    }
  }
}

/** The shop whose request asked for the render (the session's tenant); one shared line outside a request. */
export const renderShop = (): string => companyWriteScope()?.tenantId ?? '';

/** Observations of one render, for tests that prove the isolation. */
export interface PdfRenderInspection {
  /** Requests the page attempted; every one was aborted. */
  blockedRequests: string[];
  /** Read the rendered page before printing (JavaScript-off checks). */
  probe?: unknown;
}

/**
 * Real renderer: Playwright headless Chromium, isolated as described above. Uses a guarded dynamic import and
 * launch, so the codebase compiles and runs without the dependency; if Playwright or Chromium is unavailable
 * it throws PdfRendererUnavailableError.
 */
export class PlaywrightPdfRenderer implements PdfRenderer {
  /** A renderer with its own limits (tests) has its own gates; every other renderer is gated by `renderToPdf`. */
  private readonly gates?: { short: FairGate; long: FairGate };

  constructor(
    private readonly options: {
      preferCSSPageSize?: boolean;
      /** Tighter limits for one renderer (tests); defaults to PDF_RENDER_LIMITS. */
      limits?: Partial<PdfRenderLimits>;
      /** Test seam: read the page after content is set, before printing. */
      inspect?: (page: any, inspection: PdfRenderInspection) => Promise<void>;
      /** Test seam: receives what the page tried to load. */
      onInspection?: (inspection: PdfRenderInspection) => void;
    } = {},
  ) {
    if (options.limits) this.gates = renderGates(() => this.limits);
  }

  private get limits(): PdfRenderLimits {
    return { ...PDF_RENDER_LIMITS, ...this.options.limits };
  }

  async render(html: string): Promise<Buffer> {
    const limits = this.limits;
    const bytes = Buffer.byteLength(html, 'utf8');
    if (bytes > limits.maxHtmlBytes) {
      throw new PdfRenderLimitError('html-too-large', limits.maxHtmlBytes);
    }
    const long = bytes > limits.longHtmlBytes;
    const work = () =>
      this.renderIsolated(html, limits, long ? limits.longTimeoutMs : limits.timeoutMs);
    return this.gates ? throughGates(this.gates, long, work) : work();
  }

  private async renderIsolated(
    html: string,
    limits: PdfRenderLimits,
    timeoutMs: number,
  ): Promise<Buffer> {
    const playwright = await loadPlaywright();
    let browser: any;
    try {
      browser = await playwright.chromium.launch(chromiumLaunchOptions());
    } catch (error: any) {
      throw new PdfRendererUnavailableError(`chromium launch failed: ${error?.message ?? error}`);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PdfRenderTimeoutError(timeoutMs)), timeoutMs);
    });
    const inspection: PdfRenderInspection = { blockedRequests: [] };
    try {
      const work = (async () => {
        const context = await browser.newContext({
          javaScriptEnabled: false,
          offline: true,
          acceptDownloads: false,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await page.route('**/*', (route: any) => {
          inspection.blockedRequests.push(String(route.request().url()));
          return route.abort();
        });
        await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
        // Chromium prints a table's footer on every sheet; a total belongs under the last line, once.
        await page.evaluate(
          "document.head.append(Object.assign(document.createElement('style'), { textContent: 'tfoot{display:table-row-group}' }))",
        );
        await splitLongTables(page, html);
        if (this.options.inspect) await this.options.inspect(page, inspection);
        const buffer = Buffer.from(
          await page.pdf({ format: 'A4', printBackground: true, ...this.optionsForPdf() }),
        );
        if (buffer.length > limits.maxPdfBytes) {
          throw new PdfRenderLimitError('pdf-too-large', limits.maxPdfBytes);
        }
        return buffer;
      })();
      return await Promise.race([work, timedOut]);
    } finally {
      if (timer) clearTimeout(timer);
      this.options.onInspection?.(inspection);
      await browser.close().catch(() => {});
    }
  }

  private optionsForPdf(): Record<string, unknown> {
    return this.options.preferCSSPageSize === undefined
      ? {}
      : { preferCSSPageSize: this.options.preferCSSPageSize };
  }
}

/**
 * The HTTP answer for a render failure: limits are client-visible (413/422), a busy or slow renderer is a
 * retryable 503, and anything else is the renderer being unavailable.
 */
export function pdfRenderFailure(error: unknown): {
  status: number;
  body: Record<string, unknown>;
  retryAfter?: number;
} {
  if (error instanceof PdfRenderLimitError) {
    return {
      status: error.code === 'html-too-large' ? 413 : 422,
      body: { error: error.code, limitBytes: error.limitBytes },
    };
  }
  if (error instanceof PdfRendererBusyError)
    return { status: 503, body: { error: 'pdf-renderer-busy', retryable: true }, retryAfter: 2 };
  if (error instanceof PdfRenderTimeoutError)
    return { status: 503, body: { error: 'pdf-render-timeout', retryable: true }, retryAfter: 2 };
  return { status: 503, body: { error: 'pdf-renderer-unavailable' } };
}

/**
 * The short and the long line of a set of limits. Long documents (a whole year's report) take a second line of their
 * own, one at a time, so they cannot fill the memory together; a long one holds its long place before its common one.
 */
function renderGates(limits: () => PdfRenderLimits): { short: FairGate; long: FairGate } {
  return {
    short: new FairGate(limits),
    long: new FairGate(() => ({
      maxConcurrent: 1,
      maxQueued: limits().maxLongQueued,
      perShopConcurrent: 1,
      perShopQueued: limits().maxLongQueued,
    })),
  };
}

async function throughGates<T>(
  gates: { short: FairGate; long: FairGate },
  long: boolean,
  work: () => Promise<T>,
): Promise<T> {
  const shop = renderShop();
  const releaseLong = long ? await gates.long.acquire(shop) : undefined;
  try {
    const release = await gates.short.acquire(shop);
    try {
      return await work();
    } finally {
      release();
    }
  } finally {
    releaseLong?.();
  }
}

/** The process's render lines: every render through `renderToPdf`, whichever renderer it uses, queues here. */
const processGates = renderGates(() => PDF_RENDER_LIMITS);

/**
 * Render HTML through an explicitly selected renderer; production must choose Playwright. The render waits in the
 * shop's own queue (`renderShop`, FairGate).
 */
export async function renderToPdf(html: string, renderer: PdfRenderer): Promise<Buffer> {
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > PDF_RENDER_LIMITS.maxHtmlBytes) return renderer.render(html);
  return throughGates(processGates, bytes > PDF_RENDER_LIMITS.longHtmlBytes, () =>
    renderer.render(html),
  );
}

/**
 * A page whose heading the browser repeats on every sheet, as a Crystal page header: the head of an outer table. The number of
 * the page stands in the corner of the paper.
 */
export const everyPage = (heading: string, body: string): string =>
  '<style>@page{@top-right{content:counter(page);font:10px Arial}}table.sheet>*>tr>td{padding:0;border:0;white-space:normal}' +
  'table.sheet>thead{display:table-header-group}table.sheet>tbody>tr{break-inside:auto;page-break-inside:auto}</style>' +
  `<table class="sheet"><thead><tr><td>${heading}</td></tr></thead><tbody><tr><td>${body}</td></tr></tbody></table>`;
