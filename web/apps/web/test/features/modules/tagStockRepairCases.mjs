import assert from 'node:assert/strict';
import { openTags, sellTag } from './inventoryFlows.mjs';
import {
  C,
  TENANT,
  iso,
  newLife,
  openScreen,
  purge,
  readGrid,
  runMode,
  seedB,
  setDates,
  tagsOf,
  filterRows,
} from './tagStockShared.mjs';

/**
 * Tag Stock (RP_TAG), WP-FX16: Adjust and F1 in TagNo (RTG-046, RTG-047, RTG-009), the voucher of a check's row
 * (RTG-048) and the sort by a column heading (RTG-028). The tags are opened and sold through their screens; then the
 * tag id of the sale is spoilt in the database, as old desktop data has it.
 */
const checkGrid = (page) => page.getByTestId('tag-stock-check-grid');
const tick = async (page, name) => {
  const panel = page.getByTestId('tag-stock-checks');
  if (!(await panel.count()))
    await page.getByRole('button', { name: 'Checks', exact: true }).click();
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/tag-stock/checks'),
    panel.getByLabel(name, { exact: true }).check(),
  ]);
  return response;
};
const idsOf = async (ctx, vchNo, tag) =>
  (
    await ctx.rows(
      `SELECT d."VCH_SRNO"::float8 AS line, m."VCH_SRNO"::float8 AS stock FROM "SL_DETL" d
         JOIN "MAIN_STOCK" m ON m.tenant_id=d.tenant_id AND m."CO_BOOK"=d."CO_BOOK" AND m."VCH_NO"=d."VCH_NO"
          AND m."TAG_NO"=d."TAG_NO" AND m."ITM_SIGN"='-'
        WHERE d.tenant_id=$1 AND d."VCH_NO"=$2 AND d."TAG_NO"=$3`,
      vchNo,
      tag,
    )
  )[0];
