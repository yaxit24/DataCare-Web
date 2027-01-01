import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { as } from './contraEntryShared.mjs';
import {
  bills,
  dropVoucher,
  entry,
  exec,
  go,
  mark,
  savedOnce,
  typeSale,
} from './keptChangesSupport.mjs';
import { forget, userWithChoice } from './newUserPermissions.mjs';
import { printMenu } from './printMenu.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { openShopSettings, withGridSetup } from './shopSettings.mjs';

/**
 * Z4: the conditions of the web (webConditions.mjs) on what Lite got since 31 December: Company / Settings, the rights of a
 * user per menu, the Print Menu's window and a half-made entry; with a user made on User Create and one who has only the
 * desktop's own rights rows.
 */
const PASSWORD = 'Kesar-Bagh-12';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const NO_ANSWER = /No answer from the server/;

/** What the page sends under `path`; the first `cut` of them lose their answer (`lost`) or never arrive (`never`). */
async function line(page, path, how = '', cut = 1) {
  const sent = [];
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      if (route.request().method() === 'GET') return route.continue();
      sent.push(new URL(route.request().url()).pathname);
      if (!how || sent.length > cut) return route.continue();
      if (how === 'lost') assert.ok((await route.fetch()).ok(), 'the server did the first one');
      return route.abort();
    },
  );
  return sent;
}
/** The browser logs a cut request itself; that line is the test's own doing. */
async function forgetCutLine(session) {
  await session.page.waitForTimeout(200);
  const own = session.consoleErrors.filter((t) => !/ERR_FAILED/.test(t));
  session.consoleErrors.splice(0, session.consoleErrors.length, ...own);
}
/** A double click of the mouse, where one is enough. */
const pressTwice = (locator) => locator.dblclick({ noWaitAfter: true });
const message = async (page) =>
  (await page.locator('.msg').allInnerTexts()).map((text) => text.trim()).join(' | ');

const logins = async (ctx, name) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      name,
    )
  )[0].n;
const rightsOf = async (ctx, name, menu) =>
  (
    await ctx.rows(
      `SELECT "LC_CODE" lc,"FRM_VIEW"||"FRM_EDIT"||"FRM_DELETE"||"FRM_PRINT" r FROM "USER_SET"
        WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"=$3 ORDER BY 1,2`,
      name,
      menu,
    )
  ).map(({ lc, r }) => `${lc} ${r}`);

