/** Who may make a new shop on the page (SIGNUP_MODE, only with APP_MODE=saas). */
export type SignUpMode = 'closed' | 'invite' | 'open';
export const isSignUpMode = (value: string): value is SignUpMode =>
  value === 'closed' || value === 'invite' || value === 'open';

/** What the sign-up page sends. The server checks it with `signUpProblem`, the same check the page makes. */
export interface SignUpInput {
  shopName: string;
  stateCode: string;
  gstin: string;
  coYear: string;
  metal: string;
  loginName: string;
  password: string;
  mobile: string;
  email: string;
  terms: boolean;
  inviteCode: string;
}
export interface SignUpProblem {
  field: keyof SignUpInput;
  message: string;
}

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** State (2), PAN (10), number of the registration, Z, and a check character over the 14 before it. */
export function isGstin(value: string): boolean {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const product = ALPHABET.indexOf(value[i]!) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return value[14] === ALPHABET[(36 - (sum % 36)) % 36];
}

/** The first thing that is missing or wrong, in the order of the page; null when the shop can be made. */
export function signUpProblem(input: SignUpInput): SignUpProblem | null {
  const no = (field: keyof SignUpInput, message: string) => ({ field, message });
  if (!input.shopName.trim()) return no('shopName', 'Enter the name of your shop.');
  if (input.shopName.trim().length > 50)
    return no('shopName', 'The name of the shop is at most 50 letters.');
  if (!input.stateCode) return no('stateCode', 'Choose the state your shop is in.');
  const gstin = input.gstin.trim().toUpperCase();
  if (gstin && !isGstin(gstin))
    return no('gstin', 'This GSTIN is not right. Please check it letter by letter.');
  if (gstin && gstin.slice(0, 2) !== input.stateCode)
    return no('gstin', 'This GSTIN belongs to another state than the one you chose.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,14}$/.test(input.loginName))
    return no('loginName', 'The user name needs 3 to 15 letters or digits, without spaces.');
  if (input.password.length < 8) return no('password', 'The password needs at least 8 characters.');
  if (!/^(\+91)?[6-9][0-9]{9}$/.test(input.mobile.replace(/[\s-]/g, '')))
    return no('mobile', 'Enter a mobile number with 10 digits.');
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))
    return no('email', 'This e-mail address is not right.');
  if (!input.terms) return no('terms', 'Please read and accept the terms.');
  return null;
}
