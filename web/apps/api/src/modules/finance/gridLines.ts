import { round } from '@datacare/core';
import type { ReceiptPaymentLine } from './finance.js';

/** A refusal the operator sees (HTTP 400). Defined here so the grid rules below need nothing from finance.ts at run time. */
export class FinanceValidationError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'FinanceValidationError';
  }
}

const figures = (l: ReceiptPaymentLine | undefined): number =>
  round((Number(l?.amount) || 0) + (Number(l?.kasar) || 0), 2);

const readable = (value: unknown): boolean =>
  value == null ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  (typeof value === 'string' && Number.isFinite(Number(value.trim())));

/** Nothing is taken for an empty grid but one that says so: the rows as a list, each figure blank or a number. */
function assertReadableGrid(
  lines: unknown,
  keys: readonly string[] = ['amount', 'kasar'],
): asserts lines is Array<Record<string, unknown>> {
  if (!Array.isArray(lines))
    throw new FinanceValidationError('lines is required: the rows of the voucher, as a list');
  lines.forEach((line, i) => {
    if (!line || typeof line !== 'object' || Array.isArray(line))
      throw new FinanceValidationError(`line ${i + 1} is not a row`);
    for (const key of keys)
      if (!readable(line[key]))
        throw new FinanceValidationError(`line ${i + 1}: ${key} is not a number`);
  });
}

/**
 * Whether the save of an opened voucher removes it: BtnSave_Click deletes the voucher's rows (TR_CASH.cs:2988-2989) before it
 * looks at the totals (:2990), so a grid whose Amounts and Kasars add up to 0, or which has no rows, leaves no voucher.
 * A row with a figure and no account is not that: it is a row the operator has not finished, and the save refuses it.
 * A request that cannot be read is refused, so it never removes a voucher.
 */
export function gridIsEmptied(lines: ReceiptPaymentLine[] | undefined): boolean {
  assertReadableGrid(lines);
  if (lines.some((l) => !String(l.partyAc ?? '').trim() && figures(l) !== 0)) return false;
  return (
    round(
      lines.reduce((sum, l) => sum + figures(l), 0),
      2,
    ) === 0
  );
}

/**
 * The same for Contra and Fine Jv (TR_CONTRA.cs:2739-2740): the voucher's rows are deleted first and written back only when
 * the Cr and Dr totals are not both 0. A row with a figure and no account, and unequal totals, are left to the save's own
 * refusals.
 */
export function contraGridIsEmptied(lines: unknown, figure: 'amount' | 'fine'): boolean {
  assertReadableGrid(lines, [figure]);
  const value = (l: Record<string, unknown>) => round(Number(l[figure]) || 0, 3);
  if (lines.some((l) => !String(l.acCode ?? '').trim() && value(l) !== 0)) return false;
  return ['DR', 'CR'].every(
    (side) =>
      round(
        lines
          .filter((l) => (String(l.crdr ?? '').toUpperCase() === 'CR' ? 'CR' : 'DR') === side)
          .reduce((sum, l) => sum + value(l), 0),
        3,
      ) === 0,
  );
}

/**
 * The grid lines the desktop saves. TR_CASH.cs:3014 saves a row when its account is not empty and
 * Amount + Kasar is not zero, so a line of Amount 0.00 with Kasar 5.00 (a balance written off with no cash
 * moving) is saved. Cash_Ledr/Bank_Ledr then write each ledger pair only for a non-zero column
 * (Ac_Ledr.cs:567 `A.REC_AMT <> 0`, :571 `A.KASAR_AMT <> 0`), so such a line posts the kasar pair alone. A negative
 * Amount or Kasar is saved as typed (:3041-3043) and both of its legs carry the negative figure.
 *
 * A grid whose Amounts and Kasars add up to 0 is no voucher (:2990). On a new voucher the desktop then writes nothing and
 * says nothing; the web answers with `emptyMessage`. A saved voucher is removed instead (gridIsEmptied).
 */
export function gridLinesToSave(
  rawLines: ReceiptPaymentLine[] | undefined,
  emptyMessage: string,
): ReceiptPaymentLine[] {
  const num = (v: unknown): number => round(Number(v) || 0, 2);
  const withAccount = (rawLines ?? []).filter((l) => l && String(l.partyAc ?? '').trim());
  const lines = withAccount.filter((l) => round(num(l.amount) + num(l.kasar), 2) !== 0);
  const total = lines.reduce((sum, l) => sum + num(l.amount) + num(l.kasar), 0);
  if (round(total, 2) === 0) throw new FinanceValidationError(emptyMessage);
  // The grid's own row numbers (CASH_DATA.SR_NO): every line carries one, rising, or none does.
  if (lines.some((l) => l.srNo !== undefined)) {
    const numbers = lines.map((l) => Number(l.srNo));
    if (numbers.some((n, i) => !Number.isInteger(n) || n < 1 || (i > 0 && n <= numbers[i - 1]!)))
      throw new FinanceValidationError('row numbers must be whole numbers from 1, in rising order');
    return lines.map((l, i) => ({ ...l, srNo: numbers[i]! }));
  }
  return lines;
}
