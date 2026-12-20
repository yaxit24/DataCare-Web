import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import type { ResolvedTagIdentity } from '../stock/stock.js';

/**
 * Wh Sales links (TR_WH_SALE): the order-reserved tags of the party (F1 on the tag column, :10287-10343), the
 * approval import (IsuNo "A" help :16224, Enter :16576-16900, AprTag :9902-10097), the quotation import ("Q",
 * BtnQtion_Click :17432-17960) and the party/item touch master behind F1 on Touch, West % and Lbr Rate
 * (:10345-10382). An issued line carries its source in RATE_CUT_ISU.ISU_NO / ISU_YRCD / ISU_DBCD / ISU_SRNO (grid
 * cols 42/80/81/82, :13138); the save marks that source used (:13341-13346) and the delete gives it back
 * (:13571-13577).
 */

export class WholesaleLinkValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WholesaleLinkValidationError';
  }
}

type ErrorType = new (message: string) => Error;
type Row = Record<string, any>;
type Scope = VoucherScope;
export interface WholesaleLinkKey {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
}
interface LinkedLine {
  tagNo?: unknown;
  vchSrno?: unknown;
  itCode?: unknown;
  isuRef?: { yrcd?: unknown; dbcd?: unknown; no?: unknown; srno?: unknown };
}

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;
const tagged = (value: unknown): boolean => !!text(value) && text(value).toUpperCase() !== 'N';
const scopeOf = (key: WholesaleLinkKey) => ({ coCode: key.CO_CODE, lcCode: key.LC_CODE });
const keyParams = (tenantId: string, key: WholesaleLinkKey) => [
  tenantId,
  key.CO_CODE,
  key.LC_CODE,
  key.CO_YEAR,
  key.CO_BOOK,
  key.VCH_NO,
];
/**
 * Which statements a workflow writes into its sources (B129). TR_WH_SALE writes the Wh Sales ones on save (:13341-13346)
 * and on delete (:13571-13577), for the Wh Sales bill and for the Rate Cut menu, which opens the same form
 * (MDI_FORM.cs:8113-8116). TR_TOUR_SALE has statements of its own (:11242-11249, :11381-11390): the employee-issue
 * lines (`APR_DETL` of BOOK_NAME 'EMP ISU') and `BAR_DETL.EMP_ISU` where the Wh Sales form writes the approval lines and
 * `BAR_DETL.APR_ISU`; it never touches an Approval Issue line. A quotation document and a bullion sale move nothing.
 * WP-T4 (#360) ran the Wh Sales statements for every book but the bullion sale, so a Tour Sale billed an approval and
 * its delete marked its tags out on approval (B129).
 */
export type SaleLinkKind = 'wholesale' | 'tour';
export const saleLinkKind = (bookGuard: string | undefined): SaleLinkKind | undefined =>
  bookGuard === 'tour-sale'
    ? 'tour'
    : bookGuard === 'wholesale-sale' || bookGuard === 'rate-cut'
      ? 'wholesale'
      : undefined;

/**
 * The two books TR_WH_SALE names by number: the Approval Issue book its save bills and its delete reopens
 * (`APR_DETL.CO_BOOK = '018'`, :13343, :13573; the IsuNo help itself lists every `MAIN_BOOK = 'APR ISU'` book, :16224)
 * and the Wh Quotation book its "Q" help lists (`CO_BOOK = '434'`, :17440). A web company numbers its own books
 * (`seedCompany.ts`: TUR, WHQ), so the book is resolved in `BOOK_DATA`, as the Gold / Silver URD book is for the
 * desktop's 043 / 044 (purchase/urdBook.ts): the desktop's own number when the company has that book of the class, else
 * the company's first book of the class (the oldest row). A second book of the class is not this one: its approval
 * lines are not billed, its quotations are not listed or taken. Desktop-adaptations.md, "Wh Sales approval and
 * quotation books". '' when the company has no book of the class.
 */
export type StandardBook = 'approval-issue' | 'wh-quotation';
const STANDARD_BOOKS: Record<StandardBook, { desktopNo: string; mainBook: string }> = {
  'approval-issue': { desktopNo: '018', mainBook: 'APR ISU' },
  'wh-quotation': { desktopNo: '434', mainBook: 'WH QUOT' },
};
export async function resolveStandardBookTx(
  tx: any,
  tenantId: string,
  scope: { coCode: string; lcCode: string },
  which: StandardBook,
): Promise<string> {
  const { desktopNo, mainBook } = STANDARD_BOOKS[which];
  const [row]: Row[] = await tx.$queryRawUnsafe(
    `SELECT btrim("CO_BOOK") AS book FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND upper(btrim(coalesce("MAIN_BOOK",'')))=$4
      ORDER BY (btrim("CO_BOOK")=$5) DESC,row_id LIMIT 1`,
    tenantId,
    scope.coCode,
    scope.lcCode,
    mainBook,
    desktopNo,
  );
  return text(row?.book);
}

