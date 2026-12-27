import { notCarriedOpening } from '../shared/carriedOpening.js';
import { partyAccountCodesSql } from '../shared/partyAccounts.js';
import { round, PRECISION } from '@datacare/core';

/**
 * Shared types, errors and pure helpers for the Account Ledger report (desktop RP_LEDR). The dataset
 * SQL lives in accountLedgerQueries.ts and the orchestrator and request parser in accountLedgerReport.ts;
 * all three import from here so no file grows past its size budget and the pure arithmetic stays unit
 * testable in one place.
 */

export const AMT = PRECISION.amount; // 2
export const WT = PRECISION.weight; // 3

export type AccountLedgerView = 'summary' | 'detail' | 'voucher-summary' | 'ageing';
export type FineType = 'G' | 'S';

export class AccountLedgerValidationError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'AccountLedgerValidationError';
  }
}

export class AccountNotFoundError extends Error {
  readonly statusCode = 404;
  constructor(readonly acCode: string) {
    super(`account not found: ${acCode}`);
    this.name = 'AccountNotFoundError';
  }
}

export interface LedgerScope {
  tenantId: string;
  coCode: string;
  lcCode?: string;
  coYear?: string;
}

export interface AccountLedgerQuery {
  view: AccountLedgerView;
  acCode?: string;
  fromDate?: string;
  toDate?: string;
  dataType?: string;
  withZero?: boolean;
  openingOnly?: boolean;
  accountType?: string;
  accountGroup?: string;
  khataNo?: string;
  refAccount?: string;
  city?: string;
  area?: string;
  state?: string;
  fineType?: FineType;
  halfMonth?: boolean;
  /**
   * A double click on a summary row opens this drill-down (DGV_AC_DoubleClick): From becomes AC_MAST.LAST_DATE when it
   * is after the year's opening, else the opening date (RP_LEDR.cs:6691-6724, B149).
   */
  drill?: boolean;
  /**
   * The summary's search box in force, for Print, Excel and CSV: the desktop writes the rows left in the grid
   * (RP_LEDR.cs:6129-6163, :3876-3900). `name`: Search, AC_NAME starts with the text (:5711); `any`: Ac Or Mobile Search,
   * the text anywhere in the name or the mobile (:5808). Taken as typed, whatever the case.
   */
  search?: string;
  searchIn?: 'name' | 'any';
}

/** The summary rows a search box leaves in the grid (see AccountLedgerQuery.search). */
export function searchSummaryRows<T extends { acName: string | null; mobile: string | null }>(
  rows: T[],
  search: string | undefined,
  searchIn: 'name' | 'any' | undefined,
): T[] {
  if (!search) return rows;
  const needle = search.toLowerCase();
  const name = (r: T) => (r.acName ?? '').toLowerCase();
  return searchIn === 'any'
    ? rows.filter(
        (r) => name(r).includes(needle) || (r.mobile ?? '').toLowerCase().includes(needle),
      )
    : rows.filter((r) => name(r).startsWith(needle));
}

export interface MetalTriple {
  amount: number;
  goldFine: number;
  silverFine: number;
}

export interface SummaryRow {
  srNo: number;
  acCode: string;
  acName: string | null;
  mobile: string | null;
  /** AC_ADD1, shown above the list for the account under the cursor (RP_LEDR.cs:9322-9430). */
  address?: string | null;
  drAmt: number;
  crAmt: number;
  drGold: number;
  crGold: number;
  drSilver: number;
  crSilver: number;
  refBy: string | null;
  city: string | null;
  khataNo: string | null;
}

export interface DetailRow {
  srNo: number;
  book: string | null;
  bookName: string | null;
  vchNo: string | null;
  vchType: string | null;
  date: string | null;
  billNo: string | null;
  party?: string | null;
  crAmt: number;
  drAmt: number;
  balAmt: number;
  amtSide: 'Cr' | 'Dr' | '';
  crGold: number;
  drGold: number;
  balGold: number;
  goldSide: 'Cr' | 'Dr' | '';
  crSilver: number;
  drSilver: number;
  balSilver: number;
  silverSide: 'Cr' | 'Dr' | '';
  remark: string | null;
  /** True on the first row of Ledger Detail / Voucher Summary, the balance brought forward (RP_LEDR.cs:7023). */
  isOpening?: boolean;
}

