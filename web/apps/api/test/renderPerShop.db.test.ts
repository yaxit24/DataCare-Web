import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { PDF_RENDER_LIMITS, type PdfRenderer } from '../src/modules/reports/render.js';
import { REPORT_SLUGS } from '../src/modules/reports/reportAuthorization.js';
import {
  type IsolationWorld,
  seedIsolationShops,
  SHOPS,
  signInAs,
  YEAR,
} from './support/isolationShops.js';

/**
 * Heavy work is queued per shop, over HTTP: shop A asks for many report PDFs at once and shop B for one. B's print starts
 * beside A's, and only A's prints beyond its own queue are answered "busy, try again". The renderer holds every render
 * until the test lets it go, so the order is exact.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PERIOD = new URLSearchParams({
  coCode: '01',
  lcCode: '01',
  coYear: YEAR,
  fromDate: '2025-04-01',
  toDate: '2026-03-31',
});

class HeldRenderer implements PdfRenderer {
  started = 0;
  private readonly held: Array<() => void> = [];
  async render(): Promise<Buffer> {
    this.started += 1;
    await new Promise<void>((resolve) => this.held.push(resolve));
    return Buffer.from('%PDF-1.4\n%%EOF');
  }
  letGo(): void {
    for (const go of this.held.splice(0)) go();
  }
  letGoFirst(): void {
    this.held.shift()?.();
  }
  letGoLast(): void {
    this.held.pop()?.();
  }
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 10));
  expect(ok()).toBe(true);
};

(enabled ? describe : describe.skip)('report prints are queued per shop (HTTP)', () => {
  let world: IsolationWorld;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const renderer = new HeldRenderer();
  const cookie: Record<'A' | 'B', string> = { A: '', B: '' };
  let pdfUrl = '';

  beforeAll(async () => {
    world = await seedIsolationShops();
    runtime = new PrismaClient();
    app = await buildApp({
      prisma: runtime,
      secret: 'render-per-shop-signing-secret-over-32-characters',
      pdfRenderer: renderer,
    });
    cookie.A = await signInAs(app, SHOPS.A, 'single');
    cookie.B = await signInAs(app, SHOPS.B, 'single');
    for (const slug of REPORT_SLUGS) {
      const csv = await app.inject({
        method: 'GET',
        url: `/reports/${slug}/export.csv?${PERIOD}`,
        headers: { cookie: cookie.A },
      });
      if (csv.statusCode === 200) {
        pdfUrl = `/reports/${slug}/export.pdf?${PERIOD}`;
        break;
      }
    }
  }, 600_000);

  afterAll(async () => {
    renderer.letGo();
    await app?.close();
    await world?.close();
    await runtime?.$disconnect();
  }, 120_000);

  it("B's one print is rendered when one of A's ends, ahead of A's waiting ones; only A's excess is busy", async () => {
    expect(pdfUrl).not.toBe('');
    const flood = 12;
    const a = Array.from({ length: flood }, () =>
      app.inject({ method: 'GET', url: pdfUrl, headers: { cookie: cookie.A } }),
    );
    const accepted = PDF_RENDER_LIMITS.perShopConcurrent + PDF_RENDER_LIMITS.perShopQueued;
    // A's running renders are in the renderer; its excess is answered at once.
    await until(() => renderer.started === PDF_RENDER_LIMITS.perShopConcurrent);
    const answered = await Promise.all(
      a.map((request) =>
        Promise.race([request, new Promise((r) => setTimeout(() => r(null), 3_000))]),
      ),
    );
    const refused = answered.filter((response: any) => response?.statusCode === 503);
    expect(refused).toHaveLength(flood - accepted);
    for (const response of refused as any[])
      expect(response.json()).toEqual({ error: 'pdf-renderer-busy', retryable: true });

    const b = app.inject({ method: 'GET', url: pdfUrl, headers: { cookie: cookie.B } });
    await new Promise((r) => setTimeout(r, 200));
    expect(renderer.started).toBe(PDF_RENDER_LIMITS.perShopConcurrent);
    // One of A's prints ends: the free place goes to B, not to A's next waiting print.
    renderer.letGoFirst();
    await until(() => renderer.started === PDF_RENDER_LIMITS.perShopConcurrent + 1);
    renderer.letGoLast();
    const bResponse = await b;
    expect(bResponse.statusCode).toBe(200);
    expect(bResponse.headers['content-type']).toContain('application/pdf');
    for (let i = 0; i < 40; i += 1) {
      renderer.letGo();
      await new Promise((r) => setTimeout(r, 20));
    }
    const aResponses = await Promise.all(a);
    expect(aResponses.filter((response) => response.statusCode === 200)).toHaveLength(accepted);
  }, 120_000);
});
