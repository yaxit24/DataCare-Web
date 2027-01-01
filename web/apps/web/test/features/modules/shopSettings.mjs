import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';

/** Company / Settings (O1): the page's own steps, and the company's column setup of one grid put back after a case. */
export async function openShopSettings(page) {
  await page.goto('/company/settings');
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  await page.getByTestId('setting-columns').waitFor();
}
export async function saveShopSettings(page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.msg.ok').filter({ hasText: 'Settings saved' }).waitFor();
}
/** Unticks every column of the grid `book` (its COL_MAST book) and saves; answers how many the page offers. */
export async function hideOnSettingsPage(page, book) {
  await openShopSettings(page);
  await page.getByLabel('Screen', { exact: true }).selectOption(book);
  const boxes = page.getByTestId('setting-columns').getByRole('checkbox');
  const count = await boxes.count();
  for (let i = 0; i < count; i++) await boxes.nth(i).uncheck();
  // Every column was hidden already: there is nothing to save.
  if (await page.getByRole('button', { name: 'Save', exact: true }).isEnabled())
    await saveShopSettings(page);
  return count;
}
/** Runs `work` and puts the company's COL_MAST rows of the grid back as they were. */
export async function withGridSetup(ctx, book, work) {
  const mine = `tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"=$2`;
  const had = await ctx.rows(
    `SELECT "COL_NAME" name,"COL_NEW_NAME" caption,"COL_RPT" rpt,"YES_NO" shown FROM "COL_MAST" WHERE ${mine} ORDER BY row_id`,
    book,
  );
  try {
    return await work();
  } finally {
    await ctx.owner.$executeRawUnsafe(`DELETE FROM "COL_MAST" WHERE ${mine}`, ctx.tenantId, book);
    for (const row of had)
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01',$2,$3,$4,$5,$6)`,
        ctx.tenantId,
        book,
        row.name,
        row.caption,
        row.rpt,
        row.shown,
      );
  }
}

const saleHeads = async (page) => {
  await page.goto('/txn/sales');
  const heads = page.locator('table:has([data-testid="sales-items-grid"]) thead th');
  await heads.filter({ hasText: 'NetAmt' }).first().waitFor();
  // The company's columns join the grid once its setup has been read.
  await page.waitForLoadState('networkidle');
  return (await heads.allInnerTexts()).map((head) => head.trim());
};
export const shopSettingsCases = (C) => [
  C(
    'settings.columns-and-settings',
    'T04',
    'mutation',
    'O1, owner decision, 31 Dec: Company / Settings shows and hides a column of a voucher grid (COL_MAST YES_NO) and saves a company setting',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const button = async () =>
        (
          await ctx.rows(
            `SELECT "PRINT_FORM_BTN" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          )
        )[0]?.v ?? null;
      const before = await button();
      return withGridSetup(ctx, 'SALES', async () => {
        try {
          const counter = page
            .getByTestId('setting-columns')
            .getByLabel('Counter', { exact: true });
          const start = page.getByLabel('Print Menu starts on', { exact: true });
          await page.goto('/dashboard');
          await page.locator('nav').getByRole('link', { name: 'Settings', exact: true }).click();
          await counter.waitFor();
          // B442: the cursor goes from the menu line into the page's first box, as on every other screen.
          await page.waitForFunction(
            () => document.activeElement?.id === 'setting-screen',
            undefined,
            { timeout: 5000 },
          );
          await counter.check();
          await start.selectOption('P');
          await ctx.shot(page, 'shop-settings');
          await saveShopSettings(page);
          const shown = await saleHeads(page);
          assert.ok(shown.includes('Counter'), shown.join(', '));
          await openShopSettings(page);
          assert.equal(await start.inputValue(), 'P');
          await counter.uncheck();
          await saveShopSettings(page);
          const hidden = await saleHeads(page);
          assert.ok(!hidden.includes('Counter'), hidden.join(', '));
          assert.equal(await button(), 'P');
          return {
            observation: `with Counter: ${shown.join(', ')}; without: ${hidden.join(', ')}`,
            expected: 'Counter on the Sales grid only while it is ticked',
            database: { PRINT_FORM_BTN: 'P' },
            downstream: { shown, hidden },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "PRINT_FORM_BTN"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            before,
          );
        }
      });
    },
  ),
  C(
    'settings.enter-walks-no-save',
    'T04',
    'read-only',
    'G349, decided by the Mac, 1 Jan 2027: on Company / Settings (a web page of its own) Enter in a box goes to the next box, as on every other screen, and saves nothing; only Save or Alt+S saves. Before, Enter in a box submitted the page and saved every change at once',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openShopSettings(page);
      const posts = [];
      page.on('request', (r) => {
        if (r.method() === 'POST' && r.url().includes('/api/shop-settings')) posts.push(r.url());
      });
      const box = page.locator('#setting-screen');
      const other = await box.evaluate(
        (el) => [...el.options].find((o) => o.value !== el.value)?.value ?? el.value,
      );
      await box.selectOption(other);
      await page.getByTestId('setting-columns').getByRole('checkbox').first().click();
      await box.focus();
      await page.keyboard.press('Enter');
      const moved = await page.evaluate(
        () => document.activeElement?.closest('[data-testid="setting-columns"]') !== null,
      );
      await page.keyboard.press('Enter');
      const saveWaits = await page.getByRole('button', { name: 'Save', exact: true }).isEnabled();
      const message = await page.locator('.msg.ok').count();
      const observation = `Enter moved to the first column box ${moved}; changes still unsaved ${saveWaits}; saves sent ${posts.length}; Settings saved shown ${message}`;
      const expected =
        'Enter moved to the first column box true; changes still unsaved true; saves sent 0; Settings saved shown 0';
      assert.equal(observation, expected);
      return { observation, expected };
    },
  ),
  C(
    'settings.administrators-only',
    'T09',
    'refusal',
    'O1, owner decision, 31 Dec: a user who is not an administrator has no Settings menu, and the server refuses the page and its saves',
    async (ctx) => {
      const { page } = await ctx.session({
        ...{ user: USERS.printViewer.user, slot: 'settings-user' },
        get password() {
          return process.env.FEATURE_E2E_PASSWORD;
        },
      });
      await page.goto('/dashboard');
      await page.locator('nav').getByRole('link').first().waitFor();
      const menu = page.locator('nav').getByRole('link', { name: 'Settings', exact: true });
      assert.equal(await menu.count(), 0);
      await page.goto('/company/settings');
      await page.getByText('Only an administrator can open Settings.', { exact: true }).waitFor();
      const rows = () =>
        ctx.rows(
          `SELECT "BOOK_NAME","COL_NAME","YES_NO" FROM "COL_MAST" WHERE tenant_id=$1 ORDER BY 1,2,3`,
        );
      const before = await rows();
      const status = await page.evaluate(() =>
        fetch('/api/shop-settings/columns', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ columns: [{ book: 'SALES', name: 'Counter', shown: false }] }),
        }).then((answer) => answer.status),
      );
      assert.equal(status, 403);
      assert.deepEqual(await rows(), before);
      return {
        observation: 'no Settings menu; the page says who may open it; the save answers 403',
        expected: 'refused',
        database: { unchanged: true },
      };
    },
  ),
];
