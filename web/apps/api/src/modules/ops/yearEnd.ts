import { yearStockRowsSql } from '../shared/carriedStock.js';
import { withTxBudget } from '../shared/txBudget.js';
import { insertRowTx } from '../posting/posting.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { openingLegs } from '../finance/partyOpening.js';
import {
  CARRIED_OPENING_BOOK_NAME,
  OPENING_CORRECTION_BOOK_NAME,
} from '../shared/carriedOpening.js';
import {
  carryPartiesTx,
  isPartySql,
  lockTx,
  yearsTx,
  type CarryTarget,
} from './balanceTransfer.js';
import {
  acOpeningHeads,
  dayBefore,
  nextYearOf,
  type AcOpeningHeads,
} from './balanceTransferRules.js';

/**
 * Year-End Close (Phase 12 / UT) — web port of the desktop Ac_Final.cs final-accounts close
 * (Trading_Stock@18 = closing-stock valuation; AcBalInsert@139 = write opening/closing account
 * balances).
 *
 * The desktop computes per-account balances as ROUND(SUM(CR_AMT-DR_AMT),2) over AC_DATA for the
 * working year (AcBalInsert) and stamps the closing-stock value into CO_BOOK '999' (Trading_Stock).
 * Here we follow the web read-model convention used everywhere else (reports.accountBalances):
 * balance = ΣDR − ΣCR per AC_CODE (debit-positive). We then carry each non-zero account forward as
 * the *opening* of the next year with the desktop's opening legs (Ac_Ledr.cs:9-28 AcOp_Ledr, the ones Balance TrFr
 * writes for a party): VCH_TYPE 'ACOP', CO_BOOK '000', dated the day before the year opens, one row for the money and
 * one per metal. SIGN on AC_DATA is a metal movement ('+' credit fine, '-' debit fine) and is blank on a money row.
 *
 * No desktop edition has this menu: the desktop's year change is Year Create and Balance TrFr. It is therefore not
 * offered in Lite (docs/handbook/web-route-editions.json), and neither is Year Create's carry-forward route.
 *
 * Closing-stock fine is reported (and shown in the preview) as the net MAIN_STOCK fine for the year
 * — Σ ITM_FINE with in '+' minus out '-' (desktop Trading_Stock parity) — falling back to the
 * on-hand tag inventory (BAR_DETL minus sold) when the year has no stock row, own or carried.
 *
 * The carry-forward is idempotent: a re-run first DELETEs any existing toYear ACOP '000' rows, then
 * re-writes them, so closing a year twice yields the same opening (no doubling). All writes happen
 * inside ONE withTenant transaction.
 */

/** Desktop opening voucher type, which the older runs' legs carry too. */
const ACOP_TYPE = 'ACOP';
/** Carry-forward opening book. Desktop closing valuation lives in CO_BOOK '999'; the next-year
 *  opening batch we write is isolated under CO_BOOK '000' so it is idempotently replaceable. */
const YE_BOOK = '000';
/**
 * BOOK_NAME of each carried opening leg: the carried-opening marker shared with Balance TrFr (shared/carriedOpening.ts),
 * so the cross-year readers do not add it to the history they already hold. Older runs wrote 'OPENING' with voucher '1';
 * a run replaces those too.
 */
const YE_BOOK_NAME = CARRIED_OPENING_BOOK_NAME;
const LEGACY_BOOK_NAME = 'OPENING';
const LEGACY_VCH_NO = '1';
/** Desktop closing-stock valuation book — excluded from the carry so injected closing stock (the
 *  balancing figure, held OUTSIDE the real ledger) is not double-counted into next year's opening.
 *  Mirrors AcBalInsert's opening query guard `AND A.CO_BOOK <> '999'`. */
const CLOSING_BOOK = '999';

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;
/** SQL: numeric value of a loosely-typed (text) column — '' / null → 0. */
const NN = (c: string): string => `coalesce(NULLIF(${c}::text,'')::numeric,0)`;

