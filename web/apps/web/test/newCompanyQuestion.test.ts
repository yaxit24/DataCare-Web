import { describe, expect, it } from 'vitest';
import { companyOnOpen, newCompanyQuestion } from '../lib/newCompanyQuestion';

// WALK (2 Jan 2027, the Mac): the owner allowed more than one company in Lite (31 Dec, O5), which took away the desktop's
// Lite refusal (MS_COMPANY.cs:5911-5915). A new company in a shop that has one asks first; the first company and a change
// to an existing one do not.
describe('new company question', () => {
  const shop = [{ CO_CODE: '01', CO_NAME: 'DEMO JEWELS PVT' }];
  it('asks before a new company in a shop that already has one, naming both', () => {
    expect(newCompanyQuestion({ mode: 'new', code: '02', companies: shop, openCode: '01' })).toBe(
      'This makes a new company 02 with its own books. Your shop 01 (DEMO JEWELS PVT) stays as it is. Make the new company?',
    );
  });
  it('does not ask for the first company', () => {
    expect(newCompanyQuestion({ mode: 'new', code: '01', companies: [], openCode: '' })).toBeNull();
  });
  it('does not ask when an existing company is changed', () => {
    expect(
      newCompanyQuestion({ mode: 'edit', code: '01', companies: shop, openCode: '01' }),
    ).toBeNull();
  });
  it('names the open company, else the first one', () => {
    const two = [...shop, { CO_CODE: '02', CO_NAME: 'DEMO SECOND BRANCH' }];
    expect(
      newCompanyQuestion({ mode: 'new', code: '03', companies: two, openCode: '02' }),
    ).toContain('Your shop 02 (DEMO SECOND BRANCH)');
    expect(
      newCompanyQuestion({ mode: 'new', code: '03', companies: two, openCode: '09' }),
    ).toContain('Your shop 01 (DEMO JEWELS PVT)');
  });
});

// G503: the sign-up's "Add your address" opens the shop's own company; the menu opens on a new one, as the desktop
// (MS_COMPANY.cs:5627, :6656, :5691-5699).
describe('company on open', () => {
  it('opens the open company when the link asks for it', () => {
    expect(companyOnOpen('?open=current')).toBe('current');
  });
  it('opens on a new company otherwise', () => {
    expect(companyOnOpen('')).toBe('new');
    expect(companyOnOpen('?open=other')).toBe('new');
  });
});
