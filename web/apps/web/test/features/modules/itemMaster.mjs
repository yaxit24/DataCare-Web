import assert from 'node:assert/strict';
import { itemC3Cases } from './mastersC3.mjs';
import { FIXTURE_MANIFEST, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { escLeavesWithNoFocus, SECOND_TENANT } from '../harness.mjs';
import { answerRefusal, assertRefusalBarrier } from './masterRefusalSupport.mjs';

/**
 * Feature: Master → Item (desktop MS_ITEM, web /masters/items).
 *
 * Desktop rules used for the expected values (MS_ITEM.cs unless noted):
 * - The menu button 'Item' opens MS_ITEM directly (MDI_FORM.cs:7650-7659). The list is every ITEM_MAST row of the
 *   company by name, shown as Code / Name / Safe (:2548-2843); a new entry has blank boxes, Safe MAIN, Gram Wise, Yes,
 *   Weight and the cursor in the product (CLEAR_DATA :2845-2877).
 * - The product and group come from their helps (:3081-3116, :3397-3450): a group fills the item type, tag type and trade
 *   type and, on a new entry, the item code (product + group) and name (product name + " " + group code); an existing
 *   item code asks "This Item already Exist in '<name>' Item Name...You Want to Creat New Item..." (:3452-3495).
 * - Save (:3165-3300): an opened item needs the edit right; "Product Code Is Null Please Create Item Again..", then the
 *   group and the item code texts; Val of the number boxes; the first letter of Rate Per, Stk Display and Oth Dtl Rate
 *   Type; MAIN_USER (the user for a new item, the stored one for an opened item); "Data Are Saved.".
 * - Leaving the item code refuses a code another item has under another name; leaving the name, a blank name ("Please
 *   Insert Item Name", the cursor stays, :3603-3611) or a name another code has (:3613-3629). Enter on the number boxes
 *   shows Val as 0.00 (bag weight 0.0000) and on Bag Weight goes to Save.
 * - The list: a double click copies the row's code into Item Code and opens it with the cursor in the name (DGV_DoubleClick
 *   :3390-3395); Enter puts the row's code in Product Code, runs DISPLAY_DATA for the item named in the Item Code box
 *   (CLEAR_DATA first, :2879-2883) and puts the cursor in Group (DGV_KeyDown :3378-3383). DISPLAY_DATA makes only Product
 *   Code read-only (:3043), so the Item Code stays editable and a Save under another code writes a copy (:3225-3263).
 * - CLEAR_DATA picks the first unit of the company's items in Unit Name (cboUnit.SelectedIndex = 0, :2861; AddCboItem
 *   :3647); a new item is saved with it (B201).
 * - Delete (:3302-3355): stock rows ("You Can't Delete Record This Item Use in Transaction...."), a default code ("You
 *   Cant Delete Record This Item Code Is Default Code....") and a blank code are refused before "Are You Sure To Delete
 *   This Record now?". Print checks the print right and does nothing else (:3697-3705).
 * - The Tag Value Update panel (PnlBotam double click, :3922-4015) sets zero labour %, karigar touch and wastage on the
 *   item's tags at the location and recomputes KR_FINE = KR_NET_WT × (KR_TOUCH + KR_WEST_PRC) / 100 for the year.
 * - A sale of the item credits the line to its group's SALE_AC (sales.ts, G169) and the invoice prints the item's HSN.
 * Web rules that differ on purpose (gap G231): the row is updated in place (MIN_STK and the averages kept); unknown product
 * or group and a blank name refused; version tokens; the tag update needs the edit right; a copy under a new code takes
 * the signed-in user. Item Type, Trade Type and Stk Display are drawn on the rows of Item Code, Group and Safe Name (U205);
 * they come late in the Tab order, as the desktop's tab index puts them.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `item-master.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});

const API = '/masters/item-master';
const SAVED = 'Data Are Saved.';
const CONFLICT =
  'This item was changed by someone else after you opened it. Open it again before saving or deleting.';
const QUESTION = 'Are You Sure To Delete This Record now?';
/** Products and a group the cases use; the catalogue's group E1 (SALES / PURCHASE) is used as it is. */
const PRODUCTS = [
  ['IM', 'E2E IM RING'],
  ['IN', 'E2E IN CHAIN'],
];
const GROUP = ['IMG', 'E2E IM GOLD', 'G', 'GO'];
const CASE_ITEMS = ['IMIMG', 'ININ1', 'IMIM2', 'INIMG', 'OG', 'IMX'];

const path = (r) => new URL(r.url()).pathname;
const isApi = (r, method, p) => r.request().method() === method && path(r) === `/api${p}`;
const label = (page, text) => page.getByLabel(text, { exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const focusedId = (page) =>
  page.evaluate(
    () =>
      document.activeElement?.getAttribute('aria-label') ||
      document.activeElement?.id ||
      document.activeElement?.dataset?.code ||
      document.activeElement?.textContent?.trim() ||
      '',
  );
const message = (page, text) => page.getByText(text, { exact: true }).waitFor();
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

const itemRow = async (ctx, code) =>
  (
    await ctx.rows(
      `SELECT "PR_CODE" pr,"GR_CODE" gr,"IT_CODE" code,"IT_NAME" name,"IT_TYPE" type,"TAG_TYPE" tag,"TRAD_TYPE" trade,
              "SAFE_NAME" safe,"HSN_CODE" hsn,"UNIT_NAME" unit,"RATE_TYPE" rate,"STK_DISPLAY" stk,"IT_LBR_RATE"::float lbrrate,
              "LBR_PRC"::float lbr,"IT_GHT_PRC"::float ght,"CON_PRC"::float con,"DISC_PRC"::float disc,"ITEM_RATE"::float itemrate,
              "OTH_RATE"::float oth,"OTH_RATE_TYPE" othtype,"IT_BAG_WT"::float bag,"MAIN_USER" main,"MIN_STK" minstk,
              "AVG_TOUCH"::float avg
         FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      code,
    )
  )[0];
const allItems = (ctx) =>
  ctx.rows(
    `SELECT to_jsonb(i) AS r FROM "ITEM_MAST" i WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "IT_CODE"`,
  );
/** The list MS_ITEM_Load reads: every item of the company by name (:2548-2784); other modules add items in a full run. */
const dbList = async (ctx) =>
  (
    await ctx.rows(
      `SELECT "IT_CODE" code,"IT_NAME" name,"SAFE_NAME" safe FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "IT_NAME","IT_CODE"`,
    )
  ).map((r) => [r.code ?? '', r.name ?? '', r.safe ?? ''].map((v) => String(v).trim()));

/**
 * CLEAR_DATA's Unit Name: index 0 of the list AddCboItem builds (:3631-3673, :2861), which is every UNIT_NAME of the company
 * in order, a blank one included and first; blank if the company has no item.
 */
const firstUnit = async (ctx) =>
  String(
    (
      await ctx.rows(
        `SELECT DISTINCT coalesce("UNIT_NAME",'') v FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY 1`,
      )
    )[0]?.v ?? '',
  ).trim();

async function cleanCase(ctx) {
  for (const table of ['MAIN_STOCK', 'BAR_DETL', 'ITEM_MAST'])
    await exec(
      ctx,
      `DELETE FROM "${table}" WHERE tenant_id=$1 AND "IT_CODE" = ANY($2::text[])`,
      CASE_ITEMS,
    );
}
async function seedItem(ctx, code, name, extra = {}) {
  await exec(
    ctx,
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","PR_CODE","GR_CODE","IT_TYPE","TAG_TYPE","TRAD_TYPE","SAFE_NAME",
                             "HSN_CODE","UNIT_NAME","RATE_TYPE","STK_DISPLAY","LBR_PRC","OTH_RATE_TYPE","MAIN_USER","MIN_STK","AVG_TOUCH")
     VALUES ($1,'01',$2,$3,$4,$5,'G','G','GO',$6,$7,$12,'G','Y',$8,'W',$9,$10,$11)`,
    code,
    name,
    extra.pr ?? 'IM',
    extra.gr ?? 'IMG',
    extra.safe ?? 'MAIN',
    extra.hsn ?? '7113',
    extra.lbr ?? 0,
    extra.main ?? 'DESKUSER',
    extra.minstk ?? null,
    extra.avg ?? null,
    extra.unit ?? 'GM',
  );
}
async function withMasters(ctx, run) {
  await exec(
    ctx,
    `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_CODE" = ANY($2::text[])`,
    PRODUCTS.map(([code]) => code),
  );
  for (const [code, name] of PRODUCTS)
    await exec(
      ctx,
      `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME","DATA_TRFR") VALUES ($1,'01',$2,$3,'N')`,
      code,
      name,
    );
  await exec(ctx, `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"=$2`, GROUP[0]);
  await exec(
    ctx,
    `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","SALE_AC","PURC_AC","HSN_CODE")
     VALUES ($1,'01',$2,$3,$4,$5,'SALES','PURCHASE','7113')`,
    ...GROUP,
  );
  await cleanCase(ctx);
  try {
    return await run();
  } finally {
    await cleanCase(ctx);
    await exec(ctx, `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"=$2`, GROUP[0]);
    await exec(
      ctx,
      `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_CODE" = ANY($2::text[])`,
      PRODUCTS.map(([code]) => code),
    );
  }
}

async function openScreen(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', API)),
    page.goto('/masters/items'),
  ]);
  await page.getByRole('heading', { name: 'Item Master', exact: true }).waitFor();
  if (response.status() === 200)
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === 'Pr Code',
    );
  return response;
}
const listed = (page) =>
  page
    .getByTestId('item-list')
    .locator('tr')
    .evaluateAll((rows) =>
      rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
    );