/** One account's closing position for the From Year in one ledger (A or B): the would-be next-year opening. */
export interface AccountClosing {
  acCode: string;
  dataType: string;
  dr: number;
  cr: number;
  /** ΣDR − ΣCR (debit-positive), web accountBalances / desktop AcBalInsert parity. */
  balance: number;
  /** Net gold and silver fine by the ledger's SIGN: '+' adds, any other sign subtracts (credit-positive). */
  gold: number;
  silver: number;
  /** Side the money opens on: 'D' debit balance / 'C' credit balance. */
  sign: 'D' | 'C';
}

export interface YearEndPreviewInput {
  scope: VoucherScope;
  fromYear: string;
}

export interface YearEndPreviewResult {
  fromYear: string;
  accounts: number;
  closings: AccountClosing[];
  totals: { dr: number; cr: number; balance: number };
  closingStockFine: number;
}

export interface YearEndInput {
  scope: VoucherScope;
  fromYear: string;
  toYear: string;
}

export interface YearEndResult {
  fromYear: string;
  toYear: string;
  /** Accounts evaluated with a non-zero closing position (= rows written). */
  accounts: number;
  /** Account openings written into toYear (each is one money row and one row per metal held). */
  carried: number;
  /** Prior toYear ACOP '000' legs removed before the re-write (idempotent re-run). */
  deleted: number;
  /** Net closing-stock fine (Σ MAIN_STOCK +/−, or BAR_DETL on-hand). */
  closingStockFine: number;
}

/** Domain validation error — name carries 'ValidationError' so the route adapter maps it to HTTP 400. */
export class YearEndValidationError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'YearEndValidationError';
  }
}

/** `±FINE_WT` of one metal as every AC_DATA reader takes it (BtmSchm.cs:2786, DC_Main.cs:1463-1486). */
const fineSql = (metal: 'G' | 'S'): string =>
  `coalesce(sum(CASE WHEN a."IT_TYPE"='${metal}' THEN CASE WHEN a."SIGN"='+' THEN ${NN('a."FINE_WT"')} ELSE -${NN('a."FINE_WT"')} END ELSE 0 END),0)::text`;

/**
 * Closing balances for fromYear of the accounts Balance TrFr leaves out, per AC_CODE and DATA_TYPE (blank = 'A', as
 * BtmSchm.cs:2765), with the net fine of each metal, and the opening heads they make. Excludes the desktop
 * closing-valuation book '999'. An account whose heads are all zero is dropped (acOpeningHeads).
 */
