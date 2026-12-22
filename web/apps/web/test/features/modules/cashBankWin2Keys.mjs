import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { isoOfBox } from './dateBox.mjs';
import {
  C,
  BANK_RECEIPT_BOOK,
  RECEIPT_BOOK,
  nextNumber,
  openForm,
  save,
  voucherNoHolds,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank keyboard, WP-V1F round 2 (U203, U215) and WP-V2H (U241; web /txn/receipt and /txn/payment, `?mode=BANK` for the
 * bank menus; desktop TR_CASH). Part of the `cash-bank` feature, run with cashBank.mjs; the other round 2 cases are in
 * cashBankWin2.mjs.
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
/** The first day of the company's newest year: a day inside the year that is not today. */
const yearOpening = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0].op;
/** A day inside the working year, `days` on from `iso`. */
const shifted = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** Wait until the box with this aria-label holds a value. */
const boxHolds = (page, label, value) =>
  page.waitForFunction(
    // A date box shows dd/mm/yyyy (DesktopDateInput); the cases name the ISO day.
    ([name, wanted]) =>
      document.querySelector(`[aria-label="${name}"]`)?.value ===
      wanted.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1'),
    [label, value],
  );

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
  C(
    'win2.bank-clearing-date-default-and-follow',
    'T05',
    'mutation',
    "U241: CommPassAdd fills a new row's Clearing Dt with the voucher date (TR_CASH.cs:1861-1868, run by MSG_CLEAR :1811 at open and after every save) and mVchDate_KeyDown fills it again when the date of a new voucher is entered (:3503-3509), so the box a bank book opens with shows the date the save would store and follows a change of the voucher date until another is typed over it; PAN is no tab stop; the desktop walk (tItDesc_KeyDown, tbankName_KeyDown, tChqPrintName_KeyDown :3699-3797) stores the cheque details it shows",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        const today = businessToday(); // the browser runs in the business zone (harness.mjs)
        const opening = await yearOpening(ctx);
        assert.notEqual(opening, today, 'the test dates differ');
        await openForm(page, '/txn/receipt?mode=BANK');
        // The box a bank book opens with shows the voucher date, not an empty box the save fills invisibly.
        await boxHolds(page, 'Clearing date', today);
        // An untouched box follows a change of the voucher date, once and again.
        await page.getByLabel('Voucher date', { exact: true }).fill(opening);
        await boxHolds(page, 'Clearing date', opening);
        const later = shifted(opening, 40);
        await page.getByLabel('Voucher date', { exact: true }).fill(later);
        await boxHolds(page, 'Clearing date', later);
        // A typed date is the operator's: another change of the voucher date leaves it.
        await page.getByLabel('Clearing date', { exact: true }).fill(opening);
        await page.getByLabel('Voucher date', { exact: true }).fill(shifted(opening, 41));
        await page.waitForTimeout(250);
        assert.equal(
          isoOfBox(await page.getByLabel('Clearing date', { exact: true }).inputValue()),
          opening,
          'a typed Clearing date keeps the operator’s date',
        );
        // PAN has no counterpart on the desktop (the desktop refuses the save over the cash limit): no tab stop.
        assert.deepEqual(await notAStop(page, 'PAN'), { readOnly: false, tabIndex: -1 });

        // The desktop walk: a fresh form, the voucher date typed first, then AcCode, It Desc, Bank Name, Chq Ac Name,
        // Chq No, Clearing Dt, Amount, Charges, Kasar — Enter only, as `08122026`, party, remark, HDFC, payee, 123456,
        // Enter, 2000, 15, 5 do on the desktop.
        await openForm(page, '/txn/receipt?mode=BANK');
        const path = [];
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await enterTo(page, 'Voucher date', path);
        await page.getByLabel('Voucher date', { exact: true }).fill(opening);
        await enterTo(page, 'Party account', path);
        await typeParty(page, 'Party account', PARTIES.local.code);
        await enterTo(page, 'Narration', path);
        await page.keyboard.type('e2e remark');
        await enterTo(page, 'Bank Name', path);
        await page.keyboard.type('HDFC');
        await enterTo(page, 'Chq Ac Name', path);
        await page.keyboard.type('e2e payee');
        await enterTo(page, 'Cheque No', path);
        await page.keyboard.type('123456');
        // Enter leaves the cursor in Clearing Date, which shows the voucher date the walk typed.
        await enterTo(page, 'Clearing date', path);
        assert.equal(
          isoOfBox(await page.getByLabel('Clearing date', { exact: true }).inputValue()),
          opening,
        );
        await enterTo(page, 'Amount', path);
        await page.keyboard.type('2000');
        await enterTo(page, 'Charges', path);
        await page.keyboard.type('15');
        await enterTo(page, 'Kasar ₹ (write-off)', path);
        await page.keyboard.type('5');
        await enterTo(page, '#save', path);
        assert.deepEqual(path, [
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
        await ctx.shot(page, 'bank-walk-clearing-1366x768');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "AC_CODE" ac,"REC_AMT"::float amt,"BANK_CHARGES"::float chg,"KASAR_AMT"::float kasar,
                  "CHQ_NO" chq,"CHQ_PRINT_NAME" cpn,"BANK_NAME" bank,"IT_DESC" remark,left("CLR_DATE"::text,10) clr
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, {
          ac: PARTIES.local.code,
          amt: 2000,
          chg: 15,
          kasar: 5,
          chq: '123456',
          cpn: 'E2E PAYEE',
          bank: 'HDFC',
          remark: 'E2E REMARK',
          clr: opening,
        });
        // The save cleared the screen (CLEAR_DATA): the date is today and so is the Clearing Dt a new row carries.
        await voucherNoHolds(page, await nextNumber(ctx, BANK_RECEIPT_BOOK));
        assert.equal(
          isoOfBox(await page.getByLabel('Voucher date', { exact: true }).inputValue()),
          today,
        );
        await boxHolds(page, 'Clearing date', today);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px at 1366x768`);
        return {
          observation: `walk saved ${vchNo}: bank HDFC, payee E2E PAYEE, cheque 123456, charges 15, kasar 5, clearing ${opening}; the box followed ${today} -> ${opening} -> ${later} until typed, then kept ${opening}; after the save it showed ${today} again`,
          expected:
            'Clearing Date holds the voucher date until typed over; the walk stores the cheque details it shows',
          database: { row },
          downstream: { path },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.bank-grid-clearing-date-follows-the-voucher-date',
    'T05',
    'mutation',
    "U241: in the bank grid every row's Clearing Dt holds the voucher date (CommPassAdd, TR_CASH.cs:1861-1868; mVchDate_KeyDown :3503-3509) until another date is typed over it, and the save stores each cell as it stands, an untouched one as the voucher date (:3022-3029): a back-dated grid voucher keeps the voucher date as CLR_DATE, not the day the screen was opened",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        const today = businessToday();
        const opening = await yearOpening(ctx);
        assert.notEqual(opening, today, 'the test dates differ');
        await openForm(page, '/txn/receipt?mode=BANK');
        await page.getByRole('checkbox', { name: 'Multi-line' }).check();
        // The blank row a bank book opens with already holds the voucher date.
        await boxHolds(page, 'Line 1 clearing date', today);
        // The date typed first moves it, as the desktop's date Enter does for the row.
        const dated = shifted(opening, 3);
        await page.getByLabel('Voucher date', { exact: true }).fill(dated);
        await boxHolds(page, 'Line 1 clearing date', dated);
        const fillLine = async (n, party, amount) => {
          const box = page.getByLabel(`Line ${n} party`, { exact: true });
          await box.fill(party);
          await box.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
          await box.press('Enter');
          await page.getByLabel(`Line ${n} amount`, { exact: true }).fill(amount);
        };
        await fillLine(1, PARTIES.local.code, '300');
        // An appended row takes the voucher date of its moment.
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        await boxHolds(page, 'Line 2 clearing date', dated);
        await fillLine(2, PARTIES.interState.code, '400');
        // A date typed over row 2 stays when the voucher date changes again; the untouched row 1 follows.
        const typed = shifted(opening, 9);
        await page.getByLabel('Line 2 clearing date', { exact: true }).fill(typed);
        const voucherDate = shifted(opening, 20);
        await page.getByLabel('Voucher date', { exact: true }).fill(voucherDate);
        await boxHolds(page, 'Line 1 clearing date', voucherDate);
        await page.waitForTimeout(250);
        assert.equal(
          isoOfBox(await page.getByLabel('Line 2 clearing date', { exact: true }).inputValue()),
          typed,
          'the typed date of row 2 stays',
        );
        await ctx.shot(page, 'bank-grid-clearing-1366x768');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,left("VCH_DATE"::text,10) vd,left("CLR_DATE"::text,10) clr
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(rows, [
          { sr: 1, ac: PARTIES.local.code, amt: 300, vd: voucherDate, clr: voucherDate },
          { sr: 2, ac: PARTIES.interState.code, amt: 400, vd: voucherDate, clr: typed },
        ]);
        // The cleared grid is one blank row that holds today again, while × empties its row.
        await voucherNoHolds(page, await nextNumber(ctx, BANK_RECEIPT_BOOK));
        await boxHolds(page, 'Line 1 clearing date', today);
        await page.getByLabel('Voucher date', { exact: true }).fill(dated);
        await boxHolds(page, 'Line 1 clearing date', dated);
        await page
          .locator('table.grid tbody tr')
          .first()
          .getByRole('button', { name: 'Blank line 1', exact: true })
          .click();
        // Ctrl+D and × empty every cell of the row, the Clearing Dt too (TR_CASH.cs:2116-2121).
        await boxHolds(page, 'Line 1 clearing date', '__/__/____');
        return {
          observation: `grid voucher ${vchNo} saved on ${voucherDate}: row 1 untouched stored ${voucherDate}, row 2 typed stored ${typed}; the blank row held ${today} after the save, followed ${dated}, and × left the row empty`,
          expected:
            'an untouched Clearing Dt is the voucher date, on screen and as stored; a typed one stays',
          database: { rows },
          downstream: { today },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.bank-clearing-date-typed-box',
    'T17',
    'read-only',
    'U08: the Clearing Dt cell is a masked date typed as 00/00/0000 with SetDate on Enter (DC_Main.cs:1561-1683), not the native date picker; Enter in it goes on to Amount (TEXT_ENTRY_KeyDown, TR_CASH.cs:2305-2326); an impossible date is refused with the desktop text and the box stays; at 1366x768, in the one-party and the grid layouts',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const native = () => page.locator('main.content input[type="date"]').count();
      await openForm(page, '/txn/receipt?mode=BANK');
      const single = page.getByLabel('Clearing date', { exact: true });
      await single.waitFor();
      assert.equal(await single.getAttribute('type'), null, 'not a native date picker');
      assert.equal(await native(), 0);
      await single.fill('');
      await single.pressSequentially('3102');
      await single.press('Enter');
      await page.getByRole('alertdialog', { name: 'Date Not Valid...' }).waitFor();
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      await single.fill('');
      await single.pressSequentially('0401');
      await single.press('Enter');
      await focusIs(page, 'Amount');
      assert.match(await single.inputValue(), /^04\/01\/\d{4}$/);
      const typed = await single.inputValue();
      await page.getByRole('checkbox', { name: 'Multi-line' }).check();
      const grid = page.getByLabel('Line 1 clearing date', { exact: true });
      await grid.waitFor();
      assert.equal(
        await grid.getAttribute('type'),
        null,
        'the grid cell is not a native picker either',
      );
      assert.equal(await native(), 0);
      await grid.fill('');
      await grid.pressSequentially('0502');
      await grid.press('Enter');
      await focusIs(page, 'Line 1 amount');
      assert.match(await grid.inputValue(), /^05\/02\/\d{4}$/);
      return {
        observation: `one-party box typed ${typed} then Amount; grid cell typed ${await grid.inputValue()} then Line 1 amount; 31/02 refused with "Date Not Valid..."; no native date picker`,
        expected: 'typed dd/mm/yyyy boxes with SetDate on Enter, then Amount',
      };
    },
  ),
];
