import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { SAVE_GUARD_MESSAGES } from '../src/modules/shared/saveGuards.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { snapshotTenant } from './support/tenantSnapshot.js';

/**
 * X01 / G02 / G05 / G07 / G09 / G35: the shared save refusals through each writer's route. Every refusal is a 400
 * with the desktop's text and leaves the tenant's business tables unchanged.
 *
 * Desktop authority (unified/src/csharp/DataCareNext/):
 *   Purchase      TR_PURC.cs:12802-12832     employee, cheque bank, card bank, type B (add), date in year
 *   Purchase Rtn  TR_KR_ISU.cs:4965-4977     type B (add), date in year
 *   Sales         TR_SALE.cs:15046-15063     type B (add), date in year
 *   Sales Order   TR_SALE_ORD.cs:8955-9016   employee, type B (add), a date after the closing date
 *   Tag Opening   TR_TAG_OPBL.cs:10754-10772 type B (add), a date after the closing date (own text)
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-x1-save-guards';
const PASSWORD = 'Save-Guards-Route!2026';
const SECRET = 'save-guards-route-signing-secret-over-thirty-two-chars';
const LOGIN = 'admin';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const NEXT_YEAR_DAY = `${startYear + 1}-04-02`;
const goldLine = { itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, touch: 100, metalAmount: 1000 };
const purchase = (extra: Record<string, unknown> = {}) => ({
  coBook: 'PR',
  vchDate: DAY,
  acCode: 'SUPL',
  taxRatePct: 3,
  interState: false,
  lines: [goldLine],
  ...extra,
});
const purchaseReturn = (extra: Record<string, unknown> = {}) => ({
  ...purchase(),
  coBook: 'PRT',
  ...extra,
});
const sale = (extra: Record<string, unknown> = {}) => ({
  coBook: 'SL',
  vchDate: DAY,
  acCode: 'CUSL',
  taxRatePct: 3,
  interState: false,
  lines: [{ itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, touch: 100, rate: 100 }],
  ...extra,
});
const order = (extra: Record<string, unknown> = {}) => ({
  acCode: 'CUSL',
  acName: 'Local Customer',
  vchDate: DAY,
  advanceAmount: 0,
  taxRatePct: 0,
  lines: [
    {
      itCode: 'GOLD',
      designNo: 'X1-D1',
      designImageId: 'N',
      pcs: 1,
      grossWt: 10,
      netWt: 10,
      touch: 90,
      rate: 100,
      labourType: 'G',
      labourRate: 2,
      labourAmount: 20,
      components: [],
    },
  ],
  ...extra,
});
const ORDER_URL = `/sales-orders?${new URLSearchParams({ coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'SOR' })}`;
const tagOpening = (tagNo: string, extra: Record<string, unknown> = {}) => ({
  coBook: 'TOP',
  lcCode: '01',
  coYear: YEAR,
  vchDate: DAY,
  lines: [{ tagNo, itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, touch: 90 }],
  ...extra,
});

(enabled ? describe : describe.skip)('X01 shared save guards through the writers', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  let keySeq = 0;
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const send = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie, 'idempotency-key': `x1-${++keySeq}` },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const business = async () => {
    const all = await snapshotTenant(owner, tenantId);
    for (const table of ['audit_log', 'idempotency_keys', 'IDEMPOTENCY_KEY']) all.delete(table);
    for (const name of [...all.keys()]) if (/idempot|audit/i.test(name)) all.delete(name);
    return all;
  };
  /** The request is refused with exactly `message`, and nothing in the business tables changed. */
  const refused = async (
    method: 'POST' | 'PUT',
    url: string,
    payload: unknown,
    message: string,
  ) => {
    const before = await business();
    const response = await send(method, url, payload);
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().message).toBe(message);
    expect(await business()).toEqual(before);
  };
  const setCompanyType = (type: string) =>
    exec(`UPDATE "CO_MAST" SET "CO_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`, tenantId, type);
  const setEmployeeMandatory = (flag: string) =>
    exec(
      `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      flag,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','01','GOLD JEWELLERY','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','GOLD','GOLD ORNAMENT','G','01')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','CUSL','Local Customer','L','10'),
              ($1,'01','01','SUPL','Local Supplier','L','40')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E01','Fixture Employee')`,
      tenantId,
    );
    const companies: Array<{ n: number }> = await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    expect(companies[0]?.n).toBeGreaterThan(0);
    const settings: Array<{ n: number }> = await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    if (!settings[0]?.n)
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`, tenantId);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(login.statusCode, login.body).toBe(200);
    const value = login.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });
  beforeEach(async () => {
    await setCompanyType('A');
    await setEmployeeMandatory('N');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('Purchase (G02): year, tender banks, employee and type B refusals; a type-B edit still saves', async () => {
    await refused(
      'POST',
      '/purchases',
      purchase({ vchDate: NEXT_YEAR_DAY }),
      SAVE_GUARD_MESSAGES.outsideYear,
    );
    await refused(
      'POST',
      '/purchases',
      purchase({ chequeAmt: 100 }),
      SAVE_GUARD_MESSAGES.chequeBank,
    );
    await refused('POST', '/purchases', purchase({ cardAmt: 100 }), SAVE_GUARD_MESSAGES.cardBank);
    // PUR-177: the cheque's account does not stand in for the card's (TR_PURC.cs:12414-12419 NextDm).
    await refused(
      'POST',
      '/purchases',
      purchase({ cardAmt: 100, bankAc: 'BANK' }),
      SAVE_GUARD_MESSAGES.cardBank,
    );
    await setEmployeeMandatory('Y');
    await refused('POST', '/purchases', purchase(), SAVE_GUARD_MESSAGES.employee);
    const withEmployee = await send('POST', '/purchases', purchase({ empCode: 'E01' }));
    expect(withEmployee.statusCode, withEmployee.body).toBe(201);
    await setEmployeeMandatory('N');

    const saved = await send('POST', '/purchases', purchase());
    expect(saved.statusCode, saved.body).toBe(201);
    const vchNo = String(saved.json().vchNo).padStart(5, '0');
    await setCompanyType('B');
    await refused('POST', '/purchases', purchase(), SAVE_GUARD_MESSAGES.companyTypeB);
    // TR_PURC.cs:12820: the type-B refusal is for a new voucher only.
    const version = (await send('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;
    const edited = await send('PUT', `/purchases/${vchNo}`, {
      ...purchase(),
      expectedVersion: version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    await setCompanyType('A');
    const again = (await send('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;
    await refused(
      'PUT',
      `/purchases/${vchNo}`,
      { ...purchase({ vchDate: NEXT_YEAR_DAY }), expectedVersion: again },
      SAVE_GUARD_MESSAGES.outsideYear,
    );
  });

  it('Purchase Rtn (G05): year and type B refusals', async () => {
    await refused(
      'POST',
      '/purchase-returns',
      purchaseReturn({ vchDate: NEXT_YEAR_DAY }),
      SAVE_GUARD_MESSAGES.outsideYear,
    );
    await setCompanyType('B');
    await refused('POST', '/purchase-returns', purchaseReturn(), SAVE_GUARD_MESSAGES.companyTypeB);
  });

  it('Sales (G09): year and type B refusals', async () => {
    await refused(
      'POST',
      '/sales',
      sale({ vchDate: NEXT_YEAR_DAY }),
      SAVE_GUARD_MESSAGES.outsideYear,
    );
    await setCompanyType('B');
    await refused('POST', '/sales', sale(), SAVE_GUARD_MESSAGES.companyTypeB);
  });

  it('Sales Order (G07): a date after the closing date, employee and type B refusals', async () => {
    await refused(
      'POST',
      ORDER_URL,
      order({ vchDate: NEXT_YEAR_DAY }),
      SAVE_GUARD_MESSAGES.outsideYear,
    );
    await setEmployeeMandatory('Y');
    await refused('POST', ORDER_URL, order(), SAVE_GUARD_MESSAGES.employee);
    await setEmployeeMandatory('N');
    await setCompanyType('B');
    await refused('POST', ORDER_URL, order(), SAVE_GUARD_MESSAGES.companyTypeB);
  });

  it('Tag Opening (G35): a date after the closing date (its own text) and type B', async () => {
    await refused(
      'POST',
      '/stock/tag-opening',
      tagOpening('X1-TAG-1', { vchDate: NEXT_YEAR_DAY }),
      SAVE_GUARD_MESSAGES.afterClose,
    );
    await setCompanyType('B');
    await refused(
      'POST',
      '/stock/tag-opening',
      tagOpening('X1-TAG-2'),
      SAVE_GUARD_MESSAGES.companyTypeB,
    );
  });
});
