import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import * as Cash from './cashBankSupport.mjs';
import * as Contra from './contraEntryShared.mjs';
import { printedFromMenu, printFromMenu, printMenu } from './printMenu.mjs';
import { purchaseInvoiceSetup as P } from './purchaseInvoice.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { tagOpeningSetup as Tag } from './tagOpening.mjs';
import { seedTag } from './wholesaleSale.mjs';

/**
 * O12 (owner decision, 1 Jan 2027): an administrator chooses the rights of a new user before the first Save. Each choice must be
 * enough for its work and no more: the user is made on the screen, signs in, does the work, and no call of an allowed screen
 * is refused; every other menu is hidden and its address and its API say no.
 */
const PASSWORD = 'Kesar-Bagh-12';
const NO_RIGHTS = 'You Have No Rights.....';
const COLUMNS = ['View', 'Edit', 'Delete', 'Print'];
const MENUS = {
  Company: [
    'Company',
    'Year Create',
    'Balance TrFr',
    'Books',
    'User Create',
    'Data Refresh',
    'Data Backup',
  ],
  ExtraTran: ['Approval Isu', 'Approval Rtn', 'Fine Jv Entry'],
  Master: [
    ...['Party', 'Address', 'Product', 'Group', 'Item', 'AutoItem', 'Employee', 'Tax'],
    ...['Party Opening', 'Item Opening', 'Tag Opening'],
  ],
  Other: [
    'Daily Rate',
    'Only Tag Entry',
    'Tag Cancel',
    'Tag Print',
    'Stock Adjust',
    'Order Cancel',
    'Data Import',
  ],
  Report: [
    ...[
      'Ledger Report',
      'Stock Report',
      'Tag Stock',
      'Sales Report',
      'Purchase Rpt',
      'Approval Rpt',
    ],
    ...['Order Report', 'Cash Bank', 'Gst Report', 'HuId Report'],
  ],
  Transaction: [
    ...[
      'Purchase',
      'Purchase Rtn',
      'Sales Order',
      'Sales',
      'Sales Return',
      'Wh Sales',
      'Cash Received',
    ],
    ...['Cash Payment', 'Bank Received', 'Bank Payment', 'Contra Entry'],
  ],
};
/** The owner's table of the choices: View, Edit and Print in the first list, View and Print in the second. */
const CHOICES = {
  'Sales counter': [
    [
      ...['Sales', 'Sales Order', 'Sales Return', 'Wh Sales', 'Approval Isu', 'Approval Rtn'],
      ...['Cash Received', 'Bank Received', 'Party'],
    ],
    ['Tag Stock', 'Sales Report', 'Order Report', 'Approval Rpt'],
  ],
  Purchase: [
    ['Purchase', 'Purchase Rtn', 'Cash Payment', 'Bank Payment', 'Party'],
    ['Purchase Rpt', 'Stock Report'],
  ],
  'Cash and Bank': [
    ['Cash Received', 'Cash Payment', 'Bank Received', 'Bank Payment', 'Contra Entry'],
    ['Cash Bank', 'Ledger Report'],
  ],
  'Stock and Tags': [
    ['Tag Opening', 'Only Tag Entry', 'Tag Print', 'Tag Cancel', 'Stock Adjust', 'Item Opening'],
    ['Tag Stock', 'Stock Report', 'HuId Report'],
  ],
  'Reports only': [[], MENUS.Report],
};
const box = (page, label) => page.getByLabel(label, { exact: true });
const tick = (page, name) => page.getByRole('checkbox', { name, exact: true });
const isPost = (r) =>
  r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/admin/users';

/** The ticked boxes of the table, menu by menu: "Sales" → "View Edit Print". */
const ticked = (page) =>
  page.getByTestId('new-user-rights').evaluate((panel, columns) => {
    const seen = {};
    for (const row of panel.querySelectorAll('tbody tr')) {
      const cells = [...row.children];
      if (cells.length !== 7) continue;
      const on = columns.filter((_, i) => cells[3 + i].querySelector('input').checked);
      seen[cells[2].textContent] = on.join(' ');
    }
    return seen;
  }, COLUMNS);
