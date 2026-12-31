import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { openEveryWayShop, YEAR } from './support/everyWayShop.js';
import { FAMILY_HEADER_TABLE } from '../src/modules/shared/saveGuards.js';

/**
 * B393 over HTTP: the voucher reads of Sales, Purchase, Sales Return, Sales Order and Wh Sales carry what the screen's
 * Delete needs before it asks "Are You Sure To Delete This Voucher now?", as the Cash/Bank reads do (U122,
 * cashBankDeleteFacts.routes.db.test.ts):
 *
 *   lockDate    the company Lock Date as an ISO day ('' when unset);
 *   userDelete  the voucher's own USER_DELETE = 'Y' on every header row of it, the override the delete route honours for a
 *               user without the form's delete right (G22, saveGuards.voucherRightFlagTx; the desktop's
 *               `UsDelete != Y and UserDelete != Y`, TR_PURC.cs:13429, read from the voucher at :11850).
 *
 * With #723 the screens refuse a Delete before they ask; without `userDelete` they refused a voucher granted to the user.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';

/** [read path, book] of one saved voucher 00001 of each family in the shop's first year. */
const FAMILIES: Array<[string, string]> = [
  ['/sales', 'SL'],
  ['/purchases', 'PR'],
  ['/sales-returns', '346'],
  ['/sales-orders', 'SOR'],
  ['/wholesale-sales', 'WHS'],
];

(enabled ? describe : describe.skip)('B393 the voucher reads carry the delete facts', () => {
  let shop: Shop;
  /** The header table of a book, as the delete route's override reads it (BOOK_DATA.BOOK_TBL_NAME). */
  const tableOf = async (book: string) => {
    const [row] = await shop.rows<{ t: string | null; m: string }>(
      `SELECT NULLIF(btrim(coalesce("BOOK_TBL_NAME"::text,'')),'') t, upper(btrim(coalesce("MAIN_BOOK"::text,''))) m
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2 LIMIT 1`,
      book,
    );
    return String(row?.t ?? FAMILY_HEADER_TABLE[String(row?.m ?? '')] ?? '');
  };
  const readOf = async (path: string, book: string) =>
    shop.ok('GET', `${path}/00001?coBook=${encodeURIComponent(book)}`);

  beforeAll(async () => {
    shop = await openEveryWayShop('voucher-delete-facts');
    await shop.openYear(YEAR);
  }, 600_000);
  afterAll(async () => {
    if (shop) await shop.close();
  });

  it.each(FAMILIES)(
    "%s: userDelete follows the voucher's own USER_DELETE, and the Lock Date comes with it",
    async (path, book) => {
      const table = await tableOf(book);
      expect(table, `header table of ${book}`).not.toBe('');
      const set = (value: string) =>
        shop.exec(
          `UPDATE "${table}" SET "USER_DELETE"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"='00001'`,
          book,
          value,
        );
      expect(await set('N'), `rows of ${book} 00001 in ${table}`).toBeGreaterThan(0);
      const plain = await readOf(path, book);
      expect(plain.userDelete).toBe(false);
      expect(typeof plain.lockDate).toBe('string');
      await set('Y');
      try {
        expect((await readOf(path, book)).userDelete).toBe(true);
      } finally {
        await set('N');
      }
    },
    120_000,
  );

  it('the Lock Date is the company one, as the Cash/Bank reads give it', async () => {
    const installerLock = (
      JSON.parse(
        readFileSync(new URL('./fixtures/desktop-template/CO_SET.json', import.meta.url), 'utf8'),
      ) as Array<{ LOCK_DATE: string }>
    )[0]!.LOCK_DATE.slice(0, 10);
    const was =
      (
        await shop.rows<{ was: string | null }>(
          `SELECT "LOCK_DATE"::text was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        )
      )[0]?.was ?? null;
    expect((await readOf('/sales', 'SL')).lockDate).toBe(was ? installerLock : '');
    await shop.exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"='2026-03-30' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    );
    try {
      for (const [path, book] of FAMILIES)
        expect((await readOf(path, book)).lockDate, path).toBe('2026-03-30');
    } finally {
      await shop.exec(
        `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        was,
      );
    }
  });
});
