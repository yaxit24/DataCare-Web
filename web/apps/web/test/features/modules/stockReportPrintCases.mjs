import assert from 'node:assert/strict';
import * as data from './stockReportData.mjs';
import { C, onData } from './stockReportCases.mjs';
import { FIELD, button, dmy, openScreen, rowNames, run, totalRow } from './stockReportScreen.mjs';
import { pressPrint } from './stockReportZoomCases.mjs';
import { printRows } from '../printRows.mjs';

/** The prints of every button, the Safe print, and the Alt letters two buttons share (RP_STOCK.cs:4015-4232). */
const PERIOD = `${dmy(data.W1[0])} To ${dmy(data.W1[1])}`;
/** Button, printed file (extraction_output/rpt_xml), first words of the title (RP_STOCK.cs:4015-4038). */
const PRINTS = [
  ['Product', 'ProdStkRpt', 'Product Wise Stock From Date  '],
  ['Counter', 'TableStkGwtRpt', 'Counter Wise Stock From Date  '],
  ['Safe', 'SafeStkSumm', 'Safe Wise Stock From Date  '],
  ['Item', 'ItemStkRpt', 'Item Wise Stock From Date  '],
  ['Size', 'ItemStkRpt', 'Item Wise Stock From Date  '],
  ['Design', 'ItemStkRpt', 'Item Wise Stock From Date  '],
  ['Trading', 'ItemStkRpt', 'Item Wise Stock From Date  '],
];

/** Presses Print and gives the printed page: its file, title and the rows with their figures as numbers. */
async function printed(page) {
  const { url, response } = await pressPrint(page);
  assert.equal(response.status(), 200, await response.text());
  const html = await (await page.request.get(`${url}&format=html`)).text();
  // A zero of a total prints `-`.
  const rows = printRows(html).map(([kind, ...cells]) => ({
    kind,
    cells: cells.map((c) => (c === '-' ? '0' : c.replace(/,/g, ''))),
  }));
  // Closing pieces and net (the amount of an item sold by the piece) of every main total, by the names of the columns; the
  // counter print hides those (TableStkGwtRpt.xml:1248, U444) and has a total for each counter.
  const total = html.includes('data-template="TableStkGwtRpt"') ? 'counter-total' : 'main-total';
  const closing = [
    ...html.matchAll(new RegExp(`<tr[^>]* data-row="${total}"[^>]*>(.*?)</tr>`, 'gs')),
  ].map(([, line]) => ({
    cells: ['pcsCl', '(?:net|amt)Cl'].map((col) => {
      const text = new RegExp(`data-col="${col}">([^<]*)<`).exec(line)?.[1] ?? '';
      return text === '-' ? '0' : text;
    }),
  }));
  return {
    total,
    closing,
    file: /data-template="([^"]+)"/.exec(html)?.[1],
    title: /data-testid="print-title">([^<]*)</.exec(html)?.[1],
    rows,
  };
}
/** Closing pieces and weight of the grid's total line. */
const closing = async (page) => {
  const cell = (col) => totalRow(page).locator(`td[data-col="${col}"]`).innerText();
  return [await cell('closing-pcs'), await cell('closing-wt')].map((t) =>
    Number(t.replace(/,/g, '')),
  );
};
const sum = (rows, at) =>
  Math.round(rows.reduce((t, r) => t + Number(r.cells.at(at)), 0) * 1000) / 1000;

