/**
 * G506: where Enter on a Sales settlement amount (Cheque, Card, Scheme) goes.
 *
 * TR_SALE.cs:18678-18755: a non-zero amount goes to its account cell (`Col = 1`) while `RowChang` is false, and the cell
 * shows the account it holds (:18735-18744, `MSG2_TOTAL_EnterCell`). Only an empty cell gets "." (:18741), which no
 * account is, so only then does the next Enter open MS_HELP (:18384-18390); an account already there is found and kept.
 * Taking an account in the help or finding it sets `RowChang` (:18415, :18423); the next Enter on the amount uses it up
 * and goes to the next row (`Row += 1`, `Col = 3`, :18692, :18748), whatever the amount was typed to meanwhile.
 *
 * - `help`: to the account, with its help open (no account yet);
 * - `account`: to the account, which stays as it is (no help);
 * - `next`: on to the next row (a blank or zero amount, or an account taken since the last move on).
 *
 * The web keeps `taken` in the component, so a bill saved by mouse right after a pick leaves it set for the next bill.
 * An empty account therefore always opens the help, taken or not (review of #816, 2 Jan 2027): the operator hears of a
 * missing account at the amount, not at Save's refusal.
 */
export function settlementAmountEnter({
  amount,
  taken,
  account,
}: {
  amount: string;
  taken: boolean;
  account: string;
}): 'help' | 'account' | 'next' {
  const held = account.trim() !== '';
  if (Number(amount || 0) === 0 || (taken && held)) return 'next';
  return held ? 'account' : 'help';
}
