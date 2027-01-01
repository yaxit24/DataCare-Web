import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../src/modules/ops/demoSeed.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/** The demo seed gives each shop its own masters, also when it runs as the database owner, who sees every shop's rows. */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const SHOPS = ['demo-seed-one', 'demo-seed-two'];

(enabled ? describe : describe.skip)('the demo seed of two shops in one database', () => {
  let owner: PrismaClient;
  const wipe = async () => {
    const tables = await owner.$queryRawUnsafe<Array<{ t: string }>>(
      `SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables x
          ON x.table_schema=c.table_schema AND x.table_name=c.table_name AND x.table_type='BASE TABLE'
        WHERE c.table_schema='public' AND c.column_name='tenant_id'`,
    );
    for (const { t } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id = ANY($1::text[])`, SHOPS);
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await wipe();
  });
  afterAll(async () => {
    if (owner) await wipe();
    await owner?.$disconnect();
  });

  it('gives the second shop everything the first one has', async () => {
    for (const demoTenant of SHOPS)
      await seedDemo(owner, { seedDemo: true, demoPassword: `Mock-${randomUUID()}`, demoTenant });
    const rows = (tenant: string) =>
      owner.$queryRawUnsafe(
        `SELECT 'item' t,"IT_CODE"::text c FROM "ITEM_MAST" WHERE tenant_id=$1
         UNION ALL SELECT 'group',"GR_CODE"::text FROM "GROUP_MAST" WHERE tenant_id=$1
         UNION ALL SELECT 'party',"AC_CODE"::text FROM "AC_MAST" WHERE tenant_id=$1
         UNION ALL SELECT 'year',"CO_YEAR"::text FROM "YEAR_MAST" WHERE tenant_id=$1
         UNION ALL SELECT 'user',"LOGIN_NAME"::text FROM "LOGIN_MAST" WHERE tenant_id=$1 ORDER BY 1,2`,
        tenant,
      );
    const first = await rows(SHOPS[0]!);
    expect(first).toEqual(
      expect.arrayContaining([
        { t: 'item', c: 'GOLD' },
        { t: 'party', c: 'CUST01' },
        { t: 'user', c: 'admin' },
      ]),
    );
    expect(await rows(SHOPS[1]!)).toEqual(first);
  });
});
