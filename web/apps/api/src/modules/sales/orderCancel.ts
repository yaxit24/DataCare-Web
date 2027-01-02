import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import {
  resolveBookSlotAccountTx,
  PostingAccountValidationError,
  slotlessBookAccountTx,
} from '../shared/postingAccounts.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import {
  assertBalanced,
  assertPeriodOpen,
  postVoucherTx,
  type LedgerLine,
} from '../posting/posting.js';
import { rojmelLedrKey, type RojmelRow } from '../shared/rojmel.js';
import { kasarAccountTx } from '../finance/finance.js';
import { deleteVoucherWriteSetTx } from '../vouchers/lifecycle.js';
import { businessDate, voucherDate } from '../shared/businessClock.js';
import {
  assertVoucherVersionTx,
  requiredVersion,
  versionKeyOf,
  voucherVersionTx,
} from '../vouchers/version.js';
import {
  completeFinanceScope,
  configuredBookTx,
  createFinanceIdentityTx,
  editIdentityTx,
  financeEmployeeTx,
  insertHiddenIdentityTx,
  replaceWriteSetTx,
  requireBookFamily,
  assertFinanceVoucherDateTx,
  text,
  voucherKey,
  type CompleteFinanceScope,
  type VoucherIdentity,
} from '../finance/lifecycle.js';
import { deleteFactsTx } from '../finance/cashBankLock.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';
import { assertNotCompanyTypeB, loadSaveGuardFactsTx } from '../shared/saveGuards.js';
import {
  isOrderLine,
  markOrderTagsTx,
  orderTagHelpTx,
  orderTagsOfGridTx,
  reservedOrderTagsTx,
  savedOrderCancelTagsTx,
  writeOrderCancelTagsTx,
  type OrderTagHelpRow,
  type OrderTagKey,
  type OrderTagRow,
} from './orderCancelTags.js';
import { keptOrderTagsTx, savedCancelTx } from './orderCancelDeletedOrder.js';
import {
  assertOrderAdvanceAcks,
  orderAdvanceFacts,
  recordOrderAdvanceConfirmTx,
  type OrderAdvanceAck,
  type OrderAdvanceFacts,
} from './orderAdvanceConfirm.js';

/**
 * Order Cancel (desktop TR_SL_ORD_ADJ, book family `ORDER CANCEL`, MDI_FORM.cs:8628-8639): one voucher cancels the
 * advance of any number of pending sales orders. A grid row names an order, the amount of its advance that is adjusted
 * (AdjAmt), the part kept as kasar (KsarAmt) and the part refunded (PaidAmt = AdjAmt - KsarAmt, CommPassTotal
 * TR_SL_ORD_ADJ.cs:2447) through an account (PaiidAc, default 00001 CASH ON HAND, CommPassAdd :2255-2263).
 *
 * Write set (BtnSave_Click, TR_SL_ORD_ADJ.cs:3410-3680), all in one transaction:
 *  - SL_ORD_ADJ  one row per grid row (:3527-3585): ENTRY_TYPE 'C', ORD_SIGN '-', ORD_AMT = AdjAmt, ORD_BAL_AMT =
 *    OrdAmt, the order's own key in ORD_NO / ORD_LC / ORD_YRCD / ORD_DBCD / ORD_HD_VCH_NO;
 *  - TEMP_BOOK_DATA the hidden voucher number (:3511-3522);
 *  - APR_DETL, BAR_DETL, BAR_IDTL, SL_ORD_DETL.TAG_SALE and MAIN_STOCK for the tags the orders held (orderCancelTags.ts);
 *  - AC_DATA     Order_Adj_Ledr (Ac_Ledr.cs:928-937): Dr customer / Cr refund account for PaidAmt (keys STR(SR_NO)+'01',
 *    +'02') and, when there is a kasar, Dr customer / Cr kasar account (+'03', +'04');
 *  - ROJ_MEL_DATA Order_Adj_Rojmel (Ac_Rojmel.cs:392-400): the same legs, without the cash account's own row.
 *
 * Accounts are never literals: the refund account is the operator's choice (default: slot 1 of the cancel book, the
 * desktop's 00001), the kasar account is slot 2 of the cancel book (the desktop's fixed 00042), as in G163.
 *
 * As on the desktop the amounts are the operator's: AdjAmt may be more than the open advance, KsarAmt may be negative or
 * above AdjAmt (:2447, :3532, :3557), and the legs carry the signs that follow. A row is saved when its OrdAmt + AdjAmt
 * is not zero (:3527), none when the whole grid adds up to zero (:3507); a voucher may hold tags alone (:3589-3671,
 * DISPLAY_DATA :3308-3316), and an opened voucher saved with nothing left in it is deleted.
 *
 * AcCode, Ac Name and OrdAmt are the operator's too (MSG_EnterCell, MSG_LeaveCell :2286-2390): AC_CODE and ORD_AC_CODE,
 * the debit legs and PARTY_AC_CODE take the typed account, AC_NAME and the day book the typed name, ORD_BAL_AMT the typed
 * amount (:3536-3552). A typed PaidAmt never survives: LeaveCell works AdjAmt - KsarAmt over it at once (:2385, :2447),
 * and a typed Paid Ac Name is stored nowhere (the save takes PaiidAc only, :3553).
 *
 * Deliberately safer (desktop-adaptations.md): the order is locked, and an AdjAmt above the open advance is taken only
 * when the request names the open advance the operator saw and that is still what is open. The desktop checks neither, so
 * two operators who cancel the same order both refund it. An account of another party than the order's needs the
 * operator's confirmation (owner decision 3B), and one the company does not have is refused.
 */
export class OrderCancelValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderCancelValidationError';
  }
}

export interface OrderCancelRow {
  /** Order voucher number (grid column OrdNo). */
  ordNo: string;
  /** The order's year and book (hidden grid columns 11 and 12): an order number repeats across years and books. */
  ordYear?: string;
  ordBook?: string;
  /** AdjAmt: the advance used up by this cancellation. */
  adjAmt: number;
  kasarAmt: number;
  /** AcCode and Ac Name as they stand in the cells (columns 2 and 3). Absent: the order's party. */
  acCode?: string;
  acName?: string;
  /** OrdAmt as it stands in the cell (column 5), stored as ORD_BAL_AMT. Absent: what is open on the order. */
  ordAmt?: number;
  /** The open advance the operator saw, when the OrdAmt cell was typed over. Absent: `ordAmt`. */
  openAmt?: number;
  /** PaidAmt: AdjAmt - KsarAmt. Optional; when sent it must agree. */
  paidAmt?: number;
  /** PaiidAc: the account the refund leaves from. Blank = slot 1 of the cancel book. */
  paidAc?: string;
  itDesc?: string;
}

