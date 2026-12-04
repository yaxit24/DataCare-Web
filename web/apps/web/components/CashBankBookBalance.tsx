'use client';
import { bookBalanceLabel } from '../lib/cashBankEntry';
import type { BookBalance } from '../lib/cashBankEntryState';

// The desktop draws a credit balance red and a debit balance blue (TR_CASH.cs:2718, :2723); the account balance labels of
// Contra and Fine Jv (`LOpAmt`) use the other way round.
const TONE_COLOUR = { cr: '#b91c1c', dr: '#1d4ed8', nil: 'inherit' } as const;

/**
 * The book balance label of the Cash/Bank screens (`LBookAmt`, TR_CASH.cs:1610-1619, :2698-2727), top right: the closing
 * balance of the book's slot 1 account, "1000.00 : Dr Balance", "250.00 : Cr Balance" or ": Balance". It shows nothing until
 * the first answer; a book with no slot 1 account keeps the text CLEAR_DATA starts with, ": Amt".
 */
export function CashBankBookBalance({ book }: { book: BookBalance | null }) {
  if (!book) return null;
  const label = bookBalanceLabel(book.acCode ? book.balance : null);
  return (
    <span
      aria-label="Book balance"
      data-testid="book-balance"
      data-tone={label.tone}
      style={{ fontWeight: 600, color: TONE_COLOUR[label.tone] }}
    >
      {label.text}
    </span>
  );
}
