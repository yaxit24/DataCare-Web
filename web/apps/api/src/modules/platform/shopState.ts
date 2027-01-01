import type { ShopStatus } from './shopConfig.js';

/**
 * What a shop may still do in its state (APP_MODE=saas). `read_only` is a shop whose time has run out: everything can be
 * looked up, printed, exported and backed up, and nothing can be saved. The open routes are listed by name, so a route
 * added later saves nothing there until somebody lists it. A read (GET) is always open: `readsChangeNothing.db.test.ts`
 * asks every one of them and compares every table of the shop.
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

export const READ_ONLY_WORDS =
  'This shop can only be read now. You can look up, print and back up everything, but nothing can be saved.';

export interface ShopStateRefusal {
  error: 'shop-read-only';
  message: string;
}

/** The refusal of one route for a shop in `status`, or null when it may be used. */
export function shopStateRefusal(
  status: ShopStatus | undefined,
  route: string,
): ShopStateRefusal | null {
  if (status !== 'read_only' || route.startsWith('GET ') || route.startsWith('HEAD ')) return null;
  if (OPEN_WHEN_READ_ONLY.has(route)) return null;
  return { error: 'shop-read-only', message: READ_ONLY_WORDS };
}
