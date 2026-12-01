import assert from 'node:assert/strict';
import { businessToday } from './businessClock.mjs';
import { LEGACY_VOUCHERS } from './catalogue.mjs';

/**
 * Create one legacy voucher (LEGACY_VOUCHERS in catalogue.mjs) through the product's own writer, with the login of the
 * page it is given, and return its voucher number. The case that asked for it then reopens and edits it on the screen.
 */
export async function seedLegacyVoucher(page, name) {
  const legacy = LEGACY_VOUCHERS[name];
  assert(legacy, `no legacy voucher named ${name}`);
  const response = await page.request.post(legacy.route, {
    data: {
      coBook: legacy.book,
      vchDate: businessToday(),
      metal: legacy.metal,
      lines: legacy.lines,
    },
  });
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}
