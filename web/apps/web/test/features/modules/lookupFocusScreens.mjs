import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * Feature: the code box and the focus rules on the screens the Win(2) lab named (WP-X2F round 2): Master > Item
 * (U200, U201), Master > Product (U201), Sales (B203, U201) and Tag Opening (a code typed and followed by Enter at
 * once). Taken out of those screens' own modules, whose size may not grow (engineering-standards §9); the box's own
 * cases are in lookupFocusBoxes.mjs.
 *
 * Desktop authority: `tPrCode_KeyDown` has an Enter branch only (MS_ITEM.cs:3081-3116) and `CLEAR_DATA` ends in
 * `tPrCode.Focus()` (:2845-2877), so the Item form opens with the cursor in Pr Code and nothing over the boxes below.
 * `DGV_DoubleClick` opens a product with `tPrName.Focus()` alone (MS_PRODUCT.cs:2944-2948) and the first key typed
 * replaces the name; `tAcCode.SelectAll()` selects the Sales party code (TR_SALE.cs:17337, :17415, :17767-17768).
 * Tag Opening's ItCode cell looks the typed code up on Enter, fills the row from the item and goes on
 * (TR_TAG_OPBL.cs:8095-8236).
 */
const path = (r) => new URL(r.url()).pathname;
const isApi = (r, method, p) => r.request().method() === method && path(r) === `/api${p}`;
const label = (page, text) => page.getByLabel(text, { exact: true });
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const selection = (locator) =>
  locator.evaluate((el) => [el.selectionStart, el.selectionEnd, el.value.length]);
const focusIs = (page, id) =>
  page.waitForFunction((want) => document.activeElement?.id === want, id);
const focusLabel = (page, text) =>
  page.waitForFunction((want) => document.activeElement?.getAttribute('aria-label') === want, text);

// --- Master > Item -----------------------------------------------------------------------------------------------
const PRODUCT = ['LF', 'E2E LF RING'];
const GROUP = ['LFG', 'E2E LF GOLD', 'G', 'GO'];
const ITEM = ['LFLFG', 'E2E LF SECOND'];
async function withItemMasters(ctx, run) {
  const clean = async () => {
    await exec(ctx, `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`, ITEM[0]);
    await exec(ctx, `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_CODE"=$2`, PRODUCT[0]);
    await exec(ctx, `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"=$2`, GROUP[0]);
  };
  await clean();
  await exec(
    ctx,
    `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME","DATA_TRFR") VALUES ($1,'01',$2,$3,'N')`,
    ...PRODUCT,
  );
  await exec(
    ctx,
    `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","SALE_AC","PURC_AC","HSN_CODE")
     VALUES ($1,'01',$2,$3,$4,$5,'SALES','PURCHASE','7113')`,
    ...GROUP,
  );
  await exec(
    ctx,
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","PR_CODE","GR_CODE","IT_TYPE","TAG_TYPE","TRAD_TYPE",
                             "SAFE_NAME","HSN_CODE","UNIT_NAME","RATE_TYPE","STK_DISPLAY","LBR_PRC","OTH_RATE_TYPE","MAIN_USER")
     VALUES ($1,'01',$2,$3,$4,$5,'G','G','GO','MAIN','7113','GM','G','Y',0,'W','DESKUSER')`,
    ...ITEM,
    PRODUCT[0],
    GROUP[0],
  );
  try {
    return await run();
  } finally {
    await clean();
  }
}
async function openItemScreen(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/masters/item-master')),
    page.goto('/masters/items'),
  ]);
  await page.getByRole('heading', { name: 'Item Master', exact: true }).waitFor();
  assert.equal(response.status(), 200);
  await focusLabel(page, 'Pr Code');
}

// --- Master > Product --------------------------------------------------------------------------------------------
const NEW_PRODUCT = ['LA', 'E2E LF ANKLET'];
async function withProduct(ctx, run) {
  const clean = () =>
    exec(ctx, `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_CODE"=$2`, NEW_PRODUCT[0]);
  await clean();
  await exec(
    ctx,
    `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME","MAIN_USER","DATA_TRFR") VALUES ($1,'01',$2,$3,'DESKUSER','N')`,
    ...NEW_PRODUCT,
  );
  try {
    return await run();
  } finally {
    await clean();
  }
}

