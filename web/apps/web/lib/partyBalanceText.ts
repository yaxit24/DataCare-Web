/**
 * U30: the party balance banner's money text. The desktop writes a balance `0.00` with its side, and a zero balance
 * with no side (`LOpAmt`, TR_SALE.cs:14469-14479). The banner showed "₹0 Dr" for a party whose ledger said 0.20 Cr:
 * the figure had been read before the sale was saved and a zero was labelled Dr.
 */
export interface PartyBalanceText {
  text: string;
  tone: 'dr' | 'cr' | 'nil';
}

const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** `amount` is the size of the balance and `sign` its side, as GET /party/:acCode/balance answers. */
export function partyBalanceText(amount: number, sign: 'Dr' | 'Cr'): PartyBalanceText {
  const signed = (Number(amount) || 0) * (sign === 'Cr' ? -1 : 1); // positive = Dr
  const shown = money(Math.abs(signed));
  if (shown === money(0)) return { text: `₹${money(0)}`, tone: 'nil' };
  return signed > 0 ? { text: `₹${shown} Dr`, tone: 'dr' } : { text: `₹${shown} Cr`, tone: 'cr' };
}
