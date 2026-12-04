import assert from 'node:assert/strict';

/**
 * B141 on one screen: a code box whose desktop `_KeyDown` handler looks `<KEY> = <typed>` up and opens the help when it
 * finds nothing, with no blank guard, opens that help on a blank Enter, and Esc closes it with the cursor back in the box
 * and nothing filled. Shared by the modules of the screens whose boxes B141 marked `required`; the shared-lookup module
 * runs the same walk over every screen at once.
 *
 * boxes: [route, name of the box, 'label' | 'placeholder'] (placeholder: the picker's own text, e.g. search employees… (F1)).
 */
export function blankEnterHelpCase(C, { boxes, source }) {
  return C(
    'lookup.blank-enter-opens-help',
    'T17',
    'read-only',
    `B141: ${source}; the desktop opens the help on an Enter in the box when the code is not found, blank included, and Esc leaves the cursor in the box`,
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const opened = [];
      for (const [route, name, how] of boxes) {
        await page.goto(route, { waitUntil: 'networkidle' });
        const box =
          how === 'placeholder'
            ? page.getByPlaceholder(name, { exact: true }).first()
            : page.getByLabel(name, { exact: true });
        await box.waitFor({ timeout: 15000 });
        // A new voucher may open with a default code (Wh Sales Employee 001): the operator clears it, as on the desktop.
        await box.fill('');
        await box.focus();
        await page.waitForTimeout(300);
        assert.equal(
          await page.locator('[data-testid="lookup-help"]').count(),
          0,
          `${route} ${name}: taking the focus opens no help`,
        );
        await box.press('Enter');
        const help = page.getByTestId('lookup-help');
        await help.waitFor({ timeout: 8000 });
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached', timeout: 8000 });
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await box.elementHandle(),
          {
            timeout: 8000,
          },
        );
        assert.equal(await box.inputValue(), '', `${route} ${name}: Esc fills nothing`);
        opened.push(`${route} ${name}`);
      }
      return {
        observation: `Enter on a blank code opened the help on ${opened.join(', ')}; Esc kept the cursor in the box`,
        expected: { helpOnBlankEnter: boxes.map(([route, name]) => `${route} ${name}`) },
      };
    },
  );
}
