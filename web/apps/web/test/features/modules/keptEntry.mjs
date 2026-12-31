import assert from 'node:assert/strict';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { zoomFromLedger } from './accountLedgerShared.mjs';
import { answerBookList } from '../../bookList.mjs';
import { BANK_RECEIPT_BOOK, RECEIPT_BOOK, as, pickParty, save } from './cashBankSupport.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { purchaseInvoiceSetup as P } from './purchaseInvoice.mjs';
import { salesScreen as S } from './salesInvoice.mjs';

/**
 * O3 (owner decision, 31 Dec): a half-made Sales or Purchase stays while another menu is open. The rule of every case:
 * what was typed comes back box for box, the server got no write, and nothing is saved twice.
 */
const menu = (page, href) => page.locator(`nav a[href="${href}"]`).first();
const mark = (page, href) => menu(page, href).getByTestId('waiting-entry');
const form = (page) => page.locator('main.content');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const go = async (page, href, heading) => {
  await menu(page, href).click();
  await page.waitForURL((url) => url.pathname === href);
  await page.getByRole('heading', { name: heading, exact: true }).waitFor();
};

/** Every box of the open screen, by its place and name. The clock runs on, as on the desktop. */
const boxes = (page) =>
  form(page).evaluate((root) =>
    [...root.querySelectorAll('input,select,textarea')].map((box, at) => {
      const name = box.getAttribute('aria-label') || box.id || box.placeholder || '';
      const value = box.type === 'checkbox' ? box.checked : box.value;
      return `${at} ${name}: ${/time/i.test(name) ? '' : value}`;
    }),
  );
const settled = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
  await page.waitForLoadState('networkidle');
};