export const printCases = [
  C(
    'output.titles-by-dimension',
    'T16',
    'output',
    'RP_STOCK.cs:4015-4038 file and title of each button; :4224 the period',
    async (ctx) =>
      onData(ctx, async () => {
        const { page } = await ctx.session();
        await openScreen(page);
        const seen = [];
        for (const [name, file, title] of PRINTS) {
          await run(page, name);
          const print = await printed(page);
          assert.equal(print.file, file, name);
          assert.equal(print.title, `${title}${PERIOD}`, name);
          const totals = print.rows.filter((r) => r.kind === print.total);
          assert.ok(totals.length, `${name}: the print has rows`);
          assert.deepEqual(
            [sum(print.closing, 0), sum(print.closing, 1)],
            await closing(page),
            `${name}: the printed closing is the closing on screen`,
          );
          seen.push(`${name} ${file}`);
        }
        return {
          observation: `${seen.join(', ')}; every title and closing as on screen`,
          expected: { prints: PRINTS, period: PERIOD },
          output: Buffer.from(JSON.stringify(seen)),
        };
      }),
  ),
  C(
    'output.safe-summary-question',
    'T16',
    'output',
    'RP_STOCK.cs:4156-4167 "Safe Wise Summ Report": Yes prints SafeStkSumm; the file of No, SafeStkRpt, is not in the installation. desktop-adaptations.md "Print content (WP-R1H)": the web prints SafeStkSumm without asking',
    async (ctx) =>
      onData(ctx, async () => {
        const { page } = await ctx.session();
        await openScreen(page);
        await run(page, 'Safe');
        const safes = await rowNames(page);
        const print = await printed(page);
        assert.equal(await page.locator('[role="dialog"], [role="alertdialog"]').count(), 0);
        assert.equal(print.file, 'SafeStkSumm');
        // One line a safe, whatever its metals, and no other line (every other section is suppressed).
        assert.deepEqual(
          print.rows.filter((r) => r.kind !== 'end').map((r) => [r.kind, r.cells.at(-1)]),
          [...new Set(safes)].sort().map((safe) => ['main-total', safe]),
        );
        return {
          observation: `Print of Safe asks nothing and prints one line for ${[...new Set(safes)].join(', ')}`,
          expected: { file: 'SafeStkSumm', question: false },
          output: Buffer.from(JSON.stringify(print.rows)),
        };
      }),
  ),
  C(
    'keyboard.alt-accelerators',
    'T17',
    'read-only',
    'RP_STOCK.cs:1977, :1991, :2438, :2490, :2516, :2706 the letters I, S and C stand on two buttons each; an Alt letter presses the next one after the focused control (desktop-adaptations.md "Alt mnemonics (U127)")',
    async (ctx) =>
      onData(ctx, async () => {
        const { page } = await ctx.session();
        await openScreen(page);
        const picker = page.getByTestId('stock-item-picker');
        const focused = () =>
          page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent);
        const runs = async (key) => {
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/reports/stock-report' && r.ok(),
            ),
            page.keyboard.press(`Alt+${key}`),
          ]);
          return new URL(response.url()).searchParams.get('dimension');
        };
        const from = async (name) => {
          await button(page, name).focus();
          return name;
        };
        await page.locator(FIELD.from).focus();
        assert.equal(await runs('s'), 'safe');
        assert.equal(await runs('c'), 'counter');
        assert.equal(await focused(), FIELD.from.slice(1), 'the cursor stays');
        // The form's own keys G, I and P go to their button, with Alt too (RP_STOCK.cs:3954-3978).
        for (const [key, dimension, name] of [
          ['g', 'group', 'Group'],
          ['i', 'item', 'Item'],
          ['p', 'product', 'Product'],
        ]) {
          await page.locator(FIELD.from).focus();
          assert.equal(await runs(key), dimension);
          await page.waitForFunction((text) => document.activeElement?.textContent === text, name);
        }
        // On the first of the two, the letter goes on to the second, and from there round to the first.
        await from('Safe');
        assert.equal(await runs('s'), 'size');
        await from('Size');
        assert.equal(await runs('s'), 'safe');
        await page.locator(FIELD.type).selectOption('G');
        await from('Item');
        await page.keyboard.press('Alt+i');
        await picker.waitFor();
        assert.equal(await focused(), 'Item');
        await picker.getByRole('button', { name: 'Cancel', exact: true }).click();
        await from('InOut');
        assert.equal(await runs('i'), 'item');
        // Cancel empties the boxes.
        await page.locator(FIELD.tag).fill('X1');
        await from('Counter');
        await page.keyboard.press('Alt+c');
        await page.waitForFunction((tag) => document.querySelector(tag).value === '', FIELD.tag);
        return {
          observation:
            'I: Item, then InOut; S: Safe, then Size, then Safe; C: Counter, then Cancel; the cursor stays; G, I and P put it on their button',
          expected: { next: 'the next button after the focused control' },
        };
      }),
  ),
];
