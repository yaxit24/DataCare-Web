import { lockDateIsoTx } from '../finance/cashBankLock.js';
import { voucherRightFlagTx } from './saveGuards.js';
import { withTxBudget } from './txBudget.js';

/**
 * B393: what a voucher screen's Delete needs to know before it asks, as the desktop's DISPLAY_DATA and form load have it:
 * the company Lock Date (`MsLockDt`) and the voucher's own USER_DELETE (`UsDelete`, read from the voucher, for example
 * TR_PURC.cs:11850; the check `UsDelete != Y and UserDelete != Y`, :13429). `userDelete` is the very flag the delete route
 * honours for a user without the form's delete right (G22, saveGuards.voucherRightFlagTx: 'Y' on every header row of the
 * voucher in its book's header table), so the screen never refuses what the route allows. The rule is the one of the
 * Cash/Bank reads (finance/cashBankLock.deleteFactsTx). The route still decides on the request.
 */
export interface VoucherDeleteFacts {
  lockDate: string;
  userDelete: boolean;
}

type Scope = {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear?: string;
  coBook?: string;
};

export async function voucherDeleteFactsTx(
  tx: any,
  scope: Scope,
  vchNo: unknown,
): Promise<VoucherDeleteFacts> {
  const lockDate = await lockDateIsoTx(tx, scope.tenantId, scope.coCode);
  if (!scope.coYear || !scope.coBook) return { lockDate, userDelete: false };
  const userDelete = await voucherRightFlagTx(
    tx,
    { ...scope, coYear: scope.coYear, coBook: scope.coBook },
    vchNo,
    'delete',
  );
  return { lockDate, userDelete };
}

/** A voucher read with the delete facts beside it (one more short read transaction). */
export async function withVoucherDeleteFacts<T extends object>(
  prisma: any,
  scope: Scope,
  vchNo: unknown,
  read: () => Promise<T>,
): Promise<T & VoucherDeleteFacts> {
  const voucher = await read();
  const facts = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    voucherDeleteFactsTx(tx, scope, vchNo),
  );
  return { ...voucher, ...facts };
}
