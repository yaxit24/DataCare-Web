import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { billOldMetalCell } from '../src/modules/sales/linkedOldPurchaseSale.js';
import { formatVoucherNo as fmt } from '../src/modules/vouchers/numbering.js';
import { seedLinked } from './support/linkedSaleCompany.js';
import { tenantTables } from './support/tenantSnapshot.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B394 through POST / PUT / GET /sales: a counter user who reopens a bill and types another Old Gold amount gets a NEW
 * purchase (TR_SALE.cs:18762 opens TR_PURC only for a changed amount; TR_PURC.cs:12439-12441 asks Edit only in edit
 * mode). The request says `action: 'add'`; the stored purchase is not sent and stays untouched. A purchase the request
 * leaves out is never removed: only `remove` names one, with the Purchase Delete right. The bill's Old Gold cell after
 * the add follows `billOldMetalCell` (the open point Win(2) checks on the lab desktop). Synthetic fixtures only.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const CO = '01';
const LC = '01';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const PASSWORD = 'B394-Reopen-Old-Gold!2027';
const ADMIN = 'b394admin';
const CLERK = 'b394clerk'; // Sales only
const PVIEW = 'b394pview'; // Sales, and Purchase View without Edit or Delete

const LINE = {
  itCode: 'OGS22',
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  touch: 91.6,
  rate: 6123.45,
  labourType: 'per_gram' as const,
  labourRate: 237.5,
};
const goldPurchase = (amount = 20000) => ({
  taxRatePct: 0,
  interState: false,
  lines: [
    { itCode: 'OLDG', pcs: 1, grossWt: 5.2, netWt: 5, touch: 90, metalAmount: amount, metal: 'G' },
  ],
});
const silverPurchase = (amount = 3000) => ({
  taxRatePct: 0,
  interState: false,
  lines: [
    { itCode: 'OLDS', pcs: 1, grossWt: 50, netWt: 48, touch: 80, metalAmount: amount, metal: 'S' },
  ],
});