// --- Sales -------------------------------------------------------------------------------------------------------
async function openSales(page) {
  await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales Invoice', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== 'SL'; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), 'SL', 'the provisioned SALES book is selected');
  await page.waitForFunction(
    () => (document.querySelector('select[aria-label="Tax"]')?.options.length ?? 0) > 1,
  );
}

// --- Tag Opening -------------------------------------------------------------------------------------------------
const TAG_ITEM = ['LFTAG', 'E2E LF TAG ITEM'];
async function withTagItem(ctx, run) {
  const clean = () =>
    exec(ctx, `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`, TAG_ITEM[0]);
  await clean();
  // The item master proposes its touch and labour rate into the row's blank cells (TR_TAG_OPBL.cs:8183-8236).
  await exec(
    ctx,
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","IT_TOUCH","IT_LBR_RATE") VALUES ($1,'01',$2,$3,'G',91.6,250)`,
    ...TAG_ITEM,
  );
  try {
    return await run();
  } finally {
    await clean();
  }
}

/** The cases; `C` builds a case of the module. */
export const screenCases = ({ C }) => [
  C(
    'item.nothing-opens-on-open',
    'T17',
    'read-only',
    'U200: the Item form opens with the cursor in Pr Code and nothing over it: tPrCode_KeyDown has an Enter branch only (MS_ITEM.cs:3081-3116) and CLEAR_DATA ends in tPrCode.Focus() (:2845-2877); the help opens on Enter with a code that is not found, on F1 on the web. Nothing opens when Enter-advance reaches Gr Code or when Cancel brings the cursor back; a letter opens the type-ahead list (wider than its code box at 1366x768, U28), and a blank Enter over that list picks nothing and opens the help (B32, U125)',
    async (ctx) =>
      withItemMasters(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openItemScreen(page);
        const open = () => page.locator('[data-lookup-open="true"]').count();
        const quiet = async (how) => {
          // The type-ahead asks 180 ms after the focus and its answer takes a moment more.
          await page.waitForTimeout(600);
          assert.equal(await open(), 0, `nothing is open ${how}`);
        };
        await quiet('when the form opens');
        await ctx.shot(page, 'item-open-1366');
        // A letter opens the list, wider than its code box and one line to a row (U28).
        const product = label(page, 'Pr Code');
        const box = product.locator('xpath=..');
        await page.keyboard.type('l');
        await box.locator('b').first().waitFor();
        const widths = await box.evaluate((el) => ({
          box: el.querySelector('input').getBoundingClientRect().width,
          list: el.querySelector('input + div').getBoundingClientRect().width,
          wrapped: [...el.querySelectorAll('input + div > div')].some(
            (row) => row.getBoundingClientRect().height > 40,
          ),
        }));
        assert.ok(widths.list >= 360, `list ${widths.list}px wide`);
        assert.ok(widths.list > widths.box, 'the list is wider than its code box');
        assert.equal(widths.wrapped, false, 'no row wraps');
        // Taking the letter back leaves a list under a blank box: a blank Enter picks nothing from it and opens the help.
        await page.keyboard.press('Backspace');
        await product.press('Enter');
        const help = page.getByRole('dialog', { name: 'Pr Code help' });
        await help.waitFor();
        assert.equal(await product.inputValue(), '', 'a blank Enter picks nothing');
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        // F1 opens the same help; Esc closes it and leaves the cursor in Pr Code.
        await page.keyboard.press('F1');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        await focusLabel(page, 'Pr Code');
        // Enter-advance onto Gr Code opens nothing over Item Code, Item Name and the rest.
        await product.fill(PRODUCT[0]);
        await product.press('Enter');
        await focusLabel(page, 'Gr Code');
        await quiet('when Enter-advance reaches Gr Code');
        // Cancel is CLEAR_DATA: blank boxes and the cursor in Pr Code, with nothing open.
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/masters/item-master')),
          page.getByRole('button', { name: 'Cancel', exact: true }).click(),
        ]);
        await focusLabel(page, 'Pr Code');
        await quiet('after Cancel');
        return {
          observation: `no list at open, after Enter-advance onto Gr Code or after Cancel; a letter opened a ${widths.list}px list over a ${widths.box}px box; a blank Enter over it opened the Pr Code help and picked nothing; F1 opened the same help`,
          expected: { open: 0, letter: 'list', blankEnter: 'help', f1: 'Pr Code help' },
        };
      }),
  ),
  C(
    'item.enter-selects-value',
    'T17',
    'read-only',
    'U201: Enter on Item Name is SendKeys {tab} (MS_ITEM.cs) and the WinForms TextBox that takes the focus by Tab or Focus() has its whole text selected, so the first key typed at Safe Name replaces MAIN; a double click on the list opens an item with Focus() on the name (:3366-3395), selected too; a click goes where the mouse is',
    async (ctx) =>
      withItemMasters(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openItemScreen(page);
        // An opened item takes the cursor in its name, selected.
        const [response] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/masters/item-master/${ITEM[0]}`)),
          page.getByTestId('item-list').locator(`tr[data-code="${ITEM[0]}"]`).dblclick(),
        ]);
        assert.equal(response.status(), 200);
        await focusIs(page, 'item-name');
        const name = label(page, 'Item Name');
        assert.deepEqual(
          await selection(name),
          [0, ITEM[1].length, ITEM[1].length],
          'the opened name is selected',
        );
        // Enter moves on to Safe Name, whose value is selected: the next key replaces it.
        await page.keyboard.press('Enter');
        await focusIs(page, 'item-safe');
        const safe = label(page, 'Safe Name');
        assert.deepEqual(await selection(safe), [0, 4, 4], 'MAIN is selected');
        await page.keyboard.type('x');
        assert.equal(await safe.inputValue(), 'X', 'the first key replaced MAIN');
        // A click puts the caret where the mouse is.
        await name.click({ position: { x: 6, y: 8 } });
        const [start, end] = await selection(name);
        assert.equal(start, end, 'a click leaves a caret, not a selection');
        return {
          observation: `the opened name and MAIN were selected on focus (typed x gave ${await safe.inputValue()}); a click left a caret at ${start}`,
          expected: {
            name: [0, ITEM[1].length, ITEM[1].length],
            safe: [0, 4, 4],
            typed: 'X',
            click: 'caret',
          },
        };
      }),
  ),
  C(
    'product.open-selects-the-name',
    'T17',
    'read-only',
    "U201: a double click on the list opens the product and DGV_DoubleClick puts the cursor in the name with Focus() alone (MS_PRODUCT.cs:2944-2948), no SelectAll; the WinForms TextBox that takes the focus has its whole text selected, so the first key typed replaces the name (Win(2) lab C5-03: desktop `X`, web `C5 TESTS PRODX`). A click puts the caret where the mouse is, as the desktop's TextBox does",
    async (ctx) =>
      withProduct(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const [listed] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/masters/product-master')),
          page.goto('/masters/products'),
        ]);
        assert.equal(listed.status(), 200);
        await page.getByRole('heading', { name: 'Product', exact: true }).waitFor();
        await focusIs(page, 'product-code');
        const [opened] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/masters/product-master/${NEW_PRODUCT[0]}`)),
          page.getByTestId('product-list').locator(`tr[data-code="${NEW_PRODUCT[0]}"]`).dblclick(),
        ]);
        assert.equal(opened.status(), 200);
        await focusIs(page, 'product-name');
        const name = label(page, 'Name');
        assert.deepEqual(
          await selection(name),
          [0, NEW_PRODUCT[1].length, NEW_PRODUCT[1].length],
          'the opened name is selected',
        );
        await page.keyboard.type('x');
        assert.equal(await name.inputValue(), 'X', 'the first key replaced the name');
        // A click puts the caret where the mouse is (the focus comes from the list row first).
        await page.getByTestId('product-list').locator(`tr[data-code="${NEW_PRODUCT[0]}"]`).focus();
        await name.click({ position: { x: 6, y: 8 } });
        const [start, end] = await selection(name);
        assert.equal(start, end, 'a click leaves a caret, not a selection');
        return {
          observation: `the opened name was selected: typed x gave "X"; a click left a caret at ${start}`,
          expected: {
            selected: [0, NEW_PRODUCT[1].length, NEW_PRODUCT[1].length],
            typed: 'X',
            click: 'caret',
          },
        };
      }),
  ),
  C(
    'sales.party-typed-over-the-default',
    'T04',
    'read-only',
    "B203, U201: the party box takes the cursor with its code selected (tAcCode.SelectAll(), TR_SALE.cs:17337, :17415, :17767-17768), so the code typed over the default party replaces it; Enter on a code AC_MAST does not have opens the party help over the whole query and Esc leaves the code and the cursor in the box, selected again for the next code (:17695-17732); a code it has fills the name and takes the cursor on (:17771-17843). The unknown-code help itself is #376's (sales-invoice.lookup.unknown-party-opens-help); this is its keyboard-only run",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openSales(page);
      const party = page.getByPlaceholder('search accounts… (F1)').first();
      const customer = page
        .locator('.field')
        .filter({ has: page.locator('label', { hasText: /^Customer Name$/ }) })
        .locator('input')
        .first();
      // The operator's keys only: the cursor comes to the party box holding the default party, selected.
      await party.focus();
      assert.deepEqual(await selection(party), [0, 6, 6], 'WALKIN is selected');
      await page.keyboard.type('ZZZ');
      assert.equal(await party.inputValue(), 'ZZZ', 'the typed code replaced WALKIN');
      await page.keyboard.press('Enter');
      const help = page.getByRole('dialog', { name: 'Party help' });
      await help.waitFor();
      assert.equal(await page.getByLabel('Help search', { exact: true }).inputValue(), '');
      const rows = Number(await page.getByTestId('lookup-help').getAttribute('data-rows'));
      assert.ok(rows > 1, `the whole help query: ${rows} rows`);
      // The first key of the next code arrives in the very task after the cursor comes back (the first thing a fast
      // typist can do): it must replace ZZZ and stay. The box once re-selected its text in a deferred second hand-back,
      // so the next key replaced that first one and the code lost its first character (flaky on main, 2026-12-04).
      const [first, ...rest] = PARTIES.local.code;
      await party.evaluate((el, key) => {
        el.addEventListener(
          'focusin',
          () => setTimeout(() => document.execCommand('insertText', false, key), 0),
          {
            once: true,
          },
        );
      }, first);
      await page.keyboard.press('Escape');
      await help.waitFor({ state: 'detached' });
      await page.waitForFunction(
        (el) => document.activeElement === el,
        await party.elementHandle(),
      );
      await page.waitForTimeout(100);
      assert.equal(await party.inputValue(), first, 'the first key replaced ZZZ');
      await page.keyboard.type(rest.join(''));
      assert.equal(
        await party.inputValue(),
        PARTIES.local.code,
        'no key was lost to a late select',
      );
      await party.evaluate((el) => el.select());
      await page.keyboard.type('ZZZ');
      assert.equal(await party.inputValue(), 'ZZZ');
      await page.keyboard.press('Enter');
      await help.waitFor();
      await page.keyboard.press('Escape');
      await help.waitFor({ state: 'detached' });
      await page.waitForFunction(
        (el) => document.activeElement === el,
        await party.elementHandle(),
      );
      assert.equal(await party.inputValue(), 'ZZZ', 'Esc keeps the typed code');
      assert.deepEqual(await selection(party), [0, 3, 3], 'ZZZ is selected again');
      // The next code replaces it; a code AC_MAST has fills the name and the cursor leaves the box.
      await page.keyboard.type(PARTIES.local.code);
      await page.keyboard.press('Enter');
      await page.waitForFunction(
        (name) => [...document.querySelectorAll('input')].some((i) => i.value === name),
        PARTIES.local.name,
      );
      assert.equal(await party.inputValue(), PARTIES.local.code);
      assert.equal(await customer.inputValue(), PARTIES.local.name);
      assert.equal(await page.getByRole('dialog').count(), 0, 'no help for a known code');
      await page.waitForFunction(
        (el) => document.activeElement !== el,
        await party.elementHandle(),
      );
      const landed = await page.evaluate(() => {
        const el = document.activeElement;
        return (
          el?.getAttribute('aria-label') ||
          el?.closest('.field')?.querySelector('label')?.textContent ||
          el?.id ||
          el?.tagName
        );
      });
      return {
        observation: `WALKIN selected on focus; ZZZ + Enter opened the party help over ${rows} rows; Esc kept ZZZ selected; ${PARTIES.local.code} + Enter filled ${PARTIES.local.name} and moved on to ${landed}`,
        expected: {
          selected: [0, 6, 6],
          help: 'Party help',
          kept: 'ZZZ',
          party: PARTIES.local.code,
        },
      };
    },
  ),
  C(
    'tag-opening.enter-at-once-resolves-the-item',
    'T04',
    'read-only',
    "Review of #404: the Item code cell of Tag Opening has no resolveTypedCode, and a code typed and followed by Enter before the type-ahead's answer must still be looked up exactly and picked, as the desktop's ItCode cell does on Enter (TR_TAG_OPBL.cs:8095-8157): the picker tells the screen (`onPick`), the screen reads the item's proposals (:8183-8236) into the row's blank cells, and the cursor goes on. Without a lookup on Enter the cell would walk on with the bare code, no request and no proposal",
    async (ctx) =>
      withTagItem(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/tag-opening');
        await page.getByRole('heading', { name: /^Tag Opening Balance/ }).waitFor();
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
        for (let i = 0; i < 60 && (await book.inputValue()) !== 'TOP'; i++)
          await page.waitForTimeout(100);
        assert.equal(await book.inputValue(), 'TOP', 'the provisioned TOP book is selected');
        const item = label(page, 'Item code row 1');
        const touch = label(page, 'Tag opening touch row 1');
        const proposalFor = (r) =>
          path(r) === '/api/stock/tag-opening/items' &&
          new URL(r.url()).searchParams.get('itCode') === TAG_ITEM[0];
        await item.click();
        await page.keyboard.type(TAG_ITEM[0]);
        // Enter at once: no list has arrived (180 ms debounce), the cell is not a resolveTypedCode box.
        const proposal = page.waitForResponse(proposalFor, { timeout: 8000 });
        await page.keyboard.press('Enter');
        const answered = await proposal;
        assert.equal(answered.status(), 200);
        // The proposal lands in the row's blank cell, and the cursor goes on from the Item code cell to the Tag No cell,
        // the desktop's next column (TR_TAG_OPBL MSG_CLEAR :5060-5230: ItCode, then TagNo, then Counter; WP-M2G, U227).
        for (let i = 0; i < 50 && (await touch.inputValue()) === ''; i++)
          await page.waitForTimeout(100);
        assert.equal(await touch.inputValue(), '91.60', "the item master's touch is proposed");
        await focusLabel(page, 'Tag no row 1');
        assert.equal(await item.inputValue(), TAG_ITEM[0]);
        return {
          observation: `${TAG_ITEM[0]} + Enter at once: the item was read (${answered.status()}), Touch ${await touch.inputValue()} was proposed and the cursor went to the tag number cell`,
          expected: { proposal: 200, touch: '91.60', next: 'tagNo' },
        };
      }),
  ),
];