const SCREENS = {
  sales: {
    href: '/txn/sales',
    heading: 'Sales',
    label: 'Sales',
    path: '/api/sales',
    table: 'SL_DATA',
    async type(page, party = PARTIES.local.code) {
      await S.pickParty(page, party);
      await S.fillLine(page, 0, S.LINE_A);
    },
    open: S.openSales,
    save: S.save,
  },
  purchase: {
    href: '/txn/purchase',
    heading: 'Purchase',
    label: 'Purchase',
    path: '/api/purchases',
    table: 'PR_DATA',
    async type(page, party = PARTIES.local.code) {
      await P.pickSupplier(page, party);
      await P.fillLine(page, 0, P.LINE_G);
    },
    open: P.openPurchase,
    save: P.save,
  },
};
const count = async (ctx, { table }) =>
  (await ctx.rows(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`))[0].n;
const writes = (requests, { path }) =>
  requests.filter((r) => r.method !== 'GET' && (r.path === path || r.path.startsWith(`${path}/0`)));

const stays = (C, one, other) =>
  C(
    `kept.${one.label.toLowerCase()}-stays-while-another-menu-is-open`,
    'T18',
    'read-only',
    `O3: a half-made ${one.label} comes back box for box; the keys pressed on ${other.label} never reach it, no look-up over the page finds it, and nothing is written`,
    async (ctx) => {
      const { page, requests } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const before = await count(ctx, one);
      await one.open(page);
      await one.type(page);
      await settled(page);
      const typed = await boxes(page);
      await go(page, other.href, other.heading);
      await mark(page, one.href).waitFor();
      await other.type(page, PARTIES.interState.code);
      await settled(page);
      await ctx.shot(page, 'the-other-screen');
      // Two halves in the page: every name, id and test id there belongs to the screen that is open.
      const page2 = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
        return {
          saves: document.querySelectorAll('[data-mnemonic="save"]').length,
          twice: ids.filter((id, at) => ids.indexOf(id) !== at),
          suppliers: document.querySelectorAll('main.content h1').length,
        };
      });
      assert.deepEqual(page2, { saves: 1, twice: [], suppliers: 1 });
      const asked = [];
      page.on('dialog', async (dialog) => {
        asked.push(dialog.message());
        await dialog.dismiss();
      });
      // Every key a form knows, except those that open another screen: they are the menu again.
      for (const key of ['Tab', 'Shift+Tab', 'ArrowDown', 'ArrowUp', 'End', 'Alt+p', 'Escape'])
        await page.keyboard.press(key);
      await go(page, one.href, one.heading);
      await settled(page);
      assert.deepEqual(await boxes(page), typed);
      assert.equal(await mark(page, one.href).count(), 0);
      await ctx.shot(page, 'back-with-the-entry');
      assert.deepEqual(writes(requests, one), []);
      assert.equal(await count(ctx, one), before);
      return {
        observation: `${typed.length} boxes of ${one.label} are the same after ${other.label} was used; questions: ${asked.length}`,
        expected: { boxes: 'the same', writes: 0 },
      };
    },
  );

/** Every other menu of Lite that makes an entry, with its heading's menu line. */
const OTHERS = [
  ['/txn/purchase-return', 'Purchase Rtn'],
  ['/txn/sales-order', 'Sales Order'],
  ['/txn/sale-return', 'Sales Return'],
  ['/txn/wholesale-sale', 'Wh Sales'],
  ['/txn/receipt', 'Cash Received'],
  ['/txn/payment', 'Cash Payment'],
  ['/txn/receipt?mode=BANK', 'Bank Received'],
  ['/txn/payment?mode=BANK', 'Bank Payment'],
  ['/txn/contra', 'Contra Entry'],
  ['/txn/tour', 'Approval Isu'],
  ['/txn/tour-return', 'Approval Rtn'],
  ['/txn/fine-jv', 'Fine Jv Entry'],
  ['/txn/ac-opbl', 'Party Opening'],
  ['/txn/item-opening', 'Item Opening'],
  ['/txn/tag-opening', 'Tag Opening'],
  ['/txn/tag-opening?mode=TAG%20GEN', 'Only Tag Entry'],
  ['/txn/tag-cancel', 'Tag Cancel'],
  ['/txn/stock-adjust', 'Stock Adjust'],
  ['/txn/order-cancel', 'Order Cancel'],
];
const openMenu = async (page, href) => {
  await menu(page, href).click();
  await page.waitForURL((url) => `${url.pathname}${url.search}` === href);
  await form(page).locator('[data-mnemonic="exit"]').waitFor();
  await settled(page);
};
/** Types into one free box of the open form with the keyboard, as an operator does; answers its name. */
const typeSomething = async (page, text) => {
  const boxes = form(page).locator(
    'input:not([type="checkbox"]):not([type="date"]):not([type="file"])',
  );
  for (let at = 0; at < (await boxes.count()); at++) {
    const box = boxes.nth(at);
    const [name, free] = await box.evaluate((el) => [
      el.getAttribute('aria-label') || el.id || el.placeholder || '',
      !el.readOnly && !el.disabled && el.offsetParent !== null && el.value === '',
    ]);
    if (
      !free ||
      /vch ?no|voucher|date|year|location|search|f1|book|tag|item|code|party|acc/i.test(name)
    )
      continue;
    await box.click();
    await page.keyboard.type(text);
    if ((await box.inputValue()) !== '') return name;
  }
  throw new Error('no free box');
};

export const keptEntryCases = (C) => [
  stays(C, SCREENS.sales, SCREENS.purchase),
  stays(C, SCREENS.purchase, SCREENS.sales),
  C(
    'kept.every-other-form-stays',
    'T18',
    'read-only',
    'O3: an entry in each of the other nineteen menus waits at the same time and comes back box for box; Cash and Bank Received wait apart; Exit gives each one up; nothing is saved',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await answerBookList(page);
      const openings = [];
      page.on('request', (request) => {
        if (request.url().endsWith('/api/ac-opbl/contra-opening'))
          openings.push(request.postDataJSON());
      });
      await page.goto('/dashboard');
      const typed = new Map();
      for (const [href, label] of OTHERS) {
        await openMenu(page, href);
        const name = await typeSomething(page, '7').catch((error) => {
          throw new Error(`${label}: ${error.message}`);
        });
        await page.waitForTimeout(300);
        typed.set(href, { name, boxes: await boxes(page) });
      }
      await menu(page, '/reports/account-ledger').click();
      await page.waitForURL((url) => url.pathname === '/reports/account-ledger');
      await page.waitForLoadState('networkidle');
      for (const [href, label] of OTHERS) assert.equal(await mark(page, href).count(), 1, label);
      await ctx.shot(page, 'all-wait');
      for (const [href, label] of OTHERS) {
        await openMenu(page, href);
        assert.deepEqual(await boxes(page), typed.get(href).boxes, label);
      }
      // The harness answers a form's own question before Exit with Yes.
      for (const [href, label] of OTHERS) {
        await openMenu(page, href);
        await form(page).locator('[data-mnemonic="exit"]').click();
        await page.waitForURL((url) => `${url.pathname}${url.search}` !== href);
        await page.waitForTimeout(300);
        assert.equal(await mark(page, href).count(), 0, `${label} after Exit`);
      }
      const written = requests.filter(
        (r) => r.method !== 'GET' && /^\/api\/(?!me|auth)/.test(r.path),
      );
      const sent = new Set(written.map((r) => `${r.method} ${r.path}`));
      assert.deepEqual([...sent], ['POST /api/ac-opbl/contra-opening'], [...sent].join('; '));
      // Party Opening moves the closing stock to the opening when it opens, as the desktop (TR_AC_OPBL.cs:2246); once
      // only. A company with more than one location is asked first (:3319-3322), and Yes sends it again.
      assert.deepEqual(
        openings,
        openings.length > 1 ? [{}, { confirmed: true }] : [{}],
        JSON.stringify(openings),
      );
      return {
        observation: [...typed].map(([href, { name }]) => `${href}: ${name}`).join('; '),
        expected: { menus: OTHERS.length, saves: 0 },
      };
    },
  ),
  C(
    'kept.exit-of-another-form-leaves-it',
    'T18',
    'read-only',
    'O3: Exit of a form that closes to the start page (Contra, Cash Received) leaves the waiting Sales as it is, and nothing of it shows on the start page',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales } = SCREENS;
      await page.goto('/dashboard');
      await go(page, sales.href, sales.heading);
      await sales.type(page);
      await settled(page);
      const typed = await boxes(page);
      for (const href of ['/txn/contra', '/txn/receipt']) {
        await menu(page, href).click();
        await page.waitForURL((url) => url.pathname === href);
        await settled(page);
        await button(page, 'Exit').click();
        await page.waitForURL((url) => url.pathname === '/dashboard');
        await settled(page);
        assert.equal(
          await form(page).getByRole('heading', { name: 'Sales', exact: true }).count(),
          0,
        );
        await mark(page, sales.href).waitFor();
        await go(page, sales.href, sales.heading);
        await settled(page);
        assert.deepEqual(await boxes(page), typed, `after Exit of ${href}`);
      }
      return {
        observation: 'Sales came back box for box after Exit of Contra and of Cash Received',
        expected: { boxes: 'the same' },
      };
    },
  ),
  C(
    'kept.a-fault-on-another-screen-leaves-it',
    'T18',
    'read-only',
    'O3: a screen that fails shows its message inside the program: the menu stays and the waiting Sales comes back box for box',
    async (ctx) => {
      const session = await ctx.session();
      const { page } = session;
      const { sales } = SCREENS;
      await page.goto('/dashboard');
      await go(page, sales.href, sales.heading);
      await sales.type(page);
      await settled(page);
      const typed = await boxes(page);
      // An answer no screen can draw: the page fails, as with a fault in the program.
      await page.route(
        (url) => url.pathname.startsWith('/api/masters/') && !url.pathname.includes('party'),
        (route) => route.fulfill({ json: { rows: 7, groups: 7, items: 7, taxes: 7 } }),
      );
      await menu(page, '/masters/groups').click();
      const alert = page.getByRole('alert').filter({ hasText: 'Something went wrong' });
      await alert.waitFor();
      const fault = (await alert.innerText()).split('wrong: ')[1].trim();
      await ctx.shot(page, 'the-fault');
      await mark(page, sales.href).waitFor();
      await go(page, sales.href, sales.heading);
      await settled(page);
      assert.deepEqual(await boxes(page), typed);
      // The console names this fault and no other.
      assert.ok(session.consoleErrors.length > 0);
      for (const text of session.consoleErrors) assert.ok(text.includes(fault), text);
      session.consoleErrors.length = 0;
      return {
        observation: 'the message stood inside the program and Sales came back',
        expected: { boxes: 'the same' },
      };
    },
  ),
  C(
    'kept.open-help-leaves-and-returns-with-its-screen',
    'T18',
    'read-only',
    'O3: a help that is open when the operator leaves does not hang over the next screen and holds none of its keys; it is there again on the way back and Esc closes it',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales, purchase } = SCREENS;
      await page.goto('/dashboard');
      await go(page, purchase.href, purchase.heading);
      await go(page, sales.href, sales.heading);
      await sales.type(page);
      await settled(page);
      const party = page.getByPlaceholder('search accounts… (F1)').first();
      await party.focus();
      await page.keyboard.press('F1');
      const help = page.locator('main.content [data-lookup-open]');
      await help.waitFor();
      // The help lies over the menu: Back is the way out, and its first press only warns (condition 8).
      await page.evaluate(() => window.history.go(-1));
      await page.getByTestId('unsaved-entry-warning').waitFor();
      await page.evaluate(() => window.history.go(-1));
      await page.waitForURL((url) => url.pathname === purchase.href);
      await page.getByRole('heading', { name: purchase.heading, exact: true }).waitFor();
      await settled(page);
      assert.equal(await page.locator('[role="dialog"],[data-lookup-open]').count(), 0);
      await ctx.shot(page, 'no-help-over-the-next-screen');
      await purchase.type(page);
      assert.equal(await P.cell(page, 0, P.COL.gross).inputValue(), P.LINE_G.gross);
      await go(page, sales.href, sales.heading);
      await help.waitFor();
      await page.keyboard.press('Escape');
      await help.waitFor({ state: 'detached' });
      assert.equal(await party.inputValue(), PARTIES.local.code);
      return {
        observation: 'the help left with Sales, came back with it and closed with Esc',
        expected: { overPurchase: 0 },
      };
    },
  ),
  C(
    'kept.save-on-one-screen-never-saves-the-other',
    'T07',
    'mutation',
    'O3: Alt+S on Purchase saves the purchase only, although a sale waits; the sale is then saved once and does not wait any more',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      const { sales, purchase } = SCREENS;
      const before = [await count(ctx, sales), await count(ctx, purchase)];
      await sales.open(page);
      await sales.type(page);
      await go(page, purchase.href, purchase.heading);
      await purchase.type(page);
      await settled(page);
      const [bought] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === purchase.path && r.request().method() === 'POST',
        ),
        page.keyboard.press('Alt+s'),
      ]);
      assert.equal(bought.status(), 201, await bought.text());
      await closePrintMenu(page, bought);
      assert.deepEqual(writes(requests, sales), []);
      await go(page, sales.href, sales.heading);
      assert.equal(await mark(page, purchase.href).count(), 0, 'a saved purchase does not wait');
      const sold = await sales.save(page);
      assert.equal(sold.status(), 201, await sold.text());
      await go(page, purchase.href, purchase.heading);
      assert.equal(await mark(page, sales.href).count(), 0, 'a saved sale does not wait');
      const database = {
        sales: (await count(ctx, sales)) - before[0],
        purchases: (await count(ctx, purchase)) - before[1],
      };
      assert.deepEqual(database, { sales: 1, purchases: 1 });
      return {
        observation: 'one purchase and one sale, each saved by its own Save',
        expected: { sales: 1, purchases: 1 },
        database,
        downstream: { posts: writes(requests, sales).length },
      };
    },
  ),
  C(
    'kept.change-password-names-the-entry',
    'T18',
    'read-only',
    'O3: Change my password on User Create closes the page: No keeps the waiting Sales box for box, Yes goes there and the browser asks nothing more',
    async (ctx) => {
      const right = `tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Users & Rights'`;
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW") VALUES ($1,'01','01',$2,'Utilities','Users & Rights','Y')`,
        ctx.tenantId,
        USERS.clerk.user,
      );
      try {
        const { page } = await ctx.session(as(USERS.clerk.user));
        const { sales } = SCREENS;
        const asked = [];
        let answer = false;
        page.removeAllListeners('dialog');
        page.on('dialog', async (dialog) => {
          asked.push(`${dialog.type()} ${dialog.message()}`);
          await (answer ? dialog.accept() : dialog.dismiss()).catch(() => {});
        });
        await sales.open(page);
        await sales.type(page);
        await settled(page);
        const typed = await boxes(page);
        const link = page.getByRole('link', { name: 'Change my password', exact: true });
        await menu(page, '/admin/users').click();
        await link.click();
        const question =
          'confirm Change Password closes this page. Not saved yet: Sales. Continue?';
        assert.deepEqual(asked, [question]);
        await go(page, sales.href, sales.heading);
        await settled(page);
        assert.deepEqual(await boxes(page), typed);
        answer = true;
        await menu(page, '/admin/users').click();
        await link.click();
        await page.waitForURL((url) => url.pathname === '/password-change');
        assert.deepEqual(asked, [question, question]);
        return {
          observation: 'asked once each time, by the program and not by the browser',
          expected: { questions: 2 },
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE ${right}`,
          ctx.tenantId,
          USERS.clerk.user,
        );
      }
    },
  ),
  C(
    'kept.bank-save-leaves-the-cash-receipt',
    'T07',
    'mutation',
    'O3: Cash Received and Bank Received are one page and one API address: the Save of the bank receipt leaves the waiting cash receipt as it is, which is then saved once',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      const [cash, bank] = ['/txn/receipt', '/txn/receipt?mode=BANK'];
      const receipts = async () =>
        Object.fromEntries(
          (
            await ctx.rows(
              `SELECT "CO_BOOK" book, count(DISTINCT "VCH_NO")::int n FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK" IN ('${RECEIPT_BOOK}','${BANK_RECEIPT_BOOK}') GROUP BY 1`,
            )
          ).map(({ book, n }) => [book, n]),
        );
      const type = async (amount) => {
        await page.getByLabel('Line 1 party', { exact: true }).waitFor();
        await settled(page);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill(amount);
        // Leaving the cell writes it with its decimals.
        await page.getByLabel('Line 1 amount', { exact: true }).blur();
        await settled(page);
      };
      const before = await receipts();
      await page.goto('/dashboard');
      await openMenu(page, cash);
      await type('700');
      const typed = await boxes(page);
      await openMenu(page, bank);
      await type('1200');
      const banked = await save(page, 'Save');
      assert.equal(banked.status(), 201, await banked.text());
      await mark(page, cash).waitFor();
      await openMenu(page, cash);
      const back = await boxes(page);
      assert.deepEqual(
        back,
        typed,
        back
          .map((box, at) => (box === typed[at] ? '' : `${typed[at]} -> ${box}`))
          .filter(Boolean)
          .join('; '),
      );
      assert.equal(await mark(page, bank).count(), 0, 'a saved bank receipt does not wait');
      const cashed = await save(page, 'Save');
      assert.equal(cashed.status(), 201, await cashed.text());
      await openMenu(page, bank);
      assert.equal(await mark(page, cash).count(), 0, 'a saved cash receipt does not wait');
      const after = await receipts();
      const database = {
        cash: (after[RECEIPT_BOOK] ?? 0) - (before[RECEIPT_BOOK] ?? 0),
        bank: (after[BANK_RECEIPT_BOOK] ?? 0) - (before[BANK_RECEIPT_BOOK] ?? 0),
      };
      assert.deepEqual(database, { cash: 1, bank: 1 });
      return {
        observation:
          'the cash receipt waited through the save of the bank receipt; each saved once',
        expected: { cash: 1, bank: 1 },
        database,
        downstream: { posts: writes(requests, { path: '/api/receipts' }).length },
      };
    },
  ),
  C(
    'kept.left-during-the-save',
    'T13',
    'mutation',
    'O3: Sales is left while its Save is under way: one bill, the other screen says so, its entry stays, and Sales opens empty',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales, purchase } = SCREENS;
      const before = await count(ctx, sales);
      await sales.open(page);
      await sales.type(page);
      await settled(page);
      let answer;
      const held = new Promise((resolve) => (answer = resolve));
      await page.route(
        (url) => url.pathname === sales.path,
        async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          const response = await route.fetch();
          await held;
          return route.fulfill({ response });
        },
      );
      await button(page, 'Save').click();
      await page.waitForTimeout(500);
      await go(page, purchase.href, purchase.heading);
      await purchase.type(page);
      answer();
      const notice = page.getByTestId('left-entry-notice');
      await notice.waitFor();
      await ctx.shot(page, 'saved-meanwhile');
      const said = await notice.innerText();
      assert.match(said, /^Sales: the entry you left is saved — Voucher #\d+\./);
      assert.equal(await page.getByRole('dialog', { name: 'Print Menu' }).count(), 0);
      assert.equal(await mark(page, sales.href).count(), 0);
      await go(page, sales.href, sales.heading);
      assert.equal(await mark(page, purchase.href).count(), 1, 'the purchase is not saved');
      assert.equal(await S.cell(page, 0, 0).inputValue(), '');
      const database = { sales: (await count(ctx, sales)) - before };
      assert.deepEqual(database, { sales: 1 });
      return { observation: said, expected: { sales: 1 }, database, downstream: { said } };
    },
  ),
  C(
    'kept.report-opens-a-voucher-over-the-entry',
    'T18',
    'mutation',
    'O3: a report opens a saved bill while a new one waits: the question starts on No; No goes back and the entry stays, Yes opens the bill',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales } = SCREENS;
      await sales.open(page);
      await sales.type(page);
      const saved = await sales.save(page);
      assert.equal(saved.status(), 201, await saved.text());
      const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
      const [{ book }] = await ctx.rows(
        `SELECT "CO_BOOK" book FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY row_id DESC LIMIT 1`,
        vchNo,
      );
      await sales.type(page, PARTIES.interState.code);
      await settled(page);
      const typed = await boxes(page);
      const zoom = () =>
        zoomFromLedger(ctx, page, { account: PARTIES.local.code, book, vchNo, byMenu: true });
      await zoom();
      const question = page.getByRole('alertdialog');
      await question.waitFor();
      assert.equal(
        await question.getAttribute('aria-label'),
        `An entry in Sales is not saved. Leave it and open voucher ${vchNo}?`,
      );
      await ctx.shot(page, 'the-question');
      await page.waitForFunction(() => document.activeElement?.textContent === 'No');
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => url.pathname === '/reports/account-ledger');
      await go(page, sales.href, sales.heading);
      await settled(page);
      assert.deepEqual(await boxes(page), typed);
      await zoom();
      await question.getByRole('button', { name: 'Yes', exact: true }).click();
      await page.getByTestId('sales-loaded').filter({ hasText: vchNo }).waitFor();
      assert.equal(await mark(page, sales.href).count(), 0);
      return {
        observation: `No kept the entry, Yes opened voucher ${vchNo}`,
        expected: { no: 'the entry stays', yes: 'the voucher opens' },
        database: { vchNo },
        downstream: { vchNo },
      };
    },
  ),
  C(
    'kept.masters-made-meanwhile-are-found',
    'T05',
    'mutation',
    'O3: a party and an item made while a sale waits are found in it after coming back, without a reload',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales } = SCREENS;
      await sales.open(page);
      await sales.type(page);
      await settled(page);
      await menu(page, '/masters/party').click();
      await page.waitForURL((url) => url.pathname === '/masters/party');
      const clone = async (table, key, from, to, name) => {
        const cols = (
          await ctx.rows(
            `SELECT column_name c FROM information_schema.columns WHERE table_name='${table}' AND is_generated='NEVER' AND column_name<>'row_id' AND $1::text IS NOT NULL`,
          )
        ).map(({ c }) => `"${c}"`);
        const values = cols.map((c) =>
          c === `"${key[0]}"` ? '$2' : c === `"${key[1]}"` ? '$3' : c,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "${table}"(${cols}) SELECT ${values} FROM "${table}" WHERE tenant_id=$1 AND "${key[0]}"=$4`,
          ctx.tenantId,
          to,
          name,
          from,
        );
      };
      await clone('AC_MAST', ['AC_CODE', 'AC_NAME'], PARTIES.local.code, 'O3NEW', 'MADE MEANWHILE');
      await clone('ITEM_MAST', ['IT_CODE', 'IT_NAME'], ITEMS.gold.code, 'O3ITM', 'ITEM MEANWHILE');
      try {
        await go(page, sales.href, sales.heading);
        await S.pickParty(page, 'O3NEW');
        await page.waitForFunction(() =>
          [...document.querySelectorAll('main.content input')].some(
            (box) => box.value === 'MADE MEANWHILE',
          ),
        );
        await S.cell(page, 0, 0).fill('O3ITM');
        await S.cell(page, 0, 0)
          .locator('xpath=..')
          .getByText('O3ITM', { exact: true })
          .first()
          .waitFor();
        await ctx.shot(page, 'found');
        return {
          observation: 'the new party filled its name and the new item is in the list',
          expected: { party: 'O3NEW', item: 'O3ITM' },
          database: { party: 'O3NEW', item: 'O3ITM' },
          downstream: { party: 'MADE MEANWHILE' },
        };
      } finally {
        await page.goto('/dashboard').catch(() => {});
        for (const [table, key, code] of [
          ['AC_MAST', 'AC_CODE', 'O3NEW'],
          ['ITEM_MAST', 'IT_CODE', 'O3ITM'],
        ])
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "${table}" WHERE tenant_id=$1 AND "${key}"=$2`,
            ctx.tenantId,
            code,
          );
      }
    },
  ),
  C(
    'kept.changed-by-another-user-meanwhile',
    'T12',
    'refusal',
    'O3: an opened bill keeps the version it was read with: changed by somebody else while it waited, its Save is refused',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales, purchase } = SCREENS;
      await sales.open(page);
      await sales.type(page);
      const saved = await sales.save(page);
      const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
      const load = async (at) => {
        const box = at.getByLabel('Voucher No', { exact: true });
        await box.dblclick();
        await box.fill(vchNo);
        await button(at, 'Load').click();
        await at.getByTestId('sales-loaded').filter({ hasText: vchNo }).waitFor();
        await settled(at);
      };
      await load(page);
      await S.cell(page, 0, 6).fill('6200');
      await S.cell(page, 0, 6).press('Tab');
      await go(page, purchase.href, purchase.heading);
      const { page: second } = await ctx.session();
      await sales.open(second);
      await load(second);
      await S.cell(second, 0, 6).fill('6300');
      await S.cell(second, 0, 6).press('Tab');
      assert.equal((await sales.save(second)).status(), 200);
      await go(page, sales.href, sales.heading);
      const refused = await sales.save(page, 'Save', { keepMenu: true });
      assert.equal(refused.status(), 409, await refused.text());
      await ctx.shot(page, 'refused');
      const [{ rate }] = await ctx.rows(
        `SELECT "ITM_RATE"::float rate FROM "SL_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY row_id DESC LIMIT 1`,
        vchNo,
      );
      assert.equal(rate, 6300);
      return {
        observation: `the second Save got ${refused.status()}`,
        expected: { status: 409, rate: 6300 },
        database: { rate },
      };
    },
  ),
  C(
    'kept.cancel-exit-reload-and-logout',
    'T18',
    'read-only',
    'O3: Cancel and Exit leave nothing behind; reload is asked by the browser; Logout, the Exit of Data Backup and the imports name every entry that is not saved, the open one too',
    async (ctx) => {
      const { page } = await ctx.session();
      const { sales, purchase } = SCREENS;
      await page.goto('/dashboard');
      for (const way of ['Cancel', 'Exit']) {
        await go(page, sales.href, sales.heading);
        await sales.type(page);
        await button(page, way).click();
        if (way === 'Cancel') await go(page, purchase.href, purchase.heading);
        else await page.waitForURL((url) => url.pathname !== sales.href);
        assert.equal(await mark(page, sales.href).count(), 0, way);
        await go(page, sales.href, sales.heading);
        assert.equal(await S.cell(page, 0, 0).inputValue(), '', way);
      }
      await sales.type(page);
      await go(page, purchase.href, purchase.heading);
      const asked = [];
      let backup = false;
      page.removeAllListeners('dialog');
      page.on('dialog', async (dialog) => {
        asked.push(`${dialog.type()} ${dialog.message()}`);
        // The question about the entry is answered No, so the page stays.
        const yes = backup && dialog.message().includes('Backup Now');
        await (yes ? dialog.accept() : dialog.dismiss()).catch(() => {});
      });
      await button(page, 'Logout').click();
      await page.waitForTimeout(500);
      assert.ok(
        asked.some((text) => /Not saved yet: Sales\./.test(text)),
        asked.join(' | '),
      );
      await mark(page, sales.href).waitFor();
      // The entry on the open screen is named too, beside the one that waits and alone.
      await purchase.type(page);
      const both = asked.length;
      await button(page, 'Logout').click();
      await page.waitForTimeout(500);
      assert.match(asked.slice(both).at(-1), /Not saved yet: Sales, Purchase\./);
      await button(page, 'Cancel').click();
      // Yes to the backup: Data Backup's own Exit ends the program, and asks too.
      backup = true;
      await button(page, 'Logout').click();
      await page.waitForURL((url) => url.pathname === '/backup');
      await page.getByRole('heading', { name: 'Backup Data', exact: true }).waitFor();
      await settled(page);
      await button(page, 'Exit').click();
      await page.waitForTimeout(500);
      assert.ok(
        asked.some((text) => /Exit closes this page\. Not saved yet: Sales\./.test(text)),
        asked.join(' | '),
      );
      assert.equal((await page.request.get('/api/me')).status(), 200, 'still signed in');
      await mark(page, sales.href).waitFor();
      // An import ends the program too: No to its question, and neither its own question nor a file box opens.
      for (const [href, name] of [
        ['/utilities/data-import', 'Lite Soft'],
        ['/masters/party', 'Exel Import'],
      ]) {
        const from = asked.length;
        // Ctrl+O lists the Data Import menu (U276), and shows the button on the masters.
        if (!(await menu(page, href).count())) await page.keyboard.press('Control+o');
        await menu(page, href).click();
        await page.waitForURL((url) => url.pathname === href);
        await settled(page);
        if (!(await button(page, name).count())) await page.keyboard.press('Control+o');
        await button(page, name).click();
        await page.waitForTimeout(500);
        assert.deepEqual(asked.slice(from), [
          'confirm The import closes this page. Not saved yet: Sales. Continue?',
        ]);
        assert.equal(await page.getByRole('dialog').count(), 0, name);
        await mark(page, sales.href).waitFor();
      }
      await page.reload({ timeout: 5000 }).catch(() => {});
      assert.ok(
        asked.some((text) => text.startsWith('beforeunload')),
        asked.join(' | '),
      );
      return {
        observation: asked.join(' | '),
        expected: { logout: 'names Sales', reload: 'asked' },
      };
    },
  ),
];
