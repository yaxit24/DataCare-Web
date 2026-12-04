import assert from 'node:assert/strict';

/**
 * WP-M2G cases for Master → Item Opening (TR_ITM_OPBL), U223 of the Win(2) batch 4 findings, at the desktop reference
 * size 1366x768.
 *
 * Desktop: 17 grid columns, Sr to NetAmt (ItType is hidden), 450-2300 twips wide each (MSG_CLEAR,
 * TR_ITM_OPBL.cs:694-783: about 1130 px), all inside the 1366 px window, and the Total row under the grid ends with the
 * NetAmt total (MSG_TOT_FILL :995-1026). The web keeps the 232 px sidebar, so its panel is 1088 px wide at 1366x768:
 * the cells are tighter than the desktop's, while the columns, their order and the keyboard flow stay the desktop's.
 *
 * `h` carries the helpers of itemOpening.mjs.
 */
export function itemOpeningLayoutCases(h) {
  const { C, HEADERS, openScreen, loadType, cell } = h;
  const GRID = 'table[aria-label="Item opening grid"]';
  /** The geometry the cases read from the page: the grid panel, every header and total cell, and clipped inputs. */
  const geometry = (page) =>
    page.evaluate((selector) => {
      const table = document.querySelector(selector);
      const panel = table.parentElement;
      const box = panel.getBoundingClientRect();
      const edge = (element) => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right };
      };
      return {
        viewport: document.documentElement.clientWidth,
        panel: { ...edge(panel), scrollWidth: panel.scrollWidth, clientWidth: panel.clientWidth },
        width: box.width,
        headers: [...table.querySelectorAll('thead th')].map((th) => ({
          text: th.textContent.trim(),
          ...edge(th),
        })),
        totals: [...table.querySelectorAll('tfoot td')].map((td) => ({
          text: td.textContent.trim(),
          ...edge(td),
        })),
        // An input whose text is wider than its box shows a cut value.
        clipped: [...table.querySelectorAll('tbody input')]
          .filter((input) => input.scrollWidth > input.clientWidth)
          .map((input) => `${input.getAttribute('aria-label')}=${input.value}`),
      };
    }, GRID);
  return [
    C(
      'layout.fits-1366x768',
      'T01',
      'read-only',
      'TR_ITM_OPBL.cs:694-783 (17 columns Sr to NetAmt) and MSG_TOT_FILL :995-1026 (the Total row ends with the NetAmt total): at 1366x768 every column and the Total row are on screen with no sideways scroll, and a ten-character amount is not cut',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        await loadType(page, 'G');
        // Row 1 holds the widest values the cells carry in practice, worked out by the grid itself: 1,000.000 g of fine
        // gold at 7000.00 is 7000000.00, labour 500.00 a gram on the gross is 500000.00, other amount 99999.99, so the
        // net amount is 7599999.99 (ten characters in ItmAmt and NetAmt, nine in LbrAmt).
        await cell(page, 'Rtype', 1).press('Enter');
        for (const [header, value] of [
          ['Pcs', '1'],
          ['GrWt', '1000'],
          ['Touch', '100'],
          ['Rate', '7000'],
          ['LType', 'G'],
          ['LRate', '500'],
          ['OthAmt', '99999.99'],
        ]) {
          const input = cell(page, header, 1);
          await input.fill(value);
          await input.press('Enter');
        }
        const shown = {
          fine: await cell(page, 'Fine', 1).inputValue(),
          itmAmt: await cell(page, 'ItmAmt', 1).inputValue(),
          lbrAmt: await cell(page, 'LbrAmt', 1).inputValue(),
          netAmt: await cell(page, 'NetAmt', 1).inputValue(),
        };
        assert.deepEqual(shown, {
          fine: '1000.000',
          itmAmt: '7000000.00',
          lbrAmt: '500000.00',
          netAmt: '7599999.99',
        });
        const facts = await geometry(page);
        await ctx.shot(page, 'item-opening-1366x768');
        // The plan's check: the panel that holds the table does not scroll sideways.
        assert.ok(
          facts.panel.scrollWidth <= facts.panel.clientWidth,
          `the grid panel scrolls sideways: scrollWidth ${facts.panel.scrollWidth} > clientWidth ${facts.panel.clientWidth}`,
        );
        assert.deepEqual(
          facts.headers.map((header) => header.text),
          HEADERS,
          'the desktop columns, Sr to NetAmt',
        );
        // Every header, NetAmt included, sits inside the panel and inside the window.
        for (const header of facts.headers) {
          assert.ok(
            header.left >= facts.panel.left - 1 &&
              header.right <= facts.panel.right + 1 &&
              header.right <= facts.viewport,
            `${header.text} header (${Math.round(header.left)}-${Math.round(header.right)}) is outside the panel ${Math.round(facts.panel.left)}-${Math.round(facts.panel.right)} / window ${facts.viewport}`,
          );
        }
        // The Total row ends with the NetAmt total (the first gold item is the only one with an opening here).
        assert.equal(facts.totals.length, HEADERS.length);
        const netAmtTotal = facts.totals.at(-1);
        assert.ok(
          netAmtTotal.right <= facts.panel.right + 1 && netAmtTotal.right <= facts.viewport,
          'the NetAmt total is inside the panel',
        );
        const netAmts = await page
          .getByLabel(/^NetAmt row \d+$/)
          .evaluateAll((inputs) =>
            inputs.reduce((sum, input) => sum + Number(input.value || 0), 0),
          );
        assert.equal(
          netAmtTotal.text,
          netAmts.toFixed(2),
          'the NetAmt total is the sum of the rows',
        );
        assert.equal(netAmtTotal.text, '7599999.99');
        assert.deepEqual(facts.clipped, [], 'no value is cut by its cell');
        return {
          observation: `panel ${facts.panel.clientWidth}px, scrollWidth ${facts.panel.scrollWidth}; NetAmt header ends at ${Math.round(facts.headers.at(-1).right)} of ${facts.viewport}; NetAmt total ${netAmtTotal.text}; nothing clipped`,
          expected: {
            sidewaysScroll: false,
            columns: HEADERS.length,
            netAmtTotal: '7599999.99',
            clipped: [],
          },
        };
      },
    ),
    C(
      'layout.focus-scrolls-into-view',
      'T17',
      'read-only',
      'TR_ITM_OPBL.cs:1583-1670: Enter moves one cell right to NetAmt; where the window is narrower than the grid the panel scrolls and the cell holding the cursor stays on screen',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1000, height: 700 });
        await openScreen(page);
        await loadType(page, 'G');
        const before = await geometry(page);
        assert.ok(
          before.panel.scrollWidth > before.panel.clientWidth,
          'at 1000 px the grid is wider than its panel',
        );
        // The cursor starts on Rtype (:1672-1684); thirteen Enters walk Pcs, GrWt ... to NetAmt (:1583-1670).
        for (let step = 0; step < 13; step++) await page.keyboard.press('Enter');
        const at = await page.evaluate(() => {
          const active = document.activeElement;
          const panel = active.closest('table')?.parentElement;
          if (!panel) return null;
          const a = active.getBoundingClientRect();
          const p = panel.getBoundingClientRect();
          return {
            label: active.getAttribute('aria-label'),
            inside: a.left >= p.left - 1 && a.right <= p.right + 1,
            scrolled: panel.scrollLeft > 0,
          };
        });
        assert.deepEqual(at, { label: 'NetAmt row 1', inside: true, scrolled: true });
        return {
          observation: `the cursor is on ${at.label}, inside the panel after the panel scrolled`,
          expected: { label: 'NetAmt row 1', inside: true, scrolled: true },
        };
      },
    ),
  ];
}