const wanted = (choice) =>
  Object.fromEntries(
    Object.values(MENUS)
      .flat()
      .map((menu) => {
        const [work, look] = CHOICES[choice] ?? [[], []];
        return [
          menu,
          work.includes(menu) ? 'View Edit Print' : look.includes(menu) ? 'View Print' : '',
        ];
      }),
  );

async function openCreate(ctx) {
  const { page } = await ctx.session();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/admin/users');
  await page.getByTestId('new-user-rights').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'user-name');
  return page;
}
async function typeUser(page, name, password = PASSWORD) {
  for (const [label, value] of [
    ['Create New User', name],
    ['New Password', password],
    ['Confirm Password', password],
  ])
    await box(page, label).fill(value);
}
async function saveUser(page) {
  const [saved] = await Promise.all([
    page.waitForResponse(isPost),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  return saved;
}

/** What a case saved goes again: the modules that follow count on the opening stock. */
export async function forget(ctx, name, vouchers, tags, parties = []) {
  const tables = await ctx.owner.$queryRawUnsafe(
    `SELECT table_name t, array_agg(column_name::text) c FROM information_schema.columns
      WHERE table_schema='public' AND table_name IN (SELECT tablename FROM pg_tables WHERE schemaname='public')
      GROUP BY 1`,
  );
  const has = (row, ...columns) => ['tenant_id', ...columns].every((c) => row.c.includes(c));
  const wipe = (table, where, ...values) =>
    ctx.owner.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE tenant_id=$1 AND ${where}`,
      ctx.tenantId,
      ...values,
    );
  for (const row of tables) {
    if (has(row, 'CO_BOOK', 'VCH_NO'))
      for (const [book, vchNo] of vouchers)
        await wipe(row.t, `"CO_BOOK"=$2 AND "VCH_NO"=$3`, book, vchNo);
    if (has(row, 'TAG_NO')) for (const tag of tags) await wipe(row.t, `"TAG_NO"=$2`, tag);
  }
  for (const code of parties)
    for (const table of ['AC_MAST', 'AC_MAST_SRNO']) await wipe(table, `"AC_CODE"=$2`, code);
  await wipe('USER_SET', `"USER_NAME"=$2`, name);
  await wipe('auth_session', `login_name=$2`, name);
  await wipe('LOGIN_MAST', `"LOGIN_NAME"=$2`, name);
}

const vchOf = async (response, status = 201) => {
  assert.equal(response.status(), status, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
};
/** The print of the loaded entry: the bar's Print opens the Print Menu, its Print the document. */
async function printLoaded(page) {
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await printMenu(page).waitFor();
  const { html } = await printedFromMenu(page);
  return html;
}

const WORK = {
  async 'Sales counter'(page, { ctx, keep }) {
    const { tag } = await seedTag(ctx);
    keep.tags.push(tag);
    await S.openSales(page);
    await S.pickParty(page, PARTIES.local.code);
    const tagBox = S.cell(page, 0, 1);
    await tagBox.fill(tag);
    await tagBox.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
    const scan = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/sales/tag-scan' && r.ok(),
    );
    await tagBox.press('Enter');
    await scan;
    await S.cell(page, 0, 6).fill('6000');
    const vchNo = await vchOf(await S.save(page));
    keep.vouchers.push(['SL', vchNo]);
    await S.loadVoucher(page, vchNo);
    await S.cell(page, 0, 6).fill('6100');
    await vchOf(await S.save(page), 200);
    await S.loadVoucher(page, vchNo);
    assert.match(await printLoaded(page), new RegExp(tag));
    const money = await Cash.enter(page, {
      path: '/txn/receipt',
      party: PARTIES.local.code,
      amount: 500,
      label: 'Save',
    });
    keep.vouchers.push([Cash.RECEIPT_BOOK, money]);
    return `bill ${vchNo} with tag ${tag} sold, changed and printed; receipt ${money}`;
  },
  async Purchase(page, { keep }) {
    await P.openPurchase(page);
    // A new party from the help of the supplier box, then the helps of the item and of the employee.
    const help = page.getByLabel('Help search', { exact: true });
    const supplier = page.getByPlaceholder('search accounts… (F1)').first();
    await supplier.focus();
    await page.keyboard.press('F1');
    await help.waitFor();
    await page.getByRole('button', { name: 'New Account (F1)', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'New Account' });
    await dialog.getByLabel('Account Name', { exact: true }).fill('QT12 NEW SUPPLIER');
    const [made] = await Promise.all([
      page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === '/api/masters/party-master' &&
          r.request().method() === 'POST',
      ),
      dialog.getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    assert.ok(made.ok(), await made.text());
    const { code } = await made.json();
    keep.parties.push(code);
    await dialog.waitFor({ state: 'detached' });
    for (let i = 0; i < 50 && (await supplier.inputValue()) !== code; i++)
      await page.waitForTimeout(100);
    assert.equal(await supplier.inputValue(), code, 'the new party is in the box');
    await supplier.press('Enter');
    for (const box of [page.locator('input[aria-label="Employee"]'), P.cell(page, 0, P.COL.item)]) {
      await box.focus();
      await page.keyboard.press('F1');
      await help.waitFor();
      await page.keyboard.press('Escape');
      await help.waitFor({ state: 'detached' });
    }
    await P.fillLine(page, 0, P.LINE_G);
    const vchNo = await vchOf(await P.save(page));
    keep.vouchers.push([P.BOOK, vchNo]);
    await P.loadVoucher(page, vchNo);
    await P.cell(page, 0, P.COL.rate).fill('6060');
    await vchOf(await P.save(page, 'Update Purchase'), 200);
    await P.loadVoucher(page, vchNo);
    const html = await printLoaded(page);
    assert.match(html, /Purchase/i);
    return `new party ${code}; purchase ${vchNo} saved, changed and printed`;
  },
  async 'Cash and Bank'(page, { keep }) {
    const money = await Cash.enter(page, {
      path: '/txn/receipt',
      party: PARTIES.local.code,
      amount: 700,
      label: 'Save',
    });
    keep.vouchers.push([Cash.RECEIPT_BOOK, money]);
    await Cash.loadReceipt(page, money);
    await page.getByLabel('Line 1 amount', { exact: true }).fill('750');
    await vchOf(await Cash.save(page, `Update #${money}`), 200);
    const contra = await Contra.enter(page, Contra.DEPOSIT, { keepMenu: true });
    keep.vouchers.push([Contra.BOOK, contra]);
    await printFromMenu(page);
    return `receipt ${money} saved and changed; contra ${contra} saved and printed`;
  },
  async 'Stock and Tags'(page, { keep }) {
    const { vchNo, tagNos } = await Tag.enter(page, [{ gross: '5', net: '5', touch: '91.6' }]);
    keep.vouchers.push([Tag.BOOK, vchNo]);
    keep.tags.push(...tagNos);
    await Tag.reopen(page, vchNo);
    await Tag.grid(page, 'touch', 1).fill('92');
    const response = await Tag.save(page);
    assert.equal(response.status(), 200, await response.text());
    return `tag opening ${vchNo} (${tagNos.join(', ')}) saved and changed`;
  },
  async 'Reports only'(page) {
    const shown = [];
    for (const [route, caption, api = route] of [
      ['/reports/account-ledger', 'Run'],
      ['/reports/stock-report', 'Item'],
      ['/reports/tag-stock', 'Stock Tag'],
      ['/reports/sales-report', 'Group Sales'],
      ['/reports/purchase-report', 'Purc Reg'],
      ['/reports/approval-report', 'Approval Isu'],
      ['/reports/order-report', 'Order Report'],
      ['/reports/cash-book', null],
      ['/reports/gst-report', 'Grid Gstr 1'],
      ['/reports/huid', 'Stock Tag'],
    ]) {
      const answer = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname.startsWith(`/api${api}`) &&
          !/\/(defaults|options|filters|help)/.test(r.url()),
      );
      await page.goto(route);
      // Cash Bank fills its grid as it opens; the others wait for their button.
      if (caption) {
        await page.waitForLoadState('networkidle');
        if (route === '/reports/gst-report')
          await page.getByLabel('Section Type', { exact: true }).selectOption({ index: 1 });
        await page.getByRole('button', { name: caption, exact: true }).click();
      }
      assert.equal((await answer).status(), 200, route);
      shown.push(route.split('/').pop());
    }
    const file = await page.evaluate(async () => {
      const answer = await fetch('/api/reports/account-ledger/export.csv?view=summary');
      return answer.status;
    });
    assert.equal(file, 200, 'the ledger as a file');
    return `${shown.join(', ')} shown, the ledger taken as a file`;
  },
};

