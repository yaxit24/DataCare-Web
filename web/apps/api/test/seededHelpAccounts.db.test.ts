import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { groupAccounts } from '../src/modules/masters/groupMaster.js';
import { taxAccounts } from '../src/modules/masters/taxMaster.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G33 (N58): the Tax and Group masters' account helps of a freshly provisioned company are not empty.
 *
 * - Tax header Ac Code (tTaxAcCode_KeyDown, MS_TAX.cs:2026-2063, list at :2039): account group 12 and account 00013.
 * - Tax component Ac Code (TEXT_ENTRY_KeyDown, MS_TAX.cs:1248-1268): every account by name.
 * - Group Sales Ac (tSalesAc_KeyDown, MS_GROUP.cs:2195-2231): account group 25 without 00099; Purchase Ac (:2233-2269):
 *   account group 30.
 * Without such accounts the operator of a new company meets an empty help on the first Group or Tax entry.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'seeded-help-accounts';
const CO = '94';

(enabled ? describe : describe.skip)('account helps of a seeded company (Group, Tax)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const scope = { tenantId, coCode: CO, lcCode: '01' };
  const wipe = async () => {
    const tables = (await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
    )) as { table_name: string }[];
    for (const t of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, CO);
  });
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('lists group 12 accounts for the Tax header help', async () => {
    const rows = await taxAccounts(runtime, scope as any, 'header', '');
    expect(rows.length).toBeGreaterThan(0);
    // TDS is 00013 of a company made on the web (B405).
    for (const row of rows) expect(row.group === '12' || row.code === 'TDS', row.code).toBe(true);
    expect(rows.map((row) => row.code)).toContain('TDS');
  });

  it('lists accounts for the Tax component help', async () => {
    expect((await taxAccounts(runtime, scope as any, 'component', '')).length).toBeGreaterThan(0);
  });

  it('lists group 25 accounts for Sales Ac and group 30 accounts for Purchase Ac', async () => {
    const sale = await groupAccounts(runtime, scope as any, 'sale', '');
    const purchase = await groupAccounts(runtime, scope as any, 'purchase', '');
    expect(sale.length).toBeGreaterThan(0);
    expect(sale.every((row) => row.group === '25' && row.code !== '00099')).toBe(true);
    expect(purchase.length).toBeGreaterThan(0);
    expect(purchase.every((row) => row.group === '30')).toBe(true);
  });
});
