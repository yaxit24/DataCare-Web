import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import {
  BANK_PAYMENT_BOOK,
  BANK_RECEIPT_BOOK,
  C,
  PAYMENT_BOOK,
  RECEIPT_BOOK,
  enter,
  loadReceipt,
  nextNumber,
  openForm,
  pickParty,
  save,
  voucherNoHolds,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank, WP-V1F round 2: what the Win(2) desktop-vs-web comparison of 1 Dec found on the four Cash/Bank menus (web
 * /txn/receipt and /txn/payment, `?mode=BANK` for the bank menus; desktop TR_CASH). Part of the `cash-bank` feature, run with
 * cashBank.mjs; apart from it so that module, over the size limit, does not grow. The keyboard cases are in
 * cashBankWin2Keys.mjs.
 *
 *   U211 / B204  TR_CASH_KeyPress (TR_CASH.cs:2862-2875) upper-cases every key typed on the form and swallows the apostrophe; Save
 *                copies the Remark, Chq Ac Name and Bank Name cells into CASH_DATA (:3040-3047), and the legs, day book and
 *                remarks copy the Remark (Ac_Ledr.cs:565-610, Ac_Rojmel.cs:179-219, Ac_Tax.cs:684-686)
 *   U202         CLEAR_DATA (:2698-2727): the closing balance of the book's slot 1 account, "1000.00 : Dr Balance"
 *   U204         mTime / mDay (:1282-1283, :2624-2625, :2762-2763, :3048): Save writes the clock the header shows
 *   U213         BtnDelete_Click (:3207-3225): the question, then "Delete Success."
 *   U214         BtnFirst / BtnLast (:3516-3550): the `<` and `>` buttons, "Last Record..."
 *   U218         CLEAR_DATA after an update, as after a new save (:3092-3103)
 */

/** Wait until a labelled box holds a value: a pick or a typed key reaches the box a moment after it is made. */
const boxHolds = (page, label, value) =>
  page.waitForFunction(
    // A date box shows dd/mm/yyyy (DesktopDateInput); the cases name the ISO day.
    ([name, wanted]) =>
      document.querySelector(`[aria-label="${name}"]`)?.value ===
      wanted.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1'),
    [label, value],
  );
/** The book balance label's text. */
const labelText = (page) =>
  page.locator('[data-testid="book-balance"]').first().textContent({ timeout: 10_000 });
/** The figure of a label as Dr-positive money: "1000.00 : Dr Balance" is 1000, "250.00 : Cr Balance" -250, ": Balance" 0. */
const drOf = (text) => {
  if (text === ': Balance') return 0;
  const m = /^(\d+\.\d{2}) : (Dr|Cr) Balance$/.exec(text ?? '');
  assert.ok(
    m,
    `the book balance label reads "<0.00> : Dr|Cr Balance" or ": Balance", not ${JSON.stringify(text)}`,
  );
  return (m[2] === 'Dr' ? 1 : -1) * Number(m[1]);
};
/** Wait until the label reads something other than `was`: the refresh after a save. */
const labelChangedFrom = (page, was) =>
  page.waitForFunction(
    (before) =>
      (document.querySelector('[data-testid="book-balance"]')?.textContent ?? before) !== before,
    was,
  );
const clockOf = (page) => page.getByLabel('Time', { exact: true }).inputValue();
const clockShown = (page) =>
  page.waitForFunction(() =>
    /^\d{2}:\d{2}:\d{2}$/.test(document.querySelector('[aria-label="Time"]')?.value ?? ''),
  );
const weekdayOfIso = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const yearOpening = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0].op;
const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** What a voucher holds as text, per table: CASH_DATA by row, the legs by key, the day book and the remarks. */
const textsOf = async (ctx, book, vchNo) => ({
  cash: await ctx.rows(
    `SELECT "SR_NO"::int sr,coalesce("IT_DESC",'') remark,coalesce("CHQ_PRINT_NAME",'') payee,coalesce("BANK_NAME",'') bank
       FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
    book,
    vchNo,
  ),
  legs: (
    await ctx.rows(
      `SELECT trim(substring("LEDR_KEY" from 22)) k,coalesce("IT_DESC",'') d FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      book,
      vchNo,
    )
  ).map((r) => [r.k, r.d]),
  dayBook: (
    await ctx.rows(
      `SELECT coalesce("IT_DESC",'') d FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      book,
      vchNo,
    )
  ).map((r) => r.d),
  remarks: await ctx.rows(
    `SELECT "SR_NO"::int sr,coalesce("VCH_REMARK",'') remark FROM "REMARK_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
    book,
    vchNo,
  ),
});

