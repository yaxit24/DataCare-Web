import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { T_BOOK_OLD_METAL } from '../src/modules/sales/salesOrderLinkedPurchase.js';
import { billOldMetalCell } from '../src/modules/sales/linkedOldPurchaseSale.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G06 through the Sales Order routes (POST / PUT / GET /sales-orders, routes/salesOrderLinked.ts):
 * - `linkedOldPurchase` writes the URD purchase on a T order book (TR_SALE_ORD.cs:11158-11240). B389: a new one goes
 *   with the order's own right (TR_PURC.cs:12439-12441 asks Edit only in edit mode); changing a stored one needs
 *   Purchase Edit and removing one Purchase Delete, each refused 403 naming the Purchase form.
 * - GET returns `linkedOldPurchases`, with the purchase reopen view only for a user who may view Purchase.
 * - B394: an edit that leaves a metal out keeps its purchase; one named in `remove` is deleted and the advance drops by its
 *   amount. A clerk without Purchase View adds a new purchase (`action: 'add'`) beside the stored one, untouched.
 * - An edit that keeps the purchase but changes the party is refused (the purchase is on the old party).
 * - A rate-cut order with a linked purchase: OLD_GL = purchase net weight + RCUT_FINE (:9143), ADV_AMT 0 and RCUT_AMT
 *   the tender total (:9124-9133), and leg 11's debit CASH_AMT + OLD_GL_AMT (Ac_Ledr.cs:53).
 * - M2: a T book without a linked purchase refuses typed old gold and in-bill old metal rows (:11226-11232).
 * Synthetic fixtures only.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const PASSWORD = 'G06-Order-Urd-Routes!2026';
const SECRET = 'g06-order-urd-routes-signing-secret-over-thirty-two';
const ADMIN = 'g06admin';
const CLERK = 'g06clerk';
const PVIEW = 'g06pview'; // B394: Sales Order, and Purchase View without Edit or Delete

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

