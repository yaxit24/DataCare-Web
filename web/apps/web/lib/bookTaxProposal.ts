/**
 * The tax a NEW Purchase, Purchase (HM) or Purchase Rtn voucher proposes (B24, B101, B113), and B397: which book that
 * proposal is for.
 */

/** A TAX_MAST row as the entry helps list it. */
export interface ProposalTaxRow {
  code: string;
  pct: number | string;
}

/** A book as BookSelect offers it: its code and its BOOK_TYPE. */
export interface ProposalBook {
  CO_BOOK: string;
  BOOK_TYPE?: string | null;
}

/**
 * The tax a new voucher proposes: TAX_MAST code 10 on a tax-invoice book (TR_PURC.cs:12017-12058,
 * TR_KR_ISU.cs:4563-4577), none on any other book or on the URD books 043/044 (TR_PURC.cs:12043).
 */
export function proposedTaxRow(
  bookType: unknown,
  coBook: unknown,
  rows: readonly ProposalTaxRow[],
): { code: string; pct: string } {
  const isTax =
    String(bookType ?? '')
      .trim()
      .toUpperCase() === 'T';
  const urd = ['043', '044'].includes(String(coBook ?? '').trim());
  if (!isTax || urd) return { code: '', pct: '0' };
  const row = rows.find((r) => r.code === '10');
  // No code 10: the desktop leaves the tax row unfilled (TR_PURC.cs:12045-12058, TR_KR_ISU.cs:4563-4577).
  return row ? { code: row.code, pct: String(row.pct) } : { code: '', pct: '0' };
}

/**
 * What the screen shows at the moment a proposal is applied: the book in its Book box and the voucher it has open
 * ('' for a new one). The screen writes both here at the same moment as its own state, so a proposal that runs late
 * (the tax list answering after the book changed, or a Cancel / neighbour step / "not found" that finishes after an
 * `await`) reads the book shown NOW, never the book of the render that started it.
 */
export interface TaxScreen {
  book: string;
  loadedVchNo: string;
  /**
   * The operator picked or typed the tax of this voucher. Only the PROPOSAL follows the book: a late tax list leaves a
   * chosen tax alone. A book chosen, New or Cancel proposes afresh (CLEAR_DATA fills the row again, TR_KR_ISU.cs:4505).
   */
  touched?: boolean;
}

/**
 * B397: the tax to propose for the screen as it stands, or null when nothing may be proposed: an opened voucher keeps
 * its stored tax (DISPLAY_DATA), and a tax the operator chose stays. CLEAR_DATA proposes only from the form's own book (FormBookType, TR_KR_ISU.cs:4396,
 * :4505; TR_PURC.cs:12017), so the answer depends on `screen.book` alone and on no book a caller remembers.
 */
export function screenTaxProposal(
  screen: Readonly<TaxScreen>,
  books: readonly ProposalBook[],
  rows: readonly ProposalTaxRow[],
): { code: string; pct: string } | null {
  if (screen.loadedVchNo || screen.touched) return null;
  const row = books.find((b) => b.CO_BOOK === screen.book);
  return proposedTaxRow(row?.BOOK_TYPE, screen.book, rows);
}

/**
 * B397: the proposal of one screen, kept outside React so its order can be tested. The screen calls `showBook` and
 * `showVoucher` when it sets its book and its opened voucher, `touch` when the operator picks or types a tax, and
 * `propose` when it chooses a book or clears the voucher (that proposes afresh, over a chosen tax too). The tax list's
 * effect calls `listArrived`, which may run AFTER a book change that came later than the list itself: it proposes
 * for the book shown at that moment, and never over a chosen tax or an opened voucher.
 */
export function createTaxProposer(
  books: () => readonly ProposalBook[],
  apply: (proposed: { code: string; pct: string }) => void,
) {
  const screen: Required<TaxScreen> = { book: '', loadedVchNo: '', touched: false };
  let codes: readonly ProposalTaxRow[] = [];
  const offer = () => {
    const proposed = screenTaxProposal(screen, books(), codes);
    if (proposed) apply(proposed);
  };
  return {
    showBook: (book: string) => {
      screen.book = book;
    },
    showVoucher: (vchNo: string) => {
      screen.loadedVchNo = vchNo;
    },
    touch: () => {
      screen.touched = true;
    },
    propose: () => {
      screen.touched = false;
      offer();
    },
    listArrived: (rows: readonly ProposalTaxRow[]) => {
      codes = rows;
      if (rows.length && screen.book) offer();
    },
    /** The book and the opened voucher on the screen now, for a result that lands after an `await`. */
    shown: (): Readonly<TaxScreen> => ({ ...screen }),
    /** The tax list as last read. */
    codes: () => codes,
  };
}
