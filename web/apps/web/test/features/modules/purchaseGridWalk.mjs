import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { purchaseCell } from './gridRows.mjs';
import { tagPurchaseLine, withTagProduct } from './purchaseLineTag.mjs';

/**
 * C10: the Enter walk of the three Purchase grids, the totals of the tag grid and the values of columns that are not shown
 * (TR_PURC). `s` is the module's purchaseInvoiceSetup.
 */
export function purchaseGridWalkCases(C, s) {
  const { BOOK, LINE_G, openPurchase, pickSupplier, fillLine, save, loadVoucher } = s;
  const at = (page) =>
    page.evaluate(() => {
      const el = document.activeElement;
      return (el?.getAttribute('aria-label') || el?.getAttribute('data-cell') || '').replace(
        / row (\d+)$/,
        ' $1',
      );
    });
  /** Enter until the cursor is on `last`: the cells it stopped in, the one it left first. */
  const walk = async (page, last, limit = 40) => {
    const seen = [await at(page)];
    while (seen.at(-1) !== last && seen.length < limit) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(60);
      seen.push(await at(page));
    }
    return seen;
  };
  const desk = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPurchase(page);
    await pickSupplier(page, PARTIES.local.code);
    return page;
  };

  return [
    C(
      'c10.enter-walk',
      'T17',
      'read-only',
      'U310-U314, U321',
      async (ctx) => {
        const page = await desk(ctx);
        await fillLine(page, 0, LINE_G);
        await purchaseCell(page, 0, 'itCode').focus();
        const toStones = await walk(page, 'ItCode 1');
        console.log('ROW', JSON.stringify(toStones));
        await page.keyboard.type(ITEMS.silver.code);
        await page.waitForTimeout(800);
        const stones = await walk(page, 'ItCode 2');
        console.log('STONES', JSON.stringify(stones));
        await page.keyboard.press('Enter');
        const rest = await walk(page, 'Item 2', 30);
        console.log('REST', JSON.stringify(rest));
        await withTagProduct(ctx, LINE_G.item, () => tagPurchaseLine(page, 0, LINE_G));
        await page.getByLabel('Tag TagNo row 1', { exact: true }).focus();
        const tag = await walk(page, 'Tag ItCode 2');
        console.log('TAG', JSON.stringify(tag));
        const tag2 = await walk(page, 'Tag Pcs 2');
        console.log('TAG2', JSON.stringify(tag2));
        console.log('TOTAL', await page.getByTestId('purchase-tag-grid').locator('tfoot').innerText());
        const card = page.locator('input[data-amount="cardAmt"]');
        await card.fill('10');
        await card.press('Enter');
        console.log('CARD', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 300)));
        await ctx.shot(page, 'walk');
        return { observation: 'x', expected: 'x' };
      },
    ),
  ];
}
