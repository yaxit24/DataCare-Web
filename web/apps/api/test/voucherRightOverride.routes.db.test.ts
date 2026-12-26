import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G22 / X02: the per-voucher USER_UPDATE / USER_DELETE override. Every desktop voucher form refuses a save of an
 * opened voucher with "You Have No Rights....." unless the voucher's own USER_UPDATE is 'Y' or the user holds the
 * form's Edit right, and a delete unless USER_DELETE is 'Y' or the user holds Delete:
 *   TR_CASH.cs:2765-2766 (read), :2947 (save), :3211 (delete)
 *   TR_CONTRA.cs:2451-2452 (read)
 *   TR_TAG_OPBL.cs:10785 (save), :11374 (delete)
 *   TR_SALE.cs:14417-14418, :15070, :16310 (the same block)
 * The user below may open the forms (View) but has neither Edit nor Delete.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-x1-voucher-override';
const PASSWORD = 'Voucher-Override-Route!2026';
const SECRET = 'voucher-override-route-signing-secret-over-thirty-two';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

type Family = {
  name: string;
  table: string;
  book: string;
  create: string;
  body: Record<string, unknown>;
  path: (vchNo: string) => string;
  /** The PUT body for an unchanged save, when the family is edited through PUT in this test. */
  edit?: (version: string) => Record<string, unknown>;
};

const receipt = {
  coBook: 'RCT',
  partyAc: 'CUST01',
  partyName: 'Walk-in Customer',
  amount: 100,
  mode: 'cash',
  vchDate: DAY,
};
const contra = {
  coBook: 'CON',
  vchDate: DAY,
  lines: [
    { crdr: 'DR', acCode: 'BANK', amount: 50 },
    { crdr: 'CR', acCode: 'CASH', amount: 50 },
  ],
};
const fineJv = {
  coBook: 'FJV',
  vchDate: DAY,
  metal: 'G',
  lines: [
    { crdr: 'DR', acCode: 'CUST01', fine: 2 },
    { crdr: 'CR', acCode: 'CASH', fine: 2 },
  ],
};
const families: Family[] = [
  {
    name: 'Cash Received',
    table: 'CASH_DATA',
    book: 'RCT',
    create: '/receipts',
    body: receipt,
    path: (vchNo) => `/receipts/${vchNo}`,
    edit: (version) => ({ ...receipt, expectedVersion: version }),
  },
  {
    name: 'Contra',
    table: 'CONTRA_DATA',
    book: 'CON',
    create: '/contra',
    body: contra,
    path: (vchNo) => `/contra/${vchNo}`,
    edit: (version) => ({ ...contra, expectedVersion: version }),
  },
  {
    name: 'Fine Jv',
    table: 'CONTRA_DATA',
    book: 'FJV',
    create: '/fine-jv',
    body: fineJv,
    path: (vchNo) => `/fine-jv/${vchNo}`,
    edit: (version) => ({ ...fineJv, expectedVersion: version }),
  },
  {
    name: 'Tag Opening',
    table: 'BAR_DATA',
    book: 'TOP',
    create: '/stock/tag-opening',
    body: {
      coBook: 'TOP',
      vchDate: DAY,
      lines: [{ tagNo: 'X1-OVR', itCode: 'GL', pcs: 1, grossWt: 10, netWt: 10, touch: 90 }],
    },
    path: (vchNo) => `/stock/tag-opening/${vchNo}`,
  },
  {
    name: 'Approval Isu',
    table: 'APR_DATA',
    book: 'TUR',
    create: '/tour/issue',
    body: {
      coBook: 'TUR',
      vchDate: DAY,
      partyAc: 'CUST01',
      empCode: 'E01',
      vchDesc: 'X1 ISSUE',
      lines: [{ itCode: 'GL', tagNo: 'N', vchSrno: 0, pcs: 1, grossWt: 10, netWt: 10, touch: 90 }],
    },
    path: (vchNo) => `/tour/${vchNo}`,
  },
];