/** The voucher's own RATE_CUT_ISU rows, aliased `r`, for the UPDATE ... FROM statements below. */
const OWN_LINES = `r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4
  AND r."CO_BOOK"=$5 AND r."VCH_NO"=$6`;
/**
 * SL_ORD_DETL joined to an issued line's source: the desktop's join (TR_WH_SALE.cs:13341) plus the bill's location,
 * which it leaves out: orders are numbered per location, so a same-number order of another location was flagged too.
 * The order help lists the bill's own location only (:10295). Desktop-adaptations.md, "Wh Sales order link location".
 */
const ORDER_JOIN = `o.tenant_id=r.tenant_id AND o."CO_CODE"=r."CO_CODE" AND o."LC_CODE"=r."LC_CODE"
  AND o."VCH_NO"=r."ISU_NO" AND o."CO_YEAR"=r."ISU_YRCD" AND o."CO_BOOK"=r."ISU_DBCD"
  AND o."OLD_SRNO"=r."ISU_SRNO"`;
/** An APR_DETL line aliased `p`, as an issued line's source names it: year, book, number and line. */
const SOURCE_LINE = `p.tenant_id=r.tenant_id AND p."CO_CODE"=r."CO_CODE" AND p."LC_CODE"=r."LC_CODE"
  AND p."CO_YEAR"=r."ISU_YRCD" AND p."CO_BOOK"=r."ISU_DBCD" AND p."VCH_NO"=r."ISU_NO"
  AND p."OLD_SRNO"=r."ISU_SRNO"`;
/** The Approval Issue line of TR_WH_SALE.cs:13343, in the one Approval Issue book (`$7`, resolveStandardBookTx). */
const APPROVAL_JOIN = `${SOURCE_LINE} AND p."CO_BOOK"=$7`;
/** The employee-issue line of TR_TOUR_SALE.cs:11244: `APR_DETL.BOOK_NAME = 'EMP ISU'`. */
const EMPLOYEE_JOIN = `${SOURCE_LINE} AND p."BOOK_NAME"='EMP ISU'`;
const TAG_JOIN = `b.tenant_id=r.tenant_id AND b."CO_CODE"=r."CO_CODE" AND b."LC_CODE"=r."LC_CODE"
  AND b."TAG_NO"=r."TAG_NO" AND b."VCH_SRNO"=r."VCH_SRNO"`;
/** `ORNA_REC_DATE` is text, written as a calendar day like the Tour approval writer's (tour/approvalRows.ts). */
const DAY = (column: string) => `to_char(${column},'YYYY-MM-DD')`;

/**
 * After the lines are written, the order line a tag was reserved for is delivered (`SL_ORD_DETL.TAG_SALE = 'Y'`, both
 * forms). Wh Sales (TR_WH_SALE.cs:13341-13346): the approval line it came from is billed (`APR_DETL.ISU_REC = 'Y'`) and
 * every sold tag is no longer out on approval (`BAR_DETL.APR_ISU = 'N'`). Tour Sales (TR_TOUR_SALE.cs:11242-11248): the
 * employee-issue line is billed (`ISU_REC` and `EMP_SALE` 'Y') and takes the sale as its reference (`ISU_NO`,
 * `ISU_YRCD`, `ISU_DBCD` of the sale, `ISU_SRNO` its line, `ISU_AC_CODE` its party, `ORNA_REC_DATE` its date), and the
 * tag is no longer with the employee (`BAR_DETL.EMP_ISU = 'N'`).
 */
export async function consumeWholesaleLinksTx(
  tx: any,
  tenantId: string,
  key: WholesaleLinkKey,
  kind: SaleLinkKind | undefined,
): Promise<void> {
  if (!kind) return;
  const params = keyParams(tenantId, key);
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_SALE"='Y' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${ORDER_JOIN}`,
    ...params,
  );
  if (kind === 'tour') {
    await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" p SET "ISU_REC"='Y',"EMP_SALE"='Y',"ISU_NO"=r."VCH_NO",
              "ISU_YRCD"=r."CO_YEAR","ISU_DBCD"=r."CO_BOOK","ISU_SRNO"=r."OLD_SRNO","ISU_AC_CODE"=r."AC_CODE",
              "ORNA_REC_DATE"=${DAY('r."VCH_DATE"')}
         FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${EMPLOYEE_JOIN}`,
      ...params,
    );
    await tx.$executeRawUnsafe(
      `UPDATE "BAR_DETL" b SET "EMP_ISU"='N' FROM "RATE_CUT_ISU" r
        WHERE ${OWN_LINES} AND ${TAG_JOIN}
          AND EXISTS (SELECT 1 FROM "APR_DETL" p WHERE ${EMPLOYEE_JOIN})`,
      ...params,
    );
    return;
  }
  const approvalBook = await resolveStandardBookTx(tx, tenantId, scopeOf(key), 'approval-issue');
  if (approvalBook)
    await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" p SET "ISU_REC"='Y' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${APPROVAL_JOIN}`,
      ...params,
      approvalBook,
    );
  await tx.$executeRawUnsafe(
    `UPDATE "BAR_DETL" b SET "APR_ISU"='N' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${TAG_JOIN}`,
    ...params,
  );
}

