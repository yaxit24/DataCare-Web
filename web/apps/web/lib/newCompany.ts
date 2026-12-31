/**
 * The boxes of a new company on the Company screen. CLEAR_DATA (MS_COMPANY.cs:5633-5700 of the unified NextDm copy)
 * leaves State Code and State blank; the web fills Gujarat, state code 24 (STATE_MAST row 24 GJ Gujarat,
 * api desktopStates.ts), which the operator can change (owner decision, 31 Dec, O5). Both boxes are saved as typed:
 * CO_MAST.CO_STATE_CODE (2) and CO_MAST.CO_STATE (25), upper case (api companyIdentity.ts COMPANY_FIELDS).
 */
export const NEW_COMPANY_STATE: Readonly<{ CO_STATE_CODE: string; CO_STATE: string }> =
  Object.freeze({ CO_STATE_CODE: '24', CO_STATE: 'GUJARAT' });

/** A blank company form with the new company's code (GET /company-identity/next-code) and state filled. */
export function newCompanyForm(
  blank: Record<string, string>,
  code: string,
): Record<string, string> {
  return { ...blank, ...NEW_COMPANY_STATE, CO_CODE: code };
}

/** The April to March year `today` (yyyy-mm-dd) lies in, which Year Create proposes (MS_YEAR.cs:1033-1047). */
export function openYear(today: string): string {
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) > 3 ? 0 : 1);
  return `${year}-${year + 1}`;
}

/** 01/04 and 31/03 of a year typed as 2026-2027; blank for a year in another form. */
export function datesOfYear(coYear: string): { opDate: string; clDate: string } {
  const [, from, to] = /^(\d{4})-(\d{4})$/.exec(coYear.trim()) ?? [];
  if (!from || Number(to) !== Number(from) + 1) return { opDate: '', clDate: '' };
  return { opDate: `${from}-04-01`, clDate: `${to}-03-31` };
}
