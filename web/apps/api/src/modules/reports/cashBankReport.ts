import { PRECISION, formatDesktopDate, round, toIsoDate } from '@datacare/core';
import { businessToday } from '../shared/businessClock.js';
import { notCarriedOpening } from '../shared/carriedOpening.js';
import { SNAPSHOT_READ, withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import { dataTypeSql } from './reportDataType.js';

/**
 * Report -> Cash Bank: the desktop RP_CASH_BANK form in its "Cash Bank" mode (MDI_FORM.cs:8941-8950). One account's
 * ledger over a date range, with an "Op Balance" row, a running balance and a total row. The same dataset feeds the
 * screen, Excel, CSV and the print (cashBankOutput.ts), so none of them can disagree.
 *
 * The form is shared with the "Scheme Ledger" menu (MDI_FORM.cs:9452-9460), which is a Pro-edition menu and not one
 * of the 49 Lite menus; only the Cash Bank mode is built. Its one scheme rule that stays reachable here is the party
 * name of a MEMB ENTRY row (RP_CASH_BANK.cs:3277-3286).
 *
 * The AcLedger print is not this grid: BtnPrint_Click reads its own records (RP_CASH_BANK.cs:3541-3559), which
 * cashBankPrintData.ts does. Excel, CSV and the screen share this result.
 *
 * Desktop authority (unified/src/csharp/DataCareNext/RP_CASH_BANK.cs):
 *   :3080-3125  defaults: From = To = today, Party Code 00001 "CASH ON HAND", the grid is filled at once
 *   :3134-3342  DGV_DETL_FILL: the opening query, the detail query, the party-name rules, the running balance
 *   :3613-3697  Party Code Enter: any AC_MAST code is accepted, otherwise the help list opens
 *   :4685-4736  Book Enter: a BOOK_DATA code, blank clears the filter
 */

const AMT = PRECISION.amount;

/** The Cash Bank form's default account (RP_CASH_BANK.cs:3118-3119 `tAcCode.Text = "00001"`). */
export const DESKTOP_DEFAULT_CASH_ACCOUNT = '00001';
/** AC_GROUP of the installer's CASH ON HAND A/C (desktopTemplateMasters.ts); the web chart's CASH account is in it. */
const CASH_ON_HAND_GROUP = '21';
/** The groups the Party Code help lists (RP_CASH_BANK.cs:3661-3665): C.C., secured loan, cards, cash, bank. */
export const CASH_BANK_HELP_GROUPS = ['02', '03', '19', '21', '22', '23'] as const;

export type CrDr = 'Cr' | 'Dr' | '';

export class CashBankRequestError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'CashBankRequestError';
  }
}

export interface CashBankScope {
  tenantId: string;
  coCode: string;
  lcCode?: string;
  coYear?: string;
  /** The session's Data Type (A, B or C = all); the desktop's DC_Main.MsDataType. */
  dataType?: string;
}

/**
 * The request: the form's Party Code, From, To and Book boxes. The Party Code is `partyCode` (the shared report filter's
 * `acCode` is refused here); the Book is `bookCode`, never `coBook` or `book`, which the scope resolver reads as the
 * session's book and validates against the books the operator may use (businessScope.ts `book-unavailable`), when the
 * desktop's Book box takes any book of the location, an old one too (RP_CASH_BANK.cs:4693-4702).
 */
export interface CashBankQuery {
  partyCode?: string;
  fromDate?: string;
  toDate?: string;
  bookCode?: string;
}

/** One ledger line group of the account, before the running balance (a row of the desktop's detail query). */
export interface CashBankEntry {
  /** BOOK_DATA.BOOK_NAME (the "Book" column). */
  book: string;
  coBook: string;
  vchNo: string;
  /** AC_DATA.VCH_TYPE, which AcLedger.RPT prints. */
  vchType: string;
  date: string | null;
  /** The party column (the grid): the voucher's party for SALES, PURCHASE and MEMB ENTRY books, else the counter account. */
  party: string;
  /** The counter account's own name, which AcLedger.RPT prints (AC_MAST_LEDR.AC_NAME). */
  counterName: string;
  area: string;
  /** The counter account (LD_CODE). */
  acCode: string;
  mainBook: string;
  /** AC_DATA.IT_DESC, which AcLedger.RPT prints under the row. */
  desc: string;
  /** SUM(CR_AMT - DR_AMT) of the group: negative is a Dr movement. */
  net: number;
}

export interface CashBankRow extends Omit<CashBankEntry, 'net'> {
  srNo: number;
  kind: 'opening' | 'entry';
  drAmt: number;
  crAmt: number;
  balAmt: number;
  side: CrDr;
}

