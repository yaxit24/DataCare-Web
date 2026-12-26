import type { LedgerLine } from '../posting/posting.js';

/** The CONTRA_DATA fields Contra_Ledr reads; a row of `contraRows` has them all. */
export interface ContraLedgerRow {
  SR_NO: number;
  AC_CODE: string;
  LD_CODE: string;
  DR_AMT: number;
  CR_AMT: number;
  IT_DESC: string | null;
  /** The row's own user, which Contra_Ledr copies (A.MAIN_USER); without it the voucher's. */
  MAIN_USER?: string;
}

/**
 * B108: does this book get the money legs of Contra_Ledr? Its two INSERT ... SELECT statements join BOOK_DATA
 * `WHERE B.MAIN_BOOK = 'CONTRA' AND B.BOOK_INOUT = 'O'` (Ac_Ledr.cs:842, :844), so an inward Contra book
 * saves CONTRA_DATA, the day book and the remarks and nothing else. The installer's book in use, 017 Contra Entry, is
 * 'O', and so is the web's CON (CON-066); 214 "Contra Entry 1" is 'I' but not in use (CUR_USE 'N', MS_UPDATE.cs:19237). SQL Server compares case-blind and ignores trailing blanks, hence the trim and upper-case.
 */
export function contraPostsLedger(book: { mainBook: string; inout: string }): boolean {
  return book.mainBook.trim().toUpperCase() === 'CONTRA' && book.inout.trim().toUpperCase() === 'O';
}

/** Contra_Ledr (Ac_Ledr.cs:840-): one leg per row, STR(SR_NO)+'01' for a credit, +'02' for a debit. */
export function contraLedger(
  key: Record<string, unknown>,
  vchType: string,
  rows: ContraLedgerRow[],
  vchDate: Date,
  /** A.HD_VCH_NO and A.MAIN_USER of the voucher (Ac_Ledr.cs:842-844; B293). */
  identity: { hiddenVoucherNo?: string; mainUser?: string } = {},
): LedgerLine[] {
  const user = (row: ContraLedgerRow) => row.MAIN_USER ?? identity.mainUser;
  return rows.map((row) => ({
    ...key,
    VCH_TYPE: vchType,
    VCH_DATE: vchDate,
    legKeySuffix: `${row.SR_NO}${row.CR_AMT !== 0 ? '01' : '02'}`.padStart(12, ' '),
    AC_CODE: row.AC_CODE,
    LD_CODE: row.LD_CODE,
    DR_AMT: row.DR_AMT,
    CR_AMT: row.CR_AMT,
    IT_TYPE: 'A',
    IT_DESC: row.IT_DESC ?? '',
    ...(identity.hiddenVoucherNo ? { HD_VCH_NO: identity.hiddenVoucherNo } : {}),
    ...(user(row) ? { MAIN_USER: user(row) } : {}),
  }));
}
