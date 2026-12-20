import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { saveTax } from '../src/modules/masters/taxMaster.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B100: a second tax master at a rate another code already has must not stop billing.
 *
 * The desktop never resolves a bill's tax by its rate. TR_SALE keeps the tax CODE in the totals grid (MSG2_TOTAL[2, 4])
 * and saves it as SL_DATA.TAX_CODE (TR_SALE.cs:15203-15204):
 *   - a new bill opens with MsTaxCode on a T book or with MsTaxWithEstmate = 'Y' (CLEAR_DATA, TR_SALE.cs:14168-14184);
 *     MsTaxCode is CO_SET.TAX_CODE, '10' when blank (MS_OPNCOMP.cs:657-658, :704, :869-872), MsTaxWithEstmate is
 *     CO_SET_NEW.ESTMATE_TAX, 'N' when blank (:948, :992, :1184-1187); a code with no TAX_MAST row leaves the cells blank;
 *   - the operator takes another tax by its NAME: TAX_MAST SR_NO 0 by TAX_NAME, else the help of every SR_NO 0 row
 *     ordered by TAX_CODE, which sets the rate and the code (TR_SALE.cs:18660-18724).
 * The web used to send only the rate, so a second 3% master (Tax master, an ordinary operator action) made every 3% sale
 * refuse with "tax rate maps to multiple configurations: 3". The list reads its book and settings through the shared
 * resolvers the sale writer uses (resolveBookPolicyTx 'SALES', resolveSettingsBehaviorTx), so a book or setting the
 * save would refuse is refused here with the same typed error. Every value below is synthetic.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'sale-tax-by-code';
const LOGIN = 'counter';
const PASSWORD = 'Sale-Tax-By-Code!2026';
const SECRET = 'sale-tax-by-code-route-test-signing-secret-32+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
// The year's first day is never after today, so no date guard of the save path depends on when the test runs.
const DAY = `${startYear}-04-01`;
const BOOK = 'SL';
// SL_AMT_TYPE 'N' (seedCompany): ITM_AMT = Math.Round(10 x 6000, 0) = 60,000; no labour, so NET_AMT 60,000.
// Tax 3% = 1,800.00, split SGST = CGST = 1,800 / 2 = 900 (intra-state party); TOT_AMT 61,800.
const LINE = { itCode: 'GLD01', pcs: 1, grossWt: 10.25, netWt: 10, touch: 91.6, rate: 6000 };
const TAX = 1800;
/** The second 3% master the operator creates: a header row and its SGST / CGST / IGST rows (MS_TAX save). */
const SECOND = { code: '15', name: 'GST 3% B100', account: 'TXB100' };
/** An intra-state (AC_GST_TYPE 'L') and an inter-state ('I') customer. */
const LOCAL = { acCode: 'CUST01', interState: false };
const OUTSTATE = { acCode: 'CUST02', interState: true };

