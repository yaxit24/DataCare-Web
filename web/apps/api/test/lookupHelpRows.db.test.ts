import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOOKUP_MAX_ROWS, lookup, lookupRowLimit } from '../src/modules/masters/lookup.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U125: F1 in a code box opens MS_HELP over the box's whole help query (the party help lists every account of the
 * company, TR_PURC.cs:14634-14657), and the help searches those rows (MS_HELP.cs:1745-1852). The web help reads the
 * rows from the box's lookup, which answered at most 50, so a party past the 50th code could not be found. The lookup
 * now answers up to LOOKUP_MAX_ROWS for the help, still within the company and the tenant (forced RLS); the type-ahead
 * (20) and the report selectors (50) get what they got before.
 */
describe('lookupRowLimit', () => {
  it('keeps what the callers ask for, the type-ahead 20 and the report selectors 50 included', () => {
    expect(lookupRowLimit(20)).toBe(20);
    expect(lookupRowLimit(50)).toBe(50);
    expect(lookupRowLimit(60)).toBe(60);
    expect(lookupRowLimit(LOOKUP_MAX_ROWS)).toBe(LOOKUP_MAX_ROWS);
  });
  it('stops at the help limit', () => {
    expect(LOOKUP_MAX_ROWS).toBe(5000);
    expect(lookupRowLimit(LOOKUP_MAX_ROWS + 1)).toBe(LOOKUP_MAX_ROWS);
  });
  it('a missing, zero, negative or non-numeric limit is the type-ahead 20 (a negative LIMIT is a SQL error)', () => {
    for (const limit of [undefined, 0, -5, Number.NaN, 'x']) expect(lookupRowLimit(limit)).toBe(20);
    expect(lookupRowLimit(2.7)).toBe(2);
  });
});

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'lookup-help-rows';
const OTHER_TENANT = 'lookup-help-rows-b';
const CO = '93';

(enabled ? describe : describe.skip)('the F1 help reads every row of the lookup (U125)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    for (const tid of [TENANT, OTHER_TENANT])
      await exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1`, tid);
  };
  const account = (tid: string, co: string, code: string, name: string) =>
    exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CITY","AC_MOBILE")
       VALUES($1,$2,'01',$3,$4,'E1','SURAT','9000000000')`,
      tid,
      co,
      code,
      name,
    );
  const codes = Array.from({ length: 60 }, (_, i) => `H${String(i + 1).padStart(4, '0')}`);

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    for (const [i, code] of codes.entries()) await account(TENANT, CO, code, `HELP PARTY ${i + 1}`);
    await account(TENANT, '92', 'H9001', 'OTHER COMPANY PARTY');
    await account(OTHER_TENANT, CO, 'H9002', 'OTHER TENANT PARTY');
  });
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it("the help's request answers all 60 accounts of the company, none of another company or tenant", async () => {
    const rows = await lookup(runtime, TENANT, 'accounts', '', CO, LOOKUP_MAX_ROWS);
    expect(rows.map((r) => r.code)).toEqual(codes);
    expect(rows[0]).toMatchObject({ code: 'H0001', name: 'HELP PARTY 1', AC_CITY: 'SURAT' });
  });

  it('the type-ahead and the report selectors still get 20 and 50 rows', async () => {
    expect(await lookup(runtime, TENANT, 'accounts', '', CO, 20)).toHaveLength(20);
    expect(await lookup(runtime, TENANT, 'accounts', '', CO, 50)).toHaveLength(50);
    expect(await lookup(runtime, TENANT, 'accounts', 'H005', CO, LOOKUP_MAX_ROWS)).toHaveLength(10);
  });
});