export interface OrderCancelInput {
  scope: VoucherScope;
  rows: OrderCancelRow[];
  /**
   * G123: the tag grid as the operator left it (Ctrl+D removes a row, the TagNo help adds one; TR_SL_ORD_ADJ.cs:1838-2015).
   * Absent, the grid is the tags the picked orders hold (:2598-2631).
   */
  tags?: OrderTagKey[];
  vchDate?: Date | string;
  empCode?: string;
  mainUser?: string;
  /** The operator's Yes to an order of another party, and who gave it (orderAdvanceConfirm.ts). */
  orderAdvanceAck?: OrderAdvanceAck[];
  user?: string;
}

export interface PendingOrder {
  ordNo: string;
  acCode: string;
  acName: string;
  ordDate: string;
  ordYear: string;
  ordBook: string;
  hdVchNo: string;
  advAmt: number;
  /** Advance already used by sales and earlier cancellations. */
  adjAmt: number;
  /** What is left to cancel. */
  openAmt: number;
}

/** The tables a cancel voucher owns, keyed by its own company, location, year, book and number. */
export const ORDER_CANCEL_WRITE_TABLES = [
  'SL_ORD_ADJ',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'MAIN_STOCK',
  'APR_DETL',
  'BAR_DETL',
  'BAR_IDTL',
  'REMARK_DATA',
] as const;

/**
 * Vch_Remark of an SL_ORD_ADJ voucher (Ac_Tax.cs:707, the line-table branch): one REMARK_DATA row per line whose IT_DESC
 * is not blank, SR_NO the line's, AC_NAME from AC_MAST. TR_SL_ORD_ADJ does not call it, so on the desktop only Data
 * Refresh > Account writes these rows (MS_UPDATE.cs:2354-2379). The web has no Data Refresh (owner decision, 2 Jan 2027),
 * so the save writes them; an edit or delete removes the old ones with the rest of the write set.
 */
async function orderCancelRemarkWritesTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  key: Record<string, unknown>,
  voucherDate: unknown,
  mainBook: string,
  rows: ReadonlyArray<{ acCode: string; itDesc: string }>,
): Promise<Array<{ table: string; rows: Record<string, unknown>[] }>> {
  const described = rows
    .map((row, i) => ({ srNo: i + 1, acCode: text(row.acCode), remark: text(row.itDesc) }))
    .filter((row) => row.remark);
  if (!described.length) return [];
  const masters: Array<{ code: string; name: string | null }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT ON ("AC_CODE") "AC_CODE" AS code, "AC_NAME" AS name FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE" = ANY($3::text[]) ORDER BY "AC_CODE", row_id`,
    scope.tenantId,
    scope.coCode,
    [...new Set(described.map((row) => row.acCode))],
  );
  const names = new Map(masters.map((m) => [text(m.code), m.name]));
  return [
    {
      table: 'REMARK_DATA',
      rows: described.map((row) => ({
        ...key,
        SR_NO: row.srNo,
        VCH_DATE: voucherDate,
        AC_CODE: row.acCode,
        AC_NAME: names.get(row.acCode)?.slice(0, 50) ?? null,
        MAIN_BOOK: mainBook,
        VCH_REMARK: row.remark.slice(0, 250),
      })),
    },
  ];
}

const round2 = (value: number): number => round(value, 2);
const num = (value: unknown): number => Number(value ?? 0);
const TOLERANCE = 0.004;

/**
 * How much of an order's advance is already used. The desktop stores a use as an SL_ORD_ADJ row with ORD_SIGN '-' and
 * the amount in ORD_AMT (TR_SALE.cs:15715, TR_SL_ORD_ADJ.cs:3552). The web's earlier writers stored it with ORD_SIGN
 * 'C' (sale) or 'D' (cancel) and the amount in PAID_AMT (+ KASAR_AMT for a cancel); those rows are read the same way.
 * ORD_SIGN '+' is the advance itself (TR_SALE_ORD.cs:9503), which the Sales Order save now writes; the web reads the
 * advance from SL_ORD_DATA.ADV_AMT and never counts a '+' row as used. The web sale now stores its use as the desktop
 * does ('-', ORD_AMT, the order's own ORD_YRCD / ORD_DBCD).
 */
const CONSUMED_SQL = `
  CASE
    WHEN a."ORD_SIGN" = '-'
     AND coalesce(nullif(btrim(a."ORD_YRCD"::text),''), o."CO_YEAR") = o."CO_YEAR"
     AND coalesce(nullif(btrim(a."ORD_DBCD"::text),''), o."CO_BOOK") = o."CO_BOOK"
      THEN coalesce(NULLIF(a."ORD_AMT"::text,'')::numeric,0)
    WHEN a."ORD_SIGN" IN ('C','D')
      THEN coalesce(NULLIF(a."PAID_AMT"::text,'')::numeric,0) + coalesce(NULLIF(a."KASAR_AMT"::text,'')::numeric,0)
    ELSE 0
  END`;

/**
 * The money advance of an order `o`. A rate-cut order (RCUT_RATE != 0) has none: the desktop files its tender total
 * as RCUT_AMT with ADV_AMT 0 (TR_SALE_ORD.cs:9124-9133) and its '+' row carries ORD_AMT 0 and the rate-cut fine in
 * ORD_GOLD (:9504, :9509), so neither the sale's order help (TR_SALE.cs:7299) nor Order Cancel's
 * (TR_SL_ORD_ADJ.cs:2526), which read ADV_AMT and keep SUM('+' ORD_AMT) - SUM(other ORD_AMT) > 0, can spend it as money.
 * The CASE also covers web orders saved before the header split, which kept the rate-cut total in ADV_AMT.
 */
export const MONEY_ADVANCE_SQL = `CASE WHEN coalesce(NULLIF(o."RCUT_RATE"::text,'')::numeric,0) <> 0 THEN 0
  ELSE coalesce(NULLIF(o."ADV_AMT"::text,'')::numeric,0) END`;

/**
 * Orders of the location with their advance and what is used; callers decide which are still open. With `lock`,
 * the named orders' rows are locked first (FOR UPDATE, in key order) so a concurrent sale or cancel of the same order
 * waits and then sees this transaction's use.
 */
