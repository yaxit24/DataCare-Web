import type { VoucherScope } from '../vouchers/numbering.js';
import { assertBookTypeInContextTx } from '../auth/bookDataType.js';
export class BookPolicyValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookPolicyValidationError';
  }
}

export type BookWorkflow =
  | 'SALES'
  | 'SALES QUOTATION'
  | 'SALES ORDER'
  | 'TOUR ORDER'
  | 'PURCHASE'
  | 'TAG PURCHASE'
  | 'PURCHASE QUOTATION'
  | 'CONSIGNMENT PURCHASE'
  | 'SALES RETURN'
  | 'WHOLESALE SALE RETURN'
  | 'PURCHASE RETURN'
  | 'VP REC'
  | 'VP PARCEL';

export interface BookPolicy {
  coBook: string;
  vchType: string;
  bookName: string;
  mainBook: string;
  inout: string;
}

/**
 * The MAIN_BOOK / direction each workflow demands. Exported so company provisioning derives the values it
 * seeds from THIS table instead of restating them: the desktop's own strings include `SALES RETURNE` and
 * the abbreviated `PURC RETURN`, and a provisioning copy that spelled them the obvious way created books
 * that could never post.
 */
export const workflowPolicy: Record<BookWorkflow, { mainBook: string; inout: 'I' | 'O' }> = {
  SALES: { mainBook: 'SALES', inout: 'O' },
  'SALES QUOTATION': { mainBook: 'SL QUOT', inout: 'O' },
  'SALES ORDER': { mainBook: 'SALES ORDER', inout: 'O' },
  'TOUR ORDER': { mainBook: 'TOUR ORDER', inout: 'I' },
  PURCHASE: { mainBook: 'PURCHASE', inout: 'I' },
  // "Tag Wise Purc" opens TR_PURC_HM on a TAG PURCHASE book (MDI_FORM.cs:8540-8541). The form posts it
  // through the same Purc_Ledr / Purc_Rojmel / Purc_GST / Purc_Stk routines as a PURCHASE book
  // (TR_PURC_HM.cs:8426-8441); only its grid differs (tag and hallmark columns).
  'TAG PURCHASE': { mainBook: 'TAG PURCHASE', inout: 'I' },
  'PURCHASE QUOTATION': { mainBook: 'PR QUOT', inout: 'O' },
  'CONSIGNMENT PURCHASE': { mainBook: 'CON PUR', inout: 'I' },
  'SALES RETURN': { mainBook: 'SALES RETURNE', inout: 'I' },
  'WHOLESALE SALE RETURN': { mainBook: 'WH RTN', inout: 'I' },
  'PURCHASE RETURN': { mainBook: 'PURC RETURN', inout: 'O' },
  'VP REC': { mainBook: 'VP REC', inout: 'I' },
  'VP PARCEL': { mainBook: 'VP PARCEL', inout: 'O' },
};

/**
 * The desktop opens any SALES ORDER book whatever its BOOK_INOUT (CurBookHelp, DC_Main.cs:1495-1536) and its own standard
 * Sales Order books are 'I' (MS_UPDATE.cs:31987, :17799-17831), so the direction is not a validity check for them.
 * The order writer (salesOrder.ts resolveOrderBookTx) already accepts both.
 */
const ANY_DIRECTION: ReadonlySet<BookWorkflow> = new Set<BookWorkflow>(['SALES ORDER']);

export async function resolveBookPolicyTx(
  tx: any,
  scope: VoucherScope,
  workflow: BookWorkflow,
  options: {
    requireExplicitMainBook?: boolean;
    expectedTable?: string;
    /** Data Refresh rebuilds a retired book's (CUR_USE 'N') vouchers as the desktop builders do; writers never set it. */
    includeRetired?: boolean;
  } = {},
): Promise<BookPolicy> {
  const expected = workflowPolicy[workflow];
  // An A or B request may not load, post or delete through a book of the other data type (bookDataType.ts).
  await assertBookTypeInContextTx(tx, scope);
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_BOOK","BOOK_SNAME","BOOK_NAME","MAIN_BOOK","BOOK_INOUT","BOOK_TBL_NAME"
       FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        ${options.includeRetired ? '' : `AND upper(btrim(coalesce("CUR_USE"::text,''))) = 'Y'`}
      ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (rows.length !== 1) {
    throw new BookPolicyValidationError(
      rows.length
        ? `book configuration is ambiguous: ${scope.coBook}`
        : `book not found: ${scope.coBook}`,
    );
  }
  const row = rows[0] as Record<string, unknown>;
  const configuredMain = String(row.MAIN_BOOK ?? '')
    .trim()
    .toUpperCase();
  if (options.requireExplicitMainBook && !configuredMain) {
    throw new BookPolicyValidationError(`book ${scope.coBook} has no configured workflow family`);
  }
  const configuredTable = String(row.BOOK_TBL_NAME ?? '')
    .trim()
    .toUpperCase();
  if (options.expectedTable && configuredTable && configuredTable !== options.expectedTable) {
    throw new BookPolicyValidationError(
      `book ${scope.coBook} uses ${configuredTable}, expected ${options.expectedTable}`,
    );
  }
  if (configuredMain && configuredMain !== expected.mainBook) {
    throw new BookPolicyValidationError(
      `book ${scope.coBook} is ${configuredMain}, expected ${expected.mainBook}`,
    );
  }
  const configuredInout = String(row.BOOK_INOUT ?? '')
    .trim()
    .toUpperCase();
  if (configuredInout && configuredInout !== expected.inout && !ANY_DIRECTION.has(workflow)) {
    throw new BookPolicyValidationError(
      `book ${scope.coBook} direction is ${configuredInout}, expected ${expected.inout}`,
    );
  }
  const coBook = String(row.CO_BOOK ?? scope.coBook ?? '').trim();
  const vchType = String(row.BOOK_SNAME ?? '').trim() || coBook;
  const mainBook = configuredMain || expected.mainBook;
  return {
    coBook,
    vchType,
    bookName: mainBook,
    mainBook,
    inout: configuredInout || expected.inout,
  };
}

