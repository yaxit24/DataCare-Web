import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import {
  as,
  COMPLETE,
  ITEM,
  dropItemStock,
  openScreen as openBalanceTransfer,
  runDataset,
  seedItemStock,
  withNextYears,
} from './balanceTransferShared.mjs';
import { M, assertFig, drill, gridRow, cellsOf, openScreen, run } from './stockReportScreen.mjs';

/**
 * Stock Report in a new year (B125, WP-C1F). The desktop's new year is a database of its own whose opening stock is
 * MAIN_STOCK rows dated the day before the year opens: the Item Stock carry's ITM_OPBL rows posted as 'ITOBL' rows
 * (Ac_Stock.cs:11-17 Itm_Opbl_Stk, BtmSchm.cs:2921-3002), which RP_STOCK adds up as the Opening of every report that
 * starts after them (RP_STOCK.cs:4284). The web keeps every year in one database and posts nothing for the carry (Q9),
 * so the year-scoped report builds the same opening rows (modules/shared/carriedStock.ts).
 *
 * The case runs the carry through Balance TrFr, switches the session to the Transfer Year the way the header does and
 * reads the report. The item is the Balance TrFr fixture's E2EBI: 10 in and 4 out in the closed year, 6 pcs, 60.300
 * gross and 58.950 net (balanceTransferShared.mjs seedItemStock), so the expected figures are those seeded rows' sum,
 * not anything read back from the report.
 */
const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dmy = (iso) => iso.split('-').reverse().join('/');

export const stockReportNewYearCases = [
  {
    id: 'stock-report.new-year-opens-with-carried-stock',
    group: 'T16',
    kind: 'output',
    applicable: true,
    source:
      'Ac_Stock.cs:11-17 Itm_Opbl_Stk posts the ITM_OPBL rows to MAIN_STOCK the day before the year opens; BtmSchm.cs:2921-3002 the carry; RP_STOCK.cs:4284 Opening = every signed row before From',
    requiredEvidence: ['browser', 'expected', 'output'],
    async run(ctx) {
      const { page } = await ctx.session(as(USERS.admin.user, 'sr-new-year'));
      await page.setViewportSize({ width: 1366, height: 768 });
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedItemStock(ctx, current, clDate);
        try {
          await openBalanceTransfer(page);
          const { response } = await runDataset(page, 'Item Stock');
          assert.equal(response.status(), 200, await response.text());
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          const year = next[0];
          await switchYear(page, year.year);
          const from = year.opDate;
          const to = addDays(from, 30);

          // The new year's report opens with the closing of the year before, with no voucher of its own.
          await openScreen(page, { from, to, itemType: 'G' });
          await run(page, 'Item');
          const row = gridRow(page, ITEM.name);
          await row.waitFor();
          const cells = await cellsOf(row);
          assertFig(
            cells,
            [6, 58.95, 0, 0, 0, 0, 0, 0, 0, 0, 6, 58.95],
            'Stock Report of the Transfer Year',
          );
          await ctx.shot(page, 'stock-report-new-year');

          // The Opening cell lists the carried row: one '+' row of 6 pcs dated the day before the year opens.
          const opening = await drill(page, ITEM.name, 'opening-pcs');
          assert.equal(opening.rows.length, 1, JSON.stringify(opening.rows));
          const [carried] = opening.rows;
          assert.deepEqual(
            [carried[M.pcs], carried[M.nwt], carried[M.sign], carried[M.date]],
            ['6', '58.950', '+', dmy(addDays(from, -1))],
          );

          // The shop corrects the carried opening (IOP-032): the new year opens with the corrected figures.
          await page.goto('/txn/item-opening');
          const type = page.getByLabel('Item Type', { exact: true });
          await type.selectOption('G');
          await type.press('Enter');
          await page.getByTestId('item-opening-loaded').waitFor();
          const codes = page.getByLabel(/^ItCode row \d+$/);
          let at = 0;
          for (let r = 1; r <= (await codes.count()) && !at; r++)
            if (
              (await page.getByLabel(`ItCode row ${r}`, { exact: true }).inputValue()) === ITEM.code
            )
              at = r;
          assert.ok(at, 'the carried item is on the Item Opening grid');
          for (const [column, value] of [
            ['Pcs', '7'],
            ['GrWt', '70'],
            ['NetWt', '69'],
          ]) {
            const box = page.getByLabel(`${column} row ${at}`, { exact: true });
            await box.fill(value);
            await box.press('Enter');
          }
          const [written] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/stock/item-opening/type/G' &&
                r.request().method() === 'PUT',
            ),
            page.getByRole('button', { name: 'Save', exact: true }).first().click(),
          ]);
          assert.equal(written.status(), 200, await written.text());
          await openScreen(page, { from, to, itemType: 'G' });
          await run(page, 'Item');
          await gridRow(page, ITEM.name).waitFor();
          const corrected = await cellsOf(gridRow(page, ITEM.name));
          assertFig(
            corrected,
            [7, 69, 0, 0, 0, 0, 0, 0, 0, 0, 7, 69],
            'Stock Report after the carried opening was changed',
          );
          return {
            observation: `${year.year} Stock Report of ${ITEM.code} from ${dmy(from)}: opening 6 pcs / 58.950 = closing; the Opening cell shows the carried row dated ${dmy(addDays(from, -1))}; 7 pcs / 69.000 after the opening is changed`,
            expected: {
              opening: { pcs: 6, net: 58.95 },
              closing: { pcs: 6, net: 58.95 },
              corrected: { pcs: 7, net: 69 },
            },
            output: Buffer.from(
              JSON.stringify({ cells, opening: opening.rows, corrected }, null, 2),
            ),
          };
        } finally {
          await dropItemStock(ctx);
        }
      });
    },
  },
];
