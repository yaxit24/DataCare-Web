import assert from 'node:assert/strict';
import { businessToday, dmy } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { switchCompany, switchYear } from '../harness.mjs';
import { as, openForm, pickParty as pickCashParty, save as saveCash } from './cashBankSupport.mjs';
import {
  badge,
  bills,
  button,
  clone,
  cloneParty,
  dropParty,
  dropVoucher,
  entry,
  exec,
  go,
  leave,
  load,
  mark,
  numberOf,
  proof,
  refused,
  SALES,
  savedOnce,
  settled,
  signIn,
  switchLocation,
  switchToTypeA,
  typeSale,
  withPlaces,
} from './keptChangesSupport.mjs';
import { closePrintMenu, printedFromMenu } from './printMenu.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { salesOrderSetup } from './salesOrder.mjs';
import { open as openWholesale, seedTag, sell } from './wholesaleSale.mjs';

/**
 * O3: what may change under an entry that waits in its menu (or is on the screen): the company, the user, a right, the
 * book, the lock date, the rate, a master, a tag, the voucher itself. The rule of every case: Save is refused in words
 * and the entry stays, or it is saved once and right; it is never lost or written somewhere else without a word.
 */
/** The user's other tab moves the session to another place while the sale waits. */
const otherTab = (C, name, change) =>
  C(
    `kept.other-tab-changed-the-${name}`,
    'T12',
    'refusal',
    `O3: a sale waits while the user's other tab changes the ${name}; it is not saved there, the page says so and the entry can still be copied`,
    (ctx) =>
      withPlaces(ctx, async () => {
        const { page, context } = await ctx.session(as(USERS.admin.user, `kept-other-${name}`));
        const before = await bills(ctx);
        await typeSale(page);
        const typed = await entry(page);
        await leave(page);
        const other = await context.newPage();
        other.on('dialog', (dialog) => void dialog.accept());
        await other.goto('/dashboard');
        await change(other);
        await page.bringToFront();
        await go(page, SALES);
        assert.deepEqual(await entry(page), typed);
        await button(page, 'Save').click();
        const banner = page.getByTestId('context-stale-banner');
        await banner.waitFor();
        await settled(page);
        await ctx.shot(page, 'not-saved');
        assert.deepEqual(await entry(page), typed, 'the entry stays to be copied');
        const database = { bills: (await bills(ctx)) - before };
        assert.deepEqual(database, { bills: 0 });
        return {
          observation: `the page said: ${(await banner.innerText()).split('\n')[0]}`,
          expected: { bills: 0 },
          database,
        };
      }),
  );

const setRight = (ctx, column, value) =>
  exec(
    ctx,
    `UPDATE "USER_SET" SET "${column}"=$2 WHERE tenant_id=$1 AND "USER_NAME"=$3 AND "SUB_MENU"='Sales Invoice'`,
    value,
    USERS.printViewer.user,
  );