/**
 * Before the lines go, on a delete (`mode` 'delete', TR_WH_SALE.cs:13571-13577, TR_TOUR_SALE.cs:11381-11389) and on the
 * edit that rebuilds them: the order line is undelivered and the source line is open again. Wh Sales marks the
 * voucher's tags out on approval (`APR_ISU = 'Y'`) and, on a delete, with no transfer (`APP_TRFR = 'N'`) — for every tag
 * of the voucher, as the desktop writes it and as the Sales Invoice delete already does (sales.ts, TR_SALE.cs:16326-16330).
 * Tour Sales clears the employee-issue line's reference (blank, 0, `ORNA_REC_DATE` its own `VCH_DATE`), puts the tag
 * back with the employee (`EMP_ISU = 'Y'`) and, on a delete, sets `APP_TRFR = 'N'` on every tag. The desktop's edit runs
 * the save statements only (:12935-13345), so an edit leaves `APP_TRFR` alone and an unchanged save changes nothing; a
 * line the edit removes is given back as a row delete does (:8519-8527), which is why `kept`, the lines the edit keeps,
 * is not flagged back to the employee: the tag would not be free to issue again (`EMP_ISU <> 'Y'`).
 * `EMP_ISU` is written for the tags whose line names an employee-issue line only: the desktop form also sells tags
 * straight from stock (:8754, :8758) and would flag them 'Y' on a delete, which hides a stock tag from every stock list
 * (`EMP_ISU <> 'Y'`). Desktop-adaptations.md, "Tour Sales employee issue".
 */
export async function releaseWholesaleLinksTx(
  tx: any,
  tenantId: string,
  key: WholesaleLinkKey,
  kind: SaleLinkKind | undefined,
  mode: 'edit' | 'delete' = 'delete',
  kept: LinkedLine[] = [],
): Promise<void> {
  if (!kind) return;
  const params = keyParams(tenantId, key);
  const transfer = mode === 'delete' ? `,"APP_TRFR"='N'` : '';
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_SALE"='N' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${ORDER_JOIN}`,
    ...params,
  );
  if (kind === 'tour') {
    await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" p SET "ISU_REC"='N',"EMP_SALE"='N',"ISU_NO"='',"ISU_YRCD"='',"ISU_DBCD"='',"ISU_SRNO"=0,
              "ISU_AC_CODE"='',"ORNA_REC_DATE"=${DAY('p."VCH_DATE"')}
         FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${EMPLOYEE_JOIN}`,
      ...params,
    );
    await tx.$executeRawUnsafe(
      `UPDATE "BAR_DETL" b SET "EMP_ISU"='Y' FROM "RATE_CUT_ISU" r
        WHERE ${OWN_LINES} AND ${TAG_JOIN}
          AND EXISTS (SELECT 1 FROM "APR_DETL" p WHERE ${EMPLOYEE_JOIN})
          AND NOT (r."TAG_NO" = ANY($7::text[]))`,
      ...params,
      kept.map((line) => text(line.tagNo)).filter(Boolean),
    );
    if (transfer)
      await tx.$executeRawUnsafe(
        `UPDATE "BAR_DETL" b SET "APP_TRFR"='N' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${TAG_JOIN}`,
        ...params,
      );
    return;
  }
  const approvalBook = await resolveStandardBookTx(tx, tenantId, scopeOf(key), 'approval-issue');
  if (approvalBook)
    await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" p SET "ISU_REC"='N' FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${APPROVAL_JOIN}`,
      ...params,
      approvalBook,
    );
  await tx.$executeRawUnsafe(
    `UPDATE "BAR_DETL" b SET "APR_ISU"='Y'${transfer} FROM "RATE_CUT_ISU" r WHERE ${OWN_LINES} AND ${TAG_JOIN}`,
    ...params,
  );
}

/**
 * The tags an issued line brings from an approval (cols 42/80/81/82 naming an APR ISU line): such a tag is already out
 * of stock on the approval's own movement, so it is not issued from live stock again; its exact BAR_DETL instance is
 * locked and reused, as the Sales Invoice does for its approval import (approvalSaleReferences.ts). The source line
 * must still be open and belong to the bill's party, or two bills could take the same approved piece.
 */
