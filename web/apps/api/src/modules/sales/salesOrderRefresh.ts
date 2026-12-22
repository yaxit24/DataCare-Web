import { createHash } from 'node:crypto';
import { round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { orderPostingRowsTx } from './salesOrderPostingRows.js';
import { onOrAfterOpening, openingDateTx } from './refreshOpeningDate.js';
import type { OrderOldMetalRow } from './salesOrderOldMetal.js';
import type { OrderTender, OrderUpiRow } from './salesOrderTender.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);

/** The Sales Order and Tour Order books Order_Ledr reads (Ac_Ledr.cs:30-57, `MAIN_BOOK IN ('SALES ORDER','TOUR ORDER')`). */
export const SALES_ORDER_REFRESH_BOOKS = ['SALES ORDER', 'TOUR ORDER'] as const;

/** The tables an order save writes (salesOrder.ts ORDER_WRITE_TABLES): the version token covers all of them. */
export const SALES_ORDER_REFRESH_VERSION_TABLES = [
  'SL_ORD_DATA',
  'SL_ORD_DETL',
  'SL_ORD_IDTL',
  'SL_PR_DETL',
  'SL_ORD_ADJ',
  'UPI_DATA',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'MAIN_STOCK',
] as const;

/**
 * Data Refresh > Account for Sales Order. AcRefresh rebuilds every order with Order_Ledr and
 * Order_Rojmel (MS_UPDATE.cs:2454-2456), the routines both order forms run after each save (TR_SALE_ORD.cs:9558-9563,
 * TR_TOUR_ORD.cs:7609-7614). They read SL_ORD_DATA, SL_PR_DETL and UPI_DATA joined to BOOK_DATA / BOOK_DETL by CO_BOOK
 * only (Ac_Ledr.cs:30-57, Ac_Rojmel.cs:11-25). The stored rows feed orderPostingRowsTx, the builder the order writer
 * posts through, so the expected rows are what a save of those rows writes, the one-sided rate-cut leg included
 * (owner decision D16). Nothing is written; no stock, tag or advance row is read.
 *
 * Not re-derived (unverified, never repaired): a scheme settlement (the day-book account is the MEMB ADJUST book's
 * slot 1 at save time, the desktop's literal '00079'), UPI rows that disagree with UPI_AMT, old metal whose item group
 * has no purchase account, and books or rows in shapes the writer cannot produce.
 */
export async function deriveSalesOrderPostingsTx(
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
    // No CUR_USE filter: a retired book keeps its orders, and Order_Ledr rebuilds them (joins on CO_BOOK alone).
    `SELECT "BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const mainBook = text(books[0]?.MAIN_BOOK).toUpperCase();
  if (books.length !== 1 || !(SALES_ORDER_REFRESH_BOOKS as readonly string[]).includes(mainBook))
    return refuse('unsupported or ambiguous order book coverage');
  const b = books[0]!;
  if (!text(b.BOOK_SNAME) || !text(b.BOOK_INOUT))
    return refuse('configuration drift: the book has no short name or in/out flag');
  const salesOrder = mainBook === 'SALES ORDER';
  const heads: Row[] = await tx.$queryRawUnsafe(
    `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE", "VCH_TIME"::text AS "VCH_TIME" FROM "SL_ORD_DATA" t
      WHERE ${where}`,
    ...args,
  );
  if (heads.length !== 1) return refuse('older shape: expected exactly one SL_ORD_DATA header');
  const h = heads[0]!;
  if (!text(h.AC_CODE)) return refuse('older shape: missing party');
  if (!text(h.VCH_DATE)) return refuse('older shape: missing VCH_DATE');
  const money = [
    'ADV_AMT',
    'CASH_AMT',
    'CHQ_AMT',
    'CARD_AMT',
    'UPI_AMT',
    'SCHM_AMT',
    'OLD_GL_AMT',
    'OLD_SL_AMT',
    'RCUT_FINE',
    'RCUT_RATE',
  ];
  if (!money.every((c) => Number.isFinite(num(h[c]))))
    return refuse('older shape: nonfinite posting facts');
  if (r2(num(h.SCHM_AMT)) !== 0)
    return refuse('scheme settlement is not re-derived (its day-book account is not stored)');
  if (r2(num(h.CHQ_AMT)) !== 0 && !text(h.BANK_AC))
    return refuse('payment ambiguity: cheque without a bank account');
  if (r2(num(h.CARD_AMT)) !== 0 && text(h.CARD_ADJ) !== 'Y' && !text(h.CARD_AC))
    return refuse('payment ambiguity: card without a card account');

  const upi: Row[] = await tx.$queryRawUnsafe(
    `SELECT "SR_NO","ISR_NO","UPI_AC_CODE","UPI_AMT" FROM "UPI_DATA" WHERE ${where} ORDER BY "SR_NO","ISR_NO"`,
    ...args,
  );
  // A Tour Order's tender has no UPI grid (orderTenderOf, salesOrder false), so it posts no UPI rows.
  if (!salesOrder && upi.length) return refuse('older shape: UPI rows on a tour order');
  if (upi.some((r) => num(r.ISR_NO) > 1 || !text(r.UPI_AC_CODE)))
    return refuse('payment ambiguity: split or unnamed UPI rows');
  if (salesOrder && r2(upi.reduce((s, r) => s + num(r.UPI_AMT), 0)) !== r2(num(h.UPI_AMT)))
    return refuse('payment ambiguity: UPI rows disagree with UPI_AMT');
  const upiRows: OrderUpiRow[] = upi
    .filter((r) => r2(num(r.UPI_AMT)) !== 0)
    .map((r) => ({
      srNo: num(r.SR_NO),
      upiAc: text(r.UPI_AC_CODE),
      upiName: '',
      upiType: '',
      upiId: '',
      amount: r2(num(r.UPI_AMT)),
    }));

  // Old gold and old silver (SL_PR_DETL), with the item group's purchase account as Order_Ledr joins it today.
  const old: Row[] = await tx.$queryRawUnsafe(
    `SELECT d.*, btrim(coalesce(g."PURC_AC"::text,'')) AS purc,
            btrim(coalesce(a."AC_NAME"::text,'')) AS purc_name
       FROM "SL_PR_DETL" d
       LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
       LEFT JOIN "AC_MAST" a ON a.tenant_id=g.tenant_id AND a."CO_CODE"=g."CO_CODE" AND a."AC_CODE"=g."PURC_AC"
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4 AND d."CO_BOOK"=$5
        AND d."VCH_NO"=$6 ORDER BY d."SR_NO", d.row_id`,
    ...args,
  );
  if (!salesOrder && old.length) return refuse('older shape: old metal rows on a tour order');
  if (new Set(old.map((r) => num(r.SR_NO))).size !== old.length)
    return refuse('older shape: repeated old metal serials');
  if (old.some((r) => !r.purc))
    return refuse('old metal without a group purchase account (the writer refuses it)');
  const oldMetal: OrderOldMetalRow[] = old.map((r) => ({
    srNo: num(r.SR_NO),
    itCode: text(r.IT_CODE),
    itName: text(r.IT_DESC),
    itType: text(r.IT_TYPE),
    purchaseAc: text(r.purc),
    purchaseAcName: text(r.purc_name),
    pcs: num(r.ITM_PCS),
    grossWt: num(r.ITM_GWT),
    otherWt: num(r.ITM_OTH),
    netWt: num(r.ITM_NWT),
    touch: num(r.ITM_TOUCH),
    fine: num(r.ITM_FINE),
    rateType: text(r.ITM_RATE_TYPE) === 'F' ? 'F' : 'N',
    rate: num(r.ITM_RATE),
    netAmt: num(r.NET_AMT),
  }));

  const tender: OrderTender = {
    cash: num(h.CASH_AMT),
    cheque: num(h.CHQ_AMT),
    card: num(h.CARD_AMT),
    bankAc: text(h.BANK_AC),
    chequeNo: text(h.CHQ_NO),
    cardAc: text(h.CARD_AC),
    upi: r2(upiRows.reduce((s, r) => s + r.amount, 0)),
    upiRows,
    upiColumn: num(h.UPI_AMT),
    oldMetal,
    oldMetalSent: salesOrder,
    scheme: 0,
    schemeAc: '',
  };
  const book = {
    coBook: scope.coBook,
    mainBook,
    vchType: text(b.BOOK_SNAME),
    inoutType: text(b.BOOK_INOUT),
    dataType: text(b.DATA_TYPE) || 'A',
  };
  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const { ledger, rojmelRows } = await orderPostingRowsTx(tx, {
    scope,
    book,
    key,
    // The saved header, dates as stored text: the wall clock survives the round trip whatever the server's zone.
    header: h,
    tender,
    party: { code: text(h.AC_CODE), name: String(h.AC_NAME ?? '') },
    // Only copied onto the old-metal day-book rows (RojmelContext.vchDate is untyped); the database casts it back.
    vchDate: h.VCH_DATE as unknown as Date,
  });
  // Every Order_Ledr leg and Order_Rojmel insert filters A.VCH_DATE >= MOp_dt (Ac_Ledr.cs:30-57, Ac_Rojmel.cs:11-25):
  // an order dated before the year's opening date gets no rows from the rebuild.
  const opening = await openingDateTx(tx, scope);
  if (!opening)
    return refuse('the year has no opening date (YEAR_MAST.OP_DATE), which Order_Ledr filters on');
  const inYear = onOrAfterOpening(h.VCH_DATE, opening);
  return {
    ledger: { table: 'AC_DATA', lines: inYear ? ledger : [] },
    writes: inYear && rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : [],
    beforeOpening: !inYear,
    configurationFingerprint: createHash('sha256')
      .update(
        JSON.stringify({
          book: b,
          opening,
          oldMetal: old.map((r) => [r.IT_CODE, r.purc, r.purc_name]),
        }),
      )
      .digest('hex'),
  };
}
