import { loginSessionContext } from '../auth/sessionContextLogin.js';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';

/** No shop can be called this (platform.shop, shop_tenant_form), so nothing is ever found in it. */
const NO_SHOP = { tenant_id: '-', login_co_code: '-', login_name: '-' };

/**
 * Sign-in by username and password alone (APP_MODE=saas). The name, which is unique over all shops, finds the shop and the
 * company whose LOGIN_MAST row holds the password; from there it is the sign-in of a single shop, with its back-off and its
 * session. An unknown name goes the same way through a shop that does not exist, so that it is refused in the same words
 * and after the same work.
 */
export async function signInByName(
  prisma: TxBudgetPrisma,
  input: { loginName: string; password: string },
  dependencies: Parameters<typeof loginSessionContext>[2],
): ReturnType<typeof loginSessionContext> {
  const [found = NO_SHOP] = await withTxBudget(prisma, NO_SHOP.tenant_id, 'read', (tx) =>
    tx.$queryRawUnsafe<Array<typeof NO_SHOP>>(
      `SELECT tenant_id,login_co_code,login_name FROM platform.find_login($1)`,
      String(input.loginName),
    ),
  );
  return loginSessionContext(
    prisma,
    {
      tenantId: found.tenant_id,
      coCode: found.login_co_code,
      loginName: found.login_name,
      password: input.password,
      openLast: true,
    },
    dependencies,
  );
}