(enabled ? describe : describe.skip)('B100: the sale takes its tax by code, not by rate', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T[]>;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const sale = (taxCode?: string, party: { acCode: string; interState: boolean } = LOCAL) => ({
    coBook: BOOK,
    acCode: party.acCode,
    vchDate: DAY,
    taxRatePct: 3,
    ...(taxCode === undefined ? {} : { taxCode }),
    interState: party.interState,
    lines: [LINE],
  });
  const taxes = async (query = `coBook=${BOOK}`) => {
    const response = await call('GET', `/sales/taxes?${query}`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json() as { defaultCode: string; taxInvoice: boolean; rows: unknown[] };
  };
  /** The answer of a refused list: its status and body. */
  const refusal = async (query: string) => {
    const response = await call('GET', `/sales/taxes?${query}`);
    return { status: response.statusCode, body: response.json() };
  };
  const header = async (vchNo: string) =>
    (
      await rows(
        `SELECT btrim("TAX_CODE"::text) code,"TAX_PRC"::float pct,"TAX_AMT"::float tax,"SGST_TAX"::float sgst,
                "CGST_TAX"::float cgst,"IGST_TAX"::float igst,"TOT_AMT"::float tot
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      )
    )[0];
  const register = (vchNo: string) =>
    rows(
      `SELECT "SR_NO"::int sr,btrim("TAX_TYPE"::text) type,"TAX_PRC"::float pct,"TAX_AMT"::float amt,
              btrim("TAX_CODE"::text) code
         FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const taxLegs = (vchNo: string) =>
    rows(
      `SELECT btrim("AC_CODE"::text) ac,"CR_AMT"::float cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND btrim("AC_CODE"::text) IN ('GST',$4)
        ORDER BY "LEDR_KEY"`,
      tenantId,
      BOOK,
      vchNo,
      SECOND.account,
    );
  const create = async (taxCode: string, party = LOCAL) => {
    const saved = await call('POST', '/sales', sale(taxCode, party));
    expect(saved.statusCode, saved.body).toBe(201);
    return String(saved.json().vchNo).padStart(5, '0');
  };
  /** Sets one company setting for a case and gives back the value it replaced. */
  const setting = async (table: 'CO_SET' | 'CO_SET_NEW', column: string, value: string | null) => {
    const [before] = await rows<{ v: string | null }>(
      `SELECT "${column}"::text v FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    const changed = await exec(
      `UPDATE "${table}" SET "${column}"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      value,
    );
    expect(changed, `${table} row of company 01`).toBe(1);
    return before?.v ?? null;
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    // seedCompany writes CO_SET_NEW only from the desktop template; a company without one gets a blank row.
    const [newSettings] = await rows<{ n: number }>(
      `SELECT count(*)::int n FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    if (!newSettings?.n)
      await exec(`INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE") VALUES ($1,'01')`, tenantId);
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1')`,
      tenantId,
    );
    for (const [code, name, gstType, group] of [
      ['CUST01', 'LOCAL CUSTOMER', 'L', '20'],
      ['CUST02', 'OUTSTATE CUSTOMER', 'I', '20'],
      [SECOND.account, 'GST 3% B100 OUTPUT', null, '12'],
    ])
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,'01','01',$2,$3,$4,$5)`,
        tenantId,
        code,
        name,
        gstType,
        group,
      );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Transaction','Sales Invoice','Y','Y','Y','Y')`,
      tenantId,
      LOGIN,
    );
    // The operator's second 3% tax, through the Tax master writer (MS_TAX BtnSave_Click).
    await saveTax(runtime, {
      scope: { tenantId, coCode: '01' },
      entryMode: 'A',
      code: SECOND.code,
      name: SECOND.name,
      pct: 3,
      account: SECOND.account,
      components: [
        { taxType: 'SGST', name: 'SGST 1.5%', account: SECOND.account, pct: 1.5 },
        { taxType: 'CGST', name: 'CGST 1.5%', account: SECOND.account, pct: 1.5 },
        { taxType: 'IGST', name: 'IGST 3%', account: SECOND.account, pct: 3 },
      ],
      canUpdate: true,
    });
    // A code with component rows only, no header row: the desktop help (SR_NO = 0) never offers it.
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC")
       VALUES ($1,'01','16',1,'SGST','HEADLESS 1%',1)`,
      tenantId,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  }, 60_000);
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('is read under the Sales Invoice right, as the desktop help needs no Tax master right', () => {
    expect(routePolicyFor('GET', '/sales/taxes')).toMatchObject({
      kind: 'form',
      form: 'Sales/Sales Invoice',
      action: 'read',
    });
  });

  it('lists the tax header rows (SR_NO 0) by code, name and rate, and the T book opens with code 10', async () => {
    // TR_SALE.cs:18668: SELECT TAX_NAME, TAX_PRC, TAX_CODE FROM TAX_MAST WHERE SR_NO = 0 ORDER BY TAX_CODE. The rows
    // are the provisioned codes (seedCompany TAXES) and the operator's code 15; no SGST/CGST/IGST component row, and
    // not code 16, which has no header row.
    expect(await taxes()).toEqual({
      defaultCode: '10',
      // BOOK_TYPE 'T': on a tax-invoice book an empty tax name keeps the bill's tax (TR_SALE.cs:18709-18716).
      taxInvoice: true,
      rows: [
        { code: '00', name: 'TAX FREE', pct: 0 },
        { code: '10', name: 'GST 3%', pct: 3 },
        { code: '11', name: 'GST 5%', pct: 5 },
        { code: '12', name: 'GST 12%', pct: 12 },
        { code: '13', name: 'GST 18%', pct: 18 },
        { code: '14', name: 'GST 28%', pct: 28 },
        { code: SECOND.code, name: SECOND.name, pct: 3 },
        { code: '20', name: 'TCS 0.1%', pct: 0.1 },
        // TDS 25, as the desktop's Old Field adds it (MS_UPDATE.cs:26709; WP-D6 G48).
        { code: '25', name: 'TDS 0.1%', pct: 0.1 },
      ],
    });
  });

  it('opens a new bill with CO_SET.TAX_CODE on a T book or with ESTMATE_TAX, blank code 10, unknown code none', async () => {
    const code = await setting('CO_SET', 'TAX_CODE', '');
    const estimate = await setting('CO_SET_NEW', 'ESTMATE_TAX', null);
    try {
      expect((await taxes()).defaultCode).toBe('10'); // MS_OPNCOMP.cs:869-872
      await setting('CO_SET', 'TAX_CODE', SECOND.code);
      expect((await taxes()).defaultCode).toBe(SECOND.code); // TR_SALE.cs:14170
      await setting('CO_SET', 'TAX_CODE', '99');
      expect((await taxes()).defaultCode).toBe(''); // no TAX_MAST row: the cells stay blank (:14172)
      await setting('CO_SET', 'TAX_CODE', SECOND.code);
      await exec(
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='M' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
      );
      // An estimate book, ESTMATE_TAX blank = 'N' (:1184-1187).
      expect(await taxes()).toMatchObject({ defaultCode: '', taxInvoice: false });
      await setting('CO_SET_NEW', 'ESTMATE_TAX', 'Y');
      // MsTaxWithEstmate = 'Y' (:14168).
      expect(await taxes()).toMatchObject({ defaultCode: SECOND.code, taxInvoice: false });
    } finally {
      await exec(
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
      );
      await setting('CO_SET', 'TAX_CODE', code);
      await setting('CO_SET_NEW', 'ESTMATE_TAX', estimate);
    }
  });

  it('refuses a book the sale would refuse, with a typed 4xx and no list', async () => {
    // Another family: resolveBookPolicyTx(..., 'SALES'), the sale writer's own book check (sales.ts writeSaleTx).
    expect(await refusal('coBook=PR')).toEqual({
      status: 400,
      body: { error: 'BookPolicyValidationError', message: 'book PR is PURCHASE, expected SALES' },
    });
    // An unknown or retired book never reaches the route: the request scope refuses it (businessScope.ts).
    expect(await refusal('coBook=ZZ')).toEqual({
      status: 409,
      body: { error: 'book-unavailable' },
    });
    const [use] = await rows<{ v: string | null }>(
      `SELECT "CUR_USE"::text v FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
      tenantId,
      BOOK,
    );
    const retire = (value: string | null) =>
      exec(
        `UPDATE "BOOK_DATA" SET "CUR_USE"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
        value,
      );
    await retire('N');
    try {
      expect(await refusal(`coBook=${BOOK}`)).toEqual({
        status: 409,
        body: { error: 'book-unavailable' },
      });
      // WP-C1: a book is active only with CUR_USE = 'Y' (bookPolicy.ts, businessScope.ts); blank is retired too.
      await retire('');
      expect(await refusal(`coBook=${BOOK}`)).toEqual({
        status: 409,
        body: { error: 'book-unavailable' },
      });
    } finally {
      await retire(use?.v ?? null);
    }
    // A retired copy of the book beside the active one: the book type is the active row's, as the resolver checks it.
    const [copy] = await rows<{ id: string }>(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT",
                               "CUR_USE","BOOK_TYPE")
       SELECT tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT",'','M'
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2
       RETURNING row_id::text id`,
      tenantId,
      BOOK,
    );
    try {
      expect(await taxes()).toMatchObject({ defaultCode: '10', taxInvoice: true });
    } finally {
      await exec(
        `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND row_id=$2::bigint`,
        tenantId,
        copy?.id,
      );
    }
  });

  it('reads the settings through the shared resolver: an invalid ESTMATE_TAX or a second CO_SET row is refused', async () => {
    // resolveSettingsBehaviorTx (settingsBehavior.ts) refuses a flag it does not know rather than reading it as 'N'.
    const estimate = await setting('CO_SET_NEW', 'ESTMATE_TAX', 'X');
    try {
      expect(await refusal(`coBook=${BOOK}`)).toEqual({
        status: 400,
        body: {
          error: 'SettingsBehaviorValidationError',
          message: 'CO_SET_NEW.ESTMATE_TAX is invalid: X',
        },
      });
    } finally {
      await setting('CO_SET_NEW', 'ESTMATE_TAX', estimate);
    }
    // ...and a company without exactly one CO_SET row, where MsTaxCode would be one of two values.
    const [extra] = await rows<{ id: string }>(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01') RETURNING row_id::text id`,
      tenantId,
    );
    try {
      expect(await refusal(`coBook=${BOOK}`)).toEqual({
        status: 400,
        body: {
          error: 'SettingsBehaviorValidationError',
          message: 'company 01 must have exactly one CO_SET behavior row',
        },
      });
    } finally {
      await exec(
        `DELETE FROM "CO_SET" WHERE tenant_id=$1 AND row_id=$2::bigint`,
        tenantId,
        extra?.id,
      );
    }
    expect((await taxes()).defaultCode).toBe('10');
  });

  it('refuses a query without the book or with a malformed one; a field it does not know is dropped', async () => {
    for (const query of ['', 'coBook=SALES', `coBook=${BOOK}&coYear=2024`]) {
      const refused = await call('GET', `/sales/taxes?${query}`);
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().code, refused.body).toBe('FST_ERR_VALIDATION');
    }
    // Fastify's AJV removes properties the schema does not list; the answer never depends on a client rate.
    expect(await taxes(`coBook=${BOOK}&taxRatePct=18`)).toEqual(await taxes());
  });

  it('does not guess a code from the rate: a code-less 3% sale is still refused and writes nothing', async () => {
    const before = await rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`, tenantId);
    const refused = await call('POST', '/sales', sale());
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe('tax rate maps to multiple configurations: 3');
    expect(
      await rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`, tenantId),
    ).toEqual(before);
  });

  it('posts code 10 by its code while another 3% master exists', async () => {
    const vchNo = await create('10');
    expect(await header(vchNo)).toEqual({
      code: '10',
      pct: 3,
      tax: TAX,
      sgst: TAX / 2,
      cgst: TAX / 2,
      igst: 0,
      tot: 61800,
    });
    // Ac_Tax.Sales_GST: the code's SR_NO 1 and 2 component rows; the provisioned code 10 has no TAX_AC, so the tax
    // leg takes the sale's fallback account.
    expect(await register(vchNo)).toEqual([
      { sr: 1, type: 'SGST', pct: 1.5, amt: TAX / 2, code: '10' },
      { sr: 2, type: 'CGST', pct: 1.5, amt: TAX / 2, code: '10' },
    ]);
    expect(await taxLegs(vchNo)).toEqual([{ ac: 'GST', cr: TAX }]);
  });

  it('posts the second code to an inter-state customer as its IGST row and its own account', async () => {
    const vchNo = await create(SECOND.code, OUTSTATE);
    // TR_SALE.cs:15277-15283: AC_GST_TYPE 'I' puts the whole tax in IGST_TAX, none in SGST/CGST.
    expect(await header(vchNo)).toEqual({
      code: SECOND.code,
      pct: 3,
      tax: TAX,
      sgst: 0,
      cgst: 0,
      igst: TAX,
      tot: 61800,
    });
    // Ac_Tax.cs:96 (Sales_GST): one row at SR_NO 3, TAX_TYPE and TAX_PRC of the code's C.SR_NO = 3 row, the whole
    // TAX_AMT, for D.AC_GST_TYPE = 'I'.
    expect(await register(vchNo)).toEqual([
      { sr: 3, type: 'IGST', pct: 3, amt: TAX, code: SECOND.code },
    ]);
    // Ac_Ledr Sales_Ledr: the tax leg on the header row's TAX_AC, inter-state as intra-state.
    expect(await taxLegs(vchNo)).toEqual([{ ac: SECOND.account, cr: TAX }]);
  });

  it('posts the second 3% master picked by the operator to its own account; reopen and edit keep the code', async () => {
    const vchNo = await create(SECOND.code);
    expect((await header(vchNo))?.code).toBe(SECOND.code);
    expect(await register(vchNo)).toEqual([
      { sr: 1, type: 'SGST', pct: 1.5, amt: TAX / 2, code: SECOND.code },
      { sr: 2, type: 'CGST', pct: 1.5, amt: TAX / 2, code: SECOND.code },
    ]);
    // Ac_Ledr Sales_Ledr posts the tax to the header row's TAX_AC (D.SR_NO = 0).
    expect(await taxLegs(vchNo)).toEqual([{ ac: SECOND.account, cr: TAX }]);

    // DISPLAY_DATA shows the stored code and the header row's name (TR_SALE.cs:14252-14254, :14337-14342).
    const read = await call('GET', `/sales/${vchNo}?coBook=${BOOK}`);
    expect(read.statusCode, read.body).toBe(200);
    expect(read.json()).toMatchObject({
      taxCode: SECOND.code,
      taxName: SECOND.name,
      taxRatePct: 3,
    });

    const edited = await call('PUT', `/sales/${vchNo}`, {
      ...sale('10'),
      expectedVersion: read.json().version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await header(vchNo))?.code).toBe('10');
    expect((await register(vchNo)).map((row) => row.code)).toEqual(['10', '10']);
    expect(await taxLegs(vchNo)).toEqual([{ ac: 'GST', cr: TAX }]);

    const version = (await call('GET', `/sales/${vchNo}?coBook=${BOOK}`)).json().version;
    const removed = await call(
      'DELETE',
      `/sales/${vchNo}?coBook=${BOOK}&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await register(vchNo)).toEqual([]);
    expect(await taxLegs(vchNo)).toEqual([]);
  });
});
