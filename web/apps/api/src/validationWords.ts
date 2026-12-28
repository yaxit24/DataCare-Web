/** The part of an Ajv error that says which box was wrong. */
interface BoxFault {
  instancePath?: string;
  keyword?: string;
}

/** The desktop's words for a date box without a date (DC_Main.SetDate, DC_Main.cs:1643). */
export const NO_VOUCHER_DATE = 'Date Not Valid...';

/** B352: the date box was emptied. A body without `vchDate` still takes today. */
export const voucherDateEmptied = (body: unknown): boolean =>
  (body as { vchDate?: unknown } | null | undefined)?.vchDate === '';

/**
 * What an operator reads when the shape check refuses a box, in place of `body/vchDate must match pattern ...` (U355): an
 * emptied voucher date, and an employee code longer than its column, which no employee can have. Undefined for the rest.
 */
export function validationWords(error: unknown): string | undefined {
  const fault = (error as { validation?: readonly BoxFault[] }).validation?.[0];
  if (fault?.instancePath === '/vchDate' && ['pattern', 'format', 'type'].includes(fault.keyword!))
    return NO_VOUCHER_DATE;
  // TR_CONTRA.cs:2668 and the other vouchers.
  if (fault?.instancePath === '/empCode' && fault.keyword === 'maxLength')
    return 'Please Select Employee Code and Try......';
  return undefined;
}