async function ordersWithAdvanceTx(
  tx: any,
  scope: VoucherScope,
  lock?: string[],
): Promise<PendingOrder[]> {
  if (lock?.length)
    await tx.$queryRawUnsafe(
      `SELECT 1 FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_NO" = ANY($4::text[])
        ORDER BY "CO_YEAR","CO_BOOK","VCH_NO" FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      [...new Set(lock)],
    );
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT o."VCH_NO" AS ord_no, o."AC_CODE" AS ac_code, o."AC_NAME" AS ac_name, o."VCH_DATE"::text AS ord_date,
            o."CO_YEAR" AS ord_year, o."CO_BOOK" AS ord_book, o."HD_VCH_NO" AS hd_vch_no,
            ${MONEY_ADVANCE_SQL}::float AS adv,
            coalesce((
              SELECT sum(${CONSUMED_SQL}) FROM "SL_ORD_ADJ" a
               WHERE a.tenant_id = o.tenant_id AND a."CO_CODE" = o."CO_CODE"
                 AND a."ORD_NO" = o."VCH_NO"
                 AND coalesce(nullif(btrim(a."ORD_LC"::text),''), a."LC_CODE") = o."LC_CODE"
            ), 0)::float AS used
       FROM "SL_ORD_DATA" o
      WHERE o.tenant_id = $1 AND o."CO_CODE" = $2 AND o."LC_CODE" = $3
        ${lock?.length ? `AND o."VCH_NO" = ANY($4::text[])` : ''}
      ORDER BY o."VCH_DATE", o."VCH_NO", o."CO_YEAR", o."CO_BOOK"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    ...(lock?.length ? [[...new Set(lock)]] : []),
  );
  return rows.map((r) => {
    const advAmt = round2(num(r.adv));
    const adjAmt = round2(num(r.used));
    return {
      ordNo: text(r.ord_no),
      acCode: text(r.ac_code),
      acName: text(r.ac_name),
      ordDate: toIsoDate(r.ord_date),
      ordYear: text(r.ord_year),
      ordBook: text(r.ord_book),
      hdVchNo: text(r.hd_vch_no),
      advAmt,
      adjAmt,
      openAmt: round2(advAmt - adjAmt),
    };
  });
}

/** The help list of the OrdNo cell: orders whose advance is not used up (TR_SL_ORD_ADJ.cs:2499-2526). */
export async function listPendingOrders(prisma: any, scope: VoucherScope): Promise<PendingOrder[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) =>
    (await ordersWithAdvanceTx(tx, scope)).filter((order) => order.openAmt > TOLERANCE),
  );
}

/** The help list with each order's held tags, which picking it puts in the tag grid (TR_SL_ORD_ADJ.cs:2598-2631). */
export async function listPendingOrdersWithTags(
  prisma: any,
  scope: VoucherScope,
): Promise<Array<PendingOrder & { tags: OrderTagRow[] }>> {
  const complete = completeFinanceScope(scope);
  return withTxBudget(prisma, complete.tenantId, 'read', async (tx: any) => {
    const open = (await ordersWithAdvanceTx(tx, complete)).filter((o) => o.openAmt > TOLERANCE);
    const out: Array<PendingOrder & { tags: OrderTagRow[] }> = [];
    for (const order of open)
      out.push({ ...order, tags: await reservedOrderTagsTx(tx, complete, [order]) });
    return out;
  });
}

/** G123: the TagNo cell's help (TR_SL_ORD_ADJ.cs:1955), the location's tags still held by an order line. */
export async function listOrderTagHelp(
  prisma: any,
  scope: VoucherScope,
): Promise<OrderTagHelpRow[]> {
  const complete = completeFinanceScope(scope);
  return withTxBudget(prisma, complete.tenantId, 'read', (tx: any) => orderTagHelpTx(tx, complete));
}

/**
 * A new grid row's refund account: the desktop puts 00001 CASH ON HAND in PaiidAc (CommPassAdd, TR_SL_ORD_ADJ.cs:2255-
 * 2263); the web reads it from slot 1 of the cancel book. Blank when the book has no slot 1 (Save then asks for one).
 */
export async function orderCancelDefaults(
  prisma: any,
  scope: VoucherScope,
  user = '',
): Promise<{
  paidAc: string;
  paidAcName: string;
  /** The user's own employee of a new voucher, when EMP_AS_USER is Y (:3152-3156). */
  employee: { empCode: string; empName: string } | null;
}> {
  const complete = completeFinanceScope(scope);
  return withTxBudget(prisma, complete.tenantId, 'read', async (tx: any) => {
    requireBookFamily(await configuredBookTx(tx, complete), 'ORDER CANCEL', 'order cancel');
    const paidAc = await cashAccountTx(tx, complete);
    const employee = await employeeForUserTx(tx, complete, user);
    if (!paidAc) return { paidAc: '', paidAcName: '', employee };
    const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "AC_NAME" AS name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text
        ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END, row_id LIMIT 1`,
      complete.tenantId,
      complete.coCode,
      paidAc,
      complete.lcCode,
    );
    return { paidAc, paidAcName: text(rows[0]?.name), employee };
  });
}

/**
 * Open advance of one order, for the sale that wants to use it. Same rule and the same lock as the cancel, so a sale
 * and a cancel never use the same money twice. Call it inside the writer's transaction.
 */
export async function openAdvanceOfOrderTx(
  tx: any,
  scope: VoucherScope,
  ordNo: number | string,
  ordBook = 'SOR',
  ordYear = '',
): Promise<PendingOrder | null> {
  const no = formatVoucherNo(ordNo);
  const orders = await ordersWithAdvanceTx(tx, scope, [no]);
  // The named book only: another book's order of the same number is a different order (review of #250). The same
  // holds for the year: order numbers restart each year, and the sale's order row names the order by
  // CO_YEAR + CO_BOOK + VCH_NO (TR_SALE.cs:7295 reads SL_ORD_DATA by mSG_ORD cells 4 and 5, the year and book).
  return orders.find((o) => o.ordBook === ordBook && (!ordYear || o.ordYear === ordYear)) ?? null;
}

interface CheckedRow {
  order: PendingOrder;
  /** AcCode and Ac Name of the row: the order's party, or what the operator typed over it. */
  acCode: string;
  acName: string;
  adjAmt: number;
  kasarAmt: number;
  paidAmt: number;
  paidAc: string;
  itDesc: string;
  /** OrdAmt: the cell, else what was still open on the order when this row was reached (earlier rows taken off). */
  balAmt: number;
}

