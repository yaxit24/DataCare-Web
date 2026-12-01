import { describe, expect, it } from 'vitest';
import { balanceAsOf, balanceLabel } from '../lib/acBalance';

/** The LOpAmt texts of TR_CONTRA.cs:1975-2025 and TR_SL_ORD_ADJ.cs:2674-2690. */
describe('account balance label (desktop LOpAmt)', () => {
  it('writes a credit balance in blue and a debit balance in red with the desktop wording', () => {
    expect(balanceLabel(1250.5, 'amount')).toEqual({ text: '1250.50 : Cr Amt', tone: 'cr' });
    expect(balanceLabel(-300, 'amount')).toEqual({ text: '300.00 : Dr Amt', tone: 'dr' });
  });

  it('shows nothing owed as the bare unit', () => {
    expect(balanceLabel(0, 'amount')).toEqual({ text: ': Amt', tone: 'nil' });
    expect(balanceLabel(0, 'gold')).toEqual({ text: ': Fine', tone: 'nil' });
  });

  it('writes fine with three decimals for gold and silver', () => {
    expect(balanceLabel(12.3456, 'gold')).toEqual({ text: '12.346 : Cr Fine', tone: 'cr' });
    expect(balanceLabel(-0.5, 'silver')).toEqual({ text: '0.500 : Dr Fine', tone: 'dr' });
  });

  it("builds the cut-off from a saved voucher's date and time", () => {
    expect(balanceAsOf('2025-06-15', '10:05:09')).toBe('2025-06-15 10:05:09');
    expect(balanceAsOf('2025-06-15', '10:5')).toBeNull();
    expect(balanceAsOf('', '10:05:09')).toBeNull();
  });

  it('sends the date alone for a voucher not saved yet, so the server clock decides', () => {
    expect(balanceAsOf('2025-06-15', '')).toBe('2025-06-15');
  });
});
