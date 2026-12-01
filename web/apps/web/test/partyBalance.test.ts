import { describe, expect, it } from 'vitest';
import { partyBalanceLabels } from '../lib/partyBalance';

/** U30: the banner writes a party's balance as the desktop's LOpAmt (TR_SALE.cs:14467-14492). */
const reply = (amount: number, sign: 'Dr' | 'Cr', gold = 0, silver = 0) => ({
  acCode: '000101',
  name: 'E2E PARTY',
  amount,
  sign,
  gold,
  silver,
});

describe('partyBalanceLabels', () => {
  it('the 1 December case: 0.20 Cr after a rounded sale reads 0.20 : Cr Amt', () => {
    expect(partyBalanceLabels(reply(0.2, 'Cr')).amount).toEqual({
      text: '0.20 : Cr Amt',
      tone: 'cr',
    });
  });
  it('a debit balance keeps its paise and side', () => {
    expect(partyBalanceLabels(reply(65517.27, 'Dr')).amount).toEqual({
      text: '65517.27 : Dr Amt',
      tone: 'dr',
    });
  });
  it('nothing owed has no side (the old banner said "0 Dr")', () => {
    expect(partyBalanceLabels(reply(0, 'Dr')).amount).toEqual({ text: ': Amt', tone: 'nil' });
  });
  it('fine is shown to three places with its side, and left out when zero', () => {
    const labels = partyBalanceLabels(reply(0, 'Dr', -1.5, 0));
    expect(labels.gold).toEqual({ text: '1.500 : Dr Fine', tone: 'dr' });
    expect(labels.silver).toBeNull();
  });
});
