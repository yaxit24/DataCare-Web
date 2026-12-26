import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Proofs for rows of docs/parity/functions/sales.md that no test had read, through HTTP. Every expected value is worked
 * from the desktop line named beside it (TR_SALE.cs unless another file is named).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'sale-proofs-db';
const PASSWORD = 'Wp-Fx14-Sale-Rules!2026';
const SECRET = 'wp-fx14-sale-rules-route-test-signing-secret-32+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-04-15`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
/** 10 g at 6000 a gram = 60,000 and 10 g at 100 = 1,000 labour. */
const LINE = {
  ...{ itCode: 'GLD01', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, rate: 6000 },
  ...{ labourType: 'per_gram', labourRate: 100, labourBasis: 'N' },
};

(enabled ? describe : describe.skip)('Sales functions proved against the desktop lines', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const rows = <T = Record<string, any>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe<T[]>(sql, tenantId, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const as =
    (login: string) =>
    (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
      app.inject({ method, url, headers: { cookie: cookies[login]! }, payload: payload as any });
  const call = as('owner1');
  const bill = (extra: Record<string, unknown> = {}) => ({
    ...{ coBook: 'SL', acCode: 'CUST01', acName: 'LOCAL CUSTOMER', vchDate: DAY },
    ...{ taxRatePct: 3, interState: false, lines: [LINE], ...extra },
  });
  const save = async (extra: Record<string, unknown> = {}) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(201);
    return String(r.json().vchNo).padStart(5, '0');
  };
  const refused = async (extra: Record<string, unknown>) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(400);
    return r.json().message as string;
  };
  const reopen = async (no: string, book = 'SL') => {
    const r = await call('GET', `/sales/${no}?coBook=${book}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE'),($1,'01','E2','E2E STONE','SALES','PURCHASE')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE","IT_LBR_RATE","LBR_PRC",
          "OTH_RATE","CON_PRC","OTH_DETL_POSTING","BULK_SALE")
       VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1','G',250,8,0,0,'N','Y'),
              ($1,'01','SLV01','SILVER ORNAMENT','S','E1','K',0,0,0,0,'N','Y'),
              ($1,'01','TAGON','TAG ONLY GOLD','G','E1','P',0,0,0,0,'N','N'),
              ($1,'01','DIA01','DIAMOND','D','E2','',0,0,45000,0.2,'Y','Y'),
              ($1,'01','CZ001','CZ STONE','D','E2','',0,0,0,0,'N','Y')`,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","AC_PANNO")
       VALUES ($1,'01','01','CUST01','LOCAL CUSTOMER','L','10',''),($1,'01','01','CUST02','SECOND CUSTOMER','L','10','')`,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','owner1',$2,'ADMIN','Y','Y','Y','N'),($1,'01','clerk1',$2,'USER','Y','Y','Y','N')`,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','clerk1','Sales','Sales Invoice','Y','Y','N','Y')`,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const loginName of ['owner1', 'clerk1']) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[loginName] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const clerk = as('clerk1');
  const remove = async (no: string, who = call) => {
    const { version } = await reopen(no);
    return who('DELETE', `/sales/${no}?expectedVersion=${encodeURIComponent(version)}`, {
      coBook: 'SL',
    });
  };
  const edit = async (no: string, extra: Record<string, unknown> = {}, who = call) => {
    const { version } = await reopen(no);
    return who('PUT', `/sales/${no}`, bill({ ...extra, expectedVersion: version }));
  };

  it('SAL-186: the fine rates are those of SR_NO 1 of the last day on or before the bill, at this location (:20603)', async () => {
    const other = `${startYear}-04-14`;
    await exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE","FINE_GL_RATE","FINE_SL_RATE")
       VALUES ($1,'01','01',$2::date,1,'E1',60000,65000,82000),($1,'01','01',$2::date,2,'E2',100,1,1),
              ($1,'01','02',$3::date,1,'E1',60000,99999,99999)`,
      other,
      DAY,
    );
    const answer = await call('GET', `/rate?fine=Y&date=${DAY}`);
    expect(answer.json()).toEqual({ gold: 6500, silver: 82 });
    // No row on or before the date: the rates stay 0 and no touch is worked back (:7911).
    expect((await call('GET', `/rate?fine=Y&date=${startYear}-04-13`)).json()).toEqual({
      gold: 0,
      silver: 0,
    });
  });

  it('SAL-630: a bill whose stored AC_GST_TYPE is blank is a local bill; only I is inter-state (Ac_Tax.cs:92, :15112)', async () => {
    const no = await save();
    const type = (value: string) =>
      exec(
        `UPDATE "SL_DATA" SET "AC_GST_TYPE"=$3 WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        no,
        value,
      );
    await type('');
    expect((await reopen(no)).interState).toBe(false);
    await type('I');
    expect((await reopen(no)).interState).toBe(true);
    await type('L');
    expect((await reopen(no)).interState).toBe(false);
  });

  it('SAL-535, 536: an edit needs the right, or the bill its owner opened with USER_UPDATE (:14903-14907)', async () => {
    const no = await save();
    await exec(
      `UPDATE "LOGIN_MAST" SET "USER_UPDATE"='N' WHERE tenant_id=$1 AND "LOGIN_NAME"='clerk1'`,
    );
    await exec(`UPDATE "USER_SET" SET "FRM_EDIT"='N' WHERE tenant_id=$1 AND "USER_NAME"='clerk1'`);
    const refusal = await edit(no, { description: 'X' }, clerk);
    expect(refusal.statusCode, refusal.body).toBe(403);
    await exec(
      `UPDATE "SL_DATA" SET "USER_UPDATE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      no,
    );
    const allowed = await edit(no, { description: 'X' }, clerk);
    expect(allowed.statusCode, allowed.body).toBe(200);
  });

  it('SAL-568: ORNA_ISU is W, and Y or N from the box only with OS_BILL_ORNA_ISU = N (:15149-15162)', async () => {
    const stored = async (no: string) =>
      (
        await rows(
          `SELECT "ORNA_ISU" v FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          no,
        )
      )[0]!.v;
    expect(await stored(await save())).toBe('W');
    await exec(`UPDATE "CO_SET_NEW" SET "OS_BILL_ORNA_ISU"='N' WHERE tenant_id=$1`);
    try {
      expect(await stored(await save({ ornamentIssued: true }))).toBe('Y');
      expect(await stored(await save({ ornamentIssued: false }))).toBe('N');
    } finally {
      await exec(`UPDATE "CO_SET_NEW" SET "OS_BILL_ORNA_ISU"='Y' WHERE tenant_id=$1`);
    }
  });

  it('SAL-597: cash paid back on an estimate book (type M) posts the pair 27 and 28 (Ac_Ledr.cs:143-146)', async () => {
    const [book] = await rows(
      `SELECT "CO_BOOK" b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "LC_CODE"='01' AND "MAIN_BOOK"='SALES' AND "BOOK_TYPE"='M' LIMIT 1`,
    );
    const no = await save({ coBook: book!.b, taxRatePct: 0, cashAmt: 61040, cashPaid: 40 });
    const legs = await rows(
      `SELECT right("LEDR_KEY",2) leg,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$3 AND "VCH_NO"=$2 AND right("LEDR_KEY",2) IN ('27','28','29','30') ORDER BY 1`,
      no,
      book!.b,
    );
    const [slot] = await rows(
      `SELECT "AC_CODE" ac,"BOOK_TYPE" t FROM "BOOK_DETL" WHERE tenant_id=$1 AND "LC_CODE"='01' AND "CO_BOOK"=$2 AND "SR_NO"=2`,
      book!.b,
    );
    expect(slot!.t).toBe('M');
    expect(legs).toEqual([
      { leg: '27', ac: 'CUST01', ld: slot!.ac, dr: 40, cr: 0 },
      { leg: '28', ac: slot!.ac, ld: 'CUST01', dr: 0, cr: 40 },
    ]);
  });

  it('SAL-619: a sale leaves the party touch list alone in a new company', async () => {
    await save();
    expect(await rows(`SELECT "AC_CODE" FROM "TOUCH_MAST" WHERE tenant_id=$1`)).toEqual([]);
  });

  it('SAL-638: a bill on or before the lock date is not deleted (:16120-16123)', async () => {
    const no = await save();
    await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, DAY);
    try {
      const refusal = await remove(no);
      expect(refusal.statusCode, refusal.body).toBeGreaterThanOrEqual(400);
      expect(refusal.json().message).toMatch(
        /^You Cant Save and Delete This Voucher Becouse Lock Date is = /,
      );
      expect((await reopen(no)).voucherNo).toBe(no);
    } finally {
      await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`);
    }
  });

  it('SAL-538, 645, 654: a delete takes every row of the bill, and its number is given again (:14044, :16146-16158)', async () => {
    const no = await save();
    // One row under the bill's key; the table's other required columns (its row numbers) hold 1.
    const bare = async (table: string) => {
      const needed: Array<{ c: string }> = await owner.$queryRawUnsafe(
        `SELECT column_name c FROM information_schema.columns WHERE table_schema='public' AND table_name=$1
          AND is_nullable='NO' AND column_default IS NULL AND is_identity='NO'
          AND column_name NOT IN ('tenant_id','CO_CODE','LC_CODE','CO_YEAR','CO_BOOK','VCH_NO')`,
        table,
      );
      return exec(
        `INSERT INTO "${table}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO"${needed.map((n) => `,"${n.c}"`).join('')})
         VALUES ($1,'01','01',$3,'SL',$2${",'1'".repeat(needed.length)})`,
        no,
        YEAR,
      );
    };
    const left = async (table: string) =>
      (
        await rows(
          `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          no,
        )
      )[0]!.n;
    for (const table of ['REMARK_DATA', 'DM_DATA', 'LOT_DETL', 'POINT_DATA', 'CRNT_DATA'])
      await bare(table);
    const gone = await remove(no);
    expect(gone.statusCode, gone.body).toBe(200);
    for (const table of [
      ...[
        'REMARK_DATA',
        'DM_DATA',
        'LOT_DETL',
        'POINT_DATA',
        'CRNT_DATA',
        'SL_DATA',
        'SL_DETL',
        'SL_IDTL',
      ],
      ...[
        'MAIN_STOCK',
        'AC_DATA',
        'ROJ_MEL_DATA',
        'TAX_DATA',
        'BILL_OS_DATA',
        'UPI_DATA',
        'SL_ORD_ADJ',
      ],
    ])
      expect(await left(table), table).toBe(0);
    expect(await save()).toBe(no);
  });
});
