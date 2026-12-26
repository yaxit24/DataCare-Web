import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPurchaseReturn } from '../../src/modules/purchase/purchaseReturn.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { proveAccountRepair } from './accountRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Data Refresh > Account, Purchase Return family (G45; Purc_Rtn_Ledr Ac_Ledr.cs:481-564, Purc_Rtn_Rojmel
 * Ac_Rojmel.cs:763-796, Purc_Rtn_GST Ac_Tax.cs:229-250). Every voucher is saved through the normal writer
 * (createPurchaseReturn); the check must find it clean, find damage, refuse to guess, and never apply: the family is
 * check-only until a real-year replay passes (D11).
 */
export function purchaseReturnRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Purchase Return account check ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
    const OP = 'data-refresh-account-purchase-return';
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
      // NEGATIVE_STK_SALE 'Y': the loose-stock refusal of a new return (TR_KR_ISU.cs:3917) is not under test here.
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        scope.coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF","NEGATIVE_STK_SALE") VALUES ($1,'01',0,'Y')`,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
         VALUES ($1,'01','01','SUP','Synthetic Supplier','L'),($1,'01','01','ISUP','Interstate Supplier','I')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","PURC_AC") VALUES ($1,'01','G01','PURAC'),($1,'01','S01','SILAC')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
         VALUES ($1,'01','G','Gold','G','G01'),($1,'01','S','Silver','S','S01')`,
      );
      // PRT: a tax-invoice return book; PRN: a return book that is not (BOOK_TYPE blank, as company setup seeds it).
      // Both post per item group (ITM_TYPE 'A', Purc_Rtn_Ledr :518); PRG posts to slot 1 (:520-528).
      for (const [code, type, itmType] of [
        ['PRT', 'T', 'A'],
        ['PRN', '', 'A'],
        ['PRG', 'T', 'G'],
      ]) {
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
           VALUES ($1,'01','01',$2,'Purchase Return',$2,'PURC RETURN','O','Y','PR_DATA',$3,$4)`,
          code,
          type,
          itmType,
        );
        for (const [i, ac] of ['CTRL', 'CASH', 'KASAR', 'LABOUR', 'DISCOUNT'].entries())
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01',$2,$3,$4,'PURC RETURN','O')`,
            code,
            i + 1,
            ac,
          );
      }
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
         VALUES ($1,'01','10',0,'GST',3,'GSTIN'),($1,'01','10',1,'SGST',1.5,'SGST'),($1,'01','10',2,'CGST',1.5,'CGST'),($1,'01','10',3,'IGST',3,'IGST')`,
      );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const line = { itCode: 'G', pcs: 1, grossWt: 2, netWt: 2, touch: 91.6, rate: 6000 };
    const save = async (overrides: Record<string, any> = {}, lines: any[] = [line]) => {
      const saved = await createPurchaseReturn(
        runtime,
        {
          scope: { ...scope, coBook: 'PRT' },
          mainUser: 'tester',
          acCode: 'SUP',
          acName: 'Synthetic Supplier',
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
    const check = () => accountCheck(runtime, 'purchase-return', scope, { limit: 100 });
    const first = async () =>
      (await check()).vouchers[0] ??
      (await accountCheck(runtime, 'purchase-return', scope, { status: 'match' })).vouchers[0]!;
    const snapshot = () =>
      query(
        `SELECT * FROM (SELECT 'PR_DATA' t,to_jsonb(t) r FROM "PR_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'PR_DETL',to_jsonb(t) FROM "PR_DETL" t WHERE tenant_id=$1
           UNION ALL SELECT 'MAIN_STOCK',to_jsonb(t) FROM "MAIN_STOCK" t WHERE tenant_id=$1
           UNION ALL SELECT 'AC_DATA',to_jsonb(t) FROM "AC_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'ROJ_MEL_DATA',to_jsonb(t) FROM "ROJ_MEL_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'TAX_DATA',to_jsonb(t) FROM "TAX_DATA" t WHERE tenant_id=$1) q ORDER BY t,r::text`,
      );
    it.each([
      ['ordinary', {}, undefined],
      ['cash refund', { cashAmt: 500 }, undefined],
      // B292: the tax leg and its day-book row on every book (Ac_Ledr.cs:532, Ac_Rojmel.cs:777), the register on a T book.
      ['taxed on a non-tax book', { scope: { ...scope, coBook: 'PRN' } }, undefined],
      ['cheque refund', { chequeAmt: 700, bankAc: 'BANKAC' }, undefined],
      ['card refund', { cardAmt: 300, cardAc: 'BANKAC' }, undefined],
      ['kasar', { cashAmt: 11000, kasar: 1 }, undefined],
      [
        'two groups and labour',
        {},
        [
          { ...line, labourType: 'per_gram', labourRate: 100, otherAmount: 25 },
          { itCode: 'S', pcs: 1, grossWt: 50, netWt: 50, touch: 99.9, rate: 80 },
        ],
      ],
      [
        'an unpriced fine line',
        {},
        [line, { itCode: 'G', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 0 }],
      ],
      [
        'interstate',
        { acCode: 'ISUP', acName: 'Interstate Supplier', interState: true },
        undefined,
      ],
      ['no tax', { taxRatePct: 0, taxCode: undefined }, undefined],
      [
        'untaxed on a non-tax book',
        { scope: { ...scope, coBook: 'PRN' }, taxRatePct: 0, taxCode: undefined },
        undefined,
      ],
      // B42: Purc_Rtn_Ledr posts no discount leg and Purc_Rtn_GST copies NET_AMT before the discount (Ac_Tax.cs:242).
      ['discounted', { discountAmount: 100 }, undefined],
      [
        "on a book that is not ITM_TYPE 'A' (leg 11 on slot 1)",
        { scope: { ...scope, coBook: 'PRG' } },
        [{ ...line, labourType: 'per_gram', labourRate: 100, otherAmount: 25 }],
      ],
    ])('writer %s checks clean', async (_label, overrides, lines) => {
      await save(overrides as any, lines as any);
      const before = await snapshot();
      const v = await first();
      expect(v.reason ?? '').toBe('');
      expect(v.status).toBe('match');
      expect(await snapshot()).toEqual(before);
    });
    it.each([
      ['PURC_WITH_LBR N on a slot-1 book (legs 12/13, day book 02)', `"PURC_WITH_LBR"='N'`, 'PRG'],
      ['PURC_WITH_LBR N on a line book (day book 02)', `"PURC_WITH_LBR"='N'`, 'PRT'],
      ['TRAD_FINE Y (fine legs 26 and 27)', `"TRAD_FINE"='Y'`, 'PRT'],
    ])('writer with %s checks clean', async (_label, setting, coBook) => {
      await exec(`UPDATE "CO_SET" SET ${setting} WHERE tenant_id=$1`);
      await save({ scope: { ...scope, coBook } }, [
        { ...line, labourType: 'per_gram', labourRate: 100, otherAmount: 25 },
        { itCode: 'G', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 0 },
      ]);
      const v = await first();
      expect(v.reason ?? '').toBe('');
      expect(v.status).toBe('match');
    });
    it('a setting changed since the save makes the voucher differ (Purc_Rtn_Ledr would re-post)', async () => {
      await save({ scope: { ...scope, coBook: 'PRG' } }, [
        { ...line, labourType: 'per_gram', labourRate: 100, otherAmount: 25 },
      ]);
      await exec(`UPDATE "CO_SET" SET "PURC_WITH_LBR"='N' WHERE tenant_id=$1`);
      expect((await first()).status).toBe('differs');
    });
    it('checks every return of the year and lists none when all match', async () => {
      await save();
      await save({ cashAmt: 100 });
      const c = await check();
      expect(c.summary).toMatchObject({ match: 2, total: 2 });
      expect(c.vouchers).toEqual([]);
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
      await exec(`UPDATE "AC_DATA" SET "CR_AMT"="CR_AMT"+1 WHERE tenant_id=$1 AND "CR_AMT">0`);
      const v = await first();
      expect(v.status).toBe('differs');
      expect(v.tables.map((t) => t.table)).toEqual(['AC_DATA']);
      for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])
        await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
      expect((await first()).status).toBe('missing');
    });
    it('previews the damage and refuses an apply without the operator password and a backup', async () => {
      await save();
      await exec(`UPDATE "AC_DATA" SET "CR_AMT"="CR_AMT"+1 WHERE tenant_id=$1 AND "CR_AMT">0`);
      expect(ACCOUNT_REFRESH_VERIFIED.has('purchase-return')).toBe(true);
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
        family: 'purchase-return',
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
        'group purchase account drift',
        `UPDATE "GROUP_MAST" SET "PURC_AC"='OLDAC' WHERE tenant_id=$1`,
        'configuration drift',
      ],
      [
        'book short-name drift',
        `UPDATE "BOOK_DATA" SET "BOOK_SNAME"='OLD' WHERE tenant_id=$1`,
        'configuration drift',
      ],
      [
        'tax on a book that is not a tax-invoice book',
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='' WHERE tenant_id=$1`,
        'Purc_Rtn_GST requires BOOK_TYPE T',
      ],
      [
        'outstanding residual',
        `UPDATE "PR_DATA" SET "BILL_OS"="BILL_OS"-1 WHERE tenant_id=$1`,
        'payment ambiguity',
      ],
      ['gapped serial', `UPDATE "PR_DETL" SET "SR_NO"=2 WHERE tenant_id=$1`, 'serials'],
      ['missing item', `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1`, 'item'],
      ['stored totals', `UPDATE "PR_DATA" SET "CGST_TAX"=99 WHERE tenant_id=$1`, 'stored totals'],
      ['rate unfixed', `UPDATE "PR_DATA" SET "RATE_UNFIX"='Y' WHERE tenant_id=$1`, 'RATE_UNFIX'],
      [
        'a card refund without its card account',
        `UPDATE "PR_DATA" SET "CARD_AMT"=1,"CASH_AMT"="CASH_AMT"-1,"CARD_AC"=NULL WHERE tenant_id=$1`,
        'missing card account',
      ],
      [
        'header labour total that the lines do not give',
        `UPDATE "PR_DATA" SET "LBR_AMT"=7 WHERE tenant_id=$1`,
        'labour/other totals',
      ],
      ['hallmark amount', `UPDATE "PR_DATA" SET "HM_AMT"=10 WHERE tenant_id=$1`, 'hallmark'],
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
    it('a return in the older web layout (legs 51, 52, ...) differs: Purc_Rtn_Ledr would rebuild it (B42)', async () => {
      await save();
      await exec(
        `UPDATE "AC_DATA" SET "LEDR_KEY"='0101'||"CO_YEAR"||"CO_BOOK"||"VCH_NO"||'51' WHERE tenant_id=$1 AND "DR_AMT">0 AND "AC_CODE"='SUP'`,
      );
      expect((await first()).status).toBe('differs');
    });
    it('treats a NULL RATE_UNFIX as N, as Purc_Rtn_Ledr sets it first (Ac_Ledr.cs:483)', async () => {
      await save();
      await exec(`UPDATE "PR_DATA" SET "RATE_UNFIX"=NULL WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('still checks a return in a book retired afterwards (CUR_USE N), as Purc_Rtn_Ledr does', async () => {
      await save();
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('leaves purchases in inward books to the purchase family', async () => {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
         VALUES ($1,'01','01','PUR','Purchase','PUR','PURCHASE','I','Y','PR_DATA','T')`,
      );
      await exec(
        `INSERT INTO "PR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE") VALUES ($1,'01','01',$2,'PUR','00001',$3::date,'SUP')`,
        scope.coYear,
        `${y}-06-10`,
      );
      await save();
      expect((await check()).summary).toMatchObject({ match: 1, total: 1 });
    });
    it('retains the stored wall-clock date and time on a non-UTC server', async () => {
      await save();
      // The line legs take the clock of PR_DETL (Ac_Ledr.cs:518 selects A.VCH_TIME of the line), the writer writes both.
      for (const table of ['PR_DATA', 'PR_DETL'])
        await exec(
          `UPDATE "${table}" SET "VCH_TIME"=$2::timestamp WHERE tenant_id=$1`,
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
