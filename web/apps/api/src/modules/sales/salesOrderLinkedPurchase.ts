import { round } from '@datacare/core';
import {
  deleteLinkedPurchasesForSaleTx,
  findLinkedPurchasesTx,
  type LinkedPurchaseRef,
} from '../purchase/linkedPurchase.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import {
  linkedOldPurchaseHook,
  linkedOldPurchaseRequest,
  oldMetalOff,
  purchaseRightCheck,
  type LinkedOldPurchaseRequest,
  type PurchaseRightCheck,
} from './linkedOldPurchaseSale.js';
import type { LinkedSaleHook } from './linkedOldMetal.js';
import type { OrderTender } from './salesOrderTender.js';
import { SaleValidationError, type SaleInput } from './sales.js';

/**
 * G06: the Sales Order's linked old-gold / old-silver (URD) purchase on a tax-invoice ('T') order book.
 *
 * Desktop (TR_SALE_ORD.cs:11158-11240, Lite NextDm :11127-11175): on a T book a changed amount in the totals grid's
 * Old Gold (row 6) or Old Silver (row 7) opens TR_PURC on the URD book 043 / 044 with the order's party and its number,
 * year and book as the purchase's SL_BILL_NO / SL_BILL_YRCD / SL_BILL_DBCD (MsSlBill, MsSlYrCd, MsSlDbCd; TR_PURC.cs
 * :14145-14146). The purchase's amount and net weight come back into rows 6 / 7 (:10010-10030), so the order saves
 * them as OLD_GL_AMT / OLD_GL and OLD_SL_AMT / OLD_SL (:9136-9144) and the advance includes them (:11368). A T book
 * never opens the in-bill old metal grid (MSG_OLD), so the order has no SL_PR_DETL rows and Order_Ledr no 07-10 legs:
 * the purchase's own ledger settles the party. Deleting the order deletes the purchases linked to it (:9708-9716).
 *
 * The sale's writer (linkedOldPurchaseSale.ts) does all of this for TR_SALE; the order reuses it with the order as
 * the "sale" key, in the order's transaction (the same deliberate deviation as the sale: one transaction, where the
 * desktop commits the purchase first).
 */
export function salesOrderLinkedHook(
  input: OrderLinkInput,
  raw: unknown,
  purchaseInput: (body: Record<string, any>) => Record<string, any>,
  session: Parameters<typeof purchaseRightCheck>[0],
  off?: unknown,
): LinkedSaleHook {
  return orderLinkedHook(
    input,
    linkedOldPurchaseRequest(raw, purchaseInput),
    purchaseRightCheck(session),
    oldMetalOff(off),
  );
}

/** The order fields the hook reads. */
export interface OrderLinkInput {
  scope: VoucherScope;
  acCode: string;
  acName?: string;
  vchDate?: unknown;
  mainUser?: unknown;
  oldMetalRows?: unknown;
}

/** The sale hook with the order as its "sale" and the order's in-bill old metal rows as the sale's exchange rows. */
export function orderLinkedHook(
  input: OrderLinkInput,
  request: LinkedOldPurchaseRequest | undefined,
  authorize: PurchaseRightCheck,
  off?: ReturnType<typeof oldMetalOff>,
): LinkedSaleHook {
  const rows = Array.isArray(input.oldMetalRows) ? (input.oldMetalRows as any[]) : [];
  const saleView = {
    scope: input.scope,
    acCode: input.acCode,
    acName: input.acName,
    vchDate: input.vchDate,
    mainUser: input.mainUser,
    oldGold: rows.map((row) => ({
      netWt: Number(row?.grossWt ?? 0) - Number(row?.otherWt ?? 0),
      amount: Number(row?.netAmt ?? 0),
    })),
  } as unknown as SaleInput;
  return linkedOldPurchaseHook(saleView, request, authorize, off);
}

/** A T order book takes old metal only through the linked purchase: the refusal when it would be typed instead. */
export const T_BOOK_OLD_METAL =
  'Old gold / silver on a tax-invoice (T) order book is taken through the linked URD purchase (Old Gold / Old Silver purchase): remove the old metal rows and amounts';

/**
 * Runs the hook under the order's number (create) or after the order's lock (edit), and puts the purchases' amounts
 * and weights in the order's Old Gold / Old Silver (OLD_GL_AMT, OLD_GL, OLD_SL_AMT, OLD_SL) and its advance.
 *
 * A T book never opens the in-bill grid MSG_OLD (TR_SALE_ORD.cs:11226-11232 reach it only on another book) and its
 * Old Gold / Old Silver amounts come only from the purchase (:10010-10030), so with no linked purchase a T order
 * refuses grid rows and a typed old gold / silver amount or weight (the request of an API client; the screen hides
 * the grid on a T book). Beside a linked purchase the hook itself refuses the rows.
 */
