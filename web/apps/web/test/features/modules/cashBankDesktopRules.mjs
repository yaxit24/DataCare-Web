import assert from 'node:assert/strict';
import { hold } from './holdAnswers.mjs';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';
import {
  BANK_PAYMENT_BOOK,
  C,
  PAYMENT_BOOK,
  RECEIPT_BOOK,
  as,
  enter,
  legs,
  loadReceipt,
  openForm,
  pickParty,
  save,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank form rules of the function ledger (docs/parity/functions/cash-received.md, cash-payment.md, bank-received.md,
 * bank-payment.md): the cheque payee, a kasar-only voucher, Ctrl+D, the amount cells, the number box and the close after a
 * zoomed save. Part of the `cash-bank` feature, run with cashBank.mjs. Every case runs at 1366x768.
 */
const box = (page, name) => page.getByLabel(name, { exact: true });
const small = async (ctx, who) => {
  const session = await ctx.session(who);
  await session.page.setViewportSize({ width: 1366, height: 768 });
  return session;
};
const pickLine = async (page, line, code) => {
  const party = box(page, `Line ${line} party`);
  await party.fill(code);
  await party.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await party.press('Enter');
};
const multi = async (page, path) => {
  await openForm(page, path);
  await page.getByRole('checkbox', { name: 'Multi-line' }).check();
  await page.getByRole('button', { name: '+ Add line', exact: true }).click();
};
const holds = (page, name, value) =>
  page.waitForFunction(
    ([label, wanted]) => document.querySelector(`[aria-label="${label}"]`)?.value === wanted,
    [name, value],
  );
const cashRows = (ctx, book, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,"KASAR_AMT"::float kasar,"CHQ_PRINT_NAME" payee FROM "CASH_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${book}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const desktopRuleCases = [
  C(
    'entry.payee-follows-the-last-row',
    'T03',
    'mutation',
    'TR_CASH.cs:2297-2300: in a BANK PAY book the party of the last grid row always becomes the Chq Ac Name; another row keeps its own (BPY-055)',
    async (ctx) => {
      const { page } = await small(ctx);
      await multi(page, '/txn/payment?mode=BANK');
      await pickLine(page, 2, PARTIES.interState.code);
      await holds(page, 'Row chq ac name', PARTIES.interState.name);
      await pickLine(page, 2, PARTIES.local.code);
      await holds(page, 'Row chq ac name', PARTIES.local.name);
      await box(page, 'Line 2 amount').fill('700');
      // Not the last row: the pick leaves the row's payee alone.
      await pickLine(page, 1, PARTIES.interState.code);
      await box(page, 'Line 1 amount').fill('300');
      await box(page, 'Line 1 amount').press('Tab');
      const response = await save(page, 'Save');
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const rows = await cashRows(ctx, BANK_PAYMENT_BOOK, vchNo);
      assert.deepEqual(
        rows.map((r) => [r.sr, r.ac, r.payee ?? '']),
        [
          [1, PARTIES.interState.code, ''],
          [2, PARTIES.local.code, PARTIES.local.name],
        ],
      );
      // The one-party box takes 50 characters (:1623) and the cheque button is on Alt+H (:1476).
      await openForm(page, '/txn/payment?mode=BANK');
      assert.equal(await box(page, 'Chq Ac Name').getAttribute('maxlength'), '50');
      await loadReceipt(page, vchNo);
      const cheques = page.locator('form').getByRole('button', { name: 'Print Cheques' });
      assert.equal(await cheques.getAttribute('accesskey'), 'h');
      return {
        observation: `voucher ${vchNo}: the last row's payee was renamed with its party, row 1 has none`,
        expected: PARTIES.local.name,
        database: { rows },
        downstream: { cheques: 'ChqPrint reads CHQ_PRINT_NAME' },
      };
    },
  ),
  C(
    'create.kasar-only',
    'T05',
    'mutation',
    'TR_CASH.cs:3014: a row with Kasar and no Amount is saved; Cash_Ledr posts the kasar pair alone (Ac_Ledr.cs:571-574; CRC-067)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openForm(page, '/txn/receipt');
      await pickParty(page, PARTIES.local.code);
      await box(page, 'Kasar ₹ (write-off)').fill('45');
      const response = await save(page, 'Save');
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const ledger = await legs(ctx, RECEIPT_BOOK, vchNo);
      assert.deepEqual(
        ledger.map((r) => [r.code, r.ac, r.dr, r.cr]),
        [
          ['03', PARTIES.local.code, 0, 45],
          ['04', 'KASAR', 45, 0],
        ],
      );
      return {
        observation: `receipt ${vchNo} with Kasar 45 and no Amount: two legs`,
        expected: 'party Cr 45, kasar Dr 45',
        database: { rows: await cashRows(ctx, RECEIPT_BOOK, vchNo) },
        downstream: { ledger },
      };
    },
  ),
  C(
    'grid.ctrl-d-blanks-in-place',
    'T17',
    'mutation',
    'TR_CASH.cs:2104-2126: Ctrl+D asks, empties the row where it stands and says to save; the rows below keep SR_NO (:3034; CRC-048)',
    async (ctx) => {
      const { page } = await small(ctx);
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      await multi(page, '/txn/payment');
      await page.getByRole('button', { name: '+ Add line', exact: true }).click();
      for (const [line, party, amount] of [
        [1, PARTIES.local.code, '101'],
        [2, PARTIES.interState.code, '102'],
        [3, PARTIES.local.code, '103'],
      ]) {
        await pickLine(page, line, party);
        await box(page, `Line ${line} amount`).fill(amount);
      }
      await box(page, 'Line 2 amount').focus();
      await page.keyboard.press('Control+d');
      await holds(page, 'Line 2 amount', '');
      assert.deepEqual(said, [
        'This Row Record will Removed permantley ?',
        'Please Save This Voucher Then Effect....',
      ]);
      assert.equal(await box(page, 'Line 3 party').inputValue(), PARTIES.local.code);
      const response = await save(page, 'Save');
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const rows = await cashRows(ctx, PAYMENT_BOOK, vchNo);
      assert.deepEqual(
        rows.map((r) => [r.sr, r.amt]),
        [
          [1, 101],
          [3, 103],
        ],
      );
      return {
        observation: `payment ${vchNo}: rows 1 and 3 saved, row 2 blanked`,
        expected: said,
        database: { rows },
        downstream: { ledger: await legs(ctx, PAYMENT_BOOK, vchNo) },
      };
    },
  ),
  C(
    'entry.amount-cells-and-number-box',
    'T17',
    'read-only',
    'TR_CASH.cs:1949-1983 amount cells take 10 characters and are redrawn Format(Val, "0.00"); :2838-2843 an unused number is a new entry; :3626-3628 the title shows the hidden number (CRC-007)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await enter(page, {
        path: '/txn/receipt',
        party: PARTIES.local.code,
        amount: 61,
        label: 'Save',
      });
      await openForm(page, '/txn/receipt');
      const amount = box(page, 'Amount');
      await amount.fill('15x');
      await amount.press('Tab');
      await holds(page, 'Amount', '15.00');
      assert.equal(await amount.getAttribute('maxlength'), '10');
      assert.equal(await box(page, 'Narration').getAttribute('maxlength'), '240');
      await loadReceipt(page, vchNo);
      assert.equal(await amount.inputValue(), '61.00');
      await page
        .getByRole('heading', { level: 1 })
        .getByText('Receipt', { exact: true })
        .dblclick();
      const hidden = await box(page, 'Hidden voucher No').inputValue();
      const [row] = await ctx.rows(
        `SELECT "HD_VCH_NO" hd FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      );
      assert.equal(hidden, String(row.hd ?? '').trim());
      // An unused number: the loaded voucher goes, the entry is new and the cursor is in the date.
      await box(page, 'Voucher No').fill('99990');
      await box(page, 'Voucher No').press('Enter');
      await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
      await page.waitForFunction(
        () => document.activeElement?.getAttribute('aria-label') === 'Voucher date',
      );
      assert.equal(await page.locator('.msg.err').count(), 0);
      return {
        observation: `15x became 15.00; voucher ${vchNo} shows hidden number ${hidden}; 99990 started a new entry`,
        expected: 'as the desktop cells and number box',
      };
    },
  ),
  C(
    'edit.zoomed-save-closes',
    'T10',
    'mutation',
    'TR_CASH.cs:3092-3096: a voucher a report opened closes the form after its save, without a print',
    async (ctx) => {
      const { page, requests } = await small(ctx);
      const vchNo = await enter(page, {
        path: '/txn/receipt',
        party: PARTIES.local.code,
        amount: 62,
        label: 'Save',
      });
      await zoomFromLedger(ctx, page, {
        account: PARTIES.local.code,
        book: RECEIPT_BOOK,
        vchNo,
      });
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: '[aria-label="Voucher date"]',
      });
      requests.length = 0;
      const response = await save(page, `Update #${vchNo}`);
      assert.equal(response.status(), 200, await response.text());
      await page.waitForURL(/\/reports\/account-ledger/);
      assert.equal(
        requests.filter((r) => /receipt-voucher/.test(r.url)).length,
        0,
        'no print after a zoomed save',
      );
      return {
        observation: `voucher ${vchNo}: saved from the zoom and back in the ledger`,
        expected: '/reports/account-ledger',
        database: { rows: await cashRows(ctx, RECEIPT_BOOK, vchNo) },
        downstream: { url: page.url() },
      };
    },
  ),
  C(
    'grid.ctrl-d-needs-the-delete-right',
    'T10',
    'refusal',
    'TR_CASH.cs:2106-2112: Ctrl+D on a saved voucher without the delete right says "You Have No Rights....." and keeps the row (CRC-046)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await enter(page, {
        path: '/txn/receipt',
        party: PARTIES.local.code,
        amount: 63,
        label: 'Save',
      });
      // Receipts may be viewed and edited, not deleted.
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Cash / Bank','Cash Received','Y','Y','N','N')`,
        ctx.tenantId,
        USERS.printViewer.user,
      );
      const viewer = await small(ctx, as(USERS.printViewer.user));
      const said = [];
      viewer.page.on('dialog', (dialog) => said.push(dialog.message()));
      await viewer.page.goto(`/txn/receipt?vchNo=${vchNo}&coBook=${RECEIPT_BOOK}`);
      await viewer.page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      await viewer.page.getByRole('checkbox', { name: 'Multi-line' }).check();
      await box(viewer.page, 'Line 1 amount').focus();
      await viewer.page.keyboard.press('Control+d');
      await viewer.page.waitForTimeout(300);
      assert.deepEqual(said, ['You Have No Rights.....']);
      assert.equal(await box(viewer.page, 'Line 1 amount').inputValue(), '63.00');
      await ctx.owner.$executeRawUnsafe(
        `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Cash Received'`,
        ctx.tenantId,
        USERS.printViewer.user,
      );
      return {
        observation: `voucher ${vchNo}: ${said[0]}, the row stays`,
        expected: 'You Have No Rights.....',
        database: { rows: await cashRows(ctx, RECEIPT_BOOK, vchNo) },
      };
    },
  ),
  C(
    'create.number-taken-notice',
    'T05',
    'mutation',
    'TR_CASH.cs:2962-2973: a new voucher that did not get the number shown says which number it got (CRC-109)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openForm(page, '/txn/receipt');
      // The box is blank until the book's next number is read; the case is about a number that was shown.
      await page.waitForFunction(
        () => document.querySelector('input[aria-label="Voucher No"]')?.value,
      );
      const shown = await box(page, 'Voucher No').inputValue();
      const other = await page.context().newPage();
      const taken = await enter(other, {
        path: '/txn/receipt',
        party: PARTIES.local.code,
        amount: 64,
        label: 'Save',
      });
      await other.close();
      assert.equal(taken, shown);
      await pickParty(page, PARTIES.local.code);
      await box(page, 'Amount').fill('65');
      const response = await save(page, 'Save');
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const notice = page.getByText(/Current Voucher No has been changd/);
      await notice.waitFor();
      const text = await notice.innerText();
      assert.ok(text.includes(vchNo), text);
      return {
        observation: text,
        expected: `the number shown, ${shown}, went to another voucher`,
        database: { rows: await cashRows(ctx, RECEIPT_BOOK, vchNo) },
        downstream: { taken },
      };
    },
  ),
  C(
    'create.saved-before-the-number-is-read',
    'T05',
    'mutation',
    'TR_CASH.cs:2674-2683, :2962-2973: the notice names a number that was shown and not given; the web shows none until it is read, so a save before that takes its number without the notice (CRC-109)',
    async (ctx) => {
      const { page } = await small(ctx);
      const number = await hold(page, (url) => url.pathname === '/api/vouchers/neighbour');
      try {
        await openForm(page, '/txn/receipt');
        await number.asked;
        const no = box(page, 'Voucher No');
        assert.equal(await no.inputValue(), '');
        assert.equal(await no.getAttribute('placeholder'), '', 'no number the save may not get');
        await pickParty(page, PARTIES.local.code);
        await box(page, 'Amount').fill('66');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        await page.getByText(`Saved — Voucher #${Number(vchNo)}`).waitFor();
        await number.release();
        assert.equal(await page.getByText(/Current Voucher No has been changd/).count(), 0);
        assert.equal(await no.inputValue(), String(Number(vchNo) + 1).padStart(5, '0'));
        return {
          observation: `receipt ${vchNo} saved before the number was shown; the box then shows the next one`,
          expected: 'the saved number, no notice',
          database: { rows: await cashRows(ctx, RECEIPT_BOOK, vchNo) },
          downstream: { vchNo },
        };
      } finally {
        await number.stop();
      }
    },
  ),
];
