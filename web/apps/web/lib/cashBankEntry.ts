import { contraTyped, formatDesktopDate, round, toIsoDate, vbVal } from '@datacare/core';
import type { MLine } from '../components/CashBankGrid';

/**
 * What the Cash/Bank screen (TR_CASH, `PaymentForm.tsx`) sends and keeps, as pure functions so each rule is tested on its
 * own (`test/cashBankEntry.test.ts`, `test/cashBankWin2.test.ts`).
 */

/**
 * An amount cell when the cursor leaves it: `Format(Val(text), "0.00")` (MSG_LeaveCell, TR_CASH.cs:1979-1983). `Val` reads the
 * leading number, so "15x" is 15.00 and a blank cell 0.00. Save reads the same figure (:3041-3043).
 */
export const amountCell = (text: string): string => round(vbVal(text), 2).toFixed(2);
const nn = (text: string): number => round(vbVal(text), 2);

/**
 * U211: `TR_CASH_KeyPress` (TR_CASH.cs:2862-2875; the form has KeyPreview, :1719) sees every key typed on the form. It
 * replaces the key with its upper-case and swallows key 39, the apostrophe, so a remark, a payee or a bank name is held in
 * capitals without apostrophes. The rule is the Contra form's (`TR_CONTRA_KeyPress`, one function in `@datacare/core`):
 * the screen applies it as the operator types and the writer to what it is sent.
 */
export const cashBankTyped = contraTyped;

/**
 * U215: Enter in the Amount cell (TEXT_ENTRY_KeyDown column 5, TR_CASH.cs:2305-2310): `Val(text) == 0` keeps the cursor in
 * the cell, so a row without an Amount is not walked past. `Val` reads the leading number, as `vbVal` does.
 */
export const amountEnterStays = (text: string): boolean => vbVal(text) === 0;

/** The book balance label (`LBookAmt`): its text and the colour it is drawn in. */
export interface BookBalanceLabel {
  text: string;
  tone: 'cr' | 'dr' | 'nil';
}

/**
 * U202: CLEAR_DATA sums `CR_AMT - DR_AMT` of the book's slot 1 account and writes it as the desktop writes a figure,
 * `Format(x, "0.00")`, so no thousands separator (TR_CASH.cs:2715-2727): a positive sum is "<n> : Cr Balance" in red, a
 * negative one "<n> : Dr Balance" in blue, and none ": Balance". A book with no slot 1 account keeps the text CLEAR_DATA
 * starts with, ": Amt" (:2666). `amount` is the sum as the server answers it: Cr positive.
 */
export function bookBalanceLabel(amount: number | null): BookBalanceLabel {
  if (amount === null) return { text: ': Amt', tone: 'nil' };
  const figure = round(amount, 2);
  if (figure > 0) return { text: `${figure.toFixed(2)} : Cr Balance`, tone: 'cr' };
  if (figure < 0) return { text: `${Math.abs(figure).toFixed(2)} : Dr Balance`, tone: 'dr' };
  return { text: ': Balance', tone: 'nil' };
}

/**
 * U203: Esc on the form (TR_CASH_KeyDown, TR_CASH.cs:3229-3248). The desktop closes the form when the totals still equal
 * the loaded ones and otherwise goes to the Employee box. The web closes only a screen with nothing entered and no voucher
 * open: leaving a half-typed entry would lose text the desktop's totals test cannot see. A loaded voucher left unchanged
 * closes (DISPLAY_DATA sets OldValTot = NewValTot, TR_CASH.cs:2833-2835, 3235-3237).
 */
export function escapeAction(at: {
  entered: boolean;
  loaded: boolean;
  edited?: boolean;
}): 'close' | 'employee' {
  if (at.loaded) return at.edited ? 'employee' : 'close';
  return at.entered ? 'employee' : 'close';
}

/** The cash amount above which the web-only PAN box is an Enter stop. It is not the company's cash limit (CO_SET.CASH_LIMIT), which the server checks. */
export const PAN_CASH_LIMIT = 200000;

/**
 * Kasar Enter on one party: the desktop goes on to the next row, the web to Save (TR_CASH.cs:2312-2326). The web-only PAN
 * box is a stop only for a cash amount over the limit with PAN still empty; everything else keeps the desktop order.
 */
export function kasarEnterTarget(at: {
  mode: string;
  amount: string;
  pan: string;
}): 'pan' | 'save' {
  const over = at.mode === 'cash' && vbVal(at.amount) > PAN_CASH_LIMIT;
  return over && at.pan.trim() === '' ? 'pan' : 'save';
}

