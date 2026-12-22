/**
 * The right of each Cash/Bank menu. The desktop checks USER_SET under the menu's own caption (MDI_FORM.cs:13963 Cash
 * Received, :13992 Cash Payment, :15882 Bank Received, :15911 Bank Payment; TR_CASH.cs:2378), and each menu opens only
 * the books of its own MAIN_BOOK. The web serves the four menus from two screens and two route families, so the book
 * decides which right a request needs. The generic RECEIPT and PAYMENT books of a web company take either kind: there
 * the mode decides, and without one either right will do.
 */
export type CashBankKind = 'receipt' | 'payment';

export const CASH_BANK_FORMS = {
  receipt: { cash: 'Cash / Bank/Cash Received', bank: 'Cash / Bank/Bank Received' },
  payment: { cash: 'Cash / Bank/Cash Payment', bank: 'Cash / Bank/Bank Payment' },
} as const;

export function cashBankForms(kind: CashBankKind, mainBook: unknown, mode?: unknown): string[] {
  const { cash, bank } = CASH_BANK_FORMS[kind];
  const main = String(mainBook ?? '')
    .trim()
    .toUpperCase();
  if (main.startsWith('CASH ')) return [cash];
  if (main.startsWith('BANK ')) return [bank];
  const way = String(mode ?? '')
    .trim()
    .toLowerCase();
  return way ? [way === 'cash' ? cash : bank] : [cash, bank];
}
