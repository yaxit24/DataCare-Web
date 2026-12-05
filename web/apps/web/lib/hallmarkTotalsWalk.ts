/**
 * The Hallmark Sale totals grid's Enter walk (TR_SALE_HM MSG2_TOTAL_KeyDown, TR_SALE_HM.cs:13560-13716), written as a
 * pure function so the order is testable. A stop is the aria-label of a box on the Settlement panel, or one of
 * the special targets below. Desktop rows: 7 Cheque, 8 Card (an amount other than 0 enters the row's account cell,
 * :13596-13608), 9 Order (non-zero enters the order grid), 10-11 Old Gold / Silver (non-zero enters the old metal
 * grid), 12 Scheme, 13 Cash (F2 opens the UPI panel, :13720-13727), 14 Cash Paid, 15 Kasar (ends at the employee box;
 * the web screen has none, so the walk ends at Save).
 */
export type TotalsStop =
  | 'Cheque Amt'
  | 'Cheque Bank A/c'
  | 'Chq No'
  | 'Bank Name'
  | 'Card Amt'
  | 'Card A/c'
  | 'order-grid'
  | 'old-gold-grid'
  | 'old-silver-grid'
  | 'Scheme Amt'
  | 'Scheme A/c'
  | 'Cash Amt'
  | 'Cash Paid Amt'
  | 'Kasar Amt'
  | 'Employee'
  | 'Narration'
  | 'save';

export interface TotalsWalkState {
  chequeAmt: string;
  cardAmt: string;
  schemeAmount: string;
  order: number;
  oldGold: number;
  oldSilver: number;
}

const val = (v: string) => Number.parseFloat(v) || 0;

/** The stop after `from`; undefined when `from` is not a stop of the walk. */
export function nextTotalsStop(from: string, s: TotalsWalkState): TotalsStop | undefined {
  // Rows 10 and 11 are separate stops: a non-zero amount enters the old metal grid (TR_SALE_HM.cs:13644-13716).
  const afterOrder = (): TotalsStop =>
    s.oldGold !== 0 ? 'old-gold-grid' : s.oldSilver !== 0 ? 'old-silver-grid' : 'Scheme Amt';
  const afterCard = (): TotalsStop => (s.order !== 0 ? 'order-grid' : afterOrder());
  switch (from) {
    case 'Cheque Amt':
      return val(s.chequeAmt) !== 0 ? 'Cheque Bank A/c' : 'Card Amt';
    case 'Cheque Bank A/c':
      return 'Chq No';
    case 'Chq No':
      return 'Card Amt';
    case 'Card Amt':
      return val(s.cardAmt) !== 0 ? 'Card A/c' : afterCard();
    case 'Card A/c':
      return afterCard();
    case 'Scheme Amt':
      return val(s.schemeAmount) !== 0 ? 'Scheme A/c' : 'Cash Amt';
    case 'Scheme A/c':
      return 'Cash Amt';
    case 'Cash Amt':
      return 'Cash Paid Amt';
    case 'Cash Paid Amt':
      return 'Kasar Amt';
    case 'Kasar Amt':
      return 'Employee';
    case 'Employee':
      return 'Bank Name';
    case 'Bank Name':
      return 'Narration';
    case 'Narration':
      return 'save';
    default:
      return undefined;
  }
}
