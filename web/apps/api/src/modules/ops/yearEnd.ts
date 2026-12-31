import { yearStockRowsSql } from '../shared/carriedStock.js';
import { withTxBudget } from '../shared/txBudget.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import {
  CARRIED_OPENING_BOOK_NAME,
  OPENING_CORRECTION_BOOK_NAME,
} from '../shared/carriedOpening.js';
import {
  carryPartiesTx,
  closingSumsTx,
  isPartySql,
  lockTx,
  yearsTx,
  type CarryTarget,
  type ClosingSums,
} from './balanceTransfer.js';
import { acOpeningHeads, nextYearOf, type AcOpeningHeads } from './balanceTransferRules.js';

/**
 * Year-End Close (Phase 12 / UT) — web port of the desktop Ac_Final.cs final-accounts close
 * (Trading_Stock@18 = closing-stock valuation; AcBalInsert@139 = write opening/closing account
 * balances).
 *
 * What it carries is what the desktop's year change carries: Balance TrFr's Ac Balance, the accounts whose main group,
 * taken from the account's AC_GROUP row first, is below '3' (BtmSchm.cs:2686 copies the group's main group into
 * AC_MAST, :2695-2709 select `B.AC_MAIN_GR < '3'`; shared/partyAccounts.ts). The trading and profit-and-loss accounts
 * (main group '3' and up: SALES, PURCHASE, 00003, 00008, KASAR, ROUNDOFF ...) start the new year at zero, as on the
 * desktop (G345, owner's decision 2026-12-31; until then this close carried every other account too). The writer is
 * Balance TrFr's own (carryPartiesTx): one OP_DATA row and the opening legs (Ac_Ledr.cs:9-28 AcOp_Ledr) per account
 * and data type, VCH_TYPE 'ACOP', CO_BOOK '000', dated the day before the year opens. The preview shows the same
 * accounts with the same sums (closingSumsTx), with ΣDR and ΣCR beside the balance.
 *
 * No desktop edition has this menu: the desktop's year change is Year Create and Balance TrFr. It is therefore not
 * offered in Lite (docs/handbook/web-route-editions.json), and neither is Year Create's carry-forward route.
 *
 * Closing-stock fine is reported (and shown in the preview) as the net MAIN_STOCK fine for the year
 * — Σ ITM_FINE with in '+' minus out '-' (desktop Trading_Stock parity) — falling back to the
 * on-hand tag inventory (BAR_DETL minus sold) when the year has no stock row, own or carried.
 *
 * The carry-forward is idempotent: carryPartiesTx replaces its own earlier rows. A run also takes away the carried legs an
 * older run of this close wrote for the accounts it no longer carries (main group '3' and up, or no account), and only
 * those: hand-keyed openings and every other row stay. All writes happen inside ONE withTenant transaction.
 */

/** How an older run of this close marked the opening legs it wrote for an account that is not carried (see the cleanup
 *  in carryOpeningsTx): VCH_TYPE 'ACOP' in book '000' with the carried-opening marker of shared/carriedOpening.ts, or,
 *  before migration 20261122100000, BOOK_NAME 'OPENING' with voucher '1'. */
const ACOP_TYPE = 'ACOP';
const YE_BOOK = '000';
const LEGACY_BOOK_NAME = 'OPENING';
const LEGACY_VCH_NO = '1';

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const lcOf = (scope: VoucherScope): string => scope.lcCode ?? '01';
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
  /** Accounts carried with a non-zero closing position (one per account and data type). */
  accounts: number;
  /** Account openings written into toYear (each is one money row and one row per metal held). */
  carried: number;
  /** Carried legs an older run wrote for accounts that are not carried (main group '3' and up), taken away. */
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

/**
 * The closings the close carries, per AC_CODE and DATA_TYPE (blank = 'A', BtmSchm.cs:2765), with the opening heads they
 * make: Balance TrFr's own sums (closingSumsTx: the location, the closed year up to its closing date, main group below
 * '3' by the group first), so the preview lists exactly the accounts carryPartiesTx writes. An account whose heads are
 * all zero is dropped (acOpeningHeads).
 */
