import { describe, expect, it } from 'vitest';
import { NEW_COMPANY_STATE, newCompanyForm } from '../lib/newCompany';

// O5 (owner decision, 31 Dec): a new company starts in Gujarat, state code 24; the desktop leaves both blank
// (CLEAR_DATA, MS_COMPANY.cs:5633-5700).
describe('the form of a new company', () => {
  it('fills State Code 24 and State GUJARAT with the next code', () => {
    expect(
      newCompanyForm({ CO_CODE: '', CO_NAME: '', CO_STATE_CODE: '', CO_STATE: '' }, '02'),
    ).toEqual({ CO_CODE: '02', CO_NAME: '', CO_STATE_CODE: '24', CO_STATE: 'GUJARAT' });
  });
  it('keeps the state as a value the operator can change', () => {
    const form = { ...newCompanyForm({}, '03'), CO_STATE_CODE: '27', CO_STATE: 'MAHARASHTRA' };
    expect(form).toMatchObject({ CO_STATE_CODE: '27', CO_STATE: 'MAHARASHTRA' });
    expect(Object.isFrozen(NEW_COMPANY_STATE)).toBe(true);
  });
});
