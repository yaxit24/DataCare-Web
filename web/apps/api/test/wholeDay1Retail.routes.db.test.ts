import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectNothingToRefresh, openShop, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  PERIOD1,
  retailDay,
  mrpDay,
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
    steps = [...retailDay(shop, books), ...unevenDay(shop, books), ...mrpDay(shop, books)];
  }, 60_000);
  afterAll(async () => shop?.close());

  const none = undefined as never;
  const names = [...retailDay(none, none), ...unevenDay(none, none), ...mrpDay(none, none)].map(
    (step) => step.name,
  );
  it.each(names)('%s', async (name) => {
    await steps.find((step) => step.name === name)!.run();
    await books.check(name);
  });

  it('a reopened bill shows the balance before it, a party box the balance of now', async () => {
    // MsAcBal before the bill's own date and time (TR_SALE.cs:14274): the opening of CUST1, not the bill in it.
    const { vchDate, vchTime } = await shop.ok('GET', '/sales/00002?coBook=SL');
    const asOf = `${String(vchDate).slice(0, 10)} ${vchTime}`;
    // MsAcBal counts credit up (DC_Main.cs:1463).
    expect((await shop.ok('GET', `/party/CUST1/balance?asOf=${asOf}`)).amount).toBe(-25000);
    const now = await shop.ok('GET', '/party/CUST1/balance');
    expect((now.sign === 'Dr' ? 1 : -1) * now.amount).toBeCloseTo(
      books.balances().money.get('CUST1')!,
      2,
    );
  });

  it('Tag Stock Out and All list a movement saved with no counter under counter 001, as after the desktop refresh', async () => {
    // Tag Opening leaves MAIN_STOCK.TBL_CODE blank, as the desktop's save does; the desktop's Data Refresh makes it '001'
    // (MS_UPDATE.cs:3047). The web has no Data Refresh (owner decision, 2 Jan 2027), so the report reads it as '001'.
    const stored = await shop.rows<{ t: string }>(
      `SELECT coalesce("TBL_CODE",'') t FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='DAY2' ORDER BY row_id LIMIT 1`,
    );
    expect(stored).toEqual([{ t: '' }]);
    for (const tab of ['all', 'out']) {
      const listed = await shop.ok('GET', `/reports/tag-stock?tab=${tab}&tagNo=DAY2&tblCode=001`);
      expect((listed.rows as unknown[]).length, tab).toBeGreaterThan(0);
    }
  });

  it('at the end of the day nothing of Data Refresh finds anything to put right', async () => {
    await expectNothingToRefresh(shop, [YEAR]);
  }, 300_000);
});