/** The entries a missing party must stop; `type` leaves the screen by calling `meanwhile` before its Save. */
const PARTY_SCREENS = {
  sales: async (ctx, page, party, meanwhile) => {
    await typeSale(page, party);
    await meanwhile(SALES);
    return S.save(page);
  },
  'cash-received': async (ctx, page, party, meanwhile) => {
    await openForm(page, '/txn/receipt');
    await pickCashParty(page, party);
    const amount = page.getByLabel('Line 1 amount', { exact: true });
    await amount.fill('731');
    await amount.blur();
    await meanwhile('/txn/receipt');
    return saveCash(page, 'Save');
  },
  'sales-order': async (ctx, page, party, meanwhile) => {
    await salesOrderSetup.enterOrder(page, { customer: party });
    await meanwhile('/txn/sales-order');
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/sales-orders' && r.request().method() === 'POST',
      ),
      button(page, 'Save').click(),
    ]);
    if (response.ok()) await closePrintMenu(page, response);
    return response;
  },
  'wh-sales': async (ctx, page, party, meanwhile, tag) =>
    sell(page, { tag, party, before: () => meanwhile('/txn/wholesale-sale') }),
};
const partyDeleted = (C, name, code) =>
  C(
    `kept.party-deleted-meanwhile-${name}`,
    'T12',
    'refusal',
    `O3: the party of a waiting entry is deleted by another user; Save is refused and no voucher stands on an account that is not there`,
    async (ctx) => {
      const wholesale = name === 'wh-sales';
      const { page } = wholesale ? await openWholesale(ctx) : await ctx.session();
      const tag = wholesale ? (await seedTag(ctx)).tag : undefined;
      await cloneParty(ctx, code);
      let response;
      try {
        response = await PARTY_SCREENS[name](
          ctx,
          page,
          code,
          async (href) => {
            await settled(page);
            await leave(page, href);
            await dropParty(ctx, code);
            await go(page, href);
          },
          tag,
        );
        const body = await response.text();
        await ctx.shot(page, 'party-gone');
        const [{ legs }] = await ctx.rows(
          `SELECT count(*)::int legs FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
          code,
        );
        assert.equal(response.status(), 400, `${legs} ledger rows on ${code}: ${body}`);
        assert.match(body, /account|party/i);
        assert.equal(legs, 0);
        return {
          observation: `Save got ${response.status()}: ${body.slice(0, 160)}`,
          expected: { status: 400, legs: 0 },
          database: { legs },
        };
      } finally {
        await dropParty(ctx, code);
        if (response?.ok())
          await dropVoucher(
            ctx,
            response.request().postDataJSON().coBook,
            await numberOf(response),
          );
        if (tag)
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=$2`, tag);
      }
    },
  );

