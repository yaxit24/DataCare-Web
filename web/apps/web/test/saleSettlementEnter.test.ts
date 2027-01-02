import { describe, expect, it } from 'vitest';
import { settlementAmountEnter } from '../lib/saleSettlementEnter';

// G506: Enter on a Sales settlement amount (Cheque, Card, Scheme). TR_SALE.cs:18678-18755: a non-zero amount goes to its
// account cell (Col = 1) while RowChang is false, showing the account it holds (:18735-18744); an empty cell gets "."
// (:18741), which no account is, so only then does Enter there open MS_HELP (:18384-18390). An account taken in the help
// or found by its name sets RowChang (:18415, :18423), and the next Enter on the amount goes to the next row (Row += 1,
// Col = 3) and uses it up (:18692, :18748).
describe('settlement amount Enter', () => {
  it('a blank or zero amount goes on', () => {
    expect(settlementAmountEnter({ amount: '', taken: false, account: '' })).toBe('next');
    expect(settlementAmountEnter({ amount: '0', taken: false, account: 'CARD' })).toBe('next');
    expect(settlementAmountEnter({ amount: '0.00', taken: true, account: '' })).toBe('next');
  });
  it('a non-zero amount without an account goes to the account and its help', () => {
    expect(settlementAmountEnter({ amount: '20000', taken: false, account: '' })).toBe('help');
    expect(settlementAmountEnter({ amount: '20000', taken: false, account: '  ' })).toBe('help');
  });
  it('a non-zero amount with an account goes to the account and keeps it: no help', () => {
    expect(settlementAmountEnter({ amount: '20000', taken: false, account: 'CARD' })).toBe(
      'account',
    );
  });
  it('after the account was taken, Enter goes on, also when the amount was typed again', () => {
    expect(settlementAmountEnter({ amount: '20000', taken: true, account: 'CARD' })).toBe('next');
    expect(settlementAmountEnter({ amount: '25000', taken: true, account: 'CARD' })).toBe('next');
  });
  it('an empty account always opens the help, even with a taken flag left by the last bill (review of #816)', () => {
    expect(settlementAmountEnter({ amount: '20000', taken: true, account: '' })).toBe('help');
    expect(settlementAmountEnter({ amount: '20000', taken: true, account: ' ' })).toBe('help');
  });
});
