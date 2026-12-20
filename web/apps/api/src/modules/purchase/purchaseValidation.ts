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
