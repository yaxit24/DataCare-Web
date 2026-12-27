import { openShop, type Shop } from './wholeDay.js';
import { DayBooks } from './wholeDayBooks.js';
import { addParties, retailDay, YEAR } from './wholeDayRetail.js';
import { DAY2, wholesaleDay } from './wholeDayWholesale.js';

export { YEAR };
export const NEXT = '2026-2027';
export const DAY3 = '2026-04-01';

/**
 * PRACTICAL-TEST.md E5: a shop with vouchers of every kind (the retail day and the wholesale day), closed, carried into
 * the next year with Balance TrFr, and one sale in the new year.
 */
export async function openEveryWayShop(name: string): Promise<Shop> {
  const shop = await openShop(name, '2026-03-30T06:00:00Z');
  await shop.openYear(YEAR);
  await addParties(shop);
  const books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
  for (const step of retailDay(shop, books)) await step.run();
  shop.setClock('2026-03-31T06:00:00Z');
  await shop.openYear(YEAR);
  for (const step of wholesaleDay(shop, books)) await step.run();
  await shop.ok('POST', '/years', {
    coYear: NEXT,
    opDate: DAY3,
    clDate: '2027-03-31',
    yearMonth: '04',
  });
  for (const button of ['ac-balance', 'item-stock', 'tag-stock'])
    await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
  shop.setClock('2026-04-01T06:00:00Z');
  await shop.openYear(NEXT);
  await shop.ok('POST', '/sales', {
    coBook: 'SL',
    acCode: 'CUST1',
    vchDate: DAY3,
    taxRatePct: 3,
    taxCode: '10',
    interState: false,
    lines: [{ itCode: 'ORG', pcs: 1, grossWt: 3, netWt: 3, rate: 6700 }],
  });
  return shop;
}