export interface AgeingRow {
  acCode: string;
  acName: string | null;
  amt15: number;
  amt30: number;
  amt45: number;
  amt60: number;
  amt90: number;
  amt120: number;
  amt150: number;
  amt151: number;
  amt: number;
  wt15: number;
  wt30: number;
  wt45: number;
  wt60: number;
  wt90: number;
  wt120: number;
  wt150: number;
  wt151: number;
  wt: number;
}

export interface AccountLedgerResult {
  view: AccountLedgerView;
  period: { fromDate: string | null; toDate: string | null };
  fineType?: FineType;
  halfMonth?: boolean;
  account?: {
    acCode: string;
    acName: string | null;
    group: string | null;
    city: string | null;
    mobile: string | null;
    /** The drill-down header (RP_LEDR.cs:6660-6690): AC_ADD1, AC_REF_NAME ("Ref By : ..."), MAIN_AC_CODE (&Main, G119). */
    address?: string | null;
    refBy?: string | null;
    mainAcCode?: string | null;
  };
  /** CO_SET.LEDR_BILL_COL = 'Y': the drill-down grid shows its Bill / BillNo column (G118). */
  billColumn?: boolean;
  opening: MetalTriple;
  rows: Array<SummaryRow | DetailRow | AgeingRow>;
  totals: Record<string, number | string>;
  closing: MetalTriple;
}

export const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
export const txt = (v: unknown): string | null => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
export const r2 = (n: number): number => round(n, AMT);
export const r3 = (n: number): number => round(n, WT);

/** Cr/Dr side from a signed value (Cr when positive, Dr when negative, blank at zero). */
export function sideOf(signed: number): 'Cr' | 'Dr' | '' {
  if (signed > 0) return 'Cr';
  if (signed < 0) return 'Dr';
  return '';
}

/**
 * Split a signed net into a Dr/Cr pair exactly as the desktop account summary does
 * (RP_LEDR.cs:6408/6417/6426): a negative net is shown as an absolute Dr amount, a positive net as an
 * absolute Cr amount.
 */
export function splitSigned(signed: number, dp: number): { dr: number; cr: number } {
  const v = round(signed, dp);
  if (v < 0) return { dr: round(-v, dp), cr: 0 };
  if (v > 0) return { dr: 0, cr: round(v, dp) };
  return { dr: 0, cr: 0 };
}

/**
 * An account the list leaves out: the HAVING of RP_LEDR.cs:6422 rounds money to 2 places, gold to '0.000' and silver to
 * '0.00', whatever the Silver Three Digit setting shows (U351).
 */
export function summaryIsZero(money: number, gold: number, silver: number): boolean {
  return r2(money) === 0 && r3(gold) === 0 && r2(silver) === 0;
}

/** The Book column text of the balance-brought-forward row (RP_LEDR.cs:7029, :7860). */
export const OPENING_BOOK_NAME = 'Op Balance';

/** One grid line before its running balance: the shape runningBalances() and the drill-down totals read. */
export interface LedgerLine {
  book: string | null;
  bookName: string | null;
  vchNo: string | null;
  vchType: string | null;
  date: string | null;
  billNo: string | null;
  party: string | null;
  crAmt: number;
  drAmt: number;
  crGold: number;
  drGold: number;
  crSilver: number;
  drSilver: number;
  remark: string | null;
  isOpening?: boolean;
}

/**
 * The `Op Balance` line that opens Ledger Detail and Voucher Summary (RP_LEDR.cs:7023-7083 and :7841-7900).
 * The desktop reads the net before From once per column family and splits it into Dr and Cr magnitudes (:6887,
 * the same Case-When split as the summary); the line exists only when the six magnitudes are not all zero
 * (:7023). It is a real line of the grid: it takes Sr 1, its Dr/Cr go into the running totals and the footer
 * (:7035-7037), and the vouchers after it start from its balance. Weights are rounded to three decimals and
 * money to two before the test, so noise below the report's resolution never makes a line.
 */
