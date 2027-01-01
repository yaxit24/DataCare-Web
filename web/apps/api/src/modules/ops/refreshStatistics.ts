import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';

/**
 * B437: lets PostgreSQL count its tables, so that it knows their sizes when it plans a report. Right after a restore or an
 * import it knows nothing of the new rows and may look a party up again for every line. PostgreSQL counts by itself after
 * about a minute; until then a report of a busy shop can run out of time.
 *
 * Only the tables' owner may count, so the work is in a function of the owner (migration 20270101130000). Returns how many
 * tables were counted, and null when it could not be done: what ran before it stands either way.
 *
 * The count is of the whole database. Where many shops share one (APP_MODE=saas) it runs at most once in ten minutes, and
 * the answer in between is 0; a shop with a database of its own always gets its turn.
 */
export async function refreshStatistics(
  prisma: TxBudgetPrisma,
  tenantId: string,
): Promise<number | null> {
  try {
    return await withTxBudget(prisma, tenantId, 'maintenance', async (tx) => {
      const [turn] = await tx.$queryRawUnsafe<Array<{ mine: boolean }>>(
        `SELECT platform.take_turn('statistics') AS mine`,
      );
      if (!turn?.mine) return 0;
      const [row] = await tx.$queryRawUnsafe<Array<{ counted: number }>>(
        'SELECT public.datacare_refresh_statistics()::int AS counted',
      );
      return row?.counted ?? null;
    });
  } catch (error) {
    console.error('the planner statistics were not refreshed', error);
    return null;
  }
}
