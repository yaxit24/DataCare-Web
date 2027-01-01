import assert from 'node:assert/strict';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import { keptChangesCases } from './keptChanges.mjs';
import { keptEntryCases } from './keptEntry.mjs';
import { webConditionsNewCases } from './webConditionsNew.mjs';
import { longBillCases } from './longBills.mjs';
import { as, contraRows, counts, fillRow, label, openContra } from './contraEntryShared.mjs';

/**
 * What a browser has and the desktop never had (docs/handbook/web/web-conditions.md): Save pressed twice, a line that
 * drops the request or its answer, a slow answer, a login that ends during an entry, and Back, reload and close on an
 * entry that is not saved. The rules live in the shared client (lib/api.ts, lib/saveCommand.ts, lib/unsavedEntry.ts), so
 * one voucher screen shows them; the routes of every other menu are proved by webConditions.routes.db.test.ts.
 *
 * The line is cut in the browser (`page.route`), the server and its database are the real ones.
 */
const SOURCE = 'docs/handbook/web/web-conditions.md';
const C = (id, group, kind, source, run) => ({
  id: `web-conditions.${id}`,
  group,
  kind,
  source: `${SOURCE}: ${source}`,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : ['browser', 'expected'],
  run,
});
const contraUrl = (url) => /^\/api\/contra(\/|$)/.test(new URL(url).pathname);
const saveButton = (page) => page.getByRole('button', { name: 'Save', exact: true });

async function draft(page, amount) {
  await openContra(page);
  await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount });
  await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount });
}
const amountShown = async (page) => Number(await label(page, 'Amount row 1').inputValue());
/** The screen is ready for the next voucher: Save is free and the grid is empty again. */
const cleared = (page) =>
  page.waitForFunction(() => {
    const amount = document.querySelector('[aria-label="Amount row 1"]');
    return amount && !Number(amount.value);
  });
/** The browser logs a cut request itself; that line is the test's own doing. */
const forgetCutLine = async (session) => {
  for (let i = 0; i < 30 && !session.consoleErrors.some((t) => /ERR_FAILED/.test(t)); i++)
    await session.page.waitForTimeout(100);
  const own = session.consoleErrors.filter((t) => !/ERR_FAILED/.test(t));
  session.consoleErrors.splice(0, session.consoleErrors.length, ...own);
};
/** Open a screen from the dashboard through the menu, so that Back and Escape have somewhere to go. */
async function fromMenu(page, href) {
  await page.goto('/dashboard');
  await page.locator(`nav a[href="${href}"]`).first().click();
}
/** Cut the line for the next Save: before the server (`never`) or on the way back (`lost`). Counts what was sent. */
async function cutNextSave(page, how) {
  const sent = [];
  await page.route(
    (url) => contraUrl(url.toString()),
    async (route) => {
      const request = route.request();
      if (!['POST', 'PUT', 'DELETE'].includes(request.method())) return route.continue();
      sent.push({ method: request.method(), key: request.headers()['idempotency-key'] });
      if (sent.length > 1) return route.continue();
      if (how === 'lost') assert.ok((await route.fetch()).ok(), 'the server saved the first one');
      return route.abort();
    },
  );
  return sent;
}
const added = async (ctx, before) => {
  const after = await counts(ctx);
  return { vouchers: after.vch - before.vch, legs: after.ac - before.ac };
};