/** Two tags opened and sold through the screens, with the tag id of both sales spoilt. */
async function spoiltSales(ctx, page) {
  const life = newLife();
  const opened = await openTags(
    page,
    Array.from({ length: 2 }, () => ({ gross: '10.5', net: '10', touch: '91.6' })),
  );
  life.tags = opened.tagNos;
  life.vouchers.opening = opened.vchNo;
  const good = [];
  for (const tag of life.tags) {
    const vchNo = await sellTag(page, tag);
    life.vouchers.sales.push(vchNo);
    good.push(await idsOf(ctx, vchNo, tag));
  }
  for (const [i, tag] of life.tags.entries())
    for (const table of ['SL_DETL', 'MAIN_STOCK'])
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "${table}" SET "VCH_SRNO"=$3::float8 WHERE tenant_id=$1 AND "TAG_NO"=$2 ${
          table === 'MAIN_STOCK' ? `AND "ITM_SIGN"='-'` : ''
        }`,
        TENANT,
        tag,
        990000000001 + i,
      );
  return { life, good };
}

export const repairCases = [
  C(
    'check.adjust-and-f1-repair-the-tag-id',
    'T06',
    'mutation',
    'RP_TAG.cs:9875-9925 (Tag Less But Tag Id Diff), :9746-9857 (Adjust), :10669-10692 (F1 in TagNo), :10246-10300 (double click opens the voucher)',
    async (ctx) => {
      const { page } = await ctx.session();
      const { life, good } = await spoiltSales(ctx, page);
      const [first, second] = life.tags;
      const [saleOne, saleTwo] = life.vouchers.sales;
      try {
        const seen = await openScreen(page);
        assert.equal((await tick(page, 'Tag Less But Tag Id Diff')).status(), 200);
        const grid = checkGrid(page);
        await grid.getByRole('cell', { name: first, exact: true }).first().waitFor();
        assert.equal(
          (await grid.getByRole('cell', { name: second, exact: true }).count()) > 0,
          true,
        );

        const box = page.locator('#ts-tagno');
        const adjusted = () =>
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/reports/tag-stock/adjust',
          );
        await box.fill(first);
        const [one] = await Promise.all([adjusted(), box.press('F1')]);
        assert.equal(one.status(), 200, await one.text());
        await page.getByTestId('tag-stock-adjusted').getByText('Adjusted: 1').waitFor();
        assert.deepEqual(await idsOf(ctx, saleOne, first), good[0]);
        assert.equal((await idsOf(ctx, saleTwo, second)).line, 990000000002, 'the other tag stays');

        await tick(page, 'Tag Pcs And Sl Pcs Diff');
        assert.equal(
          await page.getByRole('button', { name: 'Adjust', exact: true }).isDisabled(),
          true,
        );
        await tick(page, 'Tag Less But Tag Id Diff');
        await grid.getByRole('cell', { name: second, exact: true }).first().waitFor();
        assert.equal(await grid.getByRole('cell', { name: first, exact: true }).count(), 0);
        const [all] = await Promise.all([
          adjusted(),
          page.getByRole('button', { name: 'Adjust', exact: true }).click(),
        ]);
        assert.equal(all.status(), 200, await all.text());
        await page.getByTestId('tag-stock-adjusted').waitFor();
        assert.deepEqual(await idsOf(ctx, saleTwo, second), good[1]);
        assert.deepEqual(
          [
            seen.filter((m) => m === 'Re Adjust This Tag...').length,
            seen.filter((m) => m === 'Tag Is Adjust...').length,
            seen.filter((m) => /^Adjust \d+ Tag Now\?$/.test(m)).length,
            // The desktop adds "Please First Data Refresh And Check"; the web's Adjust rewrites the stock row with the
            // line, and there is no Data Refresh (owner decision, 2 Jan 2027).
            seen.filter((m) => m === 'Tag Adjust Ok......').length,
          ],
          [1, 1, 1, 1],
        );
        return {
          observation: `F1 gave ${first} its tag id back, Adjust ${second}`,
          expected: { ids: good },
          database: {
            one: await idsOf(ctx, saleOne, first),
            two: await idsOf(ctx, saleTwo, second),
          },
          downstream: { sales: life.vouchers.sales },
        };
      } finally {
        await purge(ctx, life, page);
      }
    },
  ),
  C(
    'check.double-click-opens-the-voucher',
    'T03',
    'read-only',
    "RP_TAG.cs:10246-10300: a double click opens the row's voucher; a number under three characters is an item-wise opening with no screen",
    async (ctx) => {
      const { page } = await ctx.session();
      const { life } = await spoiltSales(ctx, page);
      try {
        await openScreen(page);
        await tick(page, 'Tag Less But Tag Id Diff');
        const cell = checkGrid(page).getByRole('cell', { name: life.tags[0], exact: true }).first();
        await cell.waitFor();
        await cell.dblclick();
        await page.waitForURL(
          (url) =>
            url.pathname === '/txn/sales' &&
            Number(url.searchParams.get('vchNo')) === Number(life.vouchers.sales[0]),
        );
        return {
          observation: `the row of ${life.tags[0]} opened sale ${life.vouchers.sales[0]}`,
          expected: '/txn/sales with the voucher',
        };
      } finally {
        await purge(ctx, life, page);
      }
    },
  ),
  C(
    'check.weight-diff-needs-the-out-list',
    'T03',
    'read-only',
    'RP_TAG.cs:9950-10010: the weight check compares the tags of the Out list on screen',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx, { only: ['3'] });
      const { tag, id } = seed.byN['3'];
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "MAIN_STOCK" SET "ITM_GWT"=3.9 WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "ITM_SIGN"='-'`,
        TENANT,
        tag,
      );
      await openScreen(page);
      assert.equal((await tick(page, 'Tag Wt And Sl Wt Diff')).status(), 400);
      await page
        .getByRole('alert')
        .filter({ hasText: 'Please Select Outword Tag List First And Try....' })
        .waitFor();
      await setDates(page, iso(4, 20), iso(4, 20));
      await page.getByLabel('Tag Wt And Sl Wt Diff', { exact: true }).uncheck();
      await runMode(page, 'Out Tag', 'out');
      assert.equal((await tick(page, 'Tag Wt And Sl Wt Diff')).status(), 200);
      const row = checkGrid(page)
        .locator('tbody tr')
        .filter({ has: page.getByRole('cell', { name: tag, exact: true }) });
      await row.waitFor();
      const cells = await row.locator('td').allInnerTexts();
      assert.deepEqual(cells.slice(1, 7), ['4.000', '3.900', '0.100', '3.800', '3.800', '0.000']);
      return { observation: `${tag} (${id}) came in 4.000 and went out 3.900`, expected: '0.100' };
    },
  ),
  C(
    'grid.click-on-a-heading-sorts',
    'T03',
    'read-only',
    'RP_TAG.cs:2430-2437: the grid sorts by the clicked column, first ascending, then descending; the Excel file follows the screen',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx);
      await openScreen(page);
      await setDates(page, iso(4, 5), iso(4, 10));
      await runMode(page, 'In Tag', 'in');
      await filterRows(page, seed.prefix);
      const byWeight = [...seed.tags].sort((a, b) => a.gwt - b.gwt).map((t) => t.tag);
      const own = tagsOf(await readGrid(page));
      const heading = page
        .getByTestId('tag-stock-grid')
        .getByRole('columnheader', { name: /^Grwt/ });
      await heading.click();
      assert.deepEqual(tagsOf(await readGrid(page)), byWeight);
      assert.equal(await heading.getAttribute('aria-sort'), 'ascending');
      await heading.click();
      assert.deepEqual(tagsOf(await readGrid(page)), [...byWeight].reverse());
      const [file] = await Promise.all([
        page.waitForRequest((r) => new URL(r.url()).pathname === '/api/reports/tag-stock.csv'),
        page.getByRole('button', { name: 'CSV', exact: true }).click(),
      ]);
      const csv = await (await page.request.get(file.url())).text();
      const listed = byWeight.map((tag) => csv.indexOf(tag));
      assert.ok(
        listed.every((at, i) => at > 0 && (i === 0 || at < listed[i - 1])),
        'file order',
      );
      await runMode(page, 'In Tag', 'in');
      assert.deepEqual(tagsOf(await readGrid(page)), own, 'a new list has its own order');
      return { observation: byWeight.join(' < '), expected: 'by gross weight, then reversed' };
    },
  ),
  C(
    'grid.heading-stays-in-view',
    'T03',
    'read-only',
    'As the desktop grid: the column headings stay in view while the rows are scrolled',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx);
      await openScreen(page);
      await setDates(page, iso(4, 5), iso(4, 10));
      await runMode(page, 'In Tag', 'in');
      await filterRows(page, seed.prefix);
      // A low window, so that these few rows are more than the list shows at once.
      await page.setViewportSize({ width: 1366, height: 200 });
      const seen = await page.getByTestId('tag-stock-grid').evaluate((box) => {
        box.scrollTop = box.scrollHeight;
        const head = box.querySelector('thead th').getBoundingClientRect();
        const view = box.getBoundingClientRect();
        const x = head.left + head.width / 2;
        box.scrollIntoView({ block: 'center' });
        const now = box.querySelector('thead th').getBoundingClientRect();
        const top = document.elementFromPoint(x, now.top + now.height / 2);
        return {
          scrolled: box.scrollTop,
          below: Math.round(head.top - view.top),
          onTop: top?.closest('th') !== null && top !== null,
        };
      });
      assert.ok(seen.scrolled > 0, `the list scrolls: ${JSON.stringify(seen)}`);
      assert.ok(
        seen.below >= 0 && seen.below <= 17,
        `the heading is in view: ${JSON.stringify(seen)}`,
      );
      assert.equal(seen.onTop, true, 'no row is drawn over the heading');
      return { observation: JSON.stringify(seen), expected: 'heading at the top of the list' };
    },
  ),
];
