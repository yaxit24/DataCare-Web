import type { Tx } from '../shared/txBudget.js';

/**
 * One writer at a time of a company's logins and of their rights. A duplicate check and its insert cannot interleave (T12),
 * and two saves of one user's rights do not both put their rows in: USER_SET has no unique key (Z4).
 */
export async function lockCompanyLogins(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<void> {
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended('LOGIN_MAST:' || $1 || ':' || $2, 0))`,
    scope.tenantId,
    scope.coCode,
  );
}
