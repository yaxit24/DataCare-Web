import assert from 'node:assert/strict';
import { ITEMS } from '../fixtures/catalogue.mjs';
import { TENANT } from '../harness.mjs';

/**
 * WP-M2G cases for Tag Opening / Only Tag Entry (TR_TAG_OPBL), U227 of the Win(2) batch 4 findings, at 1366x768:
 * - The Enter order is the desktop's (MSG_CLEAR column list :5060-5230, TEXT_ENTRY_KeyDown :7606-10250,
 *   C4-tag-opening.md section 2): ItCode -> TagNo -> Counter -> Design -> Size -> Pcs -> GrWt, which hands over to the
 *   stone grid (:8909-8990, Enter on an empty stone ItCode or Esc returns to LsWt, :4331-4340, :11440-11463) -> LsWt ->
 *   NetWt -> LCode -> Touch -> Fine -> Lbr% -> LType -> LbrRate -> LbrAmt -> OthAmt -> Mrp, then the next row at ItCode.
 *   HuId stands after Size, PrCost before Mrp and KrCod after it, as the installer's column setup shows them; Fine is
 *   worked out, so it is no stop. Enter on a blank Counter opens its help (:8748-8771), so the walk types one.
 * - A column the company hides in its column setup (COL_MAST BOOK_NAME 'TAG_DETL', YES_NO 'N') is not in the grid and
 *   one it renames shows its new caption (:5385-5400).
 * - A new row's L Type is the company setting CO_SET.LBR_TYPE, G when blank (CommPassAdd :5555, the item pick :8174).
 * - Picking a labour code fills the labour cells by the first two characters of its category and locks them
 *   (LCode case 24 :8993-9062; MSG_EnterCell :5657-5780).
 * - The button is named Save (BtnSave).
 */
