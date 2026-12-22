import { createHash } from 'node:crypto';
import { round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { PostingAccountValidationError, resolveBookSlotRowsTx } from '../shared/postingAccounts.js';
import { onOrAfterOpening, openingDateTx } from './refreshOpeningDate.js';
import { cashAccountTx, orderCancelPostings, type OrderCancelPostingRow } from './orderCancel.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);
/** Ac_Rojmel.cs:396 `A.PAID_AC <> '00001'`: the desktop's cash account, compared, never posted to. */
const DESKTOP_CASH_AC = '00001';

/**
 * Data Refresh > Account for Order Cancel (preview only). AcRefresh runs Order_Adj_Ledr and Order_Adj_Rojmel over the
 * year's ORDER CANCEL vouchers (MS_UPDATE.cs:2498-2500); both read SL_ORD_ADJ joined to BOOK_DATA by CO_BOOK alone, so
 * a retired book is rebuilt too (Ac_Ledr.cs:928-937, Ac_Rojmel.cs:392-400). The stored SL_ORD_ADJ rows feed
 * orderCancelPostings, the builder writeOrderCancelTx posts through. Nothing is written, no order or tag is read.
 *
 * Accounts: the desktop posts kasar to the literal '00042' and leaves the day-book refund row out when PAID_AC is
 * '00001'. The web uses slot 2 (kasar) and slot 1 (cash) of the cancel book. SL_ORD_ADJ does not store the kasar
 * account, so a voucher with kasar whose stored kasar leg names another account, or whose book has no usable slot 2,
 * is unverified rather than re-posted to today's slot.
 */
export async function deriveOrderCancelPostingsTx(
  tx: any,
  scope: RefreshVoucherScope,
  voucherNo: string,
): Promise<RefreshCandidate> {
  const refuse = (reason: string): RefreshCandidate => ({
    ledger: { table: 'AC_DATA', lines: [] },
    unverifiedReason: `voucher ${voucherNo}: ${reason}`,
  });
  const args = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
  const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
  const books: Row[] = await tx.$queryRawUnsafe(
    `SELECT "BOOK_SNAME","MAIN_BOOK","DATA_TYPE","BOOK_INOUT" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (books.length !== 1 || text(books[0]!.MAIN_BOOK).toUpperCase() !== 'ORDER CANCEL')
    return refuse('unsupported or ambiguous order cancel book coverage');
  const book = { shortName: text(books[0]!.BOOK_SNAME), mainBook: text(books[0]!.MAIN_BOOK) };
  const stored: Row[] = await tx.$queryRawUnsafe(
    `SELECT "SR_NO","AC_CODE","AC_NAME","PAID_AC","PAID_AMT","KASAR_AMT","IT_DESC","HD_VCH_NO","MAIN_USER",
            "VCH_DATE"::text AS "VCH_DATE","VCH_TIME"::text AS "VCH_TIME"
       FROM "SL_ORD_ADJ" WHERE ${where} ORDER BY "SR_NO"`,
    ...args,
  );
  if (!stored.length) return refuse('no SL_ORD_ADJ rows');
  const head = stored[0]!;
  const same = (col: string) => stored.every((r) => text(r[col]) === text(head[col]));
  if (!['VCH_DATE', 'VCH_TIME', 'HD_VCH_NO', 'MAIN_USER'].every(same))
    return refuse('older shape: rows disagree on the voucher date, time, hidden number or user');
  if (!text(head.VCH_DATE)) return refuse('older shape: missing VCH_DATE');
  const serials = stored.map((r) => num(r.SR_NO));
  if (
    serials.some((n) => !Number.isInteger(n) || n < 1) ||
    new Set(serials).size !== serials.length
  )
    return refuse('older shape: missing or repeated serials');
  if (stored.some((r) => ![r.PAID_AMT, r.KASAR_AMT].every((v) => Number.isFinite(num(v)))))
    return refuse('older shape: nonfinite amounts');
  if (stored.some((r) => !text(r.AC_CODE))) return refuse('older shape: a row without a customer');
  if (stored.some((r) => r2(num(r.PAID_AMT)) !== 0 && !text(r.PAID_AC)))
    return refuse('older shape: a refund without its paid account');

  // Any row's kasar: a negative one can cancel another out in the total (TR_SL_ORD_ADJ.cs:3557 stores the sign).
  const hasKasar = stored.some((r) => r2(num(r.KASAR_AMT)) !== 0);
  // Slot 1 is the cash account whose own day-book row is left out (blank when the book has none, as the writer does).
  const cashAc = await cashAccountTx(tx, scope);
  let slots: Awaited<ReturnType<typeof resolveBookSlotRowsTx>>;
  try {
    slots = await resolveBookSlotRowsTx(tx, scope, 'kasar');
  } catch (error) {
    if (error instanceof PostingAccountValidationError)
      return refuse('configuration drift: the cancel book has repeated BOOK_DETL slots');
    throw error;
  }
  let kasarAc = '';
  if (hasKasar) {
    kasarAc = slots.get(2)?.accountCode ?? '';
    if (!kasarAc || kasarAc === cashAc)
      return refuse(
        'kasar account not settled: SL_ORD_ADJ does not store it (desktop 00042) and slot 2 is not usable',
      );
    // The stored kasar legs (STR(SR_NO)+'04') name the account the voucher was posted to.
    const kasarLegs: Row[] = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE" FROM "AC_DATA" WHERE ${where} AND right(rtrim("LEDR_KEY"),2)='04'`,
      ...args,
    );
    if (kasarLegs.some((r) => text(r.AC_CODE) !== kasarAc))
      return refuse(
        `configuration drift: kasar posted to another account than slot 2 (${kasarAc}) of the book`,
      );
  }

  // Order_Adj_Rojmel leaves out the refund row when PAID_AC = '00001' (Ac_Rojmel.cs:396), a literal; the writer leaves
  // it out for slot 1 of the cancel book. The two agree only when slot 1 is 00001 or no row names either account.
  if (
    cashAc !== DESKTOP_CASH_AC &&
    stored.some(
      (r) => [cashAc, DESKTOP_CASH_AC].includes(text(r.PAID_AC)) && r2(num(r.PAID_AMT)) !== 0,
    )
  )
    return refuse(
      `cash account not settled: the desktop day book leaves out refunds to ${DESKTOP_CASH_AC}, the web to slot 1 (${cashAc || 'none'})`,
    );
  const opening = await openingDateTx(tx, scope);
  if (!opening)
    return refuse(
      'the year has no opening date (YEAR_MAST.OP_DATE), which the day book filters on',
    );

  const rows: OrderCancelPostingRow[] = stored.map((r) => ({
    srNo: num(r.SR_NO),
    customer: text(r.AC_CODE),
    customerName: text(r.AC_NAME),
    paidAmt: r2(num(r.PAID_AMT)),
    kasarAmt: r2(num(r.KASAR_AMT)),
    paidAc: text(r.PAID_AC),
    itDesc: text(r.IT_DESC),
  }));
  const { ledger, rojmelRows } = orderCancelPostings(
    scope,
    book,
    {
      voucherNo,
      // Stored text, cast back by the database: the wall clock survives whatever the server's time zone.
      voucherDate: text(head.VCH_DATE),
      voucherTime: text(head.VCH_TIME) || text(head.VCH_DATE),
      hiddenVoucherNo: text(head.HD_VCH_NO),
      mainUser: text(head.MAIN_USER),
    },
    rows,
    { cashAc, kasarAc },
  );
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: book.mainBook,
    beforeOpening: !onOrAfterOpening(head.VCH_DATE, opening),
    // Order_Adj_Rojmel filters A.VCH_DATE >= MOp_dt (Ac_Rojmel.cs:394-400); Order_Adj_Ledr does not.
    writes:
      rojmelRows.length && onOrAfterOpening(head.VCH_DATE, opening)
        ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }]
        : [],
    configurationFingerprint: createHash('sha256')
      .update(JSON.stringify({ book: books[0], cashAc, kasarAc, opening }))
      .digest('hex'),
  };
}