d('Sales Order linked URD purchase through the routes (G06)', () => {
  const tenantId = 'g06-order-urd-routes';
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, tenantId, ...p);
  const rows = (sql: string, ...p: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql, tenantId, ...p);
  const path = (suffix = '', book = 'OBK') =>
    `/sales-orders${suffix}?${new URLSearchParams({ coCode: '01', lcCode: '01', coYear: YEAR, coBook: book })}`;
  const call = (who: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[who]! },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const order = (over: Record<string, unknown> = {}) => ({
    acCode: 'OGCUST',
    acName: 'Synthetic Old Gold Buyer',
    vchDate: DAY,
    taxRatePct: 0,
    taxCode: '00',
    advanceAmount: 1000,
    oldMetalRows: [],
    lines: [
      {
        itCode: 'OGS22',
        designImageId: 'N',
        pcs: 1,
        grossWt: 10,
        netWt: 10,
        touch: 100,
        rate: 6000,
        labourType: 'G',
        labourRate: 0,
        components: [],
      },
    ],
    ...over,
  });
  const no = (response: { json: () => any }) => String(response.json().vchNo).padStart(5, '0');
  const header = async (vchNo: string) =>
    (
      await rows(
        `SELECT "ADV_AMT"::float adv,"RCUT_AMT"::float rcut,"OLD_GL_AMT"::float gl_amt,"OLD_GL"::float gl,
                "OLD_SL_AMT"::float sl_amt,btrim("AC_CODE") ac
           FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='OBK' AND "VCH_NO"=$2`,
        vchNo,
      )
    )[0];
  const linked = (vchNo: string) =>
    rows(
      `SELECT "CO_BOOK" book,btrim("AC_CODE") ac FROM "PR_DATA"
        WHERE tenant_id=$1 AND "SL_BILL_DBCD"='OBK' AND "SL_BILL_NO"=$2 ORDER BY "CO_BOOK"`,
      vchNo,
    );
  const copyBook = async (from: string, to: string, set: Record<string, string>) => {
    for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
      const cols: string[] = (
        await owner.$queryRawUnsafe<Array<{ c: string }>>(
          `SELECT column_name c FROM information_schema.columns
            WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
          table,
        )
      ).map((r) => r.c);
      const select = cols
        .map((c) =>
          c === 'CO_BOOK' ? '$3' : table === 'BOOK_DATA' && c in set ? `'${set[c]}'` : `"${c}"`,
        )
        .join(',');
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, to);
      await exec(
        `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
         SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        from,
        to,
      );
    }
  };
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const clearVouchers = async () => {
    for (const table of [
      'SL_ORD_DATA',
      'SL_ORD_DETL',
      'SL_ORD_IDTL',
      'SL_ORD_ADJ',
      'SL_PR_DETL',
      'PR_DATA',
      'PR_DETL',
      'PR_IDTL',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'MAIN_STOCK',
      'TEMP_BOOK_DATA',
      'TAX_DATA',
      'DELETE_DATA',
    ])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await copyBook('PR', '043', { BOOK_NAME: 'Gold URD Purchase', BOOK_SNAME: 'GLURD' });
    await copyBook('PR', '044', { BOOK_NAME: 'Silver URD Purchase', BOOK_SNAME: 'SLURD' });
    await copyBook('SOR', 'OBK', { BOOK_NAME: 'Order Booking', BOOK_TYPE: 'T' });
    await exec(
      `UPDATE "CO_SET" SET "TAX_ROF"=NULL,"LBR_ROF"=NULL,"ITM_RATE_ROF"=NULL,"CASH_LIMIT"=NULL,"LOCK_DATE"=NULL
        WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','OGCUST','Synthetic Old Gold Buyer','L','20'),
              ($1,'01','01','OGOTHER','Synthetic Other Buyer','L','20')`,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','OG1','Synthetic Gold','SALES','PURCHASE'),($1,'01','OS1','Synthetic Silver','SALES','PURCHASE')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','OGS22','Synthetic Gold 22','G','OG1'),($1,'01','OLDG','Synthetic Old Gold','G','OG1'),
              ($1,'01','OLDS','Synthetic Old Silver','S','OS1')`,
    );
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N'),($1,'01',$4,$3,'USER','Y','Y','Y','N'),
              ($1,'01',$5,$3,'USER','Y','Y','Y','N')`,
      ADMIN,
      hash,
      CLERK,
      PVIEW,
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,'01','01',$2,'Sales','Sales Order','Y','Y','Y','Y'),
              ($1,'01','01',$2,'Transaction','Purchase','Y','N','N','Y')`,
      PVIEW,
    );
    // The clerk has the Sales Order form, not Purchase.
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,'01','01',$2,'Sales','Sales Order','Y','Y','Y','Y')`,
      CLERK,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const name of [ADMIN, CLERK, PVIEW]) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[name] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  });
  beforeEach(clearVouchers);
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  /** The posted figures of one voucher (no row ids, numbers or users): what the clerk's save must match. */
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
  /** Every row of one 043 purchase with its xmin and row id, so a rewrite shows. */
  const stampOf = async (prNo: string) => {
    const out: Record<string, unknown> = {};
    for (const table of ['PR_DATA', 'PR_DETL', 'AC_DATA', 'MAIN_STOCK'])
      out[table] = await rows(
        `SELECT xmin::text x,row_id::text id FROM "${table}"
          WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$2 ORDER BY row_id`,
        prNo,
      );
    return out;
  };
  const purchaseOf = async (vchNo: string) =>
    (
      await rows(
        `SELECT "VCH_NO" v FROM "PR_DATA" WHERE tenant_id=$1 AND "SL_BILL_DBCD"='OBK' AND "SL_BILL_NO"=$2`,
        vchNo,
      )
    )[0].v as string;

  it('B389: the clerk with the Sales Order right and no Purchase saves the order with old gold, as the administrator', async () => {
    // Desktop: the Old Gold cell opens TR_PURC directly (TR_SALE_ORD.cs:11127-11175), and TR_PURC's Save asks for Edit
    // only in edit mode (TR_PURC.cs:12439-12441): a new linked purchase needs no Purchase right.
    const asAdmin = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    expect(asAdmin.statusCode, asAdmin.body).toBe(201);
    const asClerk = await call(
      CLERK,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    expect(asClerk.statusCode, asClerk.body).toBe(201);
    const [a, c] = [no(asAdmin), no(asClerk)];
    expect(await header(c)).toEqual(await header(a));
    expect(await header(c)).toMatchObject({ gl_amt: 20000, gl: 5 });
    expect(await posted('OBK', c)).toEqual(await posted('OBK', a));
    expect(await posted('043', await purchaseOf(c))).toEqual(
      await posted('043', await purchaseOf(a)),
    );
    expect((await posted('043', await purchaseOf(c))).ledger.length).toBeGreaterThan(0);
  });

  it('B389: the clerk saves the order again with its purchase unchanged; a change needs Purchase Edit, a removal Purchase Delete', async () => {
    const created = await call(
      CLERK,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    const prNo = await purchaseOf(vchNo);
    const stamp = async () =>
      (
        await rows(
          `SELECT xmin::text x,row_id::text id FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$2`,
          prNo,
        )
      )[0];
    const before = await stamp();
    let version = (await call(CLERK, 'GET', path(`/${vchNo}`))).json().version;
    // The same purchase sent back (as the screen does when the other metal changed): saved, the purchase untouched.
    const same = await call(CLERK, 'PUT', path(`/${vchNo}`), {
      ...order({ advanceAmount: 1500, linkedOldPurchase: { gold: goldPurchase() } }),
      expectedVersion: version,
    });
    expect(same.statusCode, same.body).toBe(200);
    expect(await stamp()).toEqual(before);
    expect(await header(vchNo)).toMatchObject({ gl_amt: 20000 });
    version = (await call(CLERK, 'GET', path(`/${vchNo}`))).json().version;
    const changed = await call(CLERK, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { gold: goldPurchase(21000) } }),
      expectedVersion: version,
    });
    expect(changed.statusCode, changed.body).toBe(403);
    expect(changed.json()).toMatchObject({
      error: 'forbidden',
      form: 'Purchase/Purchase Invoice',
      action: 'update',
      message: 'You need the Purchase Edit right to change the Old Gold purchase of this bill',
    });
    const removed = await call(CLERK, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { remove: [{ coBook: '043', vchNo: prNo }] } }),
      expectedVersion: version,
    });
    expect(removed.statusCode, removed.body).toBe(403);
    expect(removed.json()).toMatchObject({
      action: 'delete',
      message: 'You need the Purchase Delete right to remove the Old Gold purchase of this bill',
    });
    expect(await stamp()).toEqual(before);
    expect(await header(vchNo)).toMatchObject({ gl_amt: 20000, adv: 21500 });
  });

  it("B389: the Old Gold window's reads open with the Sales Order right; the Purchase vouchers stay closed", async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    const prNo = await purchaseOf(no(created));
    const helps = await call(CLERK, 'GET', '/purchases/entry-helps');
    expect(helps.statusCode, helps.body).toBe(200);
    expect(Object.keys(helps.json()).sort()).toEqual([
      'columns',
      'oldGoldWindowOnly',
      'tagColumns',
      'tagStoneColumns',
      'taxes',
    ]);
    const info = await call(
      CLERK,
      'GET',
      `/purchases/item-info?date=${DAY}&itCode=OLDG&acCode=OGCUST`,
    );
    expect(info.statusCode, info.body).toBe(200);
    expect(info.json()).toMatchObject({ item: { itCode: 'OLDG' }, party: null });
    expect(
      (await call(ADMIN, 'GET', `/purchases/item-info?date=${DAY}&acCode=OGCUST`)).json().party,
    ).not.toBeNull();
    expect((await call(CLERK, 'GET', `/purchases/${prNo}?coBook=043`)).statusCode).toBe(403);
    expect(
      (await call(CLERK, 'GET', `/purchases/invoice?coBook=043&coYear=${YEAR}&vchNo=${prNo}`))
        .statusCode,
    ).toBe(403);
  });

  it('GET returns linkedOldPurchases: the reopen view with the Purchase view right, the amounts without it', async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase(), silver: silverPurchase() } }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    const asAdmin = (await call(ADMIN, 'GET', path(`/${vchNo}`))).json();
    expect(asAdmin.linkedOldPurchases).toHaveLength(2);
    expect(asAdmin.linkedOldPurchases[0]).toMatchObject({
      metal: 'G',
      coBook: '043',
      amount: 20000,
      netWt: 5,
    });
    expect(asAdmin.linkedOldPurchases[0].purchase).toBeTruthy();
    const asClerk = await call(CLERK, 'GET', path(`/${vchNo}`));
    expect(asClerk.statusCode, asClerk.body).toBe(200);
    expect(
      asClerk.json().linkedOldPurchases.map((p: any) => [p.coBook, p.amount, 'purchase' in p]),
    ).toEqual([
      ['043', 20000, false],
      ['044', 3000, false],
    ]);
  });

  it('B394: an edit that leaves silver out keeps it; named in remove, it is deleted and the advance drops by its amount', async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase(), silver: silverPurchase() } }),
    );
    const vchNo = no(created);
    expect(await header(vchNo)).toMatchObject({ adv: 24000, gl_amt: 20000, sl_amt: 3000 });
    let saved = (await call(ADMIN, 'GET', path(`/${vchNo}`))).json();
    const kept = await call(ADMIN, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { gold: goldPurchase() } }),
      expectedVersion: saved.version,
    });
    expect(kept.statusCode, kept.body).toBe(200);
    expect((await linked(vchNo)).map((r) => r.book)).toEqual(['043', '044']);
    expect(await header(vchNo)).toMatchObject({ adv: 24000, gl_amt: 20000, sl_amt: 3000 });
    saved = (await call(ADMIN, 'GET', path(`/${vchNo}`))).json();
    const silverNo = saved.linkedOldPurchases.find((p: any) => p.coBook === '044').vchNo;
    const put = await call(ADMIN, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { remove: [{ coBook: '044', vchNo: silverNo }] } }),
      expectedVersion: saved.version,
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(await linked(vchNo)).toEqual([{ book: '043', ac: 'OGCUST' }]);
    expect(await header(vchNo)).toMatchObject({ adv: 21000, gl_amt: 20000, sl_amt: 0 });
  });

  it('B394: the clerk without Purchase View adds a new Old Gold purchase to a reopened order; the stored one is untouched', async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    const prNo = await purchaseOf(vchNo);
    const reference = no(
      await call(ADMIN, 'POST', path(), order({ linkedOldPurchase: { gold: goldPurchase(8000) } })),
    );
    const before = { stamp: await stampOf(prNo), posted: await posted('043', prNo) };
    const reopened = (await call(CLERK, 'GET', path(`/${vchNo}`))).json();
    expect(reopened.linkedOldPurchases.map((p: any) => 'purchase' in p)).toEqual([false]);
    const added = await call(CLERK, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { action: 'add', gold: [goldPurchase(8000)] } }),
      expectedVersion: reopened.version,
    });
    expect(added.statusCode, added.body).toBe(200);
    const all = await rows(
      `SELECT "VCH_NO" v,"BILL_OS"::float os FROM "PR_DATA"
        WHERE tenant_id=$1 AND "SL_BILL_DBCD"='OBK' AND "SL_BILL_NO"=$2 ORDER BY "VCH_NO"`,
      vchNo,
    );
    expect(all.map((p) => [p.v === prNo, p.os])).toEqual([
      [true, 20000],
      [false, 8000],
    ]);
    expect({ stamp: await stampOf(prNo), posted: await posted('043', prNo) }).toEqual(before);
    expect(await posted('043', all[1].v)).toEqual(await posted('043', await purchaseOf(reference)));
    // The order's Old Gold cell (billOldMetalCell, the open point) and the advance that includes it (:11368).
    const cell = billOldMetalCell([{ amount: 20000 }, { amount: 8000 }] as any[], (p) => p.amount);
    expect(await header(vchNo)).toMatchObject({ gl_amt: cell, adv: 1000 + cell });
    // Leaving both out, without add or remove: nothing removed.
    const version = (await call(CLERK, 'GET', path(`/${vchNo}`))).json().version;
    const empty = await call(CLERK, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: {} }),
      expectedVersion: version,
    });
    expect(empty.statusCode, empty.body).toBe(200);
    expect((await linked(vchNo)).length).toBe(2);
    expect(await stampOf(prNo)).toEqual(before.stamp);
    // Removing still needs Purchase Delete.
    const refused = await call(PVIEW, 'PUT', path(`/${vchNo}`), {
      ...order({ linkedOldPurchase: { remove: [{ coBook: '043', vchNo: prNo }] } }),
      expectedVersion: (await call(ADMIN, 'GET', path(`/${vchNo}`))).json().version,
    });
    expect(refused.statusCode, refused.body).toBe(403);
    expect(refused.json()).toMatchObject({ action: 'delete' });
    expect(await stampOf(prNo)).toEqual(before.stamp);
  });

  it("B394: the administrator's purchase saved again unchanged by a user with Purchase View but not Edit: 200, xmin unchanged", async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    const vchNo = no(created);
    const prNo = await purchaseOf(vchNo);
    const before = await stampOf(prNo);
    const reopened = (await call(PVIEW, 'GET', path(`/${vchNo}`))).json();
    expect(reopened.linkedOldPurchases[0].purchase).toBeTruthy();
    const again = await call(PVIEW, 'PUT', path(`/${vchNo}`), {
      ...order({ advanceAmount: 1500, linkedOldPurchase: { gold: goldPurchase() } }),
      expectedVersion: reopened.version,
    });
    expect(again.statusCode, again.body).toBe(200);
    expect(await stampOf(prNo)).toEqual(before);
    expect(await header(vchNo)).toMatchObject({ gl_amt: 20000, adv: 21500 });
  });

  it('an edit that keeps the purchase but changes the party is refused', async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({ linkedOldPurchase: { gold: goldPurchase() } }),
    );
    const vchNo = no(created);
    const saved = (await call(ADMIN, 'GET', path(`/${vchNo}`))).json();
    const put = await call(ADMIN, 'PUT', path(`/${vchNo}`), {
      ...order({ acCode: 'OGOTHER', acName: 'Synthetic Other Buyer' }),
      expectedVersion: saved.version,
    });
    expect(put.statusCode, put.body).toBe(400);
    expect(put.json().message).toMatch(/is on party OGCUST .* needs party OGOTHER/);
    expect((await header(vchNo)).ac).toBe('OGCUST');
  });

  it('a rate-cut order with a linked purchase: OLD_GL folds RCUT_FINE, the tender total is RCUT_AMT, leg 11 carries OLD_GL_AMT', async () => {
    const created = await call(
      ADMIN,
      'POST',
      path(),
      order({
        rateCutRate: 6000,
        rateCutFine: 0.5,
        linkedOldPurchase: { gold: goldPurchase() },
      }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    // OLD_GL = MSG2_TOTAL[6,2] 5 + RCUT_FINE 0.5 (:9143); ADV_AMT 0, RCUT_AMT = cash 1,000 + old gold 20,000.
    expect(await header(vchNo)).toMatchObject({ adv: 0, rcut: 21000, gl_amt: 20000, gl: 5.5 });
    const leg11 = await rows(
      `SELECT "DR_AMT"::float dr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='OBK' AND "VCH_NO"=$2 AND right(btrim("LEDR_KEY"),2)='11'`,
      vchNo,
    );
    // Ac_Ledr.cs:53: CASH_AMT + CARD_AMT + CHQ_AMT + OLD_GL_AMT + OLD_SL_AMT + SCHM_AMT.
    expect(leg11.map((r) => r.dr)).toEqual([21000]);
  });

  it('M2: a T book with no linked purchase refuses a typed old gold amount and in-bill old metal rows', async () => {
    const typed = await call(
      ADMIN,
      'POST',
      path(),
      order({ oldMetalRows: undefined, oldGoldAmount: 500, oldGoldFine: 0.1 }),
    );
    expect(typed.statusCode, typed.body).toBe(400);
    expect(typed.json().message).toBe(T_BOOK_OLD_METAL);
    const grid = await call(
      ADMIN,
      'POST',
      path(),
      order({
        oldMetalRows: [
          { itCode: 'OLDG', pcs: 1, grossWt: 2, otherWt: 0, touch: 90, rateType: 'F', netAmt: 900 },
        ],
      }),
    );
    expect(grid.statusCode, grid.body).toBe(400);
    expect(grid.json().message).toBe(T_BOOK_OLD_METAL);
    expect((await rows(`SELECT count(*)::int n FROM "SL_ORD_DATA" WHERE tenant_id=$1`))[0].n).toBe(
      0,
    );
    // The F book SOR still takes the in-bill grid (G206).
    const onF = await call(
      ADMIN,
      'POST',
      path('', 'SOR'),
      order({
        oldMetalRows: [
          { itCode: 'OLDG', pcs: 1, grossWt: 2, otherWt: 0, touch: 90, rateType: 'F', netAmt: 900 },
        ],
      }),
    );
    expect(onF.statusCode, onF.body).toBe(201);
  });
});