export function openingRow(opening: MetalTriple): (LedgerLine & { isOpening: true }) | null {
  const a = splitSigned(opening.amount, AMT);
  const g = splitSigned(opening.goldFine, WT);
  const s = splitSigned(opening.silverFine, WT);
  if (a.dr + a.cr + g.dr + g.cr + s.dr + s.cr === 0) return null;
  return {
    isOpening: true,
    book: null,
    bookName: OPENING_BOOK_NAME,
    vchNo: null,
    vchType: null,
    date: null,
    billNo: null,
    party: null,
    crAmt: a.cr,
    drAmt: a.dr,
    crGold: g.cr,
    drGold: g.dr,
    crSilver: s.cr,
    drSilver: s.dr,
    remark: null,
  };
}

/**
 * Attach the signed running balances the desktop detail/voucher grids keep: three independent cumulative
 * `Σ(Cr) - Σ(Dr)` totals with their Cr/Dr side (RP_LEDR.cs:6989-7160). Pure, so it is unit tested with
 * desktop-derived vectors.
 */
export function runningBalances<
  T extends {
    crAmt: number;
    drAmt: number;
    crGold: number;
    drGold: number;
    crSilver: number;
    drSilver: number;
  },
>(
  opening: MetalTriple,
  rows: T[],
): Array<
  T & {
    balAmt: number;
    amtSide: 'Cr' | 'Dr' | '';
    balGold: number;
    goldSide: 'Cr' | 'Dr' | '';
    balSilver: number;
    silverSide: 'Cr' | 'Dr' | '';
  }
> {
  let amt = round(opening.amount, AMT);
  let gold = round(opening.goldFine, WT);
  let silver = round(opening.silverFine, WT);
  return rows.map((row) => {
    amt = r2(amt + row.crAmt - row.drAmt);
    gold = r3(gold + row.crGold - row.drGold);
    silver = r3(silver + row.crSilver - row.drSilver);
    return {
      ...row,
      balAmt: amt,
      amtSide: sideOf(amt),
      balGold: gold,
      goldSide: sideOf(gold),
      balSilver: silver,
      silverSide: sideOf(silver),
    };
  });
}

/** The eight debit-ageing buckets, oldest first, matching RP_LEDR TimeLedr_Dr column order. */
export const AGE_BUCKETS = [151, 150, 120, 90, 60, 45, 30, 15] as const;

/**
 * Debit-ageing FIFO allocation (RP_LEDR.cs:9877-10282). Given each bucket's debit total and the account's
 * total credit through the as-of date, consume the oldest debit first. Returns the residual debit left in
 * each bucket, keyed by its upper-bound label (15,30,...,151 where 151 means "151 days or older"). Pure.
 */
export function ageDebitsFifo(
  bucketDebits: Record<number, number>,
  totalCredit: number,
  dp: number,
): Record<number, number> {
  let credit = round(Math.max(totalCredit, 0), dp);
  const out: Record<number, number> = {};
  for (const bucket of AGE_BUCKETS) {
    const debit = round(bucketDebits[bucket] ?? 0, dp);
    const residual = round(Math.max(debit - credit, 0), dp);
    out[bucket] = residual;
    credit = round(Math.max(credit - debit, 0), dp);
  }
  return out;
}

/** Signed money (Cr positive) and signed gold/silver fine over AC_DATA, as the desktop computes them. */
export const SIGNED_MONEY = `coalesce(sum(coalesce(d."CR_AMT",0)-coalesce(d."DR_AMT",0)),0)`;
export const SIGNED_GOLD = `coalesce(sum(CASE WHEN d."IT_TYPE"='G' THEN (CASE WHEN d."SIGN"='+' THEN coalesce(d."FINE_WT",0) ELSE -coalesce(d."FINE_WT",0) END) ELSE 0 END),0)`;
export const SIGNED_SILVER = `coalesce(sum(CASE WHEN d."IT_TYPE"='S' THEN (CASE WHEN d."SIGN"='+' THEN coalesce(d."FINE_WT",0) ELSE -coalesce(d."FINE_WT",0) END) ELSE 0 END),0)`;

