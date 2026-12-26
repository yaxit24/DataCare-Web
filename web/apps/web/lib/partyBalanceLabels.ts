/**
 * The party's balances over the Wh Sales grid: six labels, each with its own word (LOpAmt, LOpGold, LOpSilver,
 * TR_WH_SALE.cs:12316-12356, and LClAmt, lClGold, LClSilver, :15675-15716; U325). TR_TOUR_SALE writes the same
 * (:10216-10292). Contra and Fine Jv have one label with the word Fine (lib/acBalance.ts).
 */
export interface PartyBalance {
  amount: number;
  gold: number;
  silver: number;
}
export interface PartyBalanceLabel {
  text: string;
  tone: 'cr' | 'dr' | 'nil';
}

const WORD = { amount: 'Amt', gold: 'Gold', silver: 'Silvr' } as const;

/** Cr minus Dr: a positive figure is a credit balance. */
export function partyBalanceLabel(value: number, unit: keyof PartyBalance): PartyBalanceLabel {
  const figure = Math.abs(value).toFixed(unit === 'amount' ? 2 : 3);
  if (!Number(figure)) return { text: `: ${WORD[unit]}`, tone: 'nil' };
  return value > 0
    ? { text: `${figure} : Cr ${WORD[unit]}`, tone: 'cr' }
    : { text: `${figure} : Dr ${WORD[unit]}`, tone: 'dr' };
}

/**
 * The closing balance: money plus Payment Os less Received Os; the voucher's fine goes to gold or to silver by the Item
 * Type box, and the other metal keeps its opening (TR_WH_SALE.cs:15621-15674).
 */
export function closingBalance(
  opening: PartyBalance,
  band: { paymentOs: number; receivedOs: number; totFineCr: number; totFineDr: number },
  itemType: string,
): PartyBalance {
  const fine = band.totFineCr - band.totFineDr;
  const silver = itemType === 'S';
  return {
    amount: opening.amount + band.paymentOs - band.receivedOs,
    gold: opening.gold + (silver ? 0 : fine),
    silver: opening.silver + (silver ? fine : 0),
  };
}
