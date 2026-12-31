/**
 * Carried openings in the one-database web (WP-23, decided 2026-11-22 by the architect, owner may override).
 *
 * The desktop keeps one database per year, so the next year's opening ledger rows are the only history of that
 * database. The web keeps every year in one database, and its readers come in two kinds:
 *   - year-scoped readers (`CO_YEAR = the year`: trial balance, account balances, balance sheet and outstanding when a
 *     year is selected, the voucher screens' party balance `desktopAccountBalance`) need the year's opening rows;
 *   - cross-year readers (the Account Ledger, `partyBalance`, the accounting ledger, the Wh Sales balance, the bank
 *     book, and the year-optional reports when no year is chosen) already sum the previous years' history.
 *
 * So a carried opening (written for the accounts of main group below '3' by Balance TrFr's party carry, which
 * Year-End Close and Year Create run too; before G345 Year-End Close also carried the other accounts) is an AC_DATA leg in book '000' with BOOK_NAME 'BAL TRFR': year-scoped readers count it, cross-year
 * readers exclude it with `notCarriedOpening`. A hand-keyed opening (Party Opening, BOOK_NAME 'TR_AC_OPBL', or Account
 * Opening, 'OPENING') is real history and stays visible to both.
 *
 * A carried opening the shop changes on Party Opening (TR_AC_OPBL.cs:2625-2840; POP-043) keeps its carried legs. The
 * difference, new minus carried, is posted beside them as legs of their own (BOOK_NAME 'OPBL CORR'). A year-scoped
 * reader counts carried + correction and a cross-year reader history + correction: both give the new figure. A delete is
 * a correction down to zero. The correction has the year it belongs to and the carry's date, the day before that year
 * opens, so a reader that stops at the closed year's last day by date alone must leave it out (`dateUpTo`).
 */
export const CARRIED_OPENING_BOOK_NAME = 'BAL TRFR';
export const OPENING_CORRECTION_BOOK_NAME = 'OPBL CORR';

/**
 * SQL: the row's date is not after `param`, for a reader across years that has no year to stop at. The correction of a
 * year's opening is dated the day before that year opens and is not part of the closed year.
 */
export function dateUpTo(param: string, alias = ''): string {
  const a = alias ? `${alias}.` : '';
  return `${a}"VCH_DATE"::date <= ${param}::date - (CASE WHEN ${a}"CO_BOOK"='000' AND ${a}"BOOK_NAME"='${OPENING_CORRECTION_BOOK_NAME}' THEN 1 ELSE 0 END)`;
}

/** SQL: the row is not a carried opening leg. `alias` is a table alias (no quotes) or empty. */
export function notCarriedOpening(alias = ''): string {
  const a = alias ? `${alias}.` : '';
  return `NOT (coalesce(${a}"CO_BOOK"::text,'')='000' AND coalesce(${a}"BOOK_NAME"::text,'')='${CARRIED_OPENING_BOOK_NAME}')`;
}

/** ` AND <not carried>` for a reader that is not scoped to one year; empty for a year-scoped reader. */
export function carriedOpeningFilter(yearScoped: boolean, alias = ''): string {
  return yearScoped ? '' : ` AND ${notCarriedOpening(alias)}`;
}
