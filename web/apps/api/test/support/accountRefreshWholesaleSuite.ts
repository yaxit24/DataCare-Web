import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postRateCut, postWholesaleSale } from '../../src/modules/sales/rateCut.js';
import { saveWholesaleSaleReturn } from '../../src/modules/sales/wholesaleSaleReturn.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Wholesale (Wh_Sales_Ledr Ac_Ledr.cs:613-779, Wh_Sales_Rojmel Ac_Rojmel.cs:221-311) and Wh Sales Return
 * (Wh_Sales_Rtn_Ledr Ac_Ledr.cs:780-839, Wh_Sales_Rtn_Rojmel Ac_Rojmel.cs:312-335) account checks. The two families
 * share RATE_CUT_DATA and are kept apart by their book filter. Writer shapes check clean, damage differs, drift is
 * unverified, apply is refused (preview only). Books and slots are the desktop's 034/064 layout.
 */
export function wholesaleRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Wholesale account preview ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const YEAR = '2024-2025';
    const DAY = '2024-06-01';
    const scope = { tenantId: tenant, coCode: '01', lcCode: '00', coYear: YEAR };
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
    const seed = async (tradeFine = '') => {
      await exec(
        `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","RATE_PAR","LBR_TYPE","TRAD_FINE","LOCK_DATE","EMP_CODE_MANDATORY","TAX_ROF","LBR_ROF","ITM_RATE_ROF")
         VALUES ($1,'01','G','G',$2,NULL,'N',2,2,2)`,
        tradeFine,
      );
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF","PR_RATE_ROF") VALUES ($1,'01',2,2)`,
      );
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,'2024-04-01','2025-03-31')`,
        YEAR,
      );
      await exec(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','00','0','0')`,
      );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
         VALUES ($1,'01','00','034','Wh Sales','WSALE','WH SALES','O','Y','RATE_CUT_DATA','A'),
                ($1,'01','00','064','Rate Cut','RCUT','RATE CUT','O','Y','RATE_CUT_DATA','A'),
                ($1,'01','00','WRT','Wholesale Return','WRT','WH RTN','I','Y','RATE_CUT_DATA','A')`,
      );
      for (const book of ['034', '064'])
        for (const [srNo, account] of [
          [1, '00003'],
          [2, '00008'],
          [3, '00001'],
          [4, '00057'],
          [5, '00042'],
          [6, '00041'],
          [7, '00056'],
          [8, '00004'],
          [9, '00009'],
          [10, '00061'],
          [11, '00077'],
          [12, '00098'],
        ] as const)
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","DATA_TYPE") VALUES ($1,'01','00',$2,$3,$4,'A')`,
            book,
            srNo,
            account,
          );
      for (const [srNo, account] of [
        [1, '00003'],
        [3, '00001'],
        [4, '00041'],
        [5, '00057'],
        [6, '00077'],
      ] as const)
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT","DATA_TYPE")
           VALUES ($1,'01','00','WRT',$2,$3,'WH RTN','I','A')`,
          srNo,
          account,
        );
      for (const [code, name] of [
        ['000209', 'SS'],
        ['00001', 'CASH ON HAND'],
        ['00003', 'SALES GOLD A/C'],
        ['00008', 'PURCHASE GOLD A/C'],
        ['00041', 'LABOUR A/C'],
        ['00057', 'KASAR JAVK A/C'],
        ['00077', 'OTHER CHARGES'],
        ['BANK', 'BANK A/C'],
      ])
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,'01','00',$2,$3)`,
          code,
          name,
        );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","IT_TOUCH","IT_WEST","IT_LBR_RATE","IT_GHT_PRC")
         VALUES ($1,'01','999','999 GOLD','G','FN','G',100,0,0,0)`,
      );
      // Opening stock so a loose issue never meets a negative-stock refusal.
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE")
         VALUES ($1,'01','00',$2,'000','00001',1,'2024-04-01','999','N',0,'+',100,1000,1000,1000)`,
        YEAR,
      );
    };
    beforeAll(() => assertIsolatedTestDatabase());
    beforeEach(async () => {
      await wipe();
      await seed();
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const base = (coBook: string) => ({
      scope: { ...scope, coBook },
      mainUser: 'desk-user',
      vchDate: DAY,
      acCode: '000209',
      acName: 'SS',
      itType: 'G' as const,
    });
    const loose = { itCode: '999', pcs: 1, grossWt: 10, touch: 99.5, rate: 6500, lbrRate: 10 };
    const check = (family: string) => accountCheck(runtime, family, scope, { limit: 100 });
    const all = async (family: string) => [
      ...(await check(family)).vouchers,
      ...(await accountCheck(runtime, family, scope, { status: 'match' })).vouchers,
    ];
    const header = () =>
      query(
        `SELECT to_jsonb(t) - 'row_id' r FROM "RATE_CUT_DATA" t WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO"`,
      );

    it.each([
      ['priced loose line', { lines: [loose] }],
      ['metal-only line', { lines: [{ ...loose, rate: 0, lbrRate: 0 }] }],
      [
        'fine cut with cash, cheque and kasar',
        {
          lines: [{ ...loose, rate: 0 }],
          fineRate: 6500,
          settleCrFine: 2,
          pay: { cash: 1000, chq: 500, bankAc: 'BANK', chqNo: '11', kasar: 5 },
        },
      ],
      [
        'received line and payment',
        {
          lines: [loose],
          receivedLines: [{ itCode: '999', pcs: 1, grossWt: 2, touch: 99.5 }],
          receivedPay: { cash: 100 },
        },
      ],
      ['fine kasar', { lines: [{ ...loose, rate: 0 }], ksrFineCr: 0.05 }],
    ])('Wh Sales writer %s checks clean', async (_label, extra) => {
      await postWholesaleSale(runtime, { ...base('034'), ...(extra as any) });
      const before = await header();
      expect((await all('wholesale')).map((v) => [v.coBook, v.status, v.reason ?? ''])).toEqual([
        ['034', 'match', ''],
      ]);
      expect(await header()).toEqual(before);
    });

    it('a header-only rate cut checks clean (all real rate cuts have no lines)', async () => {
      await postRateCut(runtime, { ...base('064'), fineRate: 6500, settleCrFine: 1.5 } as any);
      expect((await all('wholesale')).map((v) => [v.coBook, v.status, v.reason ?? ''])).toEqual([
        ['064', 'match', ''],
      ]);
    });

    it('a trading-fine company posts the mirrored fine legs, and they check clean', async () => {
      await exec(`UPDATE "CO_SET" SET "TRAD_FINE"='Y' WHERE tenant_id=$1`);
      await postWholesaleSale(runtime, {
        ...base('034'),
        lines: [loose],
        settleCrFine: 1,
        fineRate: 6500,
      } as any);
      expect((await all('wholesale')).map((v) => v.status)).toEqual(['match']);
    });

    it.each(['AC_DATA', 'ROJ_MEL_DATA'])('detects damaged %s', async (table) => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "LEDR_KEY" IN (SELECT min("LEDR_KEY") FROM "${table}" WHERE tenant_id=$1)`,
      );
      const [v] = (await check('wholesale')).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables.map((t) => t.table)).toEqual([table]);
    });

    it('detects a changed amount and refuses apply for this preview-only family', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      expect((await check('wholesale')).vouchers[0]?.status).toBe('differs');
      expect(ACCOUNT_REFRESH_VERIFIED.has('wholesale')).toBe(false);
      const p = await previewRepair(runtime, 'data-refresh-account-wholesale', scope, 'test');
      await expect(
        applyRepair(runtime, 'data-refresh-account-wholesale', scope, {
          previewHash: p.previewHash,
          operator: 'test',
          confirmation: 'data-refresh-account-wholesale 01',
          reason: 'must refuse',
        } as any),
      ).rejects.toMatchObject({ code: 'preview-only' });
    });

    const unverified: Array<[string, string, string]> = [
      [
        'a slot changed after the save',
        `UPDATE "BOOK_DETL" SET "AC_CODE"='00099' WHERE tenant_id=$1 AND "CO_BOOK"='034' AND "SR_NO"=1`,
        'configuration drift',
      ],
      [
        'a leg the web does not build (interest fine)',
        `UPDATE "RATE_CUT_DATA" SET "INT_FINE"=0.1 WHERE tenant_id=$1`,
        'INT_FINE',
      ],
      [
        'a missing slot',
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='034' AND "SR_NO"=6`,
        'SR_NO 6',
      ],
      ['bad metal type', `UPDATE "RATE_CUT_DATA" SET "IT_TYPE"='X' WHERE tenant_id=$1`, 'IT_TYPE'],
    ];
    it.each(unverified)('%s is unverified and not a repair target', async (_n, sql, reason) => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(sql);
      const [v] = (await check('wholesale')).vouchers;
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain(reason);
    });

    it('keeps the stored wall clock on a non-UTC server', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      const late = `${DAY} 23:59:47`;
      await exec(`UPDATE "RATE_CUT_DATA" SET "VCH_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      await exec(`UPDATE "AC_DATA" SET "ENTRY_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      expect((await all('wholesale')).map((v) => v.status)).toEqual(['match']);
    });

    // ---- Wh Sales Return ------------------------------------------------------------------------------------
    const ret = (extra: Record<string, unknown> = {}) =>
      saveWholesaleSaleReturn(runtime, {
        scope: { ...scope, coBook: 'WRT' },
        vchDate: DAY,
        partyCode: '000209',
        description: 'Wholesale return',
        mainUser: 'return-user',
        lines: [
          {
            tagNo: 'N',
            itemCode: '999',
            tableCode: '001',
            pcs: 1,
            grossWt: 4,
            touch: 99.5,
            rateType: 'P',
            rate: 50,
            labourType: 'P',
            labourRate: 5,
            otherAmount: 3,
            remark: 'loose return',
          },
        ],
        ...extra,
      } as any);

    it.each([
      ['with item, labour and other', {}],
      [
        'with cash, cheque and kasar',
        { cashAmount: 10, chequeAmount: 20, bankAccount: 'BANK', chequeNo: 'C1', kasarAmount: 5 },
      ],
      [
        'metal only',
        {
          lines: [
            { tagNo: 'N', itemCode: '999', pcs: 1, grossWt: 4, touch: 99.5, remark: 'metal' },
          ],
        },
      ],
    ])(
      'Wh Sales Return writer %s checks clean, and the wholesale family ignores it',
      async (_l, extra) => {
        await ret(extra);
        expect(
          (await all('wholesale-return')).map((v) => [v.coBook, v.status, v.reason ?? '']),
        ).toEqual([['WRT', 'match', '']]);
        expect((await check('wholesale')).summary.total).toBe(0);
      },
    );

    it('a damaged return posting differs, and apply is refused', async () => {
      await ret();
      await exec(`UPDATE "ROJ_MEL_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      expect((await check('wholesale-return')).vouchers[0]?.status).toBe('differs');
      expect(ACCOUNT_REFRESH_VERIFIED.has('wholesale-return')).toBe(false);
      const p = await previewRepair(
        runtime,
        'data-refresh-account-wholesale-return',
        scope,
        'test',
      );
      await expect(
        applyRepair(runtime, 'data-refresh-account-wholesale-return', scope, {
          previewHash: p.previewHash,
          operator: 'test',
          confirmation: 'data-refresh-account-wholesale-return 01',
          reason: 'must refuse',
        } as any),
      ).rejects.toMatchObject({ code: 'preview-only' });
    });

    it('a return whose labour slot was removed is unverified', async () => {
      await ret();
      await exec(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='WRT' AND "SR_NO"=4`);
      const [v] = (await check('wholesale-return')).vouchers;
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain('account row 4');
    });

    it('a return in a book retired afterwards still checks', async () => {
      await ret();
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`);
      expect((await all('wholesale-return')).map((v) => v.status)).toEqual(['match']);
    });
  });
}
