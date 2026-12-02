import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * WP-T4F, B129: the order and approval link statements of the TR_WH_SALE save and delete (:13341-13346, :13571-13577)
 * belong to Wh Sales. Tour Sales shares the writer (rateCut.ts) but not those statements: TR_TOUR_SALE has its own,
 * which flag the employee issue instead — save `BAR_DETL.EMP_ISU = 'N'` and `APR_DETL` rows of BOOK_NAME 'EMP ISU'
 * (TR_TOUR_SALE.cs:11242-11249), delete `EMP_ISU = 'Y'` (:11381-11390) — and never `BAR_DETL.APR_ISU`, nor an
 * `APR_DETL` row of the Approval Issue book. WP-T4 (#360) switched the Wh Sales statements on for every
 * non-bullion book, so a Tour Sale line that named an approval or an order line billed it, and deleting the Tour Sale
 * marked its tags "out on approval" (APR_ISU 'Y') although they were back in stock.
 *
 * The expected values below are what each table held before the voucher: a Tour Sale must not change them.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t4f-tour-links';
const PASSWORD = 'Wp-T4f-Tour-Links!2026';
const SECRET = 'wp-t4f-tour-links-route-signing-secret-over-thirty-two-chars';
const LOGIN = 'tourlinker';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
/** Real Next-25 tag instance numbers (VCH_SRNO) of two tags, as the tour-sale route test uses. */
const TAGS = [
  { tag: 'LRG00001', srno: 100312000009 },
  { tag: 'LRG00002', srno: 100312000010 },
];

(enabled ? describe : describe.skip)('Tour Sales keep out of the Wh Sales links (B129)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, ...p);
  const query = <T>(sql: string, ...p: unknown[]) => owner.$queryRawUnsafe(sql, ...p) as Promise<T>;
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const req = (method: string, url: string, payload?: unknown) =>
    app.inject({ method: method as any, url, headers: { cookie }, payload: payload as any });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','TOURCUST','Tour Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G'),($1,'01','T999','999 GOLD','G','FN','G')`,
      tenantId,
    );
    for (const [i, { tag, srno }] of TAGS.entries()) {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
           "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "ITM_WEST_PRC","ITM_FINE","TBL_CODE","KR_NAME","PR_CODE","EMP_ISU")
         VALUES ($1,'01','01',$2,'PR','00001',$3,$4::date,'PURCHASE','I',$5,$6,'LR916',1,12.3,12.3,
                 92,5,11.931,'001','KJ','LR','N')`,
        tenantId,
        YEAR,
        i + 1,
        DAY,
        tag,
        srno,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
           "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,'01','01',$2,'PR','00001',$3,1,$4::date,'LR916',$5,$6,'P','+',1,1,12.3,12.3)`,
        tenantId,
        YEAR,
        i + 1,
        DAY,
        tag,
        srno,
      );
    }
    // An open line of Approval Issue 00007 (book TUR, MAIN_BOOK 'APR ISU') for the first tag, and an undelivered line
    // of Sales Order 00001 (book SOR) for the second.
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
         "TBL_CODE","ISU_REC","IT_TYPE")
       VALUES ($1,'01','01',$2,'TUR','00007',1,1,$3::date,'TOURCUST','LR916',$4,$5,1,12.3,12.3,92,11.931,
               '001','N','G')`,
      tenantId,
      YEAR,
      DAY,
      TAGS[0]!.tag,
      TAGS[0]!.srno,
    );
    await exec(
      `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "AC_CODE","IT_CODE","IT_TYPE","TAG_SALE")
       VALUES ($1,'01','01',$2,'SOR','00001',1,1,'TOURCUST','LR916','G','N')`,
      tenantId,
      YEAR,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    const value = res.headers['set-cookie'];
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

  /** Both tags name a source on their line: the first an Approval Issue line, the second a Sales Order line. */
  const sale = {
    coBook: 'TSL',
    vchDate: DAY,
    acCode: 'TOURCUST',
    acName: 'Tour Customer',
    itType: 'G',
    lines: [
      { tagNo: TAGS[0]!.tag, isuRef: { yrcd: YEAR, dbcd: 'TUR', no: '00007', srno: 1 } },
      { tagNo: TAGS[1]!.tag, isuRef: { yrcd: YEAR, dbcd: 'SOR', no: '00001', srno: 1 } },
    ],
    receivedLines: [{ itCode: 'T999', grossWt: 20, netWt: 20, touch: 100 }],
    fineRate: 6400,
    settleCrFine: 3.862,
    pay: { cash: 24000 },
  };
  /** What the link statements write: the approval line, the order line and the tags' approval / employee flags. */
  const links = async () => ({
    approval: (
      await query<Array<{ ISU_REC: string | null }>>(
        `SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00007'`,
        tenantId,
      )
    )[0],
    order: (
      await query<Array<{ TAG_SALE: string | null }>>(
        `SELECT "TAG_SALE" FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00001'`,
        tenantId,
      )
    )[0],
    tags: await query<Array<Record<string, string | null>>>(
      `SELECT "TAG_NO","APR_ISU","APP_TRFR","EMP_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "TAG_NO"`,
      tenantId,
    ),
  });
  /** Nothing changed since the fixture: the approval line is open, the order undelivered, no tag flagged. */
  const untouched = {
    approval: { ISU_REC: 'N' },
    order: { TAG_SALE: 'N' },
    tags: TAGS.map(({ tag }) => ({ TAG_NO: tag, APR_ISU: null, APP_TRFR: null, EMP_ISU: 'N' })),
  };
  /** Tables the link statements write; a Tour Sale write set must not include them. */
  const LINK_TABLES = ['APR_DETL', 'SL_ORD_DETL'] as const;

  it('save, edit and delete leave the approval line, order line and tag flags as they were', async () => {
    expect(await links()).toEqual(untouched);

    const before = await snapshotTenant(owner, tenantId);
    const created = await req('POST', '/tour-sales', sale);
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toMatchObject({ vchNo: 1 });
    const saved = diffTenant(before, await snapshotTenant(owner, tenantId));
    // The voucher is written and still names its sources (RATE_CUT_ISU.ISU_*, TR_WH_SALE.cs:13138) ...
    expect(Object.keys(saved.added)).toEqual(
      expect.arrayContaining(['RATE_CUT_DATA', 'RATE_CUT_ISU', 'MAIN_STOCK', 'AC_DATA']),
    );
    expect(
      await query(
        `SELECT "TAG_NO","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO"::float8 srno FROM "RATE_CUT_ISU"
          WHERE tenant_id=$1 AND "CO_BOOK"='TSL' AND "VCH_NO"='00001' ORDER BY "SR_NO"`,
        tenantId,
      ),
    ).toEqual([
      { TAG_NO: 'LRG00001', ISU_NO: '00007', ISU_YRCD: YEAR, ISU_DBCD: 'TUR', srno: 1 },
      { TAG_NO: 'LRG00002', ISU_NO: '00001', ISU_YRCD: YEAR, ISU_DBCD: 'SOR', srno: 1 },
    ]);
    // ... but the approval line, the order line and the tags are exactly as before.
    for (const table of LINK_TABLES) {
      expect(Object.keys(saved.added), `${table} added`).not.toContain(table);
      expect(Object.keys(saved.removed), `${table} removed`).not.toContain(table);
    }
    expect(await links()).toEqual(untouched);

    // An edit gives the voucher's links back and takes them again (:13571, :13341) on Wh Sales; here neither runs.
    const opened = await req('GET', '/tour-sales/1?coBook=TSL');
    expect(opened.statusCode, opened.body).toBe(200);
    const edited = await req('PUT', '/tour-sales/1', {
      ...sale,
      vchDesc: 'edited',
      expectedVersion: opened.json().version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await links()).toEqual(untouched);

    // The delete (:11381-11390 on the desktop) marks nothing out on approval: APR_ISU stays blank, APP_TRFR too.
    const current = await req('GET', '/tour-sales/1?coBook=TSL');
    const removed = await req(
      'DELETE',
      `/tour-sales/1?coBook=TSL&expectedVersion=${current.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await links()).toEqual(untouched);
    const [gone] = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TSL'`,
      tenantId,
    );
    expect(gone?.n).toBe(0);
  });
});
