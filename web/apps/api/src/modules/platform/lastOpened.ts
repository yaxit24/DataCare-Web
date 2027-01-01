import { loadPrincipalTx } from '../rbac/authorization.js';
import { resolveSelectedScopeTx, ScopeError, type BusinessScope } from '../auth/businessScope.js';
import type { Tx } from '../shared/txBudget.js';

/**
 * The company, location and year this user worked in last, or undefined when there is none or it may not be opened any more.
 * The same checks run as when the company is chosen by hand, with the rights of the user who signs in.
 */
export async function lastOpenedScopeTx(
  tx: Tx,
  input: { tenantId: string; coCode: string; loginName: string },
): Promise<BusinessScope | undefined> {
  const [last] = await tx.$queryRawUnsafe<
    Array<{ coCode: string; lcCode: string; coYear: string | null }>
  >(
    `SELECT "co_code" AS "coCode","lc_code" AS "lcCode","co_year" AS "coYear" FROM "auth_session"
      WHERE "tenant_id"=$1 AND "login_name"=$2 AND "login_co_code"=$3
      ORDER BY "last_used_at" DESC LIMIT 1`,
    input.tenantId,
    input.loginName,
    input.coCode,
  );
  if (!last) return undefined;
  const principal = await loadPrincipalTx(tx, {
    tenantId: input.tenantId,
    loginName: input.loginName,
    coCode: input.coCode,
    loginCoCode: input.coCode,
  });
  try {
    const scope = await resolveSelectedScopeTx(tx, {
      tenantId: input.tenantId,
      coCode: last.coCode,
      lcCode: last.lcCode,
      coYear: last.coYear ?? undefined,
      loginName: input.loginName,
      isAdmin: principal.isAdmin,
    });
    const there = await loadPrincipalTx(tx, {
      tenantId: input.tenantId,
      loginName: input.loginName,
      coCode: scope.coCode,
      loginCoCode: input.coCode,
    });
    // As when it is chosen by hand: a company where this user's password must be changed first is not opened.
    return there.passwordResetRequired && scope.coCode !== input.coCode ? undefined : scope;
  } catch (error) {
    if (error instanceof ScopeError) return undefined;
    throw error;
  }
}