export const keptChangesCases = (C) => [
  C(
    'kept.a-switch-in-the-page-asks-first',
    'T18',
    'read-only',
    'O3: company, location, year and data type name the entry that is not saved, waiting or open; No keeps it as typed, Yes gives it up and nothing is written',
    (ctx) =>
      withPlaces(ctx, async () => {
        const { page, requests } = await ctx.session(as(USERS.admin.user, 'kept-switch'));
        const before = await bills(ctx);
        await typeSale(page);
        const typed = await entry(page);
        const asked = [];
        let yes = false;
        page.removeAllListeners('dialog');
        page.on('dialog', async (dialog) => {
          asked.push(dialog.message());
          await (yes ? dialog.accept() : dialog.dismiss());
        });
        for (const where of ['waiting', 'open']) {
          if (where === 'waiting') await leave(page);
          else await go(page, SALES);
          for (const [label, value] of [
            ['Company', '02'],
            ['Location', '02'],
            ['Financial year', '2024-2025'],
          ]) {
            const box = page.getByLabel(label, { exact: true });
            const own = await box.inputValue();
            await box.selectOption(value);
            assert.equal(await box.inputValue(), own, `${label} stays`);
          }
          await badge(page).click();
          await badge(page).filter({ hasText: /^All$/ }).waitFor();
        }
        assert.equal(asked.length, 8);
        for (const text of asked) assert.match(text, /closes this page\. Not saved yet: Sales\./);
        assert.deepEqual(await entry(page), typed);
        await ctx.shot(page, 'kept-after-no');
        await leave(page);
        yes = true;
        await switchToTypeA(page);
        assert.equal(await mark(page, SALES).count(), 0);
        await go(page, SALES);
        assert.equal(await S.cell(page, 0, 0).inputValue(), '', 'given up');
        assert.deepEqual(
          requests.filter((r) => r.path.startsWith('/api/sales') && r.method !== 'GET'),
          [],
        );
        assert.equal(await bills(ctx), before);
        return {
          observation: `${asked.length} questions; after No the entry was as typed, after Yes it was gone`,
          expected: { questionsNo: 8, writes: 0 },
        };
      }),
  ),
  otherTab(C, 'company', (other) => switchCompany(other, '02')),
  otherTab(C, 'location', (other) => switchLocation(other, '02')),
  otherTab(C, 'year', (other) => switchYear(other, '2024-2025')),
  otherTab(C, 'data-type', switchToTypeA),
  C(
    'kept.another-user-signed-in',
    'T12',
    'mutation',
    'O3: the login ends while a sale waits and another user signs in from a second tab: the sale is not saved in his name; after the first user signs in again it is saved once',
    async (ctx) => {
      const { page, context } = await ctx.session(as(USERS.admin.user, 'kept-user'));
      const before = await bills(ctx);
      await typeSale(page);
      const typed = await entry(page);
      await leave(page);
      const other = await context.newPage();
      other.on('dialog', (dialog) => void dialog.accept());
      await signIn(context, other, USERS.printViewer.user);
      await page.bringToFront();
      await go(page, SALES);
      await button(page, 'Save').click();
      await page
        .locator('.msg.err')
        .filter({ hasText: 'for another company, year or user. Nothing was saved.' })
        .waitFor();
      await ctx.shot(page, 'another-user');
      assert.equal(await bills(ctx), before);
      assert.deepEqual(await entry(page), typed);
      await signIn(context, other, USERS.admin.user);
      await page.bringToFront();
      // The first answer is the old session's; the page goes on with the new one and sends the bill again.
      const saved = await savedOnce(ctx, page, before, async () => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/sales' &&
              r.request().method() === 'POST' &&
              r.status() === 201,
          ),
          button(page, 'Save').click(),
        ]);
        await closePrintMenu(page, response);
        return response;
      });
      const [{ user }] = await ctx.rows(
        `SELECT "MAIN_USER" "user" FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        saved.vchNo,
      );
      assert.equal(String(user).toLowerCase(), USERS.admin.user);
      return {
        observation: `refused for ${USERS.printViewer.user}, saved once for ${user}`,
        expected: { user: USERS.admin.user, bills: 1 },
        ...proof(saved),
      };
    },
  ),
  C(
    'kept.view-right-taken-away',
    'T13',
    'mutation',
    'O3: TR_SALE is not open to a user without FRM_VIEW (MDI_FORM.cs:7032-7049); taken away while the sale waits, its Save is refused; given back, it is saved once',
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.printViewer.user));
      const before = await bills(ctx);
      await typeSale(page);
      await leave(page);
      let told;
      try {
        await setRight(ctx, 'FRM_VIEW', 'N');
        await go(page, SALES);
        told = await refused(ctx, page, { status: 403, text: /You Have No Rights\.\.\.\.\./ });
        await ctx.shot(page, 'no-rights');
      } finally {
        await setRight(ctx, 'FRM_VIEW', 'Y');
      }
      const saved = await savedOnce(ctx, page, before);
      return {
        observation: `without the right: "${told}"; with it: saved`,
        expected: { status: 403, bills: 1 },
        ...proof(saved),
      };
    },
  ),
  C(
    'kept.edit-right-taken-away',
    'T13',
    'refusal',
    'O3: TR_SALE.cs:15070: an opened bill needs FRM_EDIT or its own USER_UPDATE at the save; taken away while the change waits, the bill stays as it was',
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.printViewer.user));
      await typeSale(page);
      const saved = await S.save(page);
      assert.equal(saved.status(), 201, await saved.text());
      const vchNo = await numberOf(saved);
      await exec(
        ctx,
        `UPDATE "SL_DATA" SET "USER_UPDATE"='N' WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        vchNo,
      );
      await load(page, vchNo);
      await S.cell(page, 0, 6).fill('6200');
      await S.cell(page, 0, 6).press('Tab');
      await leave(page);
      try {
        await setRight(ctx, 'FRM_EDIT', 'N');
        await go(page, SALES);
        const told = await refused(ctx, page, {
          status: 403,
          text: /You Have No Rights\.\.\.\.\./,
        });
        await ctx.shot(page, 'no-edit-right');
        const [{ rate }] = await S.lines(ctx, vchNo);
        assert.equal(rate, Number(S.LINE_A.rate));
        return {
          observation: `the change was refused: "${told}"`,
          expected: { status: 403, rate: 6123.45 },
          database: { rate },
        };
      } finally {
        await setRight(ctx, 'FRM_EDIT', 'Y');
      }
    },
  ),
  C(
    'kept.print-right-taken-away',
    'T13',
    'mutation',
    'O3: TR_SALE.cs:16248-16254: the bill is saved, its print needs FRM_PRINT; taken away while the sale waits, the server gives no print',
    async (ctx) => {
      try {
        await setRight(ctx, 'FRM_PRINT', 'Y');
        const { page } = await ctx.session(as(USERS.printViewer.user));
        const before = await bills(ctx);
        await typeSale(page);
        await leave(page);
        await setRight(ctx, 'FRM_PRINT', 'N');
        await go(page, SALES);
        const saved = await savedOnce(ctx, page, before, () =>
          S.save(page, 'Save', { keepMenu: true }),
        );
        // The page still holds the right it read when the screen opened, so its Print Menu opens; the server refuses.
        const { url, html } = await printedFromMenu(page);
        assert.match(html, /You Have No Print Rights\.\.\.\.\./);
        assert.equal((await page.request.get(url)).status(), 403);
        return {
          observation: 'the bill was saved once and its print was refused',
          expected: { bills: 1, print: 403 },
          ...proof(saved),
        };
      } finally {
        await setRight(ctx, 'FRM_PRINT', 'N');
      }
    },
  ),
  C(
    'kept.lock-date-moved',
    'T15',
    'mutation',
    "O3: CO_SET.LOCK_DATE is moved to the bill's day while it waits: Save is refused in the desktop's words; moved back, the same entry is saved once",
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await bills(ctx);
      await typeSale(page);
      await leave(page);
      const today = businessToday();
      const [{ was }] = await ctx.rows(
        `SELECT "LOCK_DATE"::date::text was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      const lock = (date) =>
        exec(
          ctx,
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          date,
        );
      let told;
      try {
        await lock(today);
        await go(page, SALES);
        told = await refused(ctx, page, { text: new RegExp(`Lock Date is = ${dmy(today)}`) });
        await ctx.shot(page, 'locked');
      } finally {
        await lock(was);
      }
      const saved = await savedOnce(ctx, page, before);
      return {
        observation: `"${told}"; after the lock was moved back the entry was saved`,
        expected: { status: 400, bills: 1 },
        ...proof(saved),
      };
    },
  ),
  C(
    'kept.book-closed',
    'T15',
    'mutation',
    'O3: the book is taken out of use (BOOK_DATA.CUR_USE) while the sale waits: Save is refused; in use again, the same entry is saved once',
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await bills(ctx);
      await typeSale(page);
      await leave(page);
      const use = (value) =>
        exec(
          ctx,
          `UPDATE "BOOK_DATA" SET "CUR_USE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='SL'`,
          value,
        );
      let told;
      try {
        await use('N');
        await go(page, SALES);
        told = await refused(ctx, page, { status: 409, text: /book/i });
        assert.match(told, /Book SL is not in use/); // words that name the book, not the server's code
        await ctx.shot(page, 'book-closed');
      } finally {
        await use('Y');
      }
      const saved = await savedOnce(ctx, page, before);
      return {
        observation: `"${told}"; in use again the entry was saved`,
        expected: { status: 409, bills: 1 },
        ...proof(saved),
      };
    },
  ),
  C(
    'kept.daily-rate-changed',
    'T15',
    'mutation',
    'O3: TR_SALE.cs:15266 saves the rate of the grid: a new Daily Rate for the group does not touch the line that waits',
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await bills(ctx);
      await typeSale(page);
      const typed = await entry(page);
      await leave(page);
      try {
        await exec(
          ctx,
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,93,$3,99999)`,
          businessToday(),
          ITEMS.gold.group,
        );
        await go(page, SALES);
        assert.deepEqual(await entry(page), typed);
        const saved = await savedOnce(ctx, page, before);
        assert.equal(saved.lines[0].rate, Number(S.LINE_A.rate));
        assert.equal(saved.header.tot, 65517.27);
        return {
          observation: `saved at ${saved.lines[0].rate}, as typed`,
          expected: { rate: 6123.45, total: 65517.27 },
          ...proof(saved),
        };
      } finally {
        await exec(
          ctx,
          `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=93 AND "GR_CODE"=$2`,
          ITEMS.gold.group,
        );
      }
    },
  ),
  partyDeleted(C, 'sales', 'Z2PSL'),
  partyDeleted(C, 'cash-received', 'Z2PCR'),
  partyDeleted(C, 'sales-order', 'Z2PSO'),
  partyDeleted(C, 'wh-sales', 'Z2PWH'),
  C(
    'kept.party-gst-type-changed',
    'T12',
    'mutation',
    'O3: TR_SALE.cs:15109-15122: the party becomes inter-state while the sale waits: Save asks for the party again, then the bill carries IGST',
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await bills(ctx);
      await cloneParty(ctx, 'Z2GST');
      let vchNo;
      try {
        await typeSale(page, 'Z2GST');
        await leave(page);
        await exec(
          ctx,
          `UPDATE "AC_MAST" SET "AC_GST_TYPE"=$2 WHERE tenant_id=$1 AND "AC_CODE"='Z2GST'`,
          PARTIES.interState.gstType,
        );
        await go(page, SALES);
        const told = await refused(ctx, page, { text: /Gst Type of this party/ });
        await ctx.shot(page, 'party-changed');
        // tAcCode_KeyDown (TR_SALE.cs:17112) reads the party again on Enter: the code in the box is not typed anew.
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.focus();
        await Promise.all([
          page.waitForResponse((r) => r.url().includes('q=Z2GST') && r.ok()),
          party.press('Enter'),
        ]);
        await settled(page);
        const saved = await savedOnce(ctx, page, before);
        vchNo = saved.vchNo;
        const { cgst, sgst, igst } = saved.header;
        assert.deepEqual([cgst ?? 0, sgst ?? 0, igst], [0, 0, 1908.27]);
        return {
          observation: `"${told}"; entered again, the bill carries IGST ${igst}`,
          expected: { cgst: 0, sgst: 0, igst: 1908.27 },
          ...proof(saved),
        };
      } finally {
        await dropParty(ctx, 'Z2GST');
        if (vchNo) await dropVoucher(ctx, 'SL', vchNo);
      }
    },
  ),
  C(
    'kept.item-deleted-meanwhile',
    'T12',
    'mutation',
    'O3: the item of a waiting sale is deleted by another user: Save names it and is refused; with another item the entry is saved once',
    async (ctx) => {
      const { page } = await ctx.session();
      const before = await bills(ctx);
      const drop = () =>
        exec(ctx, `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='Z2ITM'`);
      await clone(ctx, 'ITEM_MAST', ['IT_CODE', 'IT_NAME'], ITEMS.gold.code, 'Z2ITM');
      try {
        await typeSale(page, PARTIES.local.code, { ...S.LINE_A, item: 'Z2ITM' });
        await leave(page);
        await drop();
        await go(page, SALES);
        const told = await refused(ctx, page, { text: /item.*missing.*Z2ITM/i });
        await ctx.shot(page, 'item-gone');
        await S.fillLine(page, 0, S.LINE_A);
        const saved = await savedOnce(ctx, page, before);
        assert.equal(saved.lines[0].it, ITEMS.gold.code);
        return {
          observation: `"${told}"; saved with ${ITEMS.gold.code}`,
          expected: { status: 400, item: ITEMS.gold.code },
          ...proof(saved),
        };
      } finally {
        await drop();
      }
    },
  ),
  C(
    'kept.tag-sold-by-another-user',
    'T12',
    'refusal',
    'O3: the tag of a waiting sale is sold by another user: the second Save is refused and the tag leaves the stock once',
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      const type = async (page) => {
        await S.openSales(page);
        await S.pickParty(page, PARTIES.local.code);
        const box = S.cell(page, 0, 1);
        await box.fill(tag);
        await box.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/sales/tag-scan'),
          box.press('Enter'),
        ]);
        await page.waitForFunction(
          (code) =>
            document.querySelector('[data-grid-row="0"][data-grid-column="0"] input')?.value ===
            code,
          ITEMS.gold.code,
        );
        await S.cell(page, 0, 6).fill(S.LINE_A.rate);
        await S.cell(page, 0, 6).press('Tab');
        await settled(page);
      };
      const { page } = await ctx.session();
      await type(page);
      await leave(page);
      const { page: second } = await ctx.session();
      await type(second);
      const sold = await S.save(second);
      assert.equal(sold.status(), 201, await sold.text());
      await go(page, SALES);
      const told = await refused(ctx, page, { text: new RegExp(`tag not available.*${tag}`, 'i') });
      await ctx.shot(page, 'tag-sold');
      const [database] = await ctx.rows(
        `SELECT (SELECT count(*) FROM "SL_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2)::int sold,
                (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "ITM_SIGN"='-')::int "stockOut"`,
        tag,
      );
      assert.deepEqual(database, { sold: 1, stockOut: 1 });
      return {
        observation: `the second Save: "${told}"`,
        expected: { sold: 1, stockOut: 1 },
        database,
      };
    },
  ),
  C(
    'kept.bill-deleted-by-another-user',
    'T12',
    'refusal',
    'O3: an opened bill is deleted by another user while its change waits: Save is refused and the bill does not come back',
    async (ctx) => {
      const { page } = await ctx.session();
      await typeSale(page);
      const saved = await S.save(page);
      assert.equal(saved.status(), 201, await saved.text());
      const vchNo = await numberOf(saved);
      await load(page, vchNo);
      await S.cell(page, 0, 6).fill('6200');
      await S.cell(page, 0, 6).press('Tab');
      await leave(page);
      const { page: second } = await ctx.session();
      await S.openSales(second);
      await load(second, vchNo);
      const [deleted] = await Promise.all([
        second.waitForResponse(
          (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
        ),
        button(second, 'Delete').click(),
      ]);
      assert.equal(deleted.status(), 200, await deleted.text());
      await go(page, SALES);
      const told = await refused(ctx, page, { text: new RegExp(`not found.*${vchNo}`) });
      await ctx.shot(page, 'bill-gone');
      const database = {
        bill: (await S.header(ctx, vchNo)).length,
        lines: (await S.lines(ctx, vchNo)).length,
        legs: (await S.ledger(ctx, vchNo)).length,
      };
      assert.deepEqual(database, { bill: 0, lines: 0, legs: 0 });
      return {
        observation: `"${told}"`,
        expected: { bill: 0, lines: 0, legs: 0 },
        database,
      };
    },
  ),
  C(
    'kept.same-menu-waits-in-two-tabs',
    'T12',
    'mutation',
    'O3: one user has a sale waiting in each of two browser tabs: both are saved, each once, with its own party and its own number',
    async (ctx) => {
      const { page, context } = await ctx.session();
      const before = await bills(ctx);
      const other = await context.newPage();
      other.on('dialog', (dialog) => void dialog.accept());
      await typeSale(page, PARTIES.local.code);
      await leave(page);
      await other.bringToFront();
      await typeSale(other, PARTIES.interState.code);
      await leave(other);
      await go(other, SALES);
      const second = await savedOnce(ctx, other, before);
      await page.bringToFront();
      await go(page, SALES);
      const first = await savedOnce(ctx, page, before + 1);
      assert.notEqual(first.vchNo, second.vchNo);
      assert.equal(first.header.AC_CODE, PARTIES.local.code);
      assert.equal(second.header.AC_CODE, PARTIES.interState.code);
      return {
        observation: `bills ${second.vchNo} and ${first.vchNo}, one from each tab`,
        expected: { bills: 2, parties: [PARTIES.local.code, PARTIES.interState.code] },
        database: { parties: [first.header.AC_CODE, second.header.AC_CODE] },
        downstream: { legs: [first.legs, second.legs] },
      };
    },
  ),
];
