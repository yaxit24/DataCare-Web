import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { C, RECEIPT_BOOK, nextNumber, openForm, voucherNoHolds } from './cashBankSupport.mjs';

/**
 * Cash/Bank keyboard, WP-V1F round 2 (U203, U215; web /txn/receipt and /txn/payment, `?mode=BANK` for the bank menus;
 * desktop TR_CASH). Part of the `cash-bank` feature, run with cashBank.mjs; the other round 2 cases are in cashBankWin2.mjs.
 *
 * The desktop walks one row like this (TEXT_ENTRY_KeyDown, TR_CASH.cs:2222-2326; tItDesc_KeyDown, tbankName_KeyDown,
 * tChqPrintName_KeyDown, :3699-3797):
 *
 *   cash book  Vch No, Vch Date, AcCode, It Desc, Amount, Kasar, then the next row's AcCode
 *   bank book  Vch No, Vch Date, AcCode, It Desc, Bank Name, Chq Ac Name, Chq No, Clearing Dt, Amount, Charges, Kasar, next row
 *
 * Ac Name is never a stop; Employee only after Esc (TR_CASH_KeyDown, :3229-3248); an Amount of zero keeps the cursor in the
 * cell (:2305-2310). The expected paths below are written out from that source, not read back from the screen.
 */

/** The aria-label of the box the cursor is in, "#save" for the Save button. */
const whereIs = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return '';
    if (el.hasAttribute('data-save-mnemonic')) return '#save';
    return el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
  });
/** Wait until the cursor is in the box with this aria-label, and say where it was if it never gets there. */
async function focusIs(page, label) {
  try {
    await page.waitForFunction(
      (want) => {
        const el = document.activeElement;
        if (!el) return false;
        return (
          (el.hasAttribute('data-save-mnemonic') ? '#save' : el.getAttribute('aria-label')) === want
        );
      },
      label,
      { timeout: 8000 },
    );
  } catch (error) {
    throw new Error(`the cursor should be in ${label}, it is in ${await whereIs(page)}`, {
      cause: error,
    });
  }
}
/** Press Enter and expect the cursor in `label`; the path records every stop. */
async function enterTo(page, label, path) {
  await page.keyboard.press('Enter');
  await focusIs(page, label);
  path.push(label);
}
/** Type a party code into the box the cursor is in and wait for it to be offered, as an operator does before Enter. */
async function typeParty(page, label, code) {
  const box = page.getByLabel(label, { exact: true });
  await box.fill(code);
  await box.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
}
/** The box is not a stop: read-only and out of the tab order, as the desktop's Ac Name, Time and Day. */
const notAStop = (page, label) =>
  page.evaluate((name) => {
    const el = document.querySelector(`[aria-label="${name}"]`);
    return el ? { readOnly: el.readOnly, tabIndex: el.tabIndex } : null;
  }, label);