export async function lockWholesaleApprovalTagsTx(
  tx: any,
  tenantId: string,
  key: WholesaleLinkKey,
  partyAc: string,
  lines: LinkedLine[],
  ErrorType: ErrorType,
): Promise<Map<number, ResolvedTagIdentity>> {
  const out = new Map<number, ResolvedTagIdentity>();
  for (const [index, line] of lines.entries()) {
    const ref = line.isuRef ?? {};
    const book = text(ref.dbcd);
    if (!book || !text(ref.no) || !tagged(line.tagNo)) continue;
    const [approvalBook]: Row[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
          AND upper(btrim("MAIN_BOOK"))='APR ISU' LIMIT 1`,
      tenantId,
      key.CO_CODE,
      key.LC_CODE,
      book,
    );
    if (!approvalBook) continue;
    const where = `${text(ref.yrcd)}/${book}/${text(ref.no)}/${num(ref.srno)}`;
    const sources: Row[] = await tx.$queryRawUnsafe(
      `SELECT row_id,"AC_CODE","TAG_NO","VCH_SRNO","IT_CODE" FROM "APR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5
          AND "VCH_NO"=$6 AND "OLD_SRNO"::numeric=$7::numeric AND coalesce("ISU_REC",'N')='N'
        ORDER BY row_id FOR UPDATE`,
      tenantId,
      key.CO_CODE,
      key.LC_CODE,
      text(ref.yrcd),
      book,
      text(ref.no),
      num(ref.srno),
    );
    if (sources.length !== 1)
      throw new ErrorType(`approval line ${where} on line ${index + 1} is not open`);
    const source = sources[0]!;
    if (text(source.AC_CODE) !== text(partyAc))
      throw new ErrorType(`approval line ${where} belongs to another party`);
    if (text(source.TAG_NO) !== text(line.tagNo))
      throw new ErrorType(`approval line ${where} does not hold tag ${text(line.tagNo)}`);
    const bars: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
          AND coalesce("VCH_SRNO",0)::numeric=$5::numeric AND coalesce("IT_CODE"::text,'')=$6
        ORDER BY row_id LIMIT 1 FOR UPDATE`,
      tenantId,
      key.CO_CODE,
      key.LC_CODE,
      text(source.TAG_NO),
      num(source.VCH_SRNO),
      text(source.IT_CODE),
    );
    if (!bars.length) throw new ErrorType(`approval tag ${text(source.TAG_NO)} is not on file`);
    out.set(index, {
      CO_CODE: key.CO_CODE,
      LC_CODE: key.LC_CODE,
      TAG_NO: text(source.TAG_NO),
      VCH_SRNO: num(source.VCH_SRNO),
      IT_CODE: text(source.IT_CODE),
      source: 'BAR_DETL',
      stock: bars[0]!,
    });
  }
  return out;
}

/**
 * The quotation a new bill was imported from goes once the bill is saved (TR_WH_SALE.cs:13360-13365: its
 * RATE_CUT_DATA, RATE_CUT_ISU and SL_IDTL rows). The web removes its RATE_CUT_REC rows too, which the desktop
 * leaves behind with no header. Only a quotation of the company's Wh Quotation book (the one the "Q" help lists,
 * `resolveStandardBookTx`) of the session's company, location and year is touched.
 */
export async function consumeWholesaleQuotationTx(
  tx: any,
  tenantId: string,
  key: WholesaleLinkKey,
  ref: { coBook?: unknown; vchNo?: unknown },
  ErrorType: ErrorType,
): Promise<void> {
  const book = text(ref.coBook);
  let voucherNo: string;
  try {
    voucherNo = formatVoucherNo(text(ref.vchNo));
  } catch {
    throw new ErrorType(`invalid quotation voucher number: ${text(ref.vchNo)}`);
  }
  await assertQuotationBookTx(tx, tenantId, scopeOf(key), book, ErrorType);
  for (const table of ['RATE_CUT_DATA', 'RATE_CUT_ISU', 'RATE_CUT_REC', 'SL_IDTL'])
    await tx.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      tenantId,
      key.CO_CODE,
      key.LC_CODE,
      key.CO_YEAR,
      book,
      voucherNo,
    );
}