export async function applyOrderLinkedPurchasesTx(
  tx: any,
  input: {
    scope: VoucherScope;
    linkedHook?: LinkedSaleHook;
    oldGoldAmount?: unknown;
    oldGoldFine?: unknown;
    oldSilverAmount?: unknown;
    oldSilverFine?: unknown;
  },
  tender: OrderTender,
  voucherNo: string,
  previousHeader: Record<string, unknown> | undefined,
): Promise<void> {
  const linked = input.linkedHook
    ? await input.linkedHook(tx, voucherNo, !!previousHeader)
    : undefined;
  tender.linkedOld = linked
    ? {
        goldAmt: linked.goldAmt,
        goldWt: linked.goldWt,
        silverAmt: linked.silverAmt,
        silverWt: linked.silverWt,
      }
    : undefined;
  if (linked) return;
  const typed = [
    input.oldGoldAmount,
    input.oldGoldFine,
    input.oldSilverAmount,
    input.oldSilverFine,
  ].some((value) => Number(value ?? 0) !== 0);
  const saved = savedOldMetal(previousHeader);
  if (!tender.oldMetal.length && !saved && (tender.oldMetalSent || !typed)) return;
  const [book]: Array<{ t: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N' ORDER BY row_id LIMIT 1`,
    input.scope.tenantId,
    input.scope.coCode,
    input.scope.lcCode,
    input.scope.coBook,
  );
  if (
    String(book?.t ?? '')
      .trim()
      .toUpperCase() !== 'T'
  )
    return;
  // The saved amounts, or none, on an edit without rows: BILL_TOTAL leaves a T book's cells alone.
  if (saved && !tender.oldMetal.length) {
    tender.linkedOld = saved;
    return;
  }
  if (tender.oldMetal.length || (typed && !tender.oldMetalSent))
    throw new SaleValidationError(T_BOOK_OLD_METAL);
}

/**
 * The Old Gold / Old Silver cells of a saved order as its reopen fills them (NextDm TR_SALE_ORD.cs:8559-8569). On a T
 * book BILL_TOTAL does not sum them again (:11302-11333), so an order whose URD purchase is gone keeps its amounts and
 * its advance when it is saved again. OLD_GL holds the rate-cut fine too (:9143), which the save adds back.
 */
function savedOldMetal(header: Record<string, unknown> | undefined): OrderTender['linkedOld'] {
  if (!header) return undefined;
  const cell = (column: string) => Number(header[column] ?? 0) || 0;
  const cells = {
    goldAmt: cell('OLD_GL_AMT'),
    goldWt: Math.max(0, round(cell('OLD_GL') - cell('RCUT_FINE'), 3)),
    silverAmt: cell('OLD_SL_AMT'),
    silverWt: cell('OLD_SL'),
  };
  return Object.values(cells).some((value) => value !== 0) ? cells : undefined;
}

/** The order input detached for a session command: cloned, with its linked-purchase hook (a function) kept. */
export function detachOrderInput<T extends object>(input: T): T {
  const { linkedHook, ...plain } = input as T & { linkedHook?: LinkedSaleHook };
  return Object.assign(structuredClone(plain), linkedHook ? { linkedHook } : {}) as T;
}

/** TR_SALE_ORD.cs:9708-9716: the order's delete removes every purchase linked to it, by the exact SL_BILL_* key. */
export async function deleteOrderLinkedPurchasesTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
  deleteUser?: string,
): Promise<void> {
  await deleteLinkedPurchasesForSaleTx(
    tx,
    {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      saleBillNo: voucherNo,
      saleBillLc: scope.lcCode,
      saleBillYear: scope.coYear,
      saleBillBook: scope.coBook,
    },
    deleteUser,
  );
}

/** The purchases linked to the order (its edit and delete rebuild or remove them, so its old metal does not block). */
export async function orderLinkedPurchaseRefsTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
): Promise<LinkedPurchaseRef[]> {
  return findLinkedPurchasesTx(
    tx,
    {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      saleBillNo: voucherNo,
      saleBillLc: scope.lcCode,
      saleBillYear: scope.coYear,
      saleBillBook: scope.coBook,
    },
    { lock: false },
  );
}
