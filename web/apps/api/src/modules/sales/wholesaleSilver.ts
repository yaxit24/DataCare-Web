import { round } from '@datacare/core';
import { whSaleForm } from './wholesaleCarriedCells.js';

/**
 * The silver a TR_WH_SALE voucher moves beside its own metal (SlvrFine, issue col 28; SlvFine, receive col 17), and the header
 * cells that are information only.
 */
interface Figures {
  silverFineDr?: number;
  silverFineCr?: number;
}
const n = (value: unknown): number => Number(value ?? 0) || 0;

/** `nTotSilverDr` / `nTotSilverCr`: the grids' SlvrFine totals (TR_WH_SALE.cs:15632-15633), saved at :12959-12960. */
export function silverFigures(
  bookGuard: string | undefined,
  issued: ReadonlyArray<{ silverFine?: unknown }>,
  received: ReadonlyArray<{ silverFine?: unknown }>,
): Figures {
  if (!whSaleForm(bookGuard)) return {};
  const total = (lines: ReadonlyArray<{ silverFine?: unknown }>) =>
    round(
      lines.reduce((sum, line) => sum + n(line.silverFine), 0),
      2,
    );
  return { silverFineDr: total(issued), silverFineCr: total(received) };
}

/**
 * Legs 07 and 14 (Ac_Ledr.cs:633, :653): the party's silver, minus for silver issued against the silver purchase account
 * (BOOK_DETL 9) and plus for silver received against the silver sale account (BOOK_DETL 8). Metal only, one side. The desktop
 * joins the book's account row, so a book without that account posts no leg; it does not refuse the save.
 */
export function silverLegs(
  figures: Figures,
  party: string,
  slot: (field: 'silverPurcAc' | 'silverSaleAc') => string | undefined,
): Array<{ legType: number } & Record<string, unknown>> {
  const leg = (legType: number, account: string, SIGN: '+' | '-', fine: number) => ({
    legType,
    AC_CODE: party,
    LD_CODE: account,
    IT_TYPE: 'S',
    SIGN,
    FINE_WT: fine,
  });
  const dr = n(figures.silverFineDr);
  const cr = n(figures.silverFineCr);
  const purchase = slot('silverPurcAc')?.trim();
  const sale = slot('silverSaleAc')?.trim();
  return [
    ...(dr && purchase ? [leg(7, purchase, '-', dr)] : []),
    ...(cr && sale ? [leg(14, sale, '+', cr)] : []),
  ];
}

/** RATE_CUT_DATA cells the form saves for information: silver totals, Cr Days, Order Amt (:12959-12999), DATA_TRFR (:13006). */
export function headerExtras(
  input: { crDays?: unknown; pay?: { advance?: unknown }; receivedPay?: { advance?: unknown } },
  figures: Figures,
): Record<string, unknown> {
  if (figures.silverFineDr === undefined) return {};
  return {
    SILVER_FINE_DR: figures.silverFineDr,
    SILVER_FINE_CR: figures.silverFineCr,
    CR_DAYS: n(input.crDays),
    SL_ADV_AMT: round(n(input.pay?.advance), 2),
    PR_ADV_AMT: round(n(input.receivedPay?.advance), 2),
    DATA_TRFR: 'N',
  };
}

/** An edit that leaves Cr Days or an Order Amt out keeps the stored one, as it keeps the bill number and the employee. */
export function carriedExtras(prior: Record<string, unknown> | undefined) {
  return { crDays: prior?.CR_DAYS, slAdvance: prior?.SL_ADV_AMT, prAdvance: prior?.PR_ADV_AMT };
}

export function withCarriedExtras<
  P extends { advance?: number },
  T extends { crDays?: number; pay?: P; receivedPay?: P },
>(input: T, carried: Record<string, unknown>): Pick<T, 'crDays' | 'pay' | 'receivedPay'> {
  const advance = (pay: P | undefined, stored: unknown): P | undefined =>
    pay?.advance === undefined && n(stored) ? ({ ...pay, advance: n(stored) } as P) : pay;
  return {
    crDays: input.crDays ?? (n(carried.crDays) || undefined),
    pay: advance(input.pay, carried.slAdvance),
    receivedPay: advance(input.receivedPay, carried.prAdvance),
  };
}
