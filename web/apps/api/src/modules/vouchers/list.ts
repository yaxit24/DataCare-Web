import { decimalCellText, toIsoDate } from '@datacare/core';
import { withTxBudget, type Tx } from '../shared/txBudget.js';

/**
 * Generic "recent vouchers" list for a header table + book — powers the reusable <VoucherList> that
 * gives every transaction screen navigate / load-to-edit / delete (desktop ◀▶/Delete). Read-only;
 * RLS-scoped; table is allow-listed. Amount/name columns are detected (tables differ). Delete is done
 * by each module's own reversible DELETE endpoint (createSale→/sales/:vchNo etc.).
 *
 * N51 milestone 1 (G28): the list is scoped to the session's COMPLETE voucher identity: company, location,
 * year and book. It used to filter on company and book only. It then showed vouchers from other locations
 * and years, while Load and Delete act on the session's location and year by number. Clicking such a row could
 * therefore load or delete a DIFFERENT voucher that happened to share its number. Each row now also
 * returns its full identity, so callers act on exactly the row shown.
 */
const ALLOWED = new Set([
  'SL_DATA',
  'PR_DATA',
  'PAY_DATA',
  'CASH_DATA',
  'CONTRA_DATA',
  'KR_DATA',
  'LBR_DATA',
  'APR_DATA',
  'SL_ORD_DATA',
  'LDR_ADJ_DATA',
  'EMP_DATA',
  'DHRN_REC_DATA',
  'DHRN_ISU_DATA',
  'CARD_DATA',
  'CUT_DATA',
  'MFG_DATA',
  // Tag Opening and Only Tag Entry (TR_TAG_OPBL): the voucher number box and the F1 list (N172).
  'BAR_DATA',
  // Wh Sales, Rate Cut, Wh Quotation and Tour Sales (TR_WH_SALE): the voucher number box and the F1 list
  // (TR_WH_SALE.cs:14393-14418, :13916-13927). The total shown is SL_NET_AMT, the sale side of the desktop list.
  'RATE_CUT_DATA',
  // Order Cancel (TR_SL_ORD_ADJ): one row per cancelled order; the F1 list sums ORD_AMT (TR_SL_ORD_ADJ.cs:3885-3887).
  'SL_ORD_ADJ',
]);
const IDENTITY_COLUMNS = ['CO_CODE', 'LC_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO'];
const qid = (c: string): string => '"' + c.replace(/[^A-Za-z0-9_]/g, '') + '"';

export interface VoucherListScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
}

export interface VoucherRow {
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
  vchNo: string;
  vchDate: string | null;
  vchType: string | null;
  acCode: string;
  acName: string;
  total: number;
  /**
   * The total as exact decimal text, set where the total is a weight (a FINE JV book, three places); `total` is the same
   * value as a number for the callers that only sort or sum. Show this when it is present.
   */
  totalText?: string;
  /** X03: the party's mobile (AC_MAST.AC_MOBILE) and the company name, for the print row's WhatsApp share link. */
  acMobile?: string;
  coName?: string;
}

/**
 * A header table's older generation under the same voucher key. Cash and bank PAYMENTS were saved in PAY_DATA by the
 * web until they moved to CASH_DATA, where TR_CASH keeps every receipt and payment (TR_CASH.cs:3005); a list or a
 * number walk over CASH_DATA must still see them. A book holds vouchers of one table only, so the union cannot
 * mix two vouchers of one number.
 */
const LEGACY_HEADERS: Record<string, readonly string[]> = {
  CASH_DATA: ['PAY_DATA'],
  // An Order Cancel voucher of tags alone has its rows in APR_DETL only (TR_SL_ORD_ADJ.cs:3157, :3308-3316, :3888).
  SL_ORD_ADJ: ['APR_DETL'],
};

/**
 * B109: is this book a FINE JV book? Fine Jv saves its weight in CONTRA_DATA.CR_FINE / DR_FINE and zero in the money
 * columns (TR_CONTRA.cs:2786-2795), so the list of such a book totals the fines, as its F1 help does
 * (TR_CONTRA.cs:3140 sums CR_FINE and DR_FINE).
 */
