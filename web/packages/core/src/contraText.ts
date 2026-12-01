/**
 * U107: the text rule of the Contra and Fine Jv forms. `TR_CONTRA_KeyPress` (TR_CONTRA.cs:2621-2633) sees every key
 * typed on the form: it replaces the key with its upper-case and swallows key 39, the apostrophe, so a description is
 * held in capitals without apostrophes.
 *
 * The screen applies it as the operator types, and the writers apply it to the description they save, so a voucher
 * posted by another client holds the same text as one typed on the form. An account name is not passed through it:
 * a name picked from the account master is master data and keeps its case.
 */
export function contraTyped(text: string): string {
  return text.replace(/'/g, '').toUpperCase();
}