const cases = [
  ...keptEntryCases(C),
  ...longBillCases(C),
  ...keptChangesCases(C),
  ...webConditionsNewCases(C),
  C(
    'double.save-clicked-twice',
    'T07',
    'mutation',
    'condition 1: Save clicked twice in one moment is one voucher, one request',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      const before = await counts(ctx);
      await draft(page, 611);
      await saveButton(page).evaluate((button) => {
        button.click();
        button.click();
      });
      await cleared(page);
      await page.waitForLoadState('networkidle');
      const database = await added(ctx, before);
      assert.deepEqual(database, { vouchers: 1, legs: 2 });
      const posts = requests.filter((r) => r.method === 'POST' && r.path === '/api/contra').length;
      assert.equal(posts, 1);
      return {
        observation: 'two clicks sent one request and saved one voucher with its two legs',
        expected: { vouchers: 1, legs: 2, posts: 1 },
        database,
        downstream: { posts },
      };
    },
  ),
  ...[
    ['never', 'the request never arrives'],
    ['lost', 'the server saves it and the answer is lost'],
  ].map(([how, what]) =>
    C(
      `line.${how}-then-save-again`,
      'T13',
      'mutation',
      `condition 2: ${what}; the entry stays, the message says what to do, Save again makes one voucher`,
      async (ctx) => {
        const session = await ctx.session();
        const { page } = session;
        const before = await counts(ctx);
        await draft(page, 622);
        const sent = await cutNextSave(page, how);
        await saveButton(page).click();
        await page
          .getByText(/No answer from the server\. Your entry is still on the screen/)
          .waitFor();
        assert.equal(await amountShown(page), 622);
        await ctx.shot(page, 'no-answer');
        await saveButton(page).click();
        await cleared(page);
        const database = await added(ctx, before);
        assert.deepEqual(database, { vouchers: 1, legs: 2 });
        assert.equal(sent.length, 2);
        assert.equal(sent[1].key, sent[0].key);
        await forgetCutLine(session);
        return {
          observation: `${what}: the entry stayed, Save again under the same key left one voucher`,
          expected: { vouchers: 1, legs: 2 },
          database,
          downstream: { requests: sent.length, sameKey: true },
        };
      },
    ),
  ),
  C(
    'line.lost-then-changed',
    'T13',
    'mutation',
    'condition 2: the entry is changed after the lost answer; the message names the voucher that was saved',
    async (ctx) => {
      const session = await ctx.session();
      const { page } = session;
      const before = await counts(ctx);
      await draft(page, 633);
      await cutNextSave(page, 'lost');
      await saveButton(page).click();
      await page.getByText(/No answer from the server/).waitFor();
      await label(page, 'Amount row 1').fill('644');
      await label(page, 'Amount row 2').fill('644');
      await saveButton(page).click();
      const told = page.getByText(/had already reached the server: it is voucher \d{5}/);
      await told.waitFor();
      const vchNo = /voucher (\d{5})/.exec(await told.innerText())[1];
      await ctx.shot(page, 'already-saved');
      assert.deepEqual(await added(ctx, before), { vouchers: 1, legs: 2 });
      const rows = await contraRows(ctx, vchNo);
      assert.deepEqual(
        rows.map((r) => r.dr + r.cr),
        [633, 633],
      );
      assert.equal(await amountShown(page), 644, 'the changed entry is still on the screen');
      // The operator reads the message and saves this as one more voucher.
      await saveButton(page).click();
      await cleared(page);
      const database = await added(ctx, before);
      assert.deepEqual(database, { vouchers: 2, legs: 4 });
      await forgetCutLine(session);
      return {
        observation: `the message named voucher ${vchNo}; the next Save was one more voucher`,
        expected: { first: 633, second: 644 },
        database,
        downstream: { rows },
      };
    },
  ),
  C(
    'slow.save-held',
    'T13',
    'mutation',
    'condition 3: while the answer is held back Save is not free, and the late answer finishes that voucher only',
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await counts(ctx);
      await draft(page, 655);
      let release;
      const gate = new Promise((resolve) => (release = resolve));
      let posts = 0;
      await page.route(
        (url) => contraUrl(url.toString()),
        async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          posts += 1;
          const answer = await route.fetch();
          await gate;
          return route.fulfill({ response: answer });
        },
      );
      const button = page.locator('button[data-save-mnemonic]');
      await button.click();
      await page.locator('button[data-save-mnemonic]:disabled').waitFor();
      const working = (await button.innerText()).trim();
      await page.keyboard.press('Alt+s');
      release();
      await cleared(page);
      const database = await added(ctx, before);
      assert.deepEqual(database, { vouchers: 1, legs: 2 });
      assert.equal(posts, 1);
      return {
        observation: `Save showed "${working}" and was off until the answer came; one voucher`,
        expected: { vouchers: 1, posts: 1 },
        database,
        downstream: { posts, working },
      };
    },
  ),
  C(
    'login.ended-during-entry',
    'T11',
    'mutation',
    'condition 4: the login ends during the entry; after a sign-in in another tab the same entry is saved once',
    async (ctx) => {
      const { page, context } = await ctx.session(as(USERS.admin.user, 'web-conditions-login'));
      const before = await counts(ctx);
      await draft(page, 666);
      await context.clearCookies();
      await saveButton(page).click();
      await page.getByText(/You are signed out, and this was not saved/).waitFor();
      await ctx.shot(page, 'signed-out');
      assert.deepEqual(await added(ctx, before), { vouchers: 0, legs: 0 });
      const other = await context.newPage();
      await other.goto('/login');
      await other.getByLabel('User', { exact: true }).fill(USERS.admin.user);
      await other.getByLabel('Password', { exact: true }).fill(process.env.FEATURE_E2E_PASSWORD);
      await other.getByRole('button', { name: 'Sign In', exact: true }).click();
      await other.getByRole('heading', { name: 'Open Company', exact: true }).waitFor();
      await other.getByRole('button', { name: 'Open', exact: true }).click();
      await other.waitForURL('**/dashboard');
      await page.bringToFront();
      assert.equal(await amountShown(page), 666, 'the entry is still on the screen');
      await saveButton(page).click();
      await cleared(page);
      const database = await added(ctx, before);
      assert.deepEqual(database, { vouchers: 1, legs: 2 });
      assert.equal(await page.getByTestId('context-stale-banner').count(), 0);
      return {
        observation: 'signed out, signed in again in a second tab, the entry was saved once',
        expected: { vouchers: 1, legs: 2 },
        database,
        downstream: { entryKept: true },
      };
    },
  ),
  C(
    'users.one-deletes-what-the-other-changes',
    'T12',
    'refusal',
    'condition 5: the second user is told, and the deleted voucher does not come back',
    async (ctx) => {
      const first = await ctx.session();
      await draft(first.page, 677);
      const [saved] = await Promise.all([
        first.page.waitForResponse((r) => contraUrl(r.url()) && r.request().method() === 'POST'),
        saveButton(first.page).click(),
      ]);
      const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
      await cleared(first.page);
      const open = async (page) => {
        await page.goto(`/txn/contra?vchNo=${vchNo}&coBook=CON`);
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      };
      const second = await ctx.session(as(USERS.admin.user, 'web-conditions-second'));
      await open(first.page);
      await open(second.page);
      await first.page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
      await cleared(first.page);
      await label(second.page, 'Amount row 1').fill('688');
      await label(second.page, 'Amount row 2').fill('688');
      await second.page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).click();
      const told = second.page.locator('.msg.err, [role=alert]').filter({ hasText: vchNo }).first();
      await told.waitFor();
      const text = (await told.innerText()).trim();
      const database = { rows: await contraRows(ctx, vchNo) };
      assert.deepEqual(database.rows, []);
      assert.equal(await amountShown(second.page), 688, 'what the second user typed stays');
      return { observation: `the second user read "${text}"`, expected: { rows: 0 }, database };
    },
  ),
  C(
    'tabs.the-other-tab-opened-another-year',
    'T12',
    'refusal',
    "condition 6: a voucher typed in one tab is not saved into the year the user's other tab has opened since",
    async (ctx) => {
      const start = fiscalYearStart();
      const year = `${start + 1}-${start + 2}`;
      const { page, context } = await ctx.session(as(USERS.admin.user, 'web-conditions-tabs'));
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4::date)`,
        ctx.tenantId,
        year,
        `${start + 1}-04-01`,
        `${start + 2}-03-31`,
      );
      try {
        await draft(page, 733);
        const before = await counts(ctx);
        const other = await context.newPage();
        other.on('dialog', (dialog) => void dialog.accept());
        await other.goto('/dashboard');
        await switchYear(other, year);
        await page.bringToFront();
        await saveButton(page).click();
        const banner = page.getByTestId('context-stale-banner');
        await banner.waitFor();
        await ctx.shot(page, 'other-year');
        const database = await added(ctx, before);
        assert.deepEqual(database, { vouchers: 0, legs: 0 });
        assert.equal(await amountShown(page), 733, 'the entry stays to be copied');
        return {
          observation: `the first tab was told: ${(await banner.innerText()).split('\n')[0]}`,
          expected: { vouchers: 0, legs: 0 },
          database,
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR"=$2`,
          ctx.tenantId,
          year,
        );
      }
    },
  ),
  C(
    'leave.back-reload-close',
    'T18',
    'read-only',
    'condition 8: the first Back keeps the entry and says so, the second leaves and the entry waits in its menu (O3); reload is asked by the browser',
    async (ctx) => {
      const { page } = await ctx.session();
      await fromMenu(page, '/txn/contra');
      await page.waitForURL(/\/txn\/contra/);
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 699 });
      const asked = [];
      page.on('dialog', (dialog) => asked.push(dialog.type()));
      await page.evaluate(() => window.history.go(-1));
      await page.getByTestId('unsaved-entry-warning').waitFor();
      assert.match(page.url(), /\/txn\/contra/);
      assert.equal(await amountShown(page), 699);
      await ctx.shot(page, 'back-kept-the-entry');
      await page.evaluate(() => window.history.go(-1));
      await page.waitForURL(/\/dashboard/);
      await page.locator('nav a[href="/txn/contra"]').first().click();
      await label(page, 'Amount row 1').waitFor();
      assert.equal(await amountShown(page), 699, 'the entry waited');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.goto('/txn/contra');
      await label(page, 'Amount row 1').waitFor();
      await page.reload();
      assert.deepEqual(asked, [], 'nothing typed, nothing asked');
      await label(page, 'Amount row 1').click();
      await page.keyboard.type('12');
      await page.reload();
      assert.deepEqual(asked, ['beforeunload']);
      return {
        observation:
          'Back once: the entry and a message; Back twice: left, and the entry waited; reload: the browser asked',
        expected: { firstBack: 'stays', secondBack: 'leaves, the entry waits', reload: 'asked' },
      };
    },
  ),
  C(
    'leave.escape-after-typing',
    'T17',
    'read-only',
    "the program's own way out is not held up by the Back guard",
    async (ctx) => {
      const { page } = await ctx.session();
      await fromMenu(page, '/txn/daily-rate');
      await page.waitForURL(/\/txn\/daily-rate/);
      const box = page.locator('#daily-rate-goldRate');
      await page.waitForFunction(
        () => document.querySelector('#daily-rate-goldRate')?.readOnly === false,
      );
      await box.focus();
      await page.keyboard.type('71000');
      assert.equal(await box.inputValue(), '71000', 'the first key typed after opening is kept');
      await page.keyboard.press('Escape');
      await page.waitForURL(/\/dashboard/);
      return { observation: 'Escape closed the screen at once', expected: { left: true } };
    },
  ),
  C(
    'layout.screens-as-desktop',
    'T18',
    'read-only',
    'U483: the boxes stand where the desktop puts them (finalqa pictures, 1366x768) and nothing is cut off at the side',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const label = (name) => `[aria-label="${name}"]`;
      const button = (name) => ({ button: name });
      // [screen, pairs side by side (left, right), pairs one over the other (upper, lower)]
      const SCREENS = [
        [
          '/reports/sales-report',
          [
            [label('City'), label('Area')],
            [label('Item Type'), label('Employ')],
            [button('Employ Sales'), button('Sales Bill')],
            [button('Sales Bill'), button('Cash/Bank Bill')],
          ],
          [
            [label('lc Code'), label('Book')],
            [label('Book'), label('Pr Code')],
            [label('Pr Code'), label('Gr Code')],
            [label('Gr Code'), label('Party Code')],
            [button('Sales Reg'), button('Sales Bill')],
          ],
        ],
        [
          '/reports/stock-report',
          [
            [button('Group'), button('Counter')],
            [button('Counter'), button('Product')],
            [button('Product'), button('Item')],
            [button('Safe'), button('Trading')],
          ],
          [
            ['#sr-from', '#sr-search'],
            ['#sr-ittype', '#sr-stype'],
          ],
        ],
        [
          '/reports/tag-stock',
          [
            [label('Group'), label('Item')],
            [label('Product'), '#ts-size'],
          ],
          [
            ['#ts-from', '#ts-search'],
            [label('Group'), label('Product')],
            ['#ts-ittype', '#ts-rpttype'],
          ],
        ],
        ['/reports/account-ledger', [['#al-search', '#al-type']], [['#al-search', '#al-view']]],
        [
          '/reports/gst-report',
          [['#gst-section', label('Party Code')]],
          [['#gst-from', '#gst-section']],
        ],
        [
          '/txn/daily-rate',
          [],
          [
            ['#daily-rate-date', '#daily-rate-goldRate'],
            ['#daily-rate-goldRate', '#daily-rate-silverRate'],
            ['#daily-rate-silverRate', label('Employee')],
          ],
        ],
        [
          '/txn/tag-opening',
          [],
          [
            [label('Voucher No'), label('Item Type')],
            [label('Item code row 1'), label('Employee Code')],
          ],
        ],
        ['/txn/ac-opbl', [['#opening-balance-type', label('Opening Amount Cr or Dr')]], []],
      ];
      const say = (selector) => selector.button ?? selector;
      let checked = 0;
      for (const [path, beside, over] of SCREENS) {
        await fromMenu(page, path);
        await page.waitForURL((url) => url.pathname === path);
        const box = async (selector) => {
          const content = page.locator('main.content');
          const found = (
            selector.button
              ? content.getByRole('button', { name: selector.button, exact: true })
              : content.locator(selector)
          ).first();
          await found.waitFor();
          return found.boundingBox();
        };
        for (const [a, b] of beside) {
          const [l, r] = [await box(a), await box(b)];
          assert.ok(l.x + l.width <= r.x, `${path}: ${say(a)} is left of ${say(b)}`);
          assert.ok(Math.abs(l.y - r.y) < 12, `${path}: ${say(a)} and ${say(b)} are on one line`);
          checked++;
        }
        for (const [a, b] of over) {
          const [u, d] = [await box(a), await box(b)];
          assert.ok(u.y + u.height <= d.y + 1, `${path}: ${say(a)} is over ${say(b)}`);
          checked++;
        }
        const exit = page.locator('.voucher-actions').getByRole('button', { name: 'Exit' });
        const bar = await exit.first().boundingBox();
        assert.ok(bar.y > 700 && bar.y + bar.height <= 768, `${path}: Exit is on the foot bar`);
        const over_ = await page.evaluate(() => {
          const el = document.querySelector('.content');
          return el.scrollWidth - el.clientWidth;
        });
        assert.ok(over_ <= 0, `${path}: ${over_}px wider than the window`);
      }
      return {
        observation: `${checked} places on ${SCREENS.length} screens as the desktop`,
        expected: { screens: SCREENS.length },
      };
    },
  ),
  ...[
    ['entry', 'T01', 'Each screen opens in its own module.'],
    ['field', 'T02', 'No field of its own.'],
    ['formula', 'T03', 'No arithmetic.'],
    ['lookup', 'T04', 'No lookup of its own.'],
    ['children', 'T05', 'The rows are those of the screen used.'],
    ['required', 'T06', 'No mandatory field of its own.'],
    ['reopen', 'T08', 'Each voucher module opens its own vouchers again.'],
    ['edit', 'T09', 'Changes sent twice: webConditions.routes.db.test.ts, every menu.'],
    ['delete', 'T10', 'Deletes sent twice: webConditions.routes.db.test.ts, every menu.'],
    ['rollback', 'T14', 'A refusing database: webConditions.routes.db.test.ts, every menu.'],
    ['history', 'T15', 'No setting changes these rules.'],
    ['output', 'T16', 'No print.'],
  ].map(([name, group, reason]) => ({
    ...C(`${name}.not-applicable`, group, 'read-only', 'not applicable', async () => ({})),
    applicable: false,
    reason,
  })),
];

export const webConditions = {
  feature: 'web-conditions',
  title:
    'Double clicks, lost lines, ended logins, two users, the browser Back and the places on the screens',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/packages/core/src/guardedCommands.ts',
    'web/apps/web/lib/api.ts',
    'web/apps/web/lib/saveCommand.ts',
    'web/apps/web/lib/plainErrors.ts',
    'web/apps/web/lib/unsavedEntry.ts',
    'web/apps/web/components/UnsavedEntryGuard.tsx',
    'web/apps/web/lib/keptScreens.ts',
    'web/apps/web/components/KeptScreens.tsx',
    'web/apps/web/test/features/modules/keptEntry.mjs',
    'web/apps/web/test/features/modules/keptChanges.mjs',
    'web/apps/web/test/features/modules/keptChangesSupport.mjs',
    'web/apps/api/src/modules/shared/idempotency.ts',
    'web/apps/api/src/modules/shared/idempotencyContext.ts',
    'web/apps/web/test/features/modules/webConditions.mjs',
    'web/apps/web/test/features/modules/contraEntryShared.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases,
};
