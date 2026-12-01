import { balanceLabel, type BalanceLabel } from './acBalance';

/** GET /party/:acCode/balance without `asOf` (api modules/finance/partyBalance.ts): Dr-positive money, `+` fine. */
export interface PartyBalanceReply {
  acCode: string;
  name: string | null;
  /** The money balance without its side; `sign` says which. */
  amount: number;
  sign: 'Dr' | 'Cr';
  /** Signed fine: positive = Cr Fine (SIGN '+'), negative = Dr Fine. */
  gold: number;
  silver: number;
}

/**
 * The party balance banner's figures, written as the desktop writes a party's balance on the voucher screens (U30):
 * money `0.00 : Cr Amt` / `0.00 : Dr Amt`, nothing owed `: Amt`; fine `0.000 : Cr Fine` / `: Dr Fine`
 * (TR_SALE.cs:14467-14492, TR_CASH.cs:2275-2290). The banner used to print `₹{amount.toLocaleString()} {sign}`, so a
 * zero balance read `₹0 Dr` and the side of a zero was invented.
 */
export function partyBalanceLabels(reply: PartyBalanceReply): {
  amount: BalanceLabel;
  gold: BalanceLabel | null;
  silver: BalanceLabel | null;
} {
  const amount = Math.abs(Number(reply.amount) || 0);
  // balanceLabel takes Cr minus Dr: a Cr balance is positive.
  const signed = reply.sign === 'Cr' ? amount : -amount;
  const gold = Number(reply.gold) || 0;
  const silver = Number(reply.silver) || 0;
  return {
    amount: balanceLabel(Math.round(signed * 100) / 100, 'amount'),
    gold: gold ? balanceLabel(gold, 'gold') : null,
    silver: silver ? balanceLabel(silver, 'silver') : null,
  };
}