/** Desktop AC_DATA uses BOOK_DETL.AC_CODE as the configured contra/control account.
 * Missing or duplicate rows must fail closed rather than inventing a request/default account. */
export async function resolveBookAccountTx(
  tx: any,
  scope: VoucherScope,
  policy: BookPolicy,
  srNo: number,
): Promise<string> {
  await assertBookTypeInContextTx(tx, scope);
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE"
       FROM "BOOK_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce("SR_NO",0)::numeric=$5::numeric
        AND upper(btrim(coalesce("MAIN_BOOK"::text,'')))=$6
        AND upper(btrim(coalesce("BOOK_INOUT"::text,'')))=$7
      ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
    srNo,
    policy.mainBook,
    policy.inout,
  );
  const accounts = rows.map((row) => String(row.AC_CODE ?? '').trim()).filter(Boolean);
  if (rows.length !== 1 || accounts.length !== 1) {
    throw new BookPolicyValidationError(
      `book ${scope.coBook} account row ${srNo} is ${rows.length ? 'ambiguous or blank' : 'missing'}`,
    );
  }
  return accounts[0] as string;
}

/** The complete configured BOOK_DETL slot row, fail-closed exactly like resolveBookAccountTx.
 * The Sale Return numeric write path needs the whole slot (BOOK_SNAME/DATA_TYPE as well as
 * AC_CODE) to compose the Rojmel effect projection, so it reads it through THIS kernel module
 * rather than duplicating an inline BOOK_DETL LIMIT 1 read that could silently take the first
 * row. Missing, blank-account or duplicated slots refuse. */
export async function resolveBookSlotRowTx(
  tx: any,
  scope: VoucherScope,
  srNo: number,
): Promise<Record<string, string | null>> {
  await assertBookTypeInContextTx(tx, scope);
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_CODE"::text AS "CO_CODE","LC_CODE"::text AS "LC_CODE","CO_BOOK"::text AS "CO_BOOK",
        "MAIN_BOOK"::text AS "MAIN_BOOK","BOOK_INOUT"::text AS "BOOK_INOUT","BOOK_TYPE"::text AS "BOOK_TYPE",
        "BOOK_SNAME"::text AS "BOOK_SNAME","DATA_TYPE"::text AS "DATA_TYPE","SR_NO"::text AS "SR_NO",
        "AC_CODE"::text AS "AC_CODE"
       FROM "BOOK_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce("SR_NO",0)::numeric=$5::numeric
      ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
    srNo,
  );
  if (rows.length !== 1 || !String(rows[0]!.AC_CODE ?? '').trim()) {
    throw new BookPolicyValidationError(
      `book ${scope.coBook} account row ${srNo} is ${rows.length ? 'ambiguous or blank' : 'missing'}`,
    );
  }
  return rows[0] as Record<string, string | null>;
}

/** A client-visible refusal (never a 500): the book named by a posting row cannot give a data type. */
export class BookDataTypeError extends Error {
  readonly statusCode: number;
  constructor(
    code: 'book-data-type-unavailable' | 'book-data-type-missing-key',
    statusCode: number,
  ) {
    super(code);
    this.name = 'BookDataTypeError';
    this.statusCode = statusCode;
  }
}

/**
 * MS_BOOK.cs:2628-2671 stamps every slot of a book with the book's type. BOOK_DETL is keyed by company, location and
 * book (it has no year column). A row that names no book, location or company is refused, never defaulted.
 *
 * A book with no BOOK_DETL slots at the row's location (an empty slot list, or a book kept at location '00' or NULL)
 * takes BOOK_DATA.DATA_TYPE, the column the desktop re-stamps posted rows from (TR_SALE.cs:16105-16107), the row's own
 * location first; only a book unknown to both tables falls back to 'A' (blank is 'A', MS_BOOK.cs:2524).
 *
 * `cache` (one per posting) answers repeated rows of the same book without a second lookup.
 */
