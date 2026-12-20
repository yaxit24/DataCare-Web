import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';

/**
 * WP-S5 cases of the shared voucher shell at 1366x768 (voucher-shell module).
 * - U02: on the screens that are still taller than the window, the item grid scrolls inside its own box, as the
 *   desktop's grid does, instead of making the page grow.
 * - U14, U08: Hallmark Sale's Vch Date box is the typed date box, mVchDate (TR_SALE_HM.cs:3333-3340, TabIndex 1):
 *   Enter in Voucher No goes to it, Enter in it runs SetDate and goes on to the party code.
 * `C` builds a case, `open(ctx, path)` opens a route at 1366x768, `focused(page)` names the focused control.
 */
export function lastUiLeftoverCases({ C, open, focused }) {
  const GRID_BOX_SCREENS = [
    ['sales', '/txn/sales', 'TR_SALE.cs (the item grid inside the form)'],
    ['purchase', '/txn/purchase', 'TR_PURC.cs (the item grid inside the form)'],
    ['sales-order', '/txn/sales-order', 'TR_SALE_ORD.cs (the item grid inside the form)'],
    ['purchase-return', '/txn/purchase-return', 'TR_KR_ISU.cs (the item grid inside the form)'],
    ['sale-return', '/txn/sale-return', 'TR_SALE_RTN.cs (the item grid inside the form)'],
  ];
  return [
    ...GRID_BOX_SCREENS.map(([slug, route, source]) =>
      C(
        `grid-box.${slug}`,
        'T17',
        'read-only',
        `U02. ${source}: the item grid sits in a box with its own scroll and a height limit that follows the window, so rows added to it never push the action bar and totals off the page`,
        async (ctx) => {
          const page = await open(ctx, route);
          const facts = await page.evaluate(() => {
            const boxes = [...document.querySelectorAll('main.content *')]
              .filter((el) => {
                const style = getComputedStyle(el);
                return (
                  (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
                  style.maxHeight !== 'none' &&
                  el.querySelector('table.grid')
                );
              })
              .map((el) => ({
                max: parseFloat(getComputedStyle(el).maxHeight),
                height: el.getBoundingClientRect().height,
              }));
            return { boxes, window: window.innerHeight };
          });
          await ctx.shot(page, `grid-box-${slug}`);
          const box = facts.boxes[0];
          assert.ok(box, 'an item grid box with a height limit and its own scroll exists');
          const observation = `grid box max ${Math.round(box.max)} px at window ${facts.window} px, drawn ${Math.round(box.height)} px`;
          // The desktop's own item grid is 108 px tall with its own scroll (TR_SALE.cs:5059 MSG 1162x108); the box
          // is at least that, and less than the window.
          assert.ok(box.max >= 108 && box.max < facts.window, observation);
          assert.ok(box.height <= box.max + 1, observation);
          return { observation, expected: 'a bounded, scrolling item grid box' };
        },
      ),
    ),
    C(
      'hallmark-sale.vch-date-box',
      'T17',
      'read-only',
      'U08, U14. TR_SALE_HM.cs:3333-3340 mVchDate (TabIndex 1, mask 00/00/0000): the screen has the typed Vch Date box holding today; Enter in the empty Voucher box goes to it (DISPLAY_DATA focuses mVchDate), Enter in it runs SetDate and goes on to the party code',
      async (ctx) => {
        const page = await open(ctx, '/txn/hallmark-sale');
        const date = page.getByLabel('Vch Date', { exact: true });
        await date.waitFor();
        const [y, m, d] = businessToday().split('-');
        assert.equal(await date.inputValue(), `${d}/${m}/${y}`, 'the box holds today');
        assert.equal(await date.getAttribute('type'), null, 'not a native date picker');
        const voucher = page.getByLabel('Hallmark sale voucher', { exact: true });
        await voucher.focus();
        await voucher.press('Enter');
        for (let i = 0; i < 20 && (await focused(page)) !== 'Vch Date'; i++)
          await page.waitForTimeout(100);
        const fromVoucher = await focused(page);
        await date.fill('15/03/2026');
        await date.press('Enter');
        for (let i = 0; i < 20 && (await focused(page)) === 'Vch Date'; i++)
          await page.waitForTimeout(100);
        const placeholder = await page.evaluate(
          () => document.activeElement?.getAttribute('placeholder') ?? '',
        );
        const observation = `Enter in Voucher went to ${fromVoucher}; Enter in the date went to a box with hint "${placeholder}"; date shows ${await date.inputValue()}`;
        const expected =
          'Enter in Voucher went to Vch Date; Enter in the date went to a box with hint "search accounts… (F1)"; date shows 15/03/2026';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
  ];
}
