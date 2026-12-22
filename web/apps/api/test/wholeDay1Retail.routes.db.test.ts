import { afterAll, beforeAll, describe, it } from 'vitest';
import { openShop, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  PERIOD1,
  retailDay,
  unevenDay,
  YEAR,
  type Step,
} from './support/wholeDayRetail.js';

/**
 * Day 1: a retail day over the Lite menus through the real routes, the whole state compared after every voucher
 * (support/wholeDayBooks.ts `check`). The steps run in order on one company.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';

(enabled ? describe : describe.skip)('whole day 1: retail', () => {
  let shop: Shop;
  let books: DayBooks;
  let steps: Step[] = [];
  beforeAll(async () => {
    shop = await openShop('whole-day-1', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    books = new DayBooks(shop, PERIOD1);
    steps = [...retailDay(shop, books), ...unevenDay(shop, books)];
  }, 60_000);
  afterAll(async () => shop?.close());

  const none = undefined as never;
  const names = [...retailDay(none, none), ...unevenDay(none, none)].map((step) => step.name);
  it.each(names)('%s', async (name) => {
    await steps.find((step) => step.name === name)!.run();
    await books.check(name);
  });
});
