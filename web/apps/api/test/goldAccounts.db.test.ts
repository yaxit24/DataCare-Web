import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { groupAccounts } from '../src/modules/masters/groupMaster.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * O7 (owner decision, 31 Dec 2026): the installer's 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C beside the silver pair.
 * The desktop's installer chart has both (AC_MAST.json: 00003 group 25 main group 3, 00008 group 30 main group 4), its gold
 * groups link them (GROUP_MAST 916, GO, FGL ... SALE_AC 00003 / PURC_AC 00008), its gold books carry them in SR_NO 1
 * (BOOK_DETL.json: 026, 032, 046, 346 -> 00003; 035, 041, 048 -> 00008; Wh Sales 034 SR_NO 1 / 2), and the Group master's
 * Sales Ac / Purchase Ac helps list them (MS_GROUP.cs:2195-2290; D7 number 5 on the running desktop). A company made on the
 * web had SALES A/C and PURCHASE A/C in their place: its helps showed SALES SILVER A/C and PURCHASE SILVER A/C and no gold one.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const NEW = 'o7-gold-new';
const OLD = 'o7-gold-old';
const INSTALLER = {
  '00003': { AC_NAME: 'SALES GOLD A/C', AC_GR: '25', AC_MAIN_GR: '3' },
  '00008': { AC_NAME: 'PURCHASE GOLD A/C', AC_GR: '30', AC_MAIN_GR: '4' },
};
const COMMON = { AC_SHORT: '', AC_GST_TYPE: 'L', AC_TYPE: 'A', DATA_TRFR: 'N' };
const COMMON_MORE = { VISIT_TRAN: 'AC', APP_TRFR: 'N' };
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261231174860_gold_accounts/migration.sql',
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