async function computeClosingsTx(
  tx: any,
  scope: VoucherScope,
  target: Pick<CarryTarget, 'fromYear' | 'clDate'>,
): Promise<Array<{ closing: AccountClosing; heads: AcOpeningHeads }>> {
  const rows = (await closingSumsTx(
    tx,
    { tenantId: scope.tenantId, coCode: scope.coCode ?? '', lcCode: lcOf(scope) },
    target,
    isPartySql('a'),
  )) as Array<ClosingSums & { dr: string; cr: string }>;
  const closings: Array<{ closing: AccountClosing; heads: AcOpeningHeads }> = [];
  for (const r of rows) {
    const heads = acOpeningHeads(r);
    if (!heads) continue;
    closings.push({
      heads,
      closing: {
        acCode: String(r.ac),
        dataType: String(r.dt),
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
    const from = years.find((y) => y.coYear === fromYear);
    if (!from) throw new YearEndValidationError(`${fromYear} is not a year of this company`);
    if (!from.clDate)
      throw new YearEndValidationError(
        `year ${fromYear} needs a closing date to carry the balances`,
      );
    const closings = (
      await computeClosingsTx(tx, input.scope, { fromYear, clDate: from.clDate })
    ).map((c) => c.closing);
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
 * Close the From Year and carry the balances Balance TrFr carries forward as the To Year opening, inside one tenant
 * transaction (carryOpeningsTx). Returns counts + the net closing-stock fine.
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
 * The single writer of a Transfer Year's carried account openings (WP-23; architect, 2026-11-22), used by Utilities →
 * Year-End Close and Year Create's Carry Forward (masters/year.ts). It runs the Balance TrFr party carry
 * (carryPartiesTx, the same function the Balance TrFr menu runs) under the one advisory lock, so whatever order the
 * three menus run in, each account has one carried opening, and the three carry the same accounts (G345).
 */
export async function carryOpeningsTx(
  tx: any,
  scope: VoucherScope,
  fromYear: string,
  toYear: string,
  mainUser = 'YEAR END',
): Promise<YearEndResult> {
  const target = await closeYearsTx(tx, scope, fromYear, toYear);
  const closingStockFine = await closingStockFineTx(tx, scope, fromYear);
  await lockTx(tx, scope as any, toYear, 'ac-balance');
  // G345: before the owner's decision of 2026-12-31 this close also carried every account that is not a party (main
  // group '3' and up, or no account). Take away the legs such a run wrote into toYear for the location, and nothing
  // else: only book '000', only accounts the carry leaves out (a party's legs are carryPartiesTx's to replace), and only
  // the marks that run wrote: the carried-opening marker, the correction a shop posted beside it (OPBL CORR, a change
  // of that opening on Party Opening), and the legacy ACOP / 'OPENING' / '1' legs of a database restored from before
  // migration 20261122100000. Hand-keyed openings (TR_AC_OPBL, Account Opening) stay.
  const deletedRaw = await tx.$executeRawUnsafe(
    `DELETE FROM "AC_DATA" d
      WHERE d."CO_CODE"=$1 AND d."CO_YEAR"=$2 AND coalesce(d."CO_BOOK"::text,'')=$3
        AND ($6::text IS NULL OR d."LC_CODE"=$6) AND NOT ${isPartySql('d')}
        AND (d."BOOK_NAME" IN ($4,$9) OR (d."VCH_TYPE"::text=$5 AND d."BOOK_NAME"=$7 AND d."VCH_NO"=$8))`,
    scope.coCode,
    toYear,
    YE_BOOK,
    CARRIED_OPENING_BOOK_NAME,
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
  const accounts = await carryPartiesTx(tx, carryScope, target, mainUser);
  return { fromYear, toYear, accounts, carried: accounts, deleted, closingStockFine };
}
