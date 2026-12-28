import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invoiceData } from '../src/modules/sales/invoice.js';
import { salesBillData } from '../src/modules/sales/salesBill.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Review of #415, finding 7 (WP-P1): the sale bill's SL_IDTL rows.
 *
 * SalesBillA4Gst groups its records by the line and prints a Detail section (Section5) for every SL_IDTL record of that
 * line: `ITEM_MAST_IDTL.IT_NAME`, `SL_IDTL.IT_PCS`, `IT_GWT`, `IT_RATE` and `IT_AMT`
 * (web/apps/api/report-specs/SalesBillA4Gst.spec.json, Section5). Both sale print readers therefore hand each line its
 * own rows, in ISR_NO order, read by the complete voucher key like the lines themselves.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'sale-bill-sub-items';
const KEY = { CO: '01', LC: '01', YEAR: '2024-2025', BOOK: 'SL' };
const scopeOf = (vchNo: string) => ({
  tenantId: TENANT,
  coCode: KEY.CO,
  lcCode: KEY.LC,
  coYear: KEY.YEAR,
  coBook: KEY.BOOK,
  vchNo,
});

databaseDescribe('sale bill readers attach the SL_IDTL rows to their own line', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
  const cleanup = async (): Promise<void> => {
    for (const table of ['SL_IDTL', 'SL_DETL', 'SL_DATA', 'ITEM_MAST', 'BOOK_DATA', 'CO_MAST'])
      await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };
  const idtl = (
    vchNo: string,
    srNo: number,
    isrNo: number,
    itCode: string,
    pcs: number,
    gwt: number,
    rate: number,
    amt: number,
    book = KEY.BOOK,
  ) =>
    sql(
      `INSERT INTO "SL_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","IT_CODE","IT_PCS","IT_GWT","IT_RATE","IT_AMT","IT_NET_AMT")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::float8,$13::float8+1)`,
      TENANT,
      KEY.CO,
      KEY.LC,
      KEY.YEAR,
      book,
      vchNo,
      srNo,
      isrNo,
      itCode,
      pcs,
      gwt,
      rate,
      amt,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    const runtimeUrl = process.env.DATABASE_URL;
    if (!ownerUrl || !runtimeUrl)
      throw new Error('RUN_DB_INTEGRITY_TESTS requires MIGRATE_DATABASE_URL and DATABASE_URL');
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient({ datasources: { db: { url: runtimeUrl } } });
    await cleanup();
    await sql(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES($1,$2,'Sub Item Co','01','A')`,
      TENANT,
      KEY.CO,
    );
    await sql(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SR_NAME")
       VALUES ($1,$2,$3,$4,'Gold Tax Invoice','T1'),($1,$2,$3,'SQ','Estimate','ES')`,
      ...[TENANT, KEY.CO, KEY.LC, KEY.BOOK],
    );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME") VALUES
       ($1,$2,'RING','Gold Ring'),($1,$2,'BAND','Plain Band'),($1,$2,'DMD','Diamond'),($1,$2,'RBY','Ruby'),($1,$2,'NONAM','')`,
      TENANT,
      KEY.CO,
    );
    for (const vchNo of ['00001', '00002']) {
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","VCH_DATE")
         VALUES ($1,$2,$3,$4,$5,$6,'CUST','2024-04-10')`,
        TENANT,
        KEY.CO,
        KEY.LC,
        KEY.YEAR,
        KEY.BOOK,
        vchNo,
      );
      for (const [srNo, itCode] of [
        [1, 'RING'],
        [2, 'BAND'],
      ] as const)
        await sql(
          `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","ITM_AMT")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,10.5,10,6500,65000)`,
          TENANT,
          KEY.CO,
          KEY.LC,
          KEY.YEAR,
          KEY.BOOK,
          vchNo,
          srNo,
          itCode,
        );
    }
    // Voucher 00001, line 1: two rows entered out of order (ISR_NO 2 first); a row with no item name; line 2: none.
    await idtl('00001', 1, 2, 'RBY', 1, 0.5, 3000, 1500);
    await idtl('00001', 1, 1, 'DMD', 2, 0.25, 40000, 10000);
    await idtl('00001', 1, 3, 'NONAM', 1, 0.1, 0, 0);
    // Voucher 00002 has its own row on line 2; a row of another book with the same number must not appear anywhere.
    await idtl('00002', 2, 1, 'DMD', 3, 0.75, 41000, 30750);
    await idtl('00001', 1, 1, 'RBY', 9, 9, 9, 9, 'SQ');
  });
  afterAll(async () => {
    if (owner) await cleanup();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it("U334, U335: the bill carries its own book's name and series, not another book's", async () => {
    expect(await salesBillData(runtime, scopeOf('00001'))).toMatchObject({
      bookName: 'Gold Tax Invoice',
      bookSrName: 'T1',
    });
  });

  const expected1 = [
    { name: 'Diamond', pcs: 2, grossWt: 0.25, rate: 40000, amount: 10000, netAmount: 10001 },
    { name: 'Ruby', pcs: 1, grossWt: 0.5, rate: 3000, amount: 1500, netAmount: 1501 },
    // ITEM_MAST has a blank name: the item code stands for it, as a line does.
    { name: 'NONAM', pcs: 1, grossWt: 0.1, rate: 0, amount: 0, netAmount: 1 },
  ];

  for (const [name, read] of [
    ['invoiceData', (vchNo: string) => invoiceData(runtime, scopeOf(vchNo))],
    ['salesBillData', (vchNo: string) => salesBillData(runtime, scopeOf(vchNo))],
  ] as const) {
    it(`${name}: each line carries its own SL_IDTL rows in ISR_NO order`, async () => {
      const data = await read('00001');
      expect(data).not.toBeNull();
      expect(data!.lines.map((l: any) => l.SR_NO)).toEqual([1, 2]);
      expect(data!.lines[0].SUB_ITEMS).toEqual(expected1);
      expect(data!.lines[1].SUB_ITEMS).toEqual([]);
    });
    it(`${name}: another voucher's rows do not mix in`, async () => {
      const data = await read('00002');
      expect(data!.lines[0].SUB_ITEMS).toEqual([]);
      expect(data!.lines[1].SUB_ITEMS).toEqual([
        { name: 'Diamond', pcs: 3, grossWt: 0.75, rate: 41000, amount: 30750, netAmount: 30751 },
      ]);
    });
  }
});
