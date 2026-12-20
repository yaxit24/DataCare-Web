export class PurchaseValidationError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'PurchaseValidationError';
  }
}

/**
 * B243: the plain Purchase screen (TR_PURC, PURC_WITH_HMTAX N, MDI_FORM.cs:7866-7890) has no hallmark boxes, so the
 * desktop has no text for this; the web names the setting that hides them.
 */
export const PURCHASE_NO_HALLMARK_MESSAGE =
  'Hallmark charge is not allowed: this company purchases without hallmark tax (Purchase With Hm Tax = N)';

/**
 * B243: with `PURC_WITH_HMTAX` N the Purchase menu opens TR_PURC on a PURCHASE book (MDI_FORM.cs:7866-7890), and TR_PURC
 * has no hallmark charge, hallmark GST or Hm Tax code (HM_AMT / HM_TAX_* are written only by TR_PURC_HM,
 * TR_PURC_HM.cs:7853-7856), so its voucher never reaches the HMEXP / hallmark-GST legs (Ac_Ledr.cs:440, :442 take
 * HM_AMT <> 0 / HM_TAX_AMT <> 0). The web refuses a hallmark value there instead of posting a leg the desktop cannot.
 * TAG PURCHASE (Tag Wise Purc, always TR_PURC_HM, MDI_FORM.cs:8540-8544) and setting Y are unchanged.
 */
export function assertNoPlainPurchaseHallmark(
  mainBook: string,
  behavior: { purchaseWithHallmarkTax: boolean },
  hmAmt: number,
  hmTaxCode: string,
  hmTaxPct: number | undefined,
): void {
  if (mainBook !== 'PURCHASE' || behavior.purchaseWithHallmarkTax) return;
  if (hmAmt !== 0 || hmTaxCode !== '' || Number(hmTaxPct ?? 0) !== 0) {
    throw new PurchaseValidationError(PURCHASE_NO_HALLMARK_MESSAGE);
  }
}
