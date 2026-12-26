import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Package C6, the Sales Order form (TR_SALE_ORD), through HTTP. Every expected value is the desktop statement named beside it.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'so-c6-db';
const PASSWORD = 'Sales-Order-C6!2026';
const SECRET = 'sales-order-c6-only-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Sales Order rows of package C6', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const one = async (sql: string, ...params: unknown[]): Promise<any> =>
    ((await owner.$queryRawUnsafe(sql, tenantId, ...params)) as any[])[0];
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie, 'idempotency-key': randomUUID() },
      ...(payload ? { payload: payload as any } : {}),
    });
  const tag = async (tagNo: string, srno: number, extra: Record<string, unknown> = {}) => {
    const cols = Object.keys(extra);
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
         "ITM_FINE","TBL_CODE","EMP_ISU"${cols.map((c) => `,"${c}"`).join('')})
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I',$4,$5,'LR916',1,10,10,91.6,9.16,'001','N'
         ${cols.map((_, i) => `,$${i + 6}`).join('')})`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
      ...cols.map((c) => extra[c]),
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916',$4,$5,'P','+',1,1,10,10)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
    );
  };
  const query = `coCode=01&lcCode=01&coYear=${YEAR}&coBook=SOR`;
  const order = (lines: unknown[], extra: Record<string, unknown> = {}) => ({
    acCode: 'SOCUST',
    acName: 'Order Customer',
    vchDate: DAY,
    taxRatePct: 0,
    lines,
    ...extra,
  });
  const line = (extra: Record<string, unknown> = {}) => ({
    itCode: 'LR916',
    pcs: 1,
    grossWt: 10,
    netWt: 10,
    rate: 6000,
    components: [],
    ...extra,
  });
  const create = async (body: unknown) => {
    const response = await call('POST', `/sales-orders?${query}`, body);
    expect(response.statusCode, response.body).toBe(201);
    return String(response.json().vchNo).padStart(5, '0');
  };
  const read = async (vchNo: string) => {
    const response = await call('GET', `/sales-orders/${vchNo}?${query}`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','SOCUST','Order Customer','10'),($1,'01','01','OTHER','Other Party','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','orderer',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'orderer',
        password: PASSWORD,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const detail = (vchNo: string) =>
    owner.$queryRawUnsafe<any[]>(
      `SELECT "SR_NO"::int AS sr,"OLD_SRNO"::int AS old,btrim("TAG_NO") AS tag,"VCH_SRNO"::int AS srno,"DESIGN_ISU" AS isu
         FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      tenantId,
      vchNo,
    );

  it('SOR-005, SOR-247: a typed free number is the order number; a taken one gives the next (TR_SALE_ORD.cs:9052-9071)', async () => {
    expect(await create(order([line()], { vchNo: '00020' }))).toBe('00020');
    expect(await create(order([line()], { vchNo: '00005' }))).toBe('00005');
    expect(await create(order([line()], { vchNo: '00005' }))).toBe('00021');
    expect(await create(order([line()]))).toBe('00022');
  });

  it('SOR-052: a saved row takes another tag, keeps its number and releases the first tag (TR_SALE_ORD.cs:7490-7762)', async () => {
    await tag('SOTAG1', 9101);
    await tag('SOTAG2', 9102);
    const vchNo = await create(order([line({ tagNo: 'SOTAG1', tagStockLess: 'Y' }), line()]));
    await exec(
      `UPDATE "BAR_DETL" SET "ORD_NO"=$2,"ORD_DBCD"='SOR',"ORD_YRCD"=$3,"ORD_SRNO"=1 WHERE tenant_id=$1 AND "TAG_NO"='SOTAG1'`,
      tenantId,
      vchNo,
      YEAR,
    );
    const saved = await read(vchNo);
    const lines = saved.lines.map((row: any, i: number) =>
      i ? row : line({ srNo: row.srNo, oldSrNo: row.oldSrNo, tagNo: 'SOTAG2' }),
    );
    const response = await call(
      'PUT',
      `/sales-orders/${vchNo}?${query}`,
      order(lines, { expectedVersion: saved.version }),
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(await detail(vchNo)).toMatchObject([
      { sr: 1, old: 1, tag: 'SOTAG2', srno: 9102 },
      { sr: 2, old: 2, tag: 'N' },
    ]);
    expect(
      (
        await one(
          `SELECT btrim("ORD_NO") AS no FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='SOTAG1'`,
        )
      ).no,
    ).toBe('');
  });

  it('SOR-052: a row that takes a tag keeps its marks (the tag fill leaves cells 66-68 and 70 alone, TR_SALE_ORD.cs:7579-7690, :9263-9287)', async () => {
    await tag('SOTAG3', 9103);
    await tag('SOTAG4', 9104);
    const vchNo = await create(order([line(), line()]));
    await exec(
      `UPDATE "SL_ORD_DETL" SET "DESIGN_ISU"='Y',"TAG_GEN"='Y',"TAG_SALE"='Y',"OLD_SRNO"=7 WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "SR_NO"=1`,
      tenantId,
      vchNo,
    );
    await exec(
      `UPDATE "SL_ORD_DETL" SET "TAG_STK_LESS"='N' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      tenantId,
      vchNo,
    );
    const saved = await read(vchNo);
    const lines = saved.lines.map((row: any, i: number) =>
      line({ srNo: row.srNo, oldSrNo: row.oldSrNo, tagNo: i ? 'SOTAG4' : 'SOTAG3' }),
    );
    const response = await call(
      'PUT',
      `/sales-orders/${vchNo}?${query}`,
      order(lines, { expectedVersion: saved.version }),
    );
    expect(response.statusCode, response.body).toBe(200);
    const rows = await owner.$queryRawUnsafe(
      `SELECT btrim("TAG_NO") tag,"OLD_SRNO"::int old,"DESIGN_ISU" isu,"TAG_GEN" gen,"TAG_SALE" sale,"TAG_STK_LESS" less
         FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      tenantId,
      vchNo,
    );
    expect(rows).toEqual([
      { tag: 'SOTAG3', old: 7, isu: 'Y', gen: 'Y', sale: 'Y', less: 'N' },
      { tag: 'SOTAG4', old: 2, isu: 'N', gen: 'N', sale: 'N', less: 'N' },
    ]);
  });

  it('SOR-039: on a book that is not inward the TagNo text is kept without a lookup (TR_SALE_ORD.cs:7492)', async () => {
    const configuration = async () =>
      (await call('GET', `/sales-orders/configuration?${query}`)).json().tagLookup;
    expect(await configuration()).toBe(true);
    const missing = await call(
      'POST',
      `/sales-orders?${query}`,
      order([line({ tagNo: 'NOSUCHTAG' })]),
    );
    expect(missing.statusCode).toBe(400);
    const book = (inout: string) =>
      exec(
        `UPDATE "BOOK_DATA" SET "BOOK_INOUT"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SOR'`,
        tenantId,
        inout,
      );
    await book('O');
    try {
      expect(await configuration()).toBe(false);
      const vchNo = await create(order([line({ tagNo: 'NOSUCHTAG' })]));
      expect(await detail(vchNo)).toMatchObject([{ tag: 'NOSUCHTAG', srno: 0 }]);
    } finally {
      await book('I');
    }
  });

  it('SOR-073: F1 in DelDate opens the row for design issue again (TR_SALE_ORD.cs:7297-7303)', async () => {
    const vchNo = await create(order([line(), line()]));
    await exec(
      `UPDATE "SL_ORD_DETL" SET "DESIGN_ISU"='Y' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      tenantId,
      vchNo,
    );
    const response = await call('POST', `/sales-orders/${vchNo}/design-issue?${query}`, {
      srNo: 2,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect((await detail(vchNo)).map((row) => row.isu)).toEqual(['Y', 'N']);
    // The versions around the change alone: the open screen takes `version` for the one it loaded.
    const { previousVersion, version } = response.json();
    expect(version).not.toBe(previousVersion);
    expect((await read(vchNo)).version).toBe(version);
    const none = await call('POST', `/sales-orders/${vchNo}/design-issue?${query}`, { srNo: 9 });
    expect(none.json().version).toBe(version);
  });
});
