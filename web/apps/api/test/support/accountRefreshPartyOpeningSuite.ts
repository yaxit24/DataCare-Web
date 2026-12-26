import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deletePartyOpening,
  openingLegs,
  savePartyOpening,
} from '../../src/modules/finance/partyOpening.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { applyAccountRefresh, proveAccountRepair } from './accountRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Data Refresh > Account, Party Opening family (G45; AcOp_Ledr Ac_Ledr.cs:9-26, called by AcRefresh MS_UPDATE.cs:2452).
 * Openings are saved through the Party Opening writer or seeded as OP_DATA rows; the check must find them clean, find
 * wrong rows, refuse to guess, and repair only the openings that differ.
 */
export function partyOpeningRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Party Opening account check ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const coYear = `${y}-${y + 1}`;
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear };
    const OP = 'data-refresh-account-party-opening';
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
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME")
         VALUES ($1,'01','01','P1','Party One'),($1,'01','01','P2','Party Two'),($1,'01','01','P3','Party Three')`,
      );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const save = (acCode: string, heads: Record<string, unknown>) =>
      savePartyOpening(runtime, { scope, acCode, mainUser: 'tester', ...heads } as any);
    const check = () => accountCheck(runtime, 'party-opening', scope, { limit: 100 });
    const unit = async (vchNo: string) =>
      (
        await accountCheck(runtime, 'party-opening', scope, { limit: 100, status: undefined })
      ).vouchers.find((v) => v.vchNo === vchNo) ??
      (await accountCheck(runtime, 'party-opening', scope, { status: 'match' })).vouchers.find(
        (v) => v.vchNo === vchNo,
      );
    const snapshot = () =>
      query(
        `SELECT * FROM (SELECT 'OP_DATA' t,to_jsonb(t) r FROM "OP_DATA" t WHERE tenant_id=$1
           UNION ALL SELECT 'AC_DATA',to_jsonb(t) FROM "AC_DATA" t WHERE tenant_id=$1) q ORDER BY t,r::text`,
      );
    const seedOp = (acCode: string, cols: Record<string, unknown>) => {
      const row = {
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: coYear,
        CO_BOOK: '000',
        VCH_NO: '00000',
        AC_CODE: acCode,
        DATA_TYPE: 'A',
        MAIN_USER: 'seed',
        ...cols,
      };
      const names = Object.keys(row);
      return exec(
        `INSERT INTO "OP_DATA"(tenant_id,${names.map((n) => `"${n}"`).join(',')})
         VALUES ($1,${names.map((_, i) => `$${i + 2}`).join(',')})`,
        ...Object.values(row),
      );
    };
    // The day before the year opens (MOp_dt.AddDays(-1), Ac_Ledr.cs:13).
    const legDate = new Date(`${y}-03-31T00:00:00.000Z`);
    const seedLegs = (acCode: string, heads: any, bookName?: string) =>
      withTenant(owner, tenant, async (tx: any) => {
        for (const leg of openingLegs(scope, acCode, heads, legDate, 'seed', 'A')) {
          const row: Record<string, unknown> = {
            ...leg,
            ...(bookName ? { BOOK_NAME: bookName } : {}),
          };
          const names = Object.keys(row);
          await tx.$executeRawUnsafe(
            `INSERT INTO "AC_DATA"(tenant_id,${names.map((n) => `"${n}"`).join(',')})
             VALUES ($1,${names.map((_, i) => `$${i + 2}`).join(',')})`,
            tenant,
            ...Object.values(row),
          );
        }
      });

    it('the writer posts AcOp_Ledr legs 01-06 by hand: keys, signs, fine and the day before the year', async () => {
      await save('P1', {
        amount: 5000,
        sign: 'C',
        gold: 1.25,
        goldSign: 'D',
        silver: 10,
        silverSign: 'C',
      });
      await save('P2', {
        amount: 700,
        sign: 'D',
        gold: 2,
        goldSign: 'C',
        silver: 3,
        silverSign: 'D',
      });
      const legs = await query(
        `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr,"IT_TYPE" it,"SIGN" sign,
                "FINE_WT"::float fine,"IT_DESC" descr,"VCH_TYPE" vt,"BOOK_NAME" bn,"HD_VCH_NO" hd,
                "VCH_DATE"::date::text d,"PARTY_AC_CODE" party,"MAIN_USER" mu
           FROM "AC_DATA" WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
      );
      const key = (ac: string, t: string) => `0101${coYear}00000000${ac}A${t}`;
      expect(legs.map((l) => [l.k, l.cr, l.dr, l.it, l.sign, l.fine, l.descr])).toEqual([
        [key('P1', '01'), 5000, 0, 'A', '', 0, 'OPENING AMOUNT'],
        [key('P1', '04'), 0, 0, 'G', '-', 1.25, 'OPENING GOLD'],
        [key('P1', '05'), 0, 0, 'S', '+', 10, 'OPENING SILVER'],
        [key('P2', '02'), 0, 700, 'A', '', 0, 'OPENING AMOUNT'],
        [key('P2', '03'), 0, 0, 'G', '+', 2, 'OPENING GOLD'],
        [key('P2', '06'), 0, 0, 'S', '-', 3, 'OPENING SILVER'],
      ]);
      for (const l of legs)
        expect([l.ld, l.vt, l.bn, l.hd, l.d, l.party, l.mu]).toEqual([
          '00000',
          'ACOP',
          'TR_AC_OPBL',
          '00000',
          `${y}-03-31`,
          l.ac,
          'tester',
        ]);
      const c = await check();
      expect(c.summary).toMatchObject({ match: 2, total: 2 });
      expect(c.vouchers).toEqual([]);
    });

    it('checks one unit per party and data type and writes nothing', async () => {
      await save('P1', { amount: 100, sign: 'C' });
      const before = await snapshot();
      const v = await unit('P1/A');
      expect(v).toMatchObject({ coBook: '000', vchNo: 'P1/A', status: 'match' });
      expect(await snapshot()).toEqual(before);
    });

    const wrong: Array<[string, string, string]> = [
      ['a changed amount', `UPDATE "AC_DATA" SET "CR_AMT"=99 WHERE tenant_id=$1`, 'differs'],
      [
        'a changed fine',
        `UPDATE "AC_DATA" SET "FINE_WT"=9 WHERE tenant_id=$1 AND "IT_TYPE"='G'`,
        'differs',
      ],
      [
        'a flipped sign',
        `UPDATE "AC_DATA" SET "SIGN"='-' WHERE tenant_id=$1 AND "IT_TYPE"='G'`,
        'differs',
      ],
      [
        'a wrong account',
        `UPDATE "AC_DATA" SET "LD_CODE"='CASH' WHERE tenant_id=$1 AND "IT_TYPE"='A'`,
        'differs',
      ],
      [
        'a wrong date',
        `UPDATE "AC_DATA" SET "VCH_DATE"="VCH_DATE"+interval '1 day' WHERE tenant_id=$1`,
        'differs',
      ],
      ['lost legs', `DELETE FROM "AC_DATA" WHERE tenant_id=$1`, 'missing'],
      [
        'an extra leg (the other sign)',
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","DATA_TYPE","LEDR_KEY","DR_AMT","CR_AMT")
         SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","DATA_TYPE",left("LEDR_KEY",length("LEDR_KEY")-2)||'02',1,0
           FROM "AC_DATA" WHERE tenant_id=$1 AND right("LEDR_KEY",2)='01'`,
        'differs',
      ],
      [
        'OP_DATA changed without a re-post',
        `UPDATE "OP_DATA" SET "OP_AMT"=4321 WHERE tenant_id=$1`,
        'differs',
      ],
    ];
    it.each(wrong)('finds %s without changing any row', async (_name, sql, status) => {
      await save('P1', { amount: 5000, sign: 'C', gold: 1.25, goldSign: 'C' });
      await save('P2', { amount: 10, sign: 'D' });
      await exec(sql.replace('WHERE tenant_id=$1', `WHERE tenant_id=$1 AND "AC_CODE"='P1'`));
      const before = await snapshot();
      const c = await check();
      expect(c.vouchers.map((v) => [v.vchNo, v.status])).toEqual([['P1/A', status]]);
      expect(c.summary).toMatchObject({ match: 1 });
      expect(await snapshot()).toEqual(before);
    });

    it("posts no leg for a head whose sign is neither C nor D (AcOp_Ledr's OP_SIGN = 'C' / 'D' filters)", async () => {
      await seedOp('P3', { OP_AMT: 500, OP_SIGN: null, FINE_BAL: 1, FINE_SIGN: 'D' });
      await seedLegs('P3', {
        amount: 0,
        sign: 'C',
        gold: 1,
        goldSign: 'D',
        silver: 0,
        silverSign: 'C',
      });
      expect((await unit('P3/A'))?.status).toBe('match');
    });

    it('two OP_DATA rows for one party and type are unverified (AcOp_Ledr would post their keys twice)', async () => {
      await seedOp('P3', { OP_AMT: 500, OP_SIGN: 'C' });
      await seedOp('P3', { OP_AMT: 600, OP_SIGN: 'C' });
      const v = await unit('P3/A');
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain('2 OP_DATA rows');
    });

    it("lists AcOp_Ledr legs without an OP_DATA row as orphans and leaves other '000' legs alone", async () => {
      await seedLegs('P3', {
        amount: 50,
        sign: 'C',
        gold: 0,
        goldSign: 'C',
        silver: 0,
        silverSign: 'C',
      });
      await seedLegs(
        'P2',
        { amount: 70, sign: 'C', gold: 0, goldSign: 'C', silver: 0, silverSign: 'C' },
        'BAL TRFR',
      );
      const c = await check();
      expect(c.vouchers.map((v) => [v.vchNo, v.status, v.orphanRows])).toEqual([
        ['P3/A', 'orphan', { AC_DATA: 1 }],
      ]);
    });

    it("checks a carried opening (DATA_TRFR Y) against its 'BAL TRFR' legs; with no legs left it is unverified", async () => {
      const heads = { amount: 800, sign: 'D', gold: 0, goldSign: 'C', silver: 0, silverSign: 'C' };
      await seedOp('P3', { OP_AMT: 800, OP_SIGN: 'D', DATA_TRFR: 'Y', MAIN_USER: 'seed' });
      await seedLegs('P3', heads, 'BAL TRFR');
      expect((await unit('P3/A'))?.status).toBe('match');
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"=1 WHERE tenant_id=$1`);
      expect((await unit('P3/A'))?.status).toBe('differs');
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1`);
      const v = await unit('P3/A');
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain('carried opening');
    });

    it('B295: an opening of nothing with DATA_TRFR Y, as the party master writes it, needs no legs', async () => {
      await seedOp('P3', { OP_AMT: 0, OP_SIGN: 'D', DATA_TRFR: 'Y', MAIN_USER: 'seed' });
      expect((await unit('P3/A'))?.status).toBe('match');
    });

    it('a year without an opening date leaves every party unverified', async () => {
      await save('P1', { amount: 100, sign: 'C' });
      await exec(`UPDATE "YEAR_MAST" SET "OP_DATE"=NULL WHERE tenant_id=$1`);
      expect((await unit('P1/A'))?.status).toBe('unverified');
    });

    it('leaves right openings alone and posts a wrong one again from OP_DATA (AcOp_Ledr, Ac_Ledr.cs:9-26)', async () => {
      await save('P1', { amount: 5000, sign: 'C', gold: 1.25, goldSign: 'D' });
      await save('P2', { amount: 10, sign: 'D' });
      expect(ACCOUNT_REFRESH_VERIFIED.has('party-opening')).toBe(true);
      await proveAccountRepair({
        runtime,
        owner,
        scope,
        family: 'party-opening',
        damage: async () => {
          await exec(
            `UPDATE "AC_DATA" SET "CR_AMT"=1 WHERE tenant_id=$1 AND "AC_CODE"='P1' AND "IT_TYPE"='A'`,
          );
          await exec(
            `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"='P1' AND "IT_TYPE"='G'`,
          );
        },
      });
    });

    it('posts lost openings again and keeps a carried opening under its own name', async () => {
      await save('P1', { amount: 5000, sign: 'C' });
      await seedOp('P3', { OP_AMT: 800, OP_SIGN: 'D', DATA_TRFR: 'Y', MAIN_USER: 'seed' });
      await seedLegs(
        'P3',
        { amount: 800, sign: 'D', gold: 0, goldSign: 'C', silver: 0, silverSign: 'C' },
        'BAL TRFR',
      );
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"='P1'`);
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"=1 WHERE tenant_id=$1 AND "AC_CODE"='P3'`);
      const p = await previewRepair(runtime, OP, scope, 'test');
      await applyAccountRefresh(runtime, owner, scope, OP, p.previewHash);
      const legs = await query(
        `SELECT "AC_CODE" ac,"BOOK_NAME" bn,"CR_AMT"::float cr,"DR_AMT"::float dr FROM "AC_DATA"
          WHERE tenant_id=$1 ORDER BY "AC_CODE"`,
      );
      expect(legs).toEqual([
        { ac: 'P1', bn: 'TR_AC_OPBL', cr: 5000, dr: 0 },
        { ac: 'P3', bn: 'BAL TRFR', cr: 0, dr: 800 },
      ]);
    });

    it('checks a carried opening the shop changed: the carried leg stands and a damaged correction is posted again (POP-043)', async () => {
      await seedOp('P3', { OP_AMT: 800, OP_SIGN: 'D', DATA_TRFR: 'Y', MAIN_USER: 'seed' });
      await seedLegs(
        'P3',
        { amount: 800, sign: 'D', gold: 0, goldSign: 'C', silver: 0, silverSign: 'C' },
        'BAL TRFR',
      );
      await save('P3', { amount: 950.5, sign: 'D' });
      const legs = () =>
        query(
          `SELECT "BOOK_NAME" bn,"CR_AMT"::float cr,"DR_AMT"::float dr FROM "AC_DATA"
            WHERE tenant_id=$1 ORDER BY "BOOK_NAME"`,
        );
      const right = [
        { bn: 'BAL TRFR', cr: 0, dr: 800 },
        { bn: 'OPBL CORR', cr: 0, dr: 150.5 },
      ];
      expect(await legs()).toEqual(right);
      expect((await unit('P3/A'))?.status).toBe('match');
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"=1 WHERE tenant_id=$1 AND "BOOK_NAME"='OPBL CORR'`);
      expect((await unit('P3/A'))?.status).toBe('differs');
      const p = await previewRepair(runtime, OP, scope, 'test');
      await applyAccountRefresh(runtime, owner, scope, OP, p.previewHash);
      expect(await legs()).toEqual(right);
      expect((await unit('P3/A'))?.status).toBe('match');
      // Deleted and typed again with the carried figure: still the carried opening, so its leg is left as it is.
      await deletePartyOpening(runtime, scope as any, 'P3', 'U1');
      await save('P3', { amount: 800, sign: 'D' });
      expect(await legs()).toEqual([right[0]]);
      expect((await unit('P3/A'))?.status).toBe('match');
      expect((await previewRepair(runtime, OP, scope, 'test')).diffs).toEqual([]);
    });

    it('refuses a repair whose opening was saved again after the review', async () => {
      await save('P1', { amount: 5000, sign: 'C' });
      await exec(`UPDATE "AC_DATA" SET "CR_AMT"=1 WHERE tenant_id=$1`);
      const p = await previewRepair(runtime, OP, scope, 'test');
      await save('P1', { amount: 6000, sign: 'C' });
      await expect(
        applyAccountRefresh(runtime, owner, scope, OP, p.previewHash),
      ).rejects.toMatchObject({ code: 'stale-preview' });
    });

    it('lists a wrong opening of a locked period as locked and never changes it', async () => {
      await save('P1', { amount: 5000, sign: 'C' });
      await exec(`UPDATE "AC_DATA" SET "CR_AMT"=1 WHERE tenant_id=$1`);
      await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, `${y}-04-30`);
      expect((await unit('P1/A'))?.status).toBe('locked');
      expect((await previewRepair(runtime, OP, scope, 'test')).diffs).toEqual([]);
    });
  });
}
