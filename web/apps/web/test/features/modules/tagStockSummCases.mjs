import assert from 'node:assert/strict';
import {
  C,
  filterRows,
  inStock,
  iso,
  num,
  openScreen,
  readGrid,
  runMode,
  seedB,
  setDates,
  sumOf,
  ui,
} from './tagStockShared.mjs';

/**
 * Tag Stock Summ print (WP-R1 follow-up G206): RP_TAG `BtnSumm_Click` (:8755-8850) copies the tag rows of the grid on
 * screen (`Stk_Insert`, :8523) and, after "Product Wise Group Report", prints TagStkSummRpt (Yes) or TagStkItemSumRpt
 * (No). The layouts are read from extraction_output/rpt_xml/TagStkSummRpt.xml and TagStkItemSumRpt.xml and checked
 * against the desktop's previews (C7-rt-tag-summ-yes-viewer-desk.png, C7-rt-tag-summ-no-viewer-desk.png). The helpers
 * are in tagStockShared.mjs.
 */
export const summCases = [
  C(
    'output.summ-grouped',
    'T16',
    'output',
    'RP_TAG.cs:8836-8850 {{MsgBox("Product Wise Group Report")}} Yes -> TagStkSummRpt, No -> TagStkItemSumRpt; TagStkSummRpt.xml groups PR_CODE > GR_CODE > IT_CODE (:194-204) with the item footer, group footer, "<product> TOTAL :" and "TOTAL :", TagStkItemSumRpt.xml groups IT_TYPE > IT_NAME (:222-230) with "<type> TOTAL :"; the tag lines are hidden for drill-down; Tag Pcs is one per tag, Item Pcs is ITM_PCS (G206)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const seed = await seedB(ctx);
      await openScreen(page);
      await setDates(page, iso(4, 1), iso(5, 31));
      await filterRows(page, seed.prefix);
      await runMode(page, 'Stock Tag', 'stock');
      const grid = await readGrid(page);
      // Stock as on 31/05: tags 1, 2 and 5 of item TS1 (Ring, product TS Rings, group TS Group T1, type Gold) and tag 7
      // of item TS2 (Chain, TS Chains, TS Group T2, Silver).
      const shown = inStock(seed, iso(5, 31));
      const ofItem = (it) => shown.filter((t) => t.it === it);
      assert.equal(ofItem('TS1').length, 3, 'three tags of one item in stock');
      const sums = (rows) => [
        String(rows.length),
        String(sumOf(rows, 'pcs')),
        sumOf(rows, 'gwt').toFixed(3),
        sumOf(rows, 'nwt').toFixed(3),
      ];
      const ring = sums(ofItem('TS1'));
      const chain = sums(ofItem('TS2'));
      const all = sums(shown);
      // The product and group names are the masters' own (ensureMasters seeds them; another module may have made them first).
      const nameOf = async (table, codeColumn, nameColumn, code) =>
        (
          await ctx.rows(
            `SELECT "${nameColumn}" AS name FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "${codeColumn}"=$2`,
            code,
          )
        )[0].name;
      const rings = await nameOf('PRODUCT_MAST', 'PR_CODE', 'PR_NAME', 'T1');
      const chains = await nameOf('PRODUCT_MAST', 'PR_CODE', 'PR_NAME', 'T2');
      const ringGroup = await nameOf('GROUP_MAST', 'GR_CODE', 'GR_NAME', 'T1');
      const chainGroup = await nameOf('GROUP_MAST', 'GR_CODE', 'GR_NAME', 'T2');
      // The plan's Verify: totals equal the Stock Tag footer of the same screen.
      assert.deepEqual(all, [
        grid.footer.qty,
        grid.footer.pcs,
        num(grid.footer.grossWt).toFixed(3),
        num(grid.footer.netWt).toFixed(3),
      ]);

      const read = async (popup) => {
        await popup.waitForURL(/\/api\/reports\/tag-stock\/print/);
        await popup.getByTestId('print-title').waitFor();
        return popup.evaluate(() => ({
          template: document.body.dataset.template,
          title: document.querySelector('[data-testid="print-title"]').textContent,
          heads: [...document.querySelectorAll('thead b:not([data-section]):not([data-col])')].map(
            (b) => b.textContent,
          ),
          rows: [...document.querySelectorAll('tr[data-row]')].map((tr) => ({
            kind: tr.dataset.row,
            cells: [...tr.querySelectorAll('b')].map((c) => c.textContent.trim()),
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
          page.getByRole('button', { name: 'Summ', exact: true }).click(),
        ]);
        const doc = await read(popup);
        // The page number stands in the page's margin box (@page @top-right), which only paper and a PDF have.
        const css = await popup.evaluate(() => document.querySelector('style').textContent);
        assert.match(css, /@top-right\{content:"\\A" counter\(page\)/, 'the page number rule');
        const pdf = await popup.pdf({ preferCSSPageSize: true });
        await popup.close();
        return { doc, questions, pdf };
      };
      const title = `Tag Wise Stock Summary As on Date ${ui(iso(5, 31))}`;
      const heads = [
        'TagNo',
        'Design',
        'Size',
        'Item Name',
        'Tag Pcs',
        'Item Pcs',
        'Gross  Wt',
        'Net  Wt',
      ];

      // The item line prints its gross in two decimals, every total in three (C7-rt-tag-summ-yes-viewer-desk.png).
      const onItem = ([tags, pcs, gross, net]) => [tags, pcs, num(gross).toFixed(2), net];

      // Yes: TagStkSummRpt, product > group > item.
      const yes = await answer(true);
      assert.deepEqual(yes.questions, ['Product Wise Group Report']);
      assert.equal(yes.doc.template, 'TagStkSummRpt');
      assert.equal(yes.doc.title, title);
      assert.deepEqual(yes.doc.heads, heads);
      assert.deepEqual(
        yes.doc.rows.map((r) => [r.kind, ...r.cells]),
        [
          ['product', rings],
          ['group', ringGroup],
          ['item', 'TS1', 'TS Ring', ...onItem(ring)],
          ['group-total', ...ring],
          ['product-total', rings, 'TOTAL :', ...ring],
          ['product', chains],
          ['group', chainGroup],
          ['item', 'TS2', 'TS Chain', ...onItem(chain)],
          ['group-total', ...chain],
          ['product-total', chains, 'TOTAL :', ...chain],
          ['grand-total', 'TOTAL :', ...all],
        ],
        'product, group, the item line with Tag Pcs 3 = tags, the group, product and report totals',
      );
      assert.ok(
        yes.doc.rows.every((r) => r.kind !== 'tag'),
        'the tag lines are not listed (the Detail area is hidden for drill-down)',
      );

      // No: TagStkItemSumRpt, item type > item.
      const no = await answer(false);
      assert.equal(no.doc.template, 'TagStkItemSumRpt');
      assert.equal(no.doc.title, title);
      assert.deepEqual(no.doc.heads, heads);
      assert.deepEqual(
        no.doc.rows.map((r) => [r.kind, ...r.cells]),
        [
          ['item-type', 'Gold'],
          ['item', 'TS1', 'TS Ring', ...onItem(ring)],
          ['item-type-total', 'Gold', 'TOTAL :', ...ring],
          ['item-type', 'Silver'],
          ['item', 'TS2', 'TS Chain', ...onItem(chain)],
          ['item-type-total', 'Silver', 'TOTAL :', ...chain],
          ['grand-total', 'TOTAL :', ...all],
        ],
      );
      page.removeAllListeners('dialog');
      page.on('dialog', (dialog) => void dialog.accept());
      return {
        observation: `Yes: ${yes.doc.rows.length} lines (TS1 ${ring.join(' / ')}); No: ${no.doc.rows.length} lines; totals ${all.join(' / ')} equal the Stock Tag footer`,
        expected: { yes: 'TagStkSummRpt', no: 'TagStkItemSumRpt', totals: all, title },
        output: yes.pdf,
      };
    },
  ),
  C(
    'output.summ-follows-last-mode',
    'T16',
    'output',
    'RP_TAG.cs:8523 Stk_Insert copies the rows of the grid on screen, so Summ prints the rows of the last mode button (In Tag here), not always the stock (G206)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const seed = await seedB(ctx, { only: ['1', '2', '7'] });
      await openScreen(page);
      await setDates(page, iso(4, 1), iso(4, 7));
      await filterRows(page, seed.prefix);
      // In Tag: the creation rows dated 01/04 to 07/04. Tags 1 and 7 were made on 05/04, tag 2 on 10/04.
      await runMode(page, 'In Tag', 'in');
      const inGrid = await readGrid(page);
      const made = seed.tags.filter((t) => t.stk <= iso(4, 7));
      assert.equal(inGrid.rows.length, made.length);
      page.removeAllListeners('dialog');
      page.on('dialog', (dialog) => void dialog.accept());
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('button', { name: 'Summ', exact: true }).click(),
      ]);
      await popup.waitForURL(/\/api\/reports\/tag-stock\/print/);
      await popup.getByTestId('print-title').waitFor();
      const grand = await popup.evaluate(() =>
        [...document.querySelectorAll('tr[data-row="grand-total"] b')].map((c) =>
          c.textContent.trim(),
        ),
      );
      // The printed document itself is the output evidence: every line of the Summ print, with its checked figures.
      const printed = await popup.evaluate(() =>
        [...document.querySelectorAll('tr[data-row]')].map(
          (r) =>
            `${r.getAttribute('data-row')}: ${[...r.querySelectorAll('b')].map((c) => c.textContent.trim()).join(' | ')}`,
        ),
      );
      await popup.close();
      assert.deepEqual(grand, [
        'TOTAL :',
        String(made.length),
        String(sumOf(made, 'pcs')),
        sumOf(made, 'gwt').toFixed(3),
        sumOf(made, 'nwt').toFixed(3),
      ]);
      return {
        observation: `Summ after In Tag prints the ${made.length} tags of the grid: ${grand.join(' / ')}`,
        expected: { tags: made.length },
        output: Buffer.from(printed.join('\n')),
      };
    },
  ),
  C(
    'output.tag-summ-print-itmsumm',
    'T16',
    'output',
    'RP_TAG.cs:8528-8565 BtnPrint_Click and :8755-8790 BtnSumm_Click with RptType Tag Summ (cboRptType index 1): the summary grid is copied into TAG_STOCK_PRINT and printed as TagItmSumm with no question (G122); rpt_xml/TagItmSumm.xml: captions Code, Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt, one group per item type (@ItType Gold / Silver / ...) whose header carries the group sums, one line per grid row, "TOTAL :" equal to the grid footer',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await seedB(ctx);
      await openScreen(page);
      await setDates(page, iso(4, 1), iso(5, 31));
      await page.getByLabel('RptType', { exact: true }).selectOption('summ');
      await runMode(page, 'Stock Tag', 'stock');
      const grid = await readGrid(page);
      const dialogs = [];
      page.removeAllListeners('dialog');
      page.on('dialog', async (dialog) => {
        dialogs.push(dialog.message());
        await dialog.accept();
      });
      const read = async (button) => {
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('button', { name: button, exact: true }).click(),
        ]);
        await popup.waitForURL(/\/api\/reports\/tag-stock\/print/);
        await popup.getByTestId('print-title').waitFor();
        const doc = await popup.evaluate(() => ({
          template: document.body.dataset.template,
          title: document.querySelector('[data-testid="print-title"]').textContent,
          heads: [...document.querySelectorAll('thead b:not([data-section]):not([data-col])')].map(
            (b) => b.textContent.trim(),
          ),
          lines: [...document.querySelectorAll('tr[data-row]')].map((tr) => [
            tr.dataset.row,
            ...[...tr.querySelectorAll('b')].map((b) => b.textContent.trim()),
          ]),
        }));
        await popup.close();
        return doc;
      };
      const printed = await read('Print');
      const summ = await read('Summ');
      assert.deepEqual(dialogs, [], 'Summ in Tag Summ asks nothing');
      for (const doc of [printed, summ]) {
        assert.equal(doc.template, 'TagItmSumm');
        assert.equal(doc.title, `Tag Wise Stock Summary As on Date ${ui(iso(5, 31))}`);
        assert.deepEqual(doc.heads, [
          'Code',
          'Name',
          'Tag Pcs',
          'Item Pcs',
          'Gross  Wt',
          'Net  Wt',
        ]);
      }
      const items = printed.lines.filter((l) => l[0] === 'item');
      const types = printed.lines.filter((l) => l[0] === 'item-type');
      const grand = printed.lines.find((l) => l[0] === 'grand-total');
      assert.equal(items.length, grid.rows.length, 'one line per grid row');
      assert.ok(
        types.every((t) =>
          ['Gold', 'Silver', 'Pletinam', 'Diamond', 'Emitation', 'Real Stone', 'Other'].includes(
            t[1],
          ),
        ),
      );
      assert.ok(types.some((t) => t[1] === 'Gold') && types.some((t) => t[1] === 'Silver'));
      // the item-type headers add up to the report TOTAL, which equals the grid footer
      const col = (rows, i) => rows.reduce((a, r) => a + num(r[i]), 0);
      assert.equal(grand[1], 'TOTAL :');
      assert.equal(num(grand[2]), num(grid.footer.qty));
      assert.equal(num(grand[3]), num(grid.footer.pcs));
      assert.ok(Math.abs(num(grand[4]) - num(grid.footer.grossWt)) < 1e-6, 'TOTAL gross');
      assert.ok(Math.abs(num(grand[5]) - num(grid.footer.netWt)) < 1e-6, 'TOTAL net');
      assert.equal(col(types, 2), num(grand[2]));
      // The file prints the weights of an item type whole, so each may be half a gram off.
      assert.ok(
        Math.abs(col(types, 4) - num(grand[4])) <= types.length / 2,
        'type headers sum to TOTAL',
      );
      assert.deepEqual(summ.lines, printed.lines, 'Summ prints the same page as Print');
      return {
        observation: `TagItmSumm: ${types.map((t) => `${t[1]} ${t.slice(2).join('/')}`).join('; ')}; ${grand.slice(1).join(' / ')}`,
        expected: { rows: grid.rows.length, footer: grid.footer },
        output: Buffer.from(printed.lines.map((l) => l.join(' | ')).join('\n')),
      };
    },
  ),
];
