import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { snapshotTenant, diffTenant, tenantTables } from './support/tenantSnapshot.js';
import {
  getCompanyLockDate,
  setCompanyLockDate,
  LOCK_DATE_SET_MESSAGE,
} from '../src/modules/masters/companyLockDate.js';
import { assertPeriodOpen } from '../src/modules/posting/posting.js';

const tenant = 'wpc1-lock-date';
const foreign = 'wpc1-lock-date-foreign';

describe('Company Lock Date (MS_COMPANY.cs:7253-7264, B11/G40)', () => {
  let db: PrismaClient;
  let runtime: PrismaClient;
  const wipe = async () => {
    for (const table of await tenantTables(db))
      await db.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE tenant_id IN ($1,$2)`,
        tenant,
        foreign,
      );
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    runtime = new PrismaClient();
    db = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await wipe();
    for (const t of [tenant, foreign])
      for (const co of ['01', '02'])
        await db.$executeRawUnsafe(
          'INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,$2)',
          t,
          co,
        );
  });
  afterAll(async () => {
    if (!db) return;
    await wipe();
    await runtime.$disconnect();
    await db.$disconnect();
  });

  it('starts blank, sets only the session company, and the voucher gate then refuses', async () => {
    expect(await getCompanyLockDate(runtime, tenant, '01')).toEqual({ lockDate: '' });
    const before = await snapshotTenant(db, tenant);
    const out = await setCompanyLockDate(runtime, tenant, '01', '2026-03-31');
    expect(out).toEqual({ lockDate: '2026-03-31', message: LOCK_DATE_SET_MESSAGE });
    expect(LOCK_DATE_SET_MESSAGE).toBe('Lock Date Is Set...');
    expect(await getCompanyLockDate(runtime, tenant, '01')).toEqual({ lockDate: '2026-03-31' });
    // Only CO_SET company 01 of this tenant changed.
    const diff = diffTenant(before, await snapshotTenant(db, tenant));
    expect(Object.keys(diff.added)).toEqual(['CO_SET']);
    expect(Object.keys(diff.removed)).toEqual(['CO_SET']);
    expect(diff.added.CO_SET).toHaveLength(1);
    expect(await getCompanyLockDate(runtime, tenant, '02')).toEqual({ lockDate: '' });
    expect(await getCompanyLockDate(runtime, foreign, '01')).toEqual({ lockDate: '' });

    const post = (vchDate: string) =>
      db.$transaction((tx: any) =>
        assertPeriodOpen(tx, tenant, {
          ledger: { lines: [{ CO_CODE: '01', VCH_DATE: vchDate }] },
        } as any),
      );
    await expect(post('2026-03-31')).rejects.toThrow(
      'You Cant Save and Delete This Voucher Becouse Lock Date is = 31/03/2026 ....',
    );
    await expect(post('2026-04-01')).resolves.toBeUndefined();
  });

  it('refuses an invalid date without writing, and a company without settings', async () => {
    const before = await snapshotTenant(db, tenant);
    for (const bad of ['', '31/03/2026', '2026-02-30', undefined])
      await expect(setCompanyLockDate(runtime, tenant, '01', bad)).rejects.toThrow(
        'Date Not Valid...',
      );
    await expect(setCompanyLockDate(runtime, tenant, '01', '2026-13-01')).rejects.toThrow(
      'Month Not Valid...',
    );
    await expect(setCompanyLockDate(runtime, tenant, '09', '2026-04-01')).rejects.toThrow(
      'Company settings are unavailable',
    );
    expect(diffTenant(before, await snapshotTenant(db, tenant))).toEqual({
      added: {},
      removed: {},
    });
  });
});