async function typeNewUser(page, name) {
  await page.goto('/admin/users');
  await page.getByTestId('new-user-rights').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'user-name');
  for (const [label, value] of [
    ['Create New User', name],
    ['New Password', PASSWORD],
    ['Confirm Password', PASSWORD],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
}

/** In the module of User Create (usersRights.mjs). */
export const userConditionCases = (C) => [
  C(
    'user.saved-twice-and-lost',
    'T07',
    'mutation',
    'conditions 1 and 2 on User Create: Save pressed twice makes one user and says so; after a lost answer the message says to look first, and the user is there once',
    async (ctx) => {
      const [TWICE, LOST] = ['Z4TWICE', 'Z4LOST'];
      const session = await ctx.session();
      const { page } = session;
      try {
        await typeNewUser(page, TWICE);
        const sent = await line(page, /^\/api\/admin\/users$/);
        await pressTwice(button(page, 'Save'));
        await page.locator('.msg').first().waitFor();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
        const told = await message(page);
        await ctx.shot(page, 'pressed-twice');
        const database = { twice: await logins(ctx, TWICE) };
        assert.deepEqual([database.twice, sent.length, told], [1, 1, 'User Are Created.']);
        await page.unrouteAll();
        await typeNewUser(page, LOST);
        await line(page, /^\/api\/admin\/users$/, 'lost');
        await button(page, 'Save').click();
        await page.locator('.msg.err').filter({ hasText: NO_ANSWER }).waitFor();
        const lost = await message(page);
        assert.match(lost, /look whether it is there/);
        await button(page, 'Save').click();
        await page.locator('.msg.err').filter({ hasNotText: NO_ANSWER }).waitFor();
        const again = await message(page);
        database.lost = await logins(ctx, LOST);
        assert.equal(database.lost, 1);
        await forgetCutLine(session);
        return {
          observation: `twice: one request, "${told}"; lost: "${lost}", then "${again}"`,
          expected: { twice: 1, lost: 1 },
          database,
          downstream: { sent: sent.length },
        };
      } finally {
        for (const name of [TWICE, LOST]) await forget(ctx, name, [], []);
      }
    },
  ),
  C(
    'rights.lost-and-twice',
    'T13',
    'mutation',
    "conditions 1 and 2 on a user's rights per menu: a lost answer is said as such and the ticks stay, Update again leaves each right once; pressed twice it is one request",
    async (ctx) => {
      const NAME = 'Z4RIGHTS';
      const session = await ctx.session();
      const { page } = session;
      try {
        await typeNewUser(page, NAME);
        await button(page, 'Save').click();
        await page.locator('.msg.ok').waitFor();
        await page.getByLabel('User Name', { exact: true }).selectOption({ label: NAME });
        const grid = page.getByTestId('user-rights-grid');
        const box = grid.getByRole('checkbox', { name: 'Delete Purchase', exact: true });
        await box.waitFor();
        await box.uncheck();
        const sent = await line(page, /\/menu-rights$/, 'lost');
        const update = button(page, 'Update User Right');
        await update.click();
        await grid.getByText(NO_ANSWER).waitFor();
        const lost = (await grid.getByText(NO_ANSWER).innerText()).trim();
        await ctx.shot(page, 'rights-no-answer');
        assert.equal(await box.isChecked(), false, 'the tick stays as it was set');
        const before = sent.length;
        await pressTwice(update);
        await grid.getByText('Data Are Update.').waitFor();
        await page.waitForLoadState('networkidle');
        const database = { purchase: await rightsOf(ctx, NAME, 'Purchase Invoice') };
        assert.deepEqual(database.purchase, ['00 YYNY', '01 YYNY']);
        assert.equal(sent.length - before, 1, 'two presses, one request');
        await forgetCutLine(session);
        return {
          observation: `"${lost}"; then saved once, Purchase without Delete at both places`,
          expected: { purchase: ['00 YYNY', '01 YYNY'] },
          database,
          downstream: { sent: sent.length },
        };
      } finally {
        await forget(ctx, NAME, [], []);
      }
    },
  ),
];

export const webConditionsNewCases = (C) => [
  C(
    'settings.half-saved',
    'T13',
    'mutation',
    'conditions 1 and 2 on Company / Settings: its two parts go one after the other; when the second has no answer the screen keeps showing what was chosen, and Save again saves the rest once',
    async (ctx) => {
      const session = await ctx.session();
      const { page } = session;
      const value = async () =>
        (
          await ctx.rows(
            `SELECT "PRINT_FORM_BTN" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          )
        )[0]?.v ?? null;
      const had = await value();
      return withGridSetup(ctx, 'SALES', async () => {
        try {
          await openShopSettings(page);
          const start = page.getByLabel('Print Menu starts on', { exact: true });
          const counter = page
            .getByTestId('setting-columns')
            .getByLabel('Counter', { exact: true });
          const wanted = (await start.inputValue()) === 'P' ? 'V' : 'P';
          const shown = !(await counter.isChecked());
          await start.selectOption(wanted);
          await counter.setChecked(shown);
          const sent = await line(page, /^\/api\/shop-settings\/columns$/, 'never');
          await button(page, 'Save').click();
          await page.locator('.msg.err').filter({ hasText: NO_ANSWER }).waitFor();
          const told = await message(page);
          await ctx.shot(page, 'half-saved');
          assert.equal(await value(), wanted, 'the first part is saved');
          assert.deepEqual(
            [await start.inputValue(), await counter.isChecked()],
            [wanted, shown],
            'the screen shows what was chosen',
          );
          await pressTwice(button(page, 'Save'));
          await page.locator('.msg.ok').filter({ hasText: 'Settings saved' }).waitFor();
          await page.waitForLoadState('networkidle');
          assert.deepEqual([await start.inputValue(), await counter.isChecked()], [wanted, shown]);
          const rows = await ctx.rows(
            `SELECT "YES_NO" v FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALES' AND upper("COL_NAME")='COUNTER'`,
          );
          const database = { PRINT_FORM_BTN: await value(), counter: rows.map((r) => r.v) };
          assert.deepEqual(database, { PRINT_FORM_BTN: wanted, counter: [shown ? 'Y' : 'N'] });
          assert.equal(sent.length, 2, 'the cut one and one more');
          await forgetCutLine(session);
          return {
            observation: `"${told}"; both parts saved after the second Save`,
            expected: database,
            database,
            downstream: { sent: sent.length },
          };
        } finally {
          await exec(
            ctx,
            `UPDATE "CO_SET_NEW" SET "PRINT_FORM_BTN"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            had,
          );
        }
      });
    },
  ),
  ...[
    ['made-on-user-create', 'a user made on User Create with "Sales counter"', 'Z4COUNTER'],
    ['desktop-rows', "a user with only the desktop's own rights row of Sales", USERS.clerk.user],
  ].map(([id, who, name]) =>
    C(
      `sale.${id}`,
      'T13',
      'mutation',
      `conditions 1, 2 and 8 for ${who}: the answer of Save is lost, the entry waits in its menu while another one is open, Save again is the same bill; Print pressed twice opens one window`,
      async (ctx) => {
        const made = id === 'made-on-user-create';
        let vchNo;
        try {
          const session = made
            ? await userWithChoice(ctx, name, 'Sales counter')
            : await ctx.session(as(name, 'z4-clerk'));
          const { page } = session;
          const before = await bills(ctx);
          await typeSale(page, PARTIES.local.code);
          const typed = await entry(page);
          const sent = await line(page, /^\/api\/sales$/, 'lost');
          await button(page, 'Save').click();
          await page.locator('.msg.err').filter({ hasText: NO_ANSWER }).waitFor();
          assert.equal(await bills(ctx), before + 1, 'the server saved it');
          if (made) {
            await go(page, '/txn/receipt');
            await mark(page, '/txn/sales').waitFor();
            await go(page, '/txn/sales');
          }
          assert.deepEqual(await entry(page), typed, 'the entry stays');
          const saved = await savedOnce(ctx, page, before, () =>
            S.save(page, 'Save', { keepMenu: true }),
          );
          ({ vchNo } = saved);
          const windows = [];
          page.on('popup', (popup) => windows.push(popup));
          await printMenu(page).waitFor();
          await pressTwice(printMenu(page).getByRole('button', { name: 'Print', exact: true }));
          await printMenu(page).waitFor({ state: 'detached' });
          await page.waitForTimeout(1500);
          const opened = windows.length;
          for (const popup of windows) await popup.close();
          assert.equal(opened, 1, 'one print window');
          await forgetCutLine(session);
          return {
            observation: `bill ${vchNo} saved once in ${sent.length} tries, printed in one window`,
            expected: { bills: 1, windows: 1 },
            database: { total: saved.header.tot, lines: saved.lines.length },
            downstream: { legs: saved.legs, windows: opened },
          };
        } finally {
          if (vchNo) await dropVoucher(ctx, 'SL', vchNo);
          if (made) await forget(ctx, name, [], []);
        }
      },
    ),
  ),
];
