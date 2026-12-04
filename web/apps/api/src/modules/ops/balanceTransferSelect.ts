import { round } from '@datacare/core';
import { dataTypeSql } from '../reports/reportDataType.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { BalanceTransferScope } from './balanceTransfer.js';

/**
 * Balance TrFr: which tags, orders, approval lines and bills the desktop carries (read-only). In the one-database web these
 * stay open in the next year without a copy: tags, orders and approval lines by Q1/Q8 (decided 2026-11-22 by the
 * architect, owner may override), bills still owed because the reader the desktop's copy feeds reads every year (G207),
 * bills whose ornament is not yet issued because they keep their year and flag and a copy of SL_DATA would count each sale
 * twice (G208), lots because the lot helps read every year (G209) (desktop-adaptations.md "Balance TrFr: open items in one
 * database"). So the Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu and Item Lot Trfr buttons run these
 * selections and report the counts (confirmImplicitCarry). Each reads the closed year (with, where the desktop's
 * closed-year database holds them, the rows carried into it) and writes nothing (the desktop's approval selection first
 * rewrites APR_DETL.ISU_REC and BAR_DETL.APR_ISU in the closed year, BtmSchm.cs:4123-4128; here that is computed).
 */

export interface SelectionScope extends BalanceTransferScope {
  /** Closing date of the year being closed, ISO. */
  clDate: string;
}

const lcOf = (s: BalanceTransferScope) => s.lcCode ?? '01';

export interface TagInStock {
  itCode: string;
  tagNo: string;
  vchSrNo: number;
}

/**
 * Tags in stock at the closing date (BtmSchm.cs:2362): MAIN_STOCK joined to its BAR_DETL instance (company, location,
 * tag, VCH_SRNO, item), year being closed, TAG_NO not 'N', VCH_DATE up to the closing date, kept when
 * Σ(+VCH_SRNO for '+', −VCH_SRNO otherwise) > 0, ordered by item type, item and tag.
 */
export function tagsInStock(prisma: any, scope: SelectionScope): Promise<TagInStock[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE" it, a."TAG_NO" tag, c."VCH_SRNO"::float srno
         FROM "MAIN_STOCK" a
         JOIN LATERAL (SELECT x."VCH_SRNO" FROM "BAR_DETL" x
                        WHERE x."CO_CODE"=a."CO_CODE" AND x."LC_CODE"=a."LC_CODE" AND x."TAG_NO"=a."TAG_NO"
                          AND x."VCH_SRNO"=a."VCH_SRNO" AND x."IT_CODE"=a."IT_CODE" LIMIT 1) c ON true
         LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR"=$3 AND a."TAG_NO" <> 'N'
          AND a."VCH_DATE" <= $4::date
        GROUP BY b."IT_TYPE", a."IT_CODE", a."TAG_NO", c."VCH_SRNO"
       HAVING sum(CASE WHEN a."ITM_SIGN"='+' THEN a."VCH_SRNO" ELSE -a."VCH_SRNO" END) > 0
        ORDER BY b."IT_TYPE", a."IT_CODE", a."TAG_NO"`,
      scope.coCode,
      lcOf(scope),
      scope.coYear,
      scope.clDate,
    );
    return rows.map((r) => ({
      itCode: String(r.it),
      tagNo: String(r.tag),
      vchSrNo: Number(r.srno),
    }));
  });
}

export interface OpenOrder {
  coYear: string;
  coBook: string;
  vchNo: string;
  acCode: string;
  advAmt: number;
  adjAmount: number;
  adjGold: number;
  adjSilver: number;
}

/**
 * Open sales orders at the closing date (BtmSchm.cs:3024): SL_ORD_DATA left-joined to its SL_ORD_ADJ rows (ORD_LC,
 * ORD_YRCD, ORD_DBCD, ORD_NO), order date up to the closing date, kept when the '+' rows less the others, money + gold
 * + silver, is above 0 (an order with no adjustment row sums to NULL and is not kept); ordered by date and number.
 */
export function openOrders(prisma: any, scope: SelectionScope): Promise<OpenOrder[]> {
  const signed = (c: string) => `sum(CASE WHEN b."ORD_SIGN"='+' THEN b."${c}" ELSE -b."${c}" END)`;
  const adj = (c: string) =>
    `coalesce(sum(CASE WHEN b."ORD_SIGN"='-' THEN b."${c}" ELSE 0 END),0)::float`;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."CO_YEAR" yr, a."CO_BOOK" book, a."VCH_NO" no, a."AC_CODE" ac, coalesce(a."ADV_AMT",0)::float adv,
              ${adj('ORD_AMT')} amt, ${adj('ORD_GOLD')} gold, ${adj('ORD_SILVER')} silver
         FROM "SL_ORD_DATA" a
         LEFT JOIN "SL_ORD_ADJ" b ON b."CO_CODE"=a."CO_CODE" AND b."ORD_LC"=a."LC_CODE" AND b."ORD_YRCD"=a."CO_YEAR"
                                 AND b."ORD_DBCD"=a."CO_BOOK" AND b."ORD_NO"=a."VCH_NO"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."VCH_DATE" <= $3::date
        GROUP BY a."AC_CODE", a."VCH_DATE", a."VCH_NO", a."ADV_AMT", a."CO_YEAR", a."CO_BOOK", a."HD_VCH_NO"
       HAVING ${signed('ORD_AMT')} + ${signed('ORD_GOLD')} + ${signed('ORD_SILVER')} > 0
        ORDER BY a."VCH_DATE", a."VCH_NO"`,
      scope.coCode,
      lcOf(scope),
      scope.clDate,
    );
    return rows.map((r) => ({
      coYear: String(r.yr),
      coBook: String(r.book),
      vchNo: String(r.no),
      acCode: String(r.ac ?? ''),
      advAmt: Number(r.adv),
      adjAmount: Number(r.amt),
      adjGold: Number(r.gold),
      adjSilver: Number(r.silver),
    }));
  });
}

