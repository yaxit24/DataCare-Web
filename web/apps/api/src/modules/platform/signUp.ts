import { createHash, randomBytes } from 'node:crypto';
import { signUpProblem, TERMS_DATE, type SignUpInput, type SignUpMode } from '@datacare/core';
import { CompanyIdentityError, saveCompanyIdentityTx } from '../masters/companyIdentity.js';
import { DESKTOP_STATES } from '../ops/desktopStates.js';
import type { SignUpLimits } from '../ops/runtimeConfig.js';
import {
  checkedUser,
  createDesktopUserTx,
  nameTakenElsewhere,
  UserMasterValidationError,
} from '../rbac/userMaster.js';
import { businessToday } from '../shared/businessClock.js';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';

/** A new company is a few thousand rows; this many are written at once and the rest waits for its turn by asking again. */
const MOST_AT_ONCE = 3;
let running = 0;

export class SignUpError extends Error {
  constructor(
    message: string,
    readonly field: keyof SignUpInput | null,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'SignUpError';
  }
}

const STATES = new Map(DESKTOP_STATES.map(([code, , name]) => [code, name.trim()]));

/** The running financial year and the one before, for a shop that still enters last year's bills. */
export function signUpYears(today = businessToday()): string[] {
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= 4 ? 0 : 1);
  return [`${year}-${year + 1}`, `${year - 1}-${year}`];
}

/** What the page offers to choose from. */
export const signUpOptions = (mode: SignUpMode) => ({
  mode,
  years: signUpYears(),
  states: [...STATES].map(([code, name]) => ({ code, name })),
});

/**
 * Makes a shop (APP_MODE=saas): the shop, active at once, its first company with the financial year, books, taxes and masters of
 * every new company, and the administrator, in one transaction. So either all of it is there or nothing, and the name of
 * the user is free again when something else is refused.
 */
export async function signUpShop(
  prisma: TxBudgetPrisma,
  mode: SignUpMode,
  input: SignUpInput,
  /** A keyed hash of the address the request came from. */
  address: string,
  limits: SignUpLimits,
): Promise<{ loginName: string }> {
  if (mode === 'closed') throw new SignUpError('New shops cannot be created yet.', null, 403);
  const code = input.inviteCode.trim().toUpperCase();
  if (mode === 'invite' && !code)
    throw new SignUpError('Enter your invitation code.', 'inviteCode');
  const problem = signUpProblem(input);
  if (problem) throw new SignUpError(problem.message, problem.field);
  const state = STATES.get(input.stateCode);
  if (!state) throw new SignUpError('Choose the state your shop is in.', 'stateCode');
  if (!signUpYears().includes(input.coYear))
    throw new SignUpError('Choose the financial year.', 'coYear');
  if (input.metal !== 'G' && input.metal !== 'S')
    throw new SignUpError('Choose what you mainly sell.', 'metal');

  const tenantId = `s${randomBytes(12).toString('hex').slice(1)}`;
  const scope = { tenantId, coCode: '01', lcCode: '01' };
  const person = {
    loginName: input.loginName,
    password: input.password,
    userType: 'A',
    mainUser: input.loginName,
  };
  if (running >= MOST_AT_ONCE)
    throw new SignUpError(
      'Other shops are being created just now. Please try again in a minute.',
      null,
      429,
    );
  running += 1;
  try {
    const user = await checkedUser(scope.coCode, person);
    return await withTxBudget(prisma, tenantId, 'heavy', async (tx) => {
      const [{ answer }] = await tx.$queryRawUnsafe<[{ answer: 'made' | 'invite' | 'busy' }]>(
        `SELECT platform.sign_up_shop($1,$2,$3,$4,$5,$6::int,$7::int,$8) AS answer`,
        input.shopName.trim(),
        input.mobile.replace(/[\s-]/g, ''),
        input.email.trim(),
        mode === 'invite' ? createHash('sha256').update(code).digest('hex') : null,
        address,
        limits.perAddress,
        limits.perDay,
        TERMS_DATE,
      );
      if (answer === 'invite')
        throw new SignUpError(
          'This invitation code is not valid, or it has been used.',
          'inviteCode',
          403,
        );
      if (answer === 'busy')
        throw new SignUpError(
          'Too many shops were created today. Please try again tomorrow.',
          null,
          429,
        );
      // The user first: a name that is taken is refused before the company is made.
      const made = await createDesktopUserTx(tx, scope, person, user);
      await saveCompanyIdentityTx(
        tx,
        tenantId,
        made.loginName,
        {
          CO_CODE: scope.coCode,
          CO_NAME: input.shopName,
          CO_COUNTRY: 'INDIA',
          CO_STATE_CODE: input.stateCode,
          CO_STATE: state,
          CO_GST_NO: input.gstin,
          METAL_TYPE: input.metal,
          firstYear: { coYear: input.coYear },
        },
        false,
      );
      return { loginName: made.loginName };
    });
  } catch (error) {
    const refused = nameTakenElsewhere(error) ?? error;
    if (refused instanceof UserMasterValidationError)
      throw new SignUpError(refused.message, 'loginName', refused.statusCode);
    if (refused instanceof CompanyIdentityError)
      throw new SignUpError(refused.message, 'shopName', refused.statusCode);
    throw refused;
  } finally {
    running -= 1;
  }
}
