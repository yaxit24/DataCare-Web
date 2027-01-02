/**
 * Company Master: the question before a second set of books (WALK, the Mac, 2 Jan 2027). The desktop's Lite refused any
 * company but 01 ("You Cant Creat New Company For DataCare Next Lite Version", MS_COMPANY.cs:5911-5915); the owner allowed
 * more than one company in Lite (31 Dec, O5, `COMPANY_LIMIT`), so a mistaken address would now make a new company.
 * A NEW company in a shop that already has one is asked about first; the first company and a change to an existing one
 * are not. The screen asks; the API stays as it is.
 */
export function newCompanyQuestion({
  mode,
  code,
  companies,
  openCode,
}: {
  mode: 'new' | 'edit' | 'view';
  code: string;
  companies: ReadonlyArray<{ CO_CODE: string; CO_NAME: string }>;
  openCode: string;
}): string | null {
  if (mode !== 'new' || !companies.length) return null;
  const shop = companies.find((c) => c.CO_CODE === openCode) ?? companies[0]!;
  return (
    `This makes a new company ${code} with its own books. ` +
    `Your shop ${shop.CO_CODE} (${shop.CO_NAME}) stays as it is. Make the new company?`
  );
}

/**
 * G503: what Company Master shows when it opens. The desktop opens on a new company (Load ends with BtnCancel_Click,
 * MS_COMPANY.cs:5627; CLEAR_DATA, :5691-5699), and so does the menu; the sign-up's "Add your address" asks for the company
 * that is open (`?open=current`).
 */
export function companyOnOpen(search: string): 'current' | 'new' {
  return new URLSearchParams(search).get('open') === 'current' ? 'current' : 'new';
}
