import type { EditionPolicy } from '@datacare/core';

/** What `platform.this_shop()` answers, as JSON. */
export interface ShopRow {
  shop_name: string;
  status: ShopStatus;
  plan: string;
  trial_ends_at: string | null;
  paid_until: string | null;
}
export type ShopStatus = 'trialing' | 'active' | 'grace' | 'read_only' | 'suspended' | 'closed';

export interface ShopConfig {
  readonly shopName: string;
  readonly status: ShopStatus;
  readonly plan: string;
  readonly trialEndsAt: string | null;
  readonly paidUntil: string | null;
  readonly edition: EditionPolicy;
}

/** Until another edition is certified every plan gets Lite. */
const LITE: EditionPolicy = Object.freeze({ code: 'L', beta: false });

/** The one place that says what a shop has (APP_MODE=saas). Read with the session on every request and never kept. */
export const shopConfig = (row: ShopRow): ShopConfig =>
  Object.freeze({
    shopName: row.shop_name,
    status: row.status,
    plan: row.plan,
    trialEndsAt: row.trial_ends_at,
    paidUntil: row.paid_until,
    edition: LITE,
  });
