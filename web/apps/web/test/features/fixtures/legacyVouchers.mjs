import assert from 'node:assert/strict';
import { LEGACY_VOUCHERS } from './catalogue.mjs';

const pad2 = (n) => String(n).padStart(2, '0');
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
};

/**
 * Create one legacy voucher (LEGACY_VOUCHERS in catalogue.mjs) through the product's own writer, with the login of the
 * page it is given, and return its voucher number. The case that asked for it then reopens and edits it on the screen.
 */
export async function seedLegacyVoucher(page, name) {
  const legacy = LEGACY_VOUCHERS[name];
  assert(legacy, `no legacy voucher named ${name}`);
  const response = await page.request.post(legacy.route, {
    data: { coBook: legacy.book, vchDate: today(), metal: legacy.metal, lines: legacy.lines },
  });
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}