export interface CashBankPeriod {
  fromDate: string;
  toDate: string;
}

export interface CashBankResult {
  account: { acCode: string; acName: string } | null;
  book: { coBook: string; bookName: string } | null;
  /** The dates the report ran for: the query's, else today in the shop (RP_CASH_BANK.cs:3103-3105). */
  period: CashBankPeriod;
  /** Σ(Cr - Dr) of the account before the From date (the print's AcOpAmt) split into its Dr and Cr side. */
  opening: { drAmt: number; crAmt: number; net: number };
  rows: CashBankRow[];
  totals: { drAmt: number; crAmt: number; balAmt: number; side: CrDr };
}

const sideOf = (signed: number): CrDr => (signed > 0 ? 'Cr' : signed < 0 ? 'Dr' : '');

/**
 * Whether the period has a movement. The grid's "Total :" row exists only then: RP_CASH_BANK.cs:3315-3336 sits inside
 * `if (dataTable2.Rows.Count > 0)`, so an opening row alone is not followed by a total.
 */
export const hasMovements = (result: Pick<CashBankResult, 'rows'>): boolean =>
  result.rows.some((row) => row.kind === 'entry');

/**
 * The grid of DGV_DETL_FILL from its two query results. Pure, so it is tested with hand-worked desktop figures.
 *   :3216-3231  an "Op Balance" row only when the opening Dr + Cr is not zero
 *   :3258-3280  two running sums; Bal Amt = |sumCr - sumDr|, CrDr by the sign of sumCr - sumDr
 *   :3306-3330  the "Total :" row repeats the sums and the same balance
 */
export function assembleCashBank(
  openingNet: number,
  entries: readonly CashBankEntry[],
): Pick<CashBankResult, 'rows' | 'opening' | 'totals'> {
  const net = round(openingNet, AMT);
  const opening = {
    drAmt: net < 0 ? round(-net, AMT) : 0,
    crAmt: net > 0 ? net : 0,
    net,
  };
  const rows: CashBankRow[] = [];
  let sumDr = 0;
  let sumCr = 0;
  const add = (
    kind: CashBankRow['kind'],
    base: Omit<CashBankEntry, 'net'>,
    drAmt: number,
    crAmt: number,
  ): void => {
    sumDr = round(sumDr + drAmt, AMT);
    sumCr = round(sumCr + crAmt, AMT);
    const diff = round(sumCr - sumDr, AMT);
    rows.push({
      ...base,
      srNo: rows.length + 1,
      kind,
      drAmt,
      crAmt,
      balAmt: round(Math.abs(diff), AMT),
      side: sideOf(diff),
    });
  };
  if (opening.drAmt + opening.crAmt !== 0) {
    add(
      'opening',
      {
        book: 'Op Balance',
        coBook: '',
        vchNo: '',
        vchType: '',
        date: null,
        party: '',
        counterName: '',
        area: '',
        acCode: '',
        mainBook: '',
        desc: '',
      },
      opening.drAmt,
      opening.crAmt,
    );
  }
  for (const { net: legNet, ...base } of entries) {
    const value = round(legNet, AMT);
    add('entry', base, value < 0 ? round(-value, AMT) : 0, value > 0 ? value : 0);
  }
  const diff = round(sumCr - sumDr, AMT);
  return {
    rows,
    opening,
    totals: { drAmt: sumDr, crAmt: sumCr, balAmt: round(Math.abs(diff), AMT), side: sideOf(diff) },
  };
}