(enabled ? describe : describe.skip)('G22 per-voucher USER_UPDATE / USER_DELETE override', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  let keySeq = 0;
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const send = (
    user: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[user] ?? '', 'idempotency-key': `x1-ovr-${++keySeq}` },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const login = async (user: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookies[user] = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const setFlag = (
    family: Family,
    vchNo: string,
    column: 'USER_UPDATE' | 'USER_DELETE',
    flag: string,
  ) =>
    exec(
      `UPDATE "${family.table}" SET "${column}"=$4 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      family.book,
      vchNo,
      flag,
    );
  const headerCount = async (family: Family, vchNo: string) =>
    (
      (await owner.$queryRawUnsafe(
        `SELECT count(*)::int n FROM "${family.table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        family.book,
        vchNo,
      )) as Array<{ n: number }>
    )[0]!.n;
  const versionOf = async (family: Family, vchNo: string) => {
    const read = await send('admin', 'GET', `${family.path(vchNo)}?coBook=${family.book}`);
    expect(read.statusCode, read.body).toBe(200);
    return String(read.json().version ?? '');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    // B108: Contra_Ledr posts a Contra book's ledger legs only when BOOK_INOUT is 'O' (Ac_Ledr.cs:842, :844), and a user
    // request reads its source voucher from AC_DATA (UT_USER_REQUEST); the fixture states the outward
    // book it needs.
    await exec(
      `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"='CON'`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','CUST01','Walk-in Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,'01','GL','Fixture Gold','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E01','Fixture Employee')`,
      tenantId,
    );
    const hash = await hashPassword(PASSWORD);
    for (const [user, catg] of [
      ['admin', 'ADMIN'],
      ['viewer', 'USER'],
      ['outsider', 'USER'],
    ] as const)
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,$4,'Y','Y','Y','N')`,
        tenantId,
        user,
        hash,
        catg,
      );
    // View only: the forms open, but Edit and Delete are not granted. `outsider` has no form rights at all.
    for (const subMenu of [
      'Cash Received',
      'Contra Entry',
      'Fine Jv Entry',
      'Tag Opening Balance',
      'Approval Isu',
      'User Request',
    ])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01','viewer','Transaction',$2,'Y','N','N','Y')`,
        tenantId,
        subMenu,
      );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of ['admin', 'viewer', 'outsider']) await login(user);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  for (const family of families) {
    it(`${family.name}: a View-only user deletes only a voucher whose USER_DELETE is 'Y'`, async () => {
      const created = await send('admin', 'POST', family.create, family.body);
      expect(created.statusCode, created.body).toBe(201);
      const body = created.json();
      const vchNo = String(body.voucherNo ?? body.vchNo).padStart(5, '0');
      const url = async () =>
        `${family.path(vchNo)}?coBook=${family.book}&expectedVersion=${await versionOf(family, vchNo)}`;

      const refused = await send('viewer', 'DELETE', await url());
      expect(refused.statusCode, refused.body).toBe(403);
      expect(refused.json()).toMatchObject({ error: 'forbidden', action: 'delete' });
      // USER_UPDATE alone does not open the delete (TR_CASH.cs:3211 reads UsDelete).
      await setFlag(family, vchNo, 'USER_UPDATE', 'Y');
      expect((await send('viewer', 'DELETE', await url())).statusCode).toBe(403);
      await setFlag(family, vchNo, 'USER_DELETE', 'Y');
      // A user who cannot open the form gets nothing from the flag.
      expect((await send('outsider', 'DELETE', await url())).statusCode).toBe(403);
      expect(await headerCount(family, vchNo)).toBeGreaterThan(0);

      const removed = await send('viewer', 'DELETE', await url());
      expect(removed.statusCode, removed.body).toBe(200);
      expect(await headerCount(family, vchNo)).toBe(0);
    });

    if (family.edit)
      it(`${family.name}: a View-only user saves an opened voucher only when its USER_UPDATE is 'Y'`, async () => {
        const created = await send('admin', 'POST', family.create, family.body);
        expect(created.statusCode, created.body).toBe(201);
        const body = created.json();
        const vchNo = String(body.voucherNo ?? body.vchNo).padStart(5, '0');
        const put = async (user: string) =>
          send(user, 'PUT', family.path(vchNo), family.edit!(await versionOf(family, vchNo)));

        const refused = await put('viewer');
        expect(refused.statusCode, refused.body).toBe(403);
        expect(refused.json()).toMatchObject({ error: 'forbidden', action: 'update' });
        await setFlag(family, vchNo, 'USER_DELETE', 'Y');
        expect((await put('viewer')).statusCode).toBe(403);
        await setFlag(family, vchNo, 'USER_UPDATE', 'Y');
        expect((await put('outsider')).statusCode).toBe(403);
        const saved = await put('viewer');
        expect(saved.statusCode, saved.body).toBe(200);
      });
  }

  it('refuses when the path names another book than the scope the flag was read from', async () => {
    // A route that takes its book from the path (PUT /utilities/user-requests/:coBook/:vchNo spreads the path
    // params over the body) must not be authorised by the flag of a voucher in the body's book.
    const flagged = await send('admin', 'POST', '/receipts', receipt);
    expect(flagged.statusCode, flagged.body).toBe(201);
    const flaggedNo = String(flagged.json().vchNo).padStart(5, '0');
    await exec(
      `UPDATE "CASH_DATA" SET "USER_UPDATE"='Y',"USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2`,
      tenantId,
      flaggedNo,
    );
    // A contra voucher with the same number, and a user request against it, written by the administrator.
    let contraNo = '';
    while (contraNo !== flaggedNo) {
      const made = await send('admin', 'POST', '/contra', contra);
      expect(made.statusCode, made.body).toBe(201);
      contraNo = String(made.json().vchNo).padStart(5, '0');
      expect(Number(contraNo)).toBeLessThanOrEqual(Number(flaggedNo));
    }
    const request = {
      coBook: 'CON',
      vchNo: contraNo,
      acCode: 'BANK',
      remark: 'X1',
      requestType: 'E',
    };
    const made = await send('admin', 'POST', '/utilities/user-requests', request);
    expect(made.statusCode, made.body).toBe(201);
    const requests = () =>
      owner.$queryRawUnsafe(
        `SELECT "CO_BOOK","VCH_NO","EDIT_USER","EDIT_RMARK","REQ_TYPE","REQ_TIME"::text FROM "USER_REQUEST"
          WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO"`,
        tenantId,
      );
    const before = await requests();
    expect(before).toHaveLength(1);

    const payload = { ...request, coBook: 'RCT', remark: 'viewer edit' };
    const put = await send('viewer', 'PUT', `/utilities/user-requests/CON/${contraNo}`, payload);
    expect(put.statusCode, put.body).toBe(403);
    const removed = await send(
      'viewer',
      'DELETE',
      `/utilities/user-requests/CON/${contraNo}?coBook=RCT`,
    );
    expect(removed.statusCode, removed.body).toBe(403);
    expect(await requests()).toEqual(before);
  });
});
