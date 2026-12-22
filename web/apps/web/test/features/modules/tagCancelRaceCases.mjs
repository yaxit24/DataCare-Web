// Tag Cancel while the server is slow. The desktop reads synchronously (TR_TAG_CAN.cs:3859-4090): nothing the operator
// types can meet an answer on its way. The web must not lose a key, a number or the cursor to a late one.
import assert from 'node:assert/strict';
import { hold } from './holdAnswers.mjs';

const isHelp = (url) =>
  url.pathname === '/api/lookup/available-tags' && url.searchParams.get('help') === 'Y';

export const tagCancelRaceCases = ({ C, open, seedTag, pickTag }) => [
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
