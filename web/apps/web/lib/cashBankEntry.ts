import { formatDesktopDate, toIsoDate } from '@datacare/core';
import type { MLine } from '../components/CashBankGrid';

/**
 * What the Cash/Bank screen (TR_CASH, `PaymentForm.tsx`) sends and keeps, as pure functions so each rule is tested on its
 * own (`test/cashBankEntry.test.ts`).
 */

const nn = (v: string) => Number(v || 0);

/**
 * The bank layout's cells of a single-party entry: Chq No, Clearing Dt and Charges, and the Chq Ac Name and Bank Name
 * boxes. A BANK REC / BANK PAY book always lays them out (TR_CASH.cs:1754-1772); the web's bank and cheque modes are that
 * layout (card and UPI are web additions with their own boxes, D17).
 */
export const hasBankCells = (mode: string): boolean => mode === 'bank' || mode === 'cheque';

/**
 * TR_CASH.cs:2297-2300: picking the account of a new row in a BANK PAY book sets the Chq Ac Name box to the account name,
 * whether the box is empty or not; a BANK REC or cash book leaves it alone, and so does a row that is already saved. The
 * web's generic PAYMENT book is a BANK PAY book while it is in the bank layout.
 */
export function payeeAfterPick(
  at: { kind: 'receipt' | 'payment'; mainBook: string; mode: string; saved: boolean },
  accountName: string,
  current: string,
): string {
  const bankPay =
    at.kind === 'payment' &&
    (at.mainBook === 'BANK PAY' || (at.mainBook === 'PAYMENT' && hasBankCells(at.mode)));
  return bankPay && !at.saved ? accountName : current;
}

/** The delete's first check, before the rights and the question: the Lock Date is on or after the voucher's (TR_CASH.cs:3207-3209). */
export function lockedMessage(lockDate: string, vchDate: string): string | null {
  if (!lockDate || !vchDate || lockDate < vchDate) return null;
  return `You Cant Save and Delete This Voucher Becouse Lock Date is = ${formatDesktopDate(lockDate)} ....`;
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