/** The book of a quotation the "Q" help offers: the company's Wh Quotation book, no other book and no other class. */
async function assertQuotationBookTx(
  tx: any,
  tenantId: string,
  scope: { coCode: string; lcCode: string },
  book: string,
  ErrorType: ErrorType,
): Promise<void> {
  const [ofClass]: Row[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND upper(btrim("MAIN_BOOK"))='WH QUOT' LIMIT 1`,
    tenantId,
    scope.coCode,
    scope.lcCode,
    book,
  );
  if (!ofClass) throw new ErrorType(`book ${book} is not a Wh Quotation book`);
  if ((await resolveStandardBookTx(tx, tenantId, scope, 'wh-quotation')) !== book)
    throw new ErrorType(`book ${book} is not the Wh Quotation book of this company`);
}

/** The import route's early refusal of a quotation outside that book (the save would refuse it after the keying). */
export async function assertWholesaleQuotationBook(
  prisma: any,
  scope: Scope,
  book: string,
  ErrorType: ErrorType = WholesaleLinkValidationError,
): Promise<void> {
  await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    assertQuotationBookTx(tx, scope.tenantId, scope, text(book), ErrorType),
  );
}

// ---- helps ------------------------------------------------------------------------------------

/** One row of the tag-column F1 with no IsuNo (TR_WH_SALE.cs:10295 columns). */
export interface WholesaleOrderTag {
  ordNo: string;
  partyName: string;
  tagNo: string;
  designNo: string;
  itName: string;
  itCode: string;
  grossWt: number;
  netWt: number;
  mrp: number;
  vchSrno: number;
  ordYear: string;
  ordBook: string;
  ordSrNo: number;
}

/**
 * TR_WH_SALE.cs:10295: the tags reserved for an order of this party (`BAR_DETL.ORD_NO <> ''`, `ORD_AC` = the bill's
 * party) whose order line is not delivered (`SL_ORD_DETL.TAG_SALE = 'N'`), of the book's item type unless it is
 * blank ('A', :11834-11843), ordered by order and tag. One row per tag instance.
 */
export async function wholesaleOrderTagHelp(
  prisma: any,
  scope: Scope,
  acCode: string,
): Promise<WholesaleOrderTag[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [book]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "ITM_TYPE" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(scope.coBook),
    );
    const itemType = text(book?.ITM_TYPE).toUpperCase();
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT DISTINCT ON (a."ORD_NO",a."TAG_NO",coalesce(a."VCH_SRNO",0),coalesce(a."IT_CODE"::text,''))
              a."ORD_NO",a."TAG_NO",a."DESIGN_NO",a."IT_CODE",coalesce(a."ITM_GWT",0)::float8 gwt,
              coalesce(a."ITM_NWT",0)::float8 nwt,coalesce(a."ITM_MRP",0)::float8 mrp,
              coalesce(a."VCH_SRNO",0)::float8 vch_srno,a."ORD_YRCD",a."ORD_DBCD",
              coalesce(a."ORD_SRNO",0)::float8 ord_srno,
              (SELECT c."IT_NAME" FROM "ITEM_MAST" c WHERE c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE"
                  AND c."IT_CODE"=a."IT_CODE" LIMIT 1) it_name,
              (SELECT m."AC_NAME" FROM "AC_MAST" m WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE"
                  AND m."AC_CODE"=a."ORD_AC" ORDER BY (m."LC_CODE"=a."LC_CODE") DESC,m.row_id LIMIT 1) party
         FROM "BAR_DETL" a
         JOIN "SL_ORD_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
          AND b."CO_YEAR"=a."ORD_YRCD" AND b."CO_BOOK"=a."ORD_DBCD" AND b."VCH_NO"=a."ORD_NO"
          AND b."OLD_SRNO"=a."ORD_SRNO"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND coalesce(a."ORD_NO",'')<>''
          AND b."TAG_SALE"='N' AND a."ORD_AC"=$4
          AND ($5::text IN ('','A') OR b."IT_TYPE"=$5)
        ORDER BY a."ORD_NO",a."TAG_NO",coalesce(a."VCH_SRNO",0),coalesce(a."IT_CODE"::text,''),a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(acCode),
      itemType,
    );
    return rows.map((row) => ({
      ordNo: text(row.ORD_NO),
      partyName: text(row.party),
      tagNo: text(row.TAG_NO),
      designNo: text(row.DESIGN_NO),
      itName: text(row.it_name),
      itCode: text(row.IT_CODE),
      grossWt: num(row.gwt),
      netWt: num(row.nwt),
      mrp: num(row.mrp),
      vchSrno: num(row.vch_srno),
      ordYear: text(row.ORD_YRCD),
      ordBook: text(row.ORD_DBCD),
      ordSrNo: num(row.ord_srno),
    }));
  });
}

/** One open approval of the IsuNo help: VchNoL, VchDateL, PartyNameL, TagQtyM, YearL, BookL (TR_WH_SALE.cs:16224). */
export interface WholesaleApprovalHelpRow {
  vchNo: string;
  vchDate: string;
  partyName: string;
  tagQty: number;
  year: string;
  book: string;
}

/** btnIsuNo_Click (TR_WH_SALE.cs:16224): APR ISU vouchers of the location with an open line, by date and number. */
export async function wholesaleApprovalHelp(
  prisma: any,
  scope: Scope,
): Promise<WholesaleApprovalHelpRow[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" vch_no,a."VCH_DATE" vch_date,a."CO_YEAR" co_year,a."CO_BOOK" co_book,
              (SELECT c."AC_NAME" FROM "AC_MAST" c WHERE c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE"
                  AND c."AC_CODE"=a."AC_CODE" ORDER BY (c."LC_CODE"=a."LC_CODE") DESC,c.row_id LIMIT 1) party,
              count(*)::int tag_qty
         FROM "APR_DETL" a
         JOIN "BOOK_DATA" d ON d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE"
          AND d."LC_CODE"=a."LC_CODE" AND d."CO_BOOK"=a."CO_BOOK"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
          AND upper(btrim(d."MAIN_BOOK"))='APR ISU' AND a."ISU_REC"='N'
        GROUP BY a.tenant_id,a."CO_CODE",a."LC_CODE",a."VCH_NO",a."VCH_DATE",a."AC_CODE",a."CO_YEAR",a."CO_BOOK"
        ORDER BY a."VCH_DATE",a."VCH_NO",a."CO_YEAR",a."CO_BOOK"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    return rows.map((row) => ({
      vchNo: text(row.vch_no),
      vchDate: toIsoDate(row.vch_date),
      partyName: text(row.party),
      tagQty: num(row.tag_qty),
      year: text(row.co_year),
      book: text(row.co_book),
    }));
  });
}

/** The open lines of one approval, as tag rows the Wh Sales grid takes (BAR_DETL column names), plus the source. */
export interface WholesaleApprovalImport {
  found: boolean;
  acCode: string;
  acName: string;
  issueNo: string;
  issueYear: string;
  issueBook: string;
  lines: Row[];
}

/**
 * tIsuNo_KeyDown (TR_WH_SALE.cs:16576-16900) and AprTag (:9940-10097): the approval's open lines (ISU_REC = 'N') and
 * its party. Each line brings the tag ('' for 'N'), item, counter, design, size, HUID, weights, touch, wastage, stored
 * fine, rate, labour, other amount, MRP, rate type, karigar figures, item type and product, its instance (VCH_SRNO)
 * and its source (cols 42/80/81/82 = VCH_NO, CO_YEAR, CO_BOOK, OLD_SRNO), its ghat weight (ITM_GHT_WT, cols 19/73,
 * :16785-16789), its col 62 (`oldSrNo`, the approval line's OLD_SRNO, :16702) and its APR_IDTL rows (`details`, :16904,
 * :16943-17055). `found: false` is the desktop's empty branch, which reopens the help (:16584-16591).
 */
export async function wholesaleApprovalImport(
  prisma: any,
  scope: Scope,
  query: { year: string; book: string; vchNo: string },
): Promise<WholesaleApprovalImport> {
  let voucherNo: string;
  try {
    voucherNo = formatVoucherNo(query.vchNo);
  } catch {
    throw new WholesaleLinkValidationError(`invalid approval voucher number: ${text(query.vchNo)}`);
  }
  const year = text(query.year);
  const book = text(query.book);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a.*,(SELECT i."IT_NAME" FROM "ITEM_MAST" i WHERE i.tenant_id=a.tenant_id
                     AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE" LIMIT 1) it_name
         FROM "APR_DETL" a
         JOIN "BOOK_DATA" d ON d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE"
          AND d."LC_CODE"=a."LC_CODE" AND d."CO_BOOK"=a."CO_BOOK"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4
          AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6 AND a."ISU_REC"='N'
          AND upper(btrim(d."MAIN_BOOK"))='APR ISU'
        ORDER BY a."SR_NO",a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      year,
      book,
      voucherNo,
    );
    const base = { issueNo: voucherNo, issueYear: year, issueBook: book };
    if (!rows.length) return { found: false, acCode: '', acName: '', ...base, lines: [] };
    const acCode = text(rows[0]!.AC_CODE);
    const [party]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
        ORDER BY ("LC_CODE"=$4) DESC,row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      acCode,
      scope.lcCode,
    );
    // :16904: each line's APR_IDTL rows (SR_NO = the line's OLD_SRNO, by SR_NO, ISR_NO) go into DtIdtl.
    const stones: Row[] = await tx.$queryRawUnsafe(
      `SELECT a.*,(SELECT i."IT_NAME" FROM "ITEM_MAST" i WHERE i.tenant_id=a.tenant_id
                     AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE" LIMIT 1) it_name
         FROM "APR_IDTL" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
          AND a."VCH_NO"=$6
        ORDER BY a."SR_NO",a."ISR_NO",a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      year,
      book,
      voucherNo,
    );
    // B146: the column setup the grid opens with (MSG_CLEAR, COL_MAST BOOK_NAME 'WH_ISU', NextDm :8228-8245).
    const hidden = await walkedHiddenCellsTx(tx, scope.tenantId, scope.coCode);
    const lines = rows.map((row) => ({
      TAG_NO: tagged(row.TAG_NO) ? text(row.TAG_NO) : '',
      VCH_SRNO: num(row.VCH_SRNO),
      IT_CODE: text(row.IT_CODE),
      IT_NAME: text(row.it_name),
      TBL_CODE: text(row.TBL_CODE),
      DESIGN_NO: text(row.DESIGN_NO),
      ITM_SIZE: text(row.ITM_SIZE),
      HM_ID: text(row.HM_ID),
      ITM_PCS: num(row.ITM_PCS),
      ITM_GWT: num(row.ITM_GWT),
      ITM_OTH_WT: num(row.ITM_OTH_WT),
      ITM_NWT: num(row.ITM_NWT),
      ITM_GHT_WT: num(row.ITM_GHT_WT),
      // Col 47 KrNwt (:16864), saved as KR_NET_WT (:13128).
      KR_NET_WT: num(row.KR_NET_WT),
      /**
       * B146: col 11 BagWt (:16757, "0.000"), col 33 Lbr% (:16836, "0.00"), col 50 KrTouch (:16868, "0.00"), col 51
       * KrWst% (:16872, "0.00") and col 52 KrFine (:16876, "0.000"), saved from those cells (:13095, :13111,
       * :13129-13131). A hidden BagWt or Lbr% comes back blank (null): see `walkedHiddenCellsTx`.
       */
      BAG_WT: hidden.has('BAGWT') ? null : round(num(row.BAG_WT), 3),
      LBR_PRC: hidden.has('LBR%') ? null : round(num(row.LBR_PRC), 2),
      KR_TOUCH: round(num(row.KR_TOUCH), 2),
      KR_WEST_PRC: round(num(row.KR_WEST_PRC), 2),
      KR_FINE: round(num(row.KR_FINE), 3),
      ITM_TOUCH: num(row.ITM_TOUCH),
      ITM_WEST_PRC: num(row.ITM_WEST_PRC),
      ITM_FINE: num(row.ITM_FINE),
      ITM_RATE: num(row.ITM_RATE),
      LBR_TYPE: text(row.LBR_TYPE),
      LBR_RATE: num(row.LBR_RATE),
      LBR_AMT: num(row.LBR_AMT),
      OTH_AMT: num(row.OTH_AMT),
      ITM_MRP: num(row.ITM_MRP),
      RATE_TYPE: text(row.RATE_TYPE),
      KR_NAME: text(row.KR_NAME),
      PR_CODE: text(row.PR_CODE),
      IT_TYPE: text(row.IT_TYPE),
      isuNo: voucherNo,
      isuYear: text(row.CO_YEAR),
      isuBook: text(row.CO_BOOK),
      isuSrNo: num(row.OLD_SRNO),
      // Col 62 is the approval line's OLD_SRNO (:16702), so the bill's SL_IDTL rows hang off it (:13199-13205).
      oldSrNo: num(row.OLD_SRNO),
      details: stones.filter((stone) => num(stone.SR_NO) === num(row.OLD_SRNO)).map(approvalDetail),
    }));
    return { found: true, acCode, acName: text(party?.AC_NAME), ...base, lines };
  });
}

