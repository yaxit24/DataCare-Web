import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U158: the Gst prints read `@VchNo = BOOK_SR_NAME & "-" & VCH_NO` (Gstr_1.xml:311). The desktop copies every installer
 * template BOOK_DATA row into a new company (MS_YEAR.cs:1504, :1563-1566), so its in-use tax sale book 026 Gold Tax
 * Invoice prints T1-00001 (C7-gst-gstr1-nosection-desk.png). The web provisioned its own SL book without a series and the
 * Gstr 1 print read -00001 (C7-rt-gst-print-gstr1-web.png). Template series of the families the web seeds
 * (web/apps/api/test/fixtures/desktop-template/BOOK_DATA.json): 026 SALES 'T1', 375 OTH INC 'OI', 355 OTH EXP 'OE',
 * 405 FINE SALE 'FS', 410 FINE PURC 'FP'. Migration 20261221120000_seeded_book_series fills a blank series on an existing
 * company's web book and keeps one the operator set.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'u158-book-series';
const MIG = 'u158-book-series-mig';
const SERIES = { SL: 'T1', OIN: 'OI', OEX: 'OE', FSL: 'FS', FPR: 'FP' } as const;
const template = JSON.parse(
  readFileSync(new URL('./fixtures/desktop-template/BOOK_DATA.json', import.meta.url), 'utf8'),
) as Array<Record<string, unknown>>;
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261221120000_seeded_book_series/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const migrationUpdate = (() => {
  const body = migration
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
  const start = body.indexOf('UPDATE "BOOK_DATA"');
  return body.slice(start, body.indexOf(';', start));
})();

(enabled ? describe : describe.skip)('U158 web-provisioned books carry the desktop series', () => {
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
  const series = async (tenant: string, co: string): Promise<Record<string, string | null>> => {
    const rows: Array<{ book: string; sr: string | null }> = await withTenant(
      owner,
      tenant,
      (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT btrim("CO_BOOK") book, "BOOK_SR_NAME" sr FROM "BOOK_DATA"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("CO_BOOK") = ANY($3::text[]) ORDER BY 1`,
          tenant,
          co,
          [...Object.keys(SERIES), '041'],
        ),
    );
    return Object.fromEntries(rows.map((r) => [r.book, r.sr]));
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(TENANT);
    await wipe(MIG);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(TENANT);
      await wipe(MIG);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('the expected series are the installer template rows of the same family', () => {
    const of = (code: string) => template.find((r) => r.CO_BOOK === code)?.BOOK_SR_NAME;
    expect([of('026'), of('375'), of('355'), of('405'), of('410')]).toEqual([
      SERIES.SL,
      SERIES.OIN,
      SERIES.OEX,
      SERIES.FSL,
      SERIES.FPR,
    ]);
    // 041 Gold Purchase Tax, the template's tax purchase book, has no series: the web's 041 keeps none.
    expect(of('041') ?? '').toBe('');
  });

  it('provisioning writes the series on SL, OIN, OEX, FSL and FPR', async () => {
    await seedCompany(runtime, TENANT, '01', { lcCode: '01' });
    expect(await series(TENANT, '01')).toEqual({ ...SERIES, '041': null });
  });

  it('migration 20261221120000_seeded_book_series fills a blank series, keeps the operator one; a second run changes nothing', async () => {
    for (const co of ['81', '82']) await seedCompany(runtime, MIG, co);
    // As provisioning left them before U158: no series. '82' SL carries the operator's own 'ZZ'.
    await exec(
      MIG,
      `UPDATE "BOOK_DATA" SET "BOOK_SR_NAME"=NULL WHERE tenant_id=$1 AND btrim("CO_BOOK") = ANY($2::text[])`,
      Object.keys(SERIES),
    );
    await exec(
      MIG,
      `UPDATE "BOOK_DATA" SET "BOOK_SR_NAME"='ZZ' WHERE tenant_id=$1 AND "CO_CODE"='82' AND "CO_BOOK"='SL'`,
    );
    // A blank series on a book of another family under the same code is not a web book of that family.
    await exec(
      MIG,
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='SALES X' WHERE tenant_id=$1 AND "CO_CODE"='82' AND "CO_BOOK"='FSL'`,
    );
    const run = () =>
      withTenant(runtime, MIG, (tx: any) =>
        tx.$executeRawUnsafe(migrationUpdate),
      ) as Promise<number>;
    expect(Number(await run())).toBe(5 + 3);
    expect(await series(MIG, '81')).toEqual({ ...SERIES, '041': null });
    expect(await series(MIG, '82')).toEqual({ ...SERIES, SL: 'ZZ', FSL: null, '041': null });
    expect(Number(await run())).toBe(0);
    expect(migration).toContain('rolsuper OR rolbypassrls');
    expect(migration).toContain('SET LOCAL row_security=off;');
  });
});
