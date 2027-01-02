import { describe, expect, it } from 'vitest';
import { isGstin, signUpProblem, type SignUpInput } from '../src/index.js';

const GOOD: SignUpInput = {
  shopName: 'Kesar Jewels',
  stateCode: '27',
  gstin: '',
  coYear: '2026-2027',
  metal: 'G',
  loginName: 'kesar',
  password: 'lotus-Ring-42',
  mobile: '98250 12345',
  email: '',
  terms: true,
  inviteCode: '',
};

describe('isGstin', () => {
  it('takes the published example and refuses it with any one character changed', () => {
    const good = '27AAPFU0939F1ZV';
    expect(isGstin(good)).toBe(true);
    for (let i = 0; i < 15; i += 1)
      for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')
        if (c !== good[i]) expect(isGstin(good.slice(0, i) + c + good.slice(i + 1))).toBe(false);
  });
});

describe('signUpProblem', () => {
  it('lets a shop without GSTIN and e-mail pass', () => {
    expect(signUpProblem(GOOD)).toBeNull();
    expect(
      signUpProblem({ ...GOOD, gstin: '27aapfu0939f1zv', mobile: '+919825012345' }),
    ).toBeNull();
  });
  it.each([
    ['shopName', { shopName: '  ' }],
    ['shopName', { shopName: 'x'.repeat(51) }],
    ['stateCode', { stateCode: '' }],
    ['gstin', { gstin: '27AAPFU0939F1ZW' }],
    ['gstin', { gstin: '27AAPFU0939F1ZV', stateCode: '24' }],
    ['loginName', { loginName: 'ab' }],
    ['loginName', { loginName: 'two words' }],
    ['loginName', { loginName: "o'neil" }],
    ['loginName', { loginName: 'x'.repeat(16) }],
    ['password', { password: 'short' }],
    ['mobile', { mobile: '12345' }],
    ['email', { email: 'nobody' }],
    ['terms', { terms: false }],
  ] as Array<[string, Partial<SignUpInput>]>)('names %s', (field, wrong) => {
    expect(signUpProblem({ ...GOOD, ...wrong })?.field).toBe(field);
  });
});
