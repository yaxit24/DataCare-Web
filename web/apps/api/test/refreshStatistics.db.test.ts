import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { refreshStatistics } from '../src/modules/ops/refreshStatistics.js';
import { dataRefresh } from '../src/modules/utilities/dataRefresh.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B437: PostgreSQL lets only a table's owner count it. For the app's own role ANALYZE was skipped with a warning and no error,
 * and Data Refresh said "ANALYZE completed".
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'b437-statistics';
const ROWS = 3000;

(RUN ? describe : describe.skip)('the planner statistics (B437)', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const clean = () =>
    owner.$executeRawUnsafe(`DELETE FROM "DESIGN_MAST" WHERE tenant_id=$1`, TENANT);
  /** What PostgreSQL believes the table holds; the test makes it forget, as a table is that was never counted. */
  const believed = async () => {
    const rows = await owner.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT reltuples::int AS n FROM pg_class WHERE oid='public."DESIGN_MAST"'::regclass`,
    );
    return rows[0]!.n;
  };
  const forget = () =>
    owner.$executeRawUnsafe(
      `UPDATE pg_class SET reltuples=-1 WHERE oid='public."DESIGN_MAST"'::regclass`,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    await clean();
    await owner.$executeRawUnsafe(
      `INSERT INTO "DESIGN_MAST"(tenant_id,"CO_CODE","DESIGN_NO")
       SELECT $1,'01','D'||n FROM generate_series(1,${ROWS}) n`,
      TENANT,
    );
  });
  afterAll(async () => {
    await clean();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it('counts the tables for the role of the app, which may not count them itself', async () => {
    await forget();
    await runtime.$executeRawUnsafe('ANALYZE "DESIGN_MAST"');
    expect(await believed()).toBe(-1);
    expect(await refreshStatistics(runtime, TENANT)).toBeGreaterThan(100);
    expect(await believed()).toBeGreaterThanOrEqual(ROWS);
  });

  it('Data Refresh says so only when it was done', async () => {
    await forget();
    const scope = { tenantId: TENANT, coCode: '01' };
    const done = await dataRefresh(runtime, scope);
    expect(done.analyzed).toBe(true);
    expect(done.checks.at(-1)).toMatchObject({
      ok: true,
      detail: expect.stringMatching(/^\d+ tables counted$/),
    });
    expect(await believed()).toBeGreaterThanOrEqual(ROWS);

    const refused = `REVOKE EXECUTE ON FUNCTION public.datacare_refresh_statistics() FROM app_user`;
    await owner.$executeRawUnsafe(refused);
    try {
      const not = await dataRefresh(runtime, scope);
      expect(not.analyzed).toBe(false);
      expect(not.checks.at(-1)).toMatchObject({ ok: false, detail: 'not done' });
    } finally {
      await owner.$executeRawUnsafe(
        `GRANT EXECUTE ON FUNCTION public.datacare_refresh_statistics() TO app_user`,
      );
    }
  });

  it('leaves out a table that somebody holds instead of waiting for it', async () => {
    await forget();
    await owner.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('LOCK TABLE "DESIGN_MAST" IN SHARE ROW EXCLUSIVE MODE');
        expect(await refreshStatistics(runtime, TENANT)).toBeGreaterThan(100);
      },
      { timeout: 60_000 },
    );
    expect(await believed()).toBe(-1);
  });
});
