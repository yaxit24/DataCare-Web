import assert from 'node:assert/strict';
import { answerAddress } from './wholesaleSaleC8.mjs';
import { isoOfBox } from './dateBox.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { pick, value } from '../fixtures/pickers.mjs';

/**
 * Feature: Transaction → Wh Sales, the Party box and the date a new bill opens with (WP-T4F, U221, B129). The cases
 * live apart from wholesaleSale.mjs, which only hands over its case builder and its opener.
 *
 * Desktop authority: `tAcCode_KeyDown` (TR_WH_SALE.cs:14559) looks the party up and, when it is found and is not the
 * walk-in account, sends the cursor to the grid: `MSG.Row = 1`, the first cell, TagNo (:14687-14703). The walk-in goes
 * to the name box (`tAcName.Focus()`, :14683-14686), whose Enter (`tAcName_KeyDown`, :15802-15833) goes to the same
 * grid cell. The web went to Party Name after every party, a box with no Enter handler: a dead end. Which account is
 * the walk-in comes from the lookup (`isWalkIn`), so a typed code and a code taken from the list behave alike.
 * The new bill's date is the desktop's `MsSysDate` (CLEAR_DATA, :12004-12009; MS_OPNCOMP.cs:1366): the day on the
 * operator's PC, which is the browser (the harness runs it in the business zone, testing.md §4a).
 */

/** The name a counter bill is saved with, which is not the party master's. */
const STORED_NAME = 'Counter Bill Customer';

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

/**
 * A fast keyer: the code and Enter in one go, while the type-ahead's answer is still on its way. Every lookup of
 * accounts is held back for a moment, so the list has not opened when Enter lands (the desktop looks the code up on
 * Enter, not on the list), and the held answers are let through afterwards.
 */
async function typeAndEnter(page, label, code, afterwards) {
  const input = page.getByLabel(label, { exact: true });
  await page.route('**/lookup/accounts**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  try {
    await input.fill(code);
    await input.press('Enter');
    const listOpen = await input.locator('xpath=..').getByText(code, { exact: true }).count();
    assert.equal(listOpen, 0, 'the list had not opened when Enter was pressed');
    return await afterwards();
  } finally {
    await page.unroute('**/lookup/accounts**');
  }
}

export const partyCases = ({ C, open: openScreen, seedTag, sell, voucherOf, load, header }) => {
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
      'keyboard.party-typed-code-enter-before-the-list-opens',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:14559, :14687-14703 tAcCode_KeyDown looks the typed code up on Enter and sends the cursor to the grid, TagNo of row 1; a keyer who presses Enter before the type-ahead list has opened gets the same (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        const focused = await typeAndEnter(page, 'Party', PARTIES.local.code, async () => {
          await value(page, 'Party name', PARTIES.local.name);
          return focusedControl(page, 'TagNo Issue line 1');
        });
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
        await answerAddress(page, 'No');
        const atTag = await focusedControl(page, 'TagNo Issue line 1');
        return {
          observation: `Party Enter focused ${atName}; Party Name Enter focused ${atTag}`,
          expected: { afterParty: 'Party name', afterName: 'TagNo Issue line 1' },
        };
      },
    ),
    C(
      'keyboard.walk-in-typed-code-enter-goes-to-name',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:14683-14686 the walk-in party goes to Party Name whether its code is taken from the list or typed and entered at once (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        const focused = await typeAndEnter(page, 'Party', 'WALKIN', () =>
          focusedControl(page, 'wholesale-sale-party-name'),
        );
        return { observation: `focused ${focused}`, expected: { focus: 'Party name' } };
      },
    ),
    C(
      'keyboard.party-name-enter-goes-to-issue-line-1',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:15802-15833 tAcName_KeyDown: Enter in Party Name goes to the grid, MSG.Row = 1, TagNo after "Creat New Addres ?" is answered No (U221)',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'Party', PARTIES.local.code);
        await focusedControl(page, 'TagNo Issue line 1');
        // Back in the name box (the desktop's cursor never rests there for a named party; a click puts it there).
        const name = page.getByLabel('Party name', { exact: true });
        await name.click();
        assert.equal(
          await name.isEditable(),
          false,
          'only the walk-in name is typed (:15740-15752)',
        );
        await name.press('Enter');
        await answerAddress(page, 'No');
        const focused = await focusedControl(page, 'TagNo Issue line 1');
        return { observation: `focused ${focused}`, expected: { focus: 'TagNo Issue line 1' } };
      },
    ),
    C(
      'party.reopened-bill-keeps-its-stored-name',
      'T08',
      'mutation',
      'TR_WH_SALE.cs:14618-14623 tAcCode_KeyDown refills the party name and mobile only when the code differs from OldAcCode, which loading a voucher sets (:12200): Enter on Party of a reopened bill keeps the name it was saved with (U221)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const response = await sell(page, {
          tag: t.tag,
          // Only the walk-in's name can be typed (tAcName_GotFocus, TR_WH_SALE.cs:15740-15752, WHS-029).
          party: 'WALKIN',
          cutFine: t.fine,
          cash: 59540,
          // The bill names its customer differently from the master (a counter bill's typed name).
          before: async () => page.getByLabel('Party name', { exact: true }).fill(STORED_NAME),
        });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = await voucherOf(response);
        await load(page, vchNo);
        await value(page, 'Party name', STORED_NAME);
        const party = page.getByLabel('Party', { exact: true });
        await party.click();
        await party.press('Enter');
        await focusedControl(page, 'wholesale-sale-party-name');
        // The code is resolved on Enter: give an overwrite the time it would take, then read the name once.
        await page.waitForTimeout(800);
        const kept = await page.getByLabel('Party name', { exact: true }).inputValue();
        assert.equal(kept, STORED_NAME, 'the stored name survives Enter on Party');
        const head = await header(ctx, vchNo);
        assert.equal(head.AC_NAME, STORED_NAME);
        return {
          observation: `voucher ${vchNo} reopened, Enter on Party: name ${kept}`,
          expected: { name: STORED_NAME },
          database: { head },
          downstream: { name: head.AC_NAME },
        };
      },
    ),
    C(
      'defaults.new-bill-is-dated-the-shop-day',
      'T01',
      'read-only',
      'TR_WH_SALE.cs:12004-12009 CLEAR_DATA sets the date to MsSysDate (= Now, MS_OPNCOMP.cs:1366): a new bill, and the form after New, open dated the shop day (B129)',
      async (ctx) => {
        const { page } = await open(ctx);
        const date = page.getByLabel('Date', { exact: true });
        const today = businessToday();
        assert.equal(isoOfBox(await date.inputValue()), today);
        // New clears the form back to the same default.
        await date.fill(`${Number(today.slice(0, 4)) - 1}-04-02`);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        for (let i = 0; i < 40 && isoOfBox(await date.inputValue()) !== today; i++)
          await page.waitForTimeout(100);
        assert.equal(isoOfBox(await date.inputValue()), today);
        return { observation: `opened on ${today}`, expected: { date: today } };
      },
    ),
  ];
};
