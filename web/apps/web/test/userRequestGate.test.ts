import { describe, expect, it } from 'vitest';
import { userRequestOffered } from '../lib/userRequestGate';

/**
 * U14 / D33: TR_PURC and TR_KR_ISU open UT_USER_REQUEST on F1 in the date of an opened voucher (TR_PURC.cs:14448-14455,
 * TR_KR_ISU.cs:5750-5757), but the requests are read and granted only in the Enterprise edition: the "UReq" label that
 * counts them and opens RP_REMINDER shows only when MsSoftType = 'E' (MDI_FORM.cs:11249-11254, :15969, :16019-16043),
 * and User Request is an Enterprise form. The web offers the F1 only where that form is part of the running edition.
 */
describe('purchase date F1 user request gate', () => {
  it('is not offered in Lite or any edition below Enterprise', () => {
    for (const code of ['L', 'B', 'S', 'U', 'P', 'A']) expect(userRequestOffered(code)).toBe(false);
  });
  it('is offered in Enterprise and when no edition gate is configured', () => {
    expect(userRequestOffered('E')).toBe(true);
    expect(userRequestOffered(null)).toBe(true);
  });
});
