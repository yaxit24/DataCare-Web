import { writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { REPORT_SLUGS } from '../src/modules/reports/reportAuthorization.js';
import {
  type IsolationWorld,
  type Mode,
  seedIsolationShops,
  SHOP_KEYS,
  SHOPS,
  type ShopKey,
  signInAs,
  TextPdfRenderer,
  YEAR,
} from './support/isolationShops.js';

/**
 * Phase B, S3: one busy shop beside two quiet ones. NOT part of CI: it runs only with RUN_S3_LOAD=1, because it measures
 * the machine it runs on and asserts nothing about time.
 *
 * Shop A fires S3_LOAD_CONCURRENCY (default 16) requests at once, over and over, for S3_LOAD_SECONDS (default 20):
 * report exports (CSV, sheet, PDF) and bill prints. Shops B and C meanwhile make small reads one after another (the
 * session, the account list, a bill, a lookup) and, now and then, one print. Their times are measured first alone, then
 * beside A, over real HTTP to the listening app. S3_LOAD_RENDERER=chromium uses the real PDF renderer (Playwright) instead
 * of the text renderer of the tests; S3_LOAD_MODE=saas signs in by name. S3_REPORT names a JSON file for the numbers.
 *
 *   RUN_DB_INTEGRITY_TESTS=1 RUN_S3_LOAD=1 npx vitest run test/isolationBusyShop.db.test.ts
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1' && process.env.RUN_S3_LOAD === '1';
const SECONDS = Number(process.env.S3_LOAD_SECONDS ?? 20);
const CONCURRENCY = Number(process.env.S3_LOAD_CONCURRENCY ?? 16);
const MODE: Mode = process.env.S3_LOAD_MODE === 'saas' ? 'saas' : 'single';
const SCOPE = { coCode: '01', lcCode: '01', coYear: YEAR };
const PERIOD = new URLSearchParams({ ...SCOPE, fromDate: '2025-04-01', toDate: '2026-03-31' });

interface Sample {
  ms: number;
  status: number;
}
const percentile = (values: number[], p: number): number => {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
};
const summary = (samples: Sample[]) => {
  const ms = samples.map((s) => s.ms);
  return {
    requests: samples.length,
    errors: samples.filter((s) => s.status >= 400).length,
    p50: Math.round(percentile(ms, 50)),
    p95: Math.round(percentile(ms, 95)),
    max: Math.round(Math.max(...ms)),
  };
};

(enabled ? describe : describe.skip)('S3: a busy shop beside two quiet ones (load, not CI)', () => {
  let world: IsolationWorld;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let base = '';
  const cookies = {} as Record<ShopKey, string>;
  let heavy: string[] = [];

  const get = async (key: ShopKey, url: string): Promise<Sample> => {
    const started = performance.now();
    const response = await fetch(`${base}${url}`, { headers: { cookie: cookies[key] } });
    await response.arrayBuffer();
    return { ms: performance.now() - started, status: response.status };
  };

  beforeAll(async () => {
    world = await seedIsolationShops();
    runtime = new PrismaClient();
    app = await buildApp({
      prisma: runtime,
      secret: 's3-busy-shop-load-signing-secret-over-32-chars',
      ...(process.env.S3_LOAD_RENDERER === 'chromium'
        ? {}
        : { pdfRenderer: new TextPdfRenderer() }),
      ...(MODE === 'saas' ? { mode: 'saas' as const, allowTenantHeader: false } : {}),
    });
    for (const key of SHOP_KEYS) cookies[key] = await signInAs(app, SHOPS[key], MODE);
    await app.listen({ host: '127.0.0.1', port: 0 });
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    // The reports of the shop that answer, in their three exports, and the bill prints.
    for (const slug of REPORT_SLUGS) {
      if ((await get('A', `/reports/${slug}/export.csv?${PERIOD}`)).status !== 200) continue;
      for (const kind of ['csv', 'xlsx', 'pdf'])
        heavy.push(`/reports/${slug}/export.${kind}?${PERIOD}`);
    }
    heavy.push('/sales/00001/print?coBook=SL', '/sales/00002/print?coBook=SL');
    heavy = heavy.slice(0, 120);
  }, 900_000);

  afterAll(async () => {
    await app?.close();
    await world?.close();
    await runtime?.$disconnect();
  }, 120_000);

  const quietLoop = async (key: ShopKey, until: number, reads: Sample[], prints: Sample[]) => {
    const urls = [
      '/me',
      `/masters/accounts?coCode=01`,
      '/sales/00001?coBook=SL',
      '/lookup/accounts?q=CU',
    ];
    for (let i = 0; performance.now() < until; i += 1) {
      reads.push(await get(key, urls[i % urls.length]!));
      if (i % 10 === 9) prints.push(await get(key, `/reports/${heavyPdf()}`));
    }
  };
  const heavyPdf = () =>
    (heavy.find((url) => url.includes('/export.pdf')) ?? '/sales/00001/print?coBook=SL').replace(
      /^\/reports\//,
      '',
    );

  const phase = async (busy: boolean) => {
    const until = performance.now() + SECONDS * 1000;
    const reads: Sample[] = [];
    const prints: Sample[] = [];
    const load: Sample[] = [];
    const workers = busy
      ? Array.from({ length: CONCURRENCY }, async (_, w) => {
          for (let i = w; performance.now() < until; i += CONCURRENCY)
            load.push(await get('A', heavy[i % heavy.length]!));
        })
      : [];
    await Promise.all([
      ...workers,
      quietLoop('B', until, reads, prints),
      quietLoop('C', until, reads, prints),
    ]);
    return { quietReads: summary(reads), quietPrints: summary(prints), busyShop: summary(load) };
  };

  it('measures the quiet shops alone and beside the busy one', async () => {
    expect(heavy.length).toBeGreaterThan(2);
    const alone = await phase(false);
    const beside = await phase(true);
    const result = {
      machine: 'this laptop (Win(2): Windows 10, 8 GB), API and PostgreSQL on the same machine',
      mode: MODE,
      renderer: process.env.S3_LOAD_RENDERER === 'chromium' ? 'chromium' : 'text (test renderer)',
      seconds: SECONDS,
      concurrency: CONCURRENCY,
      heavyUrls: heavy.length,
      alone,
      beside,
    };
    console.log(JSON.stringify(result, null, 2));
    if (process.env.S3_REPORT)
      writeFileSync(process.env.S3_REPORT, JSON.stringify(result, null, 1));
    expect(alone.quietReads.requests).toBeGreaterThan(0);
    expect(beside.quietReads.requests).toBeGreaterThan(0);
  }, 900_000);
});