/**
 * Something is typed on the entry: in a box of the one party (`SingleEntry` and Employee) or in a cell of the grid. A
 * Clearing Dt that still holds the voucher date is the default the screen put there (U241), not typed text, and so is the
 * 0.00 an amount cell shows once the cursor has passed it.
 */
const AMOUNT_CELLS = ['amount', 'charges', 'kasar'];
export function entryHasText(single: object, lines: MLine[], vchDate = ''): boolean {
  const typed = (cells: object) =>
    Object.entries(cells).some(
      ([key, v]) =>
        String(v).trim() !== '' &&
        !(key === 'clrDate' && vchDate !== '' && String(v) === vchDate) &&
        !(AMOUNT_CELLS.includes(key) && String(v) === '0.00'),
    );
  return typed(single) || lines.some(typed);
}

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
 * U241: a Clearing Dt cell holds the voucher date until the operator types another over it. The desktop fills the cell
 * with the voucher date when a row is appended (`CommPassAdd`, TR_CASH.cs:1861-1868, run by MSG_CLEAR :1811 at open and
 * after every save) and again when the date is entered on a new voucher (`mVchDate_KeyDown`, :3503-3509), so the cell a
 * bank book opens with shows the date the save would store. This is the second step for one cell: when the voucher date
 * changes from `before` to `now`, a cell that still holds `before` moves to `now`, and a date typed over it stays.
 */
export function followVoucherDate(held: string, before: string, now: string): string {
  return held === before ? now : held;
}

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
/** TR_CASH.cs:2113, what Ctrl+D asks before it blanks a grid row, and :2124, what it says after. */
export const BLANK_ROW_QUESTION = 'This Row Record will Removed permantley ?';
export const BLANK_ROW_DONE = 'Please Save This Voucher Then Effect....';
/** TR_CASH.cs:3215, the question a delete that passed both checks asks. */
export const DELETE_QUESTION = 'Are You Sure To Delete This Voucher now?';
/** TR_CASH.cs:3224, what a delete that went through says before the screen clears (U213). */
export const DELETE_SUCCESS = 'Delete Success.';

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

/**
 * The grid lines a multi-line save sends: rows with an account and an Amount or Kasar (TR_CASH.cs:3014, :3028-3045), each
 * with its own number in the grid, which a blanked row above it does not change (`SR_NO = Val(grid column 0)`, :3034).
 */
export function gridLinesBody(lines: MLine[], bankLayout: boolean) {
  return lines
    .map((l, i) => ({ ...l, srNo: i + 1 }))
    .filter((l) => l.partyAc.trim() && nn(l.amount) + nn(l.kasar) !== 0)
    .map((l) => ({
      srNo: l.srNo,
      partyAc: l.partyAc.trim(),
      partyName: l.partyName || undefined,
      amount: nn(l.amount),
      kasar: nn(l.kasar) || undefined,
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
    /** mTime, the clock the form shows: a create stores it with the voucher date (TR_CASH.cs:3048). Blank sends none. */
    vchTime?: string;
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
    vchTime: head.vchTime || undefined,
    partyAc: e.partyAc,
    partyName: e.partyName || undefined,
    amount: nn(e.amount),
    mode,
    bankAc: head.bankAc || undefined,
    pan: e.pan || undefined,
    kasar: nn(e.kasar) || undefined,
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

/**
 * TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row, the amounts as "0.00" (TR_CASH.cs:2742-2834, :2812-2814).
 * The Clearing Dt cell shows the saved CLR_DATE, which is the voucher date unless another was typed (:2821, :3022-3029);
 * the API leaves that ordinary date out of a line, so a bank voucher passes its date in `vchDate`.
 */
export function linesFromVoucher(rows: Array<Record<string, unknown>>, vchDate = ''): MLine[] {
  return rows.map((l) => ({
    partyAc: String(l.partyAc ?? ''),
    partyName: String(l.partyName ?? ''),
    amount: amountCell(String(l.amount ?? '')),
    kasar: amountCell(String(l.kasar ?? '')),
    itDesc: String(l.itDesc ?? ''),
    chqNo: String(l.chqNo ?? ''),
    clrDate: l.clrDate ? toIsoDate(l.clrDate) : vchDate,
    charges: amountCell(String(l.bankCharges ?? '')),
    chqPrintName: String(l.chqPrintName ?? ''),
    bankName: String(l.bankName ?? ''),
  }));
}
