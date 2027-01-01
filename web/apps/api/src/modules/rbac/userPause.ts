import { withTxBudget, type Tx } from '../shared/txBudget.js';
import { lockCompanyLogins } from './companyLoginsLock.js';
import { notPausedSql, PAUSED_UNTIL } from './userPauseSql.js';
import {
  assertAnotherAdministrator,
  findLogin,
  USER_TEXT,
  UserMasterNotFoundError,
  UserMasterValidationError,
  type UserMasterScope,
} from './userMaster.js';
import { isAdminRole } from './users.js';

/**
 * Pause a user and let the user in again (owner addition, 1 Jan 2027; the desktop can only delete). A paused user keeps the
 * name, the password and every right, and cannot sign in; whoever is signed in with it is signed out at once. The pause is
 * a far date in LOGIN_BLOCKED_UNTIL, which the sign-in already refuses in the same words as a wrong password. Nobody pauses
 * themselves, and the company keeps an administrator who can work.
 */
export async function pauseDesktopUser(
  prisma: any,
  scope: UserMasterScope,
  loginName: string,
  paused: boolean,
  actor: { loginName: string },
): Promise<{ loginName: string; paused: boolean; message: string }> {
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: Tx) => {
    await lockCompanyLogins(tx, scope);
    const row = (await findLogin(tx, scope, loginName)).find((r) => r.LOGIN_ACTIVE === 'Y');
    if (!row) throw new UserMasterNotFoundError(USER_TEXT.SELECT_FOR_DELETE);
    const name = row.LOGIN_NAME;
    if (paused) {
      if (name.toUpperCase() === actor.loginName.toUpperCase())
        throw new UserMasterValidationError('You cannot pause yourself.', 'loginName', 409);
      if (isAdminRole(row.LOGIN_CATG)) await assertAnotherAdministrator(tx, scope, name);
    }
    await tx.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_BLOCKED_UNTIL"=$1::timestamptz,"FAILED_LOGIN_COUNT"=0
        WHERE "row_id"=$2::bigint AND ${notPausedSql()}=$3::boolean`,
      paused ? PAUSED_UNTIL : null,
      row.rowId,
      paused,
    );
    if (paused)
      await tx.$executeRawUnsafe(
        `UPDATE "auth_session" SET "revoked_at"=clock_timestamp(),"revoke_reason"='user-paused'
          WHERE "login_name"=$1 AND ("login_co_code"=$2 OR "co_code"=$2) AND "revoked_at" IS NULL`,
        name,
        scope.coCode,
      );
    return {
      loginName: name,
      paused,
      message: paused ? `${name} is paused and cannot sign in.` : `${name} can sign in again.`,
    };
  });
}
