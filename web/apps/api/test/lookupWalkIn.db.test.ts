import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isWalkInAccount } from '../src/modules/masters/walkInParty.js';
import { lookup } from '../src/modules/masters/lookup.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T4F, U221: the Wh Sales and Tour Sales Party box sends the cursor to the party NAME only for the walk-in
 * (counter) party, the one account whose name the operator types: `tAcCode.Text == "00045"` (TR_WH_SALE.cs:14683-14686,
 * TR_TOUR_SALE.cs:12362). 00045 is the desktop installer chart's CASH SALES A/C; a web-provisioned company holds the
 * role as WALKIN (seedCompany.ts SYSTEM_ACCOUNTS), the account a Lite import maps 00045 to (dataImportLite.ts). The
 * lookup says which account that is (`isWalkIn`), so the form no longer carries the codes.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wp-t4f-walkin';

describe('isWalkInAccount', () => {
  it('names the installer account and its web account, whatever the case or padding', () => {
    for (const code of ['00045', 'WALKIN', ' walkin ', '00045 '])
      expect(isWalkInAccount(code), code).toBe(true);
    for (const code of ['', '00046', 'WHCUST', 'WALKIN2', null, undefined, 45])
      expect(isWalkInAccount(code), String(code)).toBe(false);
  });
});

(enabled ? describe : describe.skip)(
  'the account lookup says which account is the walk-in party',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    const wipe = async () => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, TENANT, '01');
      await owner.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','00045','CASH SALES A/C','20'),($1,'01','01','WHCUST','Wholesale Customer','20'),
              ($1,'01','01','WALKIN2','Not the walk-in','20')`,
        TENANT,
      );
    });
    afterAll(async () => {
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    const flags = (rows: Array<Record<string, unknown>>) =>
      Object.fromEntries(
        rows
          .filter((r) => ['00045', 'WALKIN', 'WHCUST', 'WALKIN2'].includes(String(r.code)))
          .map((r) => [String(r.code), r.isWalkIn]),
      );

    it('the F1 help (the desktop party help) carries the flag', async () => {
      const rows = await lookup(runtime, TENANT, 'accounts', '', '01', null, {
        lcCode: '01',
        help: true,
      });
      expect(flags(rows)).toEqual({ '00045': true, WALKIN: true, WHCUST: false, WALKIN2: false });
    });

    it('the type-ahead, the typed-code resolution of the box, carries the flag', async () => {
      const find = async (term: string) =>
        flags(await lookup(runtime, TENANT, 'accounts', term, '01', 20, { lcCode: '01' }));
      expect(await find('WALKIN')).toEqual({ WALKIN: true, WALKIN2: false });
      expect(await find('00045')).toEqual({ '00045': true });
      expect(await find('WHCUST')).toEqual({ WHCUST: false });
    });
  },
);
