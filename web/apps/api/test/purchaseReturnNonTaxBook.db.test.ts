import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { createPurchaseReturn } from '../src/modules/purchase/purchaseReturn.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B247 (Win(2) final QA Q2-01; B101 reproduced): the Lite desktop's Purchase Rtn books in use, 048 Purchase Return Gold
 * and 049 Purches Return Silver, are BOOK_TYPE 'F' (installer BOOK_DATA; the 'T' Debit Note 348 is CUR_USE 'N',
 * MS_UPDATE.cs:27493). TR_KR_ISU fills the tax row only on a 'T' book (TR_KR_ISU.cs:4505-4521), so a return of one 10 g
 * line at 6,000 with labour 100 /g totals 61,000 and debits the supplier 61,000; Purc_Rtn_Ledr writes the party leg 01
 * (Dr TOT_AMT, LD slot 1) and, with PURC_WITH_LBR 'Y' on a book whose ITM_TYPE is not 'A', leg 11 (slot 1 Cr NET_AMT);
 * leg 14 (TAX_AC Cr TAX_AMT) only when TAX_AMT is not 0 (Ac_Ledr.cs:481-564); Purc_Rtn_GST writes TAX_DATA only on a
 * 'T' book (Ac_Tax.cs:229-246). The web provisioned PRT as a 'T' book, so it proposed GST 3% and saved 62,830 with a
 * GST leg and two TAX_DATA rows. seedCompany.ts now gives PRT 048's 'F'; migration
 * 20261220150000_purchase_return_book_type moves an existing PRT back unless that book already holds taxed returns.
 *
 * Hand-worked: fine 10 x 100% = 10; metal 10 x 6,000 = 60,000; labour 10 x 100 = 1,000; NET 61,000; TAX 0; TOT 61,000.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'b247-prt-non-tax';
const MIG = 'b247-prt-migration';
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261220150000_purchase_return_book_type/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const migrationUpdate = (() => {
  const body = migration
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
  const start = body.indexOf('UPDATE "BOOK_DATA"');
  return body.slice(start, body.indexOf(';', start));
})();

