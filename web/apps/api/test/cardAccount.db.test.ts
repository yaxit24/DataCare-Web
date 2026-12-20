import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { saleSettlementAccounts } from '../src/modules/sales/saleSettlementAccounts.js';
import { createSale } from '../src/modules/sales/sales.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B246 (Win(2) final QA Q1-01): the desktop's Sales card help lists BANK A/C 00075 (group 22 BANK CURRENT A/C) and CARD A/C
 * 00040 (group 19 SUNDRY D/R - CARDS), because the card row opens MS_HELP over AC_GR 02/19/22/23 (TR_SALE.cs:18630) and
 * the installer chart carries 00040 (AC_MAST.json: AC_SHORT '', AC_MAIN_GR '2', AC_GST_TYPE 'L', AC_TYPE 'A', DATA_TRFR 'N',
 * VISIT_TRAN 'AC', APP_TRFR 'N'). A card sale debits the picked account against the party: Sales_Ledr legs 17 (party Cr
 * CARD_AMT, LD_CODE = CARD_AC) and 18 (CARD_AC Dr CARD_AMT, LD_CODE = party), Ac_Ledr.cs:120-122. The web company had no
 * group-19 account, so the help listed BANK only and the card leg went to BANK.
 *
 * The web's code of 00040 is CARD (seedCompany.ts SYSTEM_ACCOUNTS, dataImportLite.ts INSTALLER_ACCOUNTS); provisioning
 * creates it and migration 20261220140000_card_account adds it to a company provisioned before.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PROV = 'b246-card-provision';
const SALE = 'b246-card-sale';
const DESKTOP_COLUMNS = {
  AC_NAME: 'CARD A/C',
  AC_SHORT: '',
  AC_GR: '19',
  AC_MAIN_GR: '2',
  AC_GST_TYPE: 'L',
  AC_TYPE: 'A',
  DATA_TRFR: 'N',
  VISIT_TRAN: 'AC',
  APP_TRFR: 'N',
};
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261220140000_card_account/migration.sql',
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

(enabled ? describe : describe.skip)('B246 card account 00040 (CARD)', () => {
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
  const cardRows = (tenant: string, co: string) =>
    query(
      tenant,
      `SELECT "LC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE","AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR"
         FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"='CARD'`,
      co,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(PROV);
    await wipe(SALE);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(PROV);
      await wipe(SALE);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('provisioning creates CARD with the columns of the installer 00040, once', async () => {
    await seedCompany(runtime, PROV, '81');
    expect(await cardRows(PROV, '81')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
    await seedCompany(runtime, PROV, '81');
    expect(await cardRows(PROV, '81')).toHaveLength(1);
  });

  it('the migration adds CARD to a company provisioned before, once, and leaves others alone', async () => {
    await seedCompany(runtime, PROV, '82');
    await seedCompany(runtime, PROV, '83');
    // '82' was provisioned before B246: no CARD. '83' has one the operator renamed: left as it is.
    await exec(
      PROV,
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='82' AND "AC_CODE"='CARD'`,
    );
    await exec(
      PROV,
      `UPDATE "AC_MAST" SET "AC_NAME"='VISA CARD (RENAMED)' WHERE tenant_id=$1 AND "CO_CODE"='83' AND "AC_CODE"='CARD'`,
    );
    const run = () =>
      withTenant(runtime, PROV, (tx: any) =>
        tx.$executeRawUnsafe(migrationInsert),
      ) as Promise<number>;
    expect(Number(await run())).toBe(1);
    expect(await cardRows(PROV, '82')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
    expect((await cardRows(PROV, '83')).map((r) => r.AC_NAME)).toEqual(['VISA CARD (RENAMED)']);
    expect(Number(await run())).toBe(0);
    // Run by a migration role that sees every tenant (FORCE ROW LEVEL SECURITY).
    expect(migration).toContain('rolsuper OR rolbypassrls');
    expect(migration).toContain('SET LOCAL row_security=off;');
  });

  describe('the Sales card help and the card leg', () => {
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const coYear = `${y}-${y + 1}`;
    const scope = { tenantId: SALE, coCode: '01', lcCode: '01', coYear, coBook: 'SL' };

    beforeAll(async () => {
      await seedCompany(runtime, SALE, '01', { lcCode: '01' });
      await exec(
        SALE,
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC") VALUES ($1,'01','B46','Gold','SALES')`,
      );
      await exec(
        SALE,
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','B46G','Gold','G','B46')`,
      );
    });

    it('lists BANK A/C (BANK CURRENT A/C) and CARD A/C (SUNDRY D/R - CARDS), ordered by name (TR_SALE.cs:18630)', async () => {
      const rows = await saleSettlementAccounts(runtime, scope, { kind: 'card', q: '', limit: 50 });
      expect(rows).toEqual([
        { code: 'BANK', name: 'BANK A/C', group: 'BANK CURRENT A/C' },
        { code: 'CARD', name: 'CARD A/C', group: 'SUNDRY D/R - CARDS' },
      ]);
      // The cheque row (AC_GR 02/22/03/23, :18626) has no card account.
      const bank = await saleSettlementAccounts(runtime, scope, { kind: 'bank', q: '', limit: 50 });
      expect(bank.map((r) => r.code)).toEqual(['BANK']);
    });

    it('a card sale on CARD debits CARD and credits the party (Sales_Ledr legs 17/18, Ac_Ledr.cs:120-122)', async () => {
      // One line: net 1 g at touch 100, rate 6,000 -> metal 6,000; GST 3% = 180; TOT 6,180; card 1,000, cash 5,180.
      const sale = await createSale(
        runtime,
        {
          scope,
          mainUser: 'tester',
          acCode: 'WALKIN',
          acName: 'WALK-IN CUSTOMER',
          vchDate: `${y}-06-10`,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          cardAmt: 1000,
          cardAc: 'CARD',
          cashAmt: 5180,
        } as any,
        [{ itCode: 'B46G', pcs: 1, grossWt: 1, netWt: 1, touch: 100, rate: 6000 }] as any,
      );
      const vch = String(sale.vchNo).padStart(5, '0');
      const [h] = await query(
        SALE,
        `SELECT "CARD_AC" ac,"CARD_AMT"::float amt,"TOT_AMT"::float tot,"BILL_OS"::float os FROM "SL_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        vch,
      );
      expect(h).toEqual({ ac: 'CARD', amt: 1000, tot: 6180, os: 0 });
      const legs = await query(
        SALE,
        `SELECT right(trim("LEDR_KEY"),2) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 AND ("AC_CODE"='CARD' OR "LD_CODE"='CARD')
          ORDER BY "LEDR_KEY"`,
        vch,
      );
      expect(legs).toEqual([
        { k: '17', ac: 'WALKIN', ld: 'CARD', dr: 0, cr: 1000 },
        { k: '18', ac: 'CARD', ld: 'WALKIN', dr: 1000, cr: 0 },
      ]);
      // Nothing of the card amount lands on BANK.
      const bank = await query(
        SALE,
        `SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2
            AND ("AC_CODE"='BANK' OR "LD_CODE"='BANK')`,
        vch,
      );
      expect(bank[0].n).toBe(0);
    });
  });
});
