import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * Feature: Transaction → Wh Sales, the keyboard from the Party box (WP-T4F, U221). The cases live apart from
 * wholesaleSale.mjs, which only hands over its helpers (case builder, open, pick, value).
 *
 * Desktop authority: `tAcCode_KeyDown` (TR_WH_SALE.cs:14559) looks the party up and, when it is found and is not the
 * walk-in account `00045`, sends the cursor to the grid: `MSG.Row = 1`, the first cell, TagNo (:14687-14703). The
 * walk-in goes to the name box (`tAcName.Focus()`, :14683-14686), whose Enter (`tAcName_KeyDown`, :15802-15833) goes to
 * the same grid cell. The web went to Party Name after every party, a box with no Enter handler: a dead end.
 */

/**
 * Wait for the cursor to rest on the control named `expected` (its aria-label, else its id) and return that name; a
 * cursor that rests elsewhere fails with where it is.
 */
async function focusedControl(page, expected) {
  const now = () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ||
        document.activeElement?.id ||
        '(none)',
    );
  let focused = await now();
  for (let i = 0; i < 40 && focused !== expected; i++) {
    await page.waitForTimeout(100);
    focused = await now();
  }
  assert.equal(focused, expected, `the cursor is in ${focused}, expected ${expected}`);
  return focused;
}

export const partyCases = ({ C, open: openScreen, pick, value }) => {
  /** The screen at 1366x768, the size every Lite screen must work at (plan §1). */
  const open = async (ctx) => {
    const opened = await openScreen(ctx);
    await opened.page.setViewportSize({ width: 1366, height: 768 });
    return opened;
  };
  return [
    C(
      'keyboard.party-enter-goes-to-issue-line-1',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:14683-14703 tAcCode_KeyDown: a found party that is not the walk-in 00045 sends the cursor to the grid, MSG.Row = 1, the first cell (TagNo): Enter on Party never lands on Party Name (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'Party', PARTIES.local.code);
        // The pick ran: the party's name is on the form (TR_WH_SALE.cs:14621-14623) ...
        await value(page, 'Party name', PARTIES.local.name);
        // ... and the cursor is in the TagNo cell of issue line 1, not in the name box.
        const focused = await focusedControl(page, 'TagNo Issue line 1');
        return { observation: `focused ${focused}`, expected: { focus: 'TagNo Issue line 1' } };
      },
    ),
    C(
      'keyboard.walk-in-party-enter-goes-to-name',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:14683-14686 the walk-in party (00045; WALKIN in a provisioned company) goes to Party Name (tAcName.Focus); its Enter (:15802-15833) goes on to the grid, MSG.Row = 1, TagNo (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'Party', 'WALKIN');
        const atName = await focusedControl(page, 'wholesale-sale-party-name');
        const name = page.getByLabel('Party name', { exact: true });
        await name.fill('Counter customer');
        await name.press('Enter');
        const atTag = await focusedControl(page, 'TagNo Issue line 1');
        return {
          observation: `Party Enter focused ${atName}; Party Name Enter focused ${atTag}`,
          expected: { afterParty: 'Party name', afterName: 'TagNo Issue line 1' },
        };
      },
    ),
    C(
      'keyboard.party-name-enter-goes-to-issue-line-1',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:15802-15833 tAcName_KeyDown: Enter in Party Name goes to the grid, MSG.Row = 1, TagNo (after "Creat New Addres ?" is answered No); the web has no address panel to open, so it goes straight on (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'Party', PARTIES.local.code);
        await focusedControl(page, 'TagNo Issue line 1');
        // Back in the name box (the desktop's cursor never rests there for a named party; a click puts it there).
        const name = page.getByLabel('Party name', { exact: true });
        await name.click();
        await name.press('Enter');
        const focused = await focusedControl(page, 'TagNo Issue line 1');
        return { observation: `focused ${focused}`, expected: { focus: 'TagNo Issue line 1' } };
      },
    ),
  ];
};