/** RP_CASH_BANK.cs:3580 `RptTitel = 'Cash and Bank Report From dd/MM/yyyy To dd/MM/yyyy'`. */
export function cashBankTitle(period: {
  fromDate?: string | null;
  toDate?: string | null;
}): string {
  return `Cash and Bank Report From ${formatDesktopDate(period.fromDate)} To ${formatDesktopDate(period.toDate)}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function text(query: Record<string, unknown>, field: string, max: number): string | undefined {
  const raw = query[field];
  if (raw == null) return undefined;
  if (typeof raw !== 'string') throw new CashBankRequestError('invalid-query', 400, { field });
  const value = raw.trim();
  if (!value) return undefined;
  if (value.length > max) throw new CashBankRequestError('invalid-query', 400, { field, max });
  return value;
}

function day(query: Record<string, unknown>, field: string): string | undefined {
  const value = text(query, field, 10);
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new CashBankRequestError('invalid-date', 400, { field });
  try {
    return toIsoDate(value);
  } catch {
    throw new CashBankRequestError('invalid-date', 400, { field });
  }
}

/** The query keys of the screen, Print and the exports, which is the whole schema of those routes. */
export const CASH_BANK_QUERY_KEYS: readonly string[] = [
  'partyCode',
  'fromDate',
  'toDate',
  'bookCode',
];

/**
 * Keys the platform writes into the query of a report route, never the client: sessionReportQuery (dataTypePolicy.ts)
 * adds the session's `dataType` to every /reports/* request of an A or B session, after the schema was checked. The
 * report reads the type from the session scope and ignores the key; the Gst Report's parser does the same.
 */
const PLATFORM_KEYS: readonly string[] = ['dataType'];

/** One more key, the Print and its alias take: the document's format. */
export const CASH_BANK_PRINT_KEYS: readonly string[] = [...CASH_BANK_QUERY_KEYS, 'format'];

function parseKeys(query: unknown, allowed: readonly string[]): CashBankQuery {
  if (!isRecord(query)) throw new CashBankRequestError('invalid-query', 400);
  // A key the report does not know is refused and named, never ignored (engineering standards §3, D16).
  const unknown = Object.keys(query)
    .filter((key) => !allowed.includes(key) && !PLATFORM_KEYS.includes(key))
    .sort();
  if (unknown.length) throw new CashBankRequestError('invalid-query', 400, { fields: unknown });
  return {
    partyCode: text(query, 'partyCode', 8),
    fromDate: day(query, 'fromDate'),
    toDate: day(query, 'toDate'),
    bookCode: text(query, 'bookCode', 3),
  };
}

/**
 * The request, validated before any SQL. Company, location, year and Data Type come from the session and are never
 * read here. AC_DATA.AC_CODE is 8 characters and AC_DATA.CO_BOOK 3 (schema.prisma).
 */
export function parseCashBankQuery(query: unknown): CashBankQuery {
  return parseKeys(query, CASH_BANK_QUERY_KEYS);
}

export type CashBankPrintFormat = 'html' | 'pdf';
const isFormat = (value: unknown): value is CashBankPrintFormat =>
  value === 'html' || value === 'pdf';

/** The Print request: the same boxes and the document's format, a PDF unless HTML is asked for. */
export function parseCashBankPrintQuery(query: unknown): {
  query: CashBankQuery;
  format: CashBankPrintFormat;
} {
  const parsed = parseKeys(query, CASH_BANK_PRINT_KEYS);
  const format = isRecord(query) ? query.format : undefined;
  if (format !== undefined && !isFormat(format))
    throw new CashBankRequestError('invalid-query', 400, { field: 'format' });
  return { query: parsed, format: isFormat(format) ? format : 'pdf' };
}

/**
 * The query keys of the two help lists (Party Code and Book): the type-ahead's `q` and `limit`, and `help`, which the
 * shared F1 help sends (`q=&help=Y`, apps/web/lib/lookupHelp.ts).
 */
export const CASH_BANK_HELP_KEYS: readonly string[] = ['q', 'limit', 'help'];

/**
 * The help lists' request. The type-ahead sends the typed search text and the number of rows (at most 100, 20 when not
 * given). The F1 help (`help=Y`) asks for the whole help query in its ORDER BY, as MS_HELP lists it
 * (RP_CASH_BANK.cs:3640-3696, :4693-4702): no search text and no row limit (`limit: null`), as the shared lookup answers
 * it (modules/masters/lookup.ts `requestedRows`).
 */
export function parseCashBankHelpQuery(query: unknown): { search: string; limit: number | null } {
  if (!isRecord(query)) throw new CashBankRequestError('invalid-query', 400);
  const unknown = Object.keys(query)
    .filter((key) => !CASH_BANK_HELP_KEYS.includes(key) && !PLATFORM_KEYS.includes(key))
    .sort();
  if (unknown.length) throw new CashBankRequestError('invalid-query', 400, { fields: unknown });
  const help = query.help;
  if (help !== undefined && help !== 'Y')
    throw new CashBankRequestError('invalid-query', 400, { field: 'help' });
  const limit = text(query, 'limit', 3);
  if (limit !== undefined && !/^\d{1,3}$/.test(limit))
    throw new CashBankRequestError('invalid-query', 400, { field: 'limit' });
  const search = text(query, 'q', 60) ?? '';
  if (help === 'Y') return { search: '', limit: null };
  return { search, limit: Math.min(Number(limit) || 20, 100) };
}

/** The April-to-March bounds of a session year `YYYY-YYYY`, as the Gst Report reads them (parseGstReportQuery). */
export function sessionYearBounds(coYear: string | undefined): {
  fiscalFrom: string;
  fiscalTo: string;
} {
  const year = /^(\d{4})-(\d{4})$/.exec(coYear ?? '');
  if (!year || Number(year[2]) !== Number(year[1]) + 1)
    throw new CashBankRequestError('scope-incomplete', 400, { field: 'coYear' });
  return { fiscalFrom: `${year[1]}-04-01`, fiscalTo: `${year[2]}-03-31` };
}

/**
 * The dates the report runs for. The desktop opens one database per financial year (MS_OPNCOMP.cs:571-598 names it from
 * the year, DC_Main.cs:1050-1054 connects to it), so no row of another year can show; the web keeps every year together,
 * so the movements are the session year's and openingBefore keeps the opening inside it. Any two dates are taken: From
 * after To, or dates of another year, find no movement (RP_CASH_BANK.cs:3160-3162).
 *
 * A date the form leaves blank starts on today in the shop (RP_CASH_BANK.cs:3103-3105 `MsSysDate`), kept inside the
 * session year: a session in a past year opens on that year's last day, one in a coming year on its first.
 */
export function resolvePeriod(
  query: Pick<CashBankQuery, 'fromDate' | 'toDate'>,
  coYear: string | undefined,
  today: string,
): CashBankPeriod {
  const bounds = sessionYearBounds(coYear);
  const start =
    today < bounds.fiscalFrom
      ? bounds.fiscalFrom
      : today > bounds.fiscalTo
        ? bounds.fiscalTo
        : today;
  return { fromDate: query.fromDate ?? start, toDate: query.toDate ?? start };
}

/**
 * The day whose history before it is the opening: From, held to the session year. Before the year opens it is the year's
 * first day (what came earlier is the carried opening of the desktop's year), after it closes the day after its last.
 */
export function openingBefore(fromDate: string, coYear: string | undefined): string {
  const { fiscalFrom, fiscalTo } = sessionYearBounds(coYear);
  if (fromDate < fiscalFrom) return fiscalFrom;
  return fromDate > fiscalTo ? `${fiscalTo.slice(0, 4)}-04-01` : fromDate;
}

/** Preference for the master row of the session location over a company-wide ('00' or blank) one. */
export const lcFirst = (alias: string, lcParam: string): string =>
  `CASE WHEN ${alias}."LC_CODE"=${lcParam} THEN 0 ELSE 1 END, ${alias}.row_id`;

export async function loadAccount(
  tx: Tx,
  s: CashBankScope,
  acCode: string,
): Promise<{ acCode: string; acName: string } | null> {
  const rows = await tx.$queryRawUnsafe<Array<{ code: string; name: string | null }>>(
    `SELECT m."AC_CODE" AS code, m."AC_NAME" AS name FROM "AC_MAST" m
      WHERE m.tenant_id=$1 AND m."CO_CODE"=$2 AND m."AC_CODE"=$3
      ORDER BY ${lcFirst('m', '$4')} LIMIT 1`,
    s.tenantId,
    s.coCode,
    acCode,
    s.lcCode ?? '',
  );
  const row = rows[0];
  return row ? { acCode: String(row.code), acName: String(row.name ?? '') } : null;
}

/**
 * The account the form opens with: the desktop's 00001 when the company has it, otherwise the first CASH ON HAND
 * group account (a web-provisioned company names its cash account by role, seedCompany.ts), otherwise none.
 */
export async function defaultAccount(tx: Tx, s: CashBankScope) {
  const desktop = await loadAccount(tx, s, DESKTOP_DEFAULT_CASH_ACCOUNT);
  if (desktop) return desktop;
  const rows = await tx.$queryRawUnsafe<Array<{ code: string; name: string | null }>>(
    `SELECT m."AC_CODE" AS code, m."AC_NAME" AS name FROM "AC_MAST" m
      WHERE m.tenant_id=$1 AND m."CO_CODE"=$2 AND m."AC_GR"=$3
      ORDER BY m."AC_CODE", m.row_id LIMIT 1`,
    s.tenantId,
    s.coCode,
    CASH_ON_HAND_GROUP,
  );
  const row = rows[0];
  return row ? { acCode: String(row.code), acName: String(row.name ?? '') } : null;
}

export async function loadBook(tx: Tx, s: CashBankScope, coBook: string) {
  const rows = await tx.$queryRawUnsafe<Array<{ name: string | null }>>(
    `SELECT b."BOOK_NAME" AS name FROM "BOOK_DATA" b
      WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."CO_BOOK"=$3
        AND (b."LC_CODE"=$4 OR b."LC_CODE" IS NULL OR btrim(b."LC_CODE")='' OR b."LC_CODE"='00')
      ORDER BY ${lcFirst('b', '$4')} LIMIT 1`,
    s.tenantId,
    s.coCode,
    coBook,
    s.lcCode ?? '',
  );
  return rows[0] ? { coBook, bookName: String(rows[0].name ?? '') } : null;
}

interface RawEntry {
  bookName: string | null;
  legBookName: string | null;
  coBook: string | null;
  vchNo: string | null;
  vchType: string | null;
  vchDate: string | null;
  ledrKey: string | null;
  acCode: string | null;
  acName: string | null;
  acArea: string | null;
  mainBook: string | null;
  desc: string | null;
  net: string;
}

/**
 * The AC_DATA rows of the account that the desktop's two queries read (:3160-3163): the company and location, the
 * session Data Type (not for All), and the optional book. A carried opening (Balance TrFr, Year-End Close) is a
 * copy of earlier years' history and is left out, as in every reader that spans years (carriedOpening.ts).
 */
function legScope(
  s: CashBankScope,
  acCode: string,
  coBook: string | undefined,
  params: unknown[],
  year?: string,
  withCarried = false,
) {
  params.push(s.tenantId, s.coCode, acCode);
  let sql = `d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."AC_CODE"=$3`;
  if (!withCarried) sql += ` AND ${notCarriedOpening('d')}`;
  if (s.lcCode) {
    params.push(s.lcCode);
    sql += ` AND d."LC_CODE"=$${params.length}`;
  }
  // The movements are the session year's (the desktop's database is one year); the opening is the history before From.
  if (year) {
    params.push(year);
    sql += ` AND d."CO_YEAR"=$${params.length}`;
  }
  if (coBook) {
    params.push(coBook);
    sql += ` AND d."CO_BOOK"=$${params.length}`;
  }
  return sql + dataTypeSql(s.dataType, 'd."DATA_TYPE"');
}

/**
 * RP_CASH_BANK.cs:3160: Σ(Cr - Dr) of the account before the From date, as the desktop's two CASE columns. With a Book it
 * is that book's rows in the session year only: the desktop's year has its own database, where what came before is one
 * carried row of book 000, so it counts for that book and for no other (B331).
 */
async function openingNet(
  tx: Tx,
  s: CashBankScope,
  acCode: string,
  coBook: string | undefined,
  fromDate: string,
): Promise<number> {
  const params: unknown[] = [];
  const scope = coBook
    ? legScope(s, acCode, coBook, params, s.coYear, true)
    : legScope(s, acCode, coBook, params);
  params.push(fromDate);
  const rows = await tx.$queryRawUnsafe<Array<{ net: string }>>(
    `SELECT coalesce(sum(coalesce(d."CR_AMT",0)-coalesce(d."DR_AMT",0)),0)::text AS net
       FROM "AC_DATA" d WHERE ${scope} AND d."VCH_DATE" < $${params.length}::date`,
    ...params,
  );
  return Number(rows[0]?.net ?? 0);
}

/** RP_CASH_BANK.cs:3162: the detail query, one row per voucher / ledger key / counter account. */
async function movementRows(
  tx: Tx,
  s: CashBankScope,
  acCode: string,
  coBook: string | undefined,
  period: CashBankPeriod,
): Promise<RawEntry[]> {
  const params: unknown[] = [];
  let scope = legScope(s, acCode, coBook, params, s.coYear);
  params.push(period.fromDate, period.toDate);
  scope += ` AND d."VCH_DATE" >= $${params.length - 1}::date AND d."VCH_DATE" <= $${params.length}::date`;
  const lc = (alias: string) =>
    `(${alias}."LC_CODE"=d."LC_CODE" OR ${alias}."LC_CODE" IS NULL OR btrim(${alias}."LC_CODE")='' OR ${alias}."LC_CODE"='00')`;
  // The order is the desktop's `ORDER BY A.VCH_DATE, B.BOOK_NAME` (SQL Server sorts a missing name first); rows of one
  // date and book keep the order they were written in, which is the order the desktop's table returns them.
  return tx.$queryRawUnsafe<RawEntry[]>(
    `SELECT bk.book_name AS "bookName", max(d."BOOK_NAME") AS "legBookName", d."CO_BOOK" AS "coBook",
            d."VCH_NO" AS "vchNo", max(d."VCH_TYPE") AS "vchType", to_char(d."VCH_DATE",'YYYY-MM-DD') AS "vchDate",
            d."LEDR_KEY" AS "ledrKey", d."LD_CODE" AS "acCode", lm.ac_name AS "acName", lm.ac_area AS "acArea",
            bk.main_book AS "mainBook", max(d."IT_DESC") AS "desc",
            coalesce(sum(coalesce(d."CR_AMT",0)-coalesce(d."DR_AMT",0)),0)::text AS net
       FROM "AC_DATA" d
       LEFT JOIN LATERAL (
         SELECT b."BOOK_NAME" AS book_name, b."MAIN_BOOK" AS main_book FROM "BOOK_DATA" b
          WHERE b.tenant_id=d.tenant_id AND b."CO_CODE"=d."CO_CODE" AND b."CO_BOOK"=d."CO_BOOK" AND ${lc('b')}
          ORDER BY ${lcFirst('b', 'd."LC_CODE"')} LIMIT 1
       ) bk ON TRUE
       LEFT JOIN LATERAL (
         SELECT m."AC_NAME" AS ac_name, m."AC_AREA" AS ac_area FROM "AC_MAST" m
          WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND m."AC_CODE"=d."LD_CODE"
          ORDER BY ${lcFirst('m', 'd."LC_CODE"')} LIMIT 1
       ) lm ON TRUE
      WHERE ${scope}
      GROUP BY bk.book_name, d."CO_BOOK", d."VCH_NO", d."VCH_DATE", d."LEDR_KEY", d."LD_CODE", lm.ac_name, lm.ac_area,
               bk.main_book
      ORDER BY d."VCH_DATE", bk.book_name NULLS FIRST, min(d.row_id)`,
    ...params,
  );
}

const voucherKey = (coBook: unknown, vchNo: unknown): string =>
  `${coBook ?? ''}\u0000${vchNo ?? ''}`;

/**
 * The names the desktop reads from the voucher instead of the counter account (RP_CASH_BANK.cs:3261-3290):
 * SALES books show SL_DATA.AC_NAME, PURCHASE books PR_DATA.AC_NAME, MEMB ENTRY books the member's name. Each is
 * limited to the session year and the report's dates, as the desktop's two prefetch queries are (:3138-3145).
 */
async function voucherPartyNames(
  tx: Tx,
  s: CashBankScope,
  rows: readonly RawEntry[],
  period: CashBankPeriod,
) {
  const names = {
    sales: new Map<string, string>(),
    purchase: new Map<string, string>(),
    member: new Map<string, string>(),
  };
  const wants = (mainBook: string) => rows.some((row) => row.mainBook === mainBook);
  const scope = (alias: string, params: unknown[]): string => {
    params.push(s.tenantId, s.coCode);
    let sql = `${alias}.tenant_id=$1 AND ${alias}."CO_CODE"=$2`;
    if (s.lcCode) {
      params.push(s.lcCode);
      sql += ` AND ${alias}."LC_CODE"=$${params.length}`;
    }
    if (s.coYear) {
      params.push(s.coYear);
      sql += ` AND ${alias}."CO_YEAR"=$${params.length}`;
    }
    params.push(period.fromDate, period.toDate);
    sql += ` AND ${alias}."VCH_DATE">=$${params.length - 1}::date AND ${alias}."VCH_DATE"<=$${params.length}::date`;
    return sql;
  };
  for (const [mainBook, table, target] of [
    ['SALES', 'SL_DATA', names.sales],
    ['PURCHASE', 'PR_DATA', names.purchase],
  ] as const) {
    if (!wants(mainBook)) continue;
    const params: unknown[] = [];
    const found = await tx.$queryRawUnsafe<
      Array<{ coBook: string; vchNo: string; name: string | null }>
    >(
      `SELECT t."CO_BOOK" AS "coBook", t."VCH_NO" AS "vchNo", t."AC_NAME" AS name FROM "${table}" t
        WHERE ${scope('t', params)} ORDER BY t.row_id`,
      ...params,
    );
    // A DataView row filter keeps the first row of a voucher (`dataView[0]`).
    for (const row of found) {
      const key = voucherKey(row.coBook, row.vchNo);
      if (!target.has(key)) target.set(key, String(row.name ?? ''));
    }
  }
  if (wants('MEMB ENTRY')) {
    const params: unknown[] = [];
    const found = await tx.$queryRawUnsafe<
      Array<{ coBook: string; vchNo: string; srNo: string; name: string | null }>
    >(
      `SELECT a."CO_BOOK" AS "coBook", a."VCH_NO" AS "vchNo", a."SR_NO"::text AS "srNo", m."MEMB_NAME" AS name
         FROM "AD_DATA" a
         JOIN "ROJ_MEL_DATA" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE"
          AND c."CO_YEAR"=a."CO_YEAR" AND c."CO_BOOK"=a."CO_BOOK" AND c."VCH_NO"=a."VCH_NO"
         JOIN "AD_MEMB" m ON m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."SCHM_CODE"=a."SCHM_CODE"
          AND m."MEMB_CODE"=a."MEMB_CODE"
        WHERE ${scope('a', params)} ORDER BY a."SR_NO"`,
      ...params,
    );
    for (const row of found) {
      const key = `${voucherKey(row.coBook, row.vchNo)}\u0000${Number(row.srNo)}`;
      if (!names.member.has(key)) names.member.set(key, String(row.name ?? ''));
    }
  }
  return names;
}

/** `Conversion.Val(Strings.Mid(LEDR_KEY, 25, 10))`: the leading number of the ten characters from position 25. */
function memberSerial(ledrKey: string | null): number {
  const part = String(ledrKey ?? '')
    .slice(24, 34)
    .trim();
  const match = /^[+-]?(\d+(\.\d*)?|\.\d+)/.exec(part);
  return match ? Number(match[0]) : 0;
}

export async function cashBankReport(
  prisma: TxBudgetPrisma,
  s: CashBankScope,
  q: CashBankQuery,
): Promise<CashBankResult> {
  // RP_CASH_BANK.cs:3103-3105: both dates start as today (MsSysDate), which on the web is the shop's day.
  const period = resolvePeriod(q, s.coYear, businessToday());
  return withTxBudget(prisma, s.tenantId, SNAPSHOT_READ, async (tx: Tx) => {
    const account = q.partyCode
      ? await loadAccount(tx, s, q.partyCode)
      : await defaultAccount(tx, s);
    if (q.partyCode && !account)
      throw new CashBankRequestError('account-not-found', 404, { partyCode: q.partyCode });
    const book = q.bookCode ? await loadBook(tx, s, q.bookCode) : null;
    if (q.bookCode && !book)
      throw new CashBankRequestError('book-not-found', 404, { bookCode: q.bookCode });
    if (!account) {
      return { account, book, period, ...assembleCashBank(0, []) };
    }
    const coBook = book?.coBook;
    const opening = await openingNet(
      tx,
      s,
      account.acCode,
      coBook,
      openingBefore(period.fromDate, s.coYear),
    );
    const raw = await movementRows(tx, s, account.acCode, coBook, period);
    const names = await voucherPartyNames(tx, s, raw, period);
    const entries: CashBankEntry[] = raw.map((row) => {
      const key = voucherKey(row.coBook, row.vchNo);
      let party = String(row.acName ?? '');
      if (row.mainBook === 'SALES') party = names.sales.get(key) ?? '';
      else if (row.mainBook === 'PURCHASE') party = names.purchase.get(key) ?? '';
      else if (row.mainBook === 'MEMB ENTRY')
        party = names.member.get(`${key}\u0000${memberSerial(row.ledrKey)}`) ?? '';
      return {
        book: String(row.bookName ?? row.legBookName ?? ''),
        coBook: String(row.coBook ?? ''),
        vchNo: String(row.vchNo ?? ''),
        vchType: String(row.vchType ?? ''),
        date: row.vchDate ?? null,
        party,
        counterName: String(row.acName ?? ''),
        area: String(row.acArea ?? ''),
        acCode: String(row.acCode ?? ''),
        mainBook: String(row.mainBook ?? ''),
        desc: String(row.desc ?? ''),
        net: Number(row.net),
      };
    });
    return { account, book, period, ...assembleCashBank(opening, entries) };
  });
}

export interface CashBankCompany {
  CO_NAME: string | null;
  CO_ADD1: string | null;
  CO_ADD2: string | null;
  CO_CITY: string | null;
}

/** The company block AcLedger.RPT prints above the title: name and `CO_ADD1 CO_ADD2 CO_CITY` (:@CoAdd1). */
export async function cashBankCompany(
  prisma: TxBudgetPrisma,
  s: CashBankScope,
): Promise<CashBankCompany | null> {
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: Tx) => {
    const rows = await tx.$queryRawUnsafe<CashBankCompany[]>(
      `SELECT "CO_NAME","CO_ADD1","CO_ADD2","CO_CITY" FROM "CO_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      s.tenantId,
      s.coCode,
    );
    return rows[0] ?? null;
  });
}

