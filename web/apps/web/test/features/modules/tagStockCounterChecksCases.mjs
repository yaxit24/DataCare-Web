import assert from 'node:assert/strict';
import {
  TENANT,
  C,
  YEAR,
  iso,
  ui,
  caseNo,
  seedB,
  inStock,
  sumOf,
  openScreen,
  setDates,
  runMode,
  filterRows,
  RUN,
} from './tagStockShared.mjs';

/**
 * Tag Stock cases of work package WP-R1 (RP_TAG): no Location box in Lite (U128), the Counter print
 * (BtnDelete_Click, G56) and the Zero Tag Id and Tag Less 2 Time checks (G56). The helpers are in tagStockShared.mjs.
 */
export const counterCheckCases = [
  C(
    'entry.no-location-box',
    'T01',
    'read-only',
    'RP_TAG.cs:3311, :3701 tLcCode is visible only when DC_Main.MsLcBoxShow; MS_OPNCOMP.cs:1417-1428 sets it for edition E with several locations signed in at the head office, so Lite never shows it (U128)',
    async (ctx) => {
      const { page } = await ctx.session();
      const calls = [];
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (url.pathname === '/api/reports/tag-stock') calls.push(url);
      });
      await openScreen(page);
      // The screen's own filter row is drawn before anything is counted. The shell's header carries a Location
      // switcher of its own (Shell.tsx, shown once its lists load), so the box is looked for in the content area only.
      await page.getByLabel('Book', { exact: true }).waitFor();
      const content = page.locator('main.content');
      assert.equal(await content.locator('#ts-location').count(), 0, 'no Location box');
      assert.equal(
        await content.getByLabel('Location', { exact: true }).count(),
        0,
        'no Location label on the screen',
      );
      await setDates(page, iso(4, 1), iso(5, 31));
      await runMode(page, 'Stock Tag', 'stock');
      assert.equal(calls.length, 1, 'one report request');
      assert.equal(
        calls[0].searchParams.has('lcCode'),
        false,
        "the screen never names a location: the session location is the server's",
      );
      assert.equal(await page.locator('.msg.err').count(), 0, 'no error, so no raw scope code');
      // The Book selector the desktop keeps next to it is still there.
      await page.getByLabel('Book', { exact: true }).waitFor();
      // The action row gained Counter and Checks: every button and the first selector still sit inside 1366x768.
      await page.setViewportSize({ width: 1366, height: 768 });
      for (const name of [
        'Stock Tag',
        'Excel',
        'Print',
        'Summ',
        'Counter',
        'Checks',
        'Cancel',
        'Exit',
      ]) {
        const box = await page.getByRole('button', { name, exact: true }).boundingBox();
        assert.ok(
          box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1366 && box.y + box.height <= 768,
          `${name} is inside 1366x768: ${JSON.stringify(box)}`,
        );
      }
      const from = await page.locator('#ts-from').boundingBox();
      assert.ok(from && from.x + from.width <= 1366 && from.y + from.height <= 768, 'From fits');
      await page.setViewportSize({ width: 1600, height: 1000 });
      return {
        observation: 'no Location box; the report request carries no lcCode; no error text',
        expected: { locationBox: 0, lcCodeParam: false },
      };
    },
  ),
  C(
    'output.counter-print',
    'T16',
    'output',
    'RP_TAG.cs:3254-3330 BtnDelete_Click (caption Counter, :2336): after "\'Yes\' Then Counter Wise Summ Report?" Yes prints CntrTagSumRpt, No CntrTagStkRpt, titled "Counter Wise Tag Stock As on Date " + To (U290: the CRYSTAL_RPT O branch, NextDm RP_TAG.cs:3279-3286); the rows of the grid, grouped by counter (TABLE_NAME), product (PR_NAME) and item, with Tag Pcs (1 per tag), Item Pcs, Gross Wt, Net Wt and the item, product, counter and report totals (G56); the layout is that of extraction_output/rpt_xml/CntrTagStkRpt.xml and CntrTagSumRpt.xml',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx);
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "TABLE_MAST"(tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME")
         VALUES ($1,'01','01','C1','TS COUNTER ONE'),($1,'01','01','C2','TS COUNTER TWO')`,
        TENANT,
      );
      try {
        await openScreen(page);
        await setDates(page, iso(4, 1), iso(5, 31));
        await filterRows(page, seed.prefix);
        await runMode(page, 'Stock Tag', 'stock');
        // Tags 1, 2 and 5 sit in counter C1 (item TS1), tag 7 in C2 (item TS2): the rows the grid shows.
        const shown = inStock(seed, iso(5, 31));
        const inCounter = (c) => shown.filter((t) => t.ctr === c);
        const sums = (rows) => ({
          tags: rows.length,
          pcs: sumOf(rows, 'pcs'),
          gross: sumOf(rows, 'gwt'),
          net: sumOf(rows, 'nwt'),
        });
        const read = async (popup) => {
          await popup.waitForURL(/\/api\/reports\/tag-stock\/print/);
          await popup.getByTestId('print-title').waitFor();
          return popup.evaluate(() => ({
            template: document.body.dataset.template,
            title: document.querySelector('[data-testid="print-title"]').textContent,
            heads: [...document.querySelectorAll('thead th')].map((th) => th.textContent.trim()),
            rows: [...document.querySelectorAll('tr[data-row]')].map((tr) => ({
              kind: tr.dataset.row,
              cells: [...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim()),
            })),
          }));
        };
        const answer = async (yes) => {
          const questions = [];
          page.removeAllListeners('dialog');
          page.on('dialog', async (dialog) => {
            questions.push(dialog.message());
            await (yes ? dialog.accept() : dialog.dismiss());
          });
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            page.getByRole('button', { name: 'Counter', exact: true }).click(),
          ]);
          const doc = await read(popup);
          await popup.close();
          return { doc, questions };
        };
        const title = `Counter Wise Tag Stock As on Date ${ui(iso(5, 31))}`;
        // RTG-041: the To box as it stands names the print, without a new run (RP_TAG.cs:8618-8620, :8692).
        await setDates(page, iso(4, 1), iso(5, 30));
        assert.equal(
          (await answer(false)).doc.title,
          `Counter Wise Tag Stock As on Date ${ui(iso(5, 30))}`,
        );
        await setDates(page, iso(4, 1), iso(5, 31));
        // No: the detail print.
        const detail = await answer(false);
        assert.deepEqual(detail.questions, ["'Yes' Then Counter Wise Summ Report?"]);
        assert.equal(detail.doc.template, 'CntrTagStkRpt');
        assert.equal(detail.doc.title, title);
        assert.deepEqual(detail.doc.heads, [
          'TagNo',
          'Design',
          'Size',
          'Item Name',
          'Tag Pcs',
          'Item Pcs',
          'Gross Wt',
          'Net Wt',
        ]);
        const tagRows = detail.doc.rows.filter((r) => r.kind === 'tag');
        assert.deepEqual(
          tagRows.map((r) => r.cells[0]).sort(),
          shown.map((t) => t.tag).sort(),
          'every tag of the grid prints once',
        );
        // The fourth group of the template is TAG_NO, ascending (CntrTagStkRpt.xml:232, :238): inside an item the tags
        // print in TagNo order. The item's unlabelled sums line (Section10) is hidden (G204), so an item is told apart by
        // the Item Name column of its tag lines.
        const itemRuns = [];
        for (const r of detail.doc.rows) {
          if (r.kind !== 'tag') continue;
          const last = itemRuns.at(-1);
          if (last && last.item === r.cells[3]) last.tags.push(r.cells[0]);
          else itemRuns.push({ item: r.cells[3], tags: [r.cells[0]] });
        }
        assert.ok(itemRuns.length >= 2);
        for (const run of itemRuns)
          assert.deepEqual(
            run.tags,
            [...run.tags].sort(),
            'the tags of an item print in TagNo order',
          );
        const kinds = detail.doc.rows.map((r) => r.kind);
        assert.equal(kinds.filter((k) => k === 'counter').length, 2);
        // G204 (C7-11): no unlabelled item line follows the tags. Counter C1 holds three tags of one item, C2 one tag:
        // counter, product, the tags, the product total, the counter total, as the desktop's No print reads
        // (CntrTagStkRpt Area9 is EnableHideForDrillDown, C7-tag3-counter-no-viewer-desk.png).
        assert.equal(kinds.includes('item-total'), false, 'no item sums line in the detail print');
        assert.deepEqual(kinds, [
          'counter',
          'product',
          'tag',
          'tag',
          'tag',
          'product-total',
          'counter-total',
          'counter',
          'product',
          'tag',
          'product-total',
          'counter-total',
          'grand-total',
        ]);
        // Section11: the counter sums carry no label; the counters run in code order, so C1 is the first.
        const counterTotals = detail.doc.rows.filter((r) => r.kind === 'counter-total');
        assert.equal(counterTotals.length, 2);
        const c1 = counterTotals[0];
        assert.equal(c1.cells[0], '', 'the counter total line has no label');
        const one = sums(inCounter('C1'));
        assert.deepEqual(c1.cells.slice(1), [
          String(one.tags),
          String(one.pcs),
          one.gross.toFixed(3),
          one.net.toFixed(3),
        ]);
        const grand = sums(shown);
        const total = detail.doc.rows.find((r) => r.kind === 'grand-total');
        assert.deepEqual(total.cells.slice(1), [
          String(grand.tags),
          String(grand.pcs),
          grand.gross.toFixed(3),
          grand.net.toFixed(3),
        ]);
        assert.ok(
          detail.doc.rows.some(
            (r) => r.kind === 'product-total' && /TS Rings TOTAL :/.test(r.cells[0]),
          ),
        );
        // Yes: the summary print has the product lines (with their sums), no tags, no item line and no product total
        // (CntrTagSumRpt.xml Section8 and Section13 are suppressed, Section10 is hidden like the detail print's).
        const summary = await answer(true);
        assert.equal(summary.doc.template, 'CntrTagSumRpt');
        assert.equal(summary.doc.title, title);
        assert.equal(summary.doc.rows.filter((r) => r.kind === 'tag').length, 0);
        assert.equal(summary.doc.rows.filter((r) => r.kind === 'product-total').length, 0);
        assert.deepEqual(
          summary.doc.rows.map((r) => r.kind),
          [
            'counter',
            'product',
            'counter-total',
            'counter',
            'product',
            'counter-total',
            'grand-total',
          ],
          'counter, product line with its sums, counter sums, report total (C7-tag3-counter-yes-viewer-desk.png)',
        );
        const rings = summary.doc.rows.find(
          (r) => r.kind === 'product' && /TS Rings/.test(r.cells[0]),
        );
        assert.deepEqual(rings.cells.slice(1), [
          String(one.tags),
          String(one.pcs),
          one.gross.toFixed(3),
          one.net.toFixed(3),
        ]);
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => void dialog.accept());
        return {
          observation: `Counter prints ${tagRows.length} tags in ${detail.doc.rows.filter((r) => r.kind === 'counter').length} counters (${detail.doc.template}); the summary is ${summary.doc.template}`,
          expected: { detail: 'CntrTagStkRpt', summary: 'CntrTagSumRpt', title },
          output: Buffer.from(
            detail.doc.rows.map((r) => `${r.kind}: ${r.cells.join(' | ')}`).join('\n'),
          ),
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "TABLE_MAST" WHERE tenant_id=$1 AND "TABLE_CODE" IN ('C1','C2') AND "TABLE_NAME" LIKE 'TS COUNTER%'`,
          TENANT,
        );
      }
    },
  ),
  C(
    'check.zero-tag-id',
    'T03',
    'read-only',
    'RP_TAG.cs:10165-10185 chkZeroId_Click: the year rows of the session location whose tag id (VCH_SRNO) is 0, shown in the form grid (G56); the box sits in the difference panel (:2827)',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx, { only: ['1'] });
      const zero = `${seed.prefix}Z0`;
      // A six-character tag number with id 0 fits both arms of the desktop's UNION ALL (RP_TAG.cs:10180: VCH_SRNO = 0,
      // and LEN(TAG_NO) <= 6), so it is listed twice.
      const overlap = `OV${RUN}`;
      assert.equal(overlap.length, 6);
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TYPE",
           "BOOK_NAME","IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO")
         VALUES ($1,'01','01',$2,'TOP','0Z000',$3::date,'TO','TAG OPENING','TS1',$4,'C1','+',1,1.5,1.2,0),
                ($1,'01','01',$2,'TOP','0Z001',$3::date,'TO','TAG OPENING','TS1',$5,'C1','+',1,0.5,0.4,0)`,
        TENANT,
        YEAR,
        iso(4, 6),
        zero,
        overlap,
      );
      try {
        await openScreen(page);
        await page.getByRole('button', { name: 'Checks', exact: true }).click();
        const panel = page.getByTestId('tag-stock-checks');
        await panel.waitFor();
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/reports/tag-stock/checks',
          ),
          panel.getByLabel('Zero Tag Id', { exact: true }).check(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.equal(new URL(response.url()).searchParams.get('check'), 'zero-tag-id');
        const grid = page.getByTestId('tag-stock-check-grid');
        await grid.waitFor();
        const heads = await grid.locator('thead th').allInnerTexts();
        assert.ok(heads.includes('Tag No') && heads.includes('Tag Id'));
        const rows = await grid
          .locator('tbody tr')
          .evaluateAll((trs) =>
            trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
          );
        const mine = rows.filter((r) => r[heads.indexOf('Tag No')] === zero);
        assert.equal(mine.length, 1, 'the id-0 row of the case is listed once');
        assert.equal(mine[0][heads.indexOf('Tag Id')], '0');
        const twice = rows.filter((r) => r[heads.indexOf('Tag No')] === overlap);
        assert.equal(twice.length, 2, 'a row that fits both arms of the UNION ALL is listed twice');
        assert.deepEqual(twice[0], twice[1], 'the two lines are the same row');
        // The tag with a real id is not on the list.
        assert.ok(
          rows.every((r) => r[heads.indexOf('Tag No')] !== seed.tags[0].tag),
          'a tag with an id is not listed',
        );
        // The report grid is replaced while the check shows, and comes back when the box is cleared.
        assert.equal(await page.getByTestId('tag-stock-grid').count(), 0);
        await panel.getByLabel('Zero Tag Id', { exact: true }).uncheck();
        await grid.waitFor({ state: 'detached' });
        return {
          observation: `Zero Tag Id lists ${zero} once, ${overlap} twice (both arms) and not ${seed.tags[0].tag}`,
          expected: { listed: zero, twice: overlap },
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO" = ANY($2::text[])`,
          TENANT,
          [zero, overlap],
        );
      }
    },
  ),
  C(
    'check.tag-less-twice',
    'T03',
    'read-only',
    'RP_TAG.cs:9634-9645 chkDoubelTag_Click and :3154-3262 Dgv_Adj_Feel: a tag whose "-" movement appears twice, approvals not counted, listed row by row with Sr, TagNo, TagId, Book, BookName, VchNo, VchDate, RowSr, ItCode, TblCode and GrWt (G56)',
    async (ctx) => {
      const { page } = await ctx.session();
      const seed = await seedB(ctx, { only: ['1'] });
      const twice = `${seed.prefix}W1`;
      const once = `${seed.prefix}W2`;
      const id = 930000000000 + caseNo * 1000;
      const move = (tag, tagId, sign, book, vchNo, date, bookName) =>
        ctx.owner.$executeRawUnsafe(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
             "BOOK_NAME","IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO")
           VALUES ($1,'01','01',$2,$3,$4,1,$5::date,'X',$6,'TS1',$7,'C1',$8,1,3,2.5,$9::float8)`,
          TENANT,
          YEAR,
          book,
          vchNo,
          date,
          bookName,
          tag,
          sign,
          tagId,
        );
      await move(twice, id + 1, '+', 'TOP', 'W0000', iso(4, 5), 'TAG OPENING');
      await move(twice, id + 1, '-', 'SL', 'W0001', iso(4, 20), 'SALES');
      await move(twice, id + 1, '-', 'SL', 'W0002', iso(4, 21), 'SALES');
      await move(once, id + 2, '+', 'TOP', 'W0003', iso(4, 5), 'TAG OPENING');
      await move(once, id + 2, '-', 'SL', 'W0004', iso(4, 22), 'SALES');
      try {
        await openScreen(page);
        await page.getByRole('button', { name: 'Checks', exact: true }).click();
        const panel = page.getByTestId('tag-stock-checks');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/reports/tag-stock/checks',
          ),
          panel.getByLabel('Tag Less 2 Time', { exact: true }).check(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const grid = page.getByTestId('tag-stock-check-grid');
        await grid.waitFor();
        const heads = await grid.locator('thead th').allInnerTexts();
        assert.deepEqual(heads, [
          'Sr',
          'TagNo',
          'TagId',
          'Book',
          'BookName',
          'VchNo',
          'VchDate',
          'RowSr',
          'ItCode',
          'TblCode',
          'GrWt',
        ]);
        const rows = await grid
          .locator('tbody tr')
          .evaluateAll((trs) =>
            trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
          );
        const mine = rows.filter((r) => r[1].startsWith(seed.prefix));
        assert.deepEqual(
          mine.map((r) => [r[1], r[5], r[10]]),
          [
            [twice, 'W0001', '3.000'],
            [twice, 'W0002', '3.000'],
          ],
          'only the tag that left twice, one row per "-" movement',
        );
        assert.equal(mine[0][2], String(id + 1));
        assert.equal(mine[0][3], 'SL');
        return {
          observation: `Tag Less 2 Time lists ${twice} twice and not ${once}`,
          expected: { rows: 2 },
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO" IN ($2,$3)`,
          TENANT,
          twice,
          once,
        );
      }
    },
  ),
  C(
    'check.stale-answer',
    'T03',
    'read-only',
    'engineering-standards section 6 (an answer to an older request never replaces a newer selection); RP_TAG.cs:10165, :9638: one check at a time, clearing the box shows the report again',
    async (ctx) => {
      const { page } = await ctx.session();
      await openScreen(page);
      await page.getByRole('button', { name: 'Checks', exact: true }).click();
      const panel = page.getByTestId('tag-stock-checks');
      await panel.waitFor();
      // The server answers the first check at once, but the answer is held back until the second check has been
      // answered and shown. A screen that commits every answer would then swap the second grid for the first.
      let release;
      const held = new Promise((resolve) => {
        release = resolve;
      });
      let delivered;
      const lateAnswer = new Promise((resolve) => {
        delivered = resolve;
      });
      let seen = 0;
      await page.route('**/api/reports/tag-stock/checks*', async (route) => {
        seen += 1;
        if (seen > 1) return route.continue();
        const response = await route.fetch();
        await held;
        await route.fulfill({ response });
        delivered();
      });
      try {
        await panel.getByLabel('Zero Tag Id', { exact: true }).check();
        const grid = page.getByTestId('tag-stock-check-grid');
        await panel.getByLabel('Tag Less 2 Time', { exact: true }).check();
        await grid.waitFor();
        await page.waitForFunction(() =>
          [...document.querySelectorAll('[data-testid="tag-stock-check-grid"] thead th')].some(
            (th) => th.textContent.trim() === 'RowSr',
          ),
        );
        // Release the older answer and let the page take it in.
        release();
        await lateAnswer;
        await page.waitForTimeout(400);
        const heads = await grid.locator('thead th').allInnerTexts();
        assert.ok(heads.includes('RowSr'), `the Tag Less 2 Time grid is still shown: ${heads}`);
        assert.equal(seen, 2, 'one request per tick');
        assert.equal(await page.locator('.msg.err').count(), 0);
        // Clearing the box while a check is in flight drops that answer too: the report view comes back.
        await panel.getByLabel('Tag Less 2 Time', { exact: true }).uncheck();
        await grid.waitFor({ state: 'detached' });
        return {
          observation: 'an older check answer arriving late did not replace the newer selection',
          expected: { shown: 'Tag Less 2 Time', requests: 2 },
        };
      } finally {
        release();
        await page.unroute('**/api/reports/tag-stock/checks*');
      }
    },
  ),
];
