import { withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { completeFinanceScope, configuredBookTx } from './lifecycle.js';

/** A Fine JV request the desktop would refuse, or one that names a book Fine Jv Entry cannot use. */
export class FineJvValidationError extends Error {
  constructor(m: string) {
    super(m);
    this.name = 'FineJvValidationError';
  }
}

export type Book = Awaited<ReturnType<typeof configuredBookTx>>;

const FINE_JV_MAIN_BOOK = 'FINE JV';

/** MDI_FORM.cs:8360-8365 opens Fine Jv Entry on a FINE JV book only; TR_CONTRA.cs:3135-3137 tests the same family. */
function requireFineJvFamily(book: { mainBook: string }): void {
  if (book.mainBook.trim().toUpperCase() !== FINE_JV_MAIN_BOOK)
    throw new FineJvValidationError(
      `fine-jv requires BOOK_DATA.MAIN_BOOK='${FINE_JV_MAIN_BOOK}' for the configured book`,
    );
}

/** Ac_Ledr.cs:846 joins `B.MAIN_BOOK = 'FINE JV' AND B.BOOK_INOUT = 'I'`; no other book posts fine legs. */
function requireFineJvBook(book: { mainBook: string; inout: string }): void {
  requireFineJvFamily(book);
  if (book.inout.trim().toUpperCase() !== 'I')
    throw new FineJvValidationError('fine-jv requires an inward FINE JV book');
}

/** The configured book, after the FINE JV family check and the direction a posting needs (writers, Data Refresh). */
export async function fineJvBookTx(tx: Tx, scope: VoucherScope): Promise<Book> {
  const book = await configuredBookTx(tx, scope);
  requireFineJvBook(book);
  return book;
}

/**
 * The configured book for a read: the family check alone. The F1 help and the reload select from CONTRA_DATA with no
 * condition on the book's direction (TR_CONTRA.cs:3135-3140, :2467), so a FINE JV book of either direction is listed,
 * reopened and printed; only a posting needs the inward book (`fineJvBookTx`).
 */
export async function fineJvFamilyBookTx(tx: Tx, scope: VoucherScope): Promise<Book> {
  const book = await configuredBookTx(tx, scope);
  requireFineJvFamily(book);
  return book;
}

/** The book of a print: a read, so the family check alone. */
export async function fineJvPrintBook(prisma: TxBudgetPrisma, scope: VoucherScope): Promise<Book> {
  completeFinanceScope(scope);
  return withTxBudget(prisma, scope.tenantId, 'read', (tx) => fineJvFamilyBookTx(tx, scope));
}