/**
 * B146: which of the import's walked cells the company hides. MSG_CLEAR gives every WH_ISU column whose COL_MAST row
 * says `YES_NO = 'N'` width 0 (NextDm TR_WH_SALE.cs:8228-8245; the installer template hides BagWt and Lbr%,
 * fixtures/desktop-template/COL_MAST.json, copied to every company by `seedDesktopColumnSetup`). A zero-width cell does
 * not keep its value once the row is walked: Enter moves one column on (:11358-11360) and `MSG_EnterCell` blanks every
 * zero-width cell it lands on except cols 5, 6 and 9 (:8423-8449, main :8423-8449). Col 11 BagWt lies between cols 10
 * and 12 and col 33 Lbr% between ItAmt (32) and OthAmt (37), so both are walked, as the labour cells are (B248); cols
 * 47 and 50-52 lie past NetAmt (41), where Enter ends the row (:11301-11346), so they keep the approval's figures.
 */
async function walkedHiddenCellsTx(
  tx: any,
  tenantId: string,
  coCode: string,
): Promise<Set<string>> {
  const found: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT upper(btrim("COL_NAME")) AS name FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))='WH_ISU'
        AND upper(btrim(coalesce("YES_NO",'')))='N' AND upper(btrim("COL_NAME")) IN ('BAGWT','LBR%')`,
    tenantId,
    coCode,
  );
  return new Set(found.map((row) => text(row.name)));
}

/**
 * One APR_IDTL row as the Approval import puts it into DtIdtl (TR_WH_SALE.cs:16943-17055), in the shape of a stored
 * detail row (wholesaleDetailRows.ts `readStoredDetails`). The import copies the item, the stone fields, pieces,
 * weight "0.000", KR_WT "0.000" (cols 12 and 26), Con% "0.00", rate type, rate and the amounts "0.00", KrCon% "0.000",
 * ConWt "0.000" and the item type; it leaves PcsWt (col 11) and KrLs% (col 13) blank, so the bill stores 0 for them.
 */
function approvalDetail(stone: Row) {
  const f = (value: unknown, places: number) => round(num(value), places);
  return {
    isrNo: num(stone.ISR_NO),
    itCode: text(stone.IT_CODE),
    itemName: text(stone.it_name),
    dmCode: text(stone.DM_CODE),
    dmName: text(stone.DM_NAME),
    dmColor: text(stone.DM_COLOR),
    dmSize: text(stone.DM_SIZE),
    dmOrigin: text(stone.DM_ORIGIN),
    dmRemark: text(stone.DM_REMARK),
    dmSfNo: text(stone.DM_SFNO),
    pcs: num(stone.IT_PCS),
    pcsWt: 0,
    krLessPrc: 0,
    grossWt: f(stone.IT_GWT, 3),
    tagWt: f(stone.KR_WT, 3),
    conPct: f(stone.IT_CON_PRC, 2),
    conWt: f(stone.IT_CON_WT, 3),
    krConPct: f(stone.KR_CON_PRC, 3),
    rateType: text(stone.IT_RATE_TYPE),
    rate: f(stone.IT_RATE, 2),
    itAmt: f(stone.IT_AMT, 2),
    discPct: f(stone.IT_DISC_PRC, 2),
    discAmt: f(stone.IT_DISC_AMT, 2),
    lbrRate: f(stone.IT_LBR_RATE, 2),
    lbrAmt: f(stone.IT_LBR_AMT, 2),
    netAmt: f(stone.IT_NET_AMT, 2),
    itType: text(stone.IT_TYPE),
  };
}

/** One quotation of the "Q" help (TR_WH_SALE.cs:17440 columns). */
export interface WholesaleQuotationHelpRow {
  vchNo: string;
  vchDate: string;
  book: string;
  partyName: string;
  vchDesc: string;
  totAmt: number;
  totFine: number;
}

/**
 * BtnQtion_Click (TR_WH_SALE.cs:17440): the quotations of the session's location and year, ordered by number. The
 * desktop reads `CO_BOOK = '434'`, the template's one Wh Quotation book. The web reads the company's: the desktop's
 * number when it has that book, else its first `MAIN_BOOK = 'WH QUOT'` book (`resolveStandardBookTx`). A Wh Sales or
 * Rate Cut voucher is never listed, nor importable, and neither is a second Wh Quotation book's.
 * desktop-adaptations.md, "Wh Sales approval and quotation books".
 */
export async function wholesaleQuotationHelp(
  prisma: any,
  scope: Scope,
): Promise<WholesaleQuotationHelpRow[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const book = await resolveStandardBookTx(tx, scope.tenantId, scope, 'wh-quotation');
    if (!book) return [];
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO",a."VCH_DATE",a."CO_BOOK",a."AC_NAME",a."VCH_DESC",
              coalesce(a."SL_NET_AMT",0)::float8 tot_amt,coalesce(a."TOT_FINE_DR",0)::float8 tot_fine
         FROM "RATE_CUT_DATA" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
        ORDER BY a."VCH_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(scope.coYear),
      book,
    );
    return rows.map((row) => ({
      vchNo: text(row.VCH_NO),
      vchDate: toIsoDate(row.VCH_DATE),
      book: text(row.CO_BOOK),
      partyName: text(row.AC_NAME),
      vchDesc: text(row.VCH_DESC),
      totAmt: num(row.tot_amt),
      totFine: num(row.tot_fine),
    }));
  });
}

/**
 * TR_WH_SALE.cs:17697-17706: a quotation tag that has been issued on approval since is not imported — the operator
 * returns it on Approval Rtn first. Returns the desktop's message for the first such tag, or '' when none is.
 */
export async function quotationApprovalIssuedTag(
  prisma: any,
  scope: Scope,
  quotationBook: string,
  vchNo: string,
): Promise<string> {
  const voucherNo = formatVoucherNo(vchNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [hit]: Row[] = await tx.$queryRawUnsafe(
      `SELECT r."TAG_NO" FROM "RATE_CUT_ISU" r
         JOIN "BAR_DETL" b ON ${TAG_JOIN} AND b."APR_ISU"='Y'
        WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4
          AND r."CO_BOOK"=$5 AND r."VCH_NO"=$6
        ORDER BY r."SR_NO" LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(scope.coYear),
      text(quotationBook),
      voucherNo,
    );
    return hit
      ? `This Tag Is Apr Isu After Sales Quatation Genrate Pleas Return Tag No First In Apr Return Tag No = ${text(hit.TAG_NO)} Then Try...`
      : '';
  });
}