async function isFineJvBook(tx: Tx, scope: VoucherListScope, book: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ main: string }>>`
    SELECT upper(btrim(coalesce("MAIN_BOOK", ''))) AS main FROM "BOOK_DATA"
     WHERE tenant_id = ${scope.tenantId} AND "CO_CODE" = ${scope.coCode} AND "LC_CODE" = ${scope.lcCode}
       AND "CO_BOOK" = ${book} ORDER BY row_id LIMIT 1`;
  return rows[0]?.main === 'FINE JV';
}

async function listOneTable(
  tx: any,
  scope: VoucherListScope,
  table: string,
  book: string,
  n: number,
): Promise<VoucherRow[]> {
  const colRows: { column_name: string }[] = await tx.$queryRawUnsafe(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema=current_schema() AND table_name=$1`,
    table,
  );
  const cols = new Set(colRows.map((c) => c.column_name));
  if (!IDENTITY_COLUMNS.every((c) => cols.has(c))) return [];
  const amtCol = [
    'TOT_AMT',
    'NET_AMT',
    'TOT_DR_AMT',
    'SL_NET_AMT',
    'REC_AMT',
    'DIFF_AMT',
    'SALARY_AMT',
    'CARD_AMT',
    'DHRN_AMT',
  ].find((c) => cols.has(c));
  const nameSel = cols.has('AC_NAME') ? '"AC_NAME"' : `''`;
  const typeSel = cols.has('VCH_TYPE') ? `coalesce("VCH_TYPE",'')` : `''`;
  const acSel = cols.has('AC_CODE') ? `coalesce("AC_CODE",'')` : `''`;
  // B109: a Fine Jv voucher moves weight, not money: its total is the summed debit fine, which equals the summed credit
  // fine (the F1 help shows both sums, TR_CONTRA.cs:3140). Every other CONTRA_DATA book keeps the money total below.
  const fineJv =
    table === 'CONTRA_DATA' && cols.has('DR_FINE') && (await isFineJvBook(tx, scope, book));
  // CONTRA_DATA (contra, fine JV, journal) has no amount column; each money voucher is a set of one-sided
  // DR_AMT / CR_AMT rows. Its total is the amount transferred, the voucher's summed debits (the desktop voucher
  // list selects SUM(CR_AMT) and SUM(DR_AMT), TR_CONTRA.cs:3140-3144). Compute it before DISTINCT ON.
  const amtSel = amtCol
    ? table === 'SL_DATA' && cols.has('RTN_TOT_AMT')
      ? // A Sales Return keeps its value in RTN_TOT_AMT and 0 in TOT_AMT (TR_SALE_RTN.cs:12668, :12789; B04).
        `(coalesce(NULLIF("TOT_AMT"::text,'')::numeric,0)+coalesce(NULLIF("RTN_TOT_AMT"::text,'')::numeric,0))::float`
      : `coalesce(NULLIF(${qid(amtCol)}::text,'')::numeric,0)::float`
    : fineJv
      ? `round(coalesce(sum(coalesce(NULLIF("DR_FINE"::text,'')::numeric,0)) OVER (PARTITION BY "VCH_NO"),0),3)::text`
      : table === 'SL_ORD_ADJ'
        ? `coalesce(sum(coalesce(NULLIF("ORD_AMT"::text,'')::numeric,0)) OVER (PARTITION BY "VCH_NO"),0)::float`
        : cols.has('DR_AMT')
          ? `coalesce(sum(coalesce(NULLIF("DR_AMT"::text,'')::numeric,0)) OVER (PARTITION BY "VCH_NO"),0)::float`
          : '0::float';
  const dateSel = cols.has('VCH_DATE') ? `"VCH_DATE"::text` : 'NULL';
  // The header table can hold several rows per voucher (party leg + tax + old-gold components share one
  // VCH_NO). The desktop voucher navigator lists ONE row per voucher, so collapse with DISTINCT ON and
  // pick the representative row: prefer a row that carries the party code, then the largest amount.
  const pickOrder = [
    '"VCH_NO"',
    cols.has('AC_CODE') ? `(CASE WHEN coalesce("AC_CODE",'')<>'' THEN 0 ELSE 1 END)` : '',
    amtCol ? `${amtSel} DESC` : '',
    !amtCol && cols.has('SR_NO') ? '"SR_NO"' : '',
    cols.has('VCH_DATE') ? `"VCH_DATE" DESC NULLS LAST` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const outerOrder = `${cols.has('VCH_DATE') ? 'vd DESC NULLS LAST,' : ''} length(vch) DESC, vch DESC`;
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT * FROM (
       SELECT DISTINCT ON ("VCH_NO") "VCH_NO" vch, ${dateSel} vd, ${typeSel} vt, ${acSel} ac, ${nameSel} acn, ${amtSel} tot
         FROM ${qid(table)}
        WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4
         ORDER BY ${pickOrder}
     ) x ORDER BY ${outerOrder} LIMIT ${n}`,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    book,
  );
  return rows.map((r) => ({
    coCode: scope.coCode,
    lcCode: scope.lcCode,
    coYear: scope.coYear,
    coBook: book,
    vchNo: String(r.vch ?? ''),
    vchDate: r.vd ? toIsoDate(r.vd) : null,
    vchType: r.vt ?? null,
    acCode: String(r.ac ?? ''),
    acName: String(r.acn ?? ''),
    total: Number(r.tot),
    // A weight is carried as the decimal text the database summed, so the screen never formats a float.
    ...(fineJv ? { totalText: decimalCellText(String(r.tot), 3) } : {}),
  }));
}

