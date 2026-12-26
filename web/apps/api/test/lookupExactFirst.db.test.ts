import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lookup, lookupAvailableTags } from '../src/modules/masters/lookup.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B140: Enter in a code box takes the code that was typed. The desktop looks the typed code up exactly first
 * (`AC_CODE = <typed>`, TR_PURC.cs:14628-14630; TR_SALE.cs:17699-17701) and lists the other rows only when nothing
 * matches. The web's type-ahead matches `%text%` and ordered by code, so with items BRNG and RNG the typed code RNG came
 * second and Enter on the open list took BRNG. The row whose code is the typed text now leads the list (the help,
 * `help=Y`, keeps the desktop query's own ORDER BY).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'lookup-exact-first';
/** A company of its own, nothing provisioned, so every row is the test's. */
const CO = '96';

(enabled ? describe : describe.skip)(
  'the type-ahead puts the exactly typed code first (B140)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
    };
    const codes = (rows: Array<Record<string, unknown>>) => rows.map((row) => String(row.code));

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      // The row's own example: the typed RNG with BRNG (and ARNG) sorting before it.
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME")
       VALUES ($1,$2,'ARNG','A RING'),($1,$2,'BRNG','B RING'),($1,$2,'RNG','RING'),($1,$2,'RNGX','RING X'),
              ($1,$2,'ZZ1','NAME HOLDS RNG')`,
        TENANT,
        CO,
      );
      // Party codes the desktop numbers: 00045 is a code of its own, 100045 and 000450 merely contain it.
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,$2,'01','000450','CONTAINS 1','E9'),($1,$2,'01','00045','THE CODE','E9'),
              ($1,$2,'01','100045','CONTAINS 2','E9'),($1,$2,'01','00046','OTHER','E9')`,
        TENANT,
        CO,
      );
      // Sixty-five codes of five characters that end in 9 and sort before the code 9 itself (IT_CODE is five wide): without
      // the exact code first, 9 would fall outside the first 20 rows.
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME")
       SELECT $1,$2,lpad(i::text,4,'0')||'9','LONG '||i FROM generate_series(1,65) i`,
        TENANT,
        CO,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME") VALUES ($1,$2,'9','THE ONE')`,
        TENANT,
        CO,
      );
      // Tags: the typed tag number leads the list of tags in stock (rows the web made, TAG_STOCK).
      await exec(
        `INSERT INTO "TAG_STOCK"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","ITM_PCS")
       VALUES ($1,$2,'01','01',1,1),($1,$2,'01','1',1,1),($1,$2,'01','11',1,1)`,
        TENANT,
        CO,
      );
    });
    afterAll(async () => {
      await wipe();
      await owner.$disconnect();
      await runtime.$disconnect();
    });

    it('items: the typed code leads although codes that contain it sort first', async () => {
      const rows = await lookup(runtime, TENANT, 'items', 'RNG', CO, 20);
      expect(codes(rows)[0]).toBe('RNG');
      // The other matches follow in code order, the exact one not repeated.
      expect(codes(rows).slice(1)).toEqual(['ARNG', 'BRNG', 'RNGX', 'ZZ1']);
    });
    it('the match ignores case and the spaces around the typed text', async () => {
      expect(codes(await lookup(runtime, TENANT, 'items', ' rng ', CO, 20))[0]).toBe('RNG');
    });
    it('accounts: 00045 leads 000450 and 100045', async () => {
      const rows = await lookup(runtime, TENANT, 'accounts', '00045', CO, 20);
      expect(codes(rows)).toEqual(['00045', '000450', '100045']);
    });
    it('the exact code is in the first 20 even when 65 other rows that contain the text sort before it', async () => {
      const rows = await lookup(runtime, TENANT, 'items', '9', CO, 20);
      expect(rows).toHaveLength(20);
      expect(codes(rows)[0]).toBe('9');
      expect(codes(rows)[1]).toBe('00019');
    });
    it('no exact code: the order is the code order, as before', async () => {
      const rows = await lookup(runtime, TENANT, 'items', 'RN', CO, 20);
      expect(codes(rows)).toEqual(['ARNG', 'BRNG', 'RNG', 'RNGX', 'ZZ1']);
    });
    it('the help (help=Y) keeps the desktop query order and lists every row', async () => {
      const rows = await lookup(runtime, TENANT, 'items', '', CO, null, { help: true });
      expect(rows.length).toBe(71);
      // The item help is ordered by name (itemHelpTx), not by code.
      expect(String(rows[0]?.name)).toBe('A RING');
    });
    it('tags in stock: the typed tag number leads', async () => {
      const rows = await lookupAvailableTags(runtime, TENANT, '1', CO, 20, { lcCode: '01' });
      expect(codes(rows)).toEqual(['1', '01', '11']);
    });
    it('SAL-059: a TAG_STOCK row under another id is not a second piece of a tag in stock (TR_SALE.cs:12230-12234)', async () => {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","EMP_ISU")
       VALUES ($1,$2,'01','2026-2027','TOP','00001','RNG','700001',12,1,'N'),
              ($1,$2,'01','2026-2027','TOP','00001','RNG','700002',13,1,'N'),
              ($1,$2,'01','2026-2027','TOP','00001','RNG','700002',14,1,'N'),
              ($1,$2,'01','2026-2027','TOP','00001','RNG','700003',15,1,'N')`,
        TENANT,
        CO,
      );
      // 700003 has a tag record but no stock balance, so its TAG_STOCK row still stands for it.
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS")
       VALUES ($1,$2,'01','2026-2027','TOP','00001','RNG','700001',12,'+',1),
              ($1,$2,'01','2026-2027','TOP','00001','RNG','700002',13,'+',1),
              ($1,$2,'01','2026-2027','TOP','00001','RNG','700002',14,'+',1)`,
        TENANT,
        CO,
      );
      await exec(
        `INSERT INTO "TAG_STOCK"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","ITM_PCS")
       VALUES ($1,$2,'01','700001',5,1),($1,$2,'01','700003',6,1)`,
        TENANT,
        CO,
      );
      const rows = await lookupAvailableTags(runtime, TENANT, '70000', CO, 20, { lcCode: '01' });
      expect(rows.map((row) => [String(row.code), Number(row.VCH_SRNO)])).toEqual([
        ['700001', 12],
        ['700002', 13],
        ['700002', 14],
        ['700003', 6],
      ]);
    });
  },
);
