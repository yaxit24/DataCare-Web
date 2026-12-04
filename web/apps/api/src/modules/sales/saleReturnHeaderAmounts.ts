import { round, type SaleReturnSettlement } from '@datacare/core';

export interface SaleReturnTender {
  cash: number;
  cheque: number;
  card: number;
  upi: number;
  kasar: number;
}

/**
 * The money columns of a Sales Return header (B04, G202), from BILL_TOTAL (core saleReturnSettlement,
 * TR_SALE_RTN.cs:16381-16429). The desktop bill-total grid has two columns, 3 "Payment" (the shop pays) and 4
 * "Received" (the customer pays) (:15917-15918); the active one holds the tenders and the other is 0. The save writes
 * column 3 to the RTN_* columns and column 4 to the sale columns (:12623-12809):
 *
 *   NET_AMT  = nAcDrAmt              RTN_NET_AMT  = nAcCrAmt
 *   TOT_AMT  = MSG2_TOTAL[3,4]       RTN_TOT_AMT  = MSG2_TOTAL[3,3]
 *   CHQ/CARD/CASH/KASAR_AMT = [4..7,4]   RTN_CHQ/CARD/CASH/KASAR_AMT = [4..7,3]
 *   BILL_OS  = [8,4]                 RTN_BILL_OS  = [8,3] = total - cash - cheque - card - kasar (:16406-16407)
 *
 * TAX_AMT and its CGST/SGST or IGST split are column 3's tax (:12719-12769). UPI has no desktop column on the return;
 * the web keeps it in UPI_AMT on the active side and takes it off the outstanding, as its ledger does.
 */
export function saleReturnHeaderAmounts(
  t: SaleReturnSettlement,
  tender: SaleReturnTender,
): Record<string, number> {
  const payment = t.side === 'payment';
  const side = (value: number): [number, number] => (payment ? [0, value] : [value, 0]);
  const outstanding = r2(
    t.total - tender.cash - tender.cheque - tender.card - tender.upi - tender.kasar,
  );
  const [cash, rtnCash] = side(r2(tender.cash));
  const [cheque, rtnCheque] = side(r2(tender.cheque));
  const [card, rtnCard] = side(r2(tender.card));
  const [kasar, rtnKasar] = side(r2(tender.kasar));
  const [billOs, rtnBillOs] = side(outstanding);
  const [total, rtnTotal] = side(t.total);
  return {
    NET_AMT: t.issuedNet,
    RTN_NET_AMT: t.returnedNet,
    TOT_AMT: total,
    RTN_TOT_AMT: rtnTotal,
    CASH_AMT: cash,
    RTN_CASH_AMT: rtnCash,
    CHQ_AMT: cheque,
    RTN_CHQ_AMT: rtnCheque,
    CARD_AMT: card,
    RTN_CARD_AMT: rtnCard,
    KASAR_AMT: kasar,
    RTN_KASAR_AMT: rtnKasar,
    BILL_OS: billOs,
    RTN_BILL_OS: rtnBillOs,
    UPI_AMT: r2(tender.upi),
    TAX_AMT: t.tax,
    CGST_TAX: t.cgst,
    SGST_TAX: t.sgst,
    IGST_TAX: t.igst,
  };
}

/**
 * A stored return header's settlement amounts, for the screen and the print. A voucher saved by the web before B04
 * kept them in the sale columns and left `RTN_*` at 0, and an exchange whose difference the customer paid keeps its
 * tenders in the sale columns (column 4, G202); the sale column is read when the `RTN_*` one is 0.
 */
export function storedReturnAmounts(h: Record<string, unknown>): {
  net: number;
  total: number;
  cash: number;
  cheque: number;
  card: number;
  kasar: number;
  outstanding: number;
} {
  const pick = (rtn: string, sale: string): number => {
    const value = num(h[rtn]);
    return value !== 0 ? value : num(h[sale]);
  };
  return {
    net: pick('RTN_NET_AMT', 'NET_AMT'),
    total: pick('RTN_TOT_AMT', 'TOT_AMT'),
    cash: pick('RTN_CASH_AMT', 'CASH_AMT'),
    cheque: pick('RTN_CHQ_AMT', 'CHQ_AMT'),
    card: pick('RTN_CARD_AMT', 'CARD_AMT'),
    kasar: pick('RTN_KASAR_AMT', 'KASAR_AMT'),
    outstanding: pick('RTN_BILL_OS', 'BILL_OS'),
  };
}

const num = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n: number): number => round(n, 2);
