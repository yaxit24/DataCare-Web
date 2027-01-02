import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteWholesaleSale,
  editWholesaleSale,
  postRateCut,
  postWholesaleSale,
} from '../../src/modules/sales/rateCut.js';
import { saveWholesaleSaleReturn } from '../../src/modules/sales/wholesaleSaleReturn.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { REMARKS_ID } from '../../src/modules/utilities/accountFollowUps.js';
import { proveAccountRepair } from './accountRefreshApply.js';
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
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT","DATA_TYPE","BOOK_SNAME")
           VALUES ($1,'01','00','WRT',$2,$3,'WH RTN','I','A','WRT')`,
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

    /**
     * Vch_Remark (Ac_Tax.cs:534-760): TR_WH_SALE writes no REMARK_DATA row; on the desktop only Data Refresh > Account
     * does (MS_UPDATE.cs:2354-2379). The web has no Data Refresh (owner decision, 2 Jan 2027), so the save writes the row
     * Data Refresh would, the edit rewrites it and the delete removes it: the Remarks step always finds nothing.
     */
    it('a Wh Sales narration is the ledger remark from the save on, through edit and delete', async () => {
      const remarks = () =>
        query(
          `SELECT "CO_BOOK" b,btrim("VCH_NO") v,"SR_NO"::int sr,"VCH_DATE"::date::text d,"AC_CODE" ac,"AC_NAME" n,
                  "MAIN_BOOK" m,"VCH_REMARK" r FROM "REMARK_DATA" WHERE tenant_id=$1 ORDER BY 1,2,3`,
        );
      const clean = async () =>
        expect((await previewRepair(runtime, REMARKS_ID, scope, 'test')).diffs).toEqual([]);
      const saved = await postWholesaleSale(runtime, {
        ...base('034'),
        lines: [loose],
        vchDesc: 'GIVEN TO SS',
      } as any);
      const vch = String(saved.vchNo).padStart(5, '0');
      expect(await remarks()).toEqual([
        { b: '034', v: vch, sr: 0, d: DAY, ac: '000209', n: 'SS', m: 'WH SALES', r: 'GIVEN TO SS' },
      ]);
      await clean();
      const edited = await editWholesaleSale(
        runtime,
        {
          ...base('034'),
          lines: [loose],
          vchDesc: 'SECOND NOTE',
          expectedVersion: saved.version,
        } as any,
        saved.vchNo,
      );
      expect((await remarks()).map((row: any) => row.r)).toEqual(['SECOND NOTE']);
      await clean();
      await deleteWholesaleSale(runtime, {
        scope: { ...scope, coBook: '034' },
        vchNo: saved.vchNo,
        book: '034',
        expectedVersion: edited.version,
      });
      expect(await remarks()).toEqual([]);
      await clean();
    });

    it('a header-only rate cut checks clean (all real rate cuts have no lines)', async () => {
      await postRateCut(runtime, { ...base('064'), fineRate: 6500, settleCrFine: 1.5 } as any);
      expect((await all('wholesale')).map((v) => [v.coBook, v.status, v.reason ?? ''])).toEqual([
        ['064', 'match', ''],
      ]);
    });

    /**
     * B245, invented figures. A Rate Cut header as the desktop stores it, with the legs Wh_Sales_Ledr writes for it
     * (Ac_Ledr.cs:635-741: 08/09 purchase money on slot 2, 33/34 fine kasar Dr on slot 12, 37/38 purchase cheque,
     * 51/52 purchase kasar on slot 4; A.MAIN_USER, B.DATA_TYPE, A.VCH_TIME, IT_DESC '' on each) and the rows
     * Wh_Sales_Rojmel writes (Ac_Rojmel.cs:223, :225, :235, :247, :265, :273), each evaluated by hand.
     */
    const desktopRateCut = async () => {
      await postRateCut(runtime, { ...base('064'), fineRate: 6500, settleCrFine: 1.5 } as any);
      await exec(
        `UPDATE "AC_MAST" SET "AC_NAME"='SS MASTER' WHERE tenant_id=$1 AND "AC_CODE"='000209'`,
      );
      await exec(
        `UPDATE "RATE_CUT_DATA" SET "AC_NAME"='SS',"MAIN_USER"='desk-user',"VCH_DESC"='RC NOTE',"BANK_AC"='BANK',
           "FINE_RATE"=6500,"DR_FINE"=2,"CR_FINE"=0,"DR_AMT"=0,"CR_AMT"=13000,"SL_ITM_AMT"=0,"PR_ITM_AMT"=0,
           "SL_BILL_OS"=0,"PR_BILL_OS"=-50,"PR_CHQ_AMT"=13040,"PR_KASAR_AMT"=10,"KSR_FINE_DR"=0.01,"KSR_FINE_CR"=0,
           "SL_CASH_AMT"=0,"SL_CHQ_AMT"=0,"SL_CARD_AMT"=0,"SL_KASAR_AMT"=0,"PR_CASH_AMT"=0,"PR_CARD_AMT"=0,
           "SL_FINE"=0,"PR_FINE"=0,"SL_LBR_AMT"=0,"SL_OTH_AMT"=0,"PR_LBR_AMT"=0,"PR_OTH_AMT"=0
         WHERE tenant_id=$1 AND "CO_BOOK"='064'`,
      );
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='064'`);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='064'`);
      // [tail, AC_CODE, LD_CODE, CR_AMT, DR_AMT, IT_TYPE, SIGN, FINE_WT, FINE_RATE, PARTY_AC_CODE]
      const legs: Array<
        [string, string, string, number, number, string, string, number, number, string]
      > = [
        ['08', '000209', '00008', 13000, 0, 'G', '-', 2, 6500, '000209'],
        ['09', '00008', '000209', 0, 13000, 'A', '', 0, 0, ''],
        ['33', '000209', '00098', 0, 0, 'G', '-', 0.01, 0, '000209'],
        ['34', '00098', '000209', 0, 0, 'G', '+', 0.01, 0, ''],
        ['37', '000209', 'BANK', 0, 13040, 'A', '', 0, 0, '000209'],
        ['38', 'BANK', '000209', 13040, 0, 'A', '', 0, 0, ''],
        ['51', '000209', '00057', 0, 10, 'A', '', 0, 0, '000209'],
        ['52', '00057', '000209', 10, 0, 'A', '', 0, 0, ''],
      ];
      for (const [tail, ac, ld, cr, dr, it, sign, fine, rate, party] of legs)
        await exec(
          `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_TYPE","VCH_NO","VCH_DATE","LEDR_KEY","BOOK_NAME","BILL_NO","BILL_DATE","CHQ_NO","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","IT_DESC","ENTRY_TIME","HD_VCH_NO","CLR_DATE","DATA_TYPE","DATA_TRFR","MAIN_USER","FINE_RATE","PARTY_AC_CODE","LDR_NAME")
           SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",'RCUT',A."VCH_NO",A."VCH_DATE",
                  A."CO_CODE"||A."LC_CODE"||A."CO_YEAR"||A."CO_BOOK"||A."VCH_NO"||$2,'RATE CUT',A."BILL_NO",NULL,'',
                  $3,$4,$5,$6,$7,$8,$9,'',A."VCH_TIME",A."HD_VCH_NO",NULL,'A','N','desk-user',$10,$11,''
             FROM "RATE_CUT_DATA" A WHERE A.tenant_id=$1 AND A."CO_BOOK"='064'`,
          tail,
          ac,
          ld,
          cr,
          dr,
          it,
          sign,
          fine,
          rate,
          party,
        );
      // [tail, AC_CODE, LD_CODE, CR_AMT, DR_AMT, AC_NAME, IT_TYPE, SIGN, ITM_FINE, ITM_RATE]
      const days: Array<
        [string, string, string, number, number, string, string, string, number, number]
      > = [
        ['01', '000209', '00008', 0, 0, 'RCUT - SS', 'G', '-', 2, 6500],
        ['02', '00008', '000209', 0, 13000, 'RCUT - SS', 'A', '', 0, 0],
        ['07', '000209', '00098', 0, 0, 'KSR - SS MASTER', 'G', '-', 0.01, 0],
        ['13', '000209', '00008', 0, 50, 'RCUT - SS', 'A', '', 0, 0],
        ['22', 'BANK', '000209', 13040, 0, '', 'A', '', 0, 0],
        ['26', '00042', '000209', 10, 0, 'KSR - SS', 'A', '', 0, 0],
      ];
      for (const [tail, ac, ld, cr, dr, name, it, sign, fine, rate] of days)
        await exec(
          `INSERT INTO "ROJ_MEL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","LEDR_KEY","VCH_DATE","VCH_TYPE","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","AC_NAME","IT_TYPE","SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_WEST","ITM_FINE","ITM_RATE","ITM_AMT","LBR_RATE","LBR_AMT","OTH_AMT","NET_AMT","IT_DESC","IT_CODE","MEMB_CODE","SCHM_CODE","REF_NO","DATA_TYPE")
           SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",A."VCH_NO",
                  A."CO_CODE"||A."LC_CODE"||A."CO_YEAR"||A."CO_BOOK"||A."VCH_NO"||$2,A."VCH_DATE",'RCUT','RATE CUT',
                  $3,$4,$5,$6,$7,$8,$9,0,0,0,0,0,$10,$11,0,0,0,0,0,'RC NOTE','','','','','A'
             FROM "RATE_CUT_DATA" A WHERE A.tenant_id=$1 AND A."CO_BOOK"='064'`,
          tail,
          ac,
          ld,
          cr,
          dr,
          name,
          it,
          sign,
          fine,
          rate,
        );
    };

    it('B245: a Rate Cut stored as the desktop writes it checks clean (MAIN_USER, day-book names, IT_DESC, type 13)', async () => {
      await desktopRateCut();
      expect((await all('wholesale')).map((v) => [v.coBook, v.status, v.reason ?? ''])).toEqual([
        ['064', 'match', ''],
      ]);
    });

    it.each([
      ['AC_DATA', `"MAIN_USER"=NULL`, 'MAIN_USER'],
      ['ROJ_MEL_DATA', `"AC_NAME"='SS'`, 'AC_NAME'],
      ['ROJ_MEL_DATA', `"IT_DESC"=''`, 'IT_DESC'],
    ])(
      'B245: a desktop Rate Cut whose %s %s is changed differs on that column',
      async (table, set, col) => {
        await desktopRateCut();
        await exec(
          `UPDATE "${table}" SET ${set} WHERE tenant_id=$1 AND "LEDR_KEY" = (SELECT min("LEDR_KEY") FROM "${table}" WHERE tenant_id=$1)`,
        );
        const [v] = (await check('wholesale')).vouchers;
        expect(v?.status).toBe('differs');
        expect(v?.tables.flatMap((t) => t.changed.map((c) => [t.table, c.col]))).toEqual([
          [table, col],
        ]);
      },
    );

    it.each([
      [
        '034',
        'Wh Sales',
        () => postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any),
      ],
      [
        '064',
        'Rate Cut',
        () =>
          postRateCut(runtime, {
            ...base('064'),
            fineRate: 6500,
            settleCrFine: 1.5,
            vchDesc: 'RC NOTE',
          } as any),
      ],
    ])(
      'B245: the %s %s writer stamps the voucher user on every leg and the desktop day-book names',
      async (book, _n, save) => {
        await save();
        const legs = await query(
          `SELECT DISTINCT "MAIN_USER" u FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          book,
        );
        expect(legs.map((r) => r.u)).toEqual(['desk-user']);
        const names = await query(
          `SELECT right("LEDR_KEY",2) t,"AC_NAME" n FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND length("LEDR_KEY")=23 ORDER BY 1`,
          book,
        );
        const prefix = book === '034' ? 'WSALE - SS' : 'RCUT - SS';
        // Header rows 01-04 are BOOK_SNAME - AC_NAME (Ac_Rojmel.cs:223-229).
        expect(
          names.filter((r) => ['01', '02', '03', '04'].includes(r.t)).every((r) => r.n === prefix),
        ).toBe(true);
        expect(names.length).toBeGreaterThan(0);
      },
    );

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

    it('leaves right vouchers alone and repairs damaged ledger and day-book rows', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      expect(ACCOUNT_REFRESH_VERIFIED.has('wholesale')).toBe(true);
      await proveAccountRepair({
        runtime,
        owner,
        scope,
        family: 'wholesale',
        damage: async () => {
          await exec(
            `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0
               AND "VCH_NO"=(SELECT min("VCH_NO") FROM "AC_DATA" WHERE tenant_id=$1)`,
          );
          await exec(
            `DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "VCH_NO"=(SELECT max("VCH_NO") FROM "ROJ_MEL_DATA" WHERE tenant_id=$1)`,
          );
        },
      });
    });

    it('leaves the day-book row 13 of an older desktop build alone (3 real vouchers, WIN2-VERIFY-4)', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(
        `INSERT INTO "ROJ_MEL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","LEDR_KEY","VCH_DATE","IT_TYPE","SIGN","ITM_FINE")
         SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","CO_CODE"||"LC_CODE"||"CO_YEAR"||"CO_BOOK"||"VCH_NO"||'13',"VCH_DATE",'G','-',1
           FROM "RATE_CUT_DATA" WHERE tenant_id=$1`,
      );
      const [v] = (await check('wholesale')).vouchers;
      expect([v?.status, v?.reason]).toEqual(['unverified', expect.stringContaining('row 13')]);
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

    /**
     * The desktop's own rebuild, translated statement by statement into PostgreSQL from Ac_Ledr.cs:780-839 and
     * Ac_Rojmel.cs:312-335 (columns AC_CODE, LD_CODE, CR_AMT, DR_AMT in that order; `B` is BOOK_DETL by SR_NO,
     * `MAIN_BOOK IN ('WH RTN') AND BOOK_INOUT = 'I'`). It replaces the writer's postings with what the desktop would
     * store for the same RATE_CUT_DATA / RATE_CUT_REC rows, independently of the check's own code. DATA_TRFR is the
     * desktop tables' default 'N'. Only the legs the fixtures can reach are translated.
     */
    const desktopLayout = async () => {
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`);
      const key = `A."CO_CODE"||A."LC_CODE"||A."CO_YEAR"||A."CO_BOOK"||A."VCH_NO"`;
      const join = (sr: number) =>
        `FROM "RATE_CUT_DATA" A JOIN "BOOK_DETL" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE"
           AND B."LC_CODE"=A."LC_CODE" AND B."CO_BOOK"=A."CO_BOOK" AND B."SR_NO"=${sr}
         WHERE A.tenant_id=$1 AND A."CO_BOOK"='WRT' AND B."MAIN_BOOK"='WH RTN' AND B."BOOK_INOUT"='I'`;
      // [tail, slot, AC_CODE, LD_CODE, CR_AMT, DR_AMT, IT_TYPE, SIGN, FINE_WT, FINE_RATE, PARTY_AC_CODE, condition]
      const legs: string[][] = [
        [
          '01',
          '1',
          'A."AC_CODE"',
          'B."AC_CODE"',
          'A."DR_AMT"+A."SL_ITM_AMT"+A."SL_TAX_AMT"',
          '0',
          'A."IT_TYPE"',
          `'+'`,
          'A."CR_FINE"',
          'A."FINE_RATE"',
          'A."AC_CODE"',
          `A."DR_AMT"+A."SL_ITM_AMT"<>0 AND A."IT_TYPE"='G'`,
        ],
        [
          '02',
          '1',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."DR_AMT"+A."SL_ITM_AMT"',
          `'A'`,
          `''`,
          '0',
          'A."FINE_RATE"',
          `''`,
          `A."DR_AMT"+A."SL_ITM_AMT"<>0 AND A."IT_TYPE"='G'`,
        ],
        [
          '07',
          '4',
          'A."AC_CODE"',
          'B."AC_CODE"',
          'A."SL_LBR_AMT"',
          '0',
          `'A'`,
          `''`,
          '0',
          '0',
          'A."AC_CODE"',
          `A."SL_LBR_AMT"<>0`,
        ],
        [
          '08',
          '4',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."SL_LBR_AMT"',
          `'A'`,
          `''`,
          '0',
          '0',
          `''`,
          `A."SL_LBR_AMT"<>0`,
        ],
        [
          '09',
          '6',
          'A."AC_CODE"',
          'B."AC_CODE"',
          'A."SL_OTH_AMT"',
          '0',
          `'A'`,
          `''`,
          '0',
          '0',
          'A."AC_CODE"',
          `A."SL_OTH_AMT"<>0`,
        ],
        [
          '10',
          '6',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."SL_OTH_AMT"',
          `'A'`,
          `''`,
          '0',
          '0',
          `''`,
          `A."SL_OTH_AMT"<>0`,
        ],
        [
          '11',
          '1',
          'A."AC_CODE"',
          'B."AC_CODE"',
          '0',
          '0',
          'A."IT_TYPE"',
          `'+'`,
          'A."SL_FINE"',
          '0',
          'A."AC_CODE"',
          `A."SL_FINE"<>0 AND A."IT_TYPE"='G'`,
        ],
        [
          '12',
          '1',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          '0',
          'A."IT_TYPE"',
          `'-'`,
          'A."SL_FINE"',
          '0',
          `''`,
          // Inside `if (MsTradFine == "Y")` (Ac_Ledr.cs:810).
          `A."SL_FINE"<>0 AND A."IT_TYPE"='G' AND EXISTS (SELECT 1 FROM "CO_SET" c WHERE c.tenant_id=A.tenant_id AND c."CO_CODE"=A."CO_CODE" AND c."TRAD_FINE"='Y')`,
        ],
        [
          '15',
          '1',
          'A."AC_CODE"',
          'A."BANK_AC"',
          '0',
          'A."SL_CHQ_AMT"',
          `'A'`,
          `''`,
          '0',
          '0',
          'A."AC_CODE"',
          `A."SL_CHQ_AMT"<>0`,
        ],
        [
          '16',
          '1',
          'A."BANK_AC"',
          'A."AC_CODE"',
          'A."SL_CHQ_AMT"',
          '0',
          `'A'`,
          `''`,
          '0',
          '0',
          `''`,
          `A."SL_CHQ_AMT"<>0`,
        ],
        [
          '19',
          '3',
          'A."AC_CODE"',
          'B."AC_CODE"',
          '0',
          'A."SL_CASH_AMT"',
          `'A'`,
          `''`,
          '0',
          '0',
          'A."AC_CODE"',
          `A."SL_CASH_AMT"<>0`,
        ],
        [
          '20',
          '3',
          'B."AC_CODE"',
          'A."AC_CODE"',
          'A."SL_CASH_AMT"',
          '0',
          `'A'`,
          `''`,
          '0',
          '0',
          `''`,
          `A."SL_CASH_AMT"<>0`,
        ],
        [
          '21',
          '4',
          'A."AC_CODE"',
          'B."AC_CODE"',
          'A."SL_KASAR_AMT"',
          '0',
          `'A'`,
          `''`,
          '0',
          '0',
          'A."AC_CODE"',
          `A."SL_KASAR_AMT">0`,
        ],
        [
          '22',
          '4',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."SL_KASAR_AMT"',
          `'A'`,
          `''`,
          '0',
          '0',
          `''`,
          `A."SL_KASAR_AMT">0`,
        ],
      ];
      for (const [tail, sr, ac, ld, cr, dr, it, sign, fine, rate, partyAc, cond] of legs)
        await exec(
          `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_TYPE","VCH_NO","VCH_DATE","LEDR_KEY","BOOK_NAME","BILL_NO","BILL_DATE","CHQ_NO","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","IT_DESC","ENTRY_TIME","HD_VCH_NO","CLR_DATE","DATA_TYPE","DATA_TRFR","MAIN_USER","FINE_RATE","PARTY_AC_CODE","LDR_NAME")
           SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",B."BOOK_SNAME",A."VCH_NO",A."VCH_DATE",${key}||'${tail}',B."MAIN_BOOK",A."BILL_NO",NULL,'',${ac},${ld},${cr},${dr},${it},${sign},${fine},'',A."VCH_TIME",A."HD_VCH_NO",NULL,B."DATA_TYPE",'N',A."MAIN_USER",${rate},${partyAc},''
           ${join(Number(sr))} AND ${cond}`,
        );
      const opDate = `A."VCH_DATE" >= (SELECT y."OP_DATE"::date FROM "YEAR_MAST" y WHERE y.tenant_id=A.tenant_id AND y."CO_CODE"=A."CO_CODE" AND y."CO_YEAR"=A."CO_YEAR")`;
      // [tail, slot, AC_CODE, LD_CODE, CR_AMT, DR_AMT, AC_NAME, IT_TYPE, SIGN, ITM_FINE, ITM_RATE, condition]
      const days: string[][] = [
        [
          '01',
          '1',
          'A."AC_CODE"',
          'B."AC_CODE"',
          `CASE WHEN A."SL_BILL_OS">0 THEN A."SL_BILL_OS" ELSE 0 END`,
          '0',
          `B."BOOK_SNAME"||' - '||A."AC_NAME"`,
          'A."IT_TYPE"',
          `'-'`,
          'A."DR_FINE"',
          'A."FINE_RATE"',
          `(A."DR_FINE"<>0 OR A."SL_BILL_OS">0) AND A."IT_TYPE"='G'`,
        ],
        [
          '02',
          '1',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."CR_AMT"+A."SL_ITM_AMT"',
          `B."BOOK_SNAME"||' - '||A."AC_NAME"`,
          `'A'`,
          `''`,
          '0',
          '0',
          `A."CR_AMT"+A."SL_ITM_AMT"<>0 AND A."IT_TYPE"='G'`,
        ],
        [
          '07',
          '1',
          'A."BANK_AC"',
          'A."AC_CODE"',
          'A."SL_CHQ_AMT"',
          '0',
          `''`,
          `'A'`,
          `''`,
          '0',
          '0',
          `A."SL_CHQ_AMT"<>0`,
        ],
        [
          '09',
          '5',
          'B."AC_CODE"',
          'A."AC_CODE"',
          'A."SL_KASAR_AMT"',
          '0',
          `'KSR - '||A."AC_NAME"`,
          `'A'`,
          `''`,
          '0',
          '0',
          `A."SL_KASAR_AMT"<>0`,
        ],
        [
          '10',
          '4',
          'B."AC_CODE"',
          'A."AC_CODE"',
          '0',
          'A."SL_LBR_AMT"+A."SL_OTH_AMT"',
          `'LBR - '||A."AC_NAME"`,
          `'A'`,
          `''`,
          '0',
          '0',
          `A."SL_LBR_AMT"+A."SL_OTH_AMT"<>0`,
        ],
      ];
      const rojCols = `tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","LEDR_KEY","VCH_DATE","VCH_TYPE","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","AC_NAME","IT_TYPE","SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_WEST","ITM_FINE","ITM_RATE","ITM_AMT","LBR_RATE","LBR_AMT","OTH_AMT","NET_AMT","IT_DESC","IT_CODE","MEMB_CODE","SCHM_CODE","REF_NO","DATA_TYPE"`;
      for (const [tail, sr, ac, ld, cr, dr, name, it, sign, fine, rate, cond] of days)
        await exec(
          `INSERT INTO "ROJ_MEL_DATA"(${rojCols})
           SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",A."VCH_NO",${key}||'${tail}',A."VCH_DATE",B."BOOK_SNAME",B."MAIN_BOOK",${ac},${ld},${cr},${dr},${name},${it},${sign},0,0,0,0,0,${fine},${rate},0,0,0,0,0,A."VCH_DESC",'','','','',B."DATA_TYPE"
           ${join(Number(sr))} AND ${cond} AND ${opDate}`,
        );
      // Type 03 + STR(SR_NO): a gold receive line with fine and no amount, AC_NAME from AC_MAST (Ac_Rojmel.cs:318).
      await exec(
        `INSERT INTO "ROJ_MEL_DATA"(${rojCols})
         SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",A."VCH_NO",${key}||'03'||lpad(A."SR_NO"::text,10,' '),A."VCH_DATE",B."BOOK_SNAME",B."MAIN_BOOK",A."AC_CODE",B."AC_CODE",0,0,E."AC_NAME",A."IT_TYPE",'+',A."ITM_PCS",A."ITM_GWT",A."ITM_NWT",A."ITM_TOUCH",A."ITM_WEST_PRC",A."ITM_FINE",0,0,0,0,0,0,A."ITM_REMARK",A."IT_CODE",'','','',B."DATA_TYPE"
           FROM "RATE_CUT_REC" A JOIN "BOOK_DETL" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE"
             AND B."LC_CODE"=A."LC_CODE" AND B."CO_BOOK"=A."CO_BOOK" AND B."SR_NO"=1
           LEFT JOIN "AC_MAST" E ON E.tenant_id=A.tenant_id AND E."CO_CODE"=A."CO_CODE" AND E."AC_CODE"=A."AC_CODE"
          WHERE A.tenant_id=$1 AND A."CO_BOOK"='WRT' AND B."MAIN_BOOK"='WH RTN' AND B."BOOK_INOUT"='I'
            AND A."ITM_FINE"<>0 AND A."ITM_AMT"=0 AND A."IT_TYPE"='G' AND ${opDate}`,
      );
    };
    const metalOnly = {
      lines: [{ tagNo: 'N', itemCode: '999', pcs: 1, grossWt: 4, touch: 99.5, remark: 'metal' }],
    };

    it.each([
      ['with item, labour and other', {}],
      [
        'with cash, cheque and kasar',
        { cashAmount: 10, chequeAmount: 20, bankAccount: 'BANK', chequeNo: 'C1', kasarAmount: 5 },
      ],
      ['metal only', metalOnly],
    ])(
      'a Wh Sales Return in the desktop layout %s checks clean, and the wholesale family ignores it',
      async (_l, extra) => {
        await ret(extra);
        await desktopLayout();
        expect(
          (await all('wholesale-return')).map((v) => [v.coBook, v.status, v.reason ?? '']),
        ).toEqual([['WRT', 'match', '']]);
        expect((await check('wholesale')).summary.total).toBe(0);
      },
    );

    it.each([
      ['with item, labour and other', {}],
      [
        'with cash, cheque and kasar',
        { cashAmount: 10, chequeAmount: 20, bankAccount: 'BANK', chequeNo: 'C1', kasarAmount: 5 },
      ],
      ['metal only', metalOnly],
    ])(
      'a return the web writer saved %s checks clean: it posts what Wh_Sales_Rtn_Ledr / _Rojmel post (B44)',
      async (_l, extra) => {
        await ret(extra);
        expect(
          (await all('wholesale-return')).map((v) => [v.coBook, v.status, v.reason ?? '']),
        ).toEqual([['WRT', 'match', '']]);
      },
    );

    it('a damaged desktop-layout return differs, and apply is refused', async () => {
      await ret();
      await desktopLayout();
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

    it('the repair behind the switch leaves right vouchers alone and puts damaged ones back', async () => {
      await ret();
      await desktopLayout();
      await proveAccountRepair({
        runtime,
        owner,
        scope,
        family: 'wholesale-return',
        damage: async () => {
          await exec(
            `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0
               AND "VCH_NO"=(SELECT min("VCH_NO") FROM "AC_DATA" WHERE tenant_id=$1)`,
          );
          await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
        },
      });
    });

    it('a settled fine, money cut or fine rate on a return follows the desktop legs (01/03, 02)', async () => {
      // Leg 03 (and 12) sit inside `if (MsTradFine == "Y")` (Ac_Ledr.cs:786, :810): a trading-fine company.
      await exec(`UPDATE "CO_SET" SET "TRAD_FINE"='Y' WHERE tenant_id=$1`);
      await ret();
      await exec(
        `UPDATE "RATE_CUT_DATA" SET "CR_FINE"=0.5,"DR_FINE"=0.25,"FINE_RATE"=6500,"DR_AMT"=100,"CR_AMT"=40 WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`,
      );
      await desktopLayout();
      // Leg 03 (CR_FINE <> 0, Ac_Ledr.cs:788, TRAD_FINE = 'Y') is not in the translated set above: add it as the
      // desktop writes it.
      await exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_TYPE","VCH_NO","VCH_DATE","LEDR_KEY","BOOK_NAME","BILL_NO","BILL_DATE","CHQ_NO","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","IT_DESC","ENTRY_TIME","HD_VCH_NO","CLR_DATE","DATA_TYPE","DATA_TRFR","MAIN_USER","FINE_RATE","PARTY_AC_CODE","LDR_NAME")
         SELECT A.tenant_id,A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",B."BOOK_SNAME",A."VCH_NO",A."VCH_DATE",A."CO_CODE"||A."LC_CODE"||A."CO_YEAR"||A."CO_BOOK"||A."VCH_NO"||'03',B."MAIN_BOOK",A."BILL_NO",NULL,'',B."AC_CODE",A."AC_CODE",0,0,A."IT_TYPE",'+',A."CR_FINE",'',A."VCH_TIME",A."HD_VCH_NO",NULL,B."DATA_TYPE",'N',A."MAIN_USER",0,'',''
           FROM "RATE_CUT_DATA" A JOIN "BOOK_DETL" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE" AND B."LC_CODE"=A."LC_CODE" AND B."CO_BOOK"=A."CO_BOOK" AND B."SR_NO"=1
          WHERE A.tenant_id=$1 AND A."CO_BOOK"='WRT'`,
      );
      expect((await all('wholesale-return')).map((v) => [v.status, v.reason ?? ''])).toEqual([
        ['match', ''],
      ]);
    });

    it('a return with SL_TAX_AMT (one-sided on the desktop) is unverified', async () => {
      await ret();
      await exec(
        `UPDATE "RATE_CUT_DATA" SET "SL_TAX_AMT"=3 WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`,
      );
      const [v] = (await check('wholesale-return')).vouchers;
      expect([v?.status, v?.reason]).toEqual(['unverified', expect.stringContaining('SL_TAX_AMT')]);
    });

    it('a return dated before the opening date keeps its ledger but gets no day book (Ac_Rojmel.cs:312-335)', async () => {
      await ret();
      await desktopLayout();
      await exec(`UPDATE "YEAR_MAST" SET "OP_DATE"='2024-07-01' WHERE tenant_id=$1`);
      // The stored day book is now what the desktop rebuild would not write.
      const [v] = (await check('wholesale-return')).vouchers;
      // The desktop's rebuild would drop the day book; the web leaves the voucher alone.
      expect([v?.status, v?.reason]).toEqual([
        'unverified',
        expect.stringContaining('dated before the year opens'),
      ]);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      expect((await all('wholesale-return')).map((v) => v.status)).toEqual(['match']);
    });

    it('a slot whose BOOK_DETL row is not WH RTN / I posts no legs, as the desktop join', async () => {
      await ret();
      await desktopLayout();
      await exec(
        `UPDATE "BOOK_DETL" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"='WRT' AND "SR_NO"=4`,
      );
      const [v] = (await check('wholesale-return')).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables.find((t) => t.table === 'AC_DATA')?.onlyStored.length).toBeGreaterThan(0);
    });

    it('a desktop-layout return in a book retired afterwards still checks', async () => {
      await ret();
      await desktopLayout();
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`);
      expect((await all('wholesale-return')).map((v) => v.status)).toEqual(['match']);
    });

    // ---- Wholesale: book direction and opening date ---------------------------------------------------
    it('a wholesale book whose direction is not O is unverified (every Wh_Sales_Ledr insert needs O)', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(`UPDATE "BOOK_DATA" SET "BOOK_INOUT"='I' WHERE tenant_id=$1 AND "CO_BOOK"='034'`);
      const [v] = (await check('wholesale')).vouchers;
      expect([v?.status, v?.reason]).toEqual(['unverified', expect.stringContaining('direction')]);
    });

    it('a wholesale voucher dated before the opening date keeps its day book (Ac_Rojmel.cs:221-311 select none)', async () => {
      await postWholesaleSale(runtime, { ...base('034'), lines: [loose] } as any);
      await exec(`UPDATE "YEAR_MAST" SET "OP_DATE"='2024-07-01' WHERE tenant_id=$1`);
      const [v] = (await check('wholesale')).vouchers;
      // The desktop's rebuild would drop the day book; the web leaves the voucher alone.
      expect([v?.status, v?.reason]).toEqual([
        'unverified',
        expect.stringContaining('dated before the year opens'),
      ]);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      expect((await all('wholesale')).map((v) => v.status)).toEqual(['match']);
    });
  });
}
