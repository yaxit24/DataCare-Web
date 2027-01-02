import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { withTxBudget, type Tx } from '../shared/txBudget.js';
import { assertStrongPassword, hashPassword, verifyPassword } from './password.js';
import {
  assertMayDecideFor,
  endSessionsTx,
  lockPersonTx,
  personRowsTx,
  writePasswordTx,
} from '../rbac/person.js';

export class PasswordChangeError extends Error {
  constructor(
    public code:
      | 'current-password-invalid'
      | 'password-confirmation-mismatch'
      | 'user-not-found'
      /** Verbatim MS_USER.cs wording for a blank old-password box. */
      | typeof DESKTOP_MESSAGES.OLD_PASSWORD_REQUIRED,
  ) {
    super(code);
    this.name = 'PasswordChangeError';
  }
}

export async function changeOwnPassword(
  prisma: any,
  input: {
    tenantId: string;
    loginCoCode: string;
    loginName: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    currentSessionId: string;
  },
): Promise<void> {
  // MS_USER.cs guards the blank old-password box before anything else, in these exact words.
  if (!String(input.currentPassword ?? '').trim()) {
    throw new PasswordChangeError(DESKTOP_MESSAGES.OLD_PASSWORD_REQUIRED);
  }
  if (input.newPassword !== input.confirmPassword) {
    throw new PasswordChangeError('password-confirmation-mismatch');
  }
  assertStrongPassword(input.newPassword, {
    loginName: input.loginName,
    coCode: input.loginCoCode,
  });
  const nextHash = await hashPassword(input.newPassword);
  const scope = { tenantId: input.tenantId, coCode: input.loginCoCode };
  const outcome = await withTxBudget(prisma, input.tenantId, 'voucher', async (tx: Tx) => {
    await lockPersonTx(tx, scope, input.loginName);
    const person = await personRowsTx(tx, scope, input.loginName);
    const stored = person.find((row) => row.coCode === input.loginCoCode)?.password;
    if (!stored) return 'missing' as const;
    if (!(await verifyPassword(stored, input.currentPassword))) return 'invalid' as const;
    await writePasswordTx(tx, person, nextHash, 'N');
    await endSessionsTx(tx, person, 'password-changed', { keep: input.currentSessionId });
    return 'ok' as const;
  });
  if (outcome === 'missing') throw new PasswordChangeError('user-not-found');
  if (outcome === 'invalid') throw new PasswordChangeError('current-password-invalid');
}

export async function resetUserPassword(
  prisma: any,
  input: {
    tenantId: string;
    coCode: string;
    loginName: string;
    newPassword: string;
    /** The administrator who gives it. */
    actor: string;
  },
): Promise<void> {
  assertStrongPassword(input.newPassword, { loginName: input.loginName, coCode: input.coCode });
  const nextHash = await hashPassword(input.newPassword);
  const scope = { tenantId: input.tenantId, coCode: input.coCode };
  const found = await withTxBudget(prisma, input.tenantId, 'voucher', async (tx: Tx) => {
    await lockPersonTx(tx, scope, input.loginName);
    const person = await personRowsTx(tx, scope, input.loginName);
    if (person.filter((row) => row.coCode === input.coCode).length !== 1) return false;
    await assertMayDecideFor(tx, scope, person, input.actor);
    await writePasswordTx(tx, person, nextHash, 'Y');
    await endSessionsTx(tx, person, 'password-reset');
    return true;
  });
  if (!found) throw new PasswordChangeError('user-not-found');
}