/** A double click opens the row with the cursor in the name (DGV_DoubleClick, :3390-3395); Enter does not open it. */
async function openItem(page, code) {
  const row = page.getByTestId('item-list').locator(`tr[data-code="${code}"]`);
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', `${API}/${code}`)),
    row.dblclick(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.waitForFunction((c) => {
    const box = document.querySelector('#item-code');
    return box?.value === c && document.activeElement?.id === 'item-name';
  }, code);
  return response.json();
}
/** Choose a product and a group through their boxes as an operator does: type the code, Enter. */
async function choose(page, productCode, groupCode) {
  const product = label(page, 'Pr Code');
  await product.fill(productCode);
  await product.press('Enter');
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
  );
  const group = label(page, 'Gr Code');
  await group.fill(groupCode);
  await group.press('Enter');
}
const BOXES = {
  code: 'Item Code',
  tagType: 'Tag Type',
  name: 'Item Name',
  safe: 'Safe Name',
  hsn: 'Hsn Code',
  unit: 'Unit Name',
  lbrRate: 'Labour Rate',
  lbrPrc: 'Labour %',
  ghtPrc: 'Ght %',
  conPrc: 'Conversion %',
  discPrc: 'Discount %',
  itemRate: 'Item Rate',
  othRate: 'Oth itm Rate',
  bagWt: 'Bag Weight',
  itType: 'Item Type',
  tradeType: 'Trade Type',
};
async function fill(page, values) {
  for (const [key, value] of Object.entries(values)) {
    if (key === 'rateType') await label(page, 'Rate Per').selectOption(value);
    else if (key === 'othRateType') await page.locator('#item-othRateType').selectOption(value);
    else if (key === 'stockDisplay') await label(page, 'Stk Display').selectOption(value);
    else await label(page, BOXES[key]).fill(value);
  }
}
async function save(page, trigger = () => button(page, 'Save').click()) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        ['POST', 'PUT'].includes(r.request().method()) &&
        path(r).startsWith(`/api${API}`) &&
        !path(r).endsWith('/tag-values'),
    ),
    trigger(),
  ]);
  return response;
}
async function saved(page) {
  await message(page, SAVED);
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute('aria-label') === 'Pr Code' &&
      document.querySelector('#item-code')?.value === '',
  );
}
async function cancel(page) {
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', API)),
    button(page, 'Cancel').click(),
  ]);
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute('aria-label') === 'Pr Code' &&
      document.querySelector('#item-code')?.value === '',
  );
}
/** Replace the harness's accept-all dialog handler: answer each question (a function gets its index) and record it. */
function answerQuestions(page, answer = true) {
  const questions = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    const yes = typeof answer === 'function' ? answer(questions.length - 1) : answer;
    void (yes ? dialog.accept() : dialog.dismiss());
  });
  return questions;
}
const FULL = {
  safe: 'e2e vault',
  hsn: '711319',
  unit: 'gm',
  rateType: '1',
  lbrRate: '350',
  lbrPrc: '12.5',
  ghtPrc: '0.75',
  conPrc: '1.2',
  discPrc: '2',
  itemRate: '6123.45',
  othRate: '150x',
  othRateType: 'P',
  bagWt: '0.0125',
  stockDisplay: 'N',
};