export const win2Cases = [
  C(
    'win2.typed-text-and-bank-names',
    'T02',
    'mutation',
    "TR_CASH_KeyPress (TR_CASH.cs:2862-2875) upper-cases every key typed on the form and drops the apostrophe: the Remark, Chq Ac Name and Bank Name boxes of one party and of a grid hold c3 ramesh's rct as C3 RAMESHS RCT, and the saved CASH_DATA, ledger legs, day book and REMARK_DATA hold the same (U211); a Bank Payment / Bank Received in BANK mode saves the Chq Ac Name and the Bank Name (B204, :2629-2642, :3040-3047)",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        // Bank Payment in BANK mode: the pick names the payee, the operator keys the rest in lower case with an apostrophe.
        await openForm(page, '/txn/payment?mode=BANK');
        assert.equal(await page.getByLabel('Mode', { exact: true }).inputValue(), 'bank');
        const payFirst = await nextNumber(ctx, BANK_PAYMENT_BOOK);
        await pickParty(page, PARTIES.local.code);
        await boxHolds(page, 'Row chq ac name', PARTIES.local.name);
        await page.getByLabel('Line 1 remark', { exact: true }).fill("c3 ramesh's rct");
        await boxHolds(page, 'Line 1 remark', 'C3 RAMESHS RCT');
        await page.getByLabel('Row bank name', { exact: true }).fill('hdfc');
        await boxHolds(page, 'Row bank name', 'HDFC');
        // Typing key by key drops the apostrophe as it is typed.
        const payee = page.getByLabel('Row chq ac name', { exact: true });
        await payee.fill('');
        await payee.pressSequentially("c3 suresh's");
        await boxHolds(page, 'Row chq ac name', 'C3 SURESHS');
        await page.getByLabel('Line 1 chq no', { exact: true }).fill('900100');
        await page.getByLabel('Line 1 amount', { exact: true }).fill('900');
        await page.getByLabel('Line 1 kasar', { exact: true }).fill('20');
        await ctx.shot(page, 'bank-payment-typed-1366x768');
        const paid = await save(page, 'Save');
        assert.equal(paid.status(), 201, await paid.text());
        assert.equal(String((await paid.json()).vchNo).padStart(5, '0'), payFirst);
        const pay = await textsOf(ctx, BANK_PAYMENT_BOOK, payFirst);
        assert.deepEqual(pay.cash, [
          { sr: 1, remark: 'C3 RAMESHS RCT', payee: 'C3 SURESHS', bank: 'HDFC' },
        ]);
        // 107 party Dr and 108 bank Cr carry the remark, the kasar pair 109 and 110 none (Bank_Ledr, Ac_Ledr.cs:607-609).
        assert.deepEqual(pay.legs, [
          ['107', 'C3 RAMESHS RCT'],
          ['108', 'C3 RAMESHS RCT'],
          ['109', ''],
          ['110', ''],
        ]);
        assert.ok(pay.dayBook.length > 0 && pay.dayBook.every((d) => d === 'C3 RAMESHS RCT'));
        assert.deepEqual(pay.remarks, [{ sr: 1, remark: 'C3 RAMESHS RCT' }]);

        // Bank Received in BANK mode: the Bank Name and the Chq Ac Name are saved, with their case held.
        await openForm(page, '/txn/receipt?mode=BANK');
        const recFirst = await nextNumber(ctx, BANK_RECEIPT_BOOK);
        await pickParty(page, PARTIES.interState.code);
        await page.getByLabel('Line 1 remark', { exact: true }).fill('c3 br one');
        await page.getByLabel('Row bank name', { exact: true }).fill('hdfc');
        await page.getByLabel('Row chq ac name', { exact: true }).fill('c3 ramesh');
        await boxHolds(page, 'Row chq ac name', 'C3 RAMESH');
        await page.getByLabel('Line 1 amount', { exact: true }).fill('2000');
        const received = await save(page, 'Save');
        assert.equal(received.status(), 201, await received.text());
        const rec = await textsOf(ctx, BANK_RECEIPT_BOOK, recFirst);
        assert.deepEqual(rec.cash, [
          { sr: 1, remark: 'C3 BR ONE', payee: 'C3 RAMESH', bank: 'HDFC' },
        ]);

        // A grid in Cash Received (the Win(2) scenario): each row's remark is typed into its own cell.
        await openForm(page, '/txn/receipt');
        const gridFirst = await nextNumber(ctx, RECEIPT_BOOK);
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        const fillLine = async (n, party, remark, amount, kasar) => {
          const box = page.getByLabel(`Line ${n} party`, { exact: true });
          await box.fill(party);
          await box.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
          await box.press('Enter');
          await page.getByLabel(`Line ${n} remark`, { exact: true }).fill(remark);
          await page.getByLabel(`Line ${n} amount`, { exact: true }).fill(amount);
          if (kasar) await page.getByLabel(`Line ${n} kasar`, { exact: true }).fill(kasar);
        };
        await fillLine(1, PARTIES.local.code, "c3 ramesh's rct two a", '1500', '50');
        await fillLine(2, PARTIES.interState.code, 'c3 suresh rct two b', '700');
        await boxHolds(page, 'Line 1 remark', 'C3 RAMESHS RCT TWO A');
        await boxHolds(page, 'Line 2 remark', 'C3 SURESH RCT TWO B');
        const grid = await save(page, 'Save');
        assert.equal(grid.status(), 201, await grid.text());
        const many = await textsOf(ctx, RECEIPT_BOOK, gridFirst);
        assert.deepEqual(many.cash, [
          { sr: 1, remark: 'C3 RAMESHS RCT TWO A', payee: '', bank: '' },
          { sr: 2, remark: 'C3 SURESH RCT TWO B', payee: '', bank: '' },
        ]);
        assert.deepEqual(many.legs, [
          ['101', 'C3 RAMESHS RCT TWO A'],
          ['102', 'C3 RAMESHS RCT TWO A'],
          ['103', ''],
          ['104', ''],
          ['201', 'C3 SURESH RCT TWO B'],
          ['202', 'C3 SURESH RCT TWO B'],
        ]);
        assert.deepEqual(many.remarks, [
          { sr: 1, remark: 'C3 RAMESHS RCT TWO A' },
          { sr: 2, remark: 'C3 SURESH RCT TWO B' },
        ]);
        return {
          observation: `Bank Payment ${payFirst}, Bank Received ${recFirst} and the grid ${gridFirst} hold capitals without apostrophes in CASH_DATA, AC_DATA, ROJ_MEL_DATA and REMARK_DATA; the payee and bank are saved in BANK mode`,
          expected: {
            remark: 'C3 RAMESHS RCT',
            payee: 'C3 SURESHS',
            bank: 'HDFC',
            grid: ['C3 RAMESHS RCT TWO A', 'C3 SURESH RCT TWO B'],
          },
          database: { pay, rec, many },
          downstream: { legs: pay.legs.length + many.legs.length },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.book-balance-label',
    'T02',
    'mutation',
    'CLEAR_DATA (TR_CASH.cs:2698-2727) writes the closing balance of the book\'s slot 1 account top right, "<0.00> : Dr Balance" in blue for a debit sum and "<0.00> : Cr Balance" in red for a credit one, ": Balance" for none, and runs on open and after every save: a Cash Received of 1,000.00 adds 1000.00 to the cash book\'s Dr Balance and a Cash Payment of 400.00 takes 400.00 off it; the bank menus read the bank account (U202)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        // Cash Received 1,000.00.
        await openForm(page, '/txn/receipt');
        const opened = await labelText(page);
        const dr0 = drOf(opened);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('1000');
        await ctx.shot(page, 'cash-received-balance-before-1366x768');
        const received = await save(page, 'Save');
        assert.equal(received.status(), 201, await received.text());
        await labelChangedFrom(page, opened);
        const afterReceipt = await labelText(page);
        const dr1 = drOf(afterReceipt);
        assert.ok(Math.abs(dr1 - dr0 - 1000) < 0.005, `${opened} then ${afterReceipt}`);
        assert.equal(
          await page.locator('[data-testid="book-balance"]').getAttribute('data-tone'),
          dr1 > 0 ? 'dr' : dr1 < 0 ? 'cr' : 'nil',
        );
        await ctx.shot(page, 'cash-received-balance-after-1366x768');

        // Cash Payment 400.00: the other menu of the same cash book reads the same account.
        await openForm(page, '/txn/payment');
        const payOpened = await labelText(page);
        assert.equal(payOpened, afterReceipt, 'both menus show the cash account');
        await pickParty(page, PARTIES.interState.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('400');
        const paid = await save(page, 'Save');
        assert.equal(paid.status(), 201, await paid.text());
        await labelChangedFrom(page, payOpened);
        const afterPayment = await labelText(page);
        assert.ok(
          Math.abs(drOf(afterPayment) - dr1 + 400) < 0.005,
          `${payOpened} then ${afterPayment}`,
        );

        // The bank menus read the bank account of their book's slot 1.
        await openForm(page, '/txn/receipt?mode=BANK');
        const bankOpened = await labelText(page);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('2500');
        const banked = await save(page, 'Save');
        assert.equal(banked.status(), 201, await banked.text());
        await labelChangedFrom(page, bankOpened);
        const bankAfter = await labelText(page);
        assert.ok(
          Math.abs(drOf(bankAfter) - drOf(bankOpened) - 2500) < 0.005,
          `${bankOpened} then ${bankAfter}`,
        );
        // The label is the desktop's own text: two decimals, no thousands separator.
        for (const text of [opened, afterReceipt, afterPayment, bankOpened, bankAfter])
          assert.match(text, /^(\d+\.\d{2} : (Dr|Cr) Balance|: Balance)$/);
        return {
          observation: `cash book "${opened}" -> "${afterReceipt}" after Cash Received 1000 -> "${afterPayment}" after Cash Payment 400; bank book "${bankOpened}" -> "${bankAfter}" after Bank Received 2500`,
          expected: { receipt: '+1000.00 Dr', payment: '-400.00 Dr', bankReceipt: '+2500.00 Dr' },
          database: { opened, afterReceipt, afterPayment, bankOpened, bankAfter },
          downstream: { cashAccount: 'CASH', bankAccount: 'BANK' },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.header-time-and-day',
    'T02',
    'mutation',
    'mTime and mDay sit beside Vch Date (TR_CASH.cs:1282-1283, :1364-1381): CLEAR_DATA fills mTime with Now and mDay with the weekday of the date (:2624-2625), a date typed after that leaves mDay alone (mVchDate_KeyDown, :3503-3509), Save writes VCH_TIME = mVchDate + " " + mTime (:3048) and DISPLAY_DATA shows a saved voucher\'s clock and weekday (:2762-2763); neither is a stop of the Enter walk (U204)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/receipt');
        await clockShown(page);
        // Read-only boxes the cursor never visits.
        const boxes = await page.evaluate(() =>
          ['Time', 'Day'].map((name) => {
            const box = document.querySelector(`[aria-label="${name}"]`);
            return { name, readOnly: box?.readOnly, tabIndex: box?.tabIndex };
          }),
        );
        assert.deepEqual(boxes, [
          { name: 'Time', readOnly: true, tabIndex: -1 },
          { name: 'Day', readOnly: true, tabIndex: -1 },
        ]);
        // The weekday is the one the form opened with, whatever date is typed after that.
        const opening = await yearOpening(ctx);
        const openedOn = weekdayOfIso(businessToday());
        for (const iso of [opening, addDays(opening, 1), addDays(opening, 2)]) {
          await page.getByLabel('Voucher date', { exact: true }).fill(iso);
          await boxHolds(page, 'Day', openedOn);
        }
        const dated = addDays(opening, 1);
        await page.getByLabel('Voucher date', { exact: true }).fill(dated);
        // The cursor path never stops in them: from the date, Enter goes to the party.
        await page.getByLabel('Voucher date', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Line 1 party',
        );
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('11');
        const header = await clockOf(page);
        assert.match(header, /^\d{2}:\d{2}:\d{2}$/);
        await ctx.shot(page, 'header-time-day-1366x768');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        // The voucher stores the clock the header showed, with the voucher date the operator chose.
        const [stored] = await ctx.rows(
          `SELECT left("VCH_DATE"::text,10) d,to_char("VCH_TIME",'YYYY-MM-DD HH24:MI:SS') t FROM "CASH_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(stored, { d: dated, t: `${dated} ${header}` });
        const legTimes = await ctx.rows(
          `SELECT DISTINCT to_char("ENTRY_TIME",'YYYY-MM-DD HH24:MI:SS') t FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(legTimes, [{ t: `${dated} ${header}` }]);
        // The clear after the save takes a new clock; reopening the voucher shows the one it was saved with.
        await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
        await clockShown(page);
        await loadReceipt(page, vchNo);
        assert.equal(await clockOf(page), header);
        assert.equal(
          await page.getByLabel('Day', { exact: true }).inputValue(),
          weekdayOfIso(dated),
        );
        return {
          observation: `voucher ${vchNo} dated ${dated} (${weekdayOfIso(dated)}) saved with the header clock ${header}; reopened it shows ${header}`,
          expected: { time: header, day: weekdayOfIso(dated) },
          database: { stored, legTimes },
          downstream: { legs: legTimes.length },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.delete-success-text',
    'T10',
    'mutation',
    'TR_CASH.cs:3207-3225: after the lock date and the right, Delete asks "Are You Sure To Delete This Voucher now?", removes the voucher, says "Delete Success." and clears the form (U213); the web asked "Delete Payment #00001?" and said nothing after',
    async (ctx) => {
      const { page } = await ctx.session();
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        const vchNo = await enter(page, {
          path: '/txn/payment',
          party: PARTIES.local.code,
          amount: 400,
          label: 'Save',
        });
        await openForm(page, '/txn/payment');
        await loadReceipt(page, vchNo);
        said.length = 0;
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              /\/api\/payments\//.test(new URL(r.url()).pathname) &&
              r.request().method() === 'DELETE',
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        // The form clears after the message, with the next number in Voucher No.
        await voucherNoHolds(page, await nextNumber(ctx, PAYMENT_BOOK));
        assert.deepEqual(said, ['Are You Sure To Delete This Voucher now?', 'Delete Success.']);
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(n, 0);
        // No voucher is open any more: the form has no Update button, and its Save is the new entry's.
        assert.equal(await page.getByRole('button', { name: /^Update #/ }).count(), 0);
        return {
          observation: `voucher ${vchNo} deleted: the dialogs were ${JSON.stringify(said)}`,
          expected: { dialogs: ['Are You Sure To Delete This Voucher now?', 'Delete Success.'] },
          database: { rowsAfter: n },
          downstream: { dialogs: said.length },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.step-buttons',
    'T09',
    'read-only',
    'BtnFirst_Click / BtnLast_Click (TR_CASH.cs:3516-3550): `<` shows the previous saved voucher, `>` the next one and on the last voucher the new number, and again "Last Record..." with the cursor in Voucher No; the number box\'s Down and Up keys call the same handlers (:3447-3470) (U214)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        const first = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 31,
          label: 'Save',
        });
        const second = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 32,
          label: 'Save',
        });
        await openForm(page, '/txn/receipt');
        const fresh = String(Number(second) + 1).padStart(5, '0');
        await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
        assert.equal(await nextNumber(ctx, RECEIPT_BOOK), fresh);
        const loaded = (vchNo) =>
          page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        const previous = page.getByRole('button', { name: 'Previous voucher', exact: true });
        const next = page.getByRole('button', { name: 'Next voucher', exact: true });
        await ctx.shot(page, 'step-buttons-1366x768');
        await previous.click();
        await loaded(second);
        await previous.click();
        await loaded(first);
        await next.click();
        await loaded(second);
        // `>` on the last saved voucher shows the new number: a blank form, no voucher open.
        await next.click();
        await voucherNoHolds(page, fresh);
        await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
        // And once more at the new number: "Last Record..." and the cursor stays in Voucher No.
        await next.click();
        await page.locator('[data-testid="voucher-number-note"]').waitFor();
        assert.equal(
          await page.locator('[data-testid="voucher-number-note"]').textContent(),
          'Last Record...',
        );
        await voucherNoHolds(page, fresh);
        return {
          observation: `< to #${second}, < to #${first}, > to #${second}, > to the new number ${fresh}, > again says "Last Record..."`,
          expected: { note: 'Last Record...' },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'win2.update-clears-cash-payment',
    'T09',
    'mutation',
    'TR_CASH.cs:3092-3103: an update runs CLEAR_DATA as a new save does: after Update of a Cash Payment the form is blank, Voucher No holds the next number with the cursor in it, and the voucher holds the new amount (U218)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        const vchNo = await enter(page, {
          path: '/txn/payment',
          party: PARTIES.local.code,
          amount: 400,
          label: 'Save',
        });
        await openForm(page, '/txn/payment');
        await loadReceipt(page, vchNo);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('450');
        const updated = await save(page, `Update #${vchNo}`);
        assert.equal(updated.status(), 200, await updated.text());
        await voucherNoHolds(page, await nextNumber(ctx, PAYMENT_BOOK));
        await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
        assert.equal(await page.getByRole('button', { name: `Update #${vchNo}` }).count(), 0);
        for (const label of ['Line 1 party', 'Line 1 amount', 'Line 1 remark', 'Line 1 kasar'])
          assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), '', label);
        const [row] = await ctx.rows(
          `SELECT "REC_AMT"::float amt FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(row.amt, 450);
        const legs = await ctx.rows(
          `SELECT right("LEDR_KEY",2) code,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(
          legs.map((l) => [l.code, l.dr, l.cr]),
          [
            ['05', 450, 0],
            ['06', 0, 450],
          ],
        );
        return {
          observation: `Cash Payment ${vchNo} 400 -> 450: the form is blank with the next number in Voucher No`,
          expected: { amount: 450, legs: ['05 Dr 450', '06 Cr 450'] },
          database: { row, legs },
          downstream: { legs: legs.length },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
];
