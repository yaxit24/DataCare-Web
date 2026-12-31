import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { answerBookList } from '../../bookList.mjs';
import { newRow } from './gridRows.mjs';
import { purchaseInvoiceSetup as P } from './purchaseInvoice.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { open as openWholesale } from './wholesaleSale.mjs';

/**
 * Z8: what one key costs in a long bill. A key is measured in the page, from its keydown until the frame that shows it is
 * drawn, so a frame's wait (up to 17 ms) is in every figure and the time of the test runner is in none.
 */
const wh = (page, name, row) => page.getByLabel(`${name} Issue line ${row + 1}`, { exact: true });
const FORMS = {
  Sales: {
    href: '/txn/sales',
    async open({ page }) {
      await S.openSales(page);
      await S.pickParty(page, PARTIES.local.code);
    },
    fill: (page, row) => S.fillLine(page, row, S.LINE_A),
    rate: (page, row) =>
      page.locator(`[data-grid-row="${row}"][data-grid-column="6"] input`).first(),
    row: (page) => newRow(page),
  },
  Purchase: {
    href: '/txn/purchase',
    async open({ page }) {
      await P.openPurchase(page);
      await P.pickSupplier(page, PARTIES.local.code);
    },
    fill: (page, row) => P.fillLine(page, row, P.LINE_G),
    rate: (page, row) => P.cell(page, row, P.COL.rate),
    row: (page) => newRow(page, page.getByTestId('purchase-line-grid').first()),
  },
  'Wh Sales': {
    href: '/txn/wholesale-sale',
    open: ({ ctx }) => openWholesale(ctx),
    async fill(page, row) {
      await wh(page, 'ItCode', row).fill(ITEMS.gold.code);
      await wh(page, 'ItCode', row).press('Escape');
      for (const [name, value] of [
        ['Pcs', '1'],
        ['GrWt', '5'],
        ['Touch', '91.6'],
      ])
        await wh(page, name, row).fill(value);
    },
    rate: (page, row) => wh(page, 'GrWt', row),
    row: (page) => newRow(page, page.getByRole('table', { name: 'Issue lines' })),
  },
};
const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

async function keyCost(page, box) {
  await box.focus();
  await page.evaluate(() => {
    window.keyTimes = [];
    window.keyWatch ??=
      (window.addEventListener(
        'keydown',
        () => {
          const from = performance.now();
          requestAnimationFrame(() => {
            const drawn = new MessageChannel();
            drawn.port1.onmessage = () => window.keyTimes.push(performance.now() - from);
            drawn.port2.postMessage(0);
          });
        },
        true,
      ),
      true);
  });
  await box.press('End');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(i % 2 ? 'Backspace' : '1');
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(200);
  return Math.round(middle((await page.evaluate(() => window.keyTimes)).slice(1)));
}

/** The grid scrolled so that a row lies half under the heading: whatever is on top at the heading's lower edge is a heading. */
const headingCovered = (page) =>
  page.evaluate(() => {
    const table = [...document.querySelectorAll('main table')].find(
      (t) => t.querySelectorAll('tbody input').length > 500,
    );
    const heads = [...table.querySelectorAll('thead th')];
    const box = table.querySelectorAll('tbody tr')[30].querySelector('input');
    box.scrollIntoView({ block: 'start' });
    return heads.flatMap((th) => {
      const at = th.getBoundingClientRect();
      const x = at.left + at.width / 2;
      const over = [0.2, 0.4, 0.6, 0.8].some((part) =>
        document.elementFromPoint(x, at.top + at.height * part)?.closest('tbody'),
      );
      return over ? [th.textContent] : [];
    });
  });

/** Beside another half-made entry only the slowest form is measured again; the other two were the same with and without. */
export const longBillCases = (C) =>
  Object.entries(FORMS).flatMap(([name, form]) =>
    (name === 'Wh Sales' ? [false, true] : [false]).map((waiting) =>
      C(
        `long-bill.${name.toLowerCase().replace(' ', '-')}${waiting ? '-while-another-waits' : ''}`,
        'T18',
        'read-only',
        `Z8: ${name} with 10, 30 and 60 lines${waiting ? ' while a second half-made entry waits' : ''}: what one key costs on the first and the last line`,
        async (ctx) => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await answerBookList(page);
          let at = { page, ctx };
          if (waiting) {
            const other = FORMS.Purchase;
            await other.open(at);
            for (let row = 0; row < 30; row++) {
              if (row) await other.row(page);
              await other.fill(page, row);
            }
            await page.locator(`nav a[href="${form.href}"]`).first().click();
            await page.waitForURL((url) => url.pathname === form.href);
            await page.waitForLoadState('networkidle');
            await page.waitForTimeout(700);
          } else at = { ...at, ...((await form.open(at)) ?? {}) };
          const grid = at.page;
          const found = {};
          let from = Date.now();
          for (let row = 0; row < 60; row++) {
            if (row) await form.row(grid);
            await form.fill(grid, row);
            if (![10, 30, 60].includes(row + 1)) continue;
            const line = Math.round(
              (Date.now() - from) / (row + 1 === 10 ? 10 : row + 1 - Object.keys(found).at(-1)),
            );
            found[row + 1] = {
              line,
              first: await keyCost(grid, form.rate(grid, 0)),
              last: await keyCost(grid, form.rate(grid, row)),
              boxes: await grid.locator('input,select').count(),
            };
            from = Date.now();
          }
          console.log(`Z8 ${name}${waiting ? ' +waiting' : ''} ${JSON.stringify(found)}`);
          // GitHub's machines are slower and shared; what counts is that a long bill does not run away.
          const limit = process.env.CI ? 200 : 100;
          const slowest = Math.max(found[60].first, found[60].last);
          assert.ok(slowest < limit, `a key took ${JSON.stringify(found)} ms`);
          const covered = await headingCovered(grid);
          assert.deepEqual(covered, [], 'a box of a scrolled row is drawn over the heading');
          return {
            observation: JSON.stringify(found),
            expected: { slowestKey: '< 100 ms', covered: [] },
          };
        },
      ),
    ),
  );