export const itemMaster = {
  feature: 'item-master',
  title: 'Master → Item (MS_ITEM)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/masters/items/page.tsx',
    'web/apps/web/app/(app)/masters/MasterActionBar.tsx',
    'web/apps/web/app/(app)/masters/refusal.ts',
    'web/apps/web/app/(app)/masters/MasterBanner.tsx',
    'web/apps/web/app/(app)/masters/items/itemModel.ts',
    'web/apps/web/app/(app)/masters/items/ItemListPanel.tsx',
    'web/apps/web/app/(app)/masters/items/ItemTagPanel.tsx',
    'web/apps/web/app/(app)/masters/items/ItemLateBoxes.tsx',
    'web/apps/web/test/features/modules/masterRefusalSupport.mjs',
    'web/apps/web/lib/screenEscape.ts',
    'web/apps/api/src/modules/masters/itemMaster.ts',
    'web/apps/api/src/routes/itemMaster.ts',
    'web/apps/api/src/modules/ops/demoSeed.ts',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
    'web/apps/web/test/features/modules/itemMaster.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'MDI_FORM.cs:7650-7659 opens MS_ITEM; CLEAR_DATA (:2845-2877) blank boxes, Unit Name on the first unit of the company (cboUnit.SelectedIndex = 0, :2861; B201), Safe MAIN, Gram Wise, Yes, Weight, cursor in the product; the list by name with Code / Name / Safe (:2795-2843); the form spec layout and tab order: Item Type, Trade Type and Stk Display are drawn beside Item Code, the group name and Safe Name but reached after Bag Weight (U205)',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const shown = {
            product: await label(page, 'Pr Code').inputValue(),
            code: await label(page, 'Item Code').inputValue(),
            safe: await label(page, 'Safe Name').inputValue(),
            unit: await label(page, 'Unit Name').inputValue(),
            rate: await label(page, 'Rate Per').inputValue(),
            stk: await label(page, 'Stk Display').inputValue(),
            oth: await page.locator('#item-othRateType').inputValue(),
          };
          assert.deepEqual(shown, {
            product: '',
            code: '',
            safe: 'MAIN',
            unit: await firstUnit(ctx),
            rate: 'G',
            stk: 'Y',
            oth: 'W',
          });
          const rates = await label(page, 'Rate Per').locator('option').allInnerTexts();
          assert.deepEqual(rates, ['Gram Wise', '10Gm Wise', 'Kg Wise', 'Pcs Wise']);
          const headers = (
            await page
              .getByTestId('item-list')
              .locator('xpath=..')
              .locator('thead th')
              .allInnerTexts()
          ).map((t) => t.trim());
          assert.deepEqual(headers, ['Code', 'Name', 'Safe']);
          const list = await listed(page);
          assert.deepEqual(list, await dbList(ctx));
          const order = await page.evaluate(() =>
            [...document.querySelectorAll('main input,main select,main button')]
              .filter((el) => !el.closest('nav') && el.tabIndex >= 0)
              .map((el) => el.getAttribute('aria-label') || el.id || el.textContent.trim()),
          );
          // The desktop's tab order: Item Type, Trade Type and Stk Display come after Bag Weight (tab index 106-143), though
          // they are drawn beside Item Code, Group and Safe Name (U205).
          assert.deepEqual(order.slice(0, 21), [
            'Pr Code',
            'Gr Code',
            'item-code',
            'Tag Type',
            'item-name',
            'item-safe',
            'item-hsn',
            'item-unit',
            'item-rateType',
            'Labour Rate',
            'Labour %',
            'Ght %',
            'Conversion %',
            'Discount %',
            'Item Rate',
            'Oth itm Rate',
            'item-othRateType',
            'Bag Weight',
            'item-itType',
            'item-tradeType',
            'item-stockDisplay',
          ]);
          const listBox = await page.getByTestId('item-list').boundingBox();
          const codeBox = await label(page, 'Item Code').boundingBox();
          assert.ok(listBox.x < codeBox.x, 'the list is drawn left of the boxes');
          return {
            observation: `blank entry with MAIN / Gram Wise / Yes / Weight, ${list.length} items by name`,
            expected: { shown, rates, headers },
          };
        }),
    ),
    C(
      'layout.action-bar-1366',
      'T01',
      'read-only',
      'MS_ITEM.cs:2268-2273 keeps Print, Save, Cancel, Delete and Exit together in PnlBotam at the bottom of the form, a right-to-left flow like the other forms: Print, Save, Cancel, Delete, Exit from the left; the form spec draws Item Type beside Item Code, Trade Type beside the group name and Stk Display beside Safe Name, and the Trade Type box shows its value. At 1366x768 every box and the five buttons are in view without scrolling (U205, C5-08)',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await ctx.shot(page, 'item-1366');
          const names = ['Print', 'Save', 'Cancel', 'Delete', 'Exit'];
          const boxes = {};
          for (const name of names) boxes[name] = await button(page, name).boundingBox();
          for (const name of names) {
            const b = boxes[name];
            assert.ok(
              b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1366 && b.y + b.height <= 768,
              `${name} is inside 1366x768 without scrolling: ${JSON.stringify(b)}`,
            );
          }
          const xs = names.map((name) => boxes[name].x);
          assert.deepEqual(
            xs,
            [...xs].sort((a, b) => a - b),
            'Print, Save, Cancel, Delete, Exit from the left',
          );
          const bar = page.getByRole('toolbar', { name: 'Item master actions' });
          const barBox = await bar.boundingBox();
          assert.ok(
            barBox && Math.abs(barBox.y + barBox.height - 768) <= 1,
            `the bar ends at the bottom of the window: ${JSON.stringify(barBox)}`,
          );
          assert.equal(await bar.evaluate((el) => getComputedStyle(el).position), 'fixed');
          assert.equal(await page.getByTestId('item-button-bar').count(), 1);
          // Every box of the form is inside the window, above the bar, with the work area at its top.
          await page.locator('main.content').evaluate((el) => {
            el.scrollTop = 0;
          });
          const form = await page.evaluate(() => {
            const bar = document.querySelector('[data-testid="item-button-bar"]');
            const list = document.querySelector('[data-testid="item-list"]')?.closest('.panel');
            let lowest = 0;
            for (const el of document.querySelectorAll(
              'main.content input, main.content select, main.content textarea',
            )) {
              if (bar?.contains(el) || list?.contains(el) || !el.getClientRects().length) continue;
              lowest = Math.max(lowest, el.getBoundingClientRect().bottom);
            }
            return { lowest, barTop: bar.getBoundingClientRect().top };
          });
          assert.ok(
            form.lowest > 0 && form.lowest <= form.barTop,
            `every box ends above the bar without scrolling: ${JSON.stringify(form)}`,
          );
          // The boxes the desktop draws beside others sit on their row, and Trade Type shows its value.
          const centre = async (name) => {
            const b = await label(page, name).boundingBox();
            return b.y + b.height / 2;
          };
          for (const [beside, on] of [
            ['Trade Type', 'Gr Code'],
            ['Item Type', 'Item Code'],
            ['Stk Display', 'Safe Name'],
          ])
            assert.ok(
              Math.abs((await centre(beside)) - (await centre(on))) <= 8,
              `${beside} is on the ${on} row`,
            );
          const trade = await label(page, 'Trade Type').evaluate((el) => ({
            value: el.value,
            clipped: el.scrollWidth > el.clientWidth,
            width: el.getBoundingClientRect().width,
          }));
          assert.equal(trade.value, 'GO');
          assert.equal(trade.clipped, false, `Trade Type shows its value in ${trade.width}px`);
          // The bar answers the desktop's Alt mnemonics: Alt+C is Cancel, which blanks the boxes (CLEAR_DATA).
          await label(page, 'Item Name').fill('E2E MNEMONIC');
          await page.keyboard.press('Alt+c');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === '');
          return {
            observation: `bar ${JSON.stringify(barBox)}; lowest box ${Math.round(form.lowest)} over the bar at ${Math.round(form.barTop)}; Trade Type ${trade.width}px shows ${trade.value}`,
            expected:
              'Print, Save, Cancel, Delete, Exit and every box inside 1366x768 without scrolling, Trade Type showing GO',
          };
        }),
    ),
    C(
      'entry.unit-first-of-company',
      'T01',
      'mutation',
      "CLEAR_DATA selects index 0 of the company's units in Unit Name (cboUnit.SelectedIndex = 0, MS_ITEM.cs:2861; the list is AddCboItem's, :3631-3673), on open, after Cancel and after Save, so an item saved without touching the box carries it (B201, C5-06); the web started blank and saved ''",
      async (ctx) =>
        withMasters(ctx, async () => {
          // The company has at least one unit (seedItem's GM); index 0 is whatever sorts first, a blank one included.
          await seedItem(ctx, 'IMX', 'E2E UNIT SEED');
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const first = await firstUnit(ctx);
          const unit = label(page, 'Unit Name');
          assert.equal(await unit.inputValue(), first, 'on open');
          await unit.fill('PCS');
          await cancel(page);
          assert.equal(await unit.inputValue(), first, 'after Cancel');
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          assert.equal(await unit.inputValue(), first, 'untouched on a new item');
          // The Enter that moves on is SendKeys {tab}: the box it enters has its text selected, so a unit typed there
          // replaces the preselected one.
          await label(page, 'Hsn Code').focus();
          await page.keyboard.press('Enter');
          await page.waitForFunction(() => document.activeElement?.id === 'item-unit');
          assert.deepEqual(
            await unit.evaluate((el) => [el.selectionStart, el.selectionEnd]),
            [0, first.length],
            'the preselected unit is selected when Enter moves into the box',
          );
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          assert.equal(await unit.inputValue(), first, 'after Save');
          const row = await itemRow(ctx, 'IMIMG');
          assert.equal(String(row.unit ?? '').trim(), first.toUpperCase());
          return {
            observation: `Unit Name showed '${first}' on open, after Cancel and after Save; IMIMG was saved with UNIT_NAME '${row.unit}'`,
            expected: { unit: first.toUpperCase() },
            database: { row },
            downstream: { shown: first },
          };
        }),
    ),
    C(
      'lookup.part-of-a-name-opens-the-help',
      'T04',
      'read-only',
      'MS_ITEM.cs:3407-3420: Enter in Gr Code looks the typed text up as a code (GR_CODE = text) and opens the help when there is none (P1-07); the web took the first group that contained the text',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          const group = label(page, 'Gr Code');
          // Part of the group's name: it finds the group in the list under the box, and is no group's code.
          await group.click();
          await page.keyboard.type('im gold');
          const list = page.locator('[data-lookup-open="true"]');
          await list.waitFor();
          await page.keyboard.press('Enter');
          const help = page.getByRole('dialog');
          await help.waitFor();
          assert.equal((await group.inputValue()).toUpperCase(), 'IM GOLD', 'no group was taken');
          assert.equal(await page.locator('#item-code').inputValue(), '', 'no item code was made');
          await page.keyboard.press('Escape');
          await help.waitFor({ state: 'detached' });
          // The exact code goes through as before.
          await group.fill('IMG');
          await group.press('Enter');
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Gr Code"]')?.value === 'IMG',
          );
          assert.equal(await page.getByRole('dialog').count(), 0);
          return {
            observation:
              'IM GOLD + Enter opened the group help and took nothing; IMG + Enter took the group',
            expected: { typed: 'IM GOLD', taken: '' },
          };
        }),
    ),
    C(
      'entry.unit-blank-sorts-first',
      'T01',
      'mutation',
      'AddCboItem adds every UNIT_NAME of the company in order, a blank one included (MS_ITEM.cs:3631-3648), and CLEAR_DATA selects index 0 (:2861): a company with an item that has no unit starts Unit Name blank, and does not skip to the first unit that has a name; an item saved without touching the box carries the blank (B201, K5-04)',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMX', 'E2E NO UNIT', { unit: '' });
          await seedItem(ctx, 'ININ1', 'E2E GMS UNIT', { unit: 'GMS', pr: 'IN' });
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          assert.equal(await firstUnit(ctx), '', 'the blank unit is index 0 of the list');
          await openScreen(page);
          const unit = label(page, 'Unit Name');
          assert.equal(await unit.inputValue(), '', 'on open: the blank, not GMS');
          await unit.fill('PCS');
          await cancel(page);
          assert.equal(await unit.inputValue(), '', 'after Cancel');
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          assert.equal(await unit.inputValue(), '', 'untouched on a new item');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          assert.equal(await unit.inputValue(), '', 'after Save');
          const row = await itemRow(ctx, 'IMIMG');
          assert.equal(String(row.unit ?? '').trim(), '');
          return {
            observation:
              'with a unit-less item and a GMS item in the company, Unit Name stayed blank on open, after Cancel and after Save, and IMIMG was saved with a blank UNIT_NAME',
            expected: { unit: '' },
            database: { row },
            downstream: { shown: '' },
          };
        }),
    ),
    C(
      'field.every-field',
      'T02',
      'mutation',
      'BtnSave_Click (:3225-3263) writes every box; DISPLAY_DATA (:2879-3045) shows them again, numbers as 0.00 and the bag weight as 0.0000',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await choose(page, 'im', 'img');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await fill(page, FULL);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          const row = await itemRow(ctx, 'IMIMG');
          assert.deepEqual(row, {
            pr: 'IM',
            gr: 'IMG',
            code: 'IMIMG',
            name: 'E2E IM RING IMG',
            type: 'G',
            tag: 'G',
            trade: 'GO',
            safe: 'E2E VAULT',
            hsn: '711319',
            unit: 'GM',
            rate: '1',
            stk: 'N',
            lbrrate: 350,
            lbr: 12.5,
            ght: 0.75,
            con: 1.2,
            disc: 2,
            itemrate: 6123.45,
            oth: 150,
            othtype: 'P',
            bag: 0.013,
            main: USERS.admin.user,
            // B200: the columns the form never sets take the desktop's defaults (0), not NULL.
            minstk: 0,
            avg: 0,
          });
          await openItem(page, 'IMIMG');
          const reopened = {
            product: await label(page, 'Pr Code').inputValue(),
            productName: await label(page, 'Product Name').inputValue(),
            groupName: await label(page, 'Group Name').inputValue(),
            lbrPrc: await label(page, 'Labour %').inputValue(),
            bag: await label(page, 'Bag Weight').inputValue(),
            oth: await page.locator('#item-othRateType').inputValue(),
          };
          assert.deepEqual(reopened, {
            product: 'IM',
            productName: 'E2E IM RING',
            groupName: 'E2E IM GOLD',
            lbrPrc: '12.50',
            bag: '0.0130',
            oth: 'P',
          });
          return {
            observation:
              'every box stored and shown again; the bag weight kept at the column scale (0.013)',
            expected: row,
            database: { row },
            downstream: { reopened },
          };
        }),
    ),
    C(
      'formula.val-and-format',
      'T03',
      'mutation',
      'Conversion.Val of each number box (:3245-3251); Enter shows Strings.Format(Val, "0.00"), the bag weight "0.0000" (:3559-3754); MS_ITEM_KeyPress upper-cases and drops the apostrophe (:3066-3079)',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await label(page, 'Item Name').fill('');
          await label(page, 'Item Name').focus();
          await page.keyboard.type("e2e o'val ring");
          assert.equal(await label(page, 'Item Name').inputValue(), 'E2E OVAL RING');
          const shownAfterEnter = {};
          for (const [key, typedValue] of [
            // Six characters, the box's MaxLength (resx nLbrRate); a longer value is cut by the box itself.
            ['lbrRate', '35.556'],
            ['lbrPrc', 'abc'],
            ['ghtPrc', ''],
            ['bagWt', '1.23456'],
          ]) {
            await label(page, BOXES[key]).fill(typedValue);
            await label(page, BOXES[key]).press('Enter');
            shownAfterEnter[key] = await label(page, BOXES[key]).inputValue();
          }
          assert.deepEqual(shownAfterEnter, {
            lbrRate: '35.56',
            lbrPrc: '0.00',
            ghtPrc: '0.00',
            bagWt: '1.2346',
          });
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          const row = await itemRow(ctx, 'IMIMG');
          assert.deepEqual(
            [row.name, row.lbrrate, row.lbr, row.ght, row.bag],
            ['E2E OVAL RING', 35.56, 0, 0, 1.235],
          );
          return {
            observation: `Enter showed ${JSON.stringify(shownAfterEnter)}; stored ${row.lbrrate}/${row.lbr}/${row.ght}/${row.bag}`,
            expected: shownAfterEnter,
            database: { row },
            downstream: { name: row.name },
          };
        }),
    ),
    C(
      'lookup.blank-enter-opens-help',
      'T04',
      'read-only',
      'B32, U125: tPrCode_KeyDown (:3081-3110) looks the typed code up; a blank code is not found, so MS_HELP opens (the modal dialog, PrNameL 300 and PrCodeL 100 by name, :3094-3098) and the box is filled only from a pick (MS_HELP Enter takes the current row, MS_HELP.cs:2196-2222), the cursor staying in Pr Code with the code selected (:3101-3108); Enter on the code found goes on (SendKeys {tab}, :3111-3115). The list a letter opens is not that help: a blank Enter used to fill the first product (DM DIAMOND in the 1 Dec business test). The form opens with no list (U200) and the list is wider than the code box at 1366x768 (U28): lookup-focus.item.nothing-opens-on-open. Gr Code alike (tGrCode_KeyDown :3397-3420, GrNameL, GrCodeL, TypeL, TradTypeL)',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const product = label(page, 'Pr Code');
          // The form opens with nothing over it (U200), so a blank Enter finds no list to pick from.
          await product.press('Enter');
          // A blank code is not found: the help opens over the form and nothing is picked.
          const help = page.getByRole('dialog', { name: 'Pr Code help' });
          await help.waitFor();
          assert.equal(await product.inputValue(), '', 'a blank Enter picks nothing');
          assert.equal(await help.getAttribute('aria-modal'), 'true');
          const headers = (await help.locator('th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(headers, ['PrName', 'PrCode']);
          const first = await help.locator('tbody tr').first().getAttribute('data-code');
          // Enter in the help takes its current row; the cursor stays in Pr Code.
          await page.keyboard.press('Enter');
          await help.waitFor({ state: 'detached' });
          assert.equal(await product.inputValue(), first);
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Pr Code',
          );
          // The code is found now: Enter goes on to Gr Code.
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
          );
          // The group box too: a blank Enter opens its help and fills nothing; Esc closes it.
          const group = label(page, 'Gr Code');
          await group.press('Enter');
          const groupHelp = page.getByRole('dialog', { name: 'Gr Code help' });
          await groupHelp.waitFor();
          assert.equal(await group.inputValue(), '');
          const groupHeaders = (await groupHelp.locator('th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(groupHeaders, ['GrName', 'GrCode', 'Type', 'TradType']);
          await page.keyboard.press('Escape');
          await groupHelp.waitFor({ state: 'detached' });
          assert.equal(await group.inputValue(), '');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
          );
          return {
            observation: `blank Enter kept Pr Code blank and opened the help (${headers.join(',')}); its Enter picked ${first} with the cursor in Pr Code, the next Enter went to Gr Code, whose blank Enter opened its help (${groupHeaders.join(',')})`,
            expected:
              'no pick on a blank Enter; the help opens; Enter in the help picks its current row and the cursor stays in the box',
          };
        }),
    ),
    C(
      'lookup.helps-and-question',
      'T04',
      'read-only',
      'tPrCode_KeyDown (:3081-3116) lists the products by name; tGrCode_KeyDown (:3397-3450) the groups with their type and trade type and fills the item code and name; tGrCode_Validating (:3452-3495) asks when that item exists: Yes clears the code and name, No clears the group',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'INIMG', 'E2E EXISTING CHAIN', { pr: 'IN' });
          const { page } = await ctx.session();
          // The first question is answered No, the second Yes.
          const questions = answerQuestions(page, (index) => index === 1);
          await openScreen(page);
          const product = label(page, 'Pr Code');
          // Typed in lower case: the box shows E2E IN while the search went out for e2e in; the help must be the
          // answer for that text (IN alone), not the list fetched on focus (every product).
          await product.focus();
          await page.keyboard.type('e2e in');
          await page.waitForFunction(() => {
            const box = document.querySelector('[aria-label="Pr Code"]')?.parentElement;
            const codes = [...(box?.querySelectorAll('b') ?? [])].map((b) => b.textContent.trim());
            return codes.includes('IN') && !codes.includes('IM');
          });
          const productHelp = (await product.locator('xpath=..').locator('b').allInnerTexts()).map(
            (t) => t.trim(),
          );
          // Part of a name is no code: the operator chooses the row in the list (B273).
          await product.press('ArrowDown');
          await product.press('Enter');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
          );
          assert.equal(await product.inputValue(), 'IN');
          const group = label(page, 'Gr Code');
          // First answer No: the group, code and name are cleared and the cursor goes back to the group.
          await group.fill('IMG');
          await group.press('Enter');
          await page.waitForFunction(
            () =>
              document.activeElement?.getAttribute('aria-label') === 'Gr Code' &&
              document.querySelector('[aria-label="Gr Code"]')?.value === '',
          );
          assert.equal(await label(page, 'Item Code').inputValue(), '');
          // Then Yes: the group stays, the code and name are cleared for a new code.
          await group.fill('IMG');
          await group.press('Enter');
          await page.waitForFunction(() => document.activeElement?.id === 'item-code');
          const after = {
            group: await group.inputValue(),
            groupName: await label(page, 'Group Name').inputValue(),
            type: await label(page, 'Item Type').inputValue(),
            tag: await label(page, 'Tag Type').inputValue(),
            trade: await label(page, 'Trade Type').inputValue(),
            code: await label(page, 'Item Code').inputValue(),
            name: await label(page, 'Item Name').inputValue(),
          };
          assert.deepEqual(after, {
            group: 'IMG',
            groupName: 'E2E IM GOLD',
            type: 'G',
            tag: 'G',
            trade: 'GO',
            code: '',
            name: '',
          });
          const expectedQuestion =
            "This Item already Exist in  'E2E EXISTING CHAIN' Item Name...You Want to Creat New Item...";
          assert.deepEqual(questions, [expectedQuestion, expectedQuestion]);
          return {
            observation: `product help ${productHelp.join(',')}; No then Yes on the question; after Yes ${JSON.stringify(after)}`,
            expected: { after, questions },
          };
        }),
    ),
    C(
      'children.tag-value-update',
      'T05',
      'mutation',
      "btnTagValUpdate_Click (:3969-4015): after its question, the item's tags at the location take each non-zero box where their value is zero (the wastage only with a karigar touch), and KR_FINE = KR_NET_WT × (KR_TOUCH + KR_WEST_PRC) / 100 is recomputed for the year; other locations and items are untouched",
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E TAG RING');
          await seedItem(ctx, 'IMX', 'E2E OTHER RING');
          const { page } = await ctx.session();
          const year = (await (await page.request.get('/api/me')).json()).coYear;
          const tag = (no, item, lc, values) =>
            exec(
              ctx,
              `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","TAG_NO","IT_CODE","VCH_SRNO","LBR_PRC","KR_TOUCH","KR_WEST_PRC","KR_NET_WT","KR_FINE")
               VALUES ($1,'01',$2,$3,$4,$5,1,$6,$7,0,$8,0)`,
              lc,
              year,
              no,
              item,
              ...values,
            );
          await tag('E2EIM1', 'IMIMG', '01', [0, 0, 10]);
          await tag('E2EIM2', 'IMIMG', '01', [8, 91.6, 5]);
          await tag('E2EIM3', 'IMIMG', '02', [0, 0, 10]);
          await tag('E2EIM4', 'IMX', '01', [0, 0, 10]);
          const questions = answerQuestions(page, true);
          await openScreen(page);
          await openItem(page, 'IMIMG');
          await page.getByTestId('item-button-bar').dblclick({ position: { x: 4, y: 4 } });
          await page.waitForFunction(() => document.activeElement?.id === 'item-tag-lbrPrc');
          await page.keyboard.type('12');
          await page.keyboard.press('Enter');
          await page.keyboard.type('92');
          await page.keyboard.press('Enter');
          await page.keyboard.type('1.5');
          await page.keyboard.press('Enter');
          assert.equal(await focusedId(page), 'Tag Value Update');
          const [response] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'POST', `${API}/IMIMG/tag-values`)),
            page.keyboard.press('Enter'),
          ]);
          assert.equal(response.status(), 200, await response.text());
          await message(page, 'Item Tag Value Is Update.....');
          assert.deepEqual(questions, ['Are You Sure To Update This Item Tag With New Value... ?']);
          const tags = await ctx.rows(
            `SELECT "TAG_NO" t,"LBR_PRC"::float l,"KR_TOUCH"::float k,"KR_WEST_PRC"::float w,"KR_FINE"::float f
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO" LIKE 'E2EIM%' ORDER BY "TAG_NO"`,
          );
          await exec(ctx, `DELETE FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO" LIKE 'E2EIM%'`);
          assert.deepEqual(tags, [
            { t: 'E2EIM1', l: 12, k: 92, w: 1.5, f: 9.35 },
            { t: 'E2EIM2', l: 8, k: 91.6, w: 1.5, f: 4.655 },
            { t: 'E2EIM3', l: 0, k: 0, w: 0, f: 0 },
            { t: 'E2EIM4', l: 0, k: 0, w: 0, f: 0 },
          ]);
          return {
            observation: `${JSON.stringify(await response.json())}; tags ${tags.map((t) => `${t.t}:${t.f}`).join(' ')}`,
            expected: 'the zero values set at the location, the fine recomputed',
            database: { tags },
            downstream: { answer: await response.json() },
          };
        }),
    ),
    C(
      'required.refusals',
      'T06',
      'refusal',
      'Save (:3184-3224) refuses a blank product, group and item code with their texts in that order; leaving the code taken by another item and the name taken by another code (:3497-3629); the web refuses a blank name with the desktop\'s "Please Insert Item Name" (G231); nothing written',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E TAKEN RING');
          const before = await allItems(ctx);
          const { page, requests } = await ctx.session();
          await openScreen(page);
          await button(page, 'Save').click();
          await message(page, 'Product Code Is Null Please Create Item Again..');
          // The first key after a refusal is its OK (U132): it clears the banner and does nothing else.
          await answerRefusal(page, 'Product Code Is Null Please Create Item Again..');
          const product = label(page, 'Pr Code');
          await product.fill('IN');
          await product.press('Enter');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
          );
          await button(page, 'Save').click();
          await message(page, 'Group Code Is Null Please Create Item Again..');
          await answerRefusal(page, 'Group Code Is Null Please Create Item Again..');
          await label(page, 'Gr Code').fill('IMG');
          await label(page, 'Gr Code').press('Enter');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'INIMG');
          await label(page, 'Item Code').fill('');
          await button(page, 'Save').click();
          await message(page, 'Item Code Is Null Please Create Item Again..');
          assert.equal(
            await focusedId(page),
            'Gr Code',
            'BtnSave_Click puts the cursor in the group (:3223)',
          );
          await label(page, 'Item Code').fill('IMIMG');
          await label(page, 'Item Name').focus();
          await message(
            page,
            "This Item Code already Exist in  'E2E TAKEN RING'  Item Name...Please Change It Code...",
          );
          await page.waitForFunction(() => document.activeElement?.id === 'item-code');
          await label(page, 'Item Code').fill('INIMG');
          await label(page, 'Item Name').fill('e2e taken ring');
          await label(page, 'Safe Name').focus();
          await message(
            page,
            "This Item Code already Exist in  'IMIMG'  Item Name...Please Change It Name...",
          );
          await label(page, 'Item Name').fill('');
          await button(page, 'Save').click();
          await message(page, 'Please Insert Item Name');
          assert.equal(requests.filter((r) => ['POST', 'PUT'].includes(r.method)).length, 0);
          assert.deepEqual(await allItems(ctx), before);
          return {
            observation:
              'every refusal shown with the desktop text, in the desktop order; nothing sent',
            expected: 'no ITEM_MAST row changed',
            database: { rows: before.length },
          };
        }),
    ),
    C(
      'required.name-left-blank',
      'T06',
      'refusal',
      'tItName_Validating (MS_ITEM.cs:3603-3611): leaving a blank Item Name (Tab, not Enter) says "Please Insert Item Name" and puts the cursor back in Item Name; Enter on a blank name does nothing (tItName_KeyDown :3539-3547); nothing is written (U133, K5-09)',
      async (ctx) =>
        withMasters(ctx, async () => {
          const before = await allItems(ctx);
          const { page, requests } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await label(page, 'Item Name').fill('');
          // Enter on the blank name: no text, the cursor stays.
          await label(page, 'Item Name').press('Enter');
          assert.equal(await page.locator('.msg').count(), 0);
          assert.equal(await focusedId(page), 'item-name');
          // Tab leaves the box: the text, and the cursor is back in the name.
          await page.keyboard.press('Tab');
          await message(page, 'Please Insert Item Name');
          await page.waitForFunction(() => document.activeElement?.id === 'item-name');
          assert.equal(requests.filter((r) => ['POST', 'PUT'].includes(r.method)).length, 0);
          assert.deepEqual(await allItems(ctx), before);
          return {
            observation:
              'Enter on the blank name did nothing; Tab said "Please Insert Item Name" and kept the cursor in the name',
            expected: 'no ITEM_MAST row changed',
            database: { rows: before.length },
          };
        }),
    ),
    C(
      'keyboard.refusal-clears-when-corrected',
      'T17',
      'read-only',
      "The desktop's blank-name text is a modal MsgBox (MS_ITEM.cs:3603-3611) that takes the operator's key: its Esc does not also close the form (:3141-3150) and its Alt+S does not save (U132, K5-08). Escape and Alt+S are consumed (the form stays, nothing is saved), and a letter typed into the corrected name goes on into it, so the name is whole and Enter on it goes on to Safe Name",
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page, requests } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await label(page, 'Item Name').fill('');
          await page.keyboard.press('Tab');
          await message(page, 'Please Insert Item Name');
          await page.waitForFunction(() => document.activeElement?.id === 'item-name');
          await assertRefusalBarrier(page, requests, {
            text: 'Please Insert Item Name',
            here: '/masters/items',
            again: () => page.keyboard.press('Tab'),
          });
          await page.waitForFunction(() => document.activeElement?.id === 'item-name');
          // The first key of the correction takes the old text away, before Enter is pressed, and is not lost.
          await page.keyboard.type('e2e c');
          assert.equal(
            await page.getByText('Please Insert Item Name', { exact: true }).count(),
            0,
            'the banner is gone with the first key typed into the corrected box',
          );
          await page.keyboard.type('orrected ring');
          assert.equal(await label(page, 'Item Name').inputValue(), 'E2E CORRECTED RING');
          await page.keyboard.press('Enter');
          await page.waitForFunction(() => document.activeElement?.id === 'item-safe');
          assert.equal(await page.locator('.msg').count(), 0);
          return {
            observation:
              'Escape and Alt+S were consumed with the form still open; the name typed whole; Enter moved on to Safe Name',
            expected: 'no banner after the box is corrected',
          };
        }),
    ),
    C(
      'create.desktop-column-defaults',
      'T07',
      'mutation',
      "The DataRow names the boxes of the form (:3225-3263) and SQL Server fills the other columns of ITEM_MAST from its default constraints (01_Schema.sql:353, :1748-1815): MIN_STK, the averages, the opening touch and fine, the pieces and the other rates 0, BULK_SALE 'Y' and DATA_TRFR 'N'; a saved item differs from the desktop's row in MAIN_USER and the code only (B200, C5-07, C5-17)",
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          const [row] = await ctx.rows(
            `SELECT "BULK_SALE" bulk,"DATA_TRFR" trfr,"OTH_RATE_TYPE" othtype,"ITM_WITH_LOT_STK" lot,"IT_TOUCH"::float it_touch,
                    "IT_WEST"::float it_west,"OTHER_RATE"::float other_rate,"MIN_STK"::float min_stk,"AVG_TOUCH"::float avg_touch,
                    "AVG_FINE"::float avg_fine,"AVG_NWT"::float avg_nwt,"AVG_RATE"::float avg_rate,"OP_TOUCH"::float op_touch,
                    "OP_FINE"::float op_fine,"MRP_DISC_PRC"::float mrp_disc,"TOT_PCS"::float tot_pcs,"PCS_RATE"::float pcs_rate
               FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='IMIMG'`,
          );
          assert.deepEqual(row, {
            bulk: 'Y',
            trfr: 'N',
            othtype: 'W',
            lot: 'N',
            it_touch: 0,
            it_west: 0,
            other_rate: 0,
            min_stk: 0,
            avg_touch: 0,
            avg_fine: 0,
            avg_nwt: 0,
            avg_rate: 0,
            op_touch: 0,
            op_fine: 0,
            mrp_disc: 0,
            tot_pcs: 0,
            pcs_rate: 0,
          });
          return {
            observation:
              "the saved item has 0 in every average, opening and rate column, BULK_SALE 'Y' and DATA_TRFR 'N'",
            expected: row,
            database: { row },
            downstream: {},
          };
        }),
    ),
    C(
      'create.footprint',
      'T07',
      'mutation',
      'A new item writes one ITEM_MAST row (:3225-3263) and no other table changes',
      async (ctx) =>
        withMasters(ctx, async () => {
          const counts = async () =>
            (
              await ctx.rows(
                `SELECT (SELECT count(*)::int FROM "ITEM_MAST" WHERE tenant_id=$1) i,
                        (SELECT count(*)::int FROM "PRODUCT_MAST" WHERE tenant_id=$1) p,
                        (SELECT count(*)::int FROM "GROUP_MAST" WHERE tenant_id=$1) g,
                        (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1) s,
                        (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1) d`,
              )
            )[0];
          const before = await counts();
          const { page } = await ctx.session();
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          assert.equal((await save(page)).status(), 201);
          await saved(page);
          const after = await counts();
          assert.deepEqual(after, { ...before, i: before.i + 1 });
          // WP-36: the hidden desktop columns a new item writes (MS_ITEM.cs:3261-3263): N, N, 0; AC_MEMB_COM_PRC 0.
          const [hidden] = await ctx.rows(
            `SELECT "TAX_FREE_ITEM" tf,"APP_ITEM" app,"EMP_COM_PRC" emp,"AC_MEMB_COM_PRC" memb FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
            'IMIMG',
          );
          assert.deepEqual(hidden, { tf: 'N', app: 'N', emp: 0, memb: 0 });
          const list = await listed(page);
          assert.deepEqual(list, await dbList(ctx));
          return {
            observation: `ITEM_MAST ${before.i} → ${after.i}; nothing else changed; hidden columns ${JSON.stringify(hidden)}`,
            expected: 'one row; TAX_FREE_ITEM N, APP_ITEM N, EMP_COM_PRC 0, AC_MEMB_COM_PRC 0',
            database: { before, after, hidden },
            downstream: { listed: list.some(([c]) => c === 'IMIMG') },
          };
        }),
    ),
    C(
      'reopen.unchanged-save',
      'T08',
      'mutation',
      'DISPLAY_DATA then Save with nothing changed writes the same values; the web keeps MIN_STK and the averages (G231) and MAIN_USER stays the stored user (:2990)',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E REOPEN RING', { minstk: 5, avg: 91.6, lbr: 9 });
          // A migrated desktop item's hidden values: DISPLAY_DATA reloads them, so the save keeps them (:2989, :3024, :3032).
          await exec(
            ctx,
            `UPDATE "ITEM_MAST" SET "TAX_FREE_ITEM"='Y',"APP_ITEM"='Y',"EMP_COM_PRC"=2.5 WHERE tenant_id=$1 AND "IT_CODE"='IMIMG'`,
          );
          const before = await allItems(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await openItem(page, 'IMIMG');
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          await saved(page);
          const after = await allItems(ctx);
          const row = await itemRow(ctx, 'IMIMG');
          assert.deepEqual([row.minstk, row.avg, row.main, row.lbr], [5, 91.6, 'DESKUSER', 9]);
          const [hidden] = await ctx.rows(
            `SELECT "TAX_FREE_ITEM" tf,"APP_ITEM" app,"EMP_COM_PRC" emp,"AC_MEMB_COM_PRC" memb FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
            'IMIMG',
          );
          assert.deepEqual(hidden, { tf: 'Y', app: 'Y', emp: 2.5, memb: 0 });
          return {
            observation: `MIN_STK ${row.minstk}, AVG_TOUCH ${row.avg}, MAIN_USER ${row.main} after an unchanged save`,
            expected: { minstk: 5, avg: 91.6, main: 'DESKUSER' },
            database: { before: before.length, after: after.length, row },
            downstream: { status: response.status() },
          };
        }),
    ),
    C(
      'edit.boxes',
      'T09',
      'mutation',
      'An opened item saves its changed boxes in place; the product and group stay read-only (DISPLAY_DATA makes only tPrCode read-only, :3043) and the Item Code stays editable (U134)',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E EDIT RING', { minstk: 5 });
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await openItem(page, 'IMIMG');
          const readOnly = await page.evaluate(() => [
            document.querySelector('[aria-label="Pr Code"]')?.readOnly,
            document.querySelector('[aria-label="Gr Code"]')?.readOnly,
            document.querySelector('#item-code')?.readOnly,
          ]);
          assert.deepEqual(readOnly, [true, true, false]);
          await fill(page, { name: 'E2E EDIT RING 22K', lbrPrc: '14', unit: 'PCS', rateType: 'P' });
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          await saved(page);
          const row = await itemRow(ctx, 'IMIMG');
          assert.deepEqual(
            [row.name, row.lbr, row.unit, row.rate, row.minstk, row.main],
            ['E2E EDIT RING 22K', 14, 'PCS', 'P', 5, 'DESKUSER'],
          );
          const list = await listed(page);
          assert.ok(list.some(([c, n]) => c === 'IMIMG' && n === 'E2E EDIT RING 22K'));
          return {
            observation: 'renamed, labour 14, unit PCS, Pcs Wise; MIN_STK and MAIN_USER kept',
            expected: { name: 'E2E EDIT RING 22K' },
            database: { row },
            downstream: { list: list.length },
          };
        }),
    ),
    C(
      'edit.code-stays-editable-and-saves-a-copy',
      'T09',
      'mutation',
      'DISPLAY_DATA makes only Product Code read-only (MS_ITEM.cs:3043), so the Item Code of an opened item takes typing; BtnSave_Click deletes the row of the code in the box and inserts one (:3225-3263), so a Save under another code writes a copy and leaves the old item as it was (U134, K5-10). The copy carries what DISPLAY_DATA reloaded into the boxes Lite hides and Save writes back (MAIN_USER, Unicode name, Ac Item, Tag Oth Detail, Oth Detail Posting, Tax Free, App Item, the employee commission: :2986-3040, :3252-3263); the columns the DataRow leaves out (MIN_STK) take the table defaults',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E COPY SOURCE', { minstk: 5, lbr: 9 });
          await exec(
            ctx,
            `UPDATE "ITEM_MAST" SET "UNICODE_NAME"='E2E UNI',"AC_ITEM"='AC1',"TAG_IDTL_COL"='Y',"OTH_DETL_POSTING"='Y',
                    "TAX_FREE_ITEM"='Y',"APP_ITEM"='Y',"EMP_COM_PRC"=2.5
              WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"='IMIMG'`,
          );
          const hiddenOf = async (code) =>
            (
              await ctx.rows(
                `SELECT "MAIN_USER" main,"UNICODE_NAME" uni,"AC_ITEM" ac,"TAG_IDTL_COL" tagcol,"OTH_DETL_POSTING" post,
                        "TAX_FREE_ITEM" tf,"APP_ITEM" app,"EMP_COM_PRC"::float emp
                   FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
                code,
              )
            )[0];
          const { page, requests } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await openItem(page, 'IMIMG');
          const code = label(page, 'Item Code');
          assert.equal(
            await code.evaluate((el) => el.readOnly),
            false,
            'the code box takes typing',
          );
          // The K5 run selected the code and typed K5Z, and the box kept the old code.
          await code.fill('imx');
          assert.equal(await code.inputValue(), 'IMX');
          // The old name would be refused on leaving it (another code has it, :3613-3628): a copy needs its own.
          await fill(page, { name: 'E2E COPY TARGET' });
          const sent = requests.length;
          const response = await save(page);
          assert.equal(response.request().method(), 'POST');
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          const writes = requests
            .slice(sent)
            .filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method))
            .map((r) => `${r.method} ${r.path} ${r.status}`);
          assert.deepEqual(writes, [`POST /api${API} 201`]);
          const source = await itemRow(ctx, 'IMIMG');
          const copy = await itemRow(ctx, 'IMX');
          assert.deepEqual(
            [source.name, source.minstk, source.lbr, source.main],
            ['E2E COPY SOURCE', 5, 9, 'DESKUSER'],
            'the old item is as it was',
          );
          // MIN_STK is left out of the DataRow (:3225-3263) and takes the table default 0; the shown boxes are the opened item's.
          assert.deepEqual(
            [copy.name, copy.pr, copy.gr, copy.lbr, copy.minstk],
            ['E2E COPY TARGET', 'IM', 'IMG', 9, 0],
          );
          const carried = {
            main: 'DESKUSER',
            uni: 'E2E UNI',
            ac: 'AC1',
            tagcol: 'Y',
            post: 'Y',
            tf: 'Y',
            app: 'Y',
            emp: 2.5,
          };
          assert.deepEqual(
            await hiddenOf('IMX'),
            carried,
            "the copy carries the opened item's values",
          );
          assert.deepEqual(await hiddenOf('IMIMG'), carried, 'and the opened item keeps them');
          const list = await listed(page);
          assert.ok(list.some(([c, n]) => c === 'IMIMG' && n === 'E2E COPY SOURCE'));
          assert.ok(list.some(([c, n]) => c === 'IMX' && n === 'E2E COPY TARGET'));
          return {
            observation:
              "the Item Code of the opened item took IMX; Save created IMX as a copy (POST) that carries IMIMG's MAIN_USER, Unicode name, Ac Item, flags and commission, with MIN_STK 0, and left IMIMG as it was",
            expected: { source: 'E2E COPY SOURCE', copy: 'E2E COPY TARGET', carried },
            database: { source, copy, carried: await hiddenOf('IMX') },
            downstream: { writes },
          };
        }),
    ),
    C(
      'list.enter-runs-display-data-for-the-code-box',
      'T04',
      'read-only',
      "DGV_KeyDown, Enter (MS_ITEM.cs:3378-3383): the row's code goes into Product Code, DISPLAY_DATA reads the item named in the Item Code box (CLEAR_DATA blanks the boxes first, :2879-2883) and the cursor goes to Group; only a double click copies the row's code into Item Code and opens it (DGV_DoubleClick :3390-3395) (U134, K5-10)",
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E ROW ONE RING');
          await seedItem(ctx, 'INIMG', 'E2E ROW TWO CHAIN', { pr: 'IN' });
          const { page, requests } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const row = (code) => page.getByTestId('item-list').locator(`tr[data-code="${code}"]`);
          const itemReads = (from) =>
            requests
              .slice(from)
              .filter(
                (r) => r.method === 'GET' && /\/masters\/item-master\/[A-Z0-9]+$/.test(r.path),
              )
              .map((r) => r.path);
          // Nothing in the Item Code box: the row is not opened, the entry is cleared and the cursor goes to Group.
          await row('IMIMG').focus();
          let from = requests.length;
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Gr Code',
          );
          await page.waitForTimeout(300);
          assert.equal(await label(page, 'Item Code').inputValue(), '');
          assert.equal(await label(page, 'Pr Code').inputValue(), '');
          assert.deepEqual(itemReads(from), [], 'the row was not read');
          // An item opened by a double click: Enter on another row reads the item named in the Item Code box again.
          await openItem(page, 'IMIMG');
          await label(page, 'Item Name').fill('E2E EDITED NOT SAVED');
          await row('INIMG').focus();
          from = requests.length;
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            () =>
              document.activeElement?.getAttribute('aria-label') === 'Gr Code' &&
              document.querySelector('#item-name')?.value === 'E2E ROW ONE RING',
          );
          assert.equal(await label(page, 'Item Code').inputValue(), 'IMIMG');
          assert.equal(await label(page, 'Pr Code').inputValue(), 'IM');
          assert.deepEqual(itemReads(from), ['/api/masters/item-master/IMIMG']);
          return {
            observation:
              'Enter with a blank Item Code cleared the entry with the cursor in Gr Code and read no row; with IMIMG in the box it read IMIMG again (not the INIMG row) and dropped the unsaved name',
            expected: { cursor: 'Gr Code', read: ['IMIMG'] },
          };
        }),
    ),
    C(
      'delete.lifecycle',
      'T10',
      'mutation',
      'BtnDelete_Click (:3302-3355): stock rows and a default code are refused before the question, a blank code says "Please Select Item For Delete."; No keeps the item; Yes deletes it with "Delete Success."',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E STOCK RING');
          await seedItem(ctx, 'OG', 'E2E OLD GOLD');
          await seedItem(ctx, 'ININ1', 'E2E FREE CHAIN', { pr: 'IN' });
          await exec(
            ctx,
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","ITM_SIGN","ITM_GWT","ITM_NWT","TAG_NO")
             VALUES ($1,'01','01','2024-2025','OPN','00001','2024-04-01','IMIMG','+',5,5,'N')`,
          );
          const { page } = await ctx.session();
          let questions = answerQuestions(page, false);
          await openScreen(page);
          await button(page, 'Delete').click();
          await message(page, 'Please Select Item For Delete.');
          await openItem(page, 'IMIMG');
          await button(page, 'Delete').click();
          await message(page, "You Can't Delete Record This Item Use in Transaction....");
          await cancel(page);
          await openItem(page, 'OG');
          await button(page, 'Delete').click();
          await message(page, 'You Cant Delete Record This Item Code Is Default Code....');
          assert.deepEqual(questions, [], 'refused before the question');
          await cancel(page);
          await openItem(page, 'ININ1');
          await button(page, 'Delete').click();
          await page.waitForTimeout(300);
          assert.deepEqual(questions, [QUESTION]);
          assert.ok(await itemRow(ctx, 'ININ1'), 'No keeps it');
          questions = answerQuestions(page, true);
          const [removed] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'DELETE', `${API}/ININ1`)),
            button(page, 'Delete').click(),
          ]);
          assert.equal(removed.status(), 200, await removed.text());
          await message(page, 'Delete Success.');
          await page.waitForFunction(
            () => !document.querySelector('[data-testid="item-list"] tr[data-code="ININ1"]'),
          );
          assert.equal(await itemRow(ctx, 'ININ1'), undefined);
          assert.ok(await itemRow(ctx, 'IMIMG'));
          assert.ok(await itemRow(ctx, 'OG'));
          return {
            observation:
              'blank, stock and default refused without the question; No kept ININ1; Yes deleted it',
            expected: 'the desktop order and texts',
            database: { deleted: 'ININ1' },
            downstream: { list: (await listed(page)).length },
          };
        }),
    ),
    C(
      'rights.view-only',
      'T11',
      'refusal',
      'MS_ITEM_Load reads FRM_EDIT/FRM_DELETE/FRM_PRINT of the user\'s rights row (:2548-2560): Save of an opened item and Delete answer "You Have No Rights.....", Print "You Have No Print Rights....." (:3184-3190, :3311-3315, :3697-3705); a new item needs only the view right; the tag update needs the edit right on the web (G231)',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E RIGHTS RING');
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='IMIMG'`,
            SECOND_TENANT,
          );
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME") VALUES ($1,'01','IMIMG','SENTINEL')`,
            SECOND_TENANT,
          );
          await exec(
            ctx,
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Master','Item','Y','N','N','N')`,
            USERS.clerk.user,
          );
          try {
            const { page, requests } = await ctx.session(as(USERS.clerk.user));
            answerQuestions(page, true);
            await openScreen(page);
            const opened = await openItem(page, 'IMIMG');
            await fill(page, { lbrPrc: '20' });
            await button(page, 'Save').click();
            await message(page, 'You Have No Rights.....');
            await button(page, 'Delete').click();
            await message(page, 'You Have No Rights.....');
            await button(page, 'Print').click();
            await message(page, 'You Have No Print Rights.....');
            assert.equal(requests.filter((r) => ['PUT', 'DELETE'].includes(r.method)).length, 0);
            const direct = [
              (
                await page.request.put(`/api${API}/IMIMG`, {
                  data: {
                    productCode: 'IM',
                    groupCode: 'IMG',
                    name: 'X',
                    expectedVersion: opened.version,
                  },
                })
              ).status(),
              (
                await page.request.delete(`/api${API}/IMIMG?expectedVersion=${opened.version}`)
              ).status(),
              (
                await page.request.post(`/api${API}/IMIMG/tag-values`, { data: { lbrPrc: '5' } })
              ).status(),
            ];
            assert.deepEqual(direct, [403, 403, 403]);
            await cancel(page);
            await choose(page, 'IN', 'IMG');
            await page.waitForFunction(
              () => document.querySelector('#item-code')?.value === 'INIMG',
            );
            const created = await save(page);
            assert.equal(created.status(), 201, await created.text());
            await saved(page);
            const rows = { IMIMG: await itemRow(ctx, 'IMIMG'), INIMG: await itemRow(ctx, 'INIMG') };
            assert.equal(rows.IMIMG.lbr, 0);
            assert.equal(rows.INIMG.main, USERS.clerk.user);
            const sentinel = await ctx.owner.$queryRawUnsafe(
              `SELECT "IT_NAME" name FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='IMIMG'`,
              SECOND_TENANT,
            );
            assert.deepEqual(sentinel, [{ name: 'SENTINEL' }]);
            const printer = await ctx.session(as(USERS.printViewer.user));
            const refused = await openScreen(printer.page);
            assert.equal(refused.status(), 403);
            await message(printer.page, 'You Have No Rights.....');
            return {
              observation: `clerk refused on screen; direct ${direct.join('/')}; clerk created INIMG; e2eprint refused ${refused.status()}`,
              expected:
                'the desktop texts, 403s, a new item allowed, the sentinel tenant untouched',
              database: { rows, sentinel },
            };
          } finally {
            await exec(
              ctx,
              `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Item'`,
              USERS.clerk.user,
            );
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='IMIMG'`,
              SECOND_TENANT,
            );
          }
        }),
    ),
    C(
      'concurrency.two-operators',
      'T12',
      'mutation',
      'Two operators open one item: the first save wins and the second is refused with 409 (version token, G231) where the desktop lets the later save win; two new entries with one code: the second is refused with the code text under the company lock',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E RACE RING');
          const a = (await ctx.session()).page;
          const b = (await ctx.session(as(USERS.admin.user, `${USERS.admin.user}#2`))).page;
          await openScreen(a);
          await openScreen(b);
          await openItem(a, 'IMIMG');
          await openItem(b, 'IMIMG');
          await fill(a, { lbrPrc: '11' });
          const first = await save(a);
          assert.equal(first.status(), 200, await first.text());
          await saved(a);
          await fill(b, { lbrPrc: '12' });
          const second = await save(b);
          assert.equal(second.status(), 409);
          await message(b, CONFLICT);
          assert.equal((await itemRow(ctx, 'IMIMG')).lbr, 11);
          await cancel(b);
          await choose(a, 'IN', 'IMG');
          await a.waitForFunction(() => document.querySelector('#item-code')?.value === 'INIMG');
          await choose(b, 'IN', 'IMG');
          await b.waitForFunction(() => document.querySelector('#item-code')?.value === 'INIMG');
          await fill(b, { name: 'E2E OTHER NAME' });
          assert.equal((await save(a)).status(), 201);
          await saved(a);
          const late = await save(b);
          assert.equal(late.status(), 400);
          await message(
            b,
            "This Item Code already Exist in  'E2E IN CHAIN IMG'  Item Name...Please Change It Code...",
          );
          const row = await itemRow(ctx, 'INIMG');
          assert.equal(row.name, 'E2E IN CHAIN IMG');
          return {
            observation: `edit race ${first.status()} then ${second.status()}; new-code race 201 then ${late.status()}`,
            expected: 'one result per race and a defined refusal',
            database: { row },
            downstream: { second: second.status(), late: late.status() },
          };
        }),
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'The same edit sent again after a lost answer gets the first answer (web-conditions.md); a replayed new item gets its first answer too, and no second row appears',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E RETRY RING');
          const { page } = await ctx.session();
          await openScreen(page);
          await openItem(page, 'IMIMG');
          await fill(page, { discPrc: '3' });
          const first = await save(page);
          assert.equal(first.status(), 200);
          await saved(page);
          const resent = await page.request.fetch(first.request());
          const replayEdit = resent.status();
          assert.equal(replayEdit, 200, await resent.text());
          assert.equal(resent.headers()['idempotency-replayed'], 'true');
          await choose(page, 'IN', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'INIMG');
          const created = await save(page);
          assert.equal(created.status(), 201);
          await saved(page);
          const replayCreate = (await page.request.fetch(created.request())).status();
          assert.equal(replayCreate, 201);
          const count = await ctx.rows(
            `SELECT count(*)::int n FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='INIMG'`,
          );
          assert.equal(count[0].n, 1);
          return {
            observation: `replayed edit ${replayEdit}; replayed create ${replayCreate}; one INIMG row`,
            expected: 'the edit replay answered from its receipt, one row',
            database: { count: count[0].n, disc: (await itemRow(ctx, 'IMIMG')).disc },
            downstream: { replayEdit, replayCreate },
          };
        }),
    ),
    C(
      'rollback.update-fault',
      'T14',
      'mutation',
      'BtnSave_Click deletes the row before it inserts the new one (:3225-3263); a fault in the write must leave the item as it was (the desktop would leave the item deleted)',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E FAULT RING', { minstk: 5 });
          const before = await allItems(ctx);
          await ctx.owner.$executeRawUnsafe(
            `CREATE OR REPLACE FUNCTION e2e_item_fault() RETURNS trigger LANGUAGE plpgsql AS $f$
             BEGIN
               IF NEW."HSN_CODE" = 'E2EFAULT' THEN RAISE EXCEPTION 'e2e fault in the item write'; END IF;
               RETURN NEW;
             END $f$`,
          );
          await ctx.owner.$executeRawUnsafe(
            `CREATE TRIGGER e2e_item_fault BEFORE INSERT OR UPDATE ON "ITEM_MAST" FOR EACH ROW EXECUTE FUNCTION e2e_item_fault()`,
          );
          try {
            const { page } = await ctx.session();
            await openScreen(page);
            await openItem(page, 'IMIMG');
            await fill(page, { name: 'E2E FAULT CHANGED', hsn: 'e2efault' });
            const failed = await save(page);
            assert.equal(failed.status(), 400, await failed.text());
            assert.deepEqual(await allItems(ctx), before);
            return {
              observation: `the save answered ${failed.status()}; every ITEM_MAST row is as before`,
              expected: 'no change',
              database: { rows: before.length },
              downstream: { status: failed.status() },
            };
          } finally {
            await ctx.owner.$executeRawUnsafe(
              `DROP TRIGGER IF EXISTS e2e_item_fault ON "ITEM_MAST"`,
            );
            await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_item_fault()`);
          }
        }),
    ),
    C(
      'history.company-wide',
      'T15',
      'mutation',
      'ITEM_MAST has no year: MS_ITEM reads and writes by CO_CODE and IT_CODE (:2548-2784, :3225), so an item saved in this year is listed in the historic year too',
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session(
            as(USERS.admin.user, `${USERS.admin.user}#item-history`),
          );
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          assert.equal((await save(page)).status(), 201);
          await saved(page);
          await page.goto('/select');
          await page.getByRole('heading', { name: 'Open Company', exact: true }).waitFor();
          await page.getByRole('combobox', { name: 'FINANCIAL YEAR' }).selectOption('2024-2025');
          await button(page, 'Open').click();
          await page.waitForURL('**/dashboard');
          await openScreen(page);
          const list = await listed(page);
          assert.ok(list.some(([c]) => c === 'IMIMG'));
          return {
            observation: `the historic year lists IMIMG among ${list.length} items`,
            expected: 'the same items in every year',
            database: { row: await itemRow(ctx, 'IMIMG') },
            downstream: { listed: true },
          };
        }),
    ),
    C(
      'output.print-right-only',
      'T16',
      'output',
      'The Print button runs BtnPrint_Click_1 (:3697-3705, wired at :990): it checks the print right and prints nothing; the ItemMast report call in BtnPrint_Click (:3357-3364) is not wired to the button',
      async (ctx) =>
        withMasters(ctx, async () => {
          await seedItem(ctx, 'IMIMG', 'E2E PRINT RING');
          const { page, requests } = await ctx.session();
          await openScreen(page);
          await openItem(page, 'IMIMG');
          // The product help's search on focus is debounced (LookupPicker, 180 ms) and may still go out after the item opened.
          await page.waitForTimeout(400);
          const sent = requests.length;
          await button(page, 'Print').click();
          await page.waitForTimeout(400);
          const after = requests.slice(sent).map((r) => `${r.method} ${r.path}`);
          assert.deepEqual(after, []);
          assert.equal(await page.locator('.msg').count(), 0);
          assert.equal(await label(page, 'Item Code').inputValue(), 'IMIMG');
          return {
            observation: 'Print with the right sent nothing and showed nothing',
            expected: 'nothing',
            output: { requests: after },
          };
        }),
    ),
    C(
      'keyboard.desktop-keys',
      'T17',
      'mutation',
      "MS_ITEM_KeyPress (:3066-3079), the boxes' Enter keys (:3081-3116, :3397-3450, :3519-3754), F1 in the list and the double click (:3366-3395), Esc (:3141-3155) and the &Save mnemonic",
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const step = async (text, expectFocus) => {
            if (text) await page.keyboard.type(text);
            await page.keyboard.press('Enter');
            await page.waitForFunction(
              (want) =>
                (document.activeElement?.getAttribute('aria-label') ||
                  document.activeElement?.id ||
                  document.activeElement?.textContent?.trim()) === want,
              expectFocus,
            );
          };
          await step('im', 'Gr Code');
          await step('img', 'item-code');
          assert.equal(await label(page, 'Item Code').inputValue(), 'IMIMG');
          await step('', 'Tag Type');
          await step('', 'item-name');
          await step('', 'item-safe');
          await step('', 'item-hsn');
          await step('7113', 'item-unit');
          await step('gm', 'item-rateType');
          await step('', 'Labour Rate');
          await step('350', 'Labour %');
          await step('12.5', 'Ght %');
          await step('', 'Conversion %');
          await step('', 'Discount %');
          await step('', 'Item Rate');
          await step('6123.45', 'Oth itm Rate');
          await step('', 'item-othRateType');
          await step('', 'Bag Weight');
          await step('0.5', 'Save');
          assert.equal(await label(page, 'Bag Weight').inputValue(), '0.5000');
          const created = await save(page, () => page.keyboard.press('Enter'));
          assert.equal(created.status(), 201, await created.text());
          await saved(page);
          await page.getByTestId('item-list').locator('tr[data-code="IMIMG"]').focus();
          await page.keyboard.press('F1');
          assert.equal(await focusedId(page), 'Search record');
          await page.keyboard.type('e2e im');
          const filtered = await listed(page);
          assert.ok(
            filtered.length >= 1 &&
              filtered.every(([c, n]) => n.startsWith('E2E IM') || c.startsWith('E2E IM')),
          );
          // A double click opens the row with the cursor in the name (DGV_DoubleClick, :3390-3395).
          const [opened] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `${API}/IMIMG`)),
            page.getByTestId('item-list').locator('tr[data-code="IMIMG"]').dblclick(),
          ]);
          assert.equal(opened.status(), 200);
          await page.waitForFunction(() => document.activeElement?.id === 'item-name');
          await label(page, 'Discount %').fill('1');
          const altSaved = await save(page, () => page.keyboard.press('Alt+s'));
          assert.equal(altSaved.status(), 200, await altSaved.text());
          await saved(page);
          await page.keyboard.press('Escape');
          await page.waitForURL((url) => !url.pathname.startsWith('/masters/items'));
          const row = await itemRow(ctx, 'IMIMG');
          assert.deepEqual(
            [row.name, row.hsn, row.unit, row.lbrrate, row.lbr, row.itemrate, row.bag, row.disc],
            ['E2E IM RING IMG', '7113', 'GM', 350, 12.5, 6123.45, 0.5, 1],
          );
          return {
            observation:
              'keyed in with Enter through every box, saved with Enter, reopened from the list by a double click and saved with Alt+S; Esc left',
            expected: 'every desktop key as listed in the source',
            database: { row },
            downstream: { leftTo: new URL(page.url()).pathname },
          };
        }),
    ),
    C(
      'keyboard.esc-with-focus-on-the-page',
      'T17',
      'read-only',
      "MS_ITEM sets KeyPreview (:2538) and subscribes MS_ITEM_KeyDown (:1838), so the form sees Esc wherever the focus is; Esc closes the form (:3147-3149). A browser has a state the desktop form never has: focus on no control, after a click on the page background. Esc must close Item Master there too, and a key aimed at the header Company box stays the header's (GB-02, the G239 pattern)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        const left = await escLeavesWithNoFocus(page, {
          heading: 'Item Master',
          path: '/masters/items',
        });
        return {
          observation: `Esc with the focus on the page body left Item Master for ${left.leftTo}`,
          expected: { focusOnBody: true, leaves: '/masters/items' },
          downstream: left,
        };
      },
    ),
    C(
      'journey.item-on-a-sale',
      'T18',
      'mutation',
      "An item saved here is sold on the Sales Invoice: the line is credited to its group's SALE_AC (sales.ts, G169) and the invoice prints the item's HSN code (invoice.ts reads ITEM_MAST.HSN_CODE first); the sale is then deleted",
      async (ctx) =>
        withMasters(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          await fill(page, { hsn: '711311' });
          assert.equal((await save(page)).status(), 201);
          await saved(page);
          await exec(
            ctx,
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","ITM_SIGN","ITM_GWT","ITM_NWT","TAG_NO")
             VALUES ($1,'01','01','2024-2025','OPN','00001','2024-04-01','IMIMG','+',100,100,'N')`,
          );
          await page.goto('/txn/sales');
          await page.getByRole('heading', { name: 'Sales Invoice', exact: true }).waitFor();
          const party = page.getByPlaceholder('search accounts… (F1)').first();
          await party.fill(PARTIES.local.code);
          await party
            .locator('xpath=..')
            .getByText(PARTIES.local.code, { exact: true })
            .first()
            .waitFor();
          await party.press('Enter');
          const line = (column) =>
            page.locator(`[data-grid-row="0"][data-grid-column="${column}"] input`).first();
          await line(0).fill('IMIMG');
          await line(0).press('Escape');
          for (const [column, value] of [
            [2, '1'],
            [3, '10.25'],
            [4, '10'],
            [5, '91.6'],
            [6, '6123.45'],
            [7, '237.5'],
          ])
            await line(column).fill(value);
          const [sold] = await Promise.all([
            page.waitForResponse(
              (r) =>
                /\/api\/sales(\/|$)/.test(path(r)) &&
                ['POST', 'PUT'].includes(r.request().method()),
            ),
            page.getByRole('button', { name: 'Save', exact: true }).click(),
          ]);
          assert.equal(sold.status(), 201, await sold.text());
          const vchNo = String((await sold.json()).vchNo).padStart(5, '0');
          try {
            // 10 g × 6,123.45 + 10 g × 237.50 = 61,234 + 2,375 = 63,609 (each line amount Math.Round(.., 0), half to even:
            // TR_SALE.cs:10343-10362) credited to group IMG's sales account (SALES).
            const lines = await ctx.rows(
              `SELECT "IT_CODE" it FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
              vchNo,
            );
            assert.deepEqual(lines, [{ it: 'IMIMG' }]);
            const legs = await ctx.rows(
              `SELECT "AC_CODE" ac,"CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 AND "AC_CODE"='SALES'`,
              vchNo,
            );
            assert.deepEqual(legs, [{ ac: 'SALES', cr: 63609 }]);
            const me = await (await page.request.get('/api/me')).json();
            const invoice = await page.request.get(
              `/api/sales/invoice?coBook=SL&coYear=${encodeURIComponent(me.coYear)}&vchNo=${vchNo}&format=html&copy=O`,
            );
            assert.equal(invoice.status(), 200);
            assert.ok(
              (await invoice.text()).includes('711311'),
              "the invoice prints the item's HSN code",
            );
            return {
              observation: `sale ${vchNo} of IMIMG credited 63609.00 to SALES; the invoice prints HSN 711311`,
              expected: { leg: 63609, hsn: '711311' },
              database: { lines, legs },
              downstream: { vchNo },
            };
          } finally {
            const read = await page.request.get(`/api/sales/${vchNo}?coBook=SL`);
            const version = (await read.json()).version;
            const removed = await page.request.delete(
              `/api/sales/${vchNo}?coBook=SL&expectedVersion=${encodeURIComponent(version)}`,
            );
            assert.equal(removed.status(), 200, await removed.text());
          }
        }),
    ),
    C(
      'b236.items-with-units-open-on-gms',
      'T01',
      'mutation',
      "B236: every item of the desktop's template company has a unit (ITEM_MAST.json: GMS, one PCS), so AddCboItem's list (SELECT UNIT_NAME ... GROUP BY UNIT_NAME ORDER BY UNIT_NAME, MS_ITEM.cs:3634) starts at GMS and CLEAR_DATA selects it (:2861). The seeded items (the installer's and the fixture's, as the demo seed's) now carry GMS, so Master > Item opens on GMS and an item saved without touching the box is saved with GMS",
      async (ctx) =>
        withMasters(ctx, async () => {
          const blank = await ctx.rows(
            `SELECT "IT_CODE" c FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND coalesce(btrim("UNIT_NAME"),'')=''`,
          );
          assert.deepEqual(
            blank,
            [],
            `no item of the company is without a unit: ${blank.map((row) => row.c)}`,
          );
          assert.equal(await firstUnit(ctx), 'GMS');
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const unit = label(page, 'Unit Name');
          assert.equal(await unit.inputValue(), 'GMS', 'on open');
          await choose(page, 'IM', 'IMG');
          await page.waitForFunction(() => document.querySelector('#item-code')?.value === 'IMIMG');
          assert.equal(await unit.inputValue(), 'GMS', 'untouched on a new item');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await saved(page);
          assert.equal(await unit.inputValue(), 'GMS', 'after Save');
          const row = await itemRow(ctx, 'IMIMG');
          assert.equal(String(row.unit ?? '').trim(), 'GMS');
          return {
            observation: `Unit Name opened on GMS; IMIMG saved untouched with UNIT_NAME '${row.unit}'`,
            expected: { unit: 'GMS' },
            database: { row },
            downstream: { shown: 'GMS' },
          };
        }),
    ),
    ...itemC3Cases(C),
  ],
};
