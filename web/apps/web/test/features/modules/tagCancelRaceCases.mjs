// Tag Cancel while the server is slow. The desktop reads synchronously (TR_TAG_CAN.cs:3859-4090): nothing the operator
// types can meet an answer on its way. The web must not lose a key, a number or the cursor to a late one.
import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { hold } from './holdAnswers.mjs';
import { salesScreen } from './salesInvoice.mjs';

const isHelp = (url) =>
  url.pathname === '/api/lookup/available-tags' && url.searchParams.get('help') === 'Y';

const waits = (page, href) =>
  page.locator(`nav a[href="${href}"]`).first().getByTestId('waiting-entry');

export const tagCancelRaceCases = ({ C, open, create, reopen, seedTag, pickTag }) => [
  C(
    'save.left-while-a-scan-is-read',
    'T13',
    'mutation',
    'O3: Update waits for a scan that is still read (V11-02); another menu is opened meanwhile. The change is that of the Tag Cancel screen: it carries the version the voucher was opened with, its entry closes, and the sale that is open stays',
    async (ctx) => {
      const [first, second] = [await seedTag(ctx), await seedTag(ctx)];
      const { page, voucherNo } = await create(ctx, [first]);
      await reopen(page, voucherNo);
      const cell = page.getByLabel('TagNo line 2', { exact: true });
      await cell.fill(second.tag);
      await cell.locator('xpath=..').getByText(second.tag, { exact: true }).first().waitFor();
      const scan = await hold(page, (url) => url.pathname === '/api/stock/tag-cancel/source');
      let answer;
      try {
        await cell.press('Enter');
        await scan.asked;
        await page.getByTestId('tag-cancel-save').click();
        await page.locator('nav a[href="/txn/sales"]').first().click();
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        await salesScreen.pickParty(page, PARTIES.local.code);
        await salesScreen.fillLine(page, 0, salesScreen.LINE_A);
        await waits(page, '/txn/tag-cancel').waitFor();
        const changed = page.waitForResponse((r) => r.request().method() === 'PUT');
        await scan.release();
        answer = await changed;
      } finally {
        await scan.stop();
      }
      assert.equal(answer.status(), 200, await answer.text());
      assert.equal(new URL(answer.url()).pathname, `/api/stock/tag-cancel/${voucherNo}`);
      const { expectedVersion } = answer.request().postDataJSON();
      assert.ok(expectedVersion, 'the version it was opened with');
      await page.getByTestId('left-entry-notice').waitFor();
      assert.equal(await waits(page, '/txn/tag-cancel').count(), 0, 'its entry is closed');
      // The sale is still an entry: it waits when its menu is left.
      await page.locator('nav a[href="/txn/tag-cancel"]').first().click();
      await waits(page, '/txn/sales').waitFor();
      const database = (
        await ctx.rows(
          `SELECT count(*)::int rows FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
          voucherNo,
        )
      )[0];
      assert.deepEqual(database, { rows: 2 });
      return {
        observation: 'the late change was saved as the Tag Cancel screen; the sale waits',
        expected: { rows: 2 },
        database,
        downstream: { versionSent: true },
      };
    },
  ),
  C(
    'keyboard.late-help-leaves-new-number',
    'T17',
    'read-only',
    "TR_TAG_CAN.cs:3866-3935 opens the stocked-tag help at once for a number with no stock; a help whose rows come late must not open over the operator's next number, and one number asks for one help",
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      const page = await open(ctx);
      await pickTag(page, 1, tag);
      const cell = page.getByLabel('TagNo line 2', { exact: true });
      const help = await hold(page, isHelp);
      try {
        await cell.fill('ZZNONE1');
        await cell.press('Tab');
        await cell.focus();
        await cell.press('Tab');
        await help.asked;
        await cell.fill('ZZNONE2');
        await help.release();
        assert.equal(await page.getByRole('dialog', { name: /^TagNo/ }).count(), 0, 'no help');
        assert.equal(await cell.inputValue(), 'ZZNONE2');
        assert.equal(help.count(), 1, 'one help request for one number');
      } finally {
        await help.stop();
      }
      // The new number opens its own help when it is left.
      await cell.press('Escape');
      await cell.focus();
      await cell.press('Tab');
      await page.getByRole('dialog', { name: /^TagNo/ }).waitFor();
      await page.keyboard.press('Escape');
      return {
        observation: 'the late help for ZZNONE1 did not open; ZZNONE2 stayed and opened its own',
        expected: { cell: 'ZZNONE2', helps: 1 },
      };
    },
  ),
  C(
    'keyboard.esc-moves-to-employee-at-once',
    'T17',
    'read-only',
    'TR_TAG_CAN.cs:5364-5382: Esc in the grid of a changed form leaves it for Employee within the key, not later',
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      const page = await open(ctx);
      await pickTag(page, 1, tag);
      const cell = page.getByLabel('TagNo line 2', { exact: true });
      await cell.focus();
      const at = await cell.evaluate((input) => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
        return document.activeElement?.getAttribute('aria-label');
      });
      assert.equal(at, 'Employee');
      return {
        observation: 'the cursor is in Employee when the key returns',
        expected: 'Employee',
      };
    },
  ),
  C(
    'create.typed-while-opening-stays',
    'T02',
    'read-only',
    'TR_TAG_CAN.cs:4600-4710: the desktop has its book before the form shows; a tag typed while the web reads the book stays',
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      const { page } = await ctx.session();
      const books = await hold(page, (url) => url.pathname === '/api/context/books');
      const cell = page.getByLabel('TagNo line 1', { exact: true });
      try {
        await page.goto('/txn/tag-cancel');
        await books.asked;
        await cell.fill(tag);
        await books.release();
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Configured book"]')?.value,
        );
        await page.waitForLoadState('networkidle');
        assert.equal(await cell.inputValue(), tag);
      } finally {
        await books.stop();
      }
      return { observation: `${tag}, typed before the book was read, stayed`, expected: tag };
    },
  ),
  C(
    'refusal.same-tag-twice-while-reading',
    'T06',
    'read-only',
    'TR_TAG_CAN.cs:3907-3915, :3933: "Duplicate Tag No", also when the first line is still being read',
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      const page = await open(ctx);
      const source = await hold(page, (url) => url.pathname === '/api/stock/tag-cancel/source', {
        inOrder: true,
      });
      try {
        for (const line of [1, 2]) {
          const cell = page.getByLabel(`TagNo line ${line}`, { exact: true });
          await cell.fill(tag);
          await cell.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
          await cell.press('Enter');
        }
        await source.release();
        await page
          .getByTestId('tag-cancel-error')
          .filter({ hasText: 'Duplicate Tag No' })
          .waitFor();
        assert.equal(source.count(), 2);
        assert.equal(await page.getByLabel('ItCode line 2', { exact: true }).inputValue(), '');
      } finally {
        await source.stop();
      }
      return { observation: `${tag} filled line 1 only`, expected: 'Duplicate Tag No' };
    },
  ),
];
