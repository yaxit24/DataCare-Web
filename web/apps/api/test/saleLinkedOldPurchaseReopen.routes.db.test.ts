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
 * B394 through POST / PUT / GET /sales, as the lab desktop showed it (Win(2) D8; decided by the Mac, 1 Jan 2027):
 * - A reopened bill with a linked purchase: a new Old Gold amount reopens THAT purchase (TR_PURC.cs:13724-13741 finds it
 *   by SL_BILL_NO / SL_BILL_DBCD), changed and saved under its number; that needs Purchase Edit, else "You Have No
 *   Rights....." and the bill and the purchase as they were (TR_PURC.cs:12439-12441).
 * - A reopened bill with no linked purchase yet: the first one is a new entry (TR_PURC finds none and stays in Add mode),
 *   so it goes with the bill's own right (B389).
 * - A purchase the request leaves out is never removed: only `remove` names one, with Purchase Delete.
 * - A second purchase linked through the Purchase menu (Sl Bil No): the bill never asks for more than its total less ALL
 *   its linked old gold (`billOldMetalCell`; the desktop's forced path C asks 20,000 too much).
 * Synthetic fixtures only.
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
const CLERK = 'b394clerk'; // Sales only (no Purchase right)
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

  it('a reopened bill edits its linked purchase under its number; without Purchase Edit: "You Have No Rights....." and nothing changes', async () => {
    const { saleNo, prNo } = await adminSale();
    const first = await stamp(prNo);
    const was = await header(saleNo);
    // The user who may view the purchase but not edit it changes its amount: refused in the desktop's words.
    expect((await read(PVIEW, saleNo)).linkedOldPurchases[0].purchase).toBeTruthy();
    const refused = await put(PVIEW, saleNo, { linkedOldPurchase: { gold: goldPurchase(5000) } });
    expect(refused.statusCode, refused.body).toBe(403);
    expect(refused.json()).toMatchObject({
      error: 'forbidden',
      form: 'Purchase/Purchase Invoice',
      action: 'update',
      message: 'You Have No Rights.....',
    });
    expect(await stamp(prNo)).toEqual(first);
    expect(await header(saleNo)).toEqual(was);
    // With the Edit right: the same purchase, same number, rewritten to 5,000; the bill follows.
    const edited = await put(ADMIN, saleNo, { linkedOldPurchase: { gold: goldPurchase(5000) } });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await purchasesOf(saleNo)).map((p) => [p.v, p.os])).toEqual([[prNo, 5000]]);
    const h = await header(saleNo);
    expect(h.gl_amt).toBe(5000);
    expect(h.os).toBeCloseTo(h.tot - 1000 - 5000, 2);
  });

  it("a reopened bill with no linked purchase yet: the first one is new and goes with the bill's own right", async () => {
    const created = await call(ADMIN, 'POST', '/sales', body());
    expect(created.statusCode, created.body).toBe(201);
    const saleNo = fmt(created.json().vchNo);
    const added = await put(CLERK, saleNo, { linkedOldPurchase: { gold: goldPurchase(8000) } });
    expect(added.statusCode, added.body).toBe(200);
    const [pr] = await purchasesOf(saleNo);
    expect(pr!.os).toBe(8000);
    const reference = await adminSale({ gold: goldPurchase(8000) });
    expect(await posted('043', pr!.v)).toEqual(await posted('043', reference.prNo));
    expect(await header(saleNo)).toMatchObject({ gl_amt: 8000 });
  });

  it('a request that leaves the stored purchase out, without remove, removes nothing', async () => {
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

  it('removing a stored purchase needs Purchase Delete and is named in remove', async () => {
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
        message: 'You Have No Rights.....',
      });
    }
    for (const [linkedOldPurchase, message] of [
      [{ action: 'add' }, 'linkedOldPurchase.action is not taken'],
      [{ remove: [{ coBook: '043', vchNo: '99999' }] }, 'purchase 043/99999 is not linked'],
      [{ remove: 'all' }, 'linkedOldPurchase.remove must be a list'],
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
  });

  it("a second linked purchase (the desktop's forced path C, as imported): the bill asks its total less ALL its linked old gold", async () => {
    // The desktop's forced path C (Win(2) D8): 20,000 with the bill, 5,000 linked later by Sl Bil No; the desktop's cell
    // shows 5,000 and its O/S asks 20,000 too much. The web's Purchase menu cannot link a purchase to a sale (the link is
    // set only by the bill's own Old Gold path, purchase.ts createPurchaseTx), so the second one here is a desktop
    // purchase as the import brings it.
    const { saleNo, prNo } = await adminSale();
    const viaMenu = await call(ADMIN, 'POST', '/purchases', {
      coBook: '043',
      acCode: 'OGCUST',
      acName: 'Synthetic Old Gold Buyer',
      vchDate: DAY,
      ...goldPurchase(5000),
      saleBillNo: saleNo,
      saleBillLc: LC,
      saleBillYear: YEAR,
      saleBillBook: 'SL',
    });
    expect(viaMenu.statusCode, viaMenu.body).toBe(201);
    const menuNo = fmt(viaMenu.json().vchNo);
    // Not linked: the web's Purchase menu never links a purchase to a sale.
    expect((await purchasesOf(saleNo)).map((p) => p.v)).toEqual([prNo]);
    // The imported desktop link (PR_DATA / PR_DETL SL_BILL_*).
    for (const table of ['PR_DATA', 'PR_DETL'])
      await owner.$executeRawUnsafe(
        `UPDATE "${table}" SET "SL_BILL_NO"=$2,"SL_BILL_LC"=$3,"SL_BILL_YRCD"=$4,"SL_BILL_DBCD"='SL'
          WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$5`,
        TENANT,
        saleNo,
        LC,
        YEAR,
        menuNo,
      );
    const both = await purchasesOf(saleNo);
    expect(both.map((p) => p.os)).toEqual([20000, 5000]);
    const netBefore = await partyNet();
    // Reopened and saved again, as the screen sends it when nothing changed (no linkedOldPurchase).
    const reopened = await read(ADMIN, saleNo);
    expect(reopened.linkedOldPurchases.map((p: any) => p.amount)).toEqual([20000, 5000]);
    const again = await put(ADMIN, saleNo, {});
    expect(again.statusCode, again.body).toBe(200);
    const cell = billOldMetalCell([{ amount: 20000 }, { amount: 5000 }] as any[], (p) => p.amount);
    expect(cell).toBe(25000);
    const h = await header(saleNo);
    expect([h.gl_amt, h.gl]).toEqual([25000, 10]);
    expect(h.os).toBeCloseTo(h.tot - 1000 - 25000, 2);
    // The party's ledger did not move: the sale still debits its total less cash, both purchases credit theirs.
    expect(await partyNet()).toBeCloseTo(netBefore, 2);
    expect(await stamp(prNo)).toBeTruthy();
  });
});
