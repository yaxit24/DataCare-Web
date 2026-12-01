import { describe, expect, it } from 'vitest';
import {
  SAVE_GUARD_MESSAGES,
  SaveGuardValidationError,
  assertBankForTender,
  assertEmployeeCode,
  assertNotCompanyTypeB,
  assertTagOpeningVchNo,
  assertVoucherDateInYear,
  assertVoucherDateNotAfterClose,
  voucherRightOverrideAllows,
} from '../src/modules/shared/saveGuards.js';

const refuses = (fn: () => void, message: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(SaveGuardValidationError);
    expect((e as Error).message).toBe(message);
    return;
  }
  throw new Error(`expected refusal: ${message}`);
};

describe('save guards: desktop texts (TR_PURC.cs:12802-12832, TR_TAG_OPBL.cs:10748-10772)', () => {
  it('employee code is refused only when mandatory and blank', () => {
    refuses(
      () => assertEmployeeCode({ mandatory: true, empCode: ' ' }),
      'Please Select Employee Code and Try......',
    );
    assertEmployeeCode({ mandatory: true, empCode: '001' });
    assertEmployeeCode({ mandatory: false, empCode: '' });
  });

  it('cheque and card amounts need a bank account (TR_PURC.cs:12808-12819)', () => {
    refuses(
      () => assertBankForTender({ chequeAmt: 10, chequeBank: '' }),
      'Please Select Bank Account And Try Because Chq Rec Amt <> 0......',
    );
    refuses(
      () => assertBankForTender({ cardAmt: 5, cardBank: undefined }),
      'Please Select Card Bank Account And Try Because Card Amt <> 0......',
    );
    assertBankForTender({ chequeAmt: 10, chequeBank: '00012', cardAmt: 0 });
    // TR_SALE.cs:15040 / TR_SALE_ORD.cs:8987: CardCommAdj = 'N' skips one of the two checks.
    assertBankForTender({ cardAmt: 5, cardBank: '', skipCard: true });
    assertBankForTender({ chequeAmt: 5, chequeBank: '', skipCheque: true });
  });

  it('company type B refuses a new voucher only', () => {
    refuses(
      () => assertNotCompanyTypeB({ companyTypes: ['A', 'B'], isNew: true }),
      'You Cant Save This Voucher Becouse This Company Type is B......',
    );
    assertNotCompanyTypeB({ companyTypes: ['B'], isNew: false });
    assertNotCompanyTypeB({ companyTypes: ['A'], isNew: true });
  });

  it('date must be inside the year, inclusive', () => {
    const year = { opening: '2024-04-01', closing: '2025-03-31' };
    assertVoucherDateInYear({ ...year, date: '2024-04-01' });
    assertVoucherDateInYear({ ...year, date: '2025-03-31' });
    const text =
      'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
    refuses(() => assertVoucherDateInYear({ ...year, date: '2024-03-31' }), text);
    refuses(() => assertVoucherDateInYear({ ...year, date: '2025-04-01' }), text);
  });

  it('Tag Opening checks only the closing date, with its own text (TR_TAG_OPBL.cs:10767)', () => {
    assertVoucherDateNotAfterClose({ closing: '2025-03-31', date: '2020-01-01' });
    refuses(
      () => assertVoucherDateNotAfterClose({ closing: '2025-03-31', date: '2025-04-01' }),
      'You Cant Save Entry Because Voucher Date Not Grater Then Closing Date... Please Change Date...',
    );
  });

  it('Tag Opening voucher number needs two characters (TR_TAG_OPBL.cs:10748)', () => {
    refuses(() => assertTagOpeningVchNo(''), 'Please Change VchNo its Not Valid......');
    refuses(() => assertTagOpeningVchNo('1'), 'Please Change VchNo its Not Valid......');
    assertTagOpeningVchNo('00001');
  });

  it('exposes the messages once', () => {
    expect(SAVE_GUARD_MESSAGES.noRights).toBe('You Have No Rights.....');
  });
});

describe('per-voucher override (TR_SALE.cs:15070, :16310)', () => {
  it('allows when the session has the right or the voucher flag is Y', () => {
    expect(voucherRightOverrideAllows({ sessionMay: true, voucherFlag: 'N' })).toBe(true);
    expect(voucherRightOverrideAllows({ sessionMay: false, voucherFlag: 'Y' })).toBe(true);
    expect(voucherRightOverrideAllows({ sessionMay: false, voucherFlag: 'N' })).toBe(false);
    expect(voucherRightOverrideAllows({ sessionMay: false, voucherFlag: null })).toBe(false);
    expect(voucherRightOverrideAllows({ sessionMay: false, voucherFlag: ' y ' })).toBe(false);
  });
});