/** Shape rules that need no database (TR_SL_ORD_ADJ.cs:2447 PaidAmt = AdjAmt - KsarAmt; no bound on either amount). */
function checkShape(rows: OrderCancelRow[]): Array<OrderCancelRow & { paidAmt: number }> {
  const given = Array.isArray(rows) ? rows : [];
  // The desktop saves such a row (:3527 asks for the AcCode only): the refund is paid out while the order keeps its whole
  // advance open, and it is refunded a second time.
  const orderless = given.findIndex(
    (r) =>
      text(r?.ordNo) === '' &&
      text(r?.acCode) !== '' &&
      [r.ordAmt, r.adjAmt, r.kasarAmt].some((v) => round2(num(v)) !== 0),
  );
  if (orderless >= 0)
    throw new OrderCancelValidationError(
      `Row ${orderless + 1}: choose the order (OrdNo); without it the order's advance would stay open and could be refunded again.`,
    );
  return given
    .filter((r) => text(r?.ordNo) !== '')
    .map((r, i) => {
      const label = `Row ${i + 1} (order ${text(r.ordNo)})`;
      const adj = round2(num(r.adjAmt));
      const kasar = round2(num(r.kasarAmt));
      const paid = round2(adj - kasar);
      if (![adj, kasar].every(Number.isFinite))
        throw new OrderCancelValidationError(`${label}: the amounts must be numbers.`);
      if (r.paidAmt != null && Math.abs(round2(num(r.paidAmt)) - paid) > TOLERANCE)
        throw new OrderCancelValidationError(
          `${label}: Paid amount plus Kasar must equal the adjusted amount (${adj.toFixed(2)}).`,
        );
      return {
        ...r,
        ordNo: formatVoucherNo(text(r.ordNo)),
        adjAmt: adj,
        kasarAmt: kasar,
        paidAmt: paid,
      };
    });
}

/** The account's name in the company's master; null when the company does not have the account. */
async function accountNameTx(tx: any, scope: VoucherScope, acCode: string): Promise<string | null> {
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" AS name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
  );
  return rows.length ? text(rows[0]!.name) : null;
}

/**
 * The row's party (columns 2 and 3). The desktop drops a row whose AcCode was emptied without a word (:3527) and posts
 * to an account the master does not have, so the refund is in no party's ledger: the web says so and saves nothing.
 */
async function rowPartyTx(
  tx: any,
  scope: VoucherScope,
  row: OrderCancelRow,
  order: PendingOrder,
  label: string,
): Promise<{ acCode: string; acName: string }> {
  const acCode = row.acCode == null ? order.acCode : text(row.acCode);
  if (!acCode)
    throw new OrderCancelValidationError(
      `${label}: enter the AcCode; a row without an account would not be saved.`,
    );
  let known = order.acName;
  if (acCode !== order.acCode) {
    const name = await accountNameTx(tx, scope, acCode);
    if (name === null)
      throw new OrderCancelValidationError(`${label}: account ${acCode} does not exist.`);
    known = name;
  }
  return { acCode, acName: row.acName == null ? known : text(row.acName).slice(0, 50) };
}

/** Match the rows to orders, and refuse what the order cannot give. Locks the orders it reads. */
async function checkRowsTx(
  tx: any,
  scope: VoucherScope,
  shaped: Array<OrderCancelRow & { paidAmt: number }>,
  saved: SavedCancel | null,
): Promise<CheckedRow[]> {
  if (!shaped.length) return [];
  const orders = await ordersWithAdvanceTx(
    tx,
    scope,
    shaped.map((r) => r.ordNo),
  );
  const taken = new Map<PendingOrder, number>();
  const checked: CheckedRow[] = [];
  for (const [i, row] of shaped.entries()) {
    const label = `Row ${i + 1} (order ${row.ordNo})`;
    const isNamed = (o: PendingOrder) =>
      o.ordNo === row.ordNo &&
      (!row.ordYear || o.ordYear === row.ordYear) &&
      (!row.ordBook || o.ordBook === row.ordBook);
    // An edited voucher keeps a row whose order was deleted since (orderCancelDeletedOrder.ts).
    const live = orders.filter(isNamed);
    const named = live.length ? live : (saved?.orders ?? []).filter(isNamed);
    if (!named.length) throw new OrderCancelValidationError(`${label}: sales order not found.`);
    const open = named.filter((o) => o.openAmt > TOLERANCE);
    if (named.length > 1 && open.length !== 1)
      throw new OrderCancelValidationError(
        `${label}: more than one order has this number; choose it from the list.`,
      );
    const order = (open.length === 1 ? open[0] : named[0])!;
    const already = taken.get(order) ?? 0;
    const left = round2(order.openAmt - already);
    const party = await rowPartyTx(tx, scope, row, order, label);
    const total = round2(already + row.adjAmt);
    // The desktop takes any AdjAmt (:2447, :3532). The web takes one above the open advance when the operator saw what is
    // open now, or when this voucher already held it; else another voucher used the advance meanwhile.
    const shown = row.openAmt ?? row.ordAmt;
    const seen = shown == null ? null : round2(num(shown));
    const sawIt =
      seen !== null && [order.openAmt, left].some((open) => Math.abs(seen - open) <= TOLERANCE);
    const heldIt = total - (saved?.use.get(orderKeyOf(order)) ?? 0) <= TOLERANCE;
    if (total - order.openAmt > TOLERANCE && !sawIt && !heldIt)
      throw new OrderCancelValidationError(
        `${label}: ${total.toFixed(2)} was asked for but only ${order.openAmt.toFixed(2)} open advance is left on this order.`,
      );
    taken.set(order, total);
    let paidAc = text(row.paidAc);
    if (row.paidAmt !== 0) {
      // The refund account: the operator's choice or slot 1 of the cancel book. Never a literal.
      paidAc = await resolveBookSlotAccountTx(tx, scope, 'refund-settlement', 1, row.paidAc);
      if ((await accountNameTx(tx, scope, paidAc)) === null)
        throw new OrderCancelValidationError(`${label}: refund account ${paidAc} does not exist.`);
    }
    checked.push({
      order,
      ...party,
      adjAmt: row.adjAmt,
      kasarAmt: row.kasarAmt,
      paidAmt: row.paidAmt,
      paidAc,
      itDesc: text(row.itDesc).slice(0, 150),
      balAmt: row.ordAmt == null ? left : round2(num(row.ordAmt)),
    });
  }
  // :3507 and :3527: OrdAmt + AdjAmt decides, of the grid and then of each row.
  const weight = (r: CheckedRow) => round2(r.balAmt + r.adjAmt);
  const kept =
    round2(checked.reduce((sum, r) => sum + weight(r), 0)) === 0
      ? []
      : checked.filter((r) => weight(r) !== 0);
  // An OrdAmt typed as minus the AdjAmt makes the desktop leave the row out without a word, with the money it pays back.
  const lost = checked.find((r) => !kept.includes(r) && (r.paidAmt !== 0 || r.kasarAmt !== 0));
  if (lost)
    throw new OrderCancelValidationError(
      `Order ${lost.order.ordNo}: OrdAmt ${lost.balAmt.toFixed(2)} and AdjAmt ${lost.adjAmt.toFixed(2)} cancel each other out, so the refund of ${lost.paidAmt.toFixed(2)} would not be saved. Correct the OrdAmt.`,
    );
  return kept;
}

