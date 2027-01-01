import { withTxBudget, type Tx } from '../shared/txBudget.js';
import { notPausedSql, PAUSED_UNTIL } from './userPauseSql.js';
import { assertMayDecideFor, endSessionsTx, lockPersonTx, personRowsTx } from './person.js';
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
 * themselves, and every company keeps an administrator who can work. In a shop of the service the pause is the person's: it
 * holds in every company the name stands in (person.ts).
 */
export async function pauseDesktopUser(
  prisma: any,
  scope: UserMasterScope,
  loginName: string,
  paused: boolean,
  actor: { loginName: string },
): Promise<{ loginName: string; paused: boolean; message: string }> {
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: Tx) => {
    await lockPersonTx(tx, scope, loginName);
    const row = (await findLogin(tx, scope, loginName)).find((r) => r.LOGIN_ACTIVE === 'Y');
    if (!row) throw new UserMasterNotFoundError(USER_TEXT.SELECT_FOR_DELETE);
    const name = row.LOGIN_NAME;
    const person = await personRowsTx(tx, scope, name);
    if (paused) {
      if (name.toUpperCase() === actor.loginName.toUpperCase())
        throw new UserMasterValidationError('You cannot pause yourself.', 'loginName', 409);
    }
    await assertMayDecideFor(tx, scope, person, actor.loginName);
    if (paused)
      for (const { coCode, category } of person)
        if (isAdminRole(category)) await assertAnotherAdministrator(tx, { ...scope, coCode }, name);
    await tx.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_BLOCKED_UNTIL"=$1::timestamptz,"FAILED_LOGIN_COUNT"=0
        WHERE "row_id"=ANY($2::bigint[]) AND ${notPausedSql()}=$3::boolean`,
      paused ? PAUSED_UNTIL : null,
      person.map(({ rowId }) => rowId),
      paused,
    );
    if (paused) await endSessionsTx(tx, person, 'user-paused', { alsoOpen: true });
    return {
      loginName: name,
      paused,
      message: paused ? `${name} is paused and cannot sign in.` : `${name} can sign in again.`,
    };
  });
}