/**
 * A row of the Party Code help in the shape of the shared party help (modules/masters/lookup.ts `partyHelpTx`), whose
 * columns the desktop's help query names: AcNameL, AcCodeL, GroupL, AreaL, AddressL, CityL, MobileL (RP_CASH_BANK.cs:3657).
 * `AC_CITY` is also the type-ahead's second line.
 */
export interface CashBankAccountHelpRow {
  code: string;
  name: string;
  group: string;
  area: string;
  address: string;
  AC_CITY: string;
  AC_MOBILE: string;
}

/**
 * The Party Code help (RP_CASH_BANK.cs:3640-3670): a company-wide cash, bank, card and loan account list. An exact
 * code is always answered, whatever its group, because Enter accepts any AC_MAST code (:3627). Outside head office
 * the list also holds the accounts numbered below 100 (:3661). `limit` null is the F1 help, which lists the whole query.
 */
export async function cashBankAccounts(
  prisma: TxBudgetPrisma,
  s: CashBankScope,
  search: string,
  limit: number | null,
): Promise<CashBankAccountHelpRow[]> {
  const term = search.trim();
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: Tx) => {
    const groups = CASH_BANK_HELP_GROUPS.map((_, i) => `$${6 + i}`).join(',');
    const rows = await tx.$queryRawUnsafe<
      Array<{
        code: string;
        name: string | null;
        group: string | null;
        area: string | null;
        address: string | null;
        city: string | null;
        mobile: string | null;
      }>
    >(
      `SELECT m."AC_CODE" AS code, m."AC_NAME" AS name, g."AC_GR_NAME" AS "group", m."AC_AREA" AS area,
              m."AC_ADD1" AS address, m."AC_CITY" AS city, m."AC_MOBILE" AS mobile
         FROM "AC_MAST" m
         LEFT JOIN "AC_GROUP" g ON g.tenant_id=m.tenant_id AND g."CO_CODE"=m."CO_CODE" AND g."AC_GR"=m."AC_GR"
        WHERE m.tenant_id=$1 AND m."CO_CODE"=$2
          AND ( upper(m."AC_CODE")=upper($3)
            OR ( ($3='' OR m."AC_NAME" ILIKE '%'||$3||'%' OR m."AC_CODE" ILIKE $3||'%')
             AND ( ( m."AC_GR" IN (${groups})
                     AND (m."LC_CODE"=$4 OR m."LC_CODE" IS NULL OR btrim(m."LC_CODE")='' OR m."LC_CODE"='00') )
                   OR ( $4<>'00'
                     AND (CASE WHEN m."AC_CODE" ~ '^[0-9]{1,5}$' THEN m."AC_CODE"::int ELSE 100000 END) < 100 ) ) ) )
        ORDER BY (upper(m."AC_CODE")=upper($3)) DESC, m."AC_NAME", m."AC_CODE" LIMIT $5::int`,
      s.tenantId,
      s.coCode,
      term,
      s.lcCode ?? '',
      limit,
      ...CASH_BANK_HELP_GROUPS,
    );
    return rows.map((row) => ({
      code: String(row.code),
      name: String(row.name ?? ''),
      group: String(row.group ?? ''),
      area: String(row.area ?? ''),
      address: String(row.address ?? ''),
      AC_CITY: String(row.city ?? ''),
      AC_MOBILE: String(row.mobile ?? ''),
    }));
  });
}

