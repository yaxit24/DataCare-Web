/**
 * G03 (WP-T1): an OLD ITEM SALES voucher with neither party fine nor item amount. Kept out of `karigar.ts` (size
 * ceiling). The book opens TR_PURC_HM when `MsPurcWithHmTax = 'Y'` (MDI_FORM.cs:7866), which refuses it
 * (TR_PURC_HM.cs:7769-7771); otherwise TR_PURC asks whether to save anyway (TR_PURC.cs:12891) and saves on Yes, which
 * the request states with `confirmNoPartyFine`.
 */
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/** The desktop texts, verbatim with the desktop's spelling. */
export const OLD_ITEM_SALE_MESSAGES = {
  /** TR_PURC.cs:12891, a Yes/No question; Yes saves. */
  confirmNoPartyFine: 'You Want Save Whout Party fine Value or item Amount Value',
  /** TR_PURC_HM.cs:7769-7771, a refusal. */
  hallmarkRefusal: 'Please Insert Party fine Value or item Amount Valeu and try....',
} as const;

/** Throws `refuse(message)` when the voucher holds no value and the desktop would not save it. */
export async function assertOldItemSaleHasValue(
  prisma: any,
  input: { scope: VoucherScope; confirmNoPartyFine?: boolean },
  value: number,
  Refusal: new (message: string) => Error,
): Promise<void> {
  if (value > 0) return;
  const behavior = await withTxBudget(prisma, input.scope.tenantId, 'read', (tx: any) =>
    resolveSettingsBehaviorTx(tx, input.scope),
  );
  if (behavior.purchaseWithHallmarkTax) throw new Refusal(OLD_ITEM_SALE_MESSAGES.hallmarkRefusal);
  if (input.confirmNoPartyFine !== true)
    throw new Refusal(OLD_ITEM_SALE_MESSAGES.confirmNoPartyFine);
}
