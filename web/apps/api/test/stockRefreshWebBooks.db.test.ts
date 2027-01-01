import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSale } from '../src/modules/sales/sales.js';
import { createSalesOrder } from '../src/modules/sales/salesOrder.js';
import { postOrderCancel } from '../src/modules/sales/orderCancel.js';
import { tagOpening } from '../src/modules/stock/stockVoucherLifecycle.js';
import '../src/modules/utilities/dataRefreshOps.js';
import { previewRepair } from '../src/modules/utilities/dataRepair.js';
import { stockCheck } from '../src/modules/utilities/stockRefresh.js';
import { importedTagsAreStockTx } from '../src/modules/utilities/dataImportWrite.js';
import { applyStockAreaTx } from '../src/modules/utilities/stockRefreshApply.js';
import { STOCK_AREAS } from '../src/modules/utilities/stockRefreshSpecs.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G384 and G383 (findings Z21; owner decision 1 Jan 2027): the Stock check of Data Refresh reads the web's own book
 * families the way the desktop reads its own.
 *
 * - G384: the web seeds two Tag Opening books, IOP (MAIN_BOOK 'OPSTK', the desktop's family) and TOP (MAIN_BOOK
 *   'TAG OPENING', a name the desktop does not have). Tag_Opbl_Stk reads `MAIN_BOOK IN ('OPSTK','JDTR TAG','MFG TAG')`
 *   (Ac_Stock.cs:24-35). Before the mend the check left every TOP voucher out: a damaged TOP stock row was not seen.
 * - G383: Ord_Adj_Stk reads the BAR_CAN_DETL lines of an ORDER CANCEL book only when its BOOK_INOUT is 'I'
 *   (Ac_Stock.cs:616); the web's ORC is 'O'. ORDER CANCEL has one direction only, so the check reads the book whatever its
 *   direction. The returned tag itself (BAR_DETL, Ac_Stock.cs:618) was never gated.
 *
 * The shop is built through the web's own writers: two Tag Opening vouchers (TOP and IOP), a sale of one TOP tag, a
 * sales order that holds an IOP tag and its Order Cancel (ORC, 'O' as seeded) that gives the tag back.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'g383-refresh-books';
const YEAR = '2024-2025';
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: YEAR };

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient();
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx: any) => tx.$executeRawUnsafe(sql, TENANT, ...p));
const rows = <T = any>(sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx: any) => tx.$queryRawUnsafe(sql, TENANT, ...p)) as Promise<T[]>;

async function wipe(): Promise<void> {
  const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
  );
  await withTenant(owner, TENANT, async (tx: any) => {
    await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
    for (const { table_name } of tables)
      await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
  });
}

