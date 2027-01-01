import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSale } from '../../src/modules/sales/sales.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { previewRepair } from '../../src/modules/utilities/dataRepair.js';
import {
  applyAccountRefresh,
  REFRESH_OPERATOR as OPERATOR,
  undoAccountRefresh,
} from './accountRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/** Synthetic writer -> stored-row check. Apply is enabled for sales after the 28 Nov real-year replay (G46). */
export function salesRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Sales account preview ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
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
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
      // X01 (WP-X1): the shared save guards read the year's dates; every desktop session has its YEAR_MAST row.
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        scope.coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SL_TDS_TAX","SALES_WITH_HMTAX","TOT_AMT_ROF") VALUES ($1,'01','N','Y',0)`,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
         VALUES ($1,'01','01','CUST','Synthetic Customer','L'),($1,'01','01','00045','Counter Cash','L'),
                -- The cheque and card accounts: the totals grid takes only AC_MAST codes (B228, TR_SALE.cs:18618-18650).
                ($1,'01','01','BANKAC','Synthetic Bank','L'),($1,'01','01','CARDAC','Synthetic Card','L'),
                -- So does the UPI grid (:6914-6963).
                ($1,'01','01','UPIA','Synthetic UPI A','L'),($1,'01','01','UPIB','Synthetic UPI B','L'),
                -- The company's own hallmark income account (C13; Ac_Ledr.cs:107).
                ($1,'01','01','HMCHRG','Hallmark Charges','L')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","SALE_AC","PURC_AC")
         VALUES ($1,'01','G01','SALEAC',NULL),($1,'01','G02','OTHSALE',NULL),($1,'01','G03',NULL,'OGPURC')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
         VALUES ($1,'01','G','Gold','G','G01'),($1,'01','O','Other','O','G02'),($1,'01','OG','Old Gold','G','G03')`,
      );
      // TX: a tax-invoice book; ES: an estimate book that posts the item side per line (ITM_TYPE 'A').
      for (const [code, type, itm] of [
        ['TX', 'T', 'G'],
        ['ES', 'M', 'A'],
      ]) {
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
           VALUES ($1,'01','01',$2,$3,$4,'SALES','O','Y','SL_DATA',$5,$6)`,
          code,
          code,
          code,
          type,
          itm,
        );
        for (const [i, ac] of ['CTRL', 'CASH', 'KASAR', 'ADVANCE', 'DISCAC'].entries())
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01',$2,$3,$4,'SALES','O')`,
            code,
            i + 1,
            ac,
          );
      }
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
         VALUES ($1,'01','10',0,'GST',3,'GSTLED'),($1,'01','10',1,'SGST',1.5,'GSTLED'),($1,'01','10',2,'CGST',1.5,'GSTLED'),
                ($1,'01','10',3,'IGST',3,'GSTLED'),($1,'01','T1',0,'TCS',1,'TCSLED'),($1,'01','D1',0,'TDS',1,'TDSLED')`,
      );
      await exec(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
      );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const line = {
      itCode: 'G',
      pcs: 1,
      grossWt: 2,
      netWt: 2,
      touch: 90,
      rate: 5000,
      labourType: 'per_gram',
      labourRate: 100,
      otherAmount: 50,
    };
    const save = async (overrides: Record<string, any> = {}, lines: any[] = [line]) => {
      const saved = await createSale(
        runtime,
        {
          scope: { ...scope, coBook: 'TX' },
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
    const check = () => accountCheck(runtime, 'sales', scope, { limit: 100 });
    const apply = (operation: string, previewHash: string) =>
      applyAccountRefresh(runtime, owner, scope, operation, previewHash);
    const first = async () =>
      (await check()).vouchers[0] ??
      (await accountCheck(runtime, 'sales', scope, { status: 'match' })).vouchers[0]!;
    const snapshot = () =>
      query(
        `SELECT * FROM (SELECT 'SL_DATA' t,to_jsonb(t) r FROM "SL_DATA" t WHERE tenant_id=$1 UNION ALL SELECT 'SL_DETL',to_jsonb(t) FROM "SL_DETL" t WHERE tenant_id=$1 UNION ALL SELECT 'MAIN_STOCK',to_jsonb(t) FROM "MAIN_STOCK" t WHERE tenant_id=$1 UNION ALL SELECT 'BILL_OS_DATA',to_jsonb(t) FROM "BILL_OS_DATA" t WHERE tenant_id=$1) q ORDER BY t,r::text`,
      );
    it.each([
      ['ordinary', {}],
      ['estimate line path', { scope: { ...scope, coBook: 'ES' } }],
      ['cash', { cashAmt: 200 }],
      ['cheque', { chequeAmt: 700, bankAc: 'BANKAC', chequeNo: '111' }],
      ['card', { cardAmt: 500, cardAc: 'CARDAC' }],
      [
        'UPI rows',
        {
          upiRows: [
            { acCode: 'UPIA', amount: 100 },
            { acCode: 'UPIB', amount: 200 },
          ],
        },
      ],
      ['kasar with points', { kasarAmount: 5, pointValue: 7 }],
      ['discount', { discountAmount: 100 }],
      ['TCS', { tcsCode: 'T1', tcsAmount: 12 }],
      ['hallmark', { hallmarkAmount: 100, hmTaxPct: 3 }],
      ['positive round-off', { roundOffAmount: 0.2 }],
      ['negative round-off', { roundOffAmount: -0.8 }],
      [
        'old gold',
        { oldGold: [{ metal: 'G', itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 }] },
      ],
      ['cash paid back', { cashAmt: 200, cashPaid: 40 }],
      ['unfixed', { rateUnfix: true }],
    ])('writer %s checks clean', async (_label, overrides) => {
      await save(overrides as any);
      const before = await snapshot();
      const v = await first();
      expect(v.reason ?? '').toBe('');
      expect(v.status).toBe('match');
      expect(await snapshot()).toEqual(before);
    });
    it('checks a TDS sale', async () => {
      await exec(`UPDATE "CO_SET_NEW" SET "SL_TDS_TAX"='Y' WHERE tenant_id=$1`);
      await save({ tdsCode: 'D1', tdsPct: 1, discountAmount: 37.5 });
      expect((await first()).status).toBe('match');
    });
    it('checks interstate and multi-line, mixed-group sales', async () => {
      await exec(`UPDATE "AC_MAST" SET "AC_GST_TYPE"='I' WHERE tenant_id=$1 AND "AC_CODE"='CUST'`);
      await save({ interState: true });
      await save({ scope: { ...scope, coBook: 'ES' }, interState: true }, [
        line,
        { itCode: 'O', pcs: 1, grossWt: 0, netWt: 0, otherAmount: 300 },
      ]);
      expect((await check()).summary.match).toBe(2);
    });
    it('leaves a WALKIN bill of an older web build alone: its cash paid has a pair 00045 never gets (C13)', async () => {
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
         VALUES ($1,'01','01','WALKIN','Walk In','L')`,
      );
      // The older build posted it as a named party's bill: the same rows under another party, renamed.
      await save({ cashAmt: 200, cashPaid: 40 });
      for (const [table, column] of [
        ['SL_DATA', 'AC_CODE'],
        ['SL_DETL', 'AC_CODE'],
        ['AC_DATA', 'AC_CODE'],
        ['AC_DATA', 'LD_CODE'],
      ])
        await exec(
          `UPDATE "${table}" SET "${column}"='WALKIN' WHERE tenant_id=$1 AND btrim("${column}"::text)='CUST'`,
        );
      expect((await first()).reason).toContain('open the bill and save it');
    });
    it('checks a counter-cash sale', async () => {
      await save({ acCode: '00045', acName: 'Counter Cash', cashAmt: 11000 });
      expect((await first()).status).toBe('match');
    });
    it.each(['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])(
      'detects damaged %s without changing source rows',
      async (table) => {
        await save();
        const before = await snapshot();
        await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
        expect((await first()).status).toBe('differs');
        expect(await snapshot()).toEqual(before);
      },
    );
    it('repairs a changed amount through apply, now that sales is verified (G46, D10)', async () => {
      await save();
      const postings = () =>
        query(
          `SELECT t, r FROM (SELECT 'AC_DATA' t, to_jsonb(a) - 'row_id' r FROM "AC_DATA" a WHERE tenant_id=$1
             UNION ALL SELECT 'ROJ_MEL_DATA', to_jsonb(m) - 'row_id' FROM "ROJ_MEL_DATA" m WHERE tenant_id=$1
             UNION ALL SELECT 'TAX_DATA', to_jsonb(x) - 'row_id' FROM "TAX_DATA" x WHERE tenant_id=$1) q
            ORDER BY t, r::text`,
        );
      const writer = await postings();
      const sources = await snapshot();
      const damaged = await exec(
        `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`,
      );
      expect(damaged).toBeGreaterThan(0);
      expect((await first()).status).toBe('differs');
      expect(ACCOUNT_REFRESH_VERIFIED.has('sales')).toBe(true);
      const p = await previewRepair(runtime, 'data-refresh-account-sales', scope, OPERATOR);
      expect(p.diffs).toEqual([{ table: 'AC_DATA', insert: 0, update: damaged, delete: 0 }]);
      await apply('data-refresh-account-sales', p.previewHash);
      expect(await postings()).toEqual(writer);
      expect(await snapshot()).toEqual(sources);
      expect((await check()).summary).toMatchObject({ match: 1, differs: 0, total: 1 });
    });
    it('takes the two empty register rows off a tax-free bill of an older version (B432)', async () => {
      await save({ taxRatePct: 0, taxCode: '' });
      expect((await first()).status).toBe('match');
      await exec(
        `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAX_TYPE","TAX_AMT")
         SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO",n,'',0
           FROM "SL_DATA", generate_series(1,2) n WHERE tenant_id=$1`,
      );
      expect((await first()).status).toBe('differs');
      const p = await previewRepair(runtime, 'data-refresh-account-sales', scope, OPERATOR);
      expect(p.diffs).toEqual([{ table: 'TAX_DATA', insert: 0, update: 0, delete: 2 }]);
      await apply('data-refresh-account-sales', p.previewHash);
      expect(await query(`SELECT 1 FROM "TAX_DATA" WHERE tenant_id=$1`)).toEqual([]);
      expect((await first()).status).toBe('match');
    });
    const OP = 'data-refresh-account-sales';
    const allPostings = () =>
      query(
        `SELECT t, r FROM (SELECT 'AC_DATA' t, to_jsonb(a) - 'row_id' r FROM "AC_DATA" a WHERE tenant_id=$1
           UNION ALL SELECT 'ROJ_MEL_DATA', to_jsonb(m) - 'row_id' FROM "ROJ_MEL_DATA" m WHERE tenant_id=$1
           UNION ALL SELECT 'TAX_DATA', to_jsonb(x) - 'row_id' FROM "TAX_DATA" x WHERE tenant_id=$1
           UNION ALL SELECT 'BANK_RECONCILE', to_jsonb(b) - 'row_id' FROM "BANK_RECONCILE" b WHERE tenant_id=$1) q
          ORDER BY t, r::text`,
      );
    const ledger = () =>
      query(
        `SELECT "LEDR_KEY" k, btrim("AC_CODE") ac, "DR_AMT"::float dr, "CR_AMT"::float cr, "CLR_DATE"::text clr
           FROM "AC_DATA" WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
      );
    /**
     * The 2024-25 desktop build's leg numbering (saleLedger.ts; replay of 28 Nov: revenue 03, tax 04, bank 09/10):
     * rename the writer's revenue 08, tax 09 and cheque 15/16 legs, through a marker so no key collides on the way.
     */
    const toOlderKeys = async () => {
      await exec(
        `UPDATE "AC_DATA" SET "LEDR_KEY"=left("LEDR_KEY",length("LEDR_KEY")-2)||CASE right("LEDR_KEY",2)
           WHEN '08' THEN '03' WHEN '09' THEN '04' WHEN '15' THEN '09' WHEN '16' THEN '10' ELSE right("LEDR_KEY",2) END||'#'
          WHERE tenant_id=$1`,
      );
      await exec(
        `UPDATE "AC_DATA" SET "LEDR_KEY"=rtrim("LEDR_KEY",'#') WHERE tenant_id=$1 AND "LEDR_KEY" LIKE '%#'`,
      );
    };
    /** Legs under numbers no build of the desktop used: a damaged voucher, whose clearing must follow its legs. */
    const toUnknownKeys = async () => {
      await exec(
        `UPDATE "AC_DATA" SET "LEDR_KEY"=left("LEDR_KEY",length("LEDR_KEY")-2)||CASE right("LEDR_KEY",2)
           WHEN '08' THEN '48' WHEN '09' THEN '49' WHEN '15' THEN '45' WHEN '16' THEN '46' ELSE right("LEDR_KEY",2) END
          WHERE tenant_id=$1`,
      );
    };
    const clearBankLeg = async (date: string) => {
      const [leg] = await query(
        `SELECT "LEDR_KEY" k FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"='BANKAC' AND "DR_AMT">0`,
      );
      await exec(
        `UPDATE "AC_DATA" SET "CLR_DATE"=$2::date WHERE tenant_id=$1 AND "LEDR_KEY"=$3`,
        date,
        leg.k,
      );
      await exec(
        `INSERT INTO "BANK_RECONCILE"(tenant_id,"CO_CODE","LC_CODE","LEDR_KEY","CLR_DATE") VALUES ($1,'01','01',$2,$3::date)`,
        leg.k,
        date,
      );
      return String(leg.k);
    };
    it('refuses a year whose sales have the older leg numbering, and still lists the differences (B269)', async () => {
      const older = await save({ chequeAmt: 700, bankAc: 'BANKAC', chequeNo: '111' });
      await toOlderKeys();
      // One older sale is enough, whatever the program saved after it.
      const current = await save({ cashAmt: 200 });
      const before = await allPostings();
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      expect(p).toMatchObject({ applyAvailable: false, refused: true, clean: false });
      expect(p.blockedReason).toMatch(
        /^Not applied: an older version of the desktop program wrote this year's sales .*\(2 lines\)/,
      );
      expect(p.samples).toEqual([expect.stringContaining(`TX/${older}: differs`)]);
      expect((await check()).vouchers.map((v) => [v.vchNo, v.status])).toEqual([
        [older, 'differs'],
      ]);
      // The server refuses the reviewed hash itself, not only the screen's button.
      await expect(apply(OP, p.previewHash)).rejects.toMatchObject({
        code: 'refused-for-this-data',
        message: p.blockedReason,
      });
      expect(await allPostings()).toEqual(before);
      expect(
        await query(
          `SELECT 1 FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2 AND state='applied'`,
          OP,
        ),
      ).toEqual([]);
      expect(current).not.toBe(older);
    });
    it('refuses the older numbering of a book that posts the goods per line (STR(SR_NO)+02)', async () => {
      await save({ scope: { ...scope, coBook: 'ES' } });
      expect(
        await exec(
          `UPDATE "AC_DATA" SET "LEDR_KEY"=left("LEDR_KEY",length("LEDR_KEY")-2)||'02' WHERE tenant_id=$1 AND "LEDR_KEY" ~ ' [0-9]+07$'`,
        ),
      ).toBe(1);
      expect((await previewRepair(runtime, OP, scope, OPERATOR)).refused).toBe(true);
    });
    it('never refuses a year the current source numbered, damaged or not', async () => {
      await save({
        chequeAmt: 700,
        bankAc: 'BANKAC',
        chequeNo: '111',
        cardAmt: 500,
        cardAc: 'CARDAC',
        cashAmt: 200,
        kasarAmount: 5,
        discountAmount: 100,
        hallmarkAmount: 100,
        hmTaxPct: 3,
        roundOffAmount: 0.2,
        upiRows: [
          { acCode: 'UPIA', amount: 100 },
          { acCode: 'UPIB', amount: 200 },
        ],
        oldGold: [
          { metal: 'G', itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 },
          { metal: 'G', itCode: 'OG', netWt: 0.1, touch: 100, rate: 6000, amount: 600 },
        ],
      });
      await save({ scope: { ...scope, coBook: 'ES' }, cashAmt: 200, cashPaid: 40 }, [line, line]);
      expect(await previewRepair(runtime, OP, scope, OPERATOR)).toMatchObject({
        applyAvailable: true,
        refused: false,
        clean: true,
      });
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      expect(p).toMatchObject({ applyAvailable: true, refused: false, clean: false });
      await apply(OP, p.previewHash);
      expect((await check()).summary).toMatchObject({ match: 2, differs: 0, total: 2 });
    });
    it('re-keys a sale with wrong leg numbers and keeps its cleared and reconciled bank leg', async () => {
      await save({ chequeAmt: 700, bankAc: 'BANKAC', chequeNo: '111' });
      const writerLedger = await ledger();
      const writerKeys = writerLedger.map((l) => l.k);
      const newBankKey = writerLedger.find((l) => l.ac === 'BANKAC' && l.dr > 0)!.k;
      expect(newBankKey.endsWith('16')).toBe(true);
      const others = (await allPostings()).filter(
        (p) => p.t !== 'AC_DATA' && p.t !== 'BANK_RECONCILE',
      );
      await toUnknownKeys();
      const cleared = `${y}-07-01`;
      const oldBankKey = await clearBankLeg(cleared);
      expect(oldBankKey.endsWith('46')).toBe(true);
      const v = await first();
      expect(v.status).toBe('differs');
      expect(v.warnings ?? []).toEqual([]);
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      await apply(OP, p.previewHash);
      const after = await ledger();
      expect(after.map((l) => l.k)).toEqual(writerKeys);
      expect(after.filter((l) => l.clr).map((l) => [l.k, l.clr])).toEqual([[newBankKey, cleared]]);
      expect(after.map(({ clr: _c, ...l }) => l)).toEqual(
        writerLedger.map(({ clr: _c, ...l }) => l),
      );
      expect(
        await query(
          `SELECT "LEDR_KEY" k, "CLR_DATE"::text d FROM "BANK_RECONCILE" WHERE tenant_id=$1`,
        ),
      ).toEqual([{ k: newBankKey, d: cleared }]);
      expect(
        (await allPostings()).filter((x) => x.t !== 'AC_DATA' && x.t !== 'BANK_RECONCILE'),
      ).toEqual(others);
      // The run record keeps the cleared legs as they were, for an undo.
      const [run] = await query(
        `SELECT before_rows FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2 AND state='applied'`,
        OP,
      );
      expect(run.before_rows[0].clearing).toMatchObject([
        { key: oldBankKey, clr: cleared, reconciled: true },
      ]);
      expect((await check()).summary).toMatchObject({ match: 1, differs: 0, total: 1 });
      // Undo puts the wrong keys back, with the clearing date and the BANK_RECONCILE row on the old bank leg.
      const [applied] = await query(
        `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2 AND state='applied'`,
        OP,
      );
      await undoAccountRefresh(runtime, owner, scope, OP, applied.id);
      expect((await ledger()).filter((l) => l.clr).map((l) => [l.k, l.clr])).toEqual([
        [oldBankKey, cleared],
      ]);
      expect(
        await query(
          `SELECT "LEDR_KEY" k, "CLR_DATE"::text d FROM "BANK_RECONCILE" WHERE tenant_id=$1`,
        ),
      ).toEqual([{ k: oldBankKey, d: cleared }]);
    });
    it('a re-keyed cleared bank leg with no successor is unverified and never repaired', async () => {
      await save({ chequeAmt: 700, bankAc: 'BANKAC', chequeNo: '111' });
      await toUnknownKeys();
      const key = await clearBankLeg(`${y}-07-01`);
      // The bank leg's amount no longer matches any leg the sale posts.
      await exec(
        `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "LEDR_KEY"=$2`,
        key,
      );
      const before = await allPostings();
      const v = await first();
      expect(v.status).toBe('unverified');
      expect(v.reason).toContain('cleared or reconciled bank leg');
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      expect(p.diffs).toEqual([]);
      await apply(OP, p.previewHash);
      expect(await allPostings()).toEqual(before);
    });
    it('rolls every voucher back when the apply fails on the second voucher', async () => {
      const v1 = await save();
      const v2 = await save({ cashAmt: 200 });
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      // The second voucher's first leg moves to another book: its key stays taken, so re-inserting it fails.
      const [moved] = await query(
        `SELECT "LEDR_KEY" k FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "LEDR_KEY" LIMIT 1`,
        v2,
      );
      await exec(
        `UPDATE "AC_DATA" SET "CO_BOOK"='ZZZ' WHERE tenant_id=$1 AND "LEDR_KEY"=$2`,
        moved.k,
      );
      const before = await allPostings();
      const c = await check();
      expect(c.vouchers.map((x) => [x.vchNo, x.status])).toEqual([
        [v1, 'differs'],
        [v2, 'differs'],
      ]);
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      await expect(apply(OP, p.previewHash)).rejects.toThrow();
      expect(await allPostings()).toEqual(before);
    });
    it('refuses a stale preview: a voucher changed after the review is not overwritten', async () => {
      await save();
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      const before = await allPostings();
      await expect(apply(OP, p.previewHash)).rejects.toMatchObject({ code: 'stale-preview' });
      expect(await allPostings()).toEqual(before);
    });
    it('never checks or touches the system books 000 and 888', async () => {
      for (const code of ['000', '888'])
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
           VALUES ($1,'01','01',$2::text,$2::text,$2::text,'SALES','O','Y','SL_DATA','T')`,
          code,
        );
      for (const code of ['000', '888']) {
        await exec(
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE") VALUES ($1,'01','01',$2,$3,'00001',$4::date,'CUST')`,
          scope.coYear,
          code,
          `${y}-06-10`,
        );
        await exec(
          `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","LEDR_KEY","AC_CODE","DR_AMT","CR_AMT") VALUES ($1,'01','01',$2,$3,'00002',$4,'CUST',5,0)`,
          scope.coYear,
          code,
          `0101${scope.coYear}${code}0000201`,
        );
      }
      await save();
      const before = await allPostings();
      expect((await check()).summary).toMatchObject({ match: 1, orphan: 0, total: 1 });
      const p = await previewRepair(runtime, OP, scope, OPERATOR);
      await apply(OP, p.previewHash);
      expect(await allPostings()).toEqual(before);
    });
    it('treats a NULL RATE_UNFIX as N, as Sales_Ledr sets it first (Ac_Ledr.cs:63)', async () => {
      await save();
      await exec(`UPDATE "SL_DATA" SET "RATE_UNFIX"=NULL WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    const mutations: Array<[string, string, string]> = [
      [
        'tax component drift',
        `UPDATE "TAX_MAST" SET "TAX_PRC"=5 WHERE tenant_id=$1 AND "SR_NO"=0`,
        'configuration drift',
      ],
      [
        'customer GST type drift',
        `UPDATE "AC_MAST" SET "AC_GST_TYPE"='I' WHERE tenant_id=$1`,
        'configuration drift',
      ],
      [
        'card adjustment drift',
        `UPDATE "SL_DATA" SET "CARD_ADJ"='Y' WHERE tenant_id=$1`,
        'card commission',
      ],
      ['credit note', `UPDATE "SL_DATA" SET "CRNT_ADJ_AMT"=10 WHERE tenant_id=$1`, 'credit-note'],
      ['UPI disagreement', `UPDATE "SL_DATA" SET "UPI_AMT"=10 WHERE tenant_id=$1`, 'UPI'],
      ['gapped serial', `UPDATE "SL_DETL" SET "SR_NO"=2 WHERE tenant_id=$1`, 'serials'],
      ['missing item', `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1`, 'item'],
      ['tax split', `UPDATE "SL_DATA" SET "CGST_TAX"=99 WHERE tenant_id=$1`, 'tax splits'],
      ['header net', `UPDATE "SL_DATA" SET "NET_AMT"="NET_AMT"+1 WHERE tenant_id=$1`, 'header net'],
      ['bill total', `UPDATE "SL_DATA" SET "TOT_AMT"="TOT_AMT"+5 WHERE tenant_id=$1`, 'bill total'],
    ];
    it.each(mutations)('%s is unverified and not a repair target', async (_name, sql, reason) => {
      await save();
      await exec(sql);
      const before = await snapshot();
      const c = await check();
      expect(c.vouchers[0]?.status).toBe('unverified');
      expect(c.vouchers[0]?.reason).toContain(reason);
      expect(
        (await previewRepair(runtime, 'data-refresh-account-sales', scope, 'test')).diffs,
      ).toEqual([]);
      expect(await snapshot()).toEqual(before);
    });
    it('an unfixed sale writes the day-book rate SL_DETL stores, 0 (Ac_Rojmel.cs Sales_Rojmel A.ITM_RATE)', async () => {
      await save({ rateUnfix: true });
      const rates = await query(
        `SELECT "ITM_RATE"::float r FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "IT_CODE"='G'`,
      );
      expect(rates.map((x) => x.r)).toEqual([0]);
    });
    it('still checks a sale in a book retired afterwards (CUR_USE N), as Sales_Ledr does', async () => {
      await save();
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1`);
      expect((await first()).status).toBe('match');
    });
    it('old gold whose group has no purchase account is unverified', async () => {
      await save({
        oldGold: [{ metal: 'G', itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 }],
      });
      await exec(`UPDATE "GROUP_MAST" SET "PURC_AC"=NULL WHERE tenant_id=$1`);
      expect((await first()).reason).toContain('old metal');
    });
    it('retains stored wall-clock date on a non-UTC server', async () => {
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