(enabled ? describe : describe.skip)('O7 gold sale and purchase accounts 00003 / 00008', () => {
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
  const goldRows = (tenant: string, co: string) =>
    query(
      tenant,
      `SELECT btrim("AC_CODE") code,"LC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE","AC_TYPE","DATA_TRFR",
              "VISIT_TRAN","APP_TRFR"
         FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE") IN ('00003','00008') ORDER BY 1`,
      co,
    );
  const slot = async (tenant: string, co: string, book: string, srNo: number) =>
    (
      await query(
        tenant,
        `SELECT btrim("AC_CODE") ac,"AC_NAME" name FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 AND "SR_NO"=$4`,
        co,
        book,
        srNo,
      )
    ).map((r) => `${r.ac} ${r.name}`);
  const groupLinks = async (tenant: string, co: string, codes: string[]) =>
    Object.fromEntries(
      (
        await query(
          tenant,
          `SELECT btrim("GR_CODE") gr,btrim("SALE_AC") sale,btrim("PURC_AC") purc FROM "GROUP_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("GR_CODE") = ANY($3::text[])`,
          co,
          codes,
        )
      ).map((r) => [r.gr, `${r.sale}/${r.purc}`]),
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(NEW);
    await wipe(OLD);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(NEW);
      await wipe(OLD);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('a new company has 00003 and 00008 with the columns of the installer accounts, once', async () => {
    await seedCompany(runtime, NEW, '01');
    const expected = Object.entries(INSTALLER).map(([code, row]) => ({
      ...{ code, LC_CODE: '01', ...row, ...COMMON, ...COMMON_MORE },
    }));
    expect(await goldRows(NEW, '01')).toEqual(expected);
    await seedCompany(runtime, NEW, '01');
    expect(await goldRows(NEW, '01')).toEqual(expected);
  });

  it("the Group master's helps list the gold accounts beside the silver ones (MS_GROUP.cs:2195-2290)", async () => {
    const scope = { tenantId: NEW, coCode: '01' };
    const sale = await groupAccounts(runtime, scope, 'sale', '', null);
    const purchase = await groupAccounts(runtime, scope, 'purchase', '', null);
    const names = (rows: Array<{ code: string; name: string }>) =>
      rows.map((r) => `${r.code} ${r.name}`);
    expect(names(sale)).toEqual(
      expect.arrayContaining(['00003 SALES GOLD A/C', 'SLVSALE SALES SILVER A/C']),
    );
    expect(names(purchase)).toEqual(
      expect.arrayContaining(['00008 PURCHASE GOLD A/C', 'SLVPURC PURCHASE SILVER A/C']),
    );
    // A typed code is found as the desktop's Enter finds it (:2204, :2242).
    expect((await groupAccounts(runtime, scope, 'sale', '00003'))[0]?.code).toBe('00003');
    expect((await groupAccounts(runtime, scope, 'purchase', '00008'))[0]?.code).toBe('00008');
  });

  it("the installer's gold groups link the gold pair and the silver groups the silver pair (GROUP_MAST.json)", async () => {
    expect(await groupLinks(NEW, '01', ['916', 'GO', 'FGL', 'SL', 'FSL'])).toEqual({
      '916': '00003/00008',
      GO: '00003/00008',
      FGL: '00003/00008',
      SL: 'SLVSALE/SLVPURC',
      FSL: 'SLVSALE/SLVPURC',
    });
  });

  it("a new company's books carry the installer's account in the slots BOOK_DETL gives the gold pair", async () => {
    const gold = '00003 SALES GOLD A/C';
    const goldPurchase = '00008 PURCHASE GOLD A/C';
    // Sales 026 / Estimate 032 / Sales Return 046 / Credit Note 346: SR_NO 1 00003.
    for (const book of ['SL', '032', 'SRT', '346'])
      expect(await slot(NEW, '01', book, 1)).toEqual([gold]);
    // Purchase 041 / 035 / Purc Return 048 / Tag Purchase 122 / Karigar Receipt 052: SR_NO 1 00008.
    for (const book of ['PR', '041', '035', 'PRT', 'TPR', 'KRR'])
      expect(await slot(NEW, '01', book, 1)).toEqual([goldPurchase]);
    // Wh Sales 034, Tour Sales 520, Rate Cut 064: 1 sale gold, 2 purchase gold, 8 / 9 the silver pair.
    for (const book of ['WHS', 'TSL', 'RTC']) {
      expect(await slot(NEW, '01', book, 1)).toEqual([gold]);
      expect(await slot(NEW, '01', book, 2)).toEqual([goldPurchase]);
      expect(await slot(NEW, '01', book, 8)).toEqual(['SLVSALE SALES SILVER A/C']);
      expect(await slot(NEW, '01', book, 9)).toEqual(['SLVPURC PURCHASE SILVER A/C']);
    }
    // Labour Work 088 SR_NO 1 and the Tag Split template's 6 / 7 (bookTemplates.ts TAG SPLIT).
    expect(await slot(NEW, '01', 'LBR', 1)).toEqual([gold]);
    expect(await slot(NEW, '01', 'TSP', 6)).toEqual([gold]);
    expect(await slot(NEW, '01', 'TSP', 7)).toEqual([goldPurchase]);
    // The installer's odd link is kept: 049 Purches Return Silver SR_NO 1 is 00011 PURCHASE OLD SILVER A/C.
    expect(await slot(NEW, '01', '049', 1)).toEqual(['OLDSLVPR PURCHASE OLD SILVER A/C']);
  });

  it('an older company gets the two accounts from the migration, once, and keeps every link to SALES and PURCHASE', async () => {
    await seedCompany(runtime, OLD, '71');
    await seedCompany(runtime, OLD, '72');
    // '71' was made before O7: no gold accounts, and its gold group and books link SALES / PURCHASE.
    await exec(
      OLD,
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='71' AND "AC_CODE" IN ('00003','00008')`,
    );
    await exec(
      OLD,
      `UPDATE "GROUP_MAST" SET "SALE_AC"='SALES',"PURC_AC"='PURCHASE' WHERE tenant_id=$1 AND "CO_CODE"='71' AND "GR_CODE"='916'`,
    );
    await exec(
      OLD,
      `UPDATE "BOOK_DETL" SET "AC_CODE"=CASE "AC_CODE" WHEN '00003' THEN 'SALES' ELSE 'PURCHASE' END
        WHERE tenant_id=$1 AND "CO_CODE"='71' AND "AC_CODE" IN ('00003','00008')`,
    );
    // '72' renamed its 00003: the migration leaves it as it is.
    await exec(
      OLD,
      `UPDATE "AC_MAST" SET "AC_NAME"='GOLD ORNAMENT SALES' WHERE tenant_id=$1 AND "CO_CODE"='72' AND "AC_CODE"='00003'`,
    );
    const before = await query(
      OLD,
      `SELECT "CO_CODE","CO_BOOK","SR_NO","AC_CODE" FROM "BOOK_DETL" WHERE tenant_id=$1 ORDER BY 1,2,3`,
    );
    // Run under the tenant's row security, so only this tenant's companies are seen.
    const run = () =>
      withTenant(runtime, OLD, (tx: any) =>
        tx.$executeRawUnsafe(migrationInsert),
      ) as Promise<number>;
    expect(Number(await run())).toBe(2);
    expect(
      (await goldRows(OLD, '71')).map((r) => `${r.code} ${r.AC_NAME} ${r.AC_GR} ${r.AC_MAIN_GR}`),
    ).toEqual(['00003 SALES GOLD A/C 25 3', '00008 PURCHASE GOLD A/C 30 4']);
    expect((await goldRows(OLD, '72')).map((r) => r.AC_NAME)).toEqual([
      'GOLD ORNAMENT SALES',
      'PURCHASE GOLD A/C',
    ]);
    expect(Number(await run())).toBe(0);
    // Only accounts were added: the group and every book slot still name what they named.
    expect(await groupLinks(OLD, '71', ['916'])).toEqual({ '916': 'SALES/PURCHASE' });
    expect(
      await query(
        OLD,
        `SELECT "CO_CODE","CO_BOOK","SR_NO","AC_CODE" FROM "BOOK_DETL" WHERE tenant_id=$1 ORDER BY 1,2,3`,
      ),
    ).toEqual(before);
    expect(migration).toContain('rolsuper OR rolbypassrls');
    expect(migration).toContain('SET LOCAL row_security=off;');
  });
});