/** Common AC_DATA scope predicates, binding company (+ optional location and data-type). */
export function acDataScope(
  s: LedgerScope,
  q: AccountLedgerQuery,
  params: unknown[],
  alias = 'd',
): string {
  const parts: string[] = [];
  params.push(s.coCode);
  const coIdx = params.length;
  parts.push(`${alias}."CO_CODE"=$${coIdx}`);
  if (s.lcCode) {
    params.push(s.lcCode);
    parts.push(`${alias}."LC_CODE"=$${params.length}`);
  }
  // The ledger reads every year, so a carried opening (Balance TrFr / Year-End Close) would repeat history.
  parts.push(notCarriedOpening(alias));
  // B126: a new year starts the accounts Balance TrFr does not carry at zero. The desktop carries the parties only
  // (AC_MAIN_GR < '3', BtmSchm.cs:2768-2786) and a new year's database holds that year's AC_DATA alone (MS_YEAR.cs:1403-1406),
  // so of an income or expense account only the session year counts; a party keeps its history. A row of no year
  // (legacy data) is kept, as before. The party set is read once and hashed, not tested row by row.
  // DAY-001: that history ends with the session year. A later year is another database on the desktop, so a closed
  // year shows its closing balances. CO_YEAR is 'yyyy-yyyy', so text order is year order.
  if (s.coYear) {
    params.push(s.coYear);
    parts.push(
      `(${alias}."CO_YEAR"=$${params.length} OR NULLIF(btrim(${alias}."CO_YEAR"),'') IS NULL` +
        ` OR (${alias}."CO_YEAR"<$${params.length} AND ${alias}."AC_CODE" IN (${partyAccountCodesSql(`$${coIdx}`)})))`,
    );
  }
  // DATA_TYPE: the desktop omits the filter only for type 'C' (RP_LEDR.cs:6408). Otherwise filter exactly.
  if (q.dataType && q.dataType !== 'C') {
    params.push(q.dataType);
    parts.push(`${alias}."DATA_TYPE"=$${params.length}`);
  }
  return parts.join(' AND ');
}

/**
 * The voucher's remark: the FIRST REMARK_DATA row of its book, number, year and location by SR_NO. The desktop reads
 * every remark ordered by SR_NO (RP_LEDR.cs:6894) and shows `dataView2[0]` of the voucher (:7178-7181, :7993), so a
 * voucher with several narration lines shows the first one only. The year is part of the key because this report
 * reads every year: a remark of another year's voucher with the same book and number is not this voucher's.
 */
export const REMARK_JOIN = `
  LEFT JOIN LATERAL (
    SELECT rk."VCH_REMARK" AS remark
      FROM "REMARK_DATA" rk
     WHERE rk."CO_CODE"=d."CO_CODE" AND rk."LC_CODE"=d."LC_CODE" AND rk."CO_YEAR"=d."CO_YEAR"
       AND rk."CO_BOOK"=d."CO_BOOK" AND rk."VCH_NO"=d."VCH_NO"
     ORDER BY rk."SR_NO"
     LIMIT 1
  ) rem ON true`;

/** The name of the row's own book (`B.BOOK_NAME` of BOOK_DATA, RP_LEDR.cs:6889, :7716), not the family AC_DATA keeps. */
export const BOOK_JOIN = `
  LEFT JOIN LATERAL (
    SELECT bk0."BOOK_NAME" AS name
      FROM "BOOK_DATA" bk0
     WHERE bk0."CO_CODE"=d."CO_CODE" AND bk0."LC_CODE"=d."LC_CODE" AND bk0."CO_BOOK"=d."CO_BOOK"
     ORDER BY bk0.row_id
     LIMIT 1
  ) bk ON true`;
export const BOOK_NAME = `max(coalesce(bk.name,d."BOOK_NAME"))`;

/** The balance each column family starts from when the Op Balance row carries the opening instead. */
export const NO_OPENING: MetalTriple = { amount: 0, goldFine: 0, silverFine: 0 };
