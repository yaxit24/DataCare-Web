import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openShop, type Shop } from './support/wholeDay.js';
import { addParties, DAY1, YEAR } from './support/wholeDayRetail.js';

/**
 * B352: a new voucher whose Vch Date was emptied was saved under the day of the save, without a word. The desktop reads
 * the box with Conversions.ToDate before it writes (TR_KR_ISU.cs:4914, TR_TAG_OPBL.cs:10578), which fails on an empty
 * one, so nothing is saved.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const loose = { itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, touch: 92 };
const VOUCHERS: [string, Record<string, unknown>][] = [
  ['/stock/tag-opening', { coBook: 'TOP', lines: [{ ...loose, tagNo: 'EMPTY1' }] }],
  [
    '/purchase-returns',
    { coBook: 'PRT', acCode: 'SUPP1', taxRatePct: 0, lines: [{ ...loose, rate: 6000 }] },
  ],
  ['/sales', { coBook: 'SL', acCode: 'CUST1', taxRatePct: 3, lines: [{ ...loose, rate: 6000 }] }],
  [
    '/wholesale-sales',
    { coBook: 'WHS', acCode: 'WHOL1', itType: 'G', lines: [{ ...loose, tagNo: 'N' }] },
  ],
];

(enabled ? describe : describe.skip)('B352: a voucher without its date', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop('empty-voucher-date', `${DAY1}T06:00:00Z`);
    await shop.openYear(YEAR);
    await addParties(shop);
  }, 60_000);
  afterAll(async () => shop?.close());

  it.each(VOUCHERS)('%s refuses it, new and changed, and saves nothing', async (url, body) => {
    const stock = async () =>
      (await shop.rows(`SELECT 1 FROM "MAIN_STOCK" WHERE tenant_id=$1`)).length;
    const before = await stock();
    const refused = await shop.call('POST', url, { ...body, vchDate: '' });
    expect([refused.status, JSON.parse(refused.body).message]).toEqual([400, 'Date Not Valid...']);
    expect(await stock()).toBe(before);
    // The same voucher with its date is saved.
    const saved = await shop.ok('POST', url, { ...body, vchDate: DAY1 });
    expect(await stock()).toBe(before + 1);
    // Opened again and emptied, it is refused as well and keeps its day.
    const at = `${url}/${Number(saved.vchNo)}?coBook=${body.coBook}&coYear=${YEAR}&lcCode=01`;
    const { version } = await shop.ok('GET', at);
    const change = { ...body, expectedVersion: version };
    const changed = await shop.call('PUT', at, { ...change, vchDate: '' });
    expect([changed.status, JSON.parse(changed.body).message]).toEqual([400, 'Date Not Valid...']);
    expect((await shop.ok('GET', at)).version).toBe(version);
    await shop.ok('PUT', at, { ...change, vchDate: DAY1 });
  });
});