/**
 * Owner decision 3B (orderAdvanceConfirm.ts): a row that puts an order's advance on another party's account is saved only
 * after the operator confirmed exactly that. One question per order, over the rows that name it.
 */
function otherPartyFacts(rows: readonly CheckedRow[]): OrderAdvanceFacts[] {
  const byOrder = new Map<string, OrderAdvanceFacts>();
  for (const row of rows) {
    const facts = orderAdvanceFacts(row.order, row.order.openAmt, row.adjAmt, row);
    if (!facts?.otherCustomer) continue;
    const same = byOrder.get(facts.orderKey);
    if (same) same.adjustAmount = round2(same.adjustAmount + facts.adjustAmount);
    else byOrder.set(facts.orderKey, { ...facts, voucher: 'order-cancel' });
  }
  return [...byOrder.values()];
}

const orderKeyOf = (o: { ordYear: string; ordBook: string; ordNo: string }): string =>
  `${o.ordYear}|${o.ordBook}|${o.ordNo}`;

/** The accounts the desktop names itself: cash (Ac_Rojmel.cs:396) and kasar (Ac_Ledr.cs:934-936). */
export const DESKTOP_CASH_AC = '00001';
const DESKTOP_KASAR_AC = '00042';

/** Slot 1 of the cancel book is the cash account; its own Rojmel row is left out (Ac_Rojmel.cs, PAID_AC <> '00001'). */
export async function cashAccountTx(tx: any, scope: VoucherScope): Promise<string> {
  try {
    return await resolveBookSlotAccountTx(tx, scope, 'cash-settlement', 1);
  } catch (error) {
    if (error instanceof PostingAccountValidationError)
      return slotlessBookAccountTx(tx, scope, DESKTOP_CASH_AC);
    throw error;
  }
}

/** Slot 2 of the cancel book is the kasar account, the desktop's own in a book without slots; else it is refused. */
export async function cancelKasarAccountTx(
  tx: any,
  scope: VoucherScope,
  kasar: number,
): Promise<string> {
  return (
    (await slotlessBookAccountTx(tx, scope, DESKTOP_KASAR_AC)) ||
    kasarAccountTx(tx, scope, undefined, '', kasar)
  );
}

/**
 * One SL_ORD_ADJ row as Order_Adj_Ledr and Order_Adj_Rojmel read it (Ac_Ledr.cs:928-937, Ac_Rojmel.cs:392-400):
 * SR_NO, AC_CODE, AC_NAME, PAID_AC, PAID_AMT, KASAR_AMT and IT_DESC. The writer fills it from the grid, Data Refresh
 * from the stored row.
 */
export interface OrderCancelPostingRow {
  srNo: number;
  customer: string;
  customerName: string;
  paidAmt: number;
  kasarAmt: number;
  paidAc: string;
  itDesc: string;
}

/** The identity columns every leg copies from the voucher (VCH_DATE, VCH_TIME, HD_VCH_NO, MAIN_USER). */
export interface OrderCancelPostingIdentity {
  voucherNo: string;
  voucherDate: Date | string;
  voucherTime: Date | string;
  hiddenVoucherNo: string;
  mainUser: string;
}

/**
 * The AC_DATA legs and ROJ_MEL_DATA rows of one Order Cancel voucher: Order_Adj_Ledr and Order_Adj_Rojmel, which
 * BtnSave_Click and Account Refresh both run (TR_SL_ORD_ADJ.cs:3586-3590, MS_UPDATE.cs:2498-2500). `cashAc` is slot 1
 * of the cancel book (the desktop's '00001', whose own day-book row is left out); `kasarAc` is slot 2 (the desktop's
 * '00042'). Pure: the writer and the Data Refresh check (orderCancelRefresh.ts) both call it.
 */
export function orderCancelPostings(
  scope: CompleteFinanceScope,
  book: { shortName: string; mainBook: string },
  identity: OrderCancelPostingIdentity,
  rows: readonly OrderCancelPostingRow[],
  accounts: { cashAc: string; kasarAc: string },
): { ledger: LedgerLine[]; rojmelRows: RojmelRow[] } {
  const key = voucherKey(scope, identity.voucherNo);
  return {
    ledger: rows.flatMap((row) => legs(key, row, accounts.kasarAc, identity, book.shortName)),
    rojmelRows: rows.flatMap((row) =>
      rojmel(scope, key, book, identity, row, accounts.cashAc, accounts.kasarAc),
    ),
  };
}

/** Order_Adj_Ledr (Ac_Ledr.cs:928-937): IT_DESC '', PARTY_AC_CODE the customer on all four legs. */
function legs(
  key: Record<string, unknown>,
  row: OrderCancelPostingRow,
  kasarAc: string,
  identity: OrderCancelPostingIdentity,
  vchType: string,
): LedgerLine[] {
  const { srNo, customer } = row;
  const base = (suffix: string, ac: string, ld: string, dr: number, cr: number): LedgerLine => ({
    ...key,
    VCH_TYPE: vchType,
    VCH_DATE: identity.voucherDate,
    legKeySuffix: `${srNo}${suffix}`.padStart(12, ' '),
    AC_CODE: ac,
    LD_CODE: ld,
    DR_AMT: dr,
    CR_AMT: cr,
    IT_TYPE: 'A',
    SIGN: '',
    IT_DESC: '',
    ENTRY_TIME: identity.voucherTime,
    HD_VCH_NO: identity.hiddenVoucherNo,
    MAIN_USER: identity.mainUser,
    PARTY_AC_CODE: customer,
    LDR_NAME: '',
  });
  const out: LedgerLine[] = [];
  if (row.paidAmt !== 0)
    out.push(
      base('01', customer, row.paidAc, row.paidAmt, 0),
      base('02', row.paidAc, customer, 0, row.paidAmt),
    );
  if (row.kasarAmt !== 0)
    out.push(
      base('03', customer, kasarAc, row.kasarAmt, 0),
      base('04', kasarAc, customer, 0, row.kasarAmt),
    );
  return out;
}

