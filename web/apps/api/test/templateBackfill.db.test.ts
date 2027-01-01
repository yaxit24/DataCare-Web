import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listItems } from '../src/modules/masters/itemMaster.js';
import {
  DESKTOP_COLUMN_SETUP,
  UPDATE_COLUMN_SETUP,
} from '../src/modules/ops/desktopColumnSetup.js';
import { seedDemo } from '../src/modules/ops/demoSeed.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { listTagCancel } from '../src/modules/stock/tagCancel.js';
import { tagPrintSetup } from '../src/modules/stock/tagPrintScreen.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Win(2) verification round 1 (WIN2-VERIFY-1.md lanes V3 / V4).
 *
 * B233: the desktop's new-company branch copies company 01's nine PRINT_MAST rows (MS_YEAR.cs:1586), which Tag Print
 * lists, selecting BarPrint10 (UT_TAG_PRINT.cs:4925-4957, :5209). The web seeds them for a new company (B216); migration
 * 20261220110000_print_mast_backfill gives them to a company provisioned before.
 * B234: the same branch copies company 01's COL_MAST rows (MS_YEAR.cs:1572), by which Tag Cancel / Stock Adjust hide
 * BagWt, Color, Ght%, GhtWt (TR_TAG_CAN.cs:2710-2728). Provisioning now seeds them; migration
 * 20261220120000_col_mast_backfill gives them to a company provisioned before.
 * B236: the demo seed's items carry a unit, so Item master's Unit Name opens on GMS (MS_ITEM.cs:2861, :3631-3649).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'template-backfill';
const DEMO = 'template-backfill-demo';
const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
const scope = (coCode: string) => ({
  tenantId: TENANT,
  coCode,
  lcCode: '01',
  coYear: `${y}-${y + 1}`,
});

