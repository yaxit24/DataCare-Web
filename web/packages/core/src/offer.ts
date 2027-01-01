/**
 * What the service offers: the one place the public pages and the sign-up read it from. The owner decides these values; until
 * then a price is null and the pages say that it is not announced. `operator` is who runs the service, as the law wants it named.
 */
export interface OfferPlan {
  name: string;
  /** Rupees without GST. */
  perMonth: number | null;
  perYear: number | null;
}
export const OFFER: {
  trialDays: number;
  plans: readonly OfferPlan[];
  operator: { name: string | null; address: string | null; email: string | null };
} = {
  trialDays: 14, // proposed; to be confirmed by the owner
  plans: [{ name: 'Lite', perMonth: null, perYear: null }],
  operator: { name: null, address: null, email: null },
};