export interface OpenApprovalLine {
  coYear: string;
  coBook: string;
  vchNo: string;
  srNo: number;
  tagNo: string;
}

/**
 * Approval issue lines still out at the closing date (BtmSchm.cs:4123-4125 and :4142; the desktop's database holds only
 * the closed year, so the web bounds issues and their closing lines by the closing date and the year): lines of a book whose MAIN_BOOK is 'APR ISU' that no
 * APR RTN line (APR_DETL), SALES line (SL_DETL) or WH SALES / RATE CUT issue (RATE_CUT_ISU) names through
 * ISU_YRCD / ISU_DBCD / ISU_NO / ISU_SRNO = the line's CO_YEAR / CO_BOOK / VCH_NO / OLD_SRNO. ISU_REC is computed, not
 * written to the closed year.
 */
export function openApprovalLines(prisma: any, scope: SelectionScope): Promise<OpenApprovalLine[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const closer = (table: string, alias: string, books: string) =>
      `SELECT 1 FROM "${table}" ${alias} WHERE ${alias}."CO_CODE"=a."CO_CODE" AND ${alias}."LC_CODE"=a."LC_CODE"
          AND ${alias}."BOOK_NAME" IN (${books}) AND coalesce(${alias}."ISU_NO",'') <> ''
          AND ${alias}."ISU_YRCD"=a."CO_YEAR" AND ${alias}."ISU_DBCD"=a."CO_BOOK" AND ${alias}."ISU_NO"=a."VCH_NO"
          AND ${alias}."ISU_SRNO"::numeric = NULLIF(a."OLD_SRNO"::text,'')::numeric
          AND ${alias}."VCH_DATE" <= $3::date`;
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."CO_YEAR" yr, a."CO_BOOK" book, a."VCH_NO" no, a."SR_NO"::float sr, coalesce(a."TAG_NO",'') tag
         FROM "APR_DETL" a
         JOIN "BOOK_DATA" k ON k."CO_CODE"=a."CO_CODE" AND k."LC_CODE"=a."LC_CODE" AND k."CO_BOOK"=a."CO_BOOK"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND k."MAIN_BOOK"='APR ISU'
          AND a."CO_YEAR" <= $4 AND a."VCH_DATE" <= $3::date
          AND NOT EXISTS (${closer('APR_DETL', 'r', `'APR RTN'`)})
          AND NOT EXISTS (${closer('SL_DETL', 's', `'SALES'`)})
          AND NOT EXISTS (${closer('RATE_CUT_ISU', 'w', `'WH SALES','RATE CUT'`)})
        ORDER BY a."CO_YEAR", a."CO_BOOK", a."VCH_NO", a."SR_NO"`,
      scope.coCode,
      lcOf(scope),
      scope.clDate,
      scope.coYear,
    );
    return rows.map((r) => ({
      coYear: String(r.yr),
      coBook: String(r.book),
      vchNo: String(r.no),
      srNo: Number(r.sr),
      tagNo: String(r.tag),
    }));
  });
}

export interface OpenBill {
  billLc: string;
  billYrcd: string;
  billDbcd: string;
  billNo: string;
  billHdVchNo: string;
  /** The bill book's name (BOOK_DATA of BILL_DBCD), as the desktop groups by it. */
  bookName: string | null;
  billAmt: number;
  /** Σ REC_AMT of the bill's rows: what was paid at the sale and received against it since. */
  received: number;
  kasar: number;
  /** BILL_AMT − (Σ REC_AMT + Σ KASAR_AMT), above 0. */
  balance: number;
}

/** A numeric column read as text, to the cent (half-up, the kernel's rounding). */
const money = (value: unknown) => round(String(value ?? 0), 2);

/**
 * Bills still owed at the year end (Bill Os Trfr, `btnBillOs_Click`, BtmSchm.cs:4765): BILL_OS_DATA of the company and
 * location grouped by the bill (BILL_LC, BILL_YRCD, BILL_DBCD, BILL_NO, BILL_HD_VCH_NO, BILL_AMT and the bill book's
 * name), kept when BILL_AMT − (Σ REC_AMT + Σ KASAR_AMT) > 0, ordered by BILL_LC, BILL_YRCD, BILL_DBCD, BILL_NO. The sums
 * are not coalesced: a bill whose rows hold no kasar at all (NULL) is not kept, as in SQL Server. The desktop reads the
 * closing year's database, which holds its own rows and those carried into it by last year's press; the one-database
 * equivalent is every row of the closing year and the years before it (CO_YEAR <= the closing year), so a receipt of the
 * next year is not counted. The book name is read per bill, so a duplicated BOOK_DATA row cannot double a sum.
 */
export function openBills(prisma: any, scope: SelectionScope): Promise<OpenBill[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `WITH bills AS (
         SELECT a."BILL_LC" lc, a."BILL_YRCD" yr, a."BILL_DBCD" book, a."BILL_NO" no, a."BILL_HD_VCH_NO" hd,
                a."BILL_AMT" amt, sum(a."REC_AMT") rec, sum(a."KASAR_AMT") kasar
           FROM "BILL_OS_DATA" a
          WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR" <= $3
          GROUP BY a."BILL_LC", a."BILL_YRCD", a."BILL_DBCD", a."BILL_NO", a."BILL_HD_VCH_NO", a."BILL_AMT"
         HAVING a."BILL_AMT" - (sum(a."REC_AMT") + sum(a."KASAR_AMT")) > 0)
       SELECT bills.lc, bills.yr, bills.book, bills.no, bills.hd, bills.amt::text amt, bills.rec::text rec,
              bills.kasar::text kasar,
              (SELECT k."BOOK_NAME" FROM "BOOK_DATA" k
                WHERE k."CO_CODE"=$1 AND k."LC_CODE"=$2 AND k."CO_BOOK"=bills.book ORDER BY k.row_id LIMIT 1) book_name
         FROM bills
        ORDER BY bills.lc, bills.yr, bills.book, bills.no`,
      scope.coCode,
      lcOf(scope),
      scope.coYear,
    );
    return rows.map((r) => {
      const billAmt = money(r.amt);
      const received = money(r.rec);
      const kasar = money(r.kasar);
      return {
        billLc: String(r.lc ?? ''),
        billYrcd: String(r.yr ?? ''),
        billDbcd: String(r.book ?? ''),
        billNo: String(r.no ?? ''),
        billHdVchNo: String(r.hd ?? ''),
        bookName: r.book_name == null ? null : String(r.book_name),
        billAmt,
        received,
        kasar,
        balance: money(billAmt - (received + kasar)),
      };
    });
  });
}

export interface PendingOrnamentBill {
  coYear: string;
  coBook: string;
  vchNo: string;
  acCode: string;
  /** The SL_DETL lines the desktop copies with the bill. */
  lines: number;
}

/**
 * Sales bills whose ornament is not yet issued (Bill Orna Isu, `BtnBillOrnaIsu_Click`, BtmSchm.cs:4991): SL_DATA of the
 * company and location with ORNA_ISU = 'N', each with its SL_DETL lines (the copies at :5002 and :5004 select the bill's
 * year, book and number). The desktop reads the closing year's database; the one-database equivalent is the closing year
 * and the years before it. The desktop's query has no order; these come by year, book and number.
 */
export function pendingOrnamentBills(
  prisma: any,
  scope: SelectionScope,
): Promise<PendingOrnamentBill[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."CO_YEAR" yr, a."CO_BOOK" book, a."VCH_NO" no, a."AC_CODE" ac,
              (SELECT count(*) FROM "SL_DETL" d
                WHERE d."CO_CODE"=a."CO_CODE" AND d."LC_CODE"=a."LC_CODE" AND d."CO_YEAR"=a."CO_YEAR"
                  AND d."CO_BOOK"=a."CO_BOOK" AND d."VCH_NO"=a."VCH_NO")::int lines
         FROM "SL_DATA" a
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."ORNA_ISU"='N' AND a."CO_YEAR" <= $3
        ORDER BY a."CO_YEAR", a."CO_BOOK", a."VCH_NO"`,
      scope.coCode,
      lcOf(scope),
      scope.coYear,
    );
    return rows.map((r) => ({
      coYear: String(r.yr ?? ''),
      coBook: String(r.book ?? ''),
      vchNo: String(r.no ?? ''),
      acCode: String(r.ac ?? ''),
      lines: Number(r.lines),
    }));
  });
}

