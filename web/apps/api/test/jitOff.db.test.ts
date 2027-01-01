import { PrismaClient } from '@datacare/db';
import { afterAll, describe, expect, it } from 'vitest';
import { withTxBudget, type TxBudgetClass } from '../src/modules/shared/txBudget.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';

(RUN ? describe : describe.skip)('the connection runs without PostgreSQL’s compiler', () => {
  const runtime = new PrismaClient();
  afterAll(() => runtime.$disconnect());

  const classes: TxBudgetClass[] = ['read', 'voucher', 'heavy', 'maintenance'];
  it.each(classes)('in a %s transaction', async (budget) => {
    const rows = await withTxBudget(
      runtime,
      'jit-test',
      budget,
      (tx) => tx.$queryRawUnsafe('SHOW jit') as Promise<{ jit: string }[]>,
    );
    expect(rows).toEqual([{ jit: 'off' }]);
  });

  it('outside a transaction', async () => {
    expect(await runtime.$queryRawUnsafe('SHOW jit')).toEqual([{ jit: 'off' }]);
  });
});
