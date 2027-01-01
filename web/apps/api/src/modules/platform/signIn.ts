import { createHash, randomBytes } from 'node:crypto';
import {
  LOGIN_BACKOFF_BASE_SECONDS,
  LOGIN_BACKOFF_MAX_SECONDS,
  LOGIN_BACKOFF_THRESHOLD,
  loginSessionContext,
} from '../auth/sessionContextLogin.js';
import { revokeSession } from '../auth/session.js';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import type { ShopStatus } from './shopConfig.js';
import { ShopNotOpenError, shopStateRefusal } from './shopState.js';

/** No shop can be called this (platform.shop, shop_tenant_form), so nothing is ever found in it. */
const NO_SHOP = { tenant_id: '-', login_co_code: '-', login_name: '-' };

/** The form of the random number in a browser cookie that this server gave out. */
const isBrowserNumber = (browser: string | undefined): browser is string =>
  /^[\w-]{43}$/.test(browser ?? '');
const browserHash = (browser: string) => createHash('sha256').update(browser).digest('hex');

/**
 * True when this browser signed in with this name before (platform.known_browser has its row), whatever its own count
 * says: signInByName applies that count. A cookie that is not one of ours by its form is not looked up.
 */
export async function isKnownBrowser(
  prisma: TxBudgetPrisma,
  loginName: string,
  browser: string | undefined,
): Promise<boolean> {
  if (!isBrowserNumber(browser)) return false;
  const rows = await withTxBudget(prisma, NO_SHOP.tenant_id, 'read', (tx) =>
    tx.$queryRawUnsafe<Array<{ blocked: boolean }>>(
      `SELECT blocked FROM platform.known_browser($1,$2)`,
      String(loginName),
      browserHash(browser),
    ),
  );
  return rows.length > 0;
}

/**
 * Sign-in by username and password alone (APP_MODE=saas). The name, which is unique over all shops, finds the shop and the
 * company whose LOGIN_MAST row holds the password; from there it is the sign-in of a single shop, with its back-off and its
 * session. An unknown name goes the same way through a shop that does not exist, so that it is refused in the same words
 * and after the same work.
 *
 * `browser` is the random number of this browser's cookie. A browser that signed in with this name before has its own count
 * of wrong passwords, so a stranger who types somebody's name makes only strangers wait. The answer carries the number to
 * keep: the one sent, when it is one of ours by its form, or a new one.
 */
export async function signInByName(
  prisma: TxBudgetPrisma,
  input: { loginName: string; password: string; browser?: string },
  dependencies: Parameters<typeof loginSessionContext>[2],
): Promise<Awaited<ReturnType<typeof loginSessionContext>> & { browser: string }> {
  const login = String(input.loginName);
  const browser = isBrowserNumber(input.browser)
    ? input.browser
    : randomBytes(32).toString('base64url');
  const hash = browserHash(browser);
  const ofBrowser = (sql: string, ...more: unknown[]) =>
    withTxBudget(prisma, NO_SHOP.tenant_id, 'voucher', (tx) =>
      tx.$executeRawUnsafe(sql, login, hash, ...more),
    );
  const [found] = await withTxBudget(prisma, NO_SHOP.tenant_id, 'read', (tx) =>
    tx.$queryRawUnsafe<Array<typeof NO_SHOP & { blocked: boolean | null }>>(
      `SELECT coalesce(f.tenant_id,'-') AS tenant_id,coalesce(f.login_co_code,'-') AS login_co_code,
              coalesce(f.login_name,'-') AS login_name,b.blocked
         FROM (SELECT 1) one LEFT JOIN platform.find_login($1) f ON true
         LEFT JOIN platform.known_browser($1,$2) b ON true`,
      login,
      hash,
    ),
  );
  const { blocked, ...shop } = found!;
  const signedIn = await loginSessionContext(
    prisma,
    {
      tenantId: shop.tenant_id,
      coCode: shop.login_co_code,
      loginName: shop.login_name,
      password: input.password,
      openLast: true,
      ownCount:
        blocked === null
          ? undefined
          : {
              blocked,
              failed: async () => {
                await ofBrowser(
                  `SELECT platform.browser_failed($1,$2,$3::int,$4::int,$5::int)`,
                  LOGIN_BACKOFF_THRESHOLD,
                  LOGIN_BACKOFF_BASE_SECONDS,
                  LOGIN_BACKOFF_MAX_SECONDS,
                );
              },
            },
    },
    dependencies,
  );
  await ofBrowser(`SELECT platform.browser_signed_in($1,$2)`);
  const { tenantId, sessionId } = signedIn.session;
  const [state] = await withTxBudget(prisma, tenantId, 'read', (tx) =>
    tx.$queryRawUnsafe<Array<{ status: ShopStatus }>>(`SELECT status FROM platform.this_shop()`),
  );
  const refusal = shopStateRefusal(state?.status, 'GET /me', signedIn.principal.isAdmin);
  if (refusal) {
    await revokeSession(prisma, tenantId, sessionId, 'logout');
    throw new ShopNotOpenError(refusal);
  }
  return { ...signedIn, browser };
}
