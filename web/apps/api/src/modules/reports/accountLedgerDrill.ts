import { toIsoDate } from '@datacare/core';
import { partyDate } from '../masters/partyMaster.js';
import { yearOpeningDate } from './accountLedgerDefaults.js';
import { txt, type LedgerScope } from './accountLedgerShared.js';

/**
 * What a Ledger Report drill-down reads besides the ledger itself (desktop RP_LEDR, NextDm source):
 *
 *   - the From date a double click on a summary row puts in the From box (B149): AC_MAST.LAST_DATE when it is after
 *     the year's opening date, else the year's opening date (DGV_AC_DoubleClick, RP_LEDR.cs:6691-6724);
 *   - the Bill / BillNo column (G118): shown when CO_SET.LEDR_BILL_COL is 'Y' (MS_OPNCOMP.cs:728, :937-939 blank is
 *     'N'; RP_LEDR.cs:6916-6925, :7743-7752), filled with the BILL_NO of the first row of PR_DATA, KR_DATA, MFG_DATA,
 *     SL_DATA, RATE_CUT_DATA with the line's book and voucher number (Ledger Detail :6891, :7098-7104); the Voucher
 *     Summary's list has no MFG_DATA (:7718) and is read whatever the setting, behind a hidden column (:7915-7919).
 *
 * The desktop's year database holds one year's vouchers; the web reads every year from one database, so a bill is
 * matched in the ledger line's own year as well.
 */

/** RP_LEDR.cs:6691-6724: LAST_DATE when it is after the year's opening (MOp_dt), else the opening date. */
export async function drillFromDate(
  tx: any,
  s: LedgerScope,
  lastDate: string | null,
): Promise<string> {
  const opening = await yearOpeningDate(tx, s);
  const last = lastDateIso(lastDate);
  return last && last > opening ? last : opening;
}

/** AC_MAST.LAST_DATE is text: the party master stores dd/MM/yyyy (partyMaster.ts); an imported ISO date is read too. */
export function lastDateIso(value: string | null): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const typed = partyDate(text);
  if (typed) return typed.iso;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    try {
      return toIsoDate(text.slice(0, 10)) || null;
    } catch {
      return null;
    }
  }
  return null;
}

/** CO_SET.LEDR_BILL_COL = 'Y' (DC_Main.MsLedrBillColShow). */
export async function ledgerBillColumn(tx: any, s: LedgerScope): Promise<boolean> {
  const rows: Array<{ v: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "LEDR_BILL_COL" AS v FROM "CO_SET" WHERE "CO_CODE"::text=$1 LIMIT 1`,
    s.coCode,
  );
  return String(rows[0]?.v ?? '').trim() === 'Y';
}

const DETAIL_SOURCES = ['PR_DATA', 'KR_DATA', 'MFG_DATA', 'SL_DATA', 'RATE_CUT_DATA'] as const;
const VOUCHER_SOURCES = ['PR_DATA', 'KR_DATA', 'SL_DATA', 'RATE_CUT_DATA'] as const;

export interface BillKey {
  year: string | null;
  book: string | null;
  vchNo: string | null;
}

/**
 * The BILL_NO of each line's voucher: the first source in the desktop's UNION order that holds the book and number
 * (the DataView's first row). Keys are `year|book|vchNo`.
 */
export async function billNumbers(
  tx: any,
  s: LedgerScope,
  view: 'detail' | 'voucher-summary',
  keys: BillKey[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const wanted = keys.filter((k) => k.book && k.vchNo);
  if (!wanted.length) return out;
  const sources = view === 'detail' ? DETAIL_SOURCES : VOUCHER_SOURCES;
  const params: unknown[] = [
    s.coCode,
    wanted.map((k) => k.year ?? ''),
    wanted.map((k) => k.book ?? ''),
    wanted.map((k) => k.vchNo ?? ''),
  ];
  let lc = '';
  if (s.lcCode) {
    params.push(s.lcCode);
    lc = ` AND t."LC_CODE"=$${params.length}`;
  }
  const union = sources
    .map(
      (table, i) =>
        `SELECT ${i} AS o, t."CO_YEAR" AS y, t."CO_BOOK" AS b, t."VCH_NO" AS v, t."BILL_NO" AS bill
           FROM "${table}" t JOIN k ON t."CO_YEAR"=k.y AND t."CO_BOOK"=k.b AND t."VCH_NO"=k.v
          WHERE t."CO_CODE"=$1${lc}`,
    )
    .join(' UNION ALL ');
  const rows: Array<{ y: string; b: string; v: string; bill: string | null }> =
    await tx.$queryRawUnsafe(
      `WITH k AS (SELECT DISTINCT * FROM unnest($2::text[], $3::text[], $4::text[]) AS k(y, b, v))
       SELECT DISTINCT ON (y, b, v) y, b, v, bill FROM (${union}) u ORDER BY y, b, v, o`,
      ...params,
    );
  for (const r of rows) out.set(`${r.y}|${r.b}|${r.v}`, txt(r.bill));
  return out;
}

export const billKey = (k: BillKey): string => `${k.year ?? ''}|${k.book ?? ''}|${k.vchNo ?? ''}`;
