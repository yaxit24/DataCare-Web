import { watchLookups } from './lateAnswers.mjs';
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
    const answered = watchLookups(page);
    while (seen.at(-1) !== last && seen.length < limit) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(60);
      await answered(50);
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
      'TR_PURC.cs:6692-6709: Enter on Gross opens the stone grid, U310: whose Enter stops in every cell of the row and opens the next one (:5540-5680); U311: a blank stone ItCode goes back to Oth Wt and the item row runs to its last cell and a new row (:11640-11662); U321: Enter on KrCod opens the next tag row, whose TagNo is a stop (:10531-10549); U312: a tag row without a figure is not in Total Pcs; U313: Enter on Card Amt goes to Card A/c; U314, :12912: Narration takes 100 letters',
      async (ctx) => {
        const page = await desk(ctx);
        assert.equal(
          await page.getByLabel('Narration', { exact: true }).evaluate((el) => el.maxLength),
          100,
        );
        await fillLine(page, 0, LINE_G);
        await purchaseCell(page, 0, 'itCode').focus();
        const toStones = await walk(page, 'ItCode 1');
        await page.keyboard.type(ITEMS.silver.code);
        await page.waitForTimeout(800); // the item list of the typed code
        const stones = await walk(page, 'ItCode 2');
        await page.keyboard.press('Enter');
        const rest = await walk(page, '');
        await page.keyboard.press('Enter'); // from Net Amt, the last cell, which has no name either
        await page.waitForTimeout(200);
        const newLine = await page.evaluate(
          () => document.activeElement?.closest('tr')?.previousElementSibling != null,
        );
        await withTagProduct(ctx, LINE_G.item, () => tagPurchaseLine(page, 0, LINE_G));
        await page.getByLabel('Tag Counter row 1', { exact: true }).fill('001');
        await page.getByLabel('Tag TagNo row 1', { exact: true }).focus();
        const tag = await walk(page, 'Tag ItCode 2');
        const nextTag = await walk(page, 'Tag TagNo 2');
        const total = page.getByTestId('purchase-tag-grid').locator('tfoot');
        const pcs = await total
          .locator('td')
          .evaluateAll((cells) => cells.map((cell) => cell.textContent.trim()).filter(Boolean));
        const card = page.locator('input[data-amount="cardAmt"]');
        await card.fill('10');
        await card.press('Enter');
        const afterCard = await at(page);
        await ctx.shot(page, 'purchase-enter-walk');
        const seen = { toStones, stones, rest, newLine, tag, nextTag, afterCard };
        const row = (names, n = 1) => names.split(', ').map((cell) => (cell ? `${cell} ${n}` : ''));
        assert.deepEqual(seen, {
          toStones: row(', Item Name, Counter, Design, WthStk, Bag Wt, Pcs, Ps Wt, Gross, ItCode'),
          stones: [
            ...row(
              'ItCode, ItName, DmSfNo, Pcs, PcsWt, Weight, Con%, P/W, Rate, ItAmt, LbrRate, LbrAmt, NetAmt',
            ),
            'ItCode 2',
          ],
          rest: [
            ...row(
              'Oth Wt, Net Wt, Ghat %, Ghat Wt, Touch%, West %, Fine Wt, NetFine, Conv Rate, Conv %, Rate',
            ),
            ...row(
              'Metal Amt, Labour %, L Type, L Rate, L Amt, Oth Amt, Other Rate, Other Fine, MRP, Tot Amt',
            ),
            ...row('Comm %, Comm Amt, Line Tax %'),
            '',
          ],
          newLine: true,
          tag: [
            ...row('Tag TagNo, Tag Counter, Tag Design, Tag Size, Tag HuId, Tag Pcs, Tag GrWt'),
            ...row('ItCode, Tag LsWt, Tag NetWt, Tag LCode, Tag LType, Tag LbrRate, Tag LbrAmt'),
            ...row('Tag OthAmt, Tag PrCost, Tag Mrp, Tag Image, Tag KrCod'),
            'Tag ItCode 2',
          ],
          nextTag: ['Tag ItCode 2', 'Tag TagNo 2'],
          afterCard: 'Card A/c',
        });
        assert.equal(
          pcs.find((text) => /^\d+$/.test(text)),
          '1',
          `Total Pcs: ${pcs.join(' | ')}`,
        );
        return {
          observation: `item row ${[...toStones, ...rest].length} stops, stones ${stones.length}, tags ${tag.length}`,
          expected: 'the desktop order',
        };
      },
    ),
  ];
}
