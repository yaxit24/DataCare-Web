import { round } from '@datacare/core';
import { SaleValidationError } from './sales.js';
import { creditNoteValueMessage } from './saleSaveChecks.js';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import type { SaleCreditNoteRow } from './saleResiduals.js';

/**
 * The Sales Invoice's credit-note grid (NextDm TR_SALE.cs TEXT_CRNT_KeyDown, :6511-6604): which sales returns a customer
 * can still set against a bill, and the full key each row is stored with.
 *
 * The help (:6529-6559) lists this party's vouchers of the SALES RETURNE books whose BOOK_TYPE is the sale book's ('F'
 * under an estimate book, type M) with RTN_BILL_OS above what bills have already used (the CRNT_DATA rows of the same
 * year, book and number). The pick stores year, book, party and hidden number in the row (:6552-6556), LC the session's.
 *
 * CRNT_DATA rows the web saved before this: number and amount only, year and book blank, so no later bill saw them as
 * used. Such a row is counted by its number, its location and the bill's own party: it uses the balance of that party's
 * sales return of that number. If the party has two returns of one number (two books or two years) it counts against
 * both, so a note is never used twice; editing the old bill and picking the note again gives the row its key.
 */
type Scope = Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>;
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;
/** A typed or stored note number with its zeros; any other text as it stands (it matches no return). */
const noteNumber = (value: unknown): string =>
  /^0*[1-9]\d{0,4}$/.test(text(value)) ? formatVoucherNo(text(value)) : text(value);
const r2 = (value: number): number => round(value, 2);

export interface SaleCreditNote {
  /** The number and party name again, as a lookup source answers them. */
  code: string;
  name: string;
  vchNo: string;
  vchDate: string;
  acCode: string;
  acName: string;
  /** RTN_BILL_OS of the return and what bills have used of it. */
  amount: number;
  adjusted: number;
  open: number;
  year: string;
  book: string;
  hdVchNo: string;
}

/** The voucher being edited: its own rows are not "used". */
export interface OwnVoucher {
  coYear: string;
  coBook: string;
  vchNo: string;
}

const NOTE_SQL = `
  SELECT a.row_id,btrim(a."VCH_NO") AS no,to_char(a."VCH_DATE",'DD/MM/YYYY') AS dt,btrim(a."AC_CODE") AS ac,
         coalesce(a."AC_NAME",'') AS name,coalesce(a."RTN_BILL_OS",0)::float8 AS os,a."CO_YEAR" AS yr,
         btrim(a."CO_BOOK") AS bk,coalesce(a."HD_VCH_NO",'') AS hd,a."VCH_DATE" AS sort_date,
         upper(btrim(coalesce(b."BOOK_TYPE",''))) AS book_type,
         (SELECT coalesce(sum(c."CRNT_AMT"),0)::float8 FROM "CRNT_DATA" c
           WHERE c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE"
             AND lpad(btrim(c."CRNT_NO"),5,'0')=lpad(btrim(a."VCH_NO"),5,'0')
             AND ((c."CRNT_YRCD"=a."CO_YEAR" AND btrim(c."CRNT_DBCD")=btrim(a."CO_BOOK"))
               OR (btrim(coalesce(c."CRNT_YRCD",''))='' AND btrim(coalesce(c."CRNT_DBCD",''))=''
                   AND btrim(c."AC_CODE")=btrim(a."AC_CODE")))
             AND NOT ($4::text<>'' AND c."CO_YEAR"=$4 AND c."CO_BOOK"=$5 AND c."VCH_NO"=$6)) AS used
    FROM "SL_DATA" a
    JOIN "BOOK_DATA" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
     AND b."CO_BOOK"=a."CO_BOOK"
   WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
     AND upper(btrim(b."MAIN_BOOK"))='SALES RETURNE'`;

const noteOf = (r: Row): SaleCreditNote => ({
  code: text(r.no),
  name: text(r.name),
  vchNo: text(r.no),
  vchDate: text(r.dt),
  acCode: text(r.ac),
  acName: text(r.name),
  amount: r2(num(r.os)),
  adjusted: r2(num(r.used)),
  open: r2(num(r.os) - num(r.used)),
  year: text(r.yr),
  book: text(r.bk),
  hdVchNo: text(r.hd),
});

/**
 * The return books a sale book's help reads: BOOK_TYPE 'F' for an estimate (M), else the sale book's own type (:6539).
 * A return book without a type gives its notes to every sale book: the web's own Sales Return book (SRT) was provisioned
 * so, while its Sales book (SL) is a T book (desktop-adaptations.md, "Credit notes of a return book without a type").
 */
export const creditNoteBookType = (saleBookType: string): string =>
  saleBookType === 'M' ? 'F' : saleBookType || 'F';

