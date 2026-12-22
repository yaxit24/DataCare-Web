/**
 * The desktop's words for a company code or name another company already has: MS_COMPANY_Validated (MS_COMPANY.cs:5877-5897)
 * for the code of a new company, tCoName_Validating (:6604-6624) for the name.
 */
export function companyTakenMessage(
  key: string,
  mode: 'view' | 'new' | 'edit',
  form: Record<string, string | undefined>,
  companies: Array<{ CO_CODE: string; CO_NAME: string }>,
): string | null {
  const code = (form.CO_CODE ?? '').trim();
  const name = (form.CO_NAME ?? '').trim().toUpperCase();
  if (key === 'CO_CODE' && mode === 'new') {
    const other = companies.find((c) => c.CO_CODE === code);
    return other
      ? `This Company Code already Exist in  '${other.CO_NAME}'  Company Name...Please Change Company Code...`
      : null;
  }
  if (key === 'CO_NAME' && name) {
    const other = companies.find(
      (c) => (c.CO_NAME ?? '').trim().toUpperCase() === name && c.CO_CODE !== code,
    );
    return other
      ? `This Company Name already Exist in  '${other.CO_CODE}'  Company Code...Please Change Company Name...`
      : null;
  }
  return null;
}