export interface OpenLot {
  lotNo: string;
  itCode: string;
  itType: string;
  /** Σ ±IT_PCS, above 0. */
  pcs: number;
  grossWt: number;
  netWt: number;
}

/** A weight as the carry writes it, `Strings.Format(x, "0.000")` (BtmSchm.cs:5432): half-up to three places. */
const weight = (value: unknown) => round(String(value ?? 0), 3);

/**
 * Lots with pieces left at the year end (Item Lot Trfr, `btnLotTrfr_Click`, BtmSchm.cs:5419): LOT_DETL of the company and
 * location, of the session's data type unless it is C (All), dated up to the closing date, grouped by LOT_NO, IT_CODE and
 * IT_TYPE with the pieces and weights signed by IT_SIGN, kept when the pieces are above 0; the weights as the carry writes
 * them (0.000). The desktop reads the closing year's database, its own rows and the LOTOP openings carried into it; the
 * one-database equivalent is the closing year and the years before it. A blank data type is read as A, as the web's
 * other readers do (reports/reportDataType.ts). The desktop's query has no order; these come by lot, item and type.
 */
export function openLots(prisma: any, scope: SelectionScope): Promise<OpenLot[]> {
  const signed = (column: string) =>
    `sum(CASE WHEN a."IT_SIGN"='+' THEN a."${column}" ELSE -a."${column}" END)`;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."LOT_NO" lot, a."IT_CODE" it, a."IT_TYPE" ty, ${signed('IT_PCS')}::text pcs,
              ${signed('IT_GWT')}::text gwt, ${signed('IT_NWT')}::text nwt
         FROM "LOT_DETL" a
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2${dataTypeSql(scope.dataType, 'a."DATA_TYPE"')}
          AND a."VCH_DATE" <= $3::date AND a."CO_YEAR" <= $4
        GROUP BY a."LOT_NO", a."IT_CODE", a."IT_TYPE"
       HAVING ${signed('IT_PCS')} > 0
        ORDER BY a."LOT_NO", a."IT_CODE", a."IT_TYPE"`,
      scope.coCode,
      lcOf(scope),
      scope.clDate,
      scope.coYear,
    );
    return rows.map((r) => ({
      lotNo: String(r.lot ?? ''),
      itCode: String(r.it ?? ''),
      itType: String(r.ty ?? ''),
      pcs: Number(r.pcs),
      grossWt: weight(r.gwt),
      netWt: weight(r.nwt),
    }));
  });
}