export async function recentVouchers(
  prisma: any,
  scope: VoucherListScope,
  table: string,
  book: string,
  limit = 50,
): Promise<VoucherRow[]> {
  if (!ALLOWED.has(table)) return [];
  // Fail closed: without a complete scope the list cannot tell this session's vouchers from another's.
  if (!scope.coCode || !scope.lcCode || !scope.coYear || !book) return [];
  const n = Math.min(Number(limit) || 50, 200);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows = await listOneTable(tx, scope, table, book, n);
    const legacy = LEGACY_HEADERS[table] ?? [];
    if (!legacy.length) return withShareFields(tx, scope, rows);
    const seen = new Set(rows.map((r) => r.vchNo));
    for (const older of legacy)
      for (const r of await listOneTable(tx, scope, older, book, n))
        if (!seen.has(r.vchNo)) rows.push(r);
    // Same order as the single-table query: newest date, then the highest number.
    const sorted = rows
      .sort(
        (a, b) =>
          String(b.vchDate ?? '').localeCompare(String(a.vchDate ?? '')) ||
          b.vchNo.length - a.vchNo.length ||
          b.vchNo.localeCompare(a.vchNo),
      )
      .slice(0, n);
    return withShareFields(tx, scope, sorted);
  });
}

/**
 * X03 (D6): what the WhatsApp share link of a listed voucher needs beyond the row: the party's mobile and the company
 * name. The desktop sends WhatsApp for the saved party's mobile (TR_SALE_HM.cs:12008, :11612); the web only builds a
 * wa.me link in the browser, so these two values are all it reads. A party without a mobile gets an empty string.
 */
async function withShareFields(
  tx: any,
  scope: VoucherListScope,
  rows: VoucherRow[],
): Promise<VoucherRow[]> {
  if (!rows.length) return rows;
  const codes = [...new Set(rows.map((r) => r.acCode).filter(Boolean))];
  const mobiles = new Map<string, string>();
  if (codes.length) {
    const found: Array<{ code: string; mobile: string }> = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE" code, coalesce("AC_MOBILE",'') mobile FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE" = ANY($3::text[])
        ORDER BY CASE WHEN "LC_CODE"=$4 THEN 1 ELSE 0 END, row_id`,
      scope.tenantId,
      scope.coCode,
      codes,
      scope.lcCode,
    );
    // The voucher's own location wins: its row sorts last and overwrites an earlier one.
    for (const f of found)
      if (f.mobile.trim() || !mobiles.has(f.code)) mobiles.set(f.code, f.mobile.trim());
  }
  const co: Array<{ name: string }> = await tx.$queryRawUnsafe(
    `SELECT coalesce("CO_NAME",'') name FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const coName = (co[0]?.name ?? '').trim();
  return rows.map((r) => ({ ...r, acMobile: mobiles.get(r.acCode) ?? '', coName }));
}

/** What the voucher number box does after Up or Down (N172, G179). */
export type NeighbourVoucher =
  /** A saved voucher was found: open it. */
  | { action: 'open'; vchNo: string }
  /** The walk reached the next new number (the desktop's LastVchNo): show a blank new voucher. */
  | { action: 'new' }
  /** Up at or past the next new number: the desktop says "Last Record...". */
  | { action: 'last' }
  /** Down below voucher 2: the desktop does nothing. */
  | { action: 'none' }
  /** The walk ended on a number with no voucher: the desktop shows an empty form with that number. */
  | { action: 'missing'; vchNo: string };

export class VoucherNeighbourValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoucherNeighbourValidationError';
  }
}