/** The migration's INSERT statement (the BEGIN/preflight/SET LOCAL around it need the migration role). */
const migrationInsert = (name: string) => {
  const body = readFileSync(
    new URL(`../../../packages/db/prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  )
    .split('\n')
    .filter((line) => !/^\s*--/.test(line))
    .join('\n');
  const start = body.indexOf('INSERT INTO');
  return body.slice(start, body.indexOf(';', start));
};
const PRINT_BACKFILL = migrationInsert('20261220110000_print_mast_backfill');
const COL_BACKFILL = migrationInsert('20261220120000_col_mast_backfill');
const PRINT_FILES = [
  ['QR', 'QrPrint10', 'T', 'Y'],
  ['RATE CUT', 'RateCutItmBill', 'F', 'Y'],
  ['SALES', 'SalesBillA4', 'M', 'Y'],
  ['SALES', 'SalesBillA4Gst', 'T', 'Y'],
  ['SALES', 'SalesBillHz', 'M', 'N'],
  ['SALES', 'SalesBillVr', 'M', 'N'],
  ['TAG', 'BarPrint10', 'F', 'Y'],
  ['TAG', 'BarSatoPrint', 'F', 'N'],
  ['WH SALES', 'WhSalesBill', 'F', 'Y'],
];

(enabled ? describe : describe.skip)(
  'template masters for existing companies (B233, B234, B236)',
  () => {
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
    const exec = (sql: string, ...args: unknown[]) =>
      withTenant(owner, TENANT, (tx: any) => tx.$executeRawUnsafe(sql, TENANT, ...args));
    const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
      withTenant(owner, TENANT, (tx: any) => tx.$queryRawUnsafe(sql, TENANT, ...args));
    const run = (statement: string) =>
      withTenant(runtime, TENANT, (tx: any) => tx.$executeRawUnsafe(statement)).then(Number);
    const printRows = async (co: string) =>
      (
        await query(
          `SELECT "PRINT_TYPE","PRINT_FILE","BOOK_TYPE","PRINT_SET_A" FROM "PRINT_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id`,
          co,
        )
      ).map((r) => [r.PRINT_TYPE, r.PRINT_FILE, r.BOOK_TYPE, r.PRINT_SET_A]);
    const colRows = async (co: string) =>
      (
        await query(
          `SELECT "BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO" FROM "COL_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id`,
          co,
        )
      ).map((r) => [r.BOOK_NAME, r.COL_NAME, r.COL_RPT, r.COL_NEW_NAME, r.YES_NO]);
    const template = DESKTOP_COLUMN_SETUP.map((row) => [...row]);

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe(TENANT);
      await wipe(DEMO);
      // 71: a company provisioned now. 72: provisioned before B216 / B234 (no print files, no column setup).
      // 73: provisioned before, with one print file and one column row of its own.
      for (const co of ['71', '72', '73']) await seedCompany(runtime, TENANT, co);
      await exec(`DELETE FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE" IN ('72','73')`);
      await exec(`DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE" IN ('72','73')`);
      await exec(
        `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","PRINT_FILE","BOOK_TYPE","PRINT_SET_A")
       VALUES ($1,'73','TAG','OwnLabel','F','Y')`,
      );
      await exec(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
       VALUES ($1,'73','TAG_CAN_DETL','BagWt','N','Bag','Y')`,
      );
    });
    afterAll(async () => {
      if (owner) {
        await wipe(TENANT);
        await wipe(DEMO);
      }
      await runtime?.$disconnect();
      await owner?.$disconnect();
    });

    it('B233 a new company has the nine print files and Tag Print selects BarPrint10', async () => {
      expect((await printRows('71')).sort()).toEqual([...PRINT_FILES].sort());
      const setup = await tagPrintSetup(runtime, scope('71'));
      expect(setup.files).toEqual(['BarPrint10', 'BarSatoPrint']);
      expect(setup.defaultFile).toBe('BarPrint10');
    });

    it('B233 the backfill gives an existing company the nine files once, and leaves a company with its own alone', async () => {
      const before = await tagPrintSetup(runtime, scope('72'));
      expect([before.files, before.defaultFile]).toEqual([[], '']);
      const company71 = await printRows('71');
      expect(await run(PRINT_BACKFILL)).toBe(9);
      expect((await printRows('72')).sort()).toEqual([...PRINT_FILES].sort());
      const after = await tagPrintSetup(runtime, scope('72'));
      expect(after.files).toEqual(['BarPrint10', 'BarSatoPrint']);
      expect(after.defaultFile).toBe('BarPrint10');
      expect(await printRows('73')).toEqual([['TAG', 'OwnLabel', 'F', 'Y']]);
      expect(await printRows('71')).toEqual(company71);
      // A second run inserts nothing.
      expect(await run(PRINT_BACKFILL)).toBe(0);
      expect(await printRows('72')).toHaveLength(9);
    });

    it('B234 a new company has the 371 template column rows and the row of the update (MS_UPDATE.cs:6353), so Tag Cancel / Stock Adjust hide BagWt, Color, Ght%, GhtWt', async () => {
      // Owner decision, 31 Dec: a company made on the web shows Lbr% on Sales.
      const provisioned = [...template, ...UPDATE_COLUMN_SETUP.map((row) => [...row])].map((row) =>
        row[0] === 'SALES' && row[1] === 'Lbr%' ? [...row.slice(0, 4), 'Y'] : row,
      );
      expect(await colRows('71')).toEqual(provisioned);
      for (const [mode, book] of [
        ['cancel', 'TGC'],
        ['adjust', 'SAJ'],
      ] as const) {
        const list = await listTagCancel(runtime, mode, { ...scope('71'), coBook: book });
        const hidden = list.columns.filter((c) => !c.visible).map((c) => c.name);
        expect(hidden, mode).toEqual(['BagWt', 'Color', 'Ght%', 'GhtWt', 'Lbr%', 'LCode', 'LotNo']);
        expect(list.columns.filter((c) => c.visible).map((c) => c.name)).toEqual(
          expect.arrayContaining(['Counter', 'Design', 'Fine', 'Size']),
        );
      }
      // Provisioning again adds nothing.
      await seedCompany(runtime, TENANT, '71');
      expect(await colRows('71')).toEqual(provisioned);
    });

    it('B234 the backfill gives an existing company the column setup once, and leaves a company with its own alone', async () => {
      const before = await listTagCancel(runtime, 'adjust', { ...scope('72'), coBook: 'SAJ' });
      expect(before.columns).toEqual([]);
      const company71 = await colRows('71');
      expect(await run(COL_BACKFILL)).toBe(371);
      expect(await colRows('72')).toEqual(template);
      const after = await listTagCancel(runtime, 'adjust', { ...scope('72'), coBook: 'SAJ' });
      expect(after.columns.filter((c) => !c.visible).map((c) => c.name)).toEqual(
        expect.arrayContaining(['BagWt', 'Ght%', 'GhtWt']),
      );
      expect(await colRows('73')).toEqual([['TAG_CAN_DETL', 'BagWt', 'N', 'Bag', 'Y']]);
      expect(await colRows('71')).toEqual(company71);
      expect(await run(COL_BACKFILL)).toBe(0);
      expect(await colRows('72')).toHaveLength(371);
    });

    it('B236 the demo items carry GMS, so Item master opens on GMS; an older demo database is put right on boot', async () => {
      const config = { seedDemo: true, demoPassword: 'demo-pass-B236', demoTenant: DEMO };
      await seedDemo(runtime, config);
      const units = async () =>
        (
          (await withTenant(owner, DEMO, (tx: any) =>
            tx.$queryRawUnsafe(
              `SELECT "IT_CODE",coalesce("UNIT_NAME",'') unit FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              DEMO,
            ),
          )) as any[]
        ).map((r: any) => [r.IT_CODE, r.unit]);
      expect((await units()).filter(([, unit]: string[]) => unit === '')).toEqual([]);
      expect(Object.fromEntries(await units())).toMatchObject({ GOLD: 'GMS', SILVR: 'GMS' });
      // B431: the demo customer is a party (main group below 3), so Balance TrFr carries the balance.
      const party = (await withTenant(owner, DEMO, (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT g."AC_GR" gr, g."AC_MAIN_GR" main FROM "AC_MAST" m
             JOIN "AC_GROUP" g ON g.tenant_id=m.tenant_id AND g."CO_CODE"=m."CO_CODE" AND g."AC_GR"=m."AC_GR"
            WHERE m.tenant_id=$1 AND m."CO_CODE"='01' AND m."AC_CODE"='CUST01'`,
          DEMO,
        ),
      )) as any[];
      expect(party).toEqual([{ gr: '20', main: '2' }]);
      const demoScope = { tenantId: DEMO, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
      // AddCboItem lists the distinct units ORDER BY UNIT_NAME and CLEAR_DATA selects index 0 (MS_ITEM.cs:3634, :2861).
      expect((await listItems(runtime, demoScope)).combos.units).toEqual(['GMS', 'PCS']);
      // A demo database seeded before B236 (NULL units) gets GMS on the next boot; an operator's own item is not touched.
      await withTenant(owner, DEMO, async (tx: any) => {
        await tx.$executeRawUnsafe(
          `UPDATE "ITEM_MAST" SET "UNIT_NAME"=NULL WHERE tenant_id=$1 AND "IT_CODE" IN ('GOLD','SILVR')`,
          DEMO,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","UNIT_NAME") VALUES ($1,'01','OWN1','OWN ITEM','KG')`,
          DEMO,
        );
      });
      expect((await listItems(runtime, demoScope)).combos.units[0]).toBe('');
      await seedDemo(runtime, config);
      expect(Object.fromEntries(await units())).toMatchObject({
        GOLD: 'GMS',
        SILVR: 'GMS',
        OWN1: 'KG',
      });
      expect((await listItems(runtime, demoScope)).combos.units).toEqual(['GMS', 'KG', 'PCS']);
    });
  },
);
