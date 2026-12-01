import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { tenantTables } from './support/tenantSnapshot.js';
import { listScopeBooks } from '../src/modules/auth/businessScope.js';
import { resolveBookPolicyTx } from '../src/modules/shared/bookPolicy.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';

const tenant = 'wpc1-cur-use';

/** B21: a desktop book is in use only when CUR_USE = 'Y' (DC_Main.cs:1495-1503 CurBookHelp). */
describe('book in use: CUR_USE = Y only (B21)', () => {
  let db: PrismaClient;
  let runtime: PrismaClient;
  const wipe = async () => {
    for (const table of await tenantTables(db))
      await db.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenant);
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    runtime = new PrismaClient();
    db = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await wipe();
    const books: Array<[string, string | null]> = [
      ['101', 'Y'],
      ['102', 'N'],
      ['103', ''],
      ['104', null],
      ['105', 'y'],
    ];
    for (const [code, use] of books)
      await db.$executeRawUnsafe(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE")
         VALUES ($1,'01','01',$2,$3,'VCH','SALES','O',$4)`,
        tenant,
        code,
        `BOOK ${code}`,
        use,
      );
  });
  afterAll(async () => {
    if (!db) return;
    await wipe();
    await runtime.$disconnect();
    await db.$disconnect();
  });

  it('lists only books whose CUR_USE is Y; blank and NULL are not in use', async () => {
    const books = await listScopeBooks(runtime, {
      tenantId: tenant,
      coCode: '01',
      lcCode: '01',
      mainBooks: ['SALES'],
    });
    expect(books.map((b) => b.CO_BOOK).sort()).toEqual(['101', '105']);
  });

  it('the book policy refuses a blank-CUR_USE book as not found', async () => {
    const policy = (coBook: string) =>
      withTxBudget(runtime, tenant, 'read', (tx: any) =>
        resolveBookPolicyTx(
          tx,
          { tenantId: tenant, coCode: '01', lcCode: '01', coYear: '2024-2025', coBook },
          'SALES',
        ),
      );
    await expect(policy('101')).resolves.toMatchObject({ coBook: '101' });
    for (const code of ['102', '103', '104'])
      await expect(policy(code)).rejects.toThrow(`book not found: ${code}`);
  });
});
