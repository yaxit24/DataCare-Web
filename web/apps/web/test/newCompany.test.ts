import { describe, expect, it } from 'vitest';
import { datesOfYear, NEW_COMPANY_STATE, newCompanyForm, openYear } from '../lib/newCompany';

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
  it('proposes the April to March year of today with its dates (MS_YEAR.cs:1033-1047)', () => {
    expect(openYear('2026-12-31')).toBe('2026-2027');
    expect(openYear('2027-03-31')).toBe('2026-2027');
    expect(openYear('2027-04-01')).toBe('2027-2028');
    expect(datesOfYear('2026-2027')).toEqual({ opDate: '2026-04-01', clDate: '2027-03-31' });
    for (const other of ['', '2026', '2026-2028', '202704'])
      expect(datesOfYear(other)).toEqual({ opDate: '', clDate: '' });
  });
});
