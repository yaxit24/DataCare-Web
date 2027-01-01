import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import {
  cancelSalesOrder,
  createSalesOrder,
  editSalesOrder,
  getSalesOrder,
} from '../src/modules/sales/salesOrder.js';
import { orderLinkedHook } from '../src/modules/sales/salesOrderLinkedPurchase.js';
import type {
  LinkedOldPurchaseRequest,
  PurchaseRightCheck,
} from '../src/modules/sales/linkedOldPurchaseSale.js';
import { formatVoucherNo as fmt } from '../src/modules/vouchers/numbering.js';
import { tenantTables } from './support/tenantSnapshot.js';

/**
 * G06 (TR_SALE_ORD.cs:11158-11240; Lite NextDm :11127-11175): on a tax-invoice ('T') order book the Old Gold / Old
 * Silver rows open the URD purchase 043 / 044 on the order's party, linked by SL_BILL_NO / _YRCD / _DBCD = the order
 * (MsSlBill / MsSlYrCd / MsSlDbCd, TR_PURC.cs:14145-14146). The purchase's amount and net weight come back into the
 * order (:10010-10030) and are saved as OLD_GL_AMT / OLD_GL, OLD_SL_AMT / OLD_SL (:9136-9144); the advance includes them
 * (:11368). No in-bill old metal rows (SL_PR_DETL), so Order_Ledr has no 07-10 legs (Ac_Ledr.cs:42-50). The order's
 * delete removes the linked purchase (:9708-9716). The template's T order book is 320 "Order Booking" (CUR_USE 'N',
 * switched on in Books); here a copy of SOR typed 'T'. Synthetic fixtures only.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const CO = '01';
const LC = '01';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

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

d('Sales Order linked URD purchase on a T order book (G06)', () => {
  const TENANT = 'g06-order-urd';
  const prisma = new PrismaClient();
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const allow: PurchaseRightCheck = async () => {};
  const rows = (sql: string, ...p: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql.replaceAll('$T', `'${TENANT}'`), ...p);
  const scopeOf = (coBook: string) => ({
    tenantId: TENANT,
    coCode: CO,
    lcCode: LC,
    coYear: YEAR,
    coBook,
  });
  const order = (coBook = 'OBK', over: Record<string, unknown> = {}) =>
    ({
      scope: scopeOf(coBook),
      vchDate: DAY,
      mainUser: 'g06clerk',
      acCode: 'OGCUST',
      acName: 'Synthetic Old Gold Buyer',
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
    }) as any;
  const withLink = (
    input: any,
    request?: LinkedOldPurchaseRequest,
    authorize = allow,
    off?: Array<'G' | 'S'>,
  ) => ({
    ...input,
    linkedHook: orderLinkedHook(input, request, authorize, off),
  });
  const header = async (vchNo: number | string, book = 'OBK') =>
    (
      await rows(
        `SELECT "ADV_AMT"::float adv,"CASH_AMT"::float cash,"OLD_GL_AMT"::float gl_amt,"OLD_GL"::float gl,
                "OLD_SL_AMT"::float sl_amt,"OLD_SL"::float sl
           FROM "SL_ORD_DATA" WHERE tenant_id=$T AND "CO_BOOK"=$1 AND "VCH_NO"=$2`,
        book,
        fmt(vchNo),
      )
    )[0];
  const purchases = (book: string) =>
    rows(
      `SELECT "VCH_NO","AC_CODE","VCH_DATE"::text dt,"SL_BILL_NO","SL_BILL_LC","SL_BILL_YRCD","SL_BILL_DBCD",
              "BILL_OS"::float os
         FROM "PR_DATA" WHERE tenant_id=$T AND "CO_BOOK"=$1 ORDER BY "VCH_NO"`,
      book,
    );
  const count = async (table: string, book: string) =>
    (
      await rows(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$T AND "CO_BOOK"=$1`, book)
    )[0].n as number;
  const orderLegs = async (vchNo: number | string) =>
    (
      await rows(
        `SELECT right(btrim("LEDR_KEY"),2) k,btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr
           FROM "AC_DATA" WHERE tenant_id=$T AND "CO_BOOK"='OBK' AND "VCH_NO"=$1 ORDER BY "LEDR_KEY"`,
        fmt(vchNo),
      )
    ).map((r) => ({ k: r.k, ac: r.ac, dr: r.dr ?? 0, cr: r.cr ?? 0 }));

  const clean = async () => {
    for (const t of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id = $1`, TENANT);
  };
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
      await owner.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        TENANT,
        to,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
         SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        TENANT,
        from,
        to,
      );
    }
  };
  beforeAll(clean);
  beforeEach(async () => {
    await clean();
    await seedCompany(prisma, TENANT, CO, { coName: 'G06', lcCode: LC });
    await copyBook('PR', '043', { BOOK_NAME: 'Gold URD Purchase', BOOK_SNAME: 'GLURD' });
    await copyBook('PR', '044', { BOOK_NAME: 'Silver URD Purchase', BOOK_SNAME: 'SLURD' });
    await copyBook('SOR', 'OBK', { BOOK_NAME: 'Order Booking', BOOK_TYPE: 'T' });
    await withTenant(prisma, TENANT, async (tx: any) => {
      await tx.$executeRawUnsafe(
        `UPDATE "CO_SET" SET "TAX_ROF"=NULL,"LBR_ROF"=NULL,"ITM_RATE_ROF"=NULL,"CASH_LIMIT"=NULL,"LOCK_DATE"=NULL
          WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
         VALUES ($1,$2,$3,'OGCUST','Synthetic Old Gold Buyer','L','20')`,
        TENANT,
        CO,
        LC,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
         VALUES ($1,$2,'OG1','Synthetic Gold','SALES','PURCHASE'),($1,$2,'OS1','Synthetic Silver','SALES','PURCHASE')`,
        TENANT,
        CO,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
         VALUES ($1,$2,'OGS22','Synthetic Gold 22','G','OG1'),($1,$2,'OLDG','Synthetic Old Gold','G','OG1'),
                ($1,$2,'OLDS','Synthetic Old Silver','S','OS1')`,
        TENANT,
        CO,
      );
    });
  });
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
    await owner.$disconnect();
  });

  it('writes the gold purchase under the order key; the order takes its amount and weight into Old Gold and the advance', async () => {
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }),
    );
    const no = fmt(saved.vchNo);
    const [pr] = await purchases('043');
    expect(pr).toMatchObject({
      AC_CODE: 'OGCUST',
      dt: DAY,
      SL_BILL_NO: no,
      SL_BILL_LC: LC,
      SL_BILL_YRCD: YEAR,
      SL_BILL_DBCD: 'OBK',
    });
    expect(pr.os).toBe(20000);
    // OLD_GL_AMT = the purchase's BILL_OS, OLD_GL = its net weight; ADV_AMT = cash 1,000 + old gold 20,000 (:11368).
    expect(await header(saved.vchNo)).toEqual({
      adv: 21000,
      cash: 1000,
      gl_amt: 20000,
      gl: 5,
      sl_amt: 0,
      sl: 0,
    });
    expect(saved.advance).toBe(21000);
    // No in-bill rows and no old-metal legs: the order posts its cash pair; the purchase's own ledger settles the party.
    expect(await count('SL_PR_DETL', 'OBK')).toBe(0);
    expect((await orderLegs(saved.vchNo)).map((l) => l.k).sort()).toEqual(['01', '02']);
    expect(await count('AC_DATA', '043')).toBeGreaterThan(0);
    // The read returns the order; the purchase reopen view is the route's (salesOrderLinked.ts).
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    expect(read).toMatchObject({ oldGoldAmount: 20000 });
  });

  it('SOR-152: with PURC_WITH_HMTAX Y the hallmark charge and its tax are in the amount the order takes (TR_SALE_ORD.cs:11145-11150)', async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='Y' WHERE tenant_id=$1`,
      TENANT,
    );
    const gold = { ...goldPurchase(), hmAmount: 100, hmTaxPct: 18 } as any;
    const saved = await createSalesOrder(prisma, withLink(order(), { gold }));
    // 20,000 + 100 + 18% of 100 (TR_PURC_HM.cs:9985-10023).
    expect((await purchases('043'))[0].os).toBe(20118);
    expect(await header(saved.vchNo)).toMatchObject({ gl_amt: 20118, adv: 21118 });
  });

  it('an edit that does not resend the purchase keeps it; an edit that adds silver writes 044 as well', async () => {
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }),
    );
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await editSalesOrder(
      prisma,
      withLink({ ...order(), expectedVersion: read.version }),
      saved.vchNo,
    );
    expect(await purchases('043')).toHaveLength(1);
    expect((await header(saved.vchNo)).gl_amt).toBe(20000);
    const again = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await editSalesOrder(
      prisma,
      withLink(
        { ...order(), expectedVersion: again.version },
        { gold: goldPurchase() as any, silver: silverPurchase() as any },
      ),
      saved.vchNo,
    );
    const [silver] = await purchases('044');
    expect(silver.SL_BILL_NO).toBe(fmt(saved.vchNo));
    expect(await header(saved.vchNo)).toMatchObject({
      adv: 24000,
      gl_amt: 20000,
      sl_amt: 3000,
      sl: 48,
    });
  });

  // SOR-239: BILL_TOTAL leaves a T book's Old Gold / Old Silver cells as the reopen filled them (NextDm
  // TR_SALE_ORD.cs:11302-11333 sums them only on an F book), so without its purchase the order keeps 20,000 and 1,000 cash.
  it('an order whose linked purchase is gone is edited with its saved old gold, and deleted', async () => {
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }),
    );
    const was = await header(saved.vchNo);
    await owner.$executeRawUnsafe(
      `DELETE FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043'`,
      TENANT,
    );
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    expect(read.editBlockedReason).toBeUndefined();
    await editSalesOrder(
      prisma,
      withLink({ ...order('OBK', { oldMetalRows: [] }), expectedVersion: read.version }),
      saved.vchNo,
    );
    expect(await header(saved.vchNo)).toEqual(was);
    const again = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await cancelSalesOrder(prisma, {
      scope: scopeOf('OBK'),
      vchNo: saved.vchNo,
      expectedVersion: again.version,
      deleteUser: 'g06clerk',
    } as any);
    expect(await count('SL_ORD_DATA', 'OBK')).toBe(0);
  });

  it('B366: old gold typed as 0 leaves the order and its advance, and the purchase stays (TR_SALE_ORD.cs:11127-11175)', async () => {
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }),
    );
    const before = await purchases('043');
    const was = await header(saved.vchNo);
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await editSalesOrder(
      prisma,
      withLink({ ...order(), expectedVersion: read.version }, undefined, allow, ['G']),
      saved.vchNo,
    );
    expect(await header(saved.vchNo)).toMatchObject({
      adv: 1000,
      cash: 1000,
      gl_amt: 0,
      gl: was.gl,
    });
    expect(was.gl).toBeGreaterThan(0);
    expect(await purchases('043')).toEqual(before);
    expect(await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo)).toMatchObject({
      oldGoldAmount: 0,
    });
  });

  it('deleting the order deletes its linked purchases (TR_SALE_ORD.cs:9708-9716)', async () => {
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any, silver: silverPurchase() as any }),
    );
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await cancelSalesOrder(prisma, {
      scope: scopeOf('OBK'),
      vchNo: saved.vchNo,
      expectedVersion: read.version,
      deleteUser: 'g06clerk',
    } as any);
    for (const book of ['043', '044'])
      for (const table of [
        // TR_SALE_ORD.cs:9708-9716 deletes these seven for each linked purchase.
        'PR_DATA',
        'PR_DETL',
        'PR_IDTL',
        'MAIN_STOCK',
        'AC_DATA',
        'ROJ_MEL_DATA',
        'TEMP_BOOK_DATA',
      ])
        expect(await count(table, book), `${table} ${book}`).toBe(0);
    expect(await count('SL_ORD_DATA', 'OBK')).toBe(0);
  });

  it('refuses a linked purchase on a book that is not T, and beside in-bill old metal rows', async () => {
    await expect(
      createSalesOrder(prisma, withLink(order('SOR'), { gold: goldPurchase() as any })),
    ).rejects.toThrow(/only for a tax-invoice \(T\)/);
    await expect(
      createSalesOrder(
        prisma,
        withLink(
          order('OBK', {
            oldMetalRows: [
              {
                itCode: 'OLDG',
                pcs: 1,
                grossWt: 2,
                otherWt: 0,
                touch: 90,
                rateType: 'F',
                netAmt: 900,
              },
            ],
          }),
          { gold: goldPurchase() as any },
        ),
      ),
    ).rejects.toThrow(/linked URD purchase on a tax-invoice book/);
    expect(await count('PR_DATA', '043')).toBe(0);
    expect(await count('SL_ORD_DATA', 'OBK')).toBe(0);
  });

  // B389: the Old Gold cell opens TR_PURC without the Purchase menu's View check (TR_SALE_ORD.cs:11127-11175), and its
  // Save asks for Edit only in edit mode (TR_PURC.cs:12439-12441): a new linked purchase goes with the order's right.
  it('B389: a denied Purchase right does not stop a new linked purchase', async () => {
    const asked: string[] = [];
    const deny: PurchaseRightCheck = async (_tx, action) => {
      asked.push(action);
      throw new Error(`no purchase ${action} right`);
    };
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }, deny),
    );
    expect(asked).toEqual([]);
    expect(await purchases('043')).toHaveLength(1);
    expect(await header(saved.vchNo)).toMatchObject({ gl_amt: 20000, adv: 21000 });
  });

  it('B389: with a denied Purchase right a changed or a removed linked purchase is refused and nothing changes', async () => {
    const asked: string[] = [];
    const deny: PurchaseRightCheck = async (_tx, action) => {
      asked.push(action);
      throw new Error(`no purchase ${action} right`);
    };
    const saved = await createSalesOrder(
      prisma,
      withLink(order(), { gold: goldPurchase() as any }),
    );
    const [purchase] = await purchases('043');
    const state = async () => ({
      order: (
        await rows(
          `SELECT xmin::text x,"ADV_AMT"::float adv,"OLD_GL_AMT"::float gl_amt FROM "SL_ORD_DATA"
            WHERE tenant_id=$T AND "CO_BOOK"='OBK' AND "VCH_NO"=$1`,
          fmt(saved.vchNo),
        )
      )[0],
      purchase: (
        await rows(
          `SELECT xmin::text x,row_id::text id,"BILL_OS"::float os FROM "PR_DATA"
            WHERE tenant_id=$T AND "CO_BOOK"='043' AND "VCH_NO"=$1`,
          purchase.VCH_NO,
        )
      )[0],
      legs: await count('AC_DATA', '043'),
    });
    const before = await state();
    const read = await getSalesOrder(prisma, scopeOf('OBK'), saved.vchNo);
    await expect(
      editSalesOrder(
        prisma,
        withLink(
          { ...order(), expectedVersion: read.version },
          { gold: goldPurchase(21000) as any },
          deny,
        ),
        saved.vchNo,
      ),
    ).rejects.toThrow('no purchase update right');
    await expect(
      editSalesOrder(
        prisma,
        // B394: a removal is named in `remove`; a purchase merely left out is kept.
        withLink(
          { ...order(), expectedVersion: read.version },
          { remove: [{ coBook: '043', vchNo: purchase.VCH_NO }] },
          deny,
        ),
        saved.vchNo,
      ),
    ).rejects.toThrow('no purchase delete right');
    expect(asked).toEqual(['update', 'delete']);
    expect(await state()).toEqual(before);
  });
});