export function tagOpeningWpM2gCases(h) {
  const { C, openScreen, pick, grid, fillTag, reopen, removeVoucher, pad, OPEN_BOOK, GOLD } = h;
  const at1366 = async (page) => page.setViewportSize({ width: 1366, height: 768 });
  const focusedLabel = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
  const saveButton = (page) => page.getByRole('button', { name: 'Save', exact: true });
  /** Wait for a cell to show a value (the screen reads its company setup after it opens). */
  const showsValue = (page, label, value) =>
    page
      .waitForFunction(
        ([name, want]) => document.querySelector(`[aria-label="${name}"]`)?.value === want,
        [label, value],
        { timeout: 8000 },
      )
      .catch(() => {});
  const mainHeaders = async (page) =>
    (await page.locator('table.grid').first().locator('thead th').allInnerTexts()).map((t) =>
      t.trim(),
    );
  /** Press Enter (after typing, when given) and wait for the cursor to reach the cell the desktop moves to. */
  async function step(page, typed, expected) {
    if (typed != null) await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await page
      .waitForFunction(
        (label) => document.activeElement?.getAttribute('aria-label') === label,
        expected,
        { timeout: 3000 },
      )
      .catch(() => {});
    return focusedLabel(page);
  }
  async function saveNew(page) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/stock/tag-opening',
      ),
      saveButton(page).click(),
    ]);
    const body = await response.json();
    assert.equal(response.status(), 201, JSON.stringify(body));
    // U265: the save clears the form and names the saved voucher (TR_TAG_OPBL.cs:11133-11138).
    await page.getByText(`Saved — voucher #${body.vchNo}`, { exact: false }).first().waitFor();
    const menu = page.getByRole('dialog', { name: 'Print Menu' });
    if (await menu.count()) await menu.getByRole('button', { name: 'Exit', exact: true }).click();
    return { vchNo: pad(body.vchNo), tagNos: body.tagNos };
  }
  const settled = (page) => page.waitForTimeout(250);
  return [
    C(
      'wpm2g.enter-order-from-item-code',
      'T17',
      'read-only',
      'TR_TAG_OPBL.cs:5060-5230 and :7606-10250: from ItCode the cursor visits TagNo, Counter, Design, Size, HuId, Pcs, GrWt, the stone grid, LsWt, NetWt, LCode, Touch, Lbr%, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image (:5179-5181), KrCod and then the next row at ItCode, on Tag Opening and on Only Tag Entry',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        const expectedOrder = [
          'Tag no row 1',
          'Tag opening tblCode row 1',
          'Tag opening designNo row 1',
          'Tag opening itmSize row 1',
          'Tag opening hallmarkId row 1',
          'Tag opening pcs row 1',
          'Tag opening grossWt row 1',
          'ItCode row 1',
          'Tag opening lessWt row 1',
          'Tag opening netWt row 1',
          'Tag opening lbrCode row 1',
          'Tag opening touch row 1',
          'Tag opening lbrPct row 1',
          'Tag opening lbrType row 1',
          'Tag opening lbrRate row 1',
          'Tag opening lbrAmt row 1',
          'Tag opening othAmt row 1',
          'Tag opening karigarCost row 1',
          'Tag opening mrp row 1',
          'Tag opening image row 1',
          'Tag opening karigarName row 1',
          'Item code row 2',
        ];
        const walks = {};
        for (const tagGen of [false, true]) {
          await openScreen(page, { tagGen });
          await showsValue(page, 'Tag opening lbrType row 1', 'G');
          // The cursor is on the item cell: Enter on a typed code picks it and moves on to the tag number.
          await page.getByLabel('Item code row 1', { exact: true }).focus();
          const first = await focusedLabel(page);
          await pick(page, 'Item code row 1', GOLD);
          const seen = [first, await focusedLabel(page)];
          // [typed into the cell the cursor is on, the cell the cursor reaches on Enter]
          for (const [typed, expected] of [
            [null, 'Tag opening tblCode row 1'],
            ['001', 'Tag opening designNo row 1'],
            [null, 'Tag opening itmSize row 1'],
            [null, 'Tag opening hallmarkId row 1'],
            [null, 'Tag opening pcs row 1'],
            [null, 'Tag opening grossWt row 1'],
            ['5.25', 'ItCode row 1'],
            [null, 'Tag opening lessWt row 1'],
            ['0.25', 'Tag opening netWt row 1'],
            [null, 'Tag opening lbrCode row 1'],
            [null, 'Tag opening touch row 1'],
            [null, 'Tag opening lbrPct row 1'],
            [null, 'Tag opening lbrType row 1'],
            [null, 'Tag opening lbrRate row 1'],
            ['450', 'Tag opening lbrAmt row 1'],
            [null, 'Tag opening othAmt row 1'],
            [null, 'Tag opening karigarCost row 1'],
            [null, 'Tag opening mrp row 1'],
            [null, 'Tag opening image row 1'],
            [null, 'Tag opening karigarName row 1'],
            [null, 'Item code row 2'],
          ])
            seen.push(await step(page, typed, expected));
          assert.deepEqual(
            seen,
            ['Item code row 1', ...expectedOrder],
            `${tagGen ? 'Only Tag Entry' : 'Tag Opening'}: the cells the cursor visits`,
          );
          // What the cells worked out on the way: Net = Gr - Ls, L Type from the setting, LbrAmt = Gr x rate half to even.
          assert.equal(await grid(page, 'netWt', 1).inputValue(), '5.000');
          assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'G');
          assert.equal(await grid(page, 'lbrAmt', 1).inputValue(), '2362.00');
          assert.equal(
            await grid(page, 'lbrType', 2).inputValue(),
            'G',
            'the next row starts as G',
          );
          walks[tagGen ? 'onlyTagEntry' : 'tagOpening'] = seen;
        }
        await ctx.shot(page, 'enter-order-end');
        return {
          observation: `${walks.tagOpening.length - 1} Enters on each screen: ${walks.tagOpening.join(' > ')}`,
          expected: { order: ['Item code row 1', ...expectedOrder] },
        };
      },
    ),
    C(
      'wpm2g.item-help-on-blank-enter',
      'T04',
      'read-only',
      "TR_TAG_OPBL.cs:8101-8118: Enter on an item cell that holds no known code opens the item help over the Item Type's items by name with ItemNameL, ItCodeL and GroupL; a pick fills the cell and the next Enter moves on to the tag number",
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        const item = page.getByLabel('Item code row 1', { exact: true });
        await item.focus();
        await item.press('Enter');
        const help = page.getByRole('dialog', { name: 'Item code row 1 help' });
        await help.waitFor();
        const headers = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(headers, ['ItemName', 'ItCode', 'Group']);
        // The Item Type is Gold: the gold items, not the silver one, each with its group's name (GROUP_MAST).
        const [group] = await ctx.rows(
          `SELECT "GR_NAME" name FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"=$2`,
          ITEMS.gold.group,
        );
        const rows = await help
          .locator('tr[data-row]')
          .evaluateAll((trs) =>
            trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
          );
        assert.ok(
          rows.some(
            ([name, code, grName]) =>
              code === GOLD && name === ITEMS.gold.name && grName === group.name,
          ),
          `the gold item with its group ${group.name}`,
        );
        assert.ok(
          rows.every(([, code]) => code !== ITEMS.silver.code),
          'no silver item in the Gold help',
        );
        const names = rows.map(([name]) => name);
        assert.deepEqual(names, [...names].sort(), 'by name, as the desktop query orders them');
        // Choosing the gold item row fills the cell and leaves the cursor in it; Enter then goes on to Tag No.
        await page.keyboard.type(ITEMS.gold.name.toLowerCase());
        await help.locator('tr[data-code="' + GOLD + '"]').waitFor();
        await page.keyboard.press('Enter');
        await help.waitFor({ state: 'detached' });
        assert.equal(await item.inputValue(), GOLD);
        assert.equal(await focusedLabel(page), 'Item code row 1');
        const next = await step(page, null, 'Tag no row 1');
        assert.equal(next, 'Tag no row 1');
        return {
          observation: `help ${headers.join(' | ')} over ${rows.length} gold items; picked ${GOLD}; then ${next}`,
          expected: { headers: ['ItemName', 'ItCode', 'Group'], pick: GOLD, next: 'Tag no row 1' },
        };
      },
    ),
    C(
      'wpm2g.stone-grid-hand-off',
      'T17',
      'read-only',
      'TR_TAG_OPBL.cs:8909-8990 (Enter on GrWt moves to the stone grid), :4331-4340 (Enter on an empty stone ItCode returns to LsWt), :11440-11463 (Esc in the stone grid returns to the cell after GrWt): the stones shown are those of the tag row the cursor left',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '4', net: '4', touch: '91.6' });
        await fillTag(page, 2, { gross: '3', net: '3', touch: '91.6' });
        const seen = [];
        const heading = () =>
          page.getByTestId('tag-opening-stones').getByRole('heading', { level: 3 }).innerText();
        // Row 2's gross, Enter: the stone grid of tag row 2 takes the cursor.
        await grid(page, 'grossWt', 2).focus();
        seen.push(await step(page, null, 'ItCode row 1'));
        const second = await heading();
        assert.match(second, /tag row 2/, 'the stone grid belongs to the row the cursor left');
        // Esc returns to LsWt of that row.
        await page.keyboard.press('Escape');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Tag opening lessWt row 2',
          undefined,
          { timeout: 3000 },
        );
        seen.push(await focusedLabel(page));
        // An empty stone ItCode on Enter also returns to LsWt, for row 1.
        await grid(page, 'grossWt', 1).focus();
        seen.push(await step(page, null, 'ItCode row 1'));
        assert.match(await heading(), /tag row 1/);
        seen.push(await step(page, null, 'Tag opening lessWt row 1'));
        assert.deepEqual(seen, [
          'ItCode row 1',
          'Tag opening lessWt row 2',
          'ItCode row 1',
          'Tag opening lessWt row 1',
        ]);
        return {
          observation: `stone grid of ${second.replace(/\s+/g, ' ')}; cursor ${seen.join(' > ')}`,
          expected: { handOff: 'GrWt > stones > LsWt, Esc and empty Enter both return' },
        };
      },
    ),
    C(
      'wpm2g.company-column-setup',
      'T01',
      'read-only',
      'TR_TAG_OPBL.cs:5385-5400: a column the company hides (COL_MAST TAG_DETL, YES_NO N) is not in the grid and one it renames shows the new caption; the Enter order skips the hidden cells',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        // Touch, Fine and Lbr% are hidden on the desktop's own Lite company (the template's COL_MAST rows).
        const rows = [
          ['Touch', 'Touch', 'N'],
          ['Fine', 'Fine', 'N'],
          ['Lbr%', 'Lbr%', 'N'],
          ['Mrp', 'Sale Mrp', 'Y'],
        ];
        const cleanUp = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL'
               AND "COL_NAME" IN ('Touch','Fine','Lbr%','Mrp')`,
            TENANT,
          );
        await cleanUp();
        await openScreen(page);
        const plain = await mainHeaders(page);
        assert.deepEqual(plain, [
          'Item',
          'Tag No',
          'Ctr',
          'Design',
          'Size',
          'HuId',
          'Pcs',
          'Gross',
          'Ls Wt',
          'Net',
          'LCode',
          'Touch%',
          'Fine',
          'Lbr%',
          'LType',
          'LbrRate',
          'LbrAmt',
          'OthAmt',
          'PrCost',
          'MRP',
          'Image',
          'KrCod',
          '',
        ]);
        // With every column showing, the widest the row gets, the grid sits inside the work area without scrolling sideways.
        const room = await page
          .locator('fieldset[aria-label="Opening tag details"]')
          .evaluate((box) => ({ scrollWidth: box.scrollWidth, clientWidth: box.clientWidth }));
        assert.ok(
          room.scrollWidth <= room.clientWidth,
          `the grid scrolls sideways: ${room.scrollWidth} > ${room.clientWidth}`,
        );
        try {
          for (const [name, newName, yesNo] of rows)
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO")
               VALUES ($1,'01','TAG_DETL',$2,$3,'N',$4)`,
              TENANT,
              name,
              newName,
              yesNo,
            );
          // The grid takes the company's column setup from GET /stock/tag-opening/setup after it opens; the Mrp cell is
          // there before that answer, so wait for the answer and for the renamed caption before reading the headers.
          const setupRead = page.waitForResponse(
            (r) =>
              r.request().method() === 'GET' &&
              new URL(r.url()).pathname === '/api/stock/tag-opening/setup',
          );
          await openScreen(page);
          await setupRead;
          await page.getByLabel('Tag opening mrp row 1', { exact: true }).waitFor();
          await page
            .waitForFunction(
              () =>
                [...document.querySelectorAll('table.grid thead th')].some(
                  (th) => th.textContent?.trim() === 'Sale Mrp',
                ),
              null,
              { timeout: 8000 },
            )
            .catch(() => {});
          const configured = await mainHeaders(page);
          assert.deepEqual(configured, [
            'Item',
            'Tag No',
            'Ctr',
            'Design',
            'Size',
            'HuId',
            'Pcs',
            'Gross',
            'Ls Wt',
            'Net',
            'LCode',
            'LType',
            'LbrRate',
            'LbrAmt',
            'OthAmt',
            'PrCost',
            'Sale Mrp',
            'Image',
            'KrCod',
            '',
          ]);
          for (const hidden of ['touch', 'lbrPct'])
            assert.equal(await grid(page, hidden, 1).count(), 0, `${hidden} is hidden`);
          assert.equal(
            await page.getByTestId('tag-opening-fine-row-1').count(),
            0,
            'Fine is hidden',
          );
          // The cursor passes from NetWt over the hidden cells.
          await grid(page, 'netWt', 1).focus();
          const seen = [];
          for (const expected of [
            'Tag opening lbrCode row 1',
            'Tag opening lbrType row 1',
            'Tag opening lbrRate row 1',
            'Tag opening lbrAmt row 1',
            'Tag opening othAmt row 1',
            'Tag opening karigarCost row 1',
            'Tag opening mrp row 1',
          ])
            seen.push(await step(page, null, expected));
          assert.deepEqual(seen, [
            'Tag opening lbrCode row 1',
            'Tag opening lbrType row 1',
            'Tag opening lbrRate row 1',
            'Tag opening lbrAmt row 1',
            'Tag opening othAmt row 1',
            'Tag opening karigarCost row 1',
            'Tag opening mrp row 1',
          ]);
          await ctx.shot(page, 'column-setup');
          return {
            observation: `headers ${configured.filter(Boolean).join(' | ')}; cursor ${seen.join(' > ')}`,
            expected: { hidden: ['Touch%', 'Fine', 'Lbr%'], renamed: { MRP: 'Sale Mrp' } },
          };
        } finally {
          await cleanUp();
        }
      },
    ),
    C(
      'wpm2g.full-grid-continues-the-row',
      'T17',
      'read-only',
      'TR_TAG_OPBL.cs:5060-5230: the columns the main row does not show (the karigar block, hallmark ids, order and manufacturing links) follow the last of its cells in the Full grid; LCode, LType and LbrAmt are in the main row and no longer repeat there',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await page.getByTestId('tag-opening-grid-mode').click();
        // The three labour fields moved to the main row: one box each, none left among the extra columns.
        const counts = {};
        for (const label of [
          'Tag opening lbrCode row 1',
          'Tag opening lbrType row 1',
          'Tag opening lbrAmt row 1',
          'Lbr Code row 1',
          'Lbr Type row 1',
          'Lbr Amt row 1',
        ])
          counts[label] = await page.getByLabel(label, { exact: true }).count();
        assert.deepEqual(counts, {
          'Tag opening lbrCode row 1': 1,
          'Tag opening lbrType row 1': 1,
          'Tag opening lbrAmt row 1': 1,
          'Lbr Code row 1': 0,
          'Lbr Type row 1': 0,
          'Lbr Amt row 1': 0,
        });
        // Enter on KrCod goes on to the first extra column, and the walk ends on a new row's Item cell.
        await grid(page, 'karigarName', 1).focus();
        const first = await page
          .getByTestId('tag-opening-grid')
          .locator('tr')
          .first()
          .locator(
            'input[aria-label="Tag opening karigarName row 1"] >> xpath=ancestor::td/following-sibling::td[1]//input',
          )
          .getAttribute('aria-label');
        const after = await step(page, null, first);
        assert.equal(after, first);
        const last = await page
          .locator('[data-testid="tag-opening-grid"] tr')
          .first()
          .locator('input')
          .last()
          .getAttribute('aria-label');
        // The grid's own cell: the hidden "more fields" panel holds an input of the same label.
        await page.getByTestId('tag-opening-grid').getByLabel(last, { exact: true }).focus();
        const next = await step(page, null, 'Item code row 2');
        assert.equal(next, 'Item code row 2');
        return {
          observation: `KrCod > ${after}; ${last} > ${next}; labour boxes ${JSON.stringify(counts)}`,
          expected: { afterKrCod: first, afterLast: 'Item code row 2' },
        };
      },
    ),
    C(
      'wpm2g.ltype-default-and-save',
      'T02',
      'mutation',
      'TR_TAG_OPBL.cs:5555 and :8174 (a new row takes DC_Main.MsLbrType, G on the demo company), :6918-6962 (LbrAmt = GrWt x LbrRate rounded half to even: 5.250 x 450 = 2362.5 -> 2362), C4-tag-opening.md section 4 (BAR_DETL LBR_TYPE G, LBR_RATE 450, LBR_AMT 2362; MAIN_STOCK LBR_RATE 450, LBR_AMT 2362); the button is Save',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await showsValue(page, 'Tag opening lbrType row 1', 'G');
        assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'G', 'a new row shows L Type G');
        assert.equal(
          await page.getByRole('button', { name: /^(Load Opening Stock|Update Opening)$/ }).count(),
          0,
          'the old button names are gone',
        );
        await fillTag(page, 1, { gross: '5.250', less: '0.250', touch: '91.6' });
        await grid(page, 'lbrRate', 1).fill('450');
        assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'G', 'the item pick keeps G');
        assert.equal(await grid(page, 'lbrAmt', 1).inputValue(), '2362.00');
        const saved = await saveNew(page);
        try {
          const [detail] = await ctx.rows(
            `SELECT "TAG_NO" tag, coalesce("LBR_TYPE",'') lt, coalesce("LBR_RATE",0)::float lr, coalesce("LBR_AMT",0)::float la
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          const [stock] = await ctx.rows(
            `SELECT coalesce("LBR_RATE",0)::float lr, coalesce("LBR_AMT",0)::float la
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.deepEqual([detail.lt, detail.lr, detail.la], ['G', 450, 2362]);
          assert.deepEqual([stock.lr, stock.la], [450, 2362]);
          // The saved voucher shows G again, and its button is still Save.
          await reopen(page, saved.vchNo);
          assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'G');
          assert.equal(Number(await grid(page, 'lbrAmt', 1).inputValue()), 2362);
          await saveButton(page).waitFor();
          return {
            observation: `L Type ${detail.lt}, rate ${detail.lr}, amount ${detail.la} in BAR_DETL; ${stock.lr} / ${stock.la} in MAIN_STOCK`,
            expected: 'G, 450, 2362 (the desktop sample for gross 5.25)',
            database: { detail, stock },
            downstream: { reopened: saved.vchNo },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2g.ltype-company-setting',
      'T15',
      'read-only',
      'TR_TAG_OPBL.cs:5555 and :8174: the new row takes the company setting DC_Main.MsLbrType (CO_SET.LBR_TYPE, MS_OPNCOMP.cs:664), not a fixed G: with N the labour is on the net weight, 5.000 x 450 = 2250',
      async (ctx) => {
        const [before] = await ctx.rows(
          `SELECT "LBR_TYPE" t FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY row_id LIMIT 1`,
        );
        assert.ok(before, 'the company has a CO_SET row');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LBR_TYPE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
        );
        try {
          const { page } = await ctx.session();
          await at1366(page);
          await openScreen(page);
          await showsValue(page, 'Tag opening lbrType row 1', 'N');
          assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'N');
          await fillTag(page, 1, { gross: '5.250', less: '0.250', touch: '91.6' });
          await grid(page, 'lbrRate', 1).fill('450');
          assert.equal(await grid(page, 'lbrType', 1).inputValue(), 'N', 'the item pick keeps N');
          assert.equal(await grid(page, 'lbrAmt', 1).inputValue(), '2250.00');
          await page.getByRole('button', { name: '+ Add tag', exact: true }).click();
          assert.equal(
            await grid(page, 'lbrType', 2).inputValue(),
            'N',
            'an added row starts as N',
          );
          return {
            observation: 'L Type N on the first and an added row; labour 2250.00 on the net',
            expected: { lbrType: 'N', labour: '2250.00' },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LBR_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
            before.t,
          );
        }
      },
    ),
    C(
      'wpm2g.labour-code-fills-the-row',
      'T04',
      'read-only',
      'TR_TAG_OPBL.cs:8993-9062: a labour code found in LBR_MAST fills the cell its category names (01 LbrRate, 03 LbrAmt, 06 type K with LbrRate; a different code first clears LbrRate, LbrAmt, Lbr%, West% and Mrp) and works the row out; :5657-5780: with an LCode, Lbr%, LbrRate, LbrAmt and Mrp take no typing',
      async (ctx) => {
        const codes = [
          ['Z1', '01 - 1 GM WISE', 450],
          ['Z2', '03 - FIX LABOUR', 700],
          ['Z3', '06 - 1 KG WISE', 90000],
        ];
        const cleanUp = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "LBR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LBR_CODE" IN ('Z1','Z2','Z3')`,
            TENANT,
          );
        await cleanUp();
        try {
          for (const [code, category, value] of codes)
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "LBR_MAST"(tenant_id,"CO_CODE","LBR_CODE","LBR_CATG","LBR_VAL") VALUES ($1,'01',$2,$3,$4)`,
              TENANT,
              code,
              category,
              value,
            );
          const { page } = await ctx.session();
          await at1366(page);
          await openScreen(page);
          await showsValue(page, 'Tag opening lbrType row 1', 'G');
          await fillTag(page, 1, { gross: '5.250', less: '0.250', touch: '91.6' });
          const cells = async () => ({
            type: await grid(page, 'lbrType', 1).inputValue(),
            rate: await grid(page, 'lbrRate', 1).inputValue(),
            amount: await grid(page, 'lbrAmt', 1).inputValue(),
          });
          const observed = {};
          // 01 - 1 GM WISE: the value is the rate per gram of gross: 5.250 x 450 = 2362.5 -> 2362.
          await pick(page, 'Tag opening lbrCode row 1', 'Z1');
          await settled(page);
          observed.perGram = await cells();
          assert.deepEqual(observed.perGram, { type: 'G', rate: '450.00', amount: '2362.00' });
          // The labour cells take no typing while the code stands.
          await grid(page, 'lbrRate', 1).focus();
          await page.keyboard.type('9');
          assert.equal(await grid(page, 'lbrRate', 1).inputValue(), '450.00', 'LbrRate is locked');
          await grid(page, 'lbrAmt', 1).focus();
          await page.keyboard.type('9');
          assert.equal(await grid(page, 'lbrAmt', 1).inputValue(), '2362.00', 'LbrAmt is locked');
          // 03 - FIX LABOUR: another code clears the rate and takes the value as the amount.
          await grid(page, 'lbrCode', 1).fill('');
          await pick(page, 'Tag opening lbrCode row 1', 'Z2');
          await settled(page);
          observed.fixed = await cells();
          assert.deepEqual(observed.fixed, { type: 'G', rate: '', amount: '700.00' });
          // 06 - 1 KG WISE: type K, the value is the rate per kilo of the net: 5.000 x 90000 / 1000 = 450.
          await grid(page, 'lbrCode', 1).fill('');
          await pick(page, 'Tag opening lbrCode row 1', 'Z3');
          await settled(page);
          observed.perKilo = await cells();
          assert.deepEqual(observed.perKilo, { type: 'K', rate: '90000.00', amount: '450.00' });
          // Without a code the cells take typing again.
          await grid(page, 'lbrCode', 1).fill('');
          await grid(page, 'lbrRate', 1).fill('10');
          assert.equal(await grid(page, 'lbrRate', 1).inputValue(), '10');
          return {
            observation: JSON.stringify(observed),
            expected: {
              perGram: { type: 'G', rate: '450.00', amount: '2362.00' },
              fixed: { type: 'G', rate: '', amount: '700.00' },
              perKilo: { type: 'K', rate: '90000.00', amount: '450.00' },
            },
          };
        } finally {
          await cleanUp();
        }
      },
    ),
    C(
      'wpm2g.labour-code-saved-and-reopened',
      'T08',
      'mutation',
      'TR_TAG_OPBL.cs:11028 (BAR_DETL.LBR_CODE is saved), :10405-10412 (the row reopens with it), :5754-5764 (the labour cells of a row with a code take no typing): an unchanged save of the reopened voucher writes the same labour values',
      async (ctx) => {
        const clean = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "LBR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LBR_CODE"='Z4'`,
            TENANT,
          );
        await clean();
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "LBR_MAST"(tenant_id,"CO_CODE","LBR_CODE","LBR_CATG","LBR_VAL") VALUES ($1,'01','Z4','01 - 1 GM WISE',450)`,
          TENANT,
        );
        const { page } = await ctx.session();
        let saved;
        try {
          await at1366(page);
          await openScreen(page);
          await showsValue(page, 'Tag opening lbrType row 1', 'G');
          await fillTag(page, 1, { gross: '5.250', less: '0.250', touch: '91.6' });
          await pick(page, 'Tag opening lbrCode row 1', 'Z4');
          await settled(page);
          assert.equal(await grid(page, 'lbrAmt', 1).inputValue(), '2362.00');
          saved = await saveNew(page);
          const labour = async () =>
            (
              await ctx.rows(
                `SELECT coalesce("LBR_CODE",'') code, coalesce("LBR_TYPE",'') lt, coalesce("LBR_RATE",0)::float lr,
                        coalesce("LBR_AMT",0)::float la, coalesce("LBR_PRC",0)::float lp
                   FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
                OPEN_BOOK,
                saved.vchNo,
              )
            )[0];
          const first = await labour();
          assert.deepEqual(first, { code: 'Z4', lt: 'G', lr: 450, la: 2362, lp: 0 });
          // The reopened row shows its code and its labour cells take no typing.
          await reopen(page, saved.vchNo);
          assert.equal(await grid(page, 'lbrCode', 1).inputValue(), 'Z4');
          assert.equal(await grid(page, 'lbrRate', 1).getAttribute('aria-readonly'), 'true');
          await grid(page, 'lbrRate', 1).focus();
          await page.keyboard.type('9');
          assert.equal(
            Number(await grid(page, 'lbrRate', 1).inputValue()),
            450,
            'LbrRate is locked',
          );
          // Saving it unchanged writes the same labour values.
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'PUT' &&
                /\/api\/stock\/tag-opening\/\d+$/.test(new URL(r.url()).pathname),
            ),
            saveButton(page).click(),
          ]);
          assert.equal(response.status(), 200, await response.text());
          const second = await labour();
          assert.deepEqual(second, first, 'an unchanged save keeps the labour values');
          return {
            observation: `saved ${JSON.stringify(first)}; reopened locked; unchanged save kept ${JSON.stringify(second)}`,
            expected: { code: 'Z4', lt: 'G', lr: 450, la: 2362 },
            database: { first, second },
            downstream: { reopened: saved.vchNo },
          };
        } finally {
          if (saved) await removeVoucher(page, saved.vchNo);
          await clean();
        }
      },
    ),
  ];
}
