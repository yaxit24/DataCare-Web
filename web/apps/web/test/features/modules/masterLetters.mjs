import assert from 'node:assert/strict';

/**
 * B441: the five buttons of a small master answer to their letters (`&Print &Save &Cancel &Delete E&xit`, the forms'
 * resx; MS_AUTO_ITEM.cs:1160-1213) and show them underlined. Print, Save and Delete are seen to be pressed and go no further
 * (their work has its own cases); Cancel and Exit do theirs: a typed box is blank again, and the screen is left.
 */
export const masterLettersCase = (C, { source, open, box }) =>
  C(
    'keyboard.alt-letters',
    'T17',
    'read-only',
    `B441, ${source}: Alt+P, S, D, C and X press the button whose letter is underlined`,
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto('/dashboard');
      await open(page);
      const route = new URL(page.url()).pathname;
      await page.evaluate(() => {
        window.pressedLetters = [];
        document.addEventListener(
          'click',
          (event) => {
            const button = event.target.closest?.('button');
            const letter = button?.querySelector('u')?.textContent;
            if (!letter || !['P', 'S', 'D'].includes(letter)) return;
            window.pressedLetters.push(button.textContent.trim());
            event.stopImmediatePropagation();
            event.preventDefault();
          },
          true,
        );
      });
      const field = box(page);
      await field.fill('QZ');
      for (const letter of ['p', 's', 'd']) await page.keyboard.press(`Alt+${letter}`);
      const pressed = await page.evaluate(() => window.pressedLetters);
      await ctx.shot(page, 'alt-letters');
      await page.keyboard.press('Alt+c');
      for (let i = 0; i < 50 && (await field.inputValue()) === 'QZ'; i++)
        await page.waitForTimeout(100);
      const cleared = (await field.inputValue()) !== 'QZ';
      await page.waitForLoadState('networkidle');
      await page.keyboard.press('Alt+x');
      await page.waitForURL((url) => url.pathname !== route, { timeout: 5000 });
      const observation = `pressed ${pressed.join(', ')}; Cancel cleared the box: ${cleared}; Exit left the screen`;
      const expected =
        'pressed Print, Save, Delete; Cancel cleared the box: true; Exit left the screen';
      assert.equal(observation, expected);
      return { observation, expected };
    },
  );