function rojmel(
  scope: CompleteFinanceScope,
  key: Record<string, unknown>,
  book: { shortName: string; mainBook: string },
  identity: OrderCancelPostingIdentity,
  row: OrderCancelPostingRow,
  cashAc: string,
  kasarAc: string,
): RojmelRow[] {
  const { srNo } = row;
  const make = (
    type: string,
    ac: string,
    ld: string,
    dr: number,
    cr: number,
    name: string,
  ): RojmelRow => ({
    ...key,
    LEDR_KEY: rojmelLedrKey(
      { coCode: scope.coCode, lcCode: scope.lcCode, coYear: scope.coYear },
      scope.coBook,
      identity.voucherNo,
      type as never,
      srNo,
    ),
    VCH_DATE: identity.voucherDate,
    VCH_TYPE: book.shortName,
    BOOK_NAME: book.mainBook,
    AC_CODE: ac,
    AC_NAME: name,
    LD_CODE: ld,
    DR_AMT: dr,
    CR_AMT: cr,
    IT_TYPE: 'A',
    SIGN: '',
    ITM_PCS: 0,
    ITM_GWT: 0,
    ITM_NWT: 0,
    ITM_TOUCH: 0,
    ITM_WEST: 0,
    ITM_FINE: 0,
    ITM_RATE: 0,
    ITM_AMT: 0,
    LBR_RATE: 0,
    LBR_AMT: 0,
    OTH_AMT: 0,
    NET_AMT: 0,
    IT_DESC: row.itDesc,
    IT_CODE: '',
  });
  const customer = row.customer;
  const name = row.customerName;
  const out: RojmelRow[] = [];
  if (row.paidAmt !== 0) {
    out.push(make('01', customer, row.paidAc, row.paidAmt, 0, name));
    if (row.paidAc !== cashAc) out.push(make('02', row.paidAc, customer, 0, row.paidAmt, name));
  }
  if (row.kasarAmt !== 0) {
    out.push(make('03', customer, kasarAc, row.kasarAmt, 0, `KSR - ${name}`));
    out.push(make('04', kasarAc, customer, 0, row.kasarAmt, `KSR - ${name}`));
  }
  return out;
}

/** Writes the whole voucher for an identity; the caller owns the transaction (create, or edit after the delete). */
async function writeOrderCancelTx(
  tx: any,
  scope: CompleteFinanceScope,
  input: OrderCancelInput,
  shaped: Array<OrderCancelRow & { paidAmt: number }>,
  identity: VoucherIdentity,
  saved: SavedCancel | null,
): Promise<OrderCancelResult> {
  const book = await configuredBookTx(tx, scope);
  requireBookFamily(book, 'ORDER CANCEL', 'order cancel');
  // TR_SL_ORD_ADJ.cs:3440-3445: a blank employee is refused when the company makes it mandatory.
  // :3568 stores the code as typed; a code the master does not have is looked up for its name only (:3201-3206).
  const empCode = text(input.empCode) || (await financeEmployeeTx(tx, scope, ''));
  // TR_SL_ORD_ADJ.cs:3447-3451: company type B refuses a new voucher (EntryMode A), right after the employee check.
  if (!saved)
    assertNotCompanyTypeB({
      companyTypes: (await loadSaveGuardFactsTx(tx, scope)).companyTypes,
      isNew: true,
    });
  const rows = await checkRowsTx(tx, scope, shaped, saved);
  const otherParty = otherPartyFacts(rows);
  assertOrderAdvanceAcks(otherParty, input.orderAdvanceAck);
  const tags = await gridTagsTx(tx, scope, input, rows, saved?.deletedTags ?? []);
  if (!rows.length && !tags.length) {
    if (!saved)
      throw new OrderCancelValidationError(
        'Select at least one order or one tag of an order to cancel.',
      );
    // The desktop deletes the saved rows first and writes none back (:3506, :3587-3671): the voucher is gone.
    return { vchNo: identity.vchNo, emptied: true };
  }
  const kasarRow = rows.find((r) => r.kasarAmt !== 0);
  const kasarAc = kasarRow ? await cancelKasarAccountTx(tx, scope, kasarRow.kasarAmt) : '';
  const cashAc = await cashAccountTx(tx, scope);
  const key = voucherKey(scope, identity.voucherNo);
  const { ledger, rojmelRows } = orderCancelPostings(
    scope,
    book,
    identity,
    rows.map((row, i) => ({
      srNo: i + 1,
      customer: row.acCode,
      customerName: row.acName,
      paidAmt: row.paidAmt,
      kasarAmt: row.kasarAmt,
      paidAc: row.paidAc,
      itDesc: row.itDesc,
    })),
    { cashAc, kasarAc },
  );
  if (ledger.length) assertBalanced(ledger);
  // A voucher of tags alone posts no row the shared writer could read the date from; its lock date holds all the same.
  if (!rows.length)
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'AC_DATA', lines: [] },
      writes: [{ table: 'APR_DETL', rows: [{ ...key, VCH_DATE: identity.voucherDate }] }],
    });
  await insertHiddenIdentityTx(tx, scope, identity, book.name);
  await postVoucherTx(tx, scope.tenantId, {
    skipPeriodLock: !rows.length,
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: book.mainBook, // Ac_Ledr.cs:928 stamps B.MAIN_BOOK
    writes: [
      {
        table: 'SL_ORD_ADJ',
        rows: rows.map((row, i) => ({
          ...key,
          SR_NO: i + 1,
          VCH_DATE: identity.voucherDate,
          VCH_TIME: identity.voucherTime,
          VCH_TYPE: book.shortName,
          INOUT_TYPE: book.inout,
          ENTRY_TYPE: 'C',
          BOOK_NAME: book.mainBook,
          AC_CODE: row.acCode,
          AC_NAME: row.acName,
          ORD_HD_VCH_NO: row.order.hdVchNo,
          ORD_NO: row.order.ordNo,
          ORD_LC: scope.lcCode,
          ORD_YRCD: row.order.ordYear,
          ORD_DBCD: row.order.ordBook,
          ORD_AC_CODE: row.acCode,
          ORD_SIGN: '-',
          ORD_BAL_AMT: row.balAmt,
          ORD_AMT: row.adjAmt,
          PAID_AC: row.paidAc,
          PAID_AMT: row.paidAmt,
          KASAR_AMT: row.kasarAmt,
          ORD_GOLD: 0,
          ORD_SILVER: 0,
          IT_DESC: row.itDesc,
          HD_VCH_NO: identity.hiddenVoucherNo,
          EMP_CODE: empCode,
          DATA_TRFR: 'N',
          MAIN_USER: identity.mainUser,
          USER_UPDATE: 'N',
          USER_DELETE: 'N',
        })),
      },
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
      ...(await orderCancelRemarkWritesTx(
        tx,
        scope,
        key,
        identity.voucherDate,
        book.mainBook,
        rows,
      )),
    ],
  });
  // The tags the orders held come back to stock (TR_SL_ORD_ADJ.cs:3593-3660, Ac_Stock.cs:610).
  await writeOrderCancelTagsTx(
    tx,
    {
      scope,
      voucherNo: identity.voucherNo,
      hiddenVoucherNo: identity.hiddenVoucherNo,
      vchDate: identity.voucherDate,
      voucherTime: identity.voucherTime,
      book,
      mainUser: identity.mainUser,
      empCode,
    },
    tags,
  );
  if (otherParty.length)
    await recordOrderAdvanceConfirmTx(
      tx,
      {
        tenantId: scope.tenantId,
        key: {
          CO_CODE: scope.coCode,
          LC_CODE: scope.lcCode,
          CO_YEAR: scope.coYear,
          CO_BOOK: scope.coBook,
          VCH_NO: identity.voucherNo,
        },
        acCode: rows[0]!.acCode,
        vchDate: identity.voucherDate,
        bookName: book.mainBook,
        originalUser: identity.mainUser,
        user: input.user ?? input.mainUser,
      },
      otherParty,
    );
  return { vchNo: identity.vchNo };
}

