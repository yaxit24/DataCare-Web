import { formatDesktopDate, toIsoDate } from '@datacare/core';
import type { MLine } from '../components/CashBankGrid';

/**
 * What the Cash/Bank screen (TR_CASH, `PaymentForm.tsx`) sends and keeps, as pure functions so each rule is tested on its
 * own (`test/cashBankEntry.test.ts`).
 */

const nn = (v: string) => Number(v || 0);

/**
 * The bank layout of a single-party entry: Chq No, Clearing Dt and Charges, and the Chq Ac Name and Bank Name boxes. A
 * BANK REC / BANK PAY book always lays them out (TR_CASH.cs:1754-1772), which is the web's BANK mode. The web's CHEQUE
 * mode is an older label that keeps the three boxes it always had (`hasChequeCells`); card and UPI are web additions
 * with their own boxes (D17).
 */
export const hasBankCells = (mode: string): boolean => mode === 'bank';

/** The three boxes the web's CHEQUE mode has always shown: Cheque No, Chq Ac Name and Bank Name. */
export const hasChequeCells = (mode: string): boolean => mode === 'cheque';

/** The modes that settle through a bank book: the generic PAYMENT book is a BANK PAY book in them. */
const bankFamily = (mode: string): boolean => hasBankCells(mode) || hasChequeCells(mode);

/**
 * TR_CASH.cs:2297-2300: picking the account of the last row of a BANK PAY voucher sets the Chq Ac Name box to the account
 * name, whether the box is empty or not; a BANK REC or cash book leaves it alone. The one-party form shows one row, which
 * is that last row also when the voucher was read back (DISPLAY_DATA ends with `Rows -= 1`, :2782-2826), so a change of
 * party on a saved cheque names its new payee. The web's generic PAYMENT book is a BANK PAY book in the bank modes.
 */
export function payeeAfterPick(
  at: { kind: 'receipt' | 'payment'; mainBook: string; mode: string },
  accountName: string,
  current: string,
): string {
  const bankPay =
    at.kind === 'payment' &&
    (at.mainBook === 'BANK PAY' || (at.mainBook === 'PAYMENT' && bankFamily(at.mode)));
  return bankPay ? accountName : current;
}

/** TR_CASH.cs:3211-3213, the delete right's refusal. */
export const DELETE_RIGHTS_MESSAGE = 'You Have No Rights.....';
/** TR_CASH.cs:3215, the question a delete that passed both checks asks. */
export const DELETE_QUESTION = 'Are You Sure To Delete This Voucher now?';

/** The delete's first check: the Lock Date is on or after the voucher's (TR_CASH.cs:3207-3209). */
export function lockedMessage(lockDate: string, vchDate: string): string | null {
  if (!lockDate || !vchDate || lockDate < vchDate) return null;
  return `You Cant Save and Delete This Voucher Becouse Lock Date is = ${formatDesktopDate(lockDate)} ....`;
}

/**
 * What a Delete checks before it asks, in the desktop's order (TR_CASH.cs:3207-3213): the Lock Date, then the delete right,
 * which the voucher's own USER_DELETE flag stands in for (`UsDelete` or `UserDelete`). Null lets the delete go on to the
 * question (`DELETE_QUESTION`). The server checks the same things again on the request.
 */
export function deleteRefusal(v: {
  lockDate: string;
  vchDate: string;
  canDelete: boolean;
  userDelete: boolean;
}): string | null {
  return (
    lockedMessage(v.lockDate, v.vchDate) ??
    (v.canDelete || v.userDelete ? null : DELETE_RIGHTS_MESSAGE)
  );
}

/**
 * The number CLEAR_DATA writes into Voucher No after a save: the highest number plus one (TR_CASH.cs:2674-2683). A new
 * voucher took the number that was shown, so the next is one more; an edit took none, so the shown one stays.
 */
export function numberAfterSave(saved: { vchNo: number; edited: boolean }, shown: string): string {
  return saved.edited ? shown : String(saved.vchNo + 1).padStart(5, '0');
}