export async function resolveBookDataTypeTx(
  tx: any,
  tenantId: string,
  row: Record<string, unknown>,
  cache?: Map<string, string>,
): Promise<string> {
  const key = [row.CO_CODE, row.LC_CODE, row.CO_BOOK].map((v) =>
    typeof v === 'string' ? v.trim() : '',
  );
  if (key.some((v) => !v)) throw new BookDataTypeError('book-data-type-missing-key', 400);
  const cacheKey = key.join('|');
  const cached = cache?.get(cacheKey);
  if (cached) return cached; // already checked against the request's data type on first resolve
  const rows: Array<{ dataType: string }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT coalesce(nullif(btrim("DATA_TYPE"),''),'A') AS "dataType" FROM "BOOK_DETL"
     WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    tenantId,
    ...key,
  );
  let dataType: string;
  let known = true;
  if (rows.length === 0) {
    const book: Array<{ dataType: string }> = await tx.$queryRawUnsafe(
      `SELECT coalesce(nullif(btrim("DATA_TYPE"),''),'A') AS "dataType" FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$4
          AND ("LC_CODE"=$3 OR "LC_CODE"='00' OR "LC_CODE" IS NULL OR btrim("LC_CODE")='')
        ORDER BY CASE WHEN "LC_CODE"=$3 THEN 0 ELSE 1 END LIMIT 1`,
      tenantId,
      ...key,
    );
    // The book form offers only A and B (MS_BOOK.cs:2524); any other stored letter is read as 'A'.
    dataType = book[0]?.dataType === 'B' ? 'B' : 'A';
    known = book.length > 0;
  } else if (rows.length !== 1 || !['A', 'B'].includes(rows[0]!.dataType)) {
    // MS_BOOK writes the same DATA_TYPE to every slot (:2628-2671). Refuse inconsistent configuration.
    throw new BookDataTypeError('book-data-type-unavailable', 409);
  } else dataType = rows[0]!.dataType;
  cache?.set(cacheKey, dataType);
  // A posted row whose book is of the other data type is refused inside an A or B request (bookDataType.ts). A book
  // unknown to both tables is left to the writer's own checks.
  if (known)
    await assertBookTypeInContextTx(
      tx,
      { tenantId, coCode: key[0], lcCode: key[1], coBook: key[2] },
      dataType,
    );
  return dataType;
}

/**
 * B240: a purchase book with NO posting configuration at all: its stored BOOK_DATA.MAIN_BOOK is blank and none of its
 * BOOK_DETL rows names a family (the 2024-25 year's book 043: one BOOK_DETL row, SR_NO 0, blank AC_CODE, which is
 * what MS_BOOK.cs:2627-2688 saves for a book with no transaction name and an empty account grid).
 *
 * TR_PURC still saves the voucher (TR_SALE.cs:18771-18778 opens it on 043 with `CurBookMain = "PURCHASE"` in memory,
 * so TR_PURC.cs:13230-13280 calls Purc_Ledr, Purc_Rojmel, Purc_GST, Purc_Stk, Dm_Purc_Detl and PrKr_Lot), but every
 * one of those builders selects through the STORED book row: each Purc_Ledr leg needs `B.MAIN_BOOK IN
 * ('PURCHASE','CON PUR','TAG PURCHASE') AND B.BOOK_INOUT = 'I'` on BOOK_DETL (with `B.SR_NO = n`) or BOOK_DATA
 * (Ac_Ledr.cs:377-477), Purc_Rojmel the same on BOOK_DETL (Ac_Rojmel.cs:124), Purc_GST on BOOK_DATA
 * (Ac_Tax.cs:111-132), Purc_Stk / Dm_Purc_Detl (Ac_Stock.cs:133-140, :753-760) and PrKr_Lot (:609-624) too. So the
 * desktop writes PR_DATA / PR_DETL / PR_IDTL (and the tag rows TR_PURC itself saves) and no AC_DATA, ROJ_MEL_DATA,
 * TAX_DATA, MAIN_STOCK, DM_DATA or LOT_DETL row; no account is defaulted and none is left blank.
 */
export async function purchaseBookPostsNothingTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode' | 'coBook'>,
): Promise<boolean> {
  const rows: Array<{ unposted: boolean }> = await tx.$queryRawUnsafe(
    `SELECT (btrim(coalesce(d."MAIN_BOOK"::text,''))='' AND NOT EXISTS (
              SELECT 1 FROM "BOOK_DETL" s WHERE s.tenant_id=d.tenant_id AND s."CO_CODE"=d."CO_CODE"
                 AND s."LC_CODE"=d."LC_CODE" AND s."CO_BOOK"=d."CO_BOOK"
                 AND btrim(coalesce(s."MAIN_BOOK"::text,''))<>'')) AS unposted
       FROM "BOOK_DATA" d
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_BOOK"=$4
      ORDER BY d.row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  return rows[0]?.unposted === true;
}

export async function optionalBookAccountTx(
  tx: any,
  scope: VoucherScope,
  bookPolicy: BookPolicy,
  slot: number,
): Promise<string | null> {
  try {
    return await resolveBookAccountTx(tx, scope, bookPolicy, slot);
  } catch (error) {
    if (error instanceof BookPolicyValidationError && /is missing$/.test(error.message))
      return null;
    throw error;
  }
}