/**
 * F1 on the issue grid's Touch, West % or Lbr Rate cell (TR_WH_SALE.cs:10345-10382): the typed value becomes the
 * party's default for the item in TOUCH_MAST. A new row takes the typed value in its own column and 0 in the others,
 * except that a West % row also takes the line's touch (:10353, :10364, :10375); an existing row changes only that
 * column (:10357, :10368, :10379). The desktop then says "Touch Update...".
 */
export async function saveWholesaleTouch(
  prisma: any,
  scope: Scope,
  input: { acCode?: unknown; itCode?: unknown; column?: unknown; value?: unknown; touch?: unknown },
): Promise<{ message: string }> {
  const acCode = text(input.acCode);
  const itCode = text(input.itCode);
  const column = text(input.column);
  const target = { touch: 'AC_TOUCH', west: 'AC_WEST', labour: 'AC_LBR_RATE' }[column];
  if (!target) throw new WholesaleLinkValidationError('column must be touch, west or labour');
  if (!acCode) throw new WholesaleLinkValidationError('the touch master needs the bill party');
  if (!itCode) throw new WholesaleLinkValidationError('the touch master needs the line item');
  // Conversion.Val of the cell: text that is not a number counts as 0.
  const value = num(input.value);
  const fresh = {
    AC_TOUCH: column === 'touch' ? value : column === 'west' ? num(input.touch) : 0,
    AC_WEST: column === 'west' ? value : 0,
    AC_LBR_RATE: column === 'labour' ? value : 0,
  };
  await withTxBudget(prisma, scope.tenantId, 'voucher', (tx: any) =>
    tx.$executeRawUnsafe(
      `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_TOUCH","AC_WEST","AC_LBR_RATE")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE")
       DO UPDATE SET "${target}"=excluded."${target}"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      acCode.slice(0, 8),
      itCode.slice(0, 5),
      fresh.AC_TOUCH,
      fresh.AC_WEST,
      fresh.AC_LBR_RATE,
    ),
  );
  return { message: 'Touch Update...' };
}