/** A user with one of the choices, made on the screen, and his own session; forget() takes him away again. */
/** U469: the menus whose row is whole in the box, under its heading. */
export const menuRowsInView = (page) =>
  page.getByTestId('user-rights-scroll').evaluate((el) => {
    const from = el.querySelector('thead').getBoundingClientRect().bottom;
    const to = Math.min(el.getBoundingClientRect().bottom, window.innerHeight);
    return [...el.querySelectorAll('tbody tr')].filter((row) => {
      const at = row.getBoundingClientRect();
      return row.children.length === 7 && at.top >= from - 1 && at.bottom <= to + 1;
    }).length;
  });

export async function userWithChoice(ctx, name, choice) {
  const page = await openCreate(ctx);
  await typeUser(page, name);
  await box(page, 'Permissions').selectOption(choice);
  const saved = await saveUser(page);
  assert.equal(saved.status(), 201, await saved.text());
  return ctx.session({ user: name, password: PASSWORD, slot: name });
}

const slug = (choice) => choice.toLowerCase().replaceAll(' ', '-');
export const newUserPermissionCases = (C) => [
  C(
    'permissions.choice-table-and-keys',
    'T02',
    'mutation',
    'Owner decision, 1 Jan 2027 (O12): Permissions under User Type fills the rights of a new user before its first Save; the desktop gives every right (MS_USER.cs:2012-2040), which is the first choice',
    async (ctx) => {
      const name = 'QT12TABLE';
      await forget(ctx, name, [], []);
      try {
        const page = await openCreate(ctx);
        const choice = box(page, 'Permissions');
        assert.equal(await choice.inputValue(), 'Everything');
        const all = await ticked(page);
        assert.deepEqual(Object.keys(all).sort(), Object.values(MENUS).flat().sort());
        assert.deepEqual([...new Set(Object.values(all))], ['View Edit Delete Print']);
        for (const other of [...Object.keys(CHOICES), 'Nothing (tick below)']) {
          await choice.selectOption(other);
          assert.deepEqual(await ticked(page), wanted(other), other);
          assert.equal(await choice.inputValue(), other);
        }
        // From nothing: Edit ticks View, a heading ticks its menus, View taken away clears the row.
        await tick(page, 'Edit Party').check();
        assert.equal((await ticked(page)).Party, 'View Edit');
        assert.equal(await choice.inputValue(), 'Own selection');
        await tick(page, 'Print all Report menus').check();
        const heading = await ticked(page);
        for (const menu of MENUS.Report) assert.equal(heading[menu], 'View Print', menu);
        assert.ok(await tick(page, 'View all Report menus').isChecked());
        await tick(page, 'View Stock Report').uncheck();
        assert.equal((await ticked(page))['Stock Report'], '');
        assert.equal(
          await tick(page, 'View all Report menus').evaluate((el) => el.indeterminate),
          true,
        );
        await tick(page, 'Delete Only Tag Entry').check();
        assert.equal((await ticked(page))['Tag Opening'], 'View Delete', 'one screen, one right');
        // An Admin has nothing to choose.
        await box(page, 'User Type').selectOption('Admin');
        await page.getByText('An Admin has every right.', { exact: true }).waitFor();
        assert.equal(await page.getByTestId('new-user-rights').count(), 0);
        await box(page, 'User Type').selectOption('User');
        assert.equal((await ticked(page)).Party, 'View Edit', 'the selection stays');

        // Everything needed is on the screen together at 1366x768.
        const inside = async (locator) => {
          const b = await locator.boundingBox();
          return Boolean(
            b && b.y >= 0 && b.y + b.height <= 768 && b.x >= 0 && b.x + b.width <= 1366,
          );
        };
        const places = {
          choice: await inside(choice),
          table: await inside(page.getByTestId('user-rights-scroll')),
          save: await inside(page.getByRole('button', { name: 'Save', exact: true })),
          rows: (await menuRowsInView(page)) >= 10,
        };
        // By keys alone: Enter walks name, passwords, type, permissions, Save.
        await typeUser(page, name);
        await box(page, 'Create New User').focus();
        const walk = [];
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Enter');
          walk.push(
            await page.evaluate(
              () => document.activeElement.id || document.activeElement.textContent,
            ),
          );
        }
        assert.deepEqual(walk, [
          ...['user-oldPassword', 'user-newPassword', 'user-confirmPassword'],
          ...['user-userType', 'user-permissions', 'Save'],
        ]);
        await ctx.shot(page, 'own-selection-1366');
        const [saved] = await Promise.all([
          page.waitForResponse(isPost),
          page.keyboard.press('Enter'),
        ]);
        assert.equal(saved.status(), 201, await saved.text());
        const answer = page.locator('main .msg', { hasText: 'User Are Created.' }).first();
        await answer.waitFor();
        places.answer = await inside(answer);
        assert.deepEqual(places, {
          choice: true,
          table: true,
          save: true,
          rows: true,
          answer: true,
        });
        assert.equal(await choice.inputValue(), 'Everything', 'the next user starts on Everything');
        const rows = await ctx.rows(
          `SELECT "LC_CODE" lc, string_agg("SUB_MENU"||' '||"FRM_VIEW"||"FRM_EDIT"||"FRM_DELETE"||"FRM_PRINT", ', ' ORDER BY "SUB_MENU") on_
             FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU" IN ('Party (rich)','Tag Opening','Stock Report','Tag-Stock Report','Sales Invoice')
            GROUP BY 1 ORDER BY 1`,
          name,
        );
        const on =
          'Party (rich) YYNN, Sales Invoice NNNN, Stock Report NNNN, Tag Opening YNYN, Tag-Stock Report YNNY';
        assert.deepEqual(rows, [
          { lc: '00', on_: on },
          { lc: '01', on_: on },
        ]);
        const user = await ctx.session({ user: name, password: PASSWORD, slot: name });
        await user.page.locator('nav a').first().waitFor();
        const menus = await user.page.locator('nav a').allTextContents();
        assert.deepEqual(
          menus.sort(),
          [
            ...['Party', 'Tag Opening', 'Only Tag Entry'],
            ...MENUS.Report.filter((menu) => menu !== 'Stock Report'),
          ].sort(),
        );
        return {
          observation: `choices fill the table; own selection saved by keys: ${on}`,
          expected: { walk: 'name, passwords, type, permissions, Save', places },
          database: { rows },
          downstream: { menus },
        };
      } finally {
        await forget(ctx, name, [], []);
      }
    },
  ),
  C(
    'permissions.users-table',
    'T03',
    'mutation',
    'Owner addition, 1 Jan 2027: the list of users shows what each may do; it is changed, paused and let in again from there. The desktop can only delete a user (MS_USER.cs:2067-2093)',
    async (ctx) => {
      const name = 'QT12LIST';
      await forget(ctx, name, [], []);
      try {
        const mine = await userWithChoice(ctx, name, 'Sales counter');
        const { page } = await ctx.session();
        await page.goto('/admin/users');
        const row = page.getByTestId('users-table').getByRole('row', { name: new RegExp(name) });
        const shows = (text) => row.getByRole('cell', { name: text, exact: true }).waitFor();
        await shows('Sales counter');
        await shows('Active');
        const press = (button) => row.getByRole('button', { name: button, exact: true }).click();

        await press('Change permissions');
        await page.getByLabel(`Permissions of ${name}`, { exact: true }).selectOption('Purchase');
        await tick(page, 'View Stock Report').uncheck();
        await page.getByRole('button', { name: 'Update User Right', exact: true }).click();
        await page
          .getByTestId('user-rights-answer')
          .filter({ hasText: 'Data Are Update.' })
          .waitFor();
        await row.getByText(/^Own selection \(\d+ of \d+ menus\)$/).waitFor();
        await mine.page.goto('/');
        await mine.page.getByRole('link', { name: 'Purchase Rpt', exact: true }).waitFor();
        const menus = await mine.page.locator('nav a').allTextContents();
        assert.ok(!menus.includes('Sales') && !menus.includes('Stock Report'), menus.join());

        await press('Pause');
        await shows('Paused');
        await row.scrollIntoViewIfNeeded();
        await ctx.shot(page, 'users-table-1366');
        const refused = await mine.page.evaluate(async () => (await fetch('/api/me')).status);
        assert.equal(refused, 401, 'signed out at once');
        await press('Let in again');
        await shows('Active');
        const again = await ctx.session({ user: name, password: PASSWORD, slot: `${name}2` });
        await again.page.locator('nav a').first().waitFor();
        assert.deepEqual(await again.page.locator('nav a').allTextContents(), menus);
        const rows = await ctx.rows(
          `SELECT "LOGIN_ACTIVE" active, "LOGIN_BLOCKED_UNTIL" until FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
          name,
        );
        assert.deepEqual(rows, [{ active: 'Y', until: null }]);
        // The administrator has every right and no button to pause himself.
        const own = page
          .getByTestId('users-table')
          .getByRole('row')
          .filter({ hasText: 'Everything' });
        assert.ok((await own.count()) >= 1);
        return {
          observation:
            'rights shown, changed from the list, paused (signed out at once), let in again with the same menus',
          expected: { afterPause: 401 },
          database: { rows },
          downstream: { menus },
        };
      } finally {
        await forget(ctx, name, [], []);
      }
    },
  ),
  ...Object.entries(CHOICES).map(([choice, [work, look]]) =>
    C(
      `permissions.${slug(choice)}`,
      'T18',
      'mutation',
      `Owner decision, 1 Jan 2027 (O12): a user made with "${choice}" can do that work end to end and nothing else; MDI_FORM.cs:7028-7050 asks for the View right before a menu opens`,
      async (ctx) => {
        const name = `QT12${slug(choice).slice(0, 5).toUpperCase().replace('-', '')}`;
        const keep = { vouchers: [], tags: [], parties: [] };
        await forget(ctx, name, [], []);
        try {
          const page = await openCreate(ctx);
          await typeUser(page, name);
          await box(page, 'Permissions').selectOption(choice);
          const saved = await saveUser(page);
          assert.equal(saved.status(), 201, await saved.text());

          const mine = await ctx.session({ user: name, password: PASSWORD, slot: name });
          await mine.page.locator('nav a').first().waitFor();
          const links = await mine.page
            .locator('nav a')
            .evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]));
          assert.deepEqual(links.map(([menu]) => menu).sort(), [...work, ...look].sort());
          for (const [, href] of links) {
            await mine.page.goto(href);
            await mine.page.locator('main h1').first().waitFor();
            await mine.page.waitForLoadState('networkidle');
          }
          const done = await WORK[choice](mine.page, { ctx, keep });
          await mine.page.waitForLoadState('networkidle');
          const refused = mine.requests
            .filter((r) => r.status === 403)
            .map((r) => `${r.method} ${r.path}`);
          assert.deepEqual([...new Set(refused)], [], 'a call the work needs was refused');

          // Every other menu: its address shows the desktop's words. An administrator's menus give the addresses.
          const own = new Set(links.map(([, href]) => href));
          const others = (
            await page.locator('nav a').evaluateAll((all) => all.map((a) => a.getAttribute('href')))
          ).filter((href) => !own.has(href) && href !== '/admin/users');
          const stranger = await ctx.session({ user: name, password: PASSWORD, slot: name });
          for (const href of others) {
            await stranger.page.goto(href);
            // Settings has a sentence of its own (O1): no right opens it.
            const words =
              href === '/company/settings'
                ? stranger.page.getByText('Only an administrator can open Settings.', {
                    exact: true,
                  })
                : stranger.page.getByTestId('menu-refused').filter({ hasText: NO_RIGHTS });
            await words.waitFor();
            assert.equal(await stranger.page.locator('main input').count(), 0, href);
          }
          return {
            observation: `${done}; ${links.length} menus opened, no call refused; ${others.length} other addresses: ${NO_RIGHTS}`,
            expected: { menus: [...work, ...look], refusedCalls: [] },
            database: { vouchers: keep.vouchers },
            downstream: { refusedAddresses: others.length },
          };
        } finally {
          await forget(ctx, name, keep.vouchers, keep.tags, keep.parties);
        }
      },
    ),
  ),
];
