import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { PdfRendererBusyError, type PdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Z10b (decided by the Mac, 1 Jan 2027): a print opened in a new tab (apps/web/lib/openDocument.ts) that the server refuses
 * shows a plain HTML page with the same status and the screens' sentence, not its JSON. The app's own calls
 * (`Accept: application/json`) keep their JSON exactly as before.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'refusal-page-db';
const PASSWORD = 'Refusal-Page-Route!2027';
const SECRET = 'refusal-page-route-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

/** What Chrome sends when a tab is pointed at an address. */
const NAVIGATION = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
};
/** What the app's own fetch sends (lib/api.ts). */
const FETCH = { accept: 'application/json', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' };

class StubRenderer implements PdfRenderer {
  async render(): Promise<Buffer> {
    return Buffer.from('%PDF-1.4\n%%EOF');
  }
}

(enabled ? describe : describe.skip)('a refused print in a new tab is a page (Z10b)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let busyApp: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (target: FastifyInstance, name: string) => {
    const response = await target.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    return (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const open = (user: string | null, url: string, headers: Record<string, string>, target = app) =>
    target.inject({
      method: 'GET',
      url,
      headers: { ...headers, ...(user ? { cookie: cookies[user]! } : {}) },
    });
  const expectPage = (
    response: Awaited<ReturnType<typeof open>>,
    status: number,
    sentence: string,
  ) => {
    expect(response.statusCode, response.body).toBe(status);
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.body).toMatch(/^<!DOCTYPE html>/);
    expect(response.body).toContain('<title>HemaCloud</title>');
    expect(response.body).toContain(`<p role="alert">${sentence}</p>`);
    // No code, no JSON, no script and nothing from outside the app.
    expect(response.body).not.toMatch(/"error"|[a-z]+-[a-z]+-[a-z-]*|<script|https?:/);
  };
  const SALES_REGISTER_PDF = `/reports/sales-register/export.pdf?coYear=${YEAR}`;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    for (const [name, category, print] of [
      ['printer', 'ADMIN', 'Y'],
      ['viewer', 'USER', 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,$4,'Y','Y','Y','N')`,
        tenantId,
        name,
        await hashPassword(PASSWORD),
        category,
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Reports','Sales Register','Y','Y','Y',$3)`,
        tenantId,
        name,
        print,
      );
    }
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: new StubRenderer(),
    });
    busyApp = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: {
        render: async () => {
          throw new PdfRendererBusyError();
        },
      },
    });
    cookies.printer = await login(app, 'printer');
    cookies.viewer = await login(app, 'viewer');
    cookies.busy = await login(busyApp, 'printer');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (busyApp) await busyApp.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('a print without the Print right: 403 page in the desktop words', async () => {
    expectPage(
      await open('viewer', SALES_REGISTER_PDF, NAVIGATION),
      403,
      'You Have No Print Rights.....',
    );
    const json = await open('viewer', SALES_REGISTER_PDF, FETCH);
    expect(json.statusCode).toBe(403);
    expect(json.headers['content-type']).toMatch(/^application\/json/);
    expect(json.json()).toMatchObject({
      error: 'forbidden',
      action: 'print',
      message: 'You Have No Print Rights.....',
    });
  });

  it('a busy printer service: 503 page with its sentence, same Retry-After', async () => {
    const page = await open('busy', SALES_REGISTER_PDF, NAVIGATION, busyApp);
    expectPage(page, 503, 'The printer service is busy. Try again in a moment.');
    expect(page.headers['retry-after']).toBe('2');
    const json = await open('busy', SALES_REGISTER_PDF, FETCH, busyApp);
    expect(json.statusCode).toBe(503);
    expect(json.json()).toEqual({ error: 'pdf-renderer-busy', retryable: true });
  });

  it('a voucher that is gone: 404 page', async () => {
    const url = `/sales/invoice?coBook=SL&coYear=${YEAR}&vchNo=99&format=pdf`;
    expectPage(await open('printer', url, NAVIGATION), 404, 'No Record Found....');
    const json = await open('printer', url, FETCH);
    expect(json.statusCode).toBe(404);
    expect(json.headers['content-type']).toMatch(/^application\/json/);
    expect(json.json()).toEqual({ error: 'invoice-not-found' });
  });

  it("the Sales print of a gone bill keeps its status and the server's own sentence", async () => {
    // documentRefusal (voucherPrint.ts) answers a voucher read's refusal with 400 and the read's words.
    const url = `/sales/99/print?coBook=SL&coYear=${YEAR}&lcCode=01`;
    expectPage(await open('printer', url, NAVIGATION), 400, 'sale voucher not found: 00099');
    const json = await open('printer', url, FETCH);
    expect(json.statusCode).toBe(400);
    expect(json.json()).toMatchObject({ message: 'sale voucher not found: 00099' });
  });

  it('a signed-out tab: 401 page with a way to sign in', async () => {
    const page = await open(null, SALES_REGISTER_PDF, NAVIGATION);
    expectPage(
      page,
      401,
      'This page can no longer be shown. Go back to HemaCloud and print again; if you are signed out, sign in first.',
    );
    expect(page.body).toContain('<a href="/login">Sign in</a>');
    const json = await open(null, SALES_REGISTER_PDF, FETCH);
    expect(json.statusCode).toBe(401);
    expect(json.json()).toEqual({ error: 'unauthenticated' });
  });

  it('an XLSX, CSV or HTML print is refused the same way', async () => {
    for (const ext of ['xlsx', 'csv', 'html']) {
      const url = `/reports/sales-register/export.${ext}?coYear=${YEAR}`;
      const page = await open(null, url, NAVIGATION);
      if (page.statusCode === 404) continue; // a format this report does not have
      expectPage(
        page,
        401,
        'This page can no longer be shown. Go back to HemaCloud and print again; if you are signed out, sign in first.',
      );
    }
  });

  it('a print that is not refused is sent as before', async () => {
    const ok = await open('printer', SALES_REGISTER_PDF, NAVIGATION);
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toMatch(/^application\/pdf/);
  });
});
