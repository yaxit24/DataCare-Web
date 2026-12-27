import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { applyLiteImport, previewLiteImport } from '../src/modules/utilities/dataImport.js';

/**
 * Other → Data Import, Lite Soft, with a real Access file and the real reader (mdb-reader in its worker); the other
 * import tests read table fixtures. The file is a Jet 4 database with invented data, made on Windows by
 * orchestration/compare/lab/litesoft-synthetic/make_litesoft_synthetic.py; the expected values are worked out from the
 * rows that script inserts and UT_IMPORT.cs.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'data-import-real-file';
const CO = '01';
const lab = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../orchestration/compare/lab/litesoft-synthetic',
);
const file = (name: string) => ({ name, bytes: new Uint8Array(readFileSync(resolve(lab, name))) });

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const rows = (sql: string, ...p: unknown[]) =>
  owner.$queryRawUnsafe(sql, TENANT, ...p) as Promise<any[]>;
const scope = {
  tenantId: TENANT,
  coCode: CO,
  lcCode: '01',
  coYear: '2026-2027',
  user: 'importer',
};

async function wipe() {
  const tables = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public' GROUP BY table_name`,
  )) as { table_name: string }[];
  for (const t of tables)
    await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, TENANT);
}

describe.skipIf(!RUN)('Data Import (Lite Soft) of a real Access file', () => {
  const fixtureReader = process.env.DATACARE_IMPORT_FIXTURE_READER;
  beforeAll(async () => {
    delete process.env.DATACARE_IMPORT_FIXTURE_READER;
    await wipe();
    await seedCompany(runtime, TENANT, CO);
    // The import takes the rows of the session's year; the file is of 2026-2027, whatever today is.
    await rows(
      `UPDATE "YEAR_MAST" SET "CO_YEAR"='2026-2027',"OP_DATE"='2026-04-01',"CL_DATE"='2027-03-31' WHERE tenant_id=$1 AND "CO_CODE"='01' RETURNING 1`,
    );
  });
  afterAll(async () => {
    if (fixtureReader !== undefined) process.env.DATACARE_IMPORT_FIXTURE_READER = fixtureReader;
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('names an address longer than its column and imports nothing of that file', async () => {
    const p = await previewLiteImport(runtime, scope, file('litesoft-synthetic-overlong.mdb'));
    expect(p.errors.map((e) => JSON.stringify(e)).join()).toContain('00114');
    await expect(
      applyLiteImport(runtime, scope, file('litesoft-synthetic-overlong.mdb'), p.previewHash, {
        acknowledgeSkipped: true,
      }),
    ).rejects.toThrow();
    expect(await rows(`SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1`)).toEqual([]);
  });

  it('imports the accounts, openings, items, tags and loose stock of company 01', async () => {
    const mdb = file('litesoft-synthetic.mdb');
    const p = await previewLiteImport(runtime, scope, mdb);
    expect(p.errors).toEqual([]);
    expect(p.refusal).toBeNull();
    const r = await applyLiteImport(runtime, scope, mdb, p.previewHash, {
      acknowledgeSkipped: true,
    });
    expect(r.message).toBe('Process Are Complete....');

    const accounts = await rows(
      `SELECT btrim("AC_CODE") code FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME" LIKE 'M1 %' ORDER BY 1`,
    );
    // 00101 to 00113; the second company's 00101 stays out.
    expect(accounts.map((a) => a.code)).toEqual(
      Array.from({ length: 13 }, (_, i) => `00${101 + i}`),
    );

    // Sum(CR - DR) and the signed fine up to the closing date (UT_IMPORT.cs:4333-4350): 00108 nets to nothing, 00112
    // is after the year, 00111's money and gold cancel in the desktop's one HAVING sum.
    const openings = await rows(
      `SELECT btrim("AC_CODE") code,"OP_AMT"::float8 amt,"OP_SIGN" s,"FINE_BAL"::float8 gold,"FINE_SIGN" gs,
              "SL_FINE_BAL"::float8 silver,"SL_FINE_SIGN" ss
         FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE" BETWEEN '00101' AND '00113' ORDER BY 1`,
    );
    const side = (value: number, sign: string) => (value ? `${value} ${sign}` : '');
    expect(
      openings.map((o) =>
        [o.code, side(o.amt, o.s), side(o.gold, o.gs), side(o.silver, o.ss)].join('|'),
      ),
    ).toEqual([
      '00106|12500.5 C||',
      '00107|8400.25 D||',
      '00109||12.345 C|',
      '00110|||250.5 D',
      '00113|749.9 C|4.25 C|100 C',
    ]);

    const items = await rows(
      `SELECT btrim("IT_CODE") code FROM "ITEM_MAST" WHERE tenant_id=$1 AND ("IT_CODE" LIKE 'M1%' OR "IT_CODE"='C2GR') ORDER BY 1`,
    );
    expect(items.map((i) => i.code)).toEqual(['M1CZ', 'M1DI', 'M1GC', 'M1GR', 'M1SL', 'M1ST']);

    // Last year's M1T099 and the other company's C2T001 stay out. M1T004 has two rows in the file and comes twice, as
    // the desktop wrote it from this file (orchestration/compare/findings/WIN2-REALDATA-R5.md, BAR_DETL).
    const tags = await rows(
      `SELECT btrim("TAG_NO") tag,"ITM_GWT"::float8 gross,"ITM_NWT"::float8 net FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY 1`,
    );
    expect(tags).toEqual([
      { tag: 'M1T001', gross: 8.45, net: 7.95 },
      { tag: 'M1T002', gross: 5, net: 5 },
      { tag: 'M1T003', gross: 52.3, net: 50 },
      { tag: 'M1T004', gross: 3.2, net: 3 },
      { tag: 'M1T004', gross: 3.2, net: 3 },
    ]);

    // Loose stock: 20.5 - 5.25, 1000 - 250.75, 100 pieces; the item that nets to nothing is not written.
    const loose = await rows(
      `SELECT btrim("IT_CODE") code,"ITM_PCS"::float8 pcs,"ITM_NWT"::float8 net FROM "ITM_OPBL" WHERE tenant_id=$1 ORDER BY 1`,
    );
    expect(loose).toEqual([
      { code: 'M1CZ', pcs: 100, net: 0 },
      { code: 'M1GC', pcs: 1, net: 15.25 },
      { code: 'M1SL', pcs: 0, net: 749.25 },
    ]);
  });
});