/** The tag grid Save writes: the rows the screen sends with their typed cells, else the tags the named orders hold. */
async function gridTagsTx(
  tx: any,
  scope: CompleteFinanceScope,
  input: OrderCancelInput,
  rows: readonly CheckedRow[],
  deletedTags: readonly OrderTagRow[],
): Promise<OrderTagRow[]> {
  if (!input.tags) {
    const orders = new Map(rows.map((r) => [orderKeyOf(r.order), r.order]));
    return [...(await reservedOrderTagsTx(tx, scope, [...orders.values()])), ...deletedTags];
  }
  // G123: a row of an order line is read again from it, and the typed cells stand over it; save writes only the grid's rows.
  const kept = await keptOrderTagsTx(tx, scope, input.tags, deletedTags);
  const grid = await orderTagsOfGridTx(tx, scope, kept.live);
  if ('duplicate' in grid) throw new OrderCancelValidationError('Duplicate Tag No');
  if ('missing' in grid)
    throw new OrderCancelValidationError(
      isOrderLine(grid.missing)
        ? `tag ${grid.missing.tagNo || '(blank)'} of order ${grid.missing.ordNo} is no longer held by its order`
        : `tag ${grid.missing.tagNo}: choose it from the TagNo help, so that its order line is known`,
    );
  return [...grid.rows, ...kept.deleted].sort((a, b) => a.srNo - b.srNo);
}

export interface OrderCancelResult {
  vchNo: number;
  /** An opened voucher was saved with no row and no tag left: it is deleted. */
  emptied?: true;
}

/** The advance the voucher an edit replaces used of each order (orderKeyOf). */
type SavedOrderUse = Map<string, number>;

/** What an edit knows of the voucher it replaces; null on a new voucher. */
interface SavedCancel {
  use: SavedOrderUse;
  /** Its orders and tags as saved, for an order deleted since (orderCancelDeletedOrder.ts). */
  orders: PendingOrder[];
  deletedTags: OrderTagRow[];
}

const requestedDate = (value: Date | string | undefined): Date => {
  const date = voucherDate(value);
  if (Number.isNaN(date.getTime()))
    throw new OrderCancelValidationError('the voucher date is not a date');
  return date;
};

export async function postOrderCancel(
  prisma: any,
  input: OrderCancelInput,
): Promise<OrderCancelResult> {
  const shaped = checkShape(input.rows);
  const scope = completeFinanceScope(input.scope);
  const vchDate = requestedDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) =>
    writeOrderCancelTx(
      tx,
      scope,
      input,
      shaped,
      await createFinanceIdentityTx(tx, scope, vchDate, input.mainUser),
      null,
    ),
  );
}

export interface OrderCancelVoucherRow {
  srNo: number;
  ordNo: string;
  acCode: string;
  acName: string;
  ordYear: string;
  ordBook: string;
  ordHdVchNo: string;
  /** OrdAmt: the open advance when the row was saved. */
  ordAmt: number;
  adjAmt: number;
  kasarAmt: number;
  paidAmt: number;
  paidAc: string;
  paidAcName: string;
  itDesc: string;
}

/**
 * The saved voucher as DISPLAY_DATA shows it (TR_SL_ORD_ADJ.cs:3184-3326), with the version an edit or a delete must
 * send back. A row saved by the earlier single-order writer keeps its amounts in PAID_AMT and KASAR_AMT only.
 */