/** VB `Conversion.Val` for a voucher number: the leading digits, or 0. */
const val = (value: string): number => Number(/^\s*(\d+)/.exec(value)?.[1] ?? 0);
const voucherText = (n: number): string => String(n).padStart(5, '0');

/**
 * The desktop voucher number box (`tVchNo_KeyDown`, TR_SALE.cs:17068-17096, TR_PURC.cs:14407-14432) maps Up to
 * BtnLast_Click and Down to BtnFirst_Click. Despite their names they step to the NEXT and PREVIOUS saved voucher:
 *
 * - Up (TR_SALE.cs:17193-17222): at or past LastVchNo (the next new number, MAX(VCH_NO)+1 from CLEAR_DATA :14197-14208)
 *   it says "Last Record...". Otherwise it tries number+1, +2, ... and stops at the first saved voucher or at LastVchNo,
 *   for at most 10 tries, then displays the number it stopped on (an 11th number after 10 misses).
 * - Down (TR_SALE.cs:17164-17191): below 2 it does nothing. Otherwise it tries number-1, -2, ... and stops at the first
 *   saved voucher or at 1, for at most 10 tries, then displays that number.
 *
 * DISPLAY_DATA (:14226) opens a saved voucher, or leaves an empty form in add mode when the number has none.
 * `from` is the number in the box; an empty box is the new-entry state, whose box shows LastVchNo on the desktop.
 */
export async function neighbourVoucher(
  prisma: any,
  scope: VoucherListScope,
  table: string,
  book: string,
  from: string,
  direction: string,
): Promise<NeighbourVoucher> {
  if (!ALLOWED.has(table))
    throw new VoucherNeighbourValidationError(`unknown voucher table ${table}`);
  if (direction !== 'next' && direction !== 'previous')
    throw new VoucherNeighbourValidationError('direction must be next or previous');
  if (!scope.coCode || !scope.lcCode || !scope.coYear || !book)
    throw new VoucherNeighbourValidationError('the session has no company, location, year or book');
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const identity = `"CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4`;
    const params = [scope.coCode, scope.lcCode, scope.coYear, book];
    const tables = [table, ...(LEGACY_HEADERS[table] ?? [])];
    const maxRows: Array<{ max: string | null }> = await tx.$queryRawUnsafe(
      `SELECT MAX("VCH_NO") AS max FROM (${tables
        .map((t) => `SELECT "VCH_NO" FROM ${qid(t)} WHERE ${identity}`)
        .join(' UNION ALL ')}) u`,
      ...params,
    );
    const max = maxRows[0]?.max ?? null;
    const lastNo = max ? val(max) + 1 : 1; // CLEAR_DATA: "00001" when the book is empty
    const fromNo = from.trim() === '' ? lastNo : val(from);
    const step = direction === 'next' ? 1 : -1;
    if (direction === 'next' && fromNo >= lastNo) return { action: 'last' };
    if (direction === 'previous' && fromNo < 2) return { action: 'none' };
    const candidates = Array.from({ length: 11 }, (_, i) => fromNo + step * (i + 1)).filter(
      (n) => n >= 1,
    );
    const found: Array<{ vch: string }> = await tx.$queryRawUnsafe(
      `SELECT DISTINCT vch FROM (${tables
        .map(
          (t) =>
            `SELECT "VCH_NO" AS vch FROM ${qid(t)} WHERE ${identity} AND "VCH_NO" = ANY($5::text[])`,
        )
        .join(' UNION ALL ')}) u`,
      ...params,
      candidates.map(voucherText),
    );
    const saved = new Set(found.map((row) => val(row.vch)));
    const stop = direction === 'next' ? lastNo : 1;
    let number = fromNo + step;
    for (let tries = 1; tries <= 10; tries++) {
      if (saved.has(number) || number === stop) break;
      number += step;
    }
    if (saved.has(number)) return { action: 'open', vchNo: voucherText(number) };
    if (number === lastNo) return { action: 'new' };
    return { action: 'missing', vchNo: voucherText(number) };
  });
}
