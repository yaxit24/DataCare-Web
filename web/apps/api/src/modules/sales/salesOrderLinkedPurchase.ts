import {
  deleteLinkedPurchasesForSaleTx,
  findLinkedPurchasesTx,
  type LinkedPurchaseRef,
} from '../purchase/linkedPurchase.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import {
  linkedOldPurchaseHook,
  linkedOldPurchaseRequest,
  purchaseRightCheck,
  type LinkedOldPurchaseRequest,
  type PurchaseRightCheck,
} from './linkedOldPurchaseSale.js';
import type { LinkedSaleHook } from './linkedOldMetal.js';
import type { OrderTender } from './salesOrderTender.js';
import type { SaleInput } from './sales.js';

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
): LinkedSaleHook {
  return orderLinkedHook(
    input,
    linkedOldPurchaseRequest(raw, purchaseInput),
    purchaseRightCheck(session),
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
  return linkedOldPurchaseHook(saleView, request, authorize);
}

/**
 * Runs the hook under the order's number (create) or after the order's lock (edit), and puts the purchases' amounts
 * and weights in the order's Old Gold / Old Silver (OLD_GL_AMT, OLD_GL, OLD_SL_AMT, OLD_SL) and its advance.
 */
export async function applyOrderLinkedPurchasesTx(
  tx: any,
  hook: LinkedSaleHook | undefined,
  tender: OrderTender,
  voucherNo: string,
  isEdit: boolean,
): Promise<void> {
  const linked = hook ? await hook(tx, voucherNo, isEdit) : undefined;
  tender.linkedOld = linked
    ? {
        goldAmt: linked.goldAmt,
        goldWt: linked.goldWt,
        silverAmt: linked.silverAmt,
        silverWt: linked.silverWt,
      }
    : undefined;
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
