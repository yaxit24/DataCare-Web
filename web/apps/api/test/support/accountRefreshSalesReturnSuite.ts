import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSaleReturn } from '../../src/modules/sales/salesReturn.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Data Refresh > Account, Sales Return family (G45; SaleReturn_Ledr Ac_Ledr.cs:1321-1396, SaleReturn_RojMel
 * Ac_Rojmel.cs:584-616, Sales_Rtn_GST Ac_Tax.cs:179-204). Every voucher is saved through the normal writer
 * (createSaleReturn); the check must find it clean, find damage, refuse to guess, and never apply: the family is
 * check-only until a real-year replay passes (D11).
 */
export function saleReturnRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Sales Return account check ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
    const OP = 'data-refresh-account-sales-return';
    const exec = (sql: string, ...args: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
    const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
      withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...args));
    const wipe = async () => {
      const tables: any[] = await owner.$queryRawUnsafe(
        `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      await withTenant(owner, tenant, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
      });
    };
    beforeAll(() => assertIsolatedTestDatabase());
    beforeEach(async () => {
      await wipe();
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE","SL_AMT_TYPE") VALUES ($1,'01','N')`);
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        scope.coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      await exec(`INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF") VALUES ($1,'01',0)`);
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
         VALUES ($1,'01','01','CUST','Synthetic Customer','L'),($1,'01','01','ICUST','Interstate Customer','I')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","SALE_AC") VALUES ($1,'01','G01','SALEAC'),($1,'01','S01','SILSALE')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
         VALUES ($1,'01','G','Gold','G','G01'),($1,'01','S','Silver','S','S01')`,
      );
      // SRT: a tax-invoice return book; SRN: a return book that is not (BOOK_TYPE blank).
      for (const [code, type] of [
        ['SRT', 'T'],
        ['SRN', ''],
      ]) {
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
           VALUES ($1,'01','01',$2,'Sales Return',$2,'SALES RETURNE','I','Y','SL_DATA',$3)`,
          code,
          type,
        );
        for (const [i, ac] of ['CTRL', 'CASH', 'KASAR'].entries())
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01',$2,$3,$4,'SALES RETURNE','I')`,
            code,
            i + 1,
            ac,
          );
      }
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
         VALUES ($1,'01','10',0,'GST',3,'GSTLED'),($1,'01','10',1,'SGST',1.5,'GSTLED'),($1,'01','10',2,'CGST',1.5,'GSTLED'),($1,'01','10',3,'IGST',3,'GSTLED')`,
      );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const line = {
      itCode: 'G',
      itType: 'G',
      pcs: 1,
      grossWt: 2,
      netWt: 2,
      touch: 91.6,
      rate: 6000,
      labourType: 'per_gram',
      labourRate: 100,
    };
    const save = async (overrides: Record<string, any> = {}, lines: any[] = [line]) => {
      const saved = await createSaleReturn(
        runtime,
        {
          scope: { ...scope, coBook: 'SRT' },
          mainUser: 'tester',
          acCode: 'CUST',
          acName: 'Synthetic Customer',
          vchDate: `${y}-06-10`,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          ...overrides,
        } as any,
        lines,
      );
      return String(saved.vchNo).padStart(5, '0');
    };
    const check = () => accountCheck(runtime, 'sales-return', scope, { limit: 100 });
    const first = async () =>
      (await check()).vouchers[0] ??
      (await accountCheck(runtime, 'sales-return', scope, { status: 'match' })).vouchers[0]!;
    const snapshot = () =>
      query(
        `SELECT * FROM (SELECT 'SL_DATA' t,to_jsonb(t) r FROM "SL_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'SL_DETL_RTN',to_jsonb(t) FROM "SL_DETL_RTN" t WHERE tenant_id=$1
           UNION ALL SELECT 'MAIN_STOCK',to_jsonb(t) FROM "MAIN_STOCK" t WHERE tenant_id=$1
           UNION ALL SELECT 'AC_DATA',to_jsonb(t) FROM "AC_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'ROJ_MEL_DATA',to_jsonb(t) FROM "ROJ_MEL_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'TAX_DATA',to_jsonb(t) FROM "TAX_DATA" t WHERE tenant_id=$1) q ORDER BY t,r::text`,
      );
    it.each([
      ['ordinary', {}, undefined],
      ['cash refund', { cashAmt: 500 }, undefined],
      ['cheque refund', { chequeAmt: 700, bankAc: 'BANKAC' }, undefined],
      ['card refund', { cardAmt: 300, bankAc: 'BANKAC' }, undefined],
      ['UPI refund', { upiAmt: 200, bankAc: 'BANKAC' }, undefined],
      ['kasar', { cashAmt: 11000, kasar: 1 }, undefined],
      [
        'two groups and other amount',
        {},
        [
          { ...line, otherAmount: 25 },
          { itCode: 'S', itType: 'S', pcs: 1, grossWt: 50, netWt: 50, touch: 99.9, rate: 80 },
        ],
      ],
      [
        'untaxed interstate',
        {
          acCode: 'ICUST',
          acName: 'Interstate Customer',
          interState: true,
          taxRatePct: 0,
          taxCode: undefined,
        },
        undefined,
      ],
      ['no tax', { taxRatePct: 0, taxCode: undefined }, undefined],
      [
        'untaxed on a non-tax book',
        { scope: { ...scope, coBook: 'SRN' }, taxRatePct: 0, taxCode: undefined },
        undefined,
      ],
    ])('writer %s checks clean', async (_label, overrides, lines) => {
      await save(overrides as any, lines as any);
      const before = await snapshot();
      const v = await first();
      expect(v.reason ?? '').toBe('');
      expect(v.status).toBe('match');
      expect(await snapshot()).toEqual(before);
    });
    it.each(['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])(
      'detects damaged %s without changing any row',
      async (table) => {
        await save();
        await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
        const before = await snapshot();
        expect((await first()).status).toBe('differs');
        expect(await snapshot()).toEqual(before);
      },
    );
    it('detects a changed amount and a missing posting set', async () => {
      await save();
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      const v = await first();
      expect(v.status).toBe('differs');
      expect(v.tables.map((t) => t.table)).toEqual(['AC_DATA']);
      for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])
        await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
      expect((await first()).status).toBe('missing');
    });
    it('previews the damage and refuses apply: the family is check-only (D11)', async () => {
      await save();
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      expect(ACCOUNT_REFRESH_VERIFIED.has('sales-return')).toBe(false);
      const p = await previewRepair(runtime, OP, scope, 'test');
      expect(p.diffs.map((d) => d.table)).toEqual(['AC_DATA']);
      const before = await snapshot();
      await expect(
        applyRepair(runtime, OP, scope, {
          previewHash: p.previewHash,
          operator: 'test',
          confirmation: `${OP} 01`,
          reason: 'must refuse',
        } as any),
      ).rejects.toMatchObject({ code: 'preview-only' });
      expect(await snapshot()).toEqual(before);
    });
    const mutations: Array<[string, string, string]> = [
      [
        'group sale account drift',
        `UPDATE "GROUP_MAST" SET "SALE_AC"='OLDAC' WHERE tenant_id=$1`,
        'configuration drift',
      ],
      [
        'tax on a book that is not a tax-invoice book',
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='' WHERE tenant_id=$1`,
        'Sales_Rtn_GST requires BOOK_TYPE T',
      ],
      [
        'outstanding residual',
        `UPDATE "SL_DATA" SET "BILL_OS"=CASE WHEN coalesce("RTN_NET_AMT",0)<>0 THEN "BILL_OS" ELSE "BILL_OS"-1 END,
           "RTN_BILL_OS"=CASE WHEN coalesce("RTN_NET_AMT",0)<>0 THEN "RTN_BILL_OS"-1 ELSE "RTN_BILL_OS" END
          WHERE tenant_id=$1`,
        'payment ambiguity',
      ],
      ['gapped serial', `UPDATE "SL_DETL_RTN" SET "SR_NO"=2 WHERE tenant_id=$1`, 'serials'],
      ['missing item', `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1`, 'item'],
      ['stored totals', `UPDATE "SL_DATA" SET "CGST_TAX"=99 WHERE tenant_id=$1`, 'stored totals'],
      ['rate unfixed', `UPDATE "SL_DATA" SET "RATE_UNFIX"='Y' WHERE tenant_id=$1`, 'RATE_UNFIX'],
      [
        'exchange amounts on both sides',
        `UPDATE "SL_DATA" SET "NET_AMT"=coalesce(nullif("NET_AMT",0),1), "RTN_NET_AMT"=coalesce(nullif("RTN_NET_AMT",0),1) WHERE tenant_id=$1`,
        'exchange sale',
      ],
      [
        'desktop leg keys (SaleReturn_Ledr 01+SR_NO)',
        `UPDATE "AC_DATA" SET "LEDR_KEY"='0101'||"CO_YEAR"||"CO_BOOK"||"VCH_NO"||'01         1' WHERE tenant_id=$1 AND "CR_AMT">0 AND "AC_CODE"='CUST'`,
        'not the web writer layout',
      ],
    ];
    it.each(mutations)('%s is unverified and not a repair target', async (_name, sql, reason) => {
      await save();
      await exec(sql);
      const before = await snapshot();
      const c = await check();
      expect(c.vouchers[0]?.status).toBe('unverified');
      expect(c.vouchers[0]?.reason).toContain(reason);
      expect((await previewRepair(runtime, OP, scope, 'test')).diffs).toEqual([]);
      expect(await snapshot()).toEqual(before);
    });
    it.each([
      ['discounted', { discountAmount: 100 }, 'discounted return'],
      [
        'taxed interstate',
        { acCode: 'ICUST', acName: 'Interstate Customer', interState: true },
        'interstate return',
      ],
    ])(
      'a %s return is unverified: Sales_Rtn_GST is not what the writer posts (B43)',
      async (_label, overrides, reason) => {
        await save(overrides as any);
        const v = await first();
        expect(v.status).toBe('unverified');
        expect(v.reason).toContain(reason);
      },
    );
    it('a taxed return in book 099 is unverified (Ac_Tax.cs:183 excludes 099/199)', async () => {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
         VALUES ($1,'01','01','099','Sales Return 099','099','SALES RETURNE','I','Y','SL_DATA','T')`,
      );
      for (const [i, ac] of ['CTRL', 'CASH', 'KASAR'].entries())
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01','099',$2,$3,'SALES RETURNE','I')`,
          i + 1,
          ac,
        );
      await save({ scope: { ...scope, coBook: '099' } });
      expect((await first()).reason).toContain('book 099/199');
    });
    it('treats a NULL RATE_UNFIX as N, as SaleReturn_Ledr sets it first (Ac_Ledr.cs:1323)', async () => {
      await save();
      await exec(`UPDATE "SL_DATA" SET "RATE_UNFIX"=NULL WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('an exchange sale line (SL_DETL) on the return voucher is unverified', async () => {
      const vchNo = await save();
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE","NET_AMT")
         VALUES ($1,'01','01',$2,'SRT',$3,1,$4::date,'CUST','G',100)`,
        scope.coYear,
        vchNo,
        `${y}-06-10`,
      );
      expect((await first()).reason).toContain('exchange sale lines');
    });
    it('leaves sales in SALES books to the sales family', async () => {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
         VALUES ($1,'01','01','SAL','Sales','SAL','SALES','O','Y','SL_DATA','T')`,
      );
      await exec(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE") VALUES ($1,'01','01',$2,'SAL','00001',$3::date,'CUST')`,
        scope.coYear,
        `${y}-06-10`,
      );
      await save();
      expect((await check()).summary).toMatchObject({ match: 1, total: 1 });
    });
    it('still checks a return in a book retired afterwards (CUR_USE N)', async () => {
      await save();
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('retains the stored wall-clock date and time on a non-UTC server', async () => {
      await save();
      await exec(
        `UPDATE "SL_DATA" SET "VCH_TIME"=$2::timestamp WHERE tenant_id=$1`,
        `${y}-06-10 23:59:47`,
      );
      await exec(
        `UPDATE "AC_DATA" SET "ENTRY_TIME"=$2::timestamp WHERE tenant_id=$1`,
        `${y}-06-10 23:59:47`,
      );
      expect((await first()).status).toBe('match');
    });
  });
}
