/**
 * A generic master whose key holds a date (Metal Rates, RATE_MAST: company, location, VCH_DATE, SR_NO) edits and deletes
 * the very row its own list returned (WP-P9). The list answers a date column as an ISO timestamp, and the key was compared
 * with it as text, so Save said "Record not found" and Delete said "Deleted" and removed nothing.
 */
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { MASTERS, RATE_MAST_CONFIG } from '../src/modules/masters/configs.js';
import {
  createMaster,
  deleteMaster,
  listMaster,
  updateMaster,
  writableColumns,
} from '../src/modules/masters/master.service.js';

const databaseDescribe = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
const TENANT = 'wpp9-date-key';
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01' };
const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const clean = () => owner.$executeRawUnsafe(`DELETE FROM "RATE_MAST" WHERE tenant_id=$1`, TENANT);
const stored = () =>
  owner.$queryRawUnsafe(
    `SELECT "VCH_DATE"::text d,"SR_NO"::int sr,"GR_RATE"::float8 rate FROM "RATE_MAST" WHERE tenant_id=$1 ORDER BY 1,2`,
    TENANT,
  );
/** The row as the screen sends it: the list went through JSON, and Update keeps the keys and the form's own columns. */
const listed = async (day: string) => {
  const rows = JSON.parse(
    JSON.stringify(await listMaster(runtime, scope, RATE_MAST_CONFIG)),
  ) as Record<string, unknown>[];
  const own = writableColumns(RATE_MAST_CONFIG);
  const row = rows.find((r) => String(r.VCH_DATE).startsWith(day))!;
  return Object.fromEntries(Object.entries(row).filter(([column]) => own.has(column)));
};
/**
 * The runtime client with index scans off, so the list reads the table in storage order as a large table does: the
 * primary key leads with tenant_id, and on a small table the planner walks it and hands back key order by luck (B396).
 */
const storageOrder = new Proxy(runtime, {
  get(target, prop, receiver) {
    if (prop !== '$transaction') return Reflect.get(target, prop, receiver);
    return (fn: (tx: any) => Promise<unknown>, options?: unknown) =>
      target.$transaction(async (tx: any) => {
        await tx.$executeRawUnsafe(
          "SELECT set_config('enable_indexscan','off',true), set_config('enable_bitmapscan','off',true), set_config('enable_indexonlyscan','off',true)",
        );
        return fn(tx);
      }, options as any);
  },
});
const D1 = '2026-04-01';
const D2 = '2026-04-02';
const D3 = '2026-04-03';

databaseDescribe('a master with a date in its key', () => {
  beforeEach(async () => {
    await clean();
    for (const [day, rate] of [
      [D1, '6100'],
      [D2, '6200'],
    ])
      await createMaster(runtime, scope, RATE_MAST_CONFIG, {
        VCH_DATE: day,
        SR_NO: '1',
        GR_CODE: 'G22',
        GR_RATE: rate,
      });
  });
  afterAll(async () => {
    await clean();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('saves the listed row, and only that date', async () => {
    const row = await listed(D1);
    await expect(
      updateMaster(runtime, scope, RATE_MAST_CONFIG, { ...row, GR_RATE: '6150' }),
    ).resolves.toEqual({ updated: true });
    expect(await stored()).toEqual([
      { d: D1, sr: 1, rate: 6150 },
      { d: D2, sr: 1, rate: 6200 },
    ]);
  });

  it('deletes the listed row, and only that date', async () => {
    const { CO_CODE, LC_CODE, VCH_DATE, SR_NO } = await listed(D1);
    await deleteMaster(runtime, scope, RATE_MAST_CONFIG, { CO_CODE, LC_CODE, VCH_DATE, SR_NO });
    expect(await stored()).toEqual([{ d: D2, sr: 1, rate: 6200 }]);
  });

  it('a typed date still finds its row, and the same date again is a duplicate', async () => {
    await updateMaster(runtime, scope, RATE_MAST_CONFIG, {
      VCH_DATE: D2,
      SR_NO: 1,
      GR_RATE: '6250',
    });
    expect(await stored()).toEqual([
      { d: D1, sr: 1, rate: 6100 },
      { d: D2, sr: 1, rate: 6250 },
    ]);
    const row = await listed(D1);
    await expect(createMaster(runtime, scope, RATE_MAST_CONFIG, row)).rejects.toMatchObject({
      name: 'DuplicateKeyError',
    });
  });

  it('the list keeps key order after an Update, and its LIMIT cuts the same rows (B396)', async () => {
    // Saved out of key order, so storage order is not key order.
    await clean();
    for (const [day, rate] of [
      [D3, '6300'],
      [D1, '6100'],
      [D2, '6200'],
    ])
      await createMaster(runtime, scope, RATE_MAST_CONFIG, {
        VCH_DATE: day,
        SR_NO: '1',
        GR_CODE: 'G22',
        GR_RATE: rate,
      });
    const days = async (limit?: number) =>
      (await listMaster(storageOrder, scope, RATE_MAST_CONFIG, limit)).map((r) =>
        JSON.stringify(r.VCH_DATE).slice(1, 11),
      );
    expect(await days()).toEqual([D1, D2, D3]);
    await updateMaster(runtime, scope, RATE_MAST_CONFIG, {
      ...(await listed(D1)),
      GR_RATE: '6150',
    });
    expect({ all: await days(), firstTwo: await days(2) }).toEqual({
      all: [D1, D2, D3],
      firstTwo: [D1, D2],
    });
  });

  it('every generic master with a date-typed key is covered here: Metal Rates alone', async () => {
    const dated: string[] = [];
    for (const config of Object.values(MASTERS)) {
      const types = (await owner.$queryRawUnsafe(
        `SELECT column_name c FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 AND column_name = ANY($2::text[]) AND data_type ~ '^(date|time)'`,
        config.table,
        config.keyColumns,
      )) as { c: string }[];
      dated.push(...types.map((t) => `${config.table}.${t.c}`));
    }
    expect([...new Set(dated)]).toEqual(['RATE_MAST.VCH_DATE']);
  });
});