export interface CashBankBookHelpRow {
  code: string;
  name: string;
}

/**
 * The Book help (RP_CASH_BANK.cs:4693-4702): the session location's books by name. An exact code is answered first, so
 * Enter on a typed code resolves it before any list is shown. `limit` null is the F1 help, which lists the whole query.
 */
export async function cashBankBooks(
  prisma: TxBudgetPrisma,
  s: CashBankScope,
  search: string,
  limit: number | null,
): Promise<CashBankBookHelpRow[]> {
  const term = search.trim();
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: Tx) => {
    const rows = await tx.$queryRawUnsafe<Array<{ code: string; name: string | null }>>(
      `SELECT b."CO_BOOK" AS code, b."BOOK_NAME" AS name FROM "BOOK_DATA" b
        WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3
          AND ($4='' OR upper(b."CO_BOOK")=upper($4) OR b."BOOK_NAME" ILIKE '%'||$4||'%' OR b."CO_BOOK" ILIKE $4||'%')
        ORDER BY (upper(b."CO_BOOK")=upper($4)) DESC, b."BOOK_NAME", b."CO_BOOK" LIMIT $5::int`,
      s.tenantId,
      s.coCode,
      s.lcCode ?? '',
      term,
      limit,
    );
    return rows.map((row) => ({ code: String(row.code), name: String(row.name ?? '') }));
  });
}