async function computeClosingsTx(
  tx: any,
  scope: VoucherScope,
  fromYear: string,
): Promise<Array<{ closing: AccountClosing; heads: AcOpeningHeads }>> {
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT a."AC_CODE" AS "acCode", coalesce(NULLIF(a."DATA_TYPE",''),'A') AS "dataType",
            coalesce(sum(${NN('a."DR_AMT"')}),0) AS dr,
            coalesce(sum(${NN('a."CR_AMT"')}),0) AS cr,
            coalesce(sum(${NN('a."CR_AMT"')} - ${NN('a."DR_AMT"')}),0)::text AS money,
            ${fineSql('G')} AS gold,
            ${fineSql('S')} AS silver
       FROM "AC_DATA" a
      WHERE a."CO_CODE"=$1 AND a."CO_YEAR"=$2 AND coalesce(a."CO_BOOK"::text,'') <> $3
        AND ($4::text IS NULL OR a."LC_CODE"=$4) AND coalesce(btrim(a."AC_CODE"),'') <> '' AND NOT ${isPartySql('a')}
      GROUP BY 1, 2
      ORDER BY 1, 2`,
    scope.coCode,
    fromYear,
    CLOSING_BOOK,
    scope.lcCode ?? null,
  );
  const closings: Array<{ closing: AccountClosing; heads: AcOpeningHeads }> = [];
  for (const r of rows) {
    const heads = acOpeningHeads(r);
    if (!heads) continue;
    closings.push({
      heads,
      closing: {
        acCode: String(r.acCode),
        dataType: String(r.dataType),
        dr: round2(num(r.dr)),
        cr: round2(num(r.cr)),
        balance: heads.sign === 'D' ? heads.amount : -heads.amount,
        gold: heads.goldSign === 'C' ? heads.gold : -heads.gold || 0,
        silver: heads.silverSign === 'C' ? heads.silver : -heads.silver || 0,
        sign: heads.sign,
      },
    });
  }
  return closings;
}

/**
 * Net closing-stock fine for fromYear: Σ MAIN_STOCK ITM_FINE with in '+' minus out '-' (desktop
 * Trading_Stock parity), its carried opening included: the desktop's year holds that as rows (Ac_Stock.cs:11-29), the
 * web's carry posts none (shared/carriedStock.ts, B321). Falls back to the on-hand tag inventory (BAR_DETL minus sold tags) when the
 * year has no stock row, own or carried.
 */
async function closingStockFineTx(tx: any, scope: VoucherScope, fromYear: string): Promise<number> {
  const yearRows = yearStockRowsSql(
    { tenant: '$1', company: '$2', location: null, year: '$3' },
    { tags: true },
  );
  const ms: any[] = await tx.$queryRawUnsafe(
    `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"::text='-' THEN -${NN('"ITM_FINE"')} ELSE ${NN('"ITM_FINE"')} END),0) AS fine,
            count(*)::int AS n
       FROM ${yearRows} s`,
    scope.tenantId,
    scope.coCode,
    fromYear,
  );
  if (ms.length && num(ms[0]!.n) > 0) return round3(num(ms[0]!.fine));
  // Fallback: on-hand BAR_DETL fine (tags not yet sold) — mirrors reports.stockValuation / stock.onHand.
  const bd: any[] = await tx.$queryRawUnsafe(
    `SELECT coalesce(sum(${NN('b."ITM_FINE"')}),0) AS fine
       FROM "BAR_DETL" b WHERE b."CO_CODE"=$1
         AND ${barTagAvailableSql('b')}`,
    scope.coCode,
  );
  return bd.length ? round3(num(bd[0]!.fine)) : 0;
}

/**
 * The two years a close runs between: the company's own YEAR_MAST years, the second the first one after the first, as
 * Balance TrFr finds its Transfer Year (BtmSchm.cs:2085-2105). The dates bound the closing and date the opening.
 */
async function closeYearsTx(
  tx: any,
  scope: VoucherScope,
  fromYear: string,
  toYear: string,
): Promise<CarryTarget> {
  const years = await yearsTx(tx, scope.coCode ?? '');
  const from = years.find((y) => y.coYear === fromYear);
  if (!from) throw new YearEndValidationError(`${fromYear} is not a year of this company`);
  const next = nextYearOf(years, fromYear);
  if (next?.coYear !== toYear)
    throw new YearEndValidationError(
      next
        ? `the To Year must be ${next.coYear}, the year after ${fromYear}`
        : `there is no year after ${fromYear}; create it first`,
    );
  if (!from.clDate || !next.opDate)
    throw new YearEndValidationError(
      `years ${fromYear} and ${toYear} need a closing and an opening date to carry the balances`,
    );
  return { fromYear, toYear, clDate: from.clDate, opDate: next.opDate };
}

/**
 * Preview the year-end close WITHOUT writing: returns the would-be closing balances for fromYear
 * (per account + Dr/Cr/balance totals) plus the net closing-stock fine. Read-only.
 */
export async function yearEndPreview(
  prisma: any,
  input: YearEndPreviewInput,
): Promise<YearEndPreviewResult> {
  const fromYear = String(input.fromYear ?? '').trim();
  if (!fromYear) throw new YearEndValidationError('fromYear is required');
  return withTxBudget(prisma, input.scope.tenantId, 'heavy', async (tx: any) => {
    const years = await yearsTx(tx, input.scope.coCode ?? '');
    if (!years.some((y) => y.coYear === fromYear))
      throw new YearEndValidationError(`${fromYear} is not a year of this company`);
    const closings = (await computeClosingsTx(tx, input.scope, fromYear)).map((c) => c.closing);
    const closingStockFine = await closingStockFineTx(tx, input.scope, fromYear);
    const totals = closings.reduce(
      (t, c) => ({
        dr: round2(t.dr + c.dr),
        cr: round2(t.cr + c.cr),
        balance: round2(t.balance + c.balance),
      }),
      { dr: 0, cr: 0, balance: 0 },
    );
    return { fromYear, accounts: closings.length, closings, totals, closingStockFine };
  });
}

/**
 * Close the From Year and carry its account balances forward as the To Year opening. Computes the
 * per-account closings (ΣDR − ΣCR), DELETEs any existing toYear ACOP '000' legs (idempotent re-run),
 * then writes each account's opening legs inside one tenant transaction. Returns
 * counts + the net closing-stock fine.
 */
export async function yearEndClose(prisma: any, input: YearEndInput): Promise<YearEndResult> {
  const fromYear = String(input.fromYear ?? '').trim();
  const toYear = String(input.toYear ?? '').trim();
  if (!fromYear) throw new YearEndValidationError('fromYear is required');
  if (!toYear) throw new YearEndValidationError('toYear is required');
  if (fromYear === toYear) throw new YearEndValidationError('toYear must differ from fromYear');

  const { scope } = input;
  return withTxBudget(prisma, scope.tenantId, 'heavy', (tx: any) =>
    carryOpeningsTx(tx, scope, fromYear, toYear),
  );
}

/**
 * The single writer of a Transfer Year's carried openings (WP-23; architect, 2026-11-22, owner may override), used by
 * Utilities → Year-End Close and Year Create's Carry Forward (masters/year.ts). Parties come from the Balance TrFr party
 * carry (carryPartiesTx, the same function the Balance TrFr menu runs), every other account from here, under the one
 * advisory lock, so whatever order the three menus run in, each account has one carried opening.
 */
export async function carryOpeningsTx(
  tx: any,
  scope: VoucherScope,
  fromYear: string,
  toYear: string,
  mainUser = 'YEAR END',
): Promise<YearEndResult> {
  const target = await closeYearsTx(tx, scope, fromYear, toYear);
  const closings = await computeClosingsTx(tx, scope, fromYear);
  const closingStockFine = await closingStockFineTx(tx, scope, fromYear);
  await lockTx(tx, scope as any, toYear, 'ac-balance');
  // Idempotent re-run: clear this writer's earlier non-party carried legs of toYear and location; hand-keyed openings
  // (Party Opening) are left alone. Legacy ACOP / 'OPENING' / '1' legs are relabelled carried by migration
  // 20261122100000 and so fall under the first condition; the second keeps a database restored from before it exact.
  const deletedRaw = await tx.$executeRawUnsafe(
    `DELETE FROM "AC_DATA" d
      WHERE d."CO_CODE"=$1 AND d."CO_YEAR"=$2 AND coalesce(d."CO_BOOK"::text,'')=$3
        AND ($6::text IS NULL OR d."LC_CODE"=$6) AND NOT ${isPartySql('d')}
        AND (d."BOOK_NAME" IN ($4,$9) OR (d."VCH_TYPE"::text=$5 AND d."BOOK_NAME"=$7 AND d."VCH_NO"=$8))`,
    scope.coCode,
    toYear,
    YE_BOOK,
    YE_BOOK_NAME,
    ACOP_TYPE,
    scope.lcCode ?? null,
    LEGACY_BOOK_NAME,
    LEGACY_VCH_NO,
    OPENING_CORRECTION_BOOK_NAME,
  );
  const deleted = num(deletedRaw);
  const carryScope = {
    tenantId: scope.tenantId,
    coCode: scope.coCode ?? '',
    lcCode: scope.lcCode ?? undefined,
    coYear: fromYear,
  };
  const parties = await carryPartiesTx(tx, carryScope, target, mainUser);
  const legDate = new Date(`${dayBefore(target.opDate)}T00:00:00.000Z`);
  const user = mainUser.slice(0, 15);
  for (const { closing, heads } of closings)
    for (const leg of openingLegs(
      { ...carryScope, coYear: toYear },
      closing.acCode,
      heads,
      legDate,
      user,
      closing.dataType,
    ))
      await insertRowTx(tx, 'AC_DATA', scope.tenantId, { ...leg, BOOK_NAME: YE_BOOK_NAME });
  const accounts = closings.length + parties;
  return { fromYear, toYear, accounts, carried: accounts, deleted, closingStockFine };
}
