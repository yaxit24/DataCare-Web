import assert from 'node:assert/strict';
import { C, onData } from './stockReportCases.mjs';
import { FIELD, ROUTE, ready } from './stockReportScreen.mjs';

/**
 * Stock Report cases of work package WP-R1: where the cursor stands when the screen opens (U129). The other open-time
 * cases are in stockReportEntryCases.mjs.
 */
export const focusCases = [
  C(
    'entry.initial-focus',
    'T01',
    'read-only',
    'RP_STOCK.cs:3717 {{CurActCtrl = (Control)(object)mFromDt;}} at the end of RP_STOCK_Load and :4262 RP_STOCK_Activated {{CurActCtrl.Focus();}}: the screen opens with the cursor in From, so the first keys typed are the From date (U129)',
    async (ctx) =>
      onData(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto(ROUTE);
        await ready(page);
        assert.equal(
          await page.evaluate(() => document.activeElement?.id),
          'sr-from',
          'the cursor is in From as soon as the screen is ready',
        );
        // Typing needs no click first: the digits land in the From box (the mask completes them).
        await page.keyboard.type('01042026');
        assert.equal(await page.locator(FIELD.from).inputValue(), '01/04/2026');
        await page.setViewportSize({ width: 1280, height: 720 });
        return {
          observation: 'the screen opens focused on From and keystrokes go straight into it',
          expected: { focus: 'sr-from', typed: '01/04/2026' },
        };
      }),
  ),
];
