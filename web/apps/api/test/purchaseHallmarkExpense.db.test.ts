import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import {
  createPurchase,
  deletePurchase,
  editPurchase,
  getPurchase,
} from '../src/modules/purchase/purchase.js';
import { accountCheck } from '../src/modules/utilities/accountRefresh.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G48 (MS_UPDATE.cs:19646): a purchase's hallmark charge is debited to the hallmark EXPENSE account, as the desktop's
 * Purc_Ledr does: `'00096',A.AC_CODE,0,HM_AMT` (Ac_Ledr.cs:440, Dr 00096 HALLMARK EXP A/C against the supplier), with the
 * hallmark tax on the tax account of HM_TAX_CODE (:442, Dr D.TAX_AC HM_TAX_AMT). The web's code of 00096 is HMEXP
 * (seedCompany.ts SYSTEM_ACCOUNTS, dataImportLite.ts INSTALLER_ACCOUNTS); the web used to debit HMCHRG, the hallmark
 * INCOME account 00097 that only the sale credits (Ac_Ledr.cs:107).
 *
 * The account itself is created as the desktop's Old Field statement creates it (MS_UPDATE.cs:19646: 'HALLMARK EXP A/C',
 * AC_SHORT '', AC_GR '46', AC_MAIN_GR '6', AC_TYPE 'A', DATA_TRFR 'N', VISIT_TRAN 'AC', APP_TRFR 'N'), by provisioning
 * and, for a company provisioned before, by migration 20261220100000_hallmark_exp_account.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PROV = 'hm-exp-provision';
const PURC = 'hm-exp-purchase';
const DESKTOP_COLUMNS = {
  AC_NAME: 'HALLMARK EXP A/C',
  AC_SHORT: '',
  AC_GR: '46',
  AC_MAIN_GR: '6',
  AC_TYPE: 'A',
  DATA_TRFR: 'N',
  VISIT_TRAN: 'AC',
  APP_TRFR: 'N',
};
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261220100000_hallmark_exp_account/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const migrationInsert = (() => {
  const body = migration
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
  const start = body.indexOf('INSERT INTO "AC_MAST"');
  return body.slice(start, body.indexOf(';', start));
})();