export const win2KeyCases = [
  C(
    'win2.enter-order-cash-one-party',
    'T05',
    'read-only',
    'TEXT_ENTRY_KeyDown column 1 (TR_CASH.cs:2222-2302) and tItDesc_KeyDown (:3757-3797): in a cash book AcCode goes to It Desc, then Amount (:2305-2310), then Kasar (:2312-2326); Ac Name is never a stop; Esc goes to Employee once something is entered (:3229-3248) (U203)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/receipt');
        await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
        const path = ['Voucher No'];
        await enterTo(page, 'Voucher date', path);
        await enterTo(page, 'Party account', path);
        await typeParty(page, 'Party account', PARTIES.local.code);
        // The pick fills the name and takes the cursor to the Remark box, past Party Name.
        await enterTo(page, 'Narration', path);
        await page.keyboard.type('walk one');
        await enterTo(page, 'Amount', path);
        await page.keyboard.type('10');
        await enterTo(page, 'Kasar ₹ (write-off)', path);
        await enterTo(page, '#save', path);
        assert.deepEqual(path, [
          'Voucher No',
          'Voucher date',
          'Party account',
          'Narration',
          'Amount',
          'Kasar ₹ (write-off)',
          '#save',
        ]);
        assert.equal(await page.getByLabel('Narration', { exact: true }).inputValue(), 'WALK ONE');
        // The name, the clock and the weekday take no cursor.
        const partyName = page
          .locator('.field', { has: page.locator('label', { hasText: /^Party Name$/ }) })
          .locator('input');
        assert.equal(await partyName.inputValue(), PARTIES.local.name);
        assert.deepEqual(
          await partyName.evaluate((el) => ({ readOnly: el.readOnly, tabIndex: el.tabIndex })),
          { readOnly: true, tabIndex: -1 },
        );
        for (const label of ['Time', 'Day'])
          assert.deepEqual(await notAStop(page, label), { readOnly: true, tabIndex: -1 });
        await ctx.shot(page, 'cash-one-party-walk-1366x768');
        // Esc with an entry on the screen goes to Employee, the box no Enter walk reaches.
        await page.keyboard.press('Escape');
        await focusIs(page, 'Employee');
        return {
          observation: `Enter walked ${path.join(' > ')}; Esc went to Employee`,
          expected: { path },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.enter-order-bank-one-party',
    'T05',
    'read-only',
    'tItDesc_KeyDown, tbankName_KeyDown and tChqPrintName_KeyDown (TR_CASH.cs:3699-3797): in a BANK book It Desc goes to Bank Name, then Chq Ac Name, then the Chq No cell, Clearing Dt, Amount, Charges and Kasar (:2305-2326) (U203)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/payment?mode=BANK');
        await page.getByLabel('Voucher No', { exact: true }).focus();
        const path = ['Voucher No'];
        await enterTo(page, 'Voucher date', path);
        await enterTo(page, 'Party account', path);
        await typeParty(page, 'Party account', PARTIES.local.code);
        await enterTo(page, 'Narration', path);
        await enterTo(page, 'Bank Name', path);
        await enterTo(page, 'Chq Ac Name', path);
        await enterTo(page, 'Cheque No', path);
        await enterTo(page, 'Clearing date', path);
        await enterTo(page, 'Amount', path);
        await page.keyboard.type('10');
        await enterTo(page, 'Charges', path);
        await enterTo(page, 'Kasar ₹ (write-off)', path);
        await enterTo(page, '#save', path);
        assert.deepEqual(path, [
          'Voucher No',
          'Voucher date',
          'Party account',
          'Narration',
          'Bank Name',
          'Chq Ac Name',
          'Cheque No',
          'Clearing date',
          'Amount',
          'Charges',
          'Kasar ₹ (write-off)',
          '#save',
        ]);
        await ctx.shot(page, 'bank-one-party-walk-1366x768');
        return {
          observation: `Enter walked ${path.join(' > ')}`,
          expected: { path },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.enter-order-cash-grid',
    'T05',
    'read-only',
    'TEXT_ENTRY_KeyDown (TR_CASH.cs:2222-2326): in the grid of a cash book AcCode goes to It Desc, Amount and Kasar, and Kasar of the last row adds the next row at its AcCode; Ac Name is no stop; Esc goes to Employee (:3229-3248) (U203)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/receipt');
        await page.getByRole('checkbox', { name: 'Multi-line' }).check();
        await page.getByLabel('Voucher No', { exact: true }).focus();
        const path = ['Voucher No'];
        await enterTo(page, 'Voucher date', path);
        await enterTo(page, 'Line 1 party', path);
        await typeParty(page, 'Line 1 party', PARTIES.local.code);
        await enterTo(page, 'Line 1 remark', path);
        await page.keyboard.type('grid one');
        await enterTo(page, 'Line 1 amount', path);
        await page.keyboard.type('10');
        await enterTo(page, 'Line 1 kasar', path);
        await enterTo(page, 'Line 2 party', path);
        assert.deepEqual(path, [
          'Voucher No',
          'Voucher date',
          'Line 1 party',
          'Line 1 remark',
          'Line 1 amount',
          'Line 1 kasar',
          'Line 2 party',
        ]);
        assert.equal(
          await page.getByLabel('Line 1 remark', { exact: true }).inputValue(),
          'GRID ONE',
        );
        // The Name cell is read-only and out of the tab order.
        const names = await page
          .locator('table.grid tbody tr:first-child td:nth-child(2) input')
          .evaluate((el) => ({ readOnly: el.readOnly, tabIndex: el.tabIndex }));
        assert.deepEqual(names, { readOnly: true, tabIndex: -1 });
        await ctx.shot(page, 'cash-grid-walk-1366x768');
        await page.keyboard.press('Escape');
        await focusIs(page, 'Employee');
        return {
          observation: `Enter walked ${path.join(' > ')}; Esc went to Employee`,
          expected: { path },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.enter-order-bank-grid',
    'T05',
    'read-only',
    "TEXT_ENTRY_KeyDown, tItDesc_KeyDown, tbankName_KeyDown, tChqPrintName_KeyDown (TR_CASH.cs:2222-2326, :3699-3797): in the grid of a BANK book AcCode goes to It Desc, the Bank Name and Chq Ac Name boxes under the grid, then the row's Chq No, Clearing Dt, Amount, Charges and Kasar, and the next row (U203)",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/payment?mode=BANK');
        await page.getByRole('checkbox', { name: 'Multi-line' }).check();
        await page.getByLabel('Voucher No', { exact: true }).focus();
        const path = ['Voucher No'];
        await enterTo(page, 'Voucher date', path);
        await enterTo(page, 'Line 1 party', path);
        await typeParty(page, 'Line 1 party', PARTIES.local.code);
        await enterTo(page, 'Line 1 remark', path);
        await enterTo(page, 'Row bank name', path);
        await enterTo(page, 'Row chq ac name', path);
        await enterTo(page, 'Line 1 chq no', path);
        await enterTo(page, 'Line 1 clearing date', path);
        await enterTo(page, 'Line 1 amount', path);
        await page.keyboard.type('10');
        await enterTo(page, 'Line 1 charges', path);
        await enterTo(page, 'Line 1 kasar', path);
        await enterTo(page, 'Line 2 party', path);
        assert.deepEqual(path, [
          'Voucher No',
          'Voucher date',
          'Line 1 party',
          'Line 1 remark',
          'Row bank name',
          'Row chq ac name',
          'Line 1 chq no',
          'Line 1 clearing date',
          'Line 1 amount',
          'Line 1 charges',
          'Line 1 kasar',
          'Line 2 party',
        ]);
        await ctx.shot(page, 'bank-grid-walk-1366x768');
        return {
          observation: `Enter walked ${path.join(' > ')}`,
          expected: { path },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.escape-closes-an-empty-form',
    'T05',
    'read-only',
    'TR_CASH_KeyDown (TR_CASH.cs:3229-3248): Esc closes a form with nothing entered and goes to Employee once something is entered (U203)',
    async (ctx) => {
      const touched = await ctx.session();
      await openForm(touched.page, '/txn/receipt');
      await touched.page.getByLabel('Amount', { exact: true }).fill('5');
      await touched.page.getByLabel('Amount', { exact: true }).press('Escape');
      await focusIs(touched.page, 'Employee');
      assert.ok(touched.page.url().endsWith('/txn/receipt'), 'the screen stays');
      const untouched = await ctx.session();
      await openForm(untouched.page, '/txn/receipt');
      await voucherNoHolds(untouched.page, await nextNumber(ctx, RECEIPT_BOOK));
      await untouched.page.keyboard.press('Escape');
      await untouched.page.waitForFunction(() => !location.pathname.endsWith('/txn/receipt'));
      return {
        observation:
          'Esc with an Amount typed went to Employee; Esc on an empty form left the screen',
        expected: 'the desktop Esc rules',
      };
    },
  ),
  C(
    'win2.zero-amount-enter-stays',
    'T05',
    'read-only',
    'TEXT_ENTRY_KeyDown column 5 (TR_CASH.cs:2305-2310): `Val(TEXT_ENTRY.Text) == 0` keeps the cursor in the Amount cell, in one party and in the grid, so a row without an Amount is not walked past (U215)',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/receipt');
        await page.getByLabel('Amount', { exact: true }).focus();
        const stays = async (label, text) => {
          const box = page.getByLabel(label, { exact: true });
          await box.fill(text);
          await box.press('Enter');
          // The next box would have the cursor by now: the walk is synchronous after the key.
          await page.waitForTimeout(250);
          assert.equal(
            await whereIs(page),
            label,
            `Enter on ${JSON.stringify(text)} leaves ${label}`,
          );
        };
        for (const text of ['0', '0.00', '', ' 0 ']) await stays('Amount', text);
        // A real amount goes on to Kasar.
        await page.getByLabel('Amount', { exact: true }).fill('5');
        await page.getByLabel('Amount', { exact: true }).press('Enter');
        await focusIs(page, 'Kasar ₹ (write-off)');

        // The grid's Amount cell keeps the cursor the same way.
        await page.getByRole('checkbox', { name: 'Multi-line' }).check();
        for (const text of ['0', '0.00', '']) await stays('Line 1 amount', text);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('7');
        await page.getByLabel('Line 1 amount', { exact: true }).press('Enter');
        await focusIs(page, 'Line 1 kasar');
        assert.equal(
          requests.filter((r) => ['POST', 'PUT'].includes(r.method) && /receipts/.test(r.path))
            .length,
          0,
          'nothing was sent: the refusal is the cursor staying where the amount is missing',
        );
        return {
          observation:
            'Enter on 0, 0.00, blank and " 0 " kept the cursor in Amount (one party and grid); 5 and 7 went on',
          expected: { stays: ['0', '0.00', '', ' 0 '] },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
];
