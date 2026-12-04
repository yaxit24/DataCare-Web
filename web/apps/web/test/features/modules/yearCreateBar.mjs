import assert from 'node:assert/strict';
import { base, yearRows } from './yearCreateShared.mjs';
import { desktopOpening, opened, shopToday } from './yearCreateDefaults.mjs';

/**
 * Year Create's bottom bar (U245, Win(2) batch 13 C6-02). The desktop bar is Print, Save, Cancel, Delete, Exit with
 * `&Cancel` and `E&xit` (MS_YEAR.cs:592-657; tab order Save 0, Cancel 1, Delete 2, Exit 3 in the bottom panel).
 * - Cancel (`BtnCancel_Click`, MS_YEAR.cs:993-1055) clears every box, works the opening values out again (the financial
 *   year that contains today, 01/04 to 31/03 for a standard company, :1033-1048), runs DISPLAY_DATA for that code
 *   (:1051-1053, :899-915) and puts the focus on the year code; it writes nothing.
 * - Exit (`BtnExit_Click`, :920-923) closes the form, as Esc does (:951-957), without a question.
 * - Delete is not offered: the desktop's deletes users named like the year code (:970-990; recorded adaptation
 *   "Year Create Delete").
 * The expected values are the desktop's, worked out from the shop's today (yearCreateDefaults.mjs desktopOpening), not
 * read from the web.
 */
const button = (page, name) => page.getByRole('button', { name, exact: true });
const boxes = async (page, code) => ({
  year: await code.inputValue(),
  opening: await page.getByLabel('Opening Date', { exact: true }).inputValue(),
  closing: await page.getByLabel('Closing Date', { exact: true }).inputValue(),
});
const leaves = (page, press) =>
  Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/masters/year-create'), {
      timeout: 10_000,
    }),
    press(),
  ]);

export const yearCreateBarCases = [
  base(
    'bar.cancel-restores-defaults',
    'T18',
    'read-only',
    'MS_YEAR.cs:993-1055 BtnCancel_Click clears the boxes and recomputes the year that contains today with 01/04 and 31/03, :1051-1053 DISPLAY_DATA, focus on tYearCode; &Cancel (:631) is Alt+C; nothing is saved (U245)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const before = await yearRows(ctx);
      const expected = desktopOpening(shopToday(), false, before);
      await page.goto('/dashboard');
      await page.goto('/masters/year-create');
      const code = await opened(page);
      // Another year, and a date typed by hand, which the code no longer re-fills.
      await code.fill('2030-2031');
      const opening = page.getByLabel('Opening Date', { exact: true });
      await opening.fill('05/05/2030');
      await page.keyboard.press('Enter');
      assert.deepEqual(await boxes(page, code), {
        year: '2030-2031',
        opening: '05/05/2030',
        closing: '31/03/2031',
      });
      await button(page, 'Cancel').click();
      await page.waitForFunction(
        ([id, year]) => document.getElementById(id)?.value === year,
        [await code.getAttribute('id'), expected.year],
      );
      const restored = await boxes(page, code);
      assert.deepEqual(restored, {
        year: expected.year,
        opening: expected.opening,
        closing: expected.closing,
      });
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        await code.getAttribute('id'),
        'Cancel puts the focus on the year code',
      );
      // After Cancel the dates follow a typed code again: nothing typed is remembered.
      await code.fill('2031-2032');
      assert.equal(await opening.inputValue(), '01/04/2031');
      // Alt+C presses the same Cancel from a field.
      await page.keyboard.press('Alt+KeyC');
      await page.waitForFunction(
        ([id, year]) => document.getElementById(id)?.value === year,
        [await code.getAttribute('id'), expected.year],
      );
      assert.deepEqual(await boxes(page, code), restored);
      assert.equal(await button(page, 'Delete').count(), 0, 'Delete is not offered');
      await ctx.shot(page, 'year-create-cancel-restored');
      const after = await yearRows(ctx);
      assert.deepEqual(after, before, 'Cancel writes no year');
      return {
        observation: `2030-2031 with a typed opening date 05/05/2030; Cancel and Alt+C both restored ${restored.year} ${restored.opening} - ${restored.closing} with the focus on the year code; YEAR_MAST unchanged (${after.length} rows)`,
        expected: { restored: expected, yearRows: before.length },
      };
    },
  ),
  base(
    'bar.exit-leaves',
    'T18',
    'read-only',
    'MS_YEAR.cs:920-923 BtnExit_Click closes the form (no question), E&xit (:604) is Alt+X; Esc closes too (:951-957) (U245)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const before = await yearRows(ctx);
      const dialogs = [];
      const onDialog = (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      };
      page.on('dialog', onDialog);
      try {
        await page.goto('/dashboard');
        await page.goto('/masters/year-create');
        const code = await opened(page);
        // The bar sits inside the 1366x768 work area.
        const box = await button(page, 'Exit').boundingBox();
        assert.ok(
          box && box.x + box.width <= 1366,
          `Exit is within 1366 px: ${JSON.stringify(box)}`,
        );
        // A typed year does not stop Exit, and nothing is asked.
        await code.fill('2030-2031');
        await leaves(page, () => button(page, 'Exit').click());
        assert.equal(new URL(page.url()).pathname, '/dashboard');
        await page.goto('/masters/year-create');
        await opened(page);
        await leaves(page, () => page.keyboard.press('Alt+KeyX'));
        assert.equal(new URL(page.url()).pathname, '/dashboard');
      } finally {
        page.off('dialog', onDialog);
      }
      assert.deepEqual(dialogs, [], 'Exit asks nothing');
      assert.deepEqual(await yearRows(ctx), before, 'Exit writes no year');
      return {
        observation:
          'Exit (click) and Alt+X left Year Create for the dashboard without a question; YEAR_MAST unchanged',
        expected: { leavesTo: '/dashboard', dialogs: 0 },
      };
    },
  ),
];
