import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSaleReturn } from '../../src/modules/sales/salesReturn.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { proveAccountRepair } from './accountRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Data Refresh > Account, Sales Return family (G45; SaleReturn_Ledr Ac_Ledr.cs:1321-1396, SaleReturn_RojMel
 * Ac_Rojmel.cs:584-613, Sales_Rtn_GST Ac_Tax.cs:179-202; the items given of an exchange, G202). Every voucher is saved through the normal writer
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
      ['card refund', { cardAmt: 300, cardAc: 'BANKAC' }, undefined],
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
      // B43: legs 12/13 and the day book's GST row, no register (Sales_Rtn_GST needs BOOK_TYPE T, Ac_Tax.cs:191-195).
      ['taxed on a non-tax book', { scope: { ...scope, coBook: 'SRN' } }, undefined],
      // B43: the IGST row of Sales_Rtn_GST (C.SR_NO 3, Ac_Tax.cs:195).
      [
        'taxed interstate',
        { acCode: 'ICUST', acName: 'Interstate Customer', interState: true },
        undefined,
      ],
      // G202: an exchange, legs 10/11 and the day book's '04' rows for the item given (Ac_Ledr.cs:1345-1348,
      // Ac_Rojmel.cs:594); the Payment side when the return is worth more, else the Received side.
      [
        'exchange paid by the shop',
        {
          issuedLines: [{ itCode: 'S', pcs: 1, grossWt: 10, netWt: 10, rate: 80 }],
          cashAmt: 1000,
        },
        undefined,
      ],
      [
        'exchange paid by the customer',
        { issuedLines: [{ itCode: 'G', pcs: 1, grossWt: 4, netWt: 4, rate: 6000 }], cashAmt: 5000 },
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
    it('previews the damage and refuses an apply without the operator password and a backup', async () => {
      await save();
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      expect(ACCOUNT_REFRESH_VERIFIED.has('sales-return')).toBe(true);
      const p = await previewRepair(runtime, OP, scope, 'test');
      expect(p.diffs.map((d) => d.table)).toEqual(['AC_DATA']);
      const before = await snapshot();
      await expect(
        applyRepair(runtime, OP, scope, {
          previewHash: p.previewHash,
          operator: 'test',
          confirmation: `${OP} 01`,
          reason: 'repair a damaged posting without a password',
        } as any),
      ).rejects.toMatchObject({ code: 'reauthentication-required' });
      expect(await snapshot()).toEqual(before);
    });
    it('the repair leaves right vouchers alone and puts damaged ones back', async () => {
      await save();
      await save();
      await proveAccountRepair({
        runtime,
        owner,
        scope,
        family: 'sales-return',
        damage: async () => {
          await exec(
            `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0
               AND "VCH_NO"=(SELECT min("VCH_NO") FROM "AC_DATA" WHERE tenant_id=$1)`,
          );
          await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
        },
      });
    });
    const mutations: Array<[string, string, string]> = [
      [
        'group sale account drift',
        `UPDATE "GROUP_MAST" SET "SALE_AC"='OLDAC' WHERE tenant_id=$1`,
        'configuration drift',
      ],
      [
        'a GST register on a book that is not a tax-invoice book',
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='' WHERE tenant_id=$1`,
        'not a tax-invoice book',
      ],
      [
        'outstanding residual',
        `UPDATE "SL_DATA" SET "BILL_OS"=CASE WHEN coalesce("RTN_NET_AMT",0)<>0 THEN "BILL_OS" ELSE "BILL_OS"-1 END,
           "RTN_BILL_OS"=CASE WHEN coalesce("RTN_NET_AMT",0)<>0 THEN "RTN_BILL_OS"-1 ELSE "RTN_BILL_OS" END
          WHERE tenant_id=$1`,
        'payment ambiguity',
      ],
      [
        'a line without a serial',
        `UPDATE "SL_DETL_RTN" SET "SR_NO"=0 WHERE tenant_id=$1`,
        'serials',
      ],
      ['missing item', `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1`, 'item'],
      ['stored totals', `UPDATE "SL_DATA" SET "CGST_TAX"=99 WHERE tenant_id=$1`, 'stored totals'],
      ['rate unfixed', `UPDATE "SL_DATA" SET "RATE_UNFIX"='Y' WHERE tenant_id=$1`, 'RATE_UNFIX'],
      [
        'header amounts on both sides that the lines do not give',
        `UPDATE "SL_DATA" SET "NET_AMT"=coalesce(nullif("NET_AMT",0),1), "RTN_NET_AMT"=coalesce(nullif("RTN_NET_AMT",0),1) WHERE tenant_id=$1`,
        'stored totals',
      ],
      // The desktop return writes DISC_AMT 0 (TR_SALE_RTN.cs:12631); a discount is an older web return.
      [
        'an older web discount',
        `UPDATE "SL_DATA" SET "DISC_AMT"=100 WHERE tenant_id=$1`,
        'discounted return',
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
    it('the writer refuses a bill discount: the desktop return has none (TR_SALE_RTN.cs:12627-12631)', async () => {
      await expect(save({ discountAmount: 100 })).rejects.toThrow(
        'A sales return has no bill discount',
      );
    });
    it('a taxed return in book 099 checks clean: the 099/199 exclusions are the UAE branch (Ac_Tax.cs:181-189)', async () => {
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
      const v = await first();
      expect(v.reason ?? '').toBe('');
      expect(v.status).toBe('match');
    });
    it("B290: the desktop's TAX_CODE 0 on a return without tax is no tax code", async () => {
      await save({ taxRatePct: 0, taxCode: undefined });
      await exec(`UPDATE "SL_DATA" SET "TAX_CODE"='0' WHERE tenant_id=$1`);
      const v = await first();
      expect([v.status, v.reason ?? '']).toEqual(['match', '']);
    });

    it('B291: a note whose first line was taken off holds line 2 alone and is still checked', async () => {
      const vchNo = await save();
      await exec(`UPDATE "SL_DETL_RTN" SET "SR_NO"=2 WHERE tenant_id=$1`);
      // Its line rows carry that serial too, as Win(2) read them on 346/00008: the ledger ends in STR(2), the day book in
      // STR(2) and the type.
      await exec(
        `UPDATE "AC_DATA" SET "LEDR_KEY"=regexp_replace("LEDR_KEY",' 1$',' 2') WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      );
      await exec(
        `UPDATE "ROJ_MEL_DATA" SET "LEDR_KEY"=regexp_replace("LEDR_KEY",' 1([0-9]{2})$',' 2\\1') WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      );
      const v = await first();
      expect([v.status, v.reason ?? '', v.tables]).toEqual(['match', '', []]);
    });

    it('treats a NULL RATE_UNFIX as N, as SaleReturn_Ledr sets it first (Ac_Ledr.cs:1323)', async () => {
      await save();
      await exec(`UPDATE "SL_DATA" SET "RATE_UNFIX"=NULL WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('an item-given line (SL_DETL) the stored header does not count is unverified', async () => {
      const vchNo = await save();
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE","NET_AMT")
         VALUES ($1,'01','01',$2,'SRT',$3,1,$4::date,'CUST','G',100)`,
        scope.coYear,
        vchNo,
        `${y}-06-10`,
      );
      const v = await first();
      expect(v.status).toBe('unverified');
      expect(v.reason).toContain('disagrees');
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