(enabled ? describe : describe.skip)('B247 Purchase Rtn on the non-tax return book PRT', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const coYear = `${y}-${y + 1}`;
  const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear, coBook: 'PRT' };
  const wipe = async (tenant: string) => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, tenant, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
    });
  };
  const exec = (tenant: string, sql: string, ...args: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
  const query = (tenant: string, sql: string, ...args: unknown[]): Promise<any[]> =>
    withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...args));
  const bookType = async (tenant: string, co: string) =>
    (
      await query(
        tenant,
        `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"='PRT'`,
        co,
      )
    )[0]?.t;
  const input = (over: Record<string, unknown> = {}) =>
    ({
      scope,
      mainUser: 'tester',
      acCode: 'SUP',
      acName: 'Q2 RAMESH',
      billNo: 'Q2R1',
      vchDate: `${y}-06-10`,
      taxRatePct: 0,
      interState: false,
      ...over,
    }) as any;
  const line = {
    itCode: 'B47G',
    pcs: 1,
    grossWt: 10,
    netWt: 10,
    touch: 100,
    rate: 6000,
    labourType: 'per_gram',
    labourRate: 100,
    labourAmount: 1000,
  };
  const saved = async (vchNo: number) => {
    const vch = String(vchNo).padStart(5, '0');
    const [h] = await query(
      TENANT,
      `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax,"TAX_PRC"::float prc,"CGST_TAX"::float cgst,
              "SGST_TAX"::float sgst,"TOT_AMT"::float tot,"BILL_OS"::float os
         FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PRT' AND "VCH_NO"=$2`,
      vch,
    );
    const legs = await query(
      TENANT,
      `SELECT right(trim("LEDR_KEY"),2) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PRT' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
      vch,
    );
    const [tax] = await query(
      TENANT,
      `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PRT' AND "VCH_NO"=$2`,
      vch,
    );
    return { h, legs, taxRows: tax.n };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(MIG);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(TENANT);
      await wipe(MIG);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  describe('the writer', () => {
    beforeEach(async () => {
      await wipe(TENANT);
      await seedCompany(runtime, TENANT, '01', { lcCode: '01' });
      await exec(
        TENANT,
        `UPDATE "CO_SET_NEW" SET "NEGATIVE_STK_SALE"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      await exec(
        TENANT,
        `UPDATE "CO_SET" SET "PURC_WITH_LBR"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      await exec(
        TENANT,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
         VALUES ($1,'01','01','SUP','Q2 RAMESH','L','40')`,
      );
      await exec(
        TENANT,
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC") VALUES ($1,'01','B47','Gold','PURCHASE')`,
      );
      await exec(
        TENANT,
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','B47G','Gold','G','B47')`,
      );
    });

    it("provisions PRT with the desktop 048's BOOK_TYPE 'F'", async () => {
      expect(await bookType(TENANT, '01')).toBe('F');
    });

    it('a return with no tax row: NET 61,000, TOT 61,000, legs 01 and 11 only, no TAX_DATA', async () => {
      const result = await createPurchaseReturn(runtime, input(), [line] as any);
      const { h, legs, taxRows } = await saved(result.vchNo);
      expect(h).toEqual({ net: 61000, tax: 0, prc: 0, cgst: 0, sgst: 0, tot: 61000, os: 61000 });
      // Slot 1 of PRT, the installer's 00008 PURCHASE GOLD A/C as on 048 (O7).
      expect(legs).toEqual([
        { k: '01', ac: 'SUP', ld: '00008', dr: 61000, cr: 0 },
        { k: '11', ac: '00008', ld: 'SUP', dr: 0, cr: 61000 },
      ]);
      expect(legs.some((l) => l.ac === 'GSTINPUT' || l.ld === 'GSTINPUT')).toBe(false);
      expect(taxRows).toBe(0);
    });

    it('a tax row the operator picks on the F book: TAX_AMT and leg 14 as Purc_Rtn_Ledr, still no TAX_DATA', async () => {
      // TR_KR_ISU lets the operator pick a tax master in row 2 on any book (TR_KR_ISU.cs:6319-6358); Purc_Rtn_Ledr leg 14
      // reads TAX_AMT whatever the book type, while Purc_Rtn_GST is limited to BOOK_TYPE 'T'. 61,000 x 3% = 1,830.
      const result = await createPurchaseReturn(runtime, input({ taxRatePct: 3, taxCode: '10' }), [
        line,
      ] as any);
      const { h, legs, taxRows } = await saved(result.vchNo);
      expect(h).toMatchObject({ net: 61000, tax: 1830, tot: 62830 });
      expect(legs.map((l) => [l.k, l.dr, l.cr])).toEqual([
        ['01', 62830, 0],
        ['11', 0, 61000],
        ['14', 0, 1830],
      ]);
      expect(taxRows).toBe(0);
    });
  });

  describe('migration 20261220150000_purchase_return_book_type', () => {
    it("moves a 'T' PRT back to 'F' unless the book holds a taxed return; a second run changes nothing", async () => {
      for (const co of ['71', '72', '73']) await seedCompany(runtime, MIG, co);
      // As migration 20261201140000 left them: PRT 'T'. '72' already keeps a GST return in PRT; '73' is 'M' by choice.
      await exec(
        MIG,
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_BOOK"='PRT'`,
      );
      await exec(
        MIG,
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='M' WHERE tenant_id=$1 AND "CO_CODE"='73' AND "CO_BOOK"='PRT'`,
      );
      await exec(
        MIG,
        `INSERT INTO "PR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","NET_AMT","TAX_AMT","TOT_AMT")
         VALUES ($1,'72','01',$2,'PRT','00001',$3::date,'CASH',1000,30,1030)`,
        coYear,
        `${y}-06-10`,
      );
      const run = () =>
        withTenant(runtime, MIG, (tx: any) =>
          tx.$executeRawUnsafe(migrationUpdate),
        ) as Promise<number>;
      expect(Number(await run())).toBe(1);
      expect([
        await bookType(MIG, '71'),
        await bookType(MIG, '72'),
        await bookType(MIG, '73'),
      ]).toEqual(['F', 'T', 'M']);
      expect(Number(await run())).toBe(0);
      expect(migration).toContain('rolsuper OR rolbypassrls');
      expect(migration).toContain('SET LOCAL row_security=off;');
    });
  });
});
