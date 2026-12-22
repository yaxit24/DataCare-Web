/**
 * Small Sales Invoice entry rules taken from TR_SALE.cs (WP-T3F).
 */

/**
 * The free-name (cash) parties whose Party Name box is typed (TR_SALE.cs:19474-19480) and whose party Enter goes to that
 * box (:17835-17840): 00045, 00040 and 00100. A web-provisioned company holds 00045's role as WALKIN (api
 * masters/walkInParty.ts), so WALKIN counts as 00045.
 */
const FREE_NAME_ACCOUNTS: ReadonlySet<string> = new Set(['00045', '00040', '00100', 'WALKIN']);
export const saleFreeNameAccount = (code: unknown): boolean =>
  FREE_NAME_ACCOUNTS.has(
    String(code ?? '')
      .trim()
      .toUpperCase(),
  );

/** The cash party whose bill is paid in full by its Cash (TR_SALE.cs:19125): 00045, on a web company WALKIN. */
export const saleCashParty = (code: unknown): boolean =>
  ['00045', 'WALKIN'].includes(
    String(code ?? '')
      .trim()
      .toUpperCase(),
  );

/**
 * U238, TR_SALE.cs:12431-12440: the tag is already on another row of the bill ("Duplicate Tag No"). The desktop compares
 * the cells as they are (`Operators.CompareString(..., false)`, ordinal).
 */
export function saleDuplicateTag(
  lines: ReadonlyArray<{ tagNo: string }>,
  row: number,
  tagNo: string,
): boolean {
  if (!tagNo) return false;
  return lines.some((l, j) => j !== row && l.tagNo === tagNo);
}

/**
 * G205, TR_SALE.cs:18187-18194: with CO_SET_NEW.ESTMATE_BANK_LOCK = 'Y' (MsEstmateBankLock, MS_OPNCOMP.cs) the Cheque and
 * Card amount rows (MSG2_TOTAL rows 6 and 7) are read-only in a book that is not a tax invoice (BOOK_TYPE <> 'T').
 */
export const estimateBankLocked = (bankLock: boolean, bookType: string | undefined): boolean =>
  bankLock &&
  String(bookType ?? '')
    .trim()
    .toUpperCase() !== 'T';
