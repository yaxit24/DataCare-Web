import { isBackupOnly, isLimitedShopState, SHOP_STATE_WORDS } from '@datacare/core';
import type { ShopStatus } from './shopConfig.js';

/**
 * What a shop may still do in its state (APP_MODE=saas). `read_only` is a shop whose time has run out: everything can be
 * looked up, printed, exported and backed up, and nothing can be saved. The open routes are listed by name, so a route
 * added later saves nothing there until somebody lists it. A read (GET) is always open:
 * `readsChangeNothing.db.test.ts` asks them and compares every table of the shop.
 */
export const OPEN_WHEN_READ_ONLY: ReadonlySet<string> = new Set([
  // The person, not the shop: signing out, the session, another company or year, one's own password.
  'POST /auth/login',
  'POST /auth/logout',
  'POST /auth/refresh',
  'POST /auth/password/change',
  'POST /auth/data-type',
  'POST /context/select',
  // Prints and sheets that send what stands on the screen.
  'POST /stock/tag-opening/:vchNo/print',
  'POST /stock/tag-opening/excel',
  'POST /stock/tag-print-screen/print',
  'POST /tour/excel',
  'POST /tour/return/excel',
  // Looking into a backup file. The restore itself saves and is closed.
  'POST /backup/restore/uploads',
  'PUT /backup/restore/uploads/:id',
  'DELETE /backup/restore/uploads/:id',
  'POST /backup/restore/preview',
]);

/**
 * `suspended` and `closed`: the data stays, and an administrator may come in and take it along. What is open besides the
 * backup is what it needs: the session, one's own password, and the choice of the company that is backed up.
 */
export const OPEN_FOR_THE_BACKUP: ReadonlySet<string> = new Set([
  'GET /me',
  'POST /auth/password/change',
  'GET /context/companies',
  'GET /context/locations',
  'GET /context/years',
  'POST /context/select',
  'GET /backup',
  'GET /backup/last',
]);

export interface ShopStateRefusal {
  error: 'shop-read-only' | 'shop-suspended' | 'shop-closed';
  message: string;
}

/** The refusal of one route for a shop in `status`, or null when it may be used. */
export function shopStateRefusal(
  status: ShopStatus | undefined,
  route: string,
  isAdmin: boolean,
): ShopStateRefusal | null {
  if (!isLimitedShopState(status)) return null;
  const open = isBackupOnly(status)
    ? isAdmin && OPEN_FOR_THE_BACKUP.has(route.replace(/^HEAD /, 'GET '))
    : OPEN_WHEN_READ_ONLY.has(route) || /^(GET|HEAD) /.test(route);
  return open
    ? null
    : {
        error: `shop-${status === 'read_only' ? 'read-only' : status}`,
        message: SHOP_STATE_WORDS[status],
      };
}

/** A right password, but the shop is suspended or closed and the user is not an administrator. */
export class ShopNotOpenError extends Error {
  constructor(readonly refusal: ShopStateRefusal) {
    super(refusal.message);
    this.name = 'ShopNotOpenError';
  }
}