export async function getOrderCancel(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
) {
  const complete = completeFinanceScope(scope);
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, complete.tenantId, 'read', async (tx: any) => {
    requireBookFamily(await configuredBookTx(tx, complete), 'ORDER CANCEL', 'order cancel');
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO", a."VCH_DATE"::text AS vch_date, to_char(a."VCH_TIME",'HH24:MI:SS') AS vch_time, a."HD_VCH_NO", a."MAIN_USER", a."EMP_CODE", a."SR_NO",
              a."AC_CODE", a."AC_NAME", a."ORD_NO", a."ORD_YRCD", a."ORD_DBCD", a."ORD_HD_VCH_NO", a."IT_DESC", a."PAID_AC", a."ORD_SIGN", a."USER_DELETE",
              coalesce(NULLIF(a."ORD_AMT"::text,'')::numeric,0)::float AS ord_amt,
              coalesce(NULLIF(a."ORD_BAL_AMT"::text,'')::numeric,0)::float AS ord_bal,
              coalesce(NULLIF(a."PAID_AMT"::text,'')::numeric,0)::float AS paid,
              coalesce(NULLIF(a."KASAR_AMT"::text,'')::numeric,0)::float AS kasar,
              (SELECT m."AC_NAME" FROM "AC_MAST" m WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE"
                  AND m."AC_CODE"::text=a."PAID_AC"::text LIMIT 1) AS paid_name,
              (SELECT e."EMP_NAME" FROM "EMP_MAST" e WHERE e.tenant_id=a.tenant_id AND e."CO_CODE"=a."CO_CODE"
                  AND e."EMP_CODE"=a."EMP_CODE" LIMIT 1) AS emp_name
         FROM "SL_ORD_ADJ" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
        ORDER BY a."SR_NO"`,
      complete.tenantId,
      complete.coCode,
      complete.lcCode,
      complete.coYear,
      complete.coBook,
      voucherNo,
    );
    // DISPLAY_DATA (:3308-3316): a voucher of tags alone has its rows in APR_DETL only.
    const head = rows[0] ?? (await tagVoucherHeadTx(tx, complete, voucherNo));
    if (!head) throw new OrderCancelValidationError(`order cancel voucher not found: ${voucherNo}`);
    const tags: OrderTagRow[] = await savedOrderCancelTagsTx(tx, complete, voucherNo);
    return {
      voucherNo,
      hiddenVoucherNo: text(head.HD_VCH_NO),
      mainUser: text(head.MAIN_USER),
      empCode: text(head.EMP_CODE),
      empName: text(head.emp_name),
      vchDate: toIsoDate(head.vch_date),
      vchTime: text(head.vch_time),
      version: await voucherVersionTx(
        tx,
        ORDER_CANCEL_WRITE_TABLES,
        versionKeyOf(complete, voucherNo),
      ),
      ...(await deleteFactsTx(tx, complete, [head])),
      tags,
      rows: rows.map((r): OrderCancelVoucherRow => {
        const paidAmt = round2(num(r.paid));
        const kasarAmt = round2(num(r.kasar));
        // The earlier single-order writer (ORD_SIGN 'D') kept its amounts in PAID_AMT and KASAR_AMT only.
        const legacy = text(r.ORD_SIGN) !== '-' && num(r.ord_amt) === 0;
        const adjAmt = legacy ? round2(paidAmt + kasarAmt) : round2(num(r.ord_amt));
        return {
          srNo: num(r.SR_NO),
          ordNo: text(r.ORD_NO),
          acCode: text(r.AC_CODE),
          acName: text(r.AC_NAME),
          ordYear: text(r.ORD_YRCD),
          ordBook: text(r.ORD_DBCD),
          ordHdVchNo: text(r.ORD_HD_VCH_NO),
          ordAmt: legacy && num(r.ord_bal) === 0 ? adjAmt : round2(num(r.ord_bal)),
          adjAmt,
          kasarAmt,
          paidAmt,
          paidAc: text(r.PAID_AC),
          paidAcName: text(r.paid_name),
          itDesc: text(r.IT_DESC),
        };
      }),
    };
  });
}

/** The header of a voucher that holds tags only, from its first APR_DETL row. */
async function tagVoucherHeadTx(
  tx: any,
  scope: CompleteFinanceScope,
  voucherNo: string,
): Promise<Record<string, unknown> | undefined> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT a."VCH_DATE"::text AS vch_date, to_char(a."VCH_TIME",'HH24:MI:SS') AS vch_time, a."HD_VCH_NO", a."MAIN_USER",
            a."EMP_CODE", (SELECT e."EMP_NAME" FROM "EMP_MAST" e WHERE e.tenant_id=a.tenant_id
               AND e."CO_CODE"=a."CO_CODE" AND e."EMP_CODE"=a."EMP_CODE" LIMIT 1) AS emp_name
       FROM "APR_DETL" a
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
      ORDER BY a."SR_NO" LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  return rows[0];
}

/** Lock the saved voucher, check the lock date and the version; nothing is changed before this passes. */
async function lockedVoucherTx(
  tx: any,
  scope: CompleteFinanceScope,
  requestedVoucherNo: number | string,
  expectedVersion: string,
  date: { requested: Date; check: boolean },
) {
  requireBookFamily(await configuredBookTx(tx, scope), 'ORDER CANCEL', 'order cancel');
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "ORD_NO","ORD_YRCD","ORD_DBCD",coalesce("ORD_AMT",0)::float AS used
       FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    formatVoucherNo(requestedVoucherNo),
  );
  const saved: SavedOrderUse = new Map();
  for (const r of rows) {
    const id = orderKeyOf({
      ordYear: text(r.ORD_YRCD),
      ordBook: text(r.ORD_DBCD),
      ordNo: text(r.ORD_NO),
    });
    saved.set(id, round2((saved.get(id) ?? 0) + num(r.used)));
  }
  const { identity } = await editIdentityTx(tx, {
    // A voucher of tags alone lives in APR_DETL (:3308-3316).
    table: rows.length ? 'SL_ORD_ADJ' : 'APR_DETL',
    scope,
    requestedVoucherNo,
    requestedDate: date.requested,
    checkRequestedDate: date.check,
  });
  await assertVoucherVersionTx(
    tx,
    ORDER_CANCEL_WRITE_TABLES,
    versionKeyOf(scope, identity.voucherNo),
    expectedVersion,
  );
  return { identity, saved };
}

export async function editOrderCancel(
  prisma: any,
  input: OrderCancelInput & { expectedVersion: unknown },
  requestedVoucherNo: number | string,
) {
  const expectedVersion = requiredVersion(input.expectedVersion);
  const shaped = checkShape(input.rows); // refuse before touching the saved voucher
  const scope = completeFinanceScope(input.scope);
  const date = requestedDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // TR_SL_ORD_ADJ.cs:3455 checks the year; editIdentityTx then checks the lock date of the saved and the new date.
    await assertFinanceVoucherDateTx(tx, scope, date);
    const { identity, saved: use } = await lockedVoucherTx(
      tx,
      scope,
      requestedVoucherNo,
      expectedVersion,
      {
        requested: date,
        check: true,
      },
    );
    const saved = { use, ...(await savedCancelTx(tx, scope, identity.voucherNo)) };
    // The orders' tags go back to "held by the order" before the rebuild picks them up again.
    await markOrderTagsTx(tx, scope, identity.voucherNo, 'N');
    await replaceWriteSetTx(
      tx,
      scope,
      identity.voucherNo,
      identity.hiddenVoucherNo,
      ORDER_CANCEL_WRITE_TABLES,
    );
    return writeOrderCancelTx(tx, scope, input, shaped, identity, saved);
  });
}

/**
 * BtnDelete_Click (TR_SL_ORD_ADJ.cs:3726-3756): lock date, then TAG_SALE back to 'N', then the hidden number, ledger,
 * day book, stock, SL_ORD_ADJ, APR_DETL, BAR_DETL and BAR_IDTL rows of the voucher. It writes no DELETE_DATA row.
 */
export async function deleteOrderCancel(
  prisma: any,
  input: { scope: VoucherScope; vchNo: number | string; expectedVersion: unknown },
): Promise<{ reversed: true }> {
  const expectedVersion = requiredVersion(input.expectedVersion);
  const scope = completeFinanceScope(input.scope);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const { identity } = await lockedVoucherTx(tx, scope, input.vchNo, expectedVersion, {
      requested: businessDate(),
      check: false,
    });
    await markOrderTagsTx(tx, scope, identity.voucherNo, 'N');
    await deleteVoucherWriteSetTx(tx, {
      tables: ORDER_CANCEL_WRITE_TABLES,
      key: { scope, voucherNo: identity.voucherNo },
      tempBook: { voucherNo: identity.hiddenVoucherNo },
    });
    return { reversed: true as const };
  });
}