d('B394: a reopened sale adds an Old Gold purchase; the stored one stays', () => {
  const TENANT = 'b394-reopen-sale';
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const rows = (sql: string, ...p: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql, TENANT, ...p);
  const body = (over: Record<string, unknown> = {}) => ({
    coBook: 'SL',
    acCode: 'OGCUST',
    acName: 'Synthetic Old Gold Buyer',
    vchDate: DAY,
    taxRatePct: 3,
    taxCode: '10',
    interState: false,
    cashAmt: 1000,
    lines: [LINE],
    ...over,
  });
  const call = (login: string, method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[login]! },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const read = async (login: string, saleNo: string) => {
    const response = await call(login, 'GET', `/sales/${saleNo}?coBook=SL`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  };
  const put = async (login: string, saleNo: string, over: Record<string, unknown>) =>
    call(login, 'PUT', `/sales/${saleNo}`, {
      ...body(over),
      expectedVersion: (await read(ADMIN, saleNo)).version,
    });
  /** The admin's sale with old gold of `amount`: its number and its purchase's. */
  const adminSale = async (linkedOldPurchase: unknown = { gold: goldPurchase() }) => {
    const created = await call(ADMIN, 'POST', '/sales', body({ linkedOldPurchase }));
    expect(created.statusCode, created.body).toBe(201);
    const saleNo = fmt(created.json().vchNo);
    return { saleNo, prNo: (await purchasesOf(saleNo))[0]!.v as string };
  };
  const purchasesOf = (saleNo: string, book = '043') =>
    rows(
      `SELECT "VCH_NO" v,"BILL_OS"::float os FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "SL_BILL_NO"=$3
        ORDER BY "VCH_NO"`,
      book,
      saleNo,
    );
  /** Every row of one purchase as stored: its xmin and row ids too, so a rewrite shows. */
  const stamp = async (prNo: string, book = '043') => ({
    header: await rows(
      `SELECT xmin::text x,row_id::text id FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      book,
      prNo,
    ),
    lines: await rows(
      `SELECT xmin::text x,row_id::text id FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 2`,
      book,
      prNo,
    ),
    ledger: await rows(
      `SELECT xmin::text x,row_id::text id FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 2`,
      book,
      prNo,
    ),
    stock: await rows(
      `SELECT xmin::text x,row_id::text id FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 2`,
      book,
      prNo,
    ),
  });
  /** The posted figures of one voucher (no row ids, numbers or users). */
  const posted = async (book: string, vchNo: string) => ({
    ledger: await rows(
      `SELECT btrim("AC_CODE") ac,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr,
              coalesce("FINE_WT",0)::float fine
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1,2,3,4`,
      book,
      vchNo,
    ),
    stock: await rows(
      `SELECT btrim("IT_CODE") it,coalesce("ITM_GWT",0)::float gwt,coalesce("ITM_NWT",0)::float nwt
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1,2,3`,
      book,
      vchNo,
    ),
  });
  const header = async (saleNo: string) =>
    (
      await rows(
        `SELECT "TOT_AMT"::float tot,"BILL_OS"::float os,"OLD_GL_AMT"::float gl_amt,"OLD_GL"::float gl,
                "OLD_SL_AMT"::float sl_amt
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        saleNo,
      )
    )[0];
  const partyNet = async () =>
    (
      await rows(
        `SELECT coalesce(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),0)::float n FROM "AC_DATA"
          WHERE tenant_id=$1 AND btrim("AC_CODE")='OGCUST' AND coalesce("FINE_WT",0)=0`,
      )
    )[0].n as number;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    for (const t of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id = $1`, TENANT);
    await seedLinked(owner, runtime, TENANT);
    const hash = await hashPassword(PASSWORD);
    for (const [login, catg] of [
      [ADMIN, 'ADMIN'],
      [CLERK, 'USER'],
      [PVIEW, 'USER'],
    ] as const)
      await owner.$executeRawUnsafe(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,$4,'Y','Y','Y','N')`,
        TENANT,
        login,
        hash,
        catg,
      );
    for (const [login, menu, edit, del] of [
      [CLERK, 'Sales', 'Y', 'Y'],
      [PVIEW, 'Sales', 'Y', 'Y'],
      [PVIEW, 'Purchase', 'N', 'N'],
    ] as const)
      await owner.$executeRawUnsafe(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y',$4,$5,'Y')`,
        TENANT,
        login,
        menu,
        edit,
        del,
      );
    app = await buildApp({
      prisma: runtime,
      secret: 'b394-reopen-old-gold-route-test-signing-secret',
      secureCookies: false,
    });
    for (const login of [ADMIN, CLERK, PVIEW]) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': TENANT },
        payload: { coCode: CO, lcCode: LC, coYear: YEAR, loginName: login, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[login] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) {
      for (const t of await tenantTables(owner))
        await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id = $1`, TENANT);
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  it('the clerk without Purchase View adds a new Old Gold purchase: a second one is written, the first untouched', async () => {
    const { saleNo, prNo } = await adminSale();
    // The reference: what the administrator's own new 8,000 purchase posts.
    const reference = await adminSale({ gold: goldPurchase(8000) });
    const first = await stamp(prNo);
    const firstPosted = await posted('043', prNo);
    const netBefore = await partyNet();
    const reopened = await read(CLERK, saleNo);
    expect(reopened.linkedOldPurchases).toEqual([
      { metal: 'G', coBook: '043', vchNo: prNo, amount: 20000, netWt: 5 },
    ]);

    const added = await put(CLERK, saleNo, {
      linkedOldPurchase: { action: 'add', gold: [goldPurchase(8000)] },
    });
    expect(added.statusCode, added.body).toBe(200);
    const after = await purchasesOf(saleNo);
    expect(after.map((p) => p.os)).toEqual([20000, 8000]);
    const newNo = after[1]!.v as string;
    expect(added.json().linkedOldPurchases).toEqual([
      expect.objectContaining({ vchNo: prNo, amount: 20000, created: false }),
      expect.objectContaining({ vchNo: newNo, amount: 8000, created: true }),
    ]);
    // The stored purchase: not a row rewritten, its postings as they were.
    expect(await stamp(prNo)).toEqual(first);
    expect(await posted('043', prNo)).toEqual(firstPosted);
    // The new purchase posts as the administrator's own would.
    expect(await posted('043', newNo)).toEqual(await posted('043', reference.prNo));
    // The bill's Old Gold cell (billOldMetalCell, the open point) and BILL_OS beside it.
    const cell = billOldMetalCell([{ amount: 20000 }, { amount: 8000 }] as any[], (p) => p.amount);
    const h = await header(saleNo);
    expect(h.gl_amt).toBe(cell);
    expect(h.os).toBeCloseTo(h.tot - 1000 - cell, 2);
    // The sale still debits the party its total less cash; the new purchase credits it 8,000 through its own ledger.
    expect(await partyNet()).toBeCloseTo(netBefore - 8000, 2);
  });

  it('a request that leaves the stored purchase out, without add or remove, removes nothing', async () => {
    const { saleNo, prNo } = await adminSale();
    const first = await stamp(prNo);
    const empty = await put(CLERK, saleNo, { cashAmt: 1500, linkedOldPurchase: {} });
    expect(empty.statusCode, empty.body).toBe(200);
    expect(await stamp(prNo)).toEqual(first);
    expect(await header(saleNo)).toMatchObject({ gl_amt: 20000 });
    // Only silver sent: gold stays as stored beside the new silver purchase.
    const silver = await put(CLERK, saleNo, { linkedOldPurchase: { silver: silverPurchase() } });
    expect(silver.statusCode, silver.body).toBe(200);
    expect(await stamp(prNo)).toEqual(first);
    expect((await purchasesOf(saleNo, '044')).map((p) => p.os)).toEqual([3000]);
    expect(await header(saleNo)).toMatchObject({ gl_amt: 20000, sl_amt: 3000 });
  });

  it('removing a stored purchase still needs Purchase Delete, named in remove; add never edits or removes', async () => {
    const { saleNo, prNo } = await adminSale();
    const first = await stamp(prNo);
    const remove = { remove: [{ coBook: '043', vchNo: prNo }] };
    for (const login of [CLERK, PVIEW]) {
      const refused = await put(login, saleNo, { linkedOldPurchase: remove });
      expect(refused.statusCode, refused.body).toBe(403);
      expect(refused.json()).toMatchObject({
        error: 'forbidden',
        form: 'Purchase/Purchase Invoice',
        action: 'delete',
        message: 'You need the Purchase Delete right to remove the Old Gold purchase of this bill',
      });
    }
    for (const [linkedOldPurchase, message] of [
      [
        { action: 'add', gold: [{ ...goldPurchase(), vchNo: prNo }] },
        `an 'add' request carries new purchases only; purchase ${prNo} is a stored one`,
      ],
      [{ action: 'add', ...remove }, "an 'add' request removes nothing"],
      [{ action: 'remove' }, "linkedOldPurchase.action must be 'add'"],
      [{ remove: [{ coBook: '043', vchNo: '99999' }] }, 'purchase 043/99999 is not linked'],
    ] as const) {
      const bad = await put(ADMIN, saleNo, { linkedOldPurchase });
      expect(bad.statusCode, bad.body).toBe(400);
      expect(bad.json().message).toContain(message);
    }
    expect(await stamp(prNo)).toEqual(first);
    const removed = await put(ADMIN, saleNo, { linkedOldPurchase: remove });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await purchasesOf(saleNo)).toEqual([]);
    expect(await header(saleNo)).toMatchObject({ gl_amt: 0 });
  });

  it("the administrator's purchase saved again unchanged by a user with Purchase View but not Edit: 200, xmin unchanged", async () => {
    const { saleNo, prNo } = await adminSale();
    const first = await stamp(prNo);
    const reopened = await read(PVIEW, saleNo);
    expect(reopened.linkedOldPurchases[0].purchase).toBeTruthy();
    const again = await put(PVIEW, saleNo, {
      cashAmt: 1200,
      linkedOldPurchase: { gold: goldPurchase() },
    });
    expect(again.statusCode, again.body).toBe(200);
    expect(await stamp(prNo)).toEqual(first);
    // A change still needs Edit.
    const changed = await put(PVIEW, saleNo, { linkedOldPurchase: { gold: goldPurchase(21000) } });
    expect(changed.statusCode, changed.body).toBe(403);
    expect(changed.json()).toMatchObject({ action: 'update' });
    expect(await stamp(prNo)).toEqual(first);
  });
});