(enabled ? describe : describe.skip)('G48 hallmark expense account 00096 (HMEXP)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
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
  const hmExpRows = (tenant: string, co: string) =>
    query(
      tenant,
      `SELECT "LC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR"
         FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"='HMEXP'`,
      co,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(PROV);
    await wipe(PURC);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(PROV);
      await wipe(PURC);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  describe('the account', () => {
    it('provisioning creates HMEXP with the columns of MS_UPDATE.cs:19646, once', async () => {
      await seedCompany(runtime, PROV, '81');
      expect(await hmExpRows(PROV, '81')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
      // Provisioning again adds nothing (insert-if-absent).
      await seedCompany(runtime, PROV, '81');
      expect(await hmExpRows(PROV, '81')).toHaveLength(1);
    });

    it('the migration adds HMEXP to a company provisioned before, once, and leaves others alone', async () => {
      await seedCompany(runtime, PROV, '82');
      await seedCompany(runtime, PROV, '83');
      // '82' was provisioned before G48: no HMEXP. '83' already has one the operator renamed: left as it is.
      await exec(
        PROV,
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='82' AND "AC_CODE"='HMEXP'`,
      );
      await exec(
        PROV,
        `UPDATE "AC_MAST" SET "AC_NAME"='HM EXPENSE (RENAMED)' WHERE tenant_id=$1 AND "CO_CODE"='83' AND "AC_CODE"='HMEXP'`,
      );
      const run = () =>
        withTenant(runtime, PROV, (tx: any) =>
          tx.$executeRawUnsafe(migrationInsert),
        ) as Promise<number>;
      expect(Number(await run())).toBe(1);
      expect(await hmExpRows(PROV, '82')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
      expect((await hmExpRows(PROV, '83')).map((r) => r.AC_NAME)).toEqual(['HM EXPENSE (RENAMED)']);
      expect(Number(await run())).toBe(0);
      // Run by a migration role that sees every tenant (FORCE ROW LEVEL SECURITY).
      expect(migration).toContain('rolsuper OR rolbypassrls');
      expect(migration).toContain('SET LOCAL row_security=off;');
    });
  });

  describe('purchase posting', () => {
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const scope = { tenantId: PURC, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
    const voucherScope = { ...scope, coBook: 'PUR' };
    const input = (hmAmount: number, rateUnfix = false) =>
      ({
        scope: voucherScope,
        rateUnfix,
        acCode: 'SUP',
        vchDate: `${y}-06-10`,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        hmAmount,
        hmTaxPct: 3,
      }) as any;
    const lines = [{ itCode: 'G', pcs: 1, netWt: 1, touch: 100, metalAmount: 1000 }] as any;
    const ledger = (vchNo: string) =>
      query(
        PURC,
        `SELECT "AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2 ORDER BY row_id`,
        vchNo,
      );
    /** The hallmark legs: Dr the charge and Dr its tax against the supplier, Cr the supplier their sum. */
    const hallmarkLegs = (rows: any[]) =>
      rows.filter((r) => ['HMEXP', 'HMCHRG'].includes(r.ac) || ['HMEXP', 'HMCHRG'].includes(r.ld));
    const balanced = (rows: any[]) => {
      const dr = rows.reduce((t, r) => t + r.dr, 0);
      const cr = rows.reduce((t, r) => t + r.cr, 0);
      return Math.round(dr * 100) === Math.round(cr * 100);
    };

    beforeEach(async () => {
      await wipe(PURC);
      await exec(
        PURC,
        `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","PURC_WITH_LBR") VALUES ($1,'01','Y')`,
      );
      await exec(
        PURC,
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        scope.coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      // PURC_WITH_HMTAX 'Y': the hallmark charge carries its own GST (Ac_Ledr.cs:442).
      await exec(
        PURC,
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PR_TDS_TAX","PURC_WITH_HMTAX","TOT_AMT_ROF") VALUES ($1,'01','N','Y',0)`,
      );
      await exec(
        PURC,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,'01','01','SUP','Synthetic Supplier','L'),($1,'01','01','HMEXP','HALLMARK EXP A/C',NULL)`,
      );
      await exec(
        PURC,
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","PURC_AC") VALUES ($1,'01','G01','PURAC')`,
      );
      await exec(
        PURC,
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','G','Gold','G','G01')`,
      );
      await exec(
        PURC,
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE","BOOK_TYPE") VALUES ($1,'01','01','PUR','PURCHASE','PUR','PURCHASE','I','Y','PR_DATA','A','T')`,
      );
      for (const [i, ac] of ['CTRL', 'CASH', 'ROUND', 'LABOUR', 'DISCOUNT'].entries())
        await exec(
          PURC,
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01','PUR',$2,$3,'PURCHASE','I')`,
          i + 1,
          ac,
        );
      await exec(
        PURC,
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC") VALUES ($1,'01','10',0,'N',3,'GST'),($1,'01','10',1,'SGST',1.5,'SGST'),($1,'01','10',2,'CGST',1.5,'CGST'),($1,'01','10',3,'IGST',3,'IGST')`,
      );
      await exec(
        PURC,
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
      );
    });

    it('create: Dr HMEXP 100 and Dr GST 3 against the supplier, Cr supplier 103; nothing on HMCHRG', async () => {
      const saved = await createPurchase(runtime, input(100), lines);
      const vchNo = String(saved.vchNo).padStart(5, '0');
      const rows = await ledger(vchNo);
      // Ac_Ledr.cs:440 Dr '00096' HM_AMT 100; :442 Dr TAX_AC HM_TAX_AMT = 100 x 3% = 3. The supplier is credited the
      // 103 inside leg 01's TOT_AMT + DISC_AMT (:377, B255): no separate party credit names HMEXP.
      expect(hallmarkLegs(rows)).toEqual([{ ac: 'HMEXP', ld: 'SUP', dr: 100, cr: 0 }]);
      expect(rows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 3, cr: 0 });
      // Leg 01: 1000 metal + 30 GST + 100 hallmark + 3 hallmark GST = TOT_AMT 1133, against slot 1 (:377).
      expect(rows).toContainEqual({ ac: 'SUP', ld: 'CTRL', dr: 0, cr: 1133 });
      expect(rows.filter((r) => r.ac === 'SUP' && r.cr > 0)).toHaveLength(1);
      expect(rows.some((r) => r.ac === 'HMCHRG' || r.ld === 'HMCHRG')).toBe(false);
      expect(balanced(rows)).toBe(true);
    });

    it('edit: the hallmark legs move with the new charge, still on HMEXP; delete removes them', async () => {
      const saved = await createPurchase(runtime, input(100), lines);
      const vchNo = String(saved.vchNo).padStart(5, '0');
      const version = async () => String((await getPurchase(runtime, voucherScope, vchNo)).version);
      await editPurchase(runtime, input(200), lines, vchNo, await version());
      const rows = await ledger(vchNo);
      // HM_AMT 200, HM_TAX_AMT 200 x 3% = 6, supplier Cr 206.
      expect(hallmarkLegs(rows)).toEqual([{ ac: 'HMEXP', ld: 'SUP', dr: 200, cr: 0 }]);
      expect(rows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 6, cr: 0 });
      expect(rows).not.toContainEqual({ ac: 'GST', ld: 'SUP', dr: 3, cr: 0 });
      expect(balanced(rows)).toBe(true);

      await deletePurchase(runtime, {
        scope: voucherScope,
        vchNo,
        expectedVersion: await version(),
      });
      expect(await ledger(vchNo)).toEqual([]);
    });

    it('the account check rebuilds the HMEXP legs and matches; a debit moved to HMCHRG is not accepted', async () => {
      await createPurchase(runtime, input(100), lines);
      const check = async () =>
        (await accountCheck(runtime, 'purchase', scope, { limit: 100 })).vouchers[0] ??
        (await accountCheck(runtime, 'purchase', scope, { status: 'match' })).vouchers[0]!;
      expect((await check()).status).toBe('match');
      await exec(
        PURC,
        `UPDATE "AC_DATA" SET "AC_CODE"='HMCHRG' WHERE tenant_id=$1 AND "AC_CODE"='HMEXP'`,
      );
      const after = await check();
      expect(after.status).not.toBe('match');
      expect(String(after.reason)).toContain('hallmark');
    });

    /**
     * G116: Purc_Ledr posts the hallmark charge only on a rate-fixed purchase: leg 16 `'00096',A.AC_CODE,0,HM_AMT` and
     * leg 17 `D.TAX_AC,A.AC_CODE,0,HM_TAX_AMT` both carry `AND A.RATE_UNFIX <> 'Y'` (Ac_Ledr.cs:440, :442; a NULL is
     * first set to 'N', :376). On RATE_UNFIX 'Y' the GST on the charge is still debited to the same tax account by leg
     * 07 (`A.HM_TAX_AMT <> 0 AND A.RATE_UNFIX = 'Y'`, :406) and the supplier is credited only that tax (:391); the
     * charge itself is not posted to 00096 or to the supplier. Hand-worked: one line of 1,000 at 3% GST (30), HM_AMT
     * 100, HM_TAX_AMT 100 x 3% = 3.
     */
    const unfixedLegs = [
      { ac: 'GST', ld: 'SUP', dr: 3, cr: 0 },
      { ac: 'SUP', ld: 'GST', dr: 0, cr: 3 },
    ];
    const noHallmarkCharge = (rows: any[]) =>
      rows.every((r) => !['HMEXP', 'HMCHRG'].includes(r.ac) && !['HMEXP', 'HMCHRG'].includes(r.ld));

    it('RATE_UNFIX Y create: no HMEXP leg; Dr GST 3 and Cr supplier 3 for the hallmark tax only', async () => {
      const saved = await createPurchase(runtime, input(100, true), lines);
      const vchNo = String(saved.vchNo).padStart(5, '0');
      const header = await query(
        PURC,
        `SELECT "RATE_UNFIX","HM_AMT"::float hm,"HM_TAX_AMT"::float hmtax FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      );
      expect(header).toEqual([{ RATE_UNFIX: 'Y', hm: 100, hmtax: 3 }]);
      const rows = await ledger(vchNo);
      expect(noHallmarkCharge(rows)).toBe(true);
      expect(
        rows.filter((r) => (r.ac === 'GST' && r.dr === 3) || (r.ac === 'SUP' && r.ld === 'GST')),
      ).toEqual(unfixedLegs);
      // The bill's own legs are unchanged by the hallmark: supplier Cr 1,030, purchase Dr 1,000, GST Dr 30.
      expect(rows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 30, cr: 0 });
      expect(balanced(rows)).toBe(true);
    });

    it('RATE_UNFIX Y reopen + edit keeps the flag and no HMEXP leg; N -> Y drops it, Y -> N restores it; delete clears', async () => {
      const saved = await createPurchase(runtime, input(100), lines);
      const vchNo = String(saved.vchNo).padStart(5, '0');
      const version = async () => String((await getPurchase(runtime, voucherScope, vchNo)).version);
      expect(hallmarkLegs(await ledger(vchNo))).toEqual([
        { ac: 'HMEXP', ld: 'SUP', dr: 100, cr: 0 },
      ]);

      // N -> Y: HM_AMT 200, HM_TAX_AMT 6; the charge leaves the ledger, the tax stays.
      await editPurchase(runtime, input(200, true), lines, vchNo, await version());
      let rows = await ledger(vchNo);
      expect(noHallmarkCharge(rows)).toBe(true);
      expect(rows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 6, cr: 0 });
      expect(rows).toContainEqual({ ac: 'SUP', ld: 'GST', dr: 0, cr: 6 });
      expect(balanced(rows)).toBe(true);

      // The reopened voucher carries the flag (TR_PURC_HM.cs:7352-7359), so saving it again posts the same.
      const view = (await getPurchase(runtime, voucherScope, vchNo)) as any;
      expect(view.rateUnfix ?? view.header?.rateUnfix).toBe(true);
      await editPurchase(runtime, input(200, true), lines, vchNo, await version());
      expect(await ledger(vchNo)).toEqual(rows);

      // Y -> N: HM_AMT 200 back on HMEXP, supplier Cr 206.
      await editPurchase(runtime, input(200), lines, vchNo, await version());
      rows = await ledger(vchNo);
      expect(hallmarkLegs(rows)).toEqual([{ ac: 'HMEXP', ld: 'SUP', dr: 200, cr: 0 }]);
      expect(rows).not.toContainEqual({ ac: 'SUP', ld: 'GST', dr: 0, cr: 6 });

      await editPurchase(runtime, input(200, true), lines, vchNo, await version());
      await deletePurchase(runtime, {
        scope: voucherScope,
        vchNo,
        expectedVersion: await version(),
      });
      expect(await ledger(vchNo)).toEqual([]);
    });

    it('RATE_UNFIX Y account check: matches without an HMEXP leg; a stray HMEXP charge leg is not accepted', async () => {
      const saved = await createPurchase(runtime, input(100, true), lines);
      const vchNo = String(saved.vchNo).padStart(5, '0');
      const check = async () =>
        (await accountCheck(runtime, 'purchase', scope, { limit: 100 })).vouchers[0] ??
        (await accountCheck(runtime, 'purchase', scope, { status: 'match' })).vouchers[0]!;
      expect((await check()).status).toBe('match');
      // The legs the web wrote before this fix: Dr HMEXP 100 against the supplier and the supplier's Cr of 100 more.
      await exec(
        PURC,
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","LEDR_KEY","AC_CODE","LD_CODE","DR_AMT","CR_AMT")
         SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","LEDR_KEY"||'X','HMEXP','SUP',100,0 FROM "AC_DATA"
          WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "AC_CODE"='SUP' AND "LD_CODE"='GST'`,
        vchNo,
      );
      expect((await check()).status).not.toBe('match');
    });

    it('RATE_UNFIX N account check still rebuilds the HMEXP legs (Ac_Ledr.cs:440)', async () => {
      await createPurchase(runtime, input(100, false), lines);
      const res = await accountCheck(runtime, 'purchase', scope, { status: 'match' });
      expect(res.vouchers).toHaveLength(1);
    });

    /**
     * B243: with PURC_WITH_HMTAX N the Purchase menu opens TR_PURC on a PURCHASE book (MDI_FORM.cs:7866-7890), which has
     * no hallmark charge, hallmark GST or Hm Tax code: HM_AMT / HM_TAX_* are written only by TR_PURC_HM
     * (TR_PURC_HM.cs:7853-7856), so Purc_Ledr's legs 16 and 17 (Ac_Ledr.cs:440, :442, HM_AMT <> 0 / HM_TAX_AMT <> 0) never
     * arise. The web refuses a hallmark value there; setting Y keeps the legs above.
     */
    describe('B243: PURC_WITH_HMTAX N (TR_PURC)', () => {
      const setHmTax = (v: 'Y' | 'N') =>
        exec(
          PURC,
          `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          v,
        );
      const plain = (extra: Record<string, unknown> = {}) =>
        ({
          scope: voucherScope,
          acCode: 'SUP',
          vchDate: `${y}-06-10`,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          ...extra,
        }) as any;
      const headers = () =>
        query(
          PURC,
          `SELECT "VCH_NO" v,"HM_AMT"::float hm,coalesce(btrim("HM_TAX_CODE"::text),'') code,
                  "HM_TAX_PRC"::float prc,"HM_TAX_AMT"::float hmtax,"TOT_AMT"::float tot
             FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' ORDER BY "VCH_NO"`,
        );
      const REFUSAL = /purchases without hallmark tax \(Purchase With Hm Tax = N\)/;

      it('a hallmark amount, GST % or Hm Tax code is refused and nothing is written', async () => {
        await setHmTax('N');
        await expect(createPurchase(runtime, plain({ hmAmount: 100 }), lines)).rejects.toThrow(
          REFUSAL,
        );
        await expect(createPurchase(runtime, plain({ hmTaxPct: 3 }), lines)).rejects.toThrow(
          REFUSAL,
        );
        await expect(createPurchase(runtime, plain({ hmTaxCode: '10' }), lines)).rejects.toThrow(
          REFUSAL,
        );
        // A line hallmark amount (TR_PURC_HM column 39) is a hallmark charge too.
        await expect(
          createPurchase(runtime, plain(), [{ ...lines[0], hmIdAmount: 50 }] as any),
        ).rejects.toThrow(REFUSAL);
        expect(await headers()).toEqual([]);
        expect(
          await query(PURC, `SELECT 1 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR'`),
        ).toEqual([]);
      });

      it('N saves HM_AMT 0 and no hallmark leg; the same voucher under Y posts Dr HMEXP 100 / GST 3, Cr supplier 103', async () => {
        await setHmTax('N');
        const off = String((await createPurchase(runtime, plain(), lines)).vchNo).padStart(5, '0');
        await setHmTax('Y');
        const on = String(
          (await createPurchase(runtime, plain({ hmAmount: 100, hmTaxPct: 3 }), lines)).vchNo,
        ).padStart(5, '0');
        // Hand-worked: one line of 1,000 at 3% GST = 1,030; Y adds HM 100 and its GST 3 = 1,133.
        expect(await headers()).toEqual([
          { v: off, hm: 0, code: '', prc: 0, hmtax: 0, tot: 1030 },
          { v: on, hm: 100, code: '', prc: 3, hmtax: 3, tot: 1133 },
        ]);
        const offRows = await ledger(off);
        expect(hallmarkLegs(offRows)).toEqual([]);
        expect(offRows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 30, cr: 0 });
        expect(offRows.some((r) => r.dr === 3 || r.cr === 103)).toBe(false);
        expect(balanced(offRows)).toBe(true);
        const onRows = await ledger(on);
        expect(hallmarkLegs(onRows)).toEqual([{ ac: 'HMEXP', ld: 'SUP', dr: 100, cr: 0 }]);
        expect(onRows).toContainEqual({ ac: 'GST', ld: 'SUP', dr: 3, cr: 0 });
        expect(balanced(onRows)).toBe(true);
      });

      it('an edit under N is refused with a hallmark amount and saves without one', async () => {
        await setHmTax('N');
        const vchNo = String((await createPurchase(runtime, plain(), lines)).vchNo).padStart(
          5,
          '0',
        );
        const version = async () =>
          String((await getPurchase(runtime, voucherScope, vchNo)).version);
        await expect(
          editPurchase(runtime, plain({ hmAmount: 100 }), lines, vchNo, await version()),
        ).rejects.toThrow(REFUSAL);
        await editPurchase(runtime, plain(), lines, vchNo, await version());
        expect(hallmarkLegs(await ledger(vchNo))).toEqual([]);
        expect((await headers()).map((h) => h.hm)).toEqual([0]);
      });
    });
  });
});
