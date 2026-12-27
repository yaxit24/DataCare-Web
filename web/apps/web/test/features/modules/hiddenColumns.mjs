import assert from 'node:assert/strict';
import { ITEMS } from '../fixtures/catalogue.mjs';
import { showColumns } from './gridRows.mjs';

/**
 * C10: the Lite voucher grids have no "All columns" switch. A column the company hides is not on the screen, and the value it
 * holds on a saved voucher comes back unchanged when that voucher is saved again.
 */
/** The columns the installer hides (COL_MAST `YES_NO` 'N', docs/handbook/web/desktop-adaptations.md, column setup). */
const HIDDEN = {
  PURC_AC:
    'BagTot BagWt Com% ComAmt Con% ConRate Counter Design Ght% GhtWt LAmt Lbr% LRate Ltype Mrp NetFine OFine ORate PsWt RTyp SlvFine WthStk',
  'PURC RETURN': 'AvgAmt AvgRate BagWt ConRate GhtWt',
  SALES:
    'BagWt Counter Design EmpCod Fine Ght% GhtAmt GhtWt Lbr% LbrAmt LbrRate LDisc% LDiscAmt LotNo LType Mrp OthAmt PrCost RtWith Size Style Touch West%',
  'SALES RETURNE': 'Fine Ght% GhtWt LCode Style TagCost Touch West%',
  SALE_ORDER:
    'BagWt Color Counter DelDate Design Fine Ght% GhtWt Lbr% LbrAmt LbrRate LotNo LType Mrp OthAmt PrCost RtFix Size Touch West%',
  WH_ISU:
    'BagTot BagWt Color Con% ConRate Counter Design Fine Ght% GhtWt HmFine Lbr% LbrAmt LbrRate LessWt LotNo LTouch LType Mrp NetFine OFine ORate OthAmt PrCost Size SlvrFine TagNo Touch West%',
};
/** Written by every save, whatever the grid shows. */
const STAMPS = ['row_id', 'VCH_TIME', 'MAIN_USER', 'ADD_USER', 'OLD_SRNO', 'DATA_TRFR'];

/** The open voucher's first item row: the one that holds the item code. */
const itemRow = async (page) => {
  const row = await page.waitForFunction(
    (code) =>
      [...document.querySelectorAll('table tbody tr')].find((tr) =>
        [...tr.querySelectorAll('input')].some((input) => input.value.trim() === code),
      ),
    ITEMS.gold.code,
  );
  return row.asElement();
};
const columnsOf = (row) =>
  row.evaluate((tr) => tr.closest('table').querySelectorAll('thead th').length);

/**
 * One case: `enter(page)` opens the form with one gold line; every empty figure of the row that the operator may type is
 * filled while its column is on the screen, and saved (`again` names the button of an open voucher;
 * `leave` puts the stock back for the modules that follow; `rewritten`: cells the desktop's own save writes anew while their column is hidden). With the installer's setup the voucher is opened and saved again.
 */
export function hiddenColumnCase(
  C,
  { grid, table, book, source, enter, save, open, again, texts = {}, rewritten = {}, leave },
) {
  return C(
    'c10.hidden-columns-stay',
    'T04',
    'mutation',
    `${source}: a column the Column Setup hides has no width and keeps its value; there is no switch that shows it`,
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const stored = async (vchNo) => {
        const [row] = await ctx.rows(
          `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
          book,
          vchNo,
        );
        return JSON.parse(
          JSON.stringify(
            Object.fromEntries(Object.entries(row).filter(([key]) => !STAMPS.includes(key))),
          ),
        );
      };
      const numberOf = async (response) => {
        assert.ok(response.ok(), await response.text());
        return String((await response.json()).vchNo).padStart(5, '0');
      };
      await enter(page, ctx);
      const row = await itemRow(page);
      const all = await columnsOf(row);
      const filled = [];
      for (const cell of await row.$$('input:not([type="checkbox"])')) {
        const [free, name] = await cell.evaluate((el) => [
          !el.readOnly &&
            !el.disabled &&
            Number(el.value || 0) === 0 &&
            getComputedStyle(el).textAlign === 'right' &&
            !/amt|amount|tot|net|fine|tax|less|oth wt|ls wt|ps wt/i.test(
              el.getAttribute('aria-label') || el.dataset.cell || '',
            ),
          el.getAttribute('aria-label') || el.dataset.cell || '',
        ]);
        if (!free) continue;
        await cell.fill('1');
        filled.push(name);
      }
      const vchNo = await numberOf(await save(page));
      for (const [column, value] of Object.entries(texts))
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "${table}" SET "${column}"=$4 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          ctx.tenantId,
          book,
          vchNo,
          value,
        );
      const before = { ...(await stored(vchNo)), ...rewritten };
      const names = HIDDEN[grid].split(' ');
      return showColumns(
        ctx,
        grid,
        names,
        async () => {
          await page.reload();
          await open(page, vchNo);
          const left = await columnsOf(await itemRow(page));
          assert.ok(left < all, `${left} of ${all} columns with the installer's setup`);
          assert.equal(await page.getByText('All columns').count(), 0);
          await ctx.shot(page, 'hidden-columns');
          await numberOf(await save(page, again?.(vchNo)));
          const after = await stored(vchNo);
          const changed = Object.keys(before)
            .filter((key) => after[key] !== before[key])
            .map((key) => `${key} ${before[key]} -> ${after[key]}`);
          assert.deepEqual(changed, [], `the second save changed ${changed.join(', ')}`);
          await leave?.(page, vchNo);
          return {
            observation: `${all - left} columns hidden; ${filled.join(', ')} saved and kept`,
            expected: 'the same row after the second save',
            database: before,
            downstream: { columns: { all, left } },
          };
        },
        'N',
      );
    },
  );
}
