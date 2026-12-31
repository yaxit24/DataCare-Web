import { authorizeForm, FormForbiddenError, type Principal } from './authorization.js';

/**
 * B389: the reads of the sale's Old Gold / Old Silver purchase window (web `LinkedOldPurchaseModal`). The desktop's
 * Old Gold cell of a sale or a sales order opens TR_PURC on 043 / 044 directly (TR_SALE.cs:18756-18834;
 * TR_SALE_ORD.cs:11127-11175), without the View check the Purchase menu makes (MDI_FORM.cs:7039), so a counter user
 * with the sale's right sees the whole purchase window: the item, its stock, the day's fine rates and every column.
 *
 * These reads keep their Purchase policy (routePolicy.ts) and also accept the View right of the Sales Invoice or the
 * Sales Order (cashBankRights.ts `formsRequired`), always in the session's company and location. What such a user gets
 * is only what the window draws (`purchaseWindowView`). The Purchase vouchers, their list, print and save stay on
 * Purchase alone.
 */
export const OLD_GOLD_WINDOW_READS: ReadonlySet<string> = new Set([
  '/purchases/item-info',
  '/purchases/entry-helps',
  '/purchases/next-lot-no',
  '/purchases/next-tag-no',
]);

/** The forms whose View right opens the window, beside Purchase's own. */
export const OLD_GOLD_WINDOW_FORMS: readonly string[] = [
  'Sales/Sales Invoice',
  'Sales/Sales Order',
];

/**
 * Whether the reader may open Purchase itself (an administrator, or the View right of `Purchase/Purchase Invoice`);
 * false: the reader came in through a sale's right and gets only what the Old Gold window draws.
 */
export async function opensPurchase(
  prisma: any,
  session: { tenantId: string; coCode: string; lcCode: string },
  principal: Principal | undefined,
): Promise<boolean> {
  if (!principal) return false;
  if (principal.isAdmin) return true;
  try {
    await authorizeForm(prisma, {
      tenantId: session.tenantId,
      coCode: session.coCode,
      lcCode: session.lcCode,
      principal,
      form: 'Purchase/Purchase Invoice',
      action: 'read',
    });
    return true;
  } catch (error) {
    if (error instanceof FormForbiddenError) return false;
    throw error;
  }
}

/**
 * `GET /purchases/entry-helps` as the Old Gold window draws it: the tax help and the grids' Column Setup, marked
 * `oldGoldWindowOnly` so that the Purchase screen, which opens on this read, treats it as no View right (MDI_FORM.cs:7039).
 */
export function oldGoldWindowHelps<
  T extends { taxes: unknown; columns: unknown; tagColumns: unknown; tagStoneColumns: unknown },
>(helps: T) {
  return {
    oldGoldWindowOnly: true as const,
    taxes: helps.taxes,
    columns: helps.columns,
    tagColumns: helps.tagColumns,
    tagStoneColumns: helps.tagStoneColumns,
  };
}