async function seedMasters(): Promise<void> {
  await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
  await exec(
    `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SL_TDS_TAX","SALES_WITH_HMTAX","TOT_AMT_ROF","ORD_TAG_STK_LESS")
     VALUES ($1,'01','N','Y',0,'Y')`,
  );
  await exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,'2024-04-01','2025-03-31')`,
    YEAR,
  );
  for (const [code, name] of [
    ['CUST', 'Synthetic Customer'],
    ['CASH', 'Cash'],
    ['KASAR', 'Kasar'],
    ['PURCHASE', 'Gold purchase'],
  ])
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,'01','01',$2,$3,'L')`,
      code,
      name,
    );
  await exec(
    `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','G01','Gold','SALEAC','PURCHASE')`,
  );
  await exec(
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','GOLD','Gold ornament','G','G01')`,
  );
  // The books as seedCompany.ts seeds them: TOP 'TAG OPENING' and IOP 'OPSTK' (both 'I'), ORC 'ORDER CANCEL' 'O'.
  for (const [book, name, short, family, inout, table] of [
    ['TOP', 'Tag Opening', 'TAGOP', 'TAG OPENING', 'I', 'BAR_DATA'],
    ['IOP', 'Item Opening', 'IOPN', 'OPSTK', 'I', 'BAR_DATA'],
    ['TX', 'Sales', 'TX', 'SALES', 'O', 'SL_DATA'],
    ['S95', 'Sales Order', 'SORD', 'SALES ORDER', 'I', 'SL_ORD_DATA'],
    ['ORC', 'Order Cancel', 'SADJ', 'ORDER CANCEL', 'O', 'SL_ORD_ADJ'],
  ])
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
       VALUES ($1,'01','01',$2,$3,$4,$5,$6,'Y',$7,$8,'G')`,
      book,
      name,
      short,
      family,
      inout,
      table,
      family === 'SALES' ? 'T' : null,
    );
  for (const [book, family, inout, acs] of [
    ['TX', 'SALES', 'O', ['CUST', 'CASH', 'KASAR', 'CASH', 'KASAR']],
    ['S95', 'SALES ORDER', 'O', ['CASH']],
    ['ORC', 'ORDER CANCEL', 'O', ['CASH', 'KASAR']],
  ] as const)
    for (const [i, ac] of acs.entries())
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01',$2,$3,$4,$5,$6)`,
        book,
        i + 1,
        ac,
        family,
        inout,
      );
  await exec(
    `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
     VALUES ($1,'01','10',0,'GST',3,'GSTLED'),($1,'01','10',1,'SGST',1.5,'GSTLED'),($1,'01','10',2,'CGST',1.5,'GSTLED'),($1,'01','10',3,'IGST',3,'GSTLED')`,
  );
  await exec(
    `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
  );
}

const tag = (tagNo: string, grossWt: number) => ({
  tagNo,
  itCode: 'GOLD',
  pcs: 1,
  grossWt,
  netWt: grossWt,
  touch: 91.6,
  westPct: 2,
  rate: 6000,
  lbrRate: 450,
  designNo: 'D-1',
});
const serialOf = async (tagNo: string): Promise<number> =>
  Number(
    (
      await rows<{ s: number }>(
        `SELECT "VCH_SRNO"::int s FROM "BAR_DETL" WHERE tenant_id=$1 AND btrim("TAG_NO")=$2 ORDER BY row_id LIMIT 1`,
        tagNo,
      )
    )[0]!.s,
  );

/** The mock shop, through the web's writers. */
async function seedShop(): Promise<void> {
  await seedMasters();
  const day = '2024-05-01';
  await tagOpening(runtime, {
    scope: { ...scope, coBook: 'TOP' },
    mainUser: 'ADMIN',
    vchDate: day,
    lines: [tag('TOP-1', 10), tag('TOP-2', 5)],
  });
  await tagOpening(runtime, {
    scope: { ...scope, coBook: 'IOP' },
    mainUser: 'ADMIN',
    vchDate: day,
    lines: [tag('IOP-1', 8), tag('IOP-2', 4)],
  });
  // TOP-2 is sold.
  await createSale(
    runtime,
    {
      scope: { ...scope, coBook: 'TX' },
      mainUser: 'ADMIN',
      acCode: 'CUST',
      acName: 'Synthetic Customer',
      vchDate: '2024-06-10',
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
    } as any,
    [
      {
        itCode: 'GOLD',
        tagNo: 'TOP-2',
        vchSrno: await serialOf('TOP-2'),
        pcs: 1,
        grossWt: 5,
        netWt: 5,
        touch: 91.6,
        rate: 6000,
        labourType: 'per_gram',
        labourRate: 100,
      },
    ] as any,
  );
  // A sales order holds IOP-2 (ORD_TAG_STK_LESS 'Y'); its Order Cancel gives the tag back.
  await createSalesOrder(runtime, {
    scope: { ...scope, coBook: 'S95' },
    vchDate: '2024-07-10',
    vchTime: '11:22:33',
    mainUser: 'ADMIN',
    acCode: 'CUST',
    acName: 'Synthetic Customer',
    taxRatePct: 0,
    advanceAmount: 500,
    lines: [
      {
        itCode: 'GOLD',
        tagNo: 'IOP-2',
        designImageId: 'N',
        pcs: 1,
        grossWt: 4,
        netWt: 4,
        touch: 100,
        rate: 0,
        labourRate: 0,
        labourPct: 0,
        components: [],
      },
    ],
  } as any);
  await postOrderCancel(runtime, {
    scope: { ...scope, coBook: 'ORC' },
    vchDate: '2024-07-20',
    mainUser: 'ADMIN',
    empCode: '',
    rows: [
      {
        ordNo: '00001',
        ordYear: YEAR,
        ordBook: 'S95',
        adjAmt: 500,
        kasarAmt: 0,
        paidAmt: 500,
        paidAc: 'CASH',
      },
    ] as never,
  });
}

const areaOf = (id: string) => STOCK_AREAS.find((a) => a.id === id)!;
/** Every voucher of an area, whatever its status. */
async function vouchersOf(area: string) {
  const all = await Promise.all(
    ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'].map((status) =>
      stockCheck(runtime, area, scope, { status, limit: 100 }),
    ),
  );
  return all
    .flatMap((p) => p.vouchers)
    .map((v) => ({
      voucher: `${v.coBook}/${v.vchNo}`,
      status: v.status,
      onlyStored: v.onlyStored,
      onlyExpected: v.onlyExpected,
      changed: v.changed.map((c) => `${c.key} ${c.col}`),
    }))
    .sort((a, b) => a.voucher.localeCompare(b.voucher));
}
const apply = (area: string) =>
  withTenant(runtime, TENANT, (tx: any) => applyStockAreaTx(tx, areaOf(area), scope));
const stockOf = (book: string) =>
  rows<{ sr: number; isr: number; tag: string; gwt: number }>(
    `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,btrim("TAG_NO") tag,"ITM_GWT"::float gwt
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY "SR_NO","ISR_NO"`,
    book,
  );

describe.runIf(RUN)(
  'Stock check reads the web book families (G384 TAG OPENING, G383 ORDER CANCEL)',
  () => {
    beforeAll(() => assertIsolatedTestDatabase());
    beforeEach(async () => {
      await wipe();
      await seedShop();
      // The writers leave a few cells empty that a desktop Stock Refresh fills (the table code '001', MS_UPDATE.cs:3047,
      // and the blank EMP_CODE, ITM_LOT, ITM_SIZE and ITM_DISC of the INSERTs): the check lists those vouchers `minor`.
      // One rebuild of every area first, so the shop is as the desktop's refresh leaves it.
      for (const area of STOCK_AREAS) await apply(area.id);
    });
    afterAll(async () => {
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });

    it('a healthy shop: the Stock preview of Data Refresh finds nothing to change, and the TOP voucher is checked', async () => {
      const preview = await previewRepair(runtime, 'data-refresh-stock', scope, 'ADMIN');
      expect(preview.diffs).toEqual([]);
      expect(await vouchersOf('tag-opening')).toEqual([
        { voucher: 'IOP/00001', status: 'match', onlyStored: [], onlyExpected: [], changed: [] },
        { voucher: 'TOP/00001', status: 'match', onlyStored: [], onlyExpected: [], changed: [] },
      ]);
      expect(await vouchersOf('order-cancel')).toEqual([
        { voucher: 'ORC/00001', status: 'match', onlyStored: [], onlyExpected: [], changed: [] },
      ]);
      // A rebuild of a healthy shop changes nothing.
      for (const area of STOCK_AREAS) expect((await apply(area.id)).applied, area.id).toEqual([]);
    });

    it('a damaged TOP stock row and a damaged returned-tag row are found and rebuilt', async () => {
      const top = await stockOf('TOP');
      const orc = await stockOf('ORC');
      expect(top.map((r) => [r.sr, r.tag, r.gwt])).toEqual([
        [1, 'TOP-1', 10],
        [2, 'TOP-2', 5],
      ]);
      expect(orc.map((r) => [r.sr, r.isr, r.tag, r.gwt])).toEqual([[2, 1, 'IOP-2', 4]]);
      await exec(
        `UPDATE "MAIN_STOCK" SET "ITM_GWT"=99 WHERE tenant_id=$1 AND "CO_BOOK"='TOP' AND btrim("TAG_NO")='TOP-1'`,
      );
      await exec(
        `UPDATE "MAIN_STOCK" SET "ITM_GWT"=99 WHERE tenant_id=$1 AND "CO_BOOK"='ORC' AND btrim("TAG_NO")='IOP-2'`,
      );
      const preview = await previewRepair(runtime, 'data-refresh-stock', scope, 'ADMIN');
      expect(preview.diffs).toEqual([
        expect.objectContaining({ table: 'MAIN_STOCK', insert: 0, update: 2, delete: 0 }),
      ]);
      expect((await vouchersOf('tag-opening')).find((v) => v.voucher === 'TOP/00001')).toEqual({
        voucher: 'TOP/00001',
        status: 'differs',
        onlyStored: [],
        onlyExpected: [],
        changed: ['1/1 ITM_GWT'],
      });
      expect(await vouchersOf('order-cancel')).toEqual([
        {
          voucher: 'ORC/00001',
          status: 'differs',
          onlyStored: [],
          onlyExpected: [],
          changed: ['2/1 ITM_GWT'],
        },
      ]);
      await apply('tag-opening');
      await apply('order-cancel');
      expect(await stockOf('TOP')).toEqual(top);
      expect(await stockOf('ORC')).toEqual(orc);
      expect((await previewRepair(runtime, 'data-refresh-stock', scope, 'ADMIN')).diffs).toEqual(
        [],
      );
    });

    it('a BAR_CAN_DETL line of the ORC book is read whatever the book direction (Ac_Stock.cs:616)', async () => {
      // A desktop-shaped returned-tag line of Ord_Adj_Stk SR_NO 1; neither the desktop's nor the web's Order Cancel screen
      // writes one, so it is seeded here.
      await exec(
        `INSERT INTO "BAR_CAN_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE",
                                  "TAG_NO","VCH_SRNO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","DATA_TYPE")
       VALUES ($1,'01','01',$2,'ORC','00001',7,'2024-07-20','CUST','GOLD','IOP-1',$3,'001',1,8,8,91.6,7.328,'A')`,
        YEAR,
        await serialOf('IOP-1'),
      );
      expect(await vouchersOf('order-cancel')).toEqual([
        {
          voucher: 'ORC/00001',
          status: 'differs',
          onlyStored: [],
          onlyExpected: ['1/7'],
          changed: [],
        },
      ]);
    });

    it("Data Import posts the imported tags of a book '000' of the web's TAG OPENING family, as of OPSTK", async () => {
      const imported = () =>
        withTenant(runtime, TENANT, (tx: any) =>
          importedTagsAreStockTx(tx, { tenantId: TENANT, coCode: '01', lcCode: '01' }),
        );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01','000','Opening','TAG OPENING','I')`,
      );
      expect(await imported()).toBe(true);
      await exec(
        `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='SALES' WHERE tenant_id=$1 AND "CO_BOOK"='000'`,
      );
      expect(await imported()).toBe(false);
    });
  },
);