/** The open credit notes of one party for a sale book of `bookType` (the help, :6529-6540), by date and number. */
export async function openCreditNotesTx(
  tx: any,
  scope: Scope,
  query: { acCode: string; bookType: string; own?: OwnVoucher },
): Promise<SaleCreditNote[]> {
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM (${NOTE_SQL} AND btrim(a."AC_CODE")=$7 AND coalesce(a."RTN_BILL_OS",0)<>0) n
      WHERE book_type IN ($8,'') AND used < os ORDER BY sort_date,no`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    text(query.own?.coYear),
    text(query.own?.coBook),
    text(query.own?.vchNo),
    text(query.acCode),
    creditNoteBookType(query.bookType),
  );
  return rows.map(noteOf);
}

/** GET /sales/credit-notes: the help for the session's sale book; `vchNo` is the bill being edited. */
export async function saleCreditNoteHelp(
  prisma: any,
  scope: VoucherScope,
  query: { acCode: string; vchNo: string; q?: string },
): Promise<SaleCreditNote[]> {
  if (!text(query.acCode)) return [];
  const typed = text(query.q);
  const own = text(query.vchNo)
    ? {
        coYear: text(scope.coYear),
        coBook: text(scope.coBook),
        vchNo: noteNumber(query.vchNo),
      }
    : undefined;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [book]: Row[] = await tx.$queryRawUnsafe(
      `SELECT upper(btrim(coalesce("BOOK_TYPE",''))) AS type FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(scope.coBook),
    );
    const bookType = text(book?.type);
    const open = await openCreditNotesTx(tx, scope, { acCode: query.acCode, bookType, own });
    // A number typed without its zeros is the note's number (tVchNo's five digits).
    const number = noteNumber(typed);
    return open
      .filter((n) => !typed || n.vchNo.includes(typed) || n.vchNo === number)
      .map((n) => (n.vchNo === number ? { ...n, code: typed } : n));
  });
}

/** The bill's stored CRNT_DATA rows, read before an edit replaces them. */
export async function savedCreditNoteRowsTx(
  tx: any,
  params: readonly unknown[],
): Promise<SaleCreditNoteRow[]> {
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "CRNT_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    ...params,
  );
  return rows.map((r) => ({
    crntNo: text(r.CRNT_NO),
    amount: num(r.CRNT_AMT),
    crntLc: text(r.CRNT_LC),
    crntYear: text(r.CRNT_YRCD),
    crntBook: text(r.CRNT_DBCD),
    crntAcCode: text(r.CRNT_AC_CODE),
    crntHdVchNo: text(r.CRNT_HD_VCH_NO),
  }));
}

export const creditNoteUnknownMessage = (no: string): string =>
  `Credit note ${no || '(blank)'} is not an open sales return of this party: pick it from the credit note help`;

/**
 * The rows as they are stored: every row carries the key of a sales return of the bill's own party, never the request's,
 * and takes at most what is still open on it (:6587-6594). A row the bill already had (`saved`, an edit) is kept as it is
 * stored when its return is gone or closed, for no more than it held, as the desktop saves back the rows it reopened.
 * The return's header is locked, so two bills cannot use one note together.
 */
export async function resolveSaleCreditNotesTx(
  tx: any,
  scope: Scope,
  rows: readonly SaleCreditNoteRow[],
  sale: {
    acCode: string;
    bookType: string;
    own?: OwnVoucher;
    saved?: readonly SaleCreditNoteRow[];
  },
): Promise<SaleCreditNoteRow[]> {
  if (!rows.length) return [];
  const numbers = [...new Set(rows.map((r) => noteNumber(r.crntNo)).filter(Boolean))].sort();
  await tx.$queryRawUnsafe(
    `SELECT 1 FROM "SL_DATA" a WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
        AND a."VCH_NO"=ANY($4::text[]) AND EXISTS (SELECT 1 FROM "BOOK_DATA" b WHERE b.tenant_id=a.tenant_id
          AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE" AND b."CO_BOOK"=a."CO_BOOK"
          AND upper(btrim(b."MAIN_BOOK"))='SALES RETURNE')
      ORDER BY a."CO_YEAR",a."CO_BOOK",a."VCH_NO" FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    numbers,
  );
  const found: Row[] = await tx.$queryRawUnsafe(
    `${NOTE_SQL} AND a."VCH_NO"=ANY($7::text[]) ORDER BY a."VCH_DATE",a."CO_BOOK"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    text(sale.own?.coYear),
    text(sale.own?.coBook),
    text(sale.own?.vchNo),
    numbers,
  );
  const wanted = creditNoteBookType(sale.bookType);
  const notes = found
    .map((r) => ({ ...noteOf(r), type: text(r.book_type) }))
    .filter((n) => n.acCode === text(sale.acCode));
  const taken = new Map<string, number>();
  return rows.map((row) => {
    const no = noteNumber(row.crntNo);
    const amount = r2(num(row.amount));
    const keyed = !!(text(row.crntYear) && text(row.crntBook));
    const candidates = notes.filter(
      (n) =>
        n.vchNo === no &&
        (keyed
          ? n.year === text(row.crntYear) && n.book === text(row.crntBook)
          : (!n.type || n.type === wanted) && n.open > 0),
    );
    const note = candidates.length === 1 ? candidates[0] : undefined;
    const kept = sale.saved?.find(
      (s) =>
        noteNumber(s.crntNo) === no &&
        text(s.crntYear) === text(row.crntYear) &&
        text(s.crntBook) === text(row.crntBook),
    );
    if (candidates.length > 1 && !kept)
      throw new SaleValidationError(
        `Credit note ${no} is in more than one sales return book or year: pick it from the credit note help`,
      );
    const id = note ? `${note.year}|${note.book}|${note.vchNo}` : '';
    const open = note ? r2(note.open - (taken.get(id) ?? 0)) : 0;
    if (note && amount <= open) {
      taken.set(id, r2((taken.get(id) ?? 0) + amount));
      return {
        ...{ crntNo: note.vchNo, amount, crntLc: scope.lcCode, crntYear: note.year },
        ...{ crntBook: note.book, crntAcCode: note.acCode, crntHdVchNo: note.hdVchNo },
      };
    }
    // The bill's own stored row: its return was deleted or used further since (as an order advance, B264).
    if (kept && amount <= r2(num(kept.amount))) return { ...kept, amount };
    throw new SaleValidationError(
      note ? creditNoteValueMessage(open) : creditNoteUnknownMessage(no),
    );
  });
}
