import { hash, verify } from '@node-rs/argon2';
import { COMMON_PASSWORDS } from './commonPasswords.js';

/** Argon2id hash for new/reset passwords. */
export async function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

/**
 * The desktop keeps LOGIN_MAST.LOGIN_PWD as plain text; the web holds and accepts an Argon2 hash only. Anything else in the
 * column matches no password: a moved-over login gets its password from `cutover open` or an administrator's reset.
 */
export async function verifyPassword(stored: string, candidate: string): Promise<boolean> {
  if (!isHashed(stored)) {
    await spendPasswordCheck(candidate);
    return false;
  }
  try {
    return await verify(stored, candidate);
  } catch {
    return false;
  }
}

let noOnesHash: Promise<string> | undefined;
/** Takes as long as checking a password, so a refusal does not tell whether the login name exists. */
export async function spendPasswordCheck(candidate: string): Promise<void> {
  noOnesHash ??= hash('the password of no one');
  await verifyPassword(await noOnesHash, candidate);
}

export function isHashed(stored: string): boolean {
  return typeof stored === 'string' && stored.startsWith('$argon2');
}

export class PasswordPolicyError extends Error {
  constructor(public reasons: string[]) {
    super(`weak-password: ${reasons.join(',')}`);
    this.name = 'PasswordPolicyError';
  }
}

/** The account a password is set for: its own login name and company code are denied (D34). */
export interface PasswordContext {
  loginName?: string | null;
  coCode?: string | null;
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * True when the password is built from `word` plus digits and symbols only ("01010101", "Ramesh@2026" for RAMESH).
 * A login name of four or more letters is refused anywhere in the password.
 */
function builtFrom(lowered: string, word: string, anywhere: boolean): boolean {
  if (!word || !lowered.includes(word)) return false;
  if (anywhere) return true;
  return !/\p{L}/u.test(lowered.split(word).join(''));
}

/**
 * D34 (document 12 §4): the desktop accepts any password (MS_USER.cs:1981); the web asks for 8 to 128 characters with no
 * composition rules. A shop of its own (APP_MODE=single) may take any such password, also 12345678 or the user's name
 * (owner decision, 1 Jan 2027). Where many shops sign in on the internet by username alone (APP_MODE=saas) a common
 * password and one built from the account's own login name or company code are refused as well, following NIST SP
 * 800-63B. Returns the refusal reasons, in order.
 */
export function passwordProblems(plain: string, context: PasswordContext = {}): string[] {
  const value = typeof plain === 'string' ? plain : '';
  const reasons: string[] = [];
  if (value.length < PASSWORD_MIN_LENGTH) reasons.push('min-8');
  if (value.length > PASSWORD_MAX_LENGTH) reasons.push('max-128');
  if (process.env.APP_MODE?.trim() !== 'saas') return reasons;
  const lowered = value.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) reasons.push('common-password');
  const login = String(context.loginName ?? '')
    .trim()
    .toLowerCase();
  if (login && builtFrom(lowered, login, login.length >= 4)) reasons.push('login-name');
  const company = String(context.coCode ?? '')
    .trim()
    .toLowerCase();
  if (company && builtFrom(lowered, company, company.length >= 4)) reasons.push('company-code');
  return reasons;
}

/** Throws PasswordPolicyError with every D34 reason the password breaks. */
export function assertStrongPassword(plain: string, context: PasswordContext = {}): void {
  const reasons = passwordProblems(plain, context);
  if (reasons.length) throw new PasswordPolicyError(reasons);
}