/** The grid lines a multi-line save sends: rows with an account and an Amount or Kasar (TR_CASH.cs:3014, :3028-3045). */
export function gridLinesBody(lines: MLine[], bankLayout: boolean) {
  return lines
    .filter((l) => l.partyAc.trim() && nn(l.amount) + nn(l.kasar) !== 0)
    .map((l) => ({
      partyAc: l.partyAc.trim(),
      partyName: l.partyName || undefined,
      amount: nn(l.amount),
      kasar: l.kasar ? nn(l.kasar) : undefined,
      itDesc: l.itDesc || undefined,
      // The bank grid's own cells. An edit replaces the grid, so every cell goes back.
      ...(bankLayout
        ? {
            chqNo: l.chqNo.trim(),
            clrDate: l.clrDate || undefined,
            bankCharges: nn(l.charges),
            chqPrintName: l.chqPrintName.trim(),
            bankName: l.bankName.trim(),
          }
        : {}),
    }));
}

/** The boxes of a single-party entry, as the operator typed them. */
export interface SingleEntry {
  partyAc: string;
  partyName: string;
  amount: string;
  kasar: string;
  narration: string;
  pan: string;
  chqNo: string;
  clrDate: string;
  charges: string;
  chqPrintName: string;
  bankName: string;
  cardCommissionPct: string;
  upiId: string;
}

/**
 * The request body of a single-party save. The bank layout's cells go back whole, an empty box as an empty cell, so an
 * edit that clears one clears it (the writer keeps a saved value only for a cell the request omits). An empty Clearing
 * Dt saves the voucher date (TR_CASH.cs:3022-3029).
 */
export function buildSingleBody(
  head: {
    kind: 'receipt' | 'payment';
    coBook: string;
    vchDate: string;
    mode: string;
    bankAc: string;
    empCode: string;
  },
  e: SingleEntry,
): Record<string, unknown> {
  const { kind, mode } = head;
  return {
    coBook: head.coBook,
    vchDate: head.vchDate,
    partyAc: e.partyAc,
    partyName: e.partyName || undefined,
    amount: Number(e.amount),
    mode,
    bankAc: head.bankAc || undefined,
    pan: e.pan || undefined,
    kasar: e.kasar ? Number(e.kasar) : undefined,
    empCode: head.empCode || undefined,
    itDesc: e.narration,
    ...(hasBankCells(mode)
      ? {
          chqNo: e.chqNo.trim() || undefined,
          clrDate: e.clrDate,
          bankCharges: nn(e.charges),
          chqPrintName: e.chqPrintName.trim(),
          bankName: e.bankName.trim(),
        }
      : {}),
    // The cheque's payee and the bank box (TR_CASH.cs:3041-3044); the saved voucher's cheque print reads them.
    ...(hasChequeCells(mode)
      ? {
          chqNo: e.chqNo.trim() || undefined,
          chqPrintName: e.chqPrintName.trim() || undefined,
          bankName: e.bankName.trim() || undefined,
        }
      : {}),
    ...(kind === 'receipt' && mode === 'card'
      ? {
          cardCommissionPct: e.cardCommissionPct ? Number(e.cardCommissionPct) : undefined,
          bankName: e.bankName || undefined,
        }
      : {}),
    ...(kind === 'receipt' && mode === 'upi'
      ? { upiId: e.upiId || undefined, bankName: e.bankName || undefined }
      : {}),
  };
}

/** TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row (TR_CASH.cs:2742-2834). */
export function linesFromVoucher(rows: Array<Record<string, unknown>>): MLine[] {
  return rows.map((l) => ({
    partyAc: String(l.partyAc ?? ''),
    partyName: String(l.partyName ?? ''),
    amount: String(l.amount ?? ''),
    kasar: Number(l.kasar ?? 0) ? String(l.kasar) : '',
    itDesc: String(l.itDesc ?? ''),
    chqNo: String(l.chqNo ?? ''),
    clrDate: l.clrDate ? toIsoDate(l.clrDate) : '',
    charges: Number(l.bankCharges ?? 0) ? String(l.bankCharges) : '',
    chqPrintName: String(l.chqPrintName ?? ''),
    bankName: String(l.bankName ?? ''),
  }));
}
