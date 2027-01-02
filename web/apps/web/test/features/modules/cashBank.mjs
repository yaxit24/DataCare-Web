import { settingsClerkReadCase } from './settingsClerkRead.mjs';
import { newRow, removeRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { randomUUID } from 'node:crypto';
import { FIXTURE_MANIFEST, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import {
  BANK_CHARGES_AC,
  BANK_PAYMENT_BOOK,
  BANK_RECEIPT_BOOK,
  BOOK_BANK,
  C,
  PAYMENT_BOOK,
  RECEIPT_BOOK,
  as,
  deleteLoaded,
  enter,
  legs,
  loadReceipt,
  openForm,
  pickParty,
  receipt,
  recentRow,
  save,
} from './cashBankSupport.mjs';
import { zoomCases } from './cashBankZoom.mjs';
import { bankEntryCases } from './cashBankBankEntry.mjs';
import { bankDeleteCases } from './cashBankDelete.mjs';
import { win2Cases } from './cashBankWin2.mjs';
import { isoOfBox } from './dateBox.mjs';
import { win2KeyCases } from './cashBankWin2Keys.mjs';
import { formRowCases } from './cashBankFormRows.mjs';
import { finalQa2Cases } from './cashBankFinalQa2.mjs';
import { desktopRuleCases } from './cashBankDesktopRules.mjs';
import { desktopFormCases } from './cashBankDesktopForm.mjs';
import { lateAnswerCases } from './cashBankLateAnswers.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { printedFromMenu } from './printMenu.mjs';
import { acceptQuestions, withoutRights } from './pinnedRefusal.mjs';

/**
 * Feature: Transaction → Cash Received, Cash Payment, Bank Received and Bank Payment (desktop TR_CASH; web
 * /txn/receipt and /txn/payment, `?mode=BANK` for the bank menus).
 *
 * Desktop rules used for the expected values:
 * - The menu fixes the book family before the form opens (MDI_FORM.cs:8052-8099): CASH REC, BANK REC, CASH PAY,
 *   BANK PAY. A web-provisioned company has the generic RECEIPT (RCT) and PAYMENT (PAY) books.
 * - Cash_Ledr (Ac_Ledr.cs:565-585) posts each CASH_DATA row as legs keyed STR(SR_NO)+code: receipt 01 party CR
 *   REC_AMT against the book's slot 1 (cash), 02 cash DR REC_AMT; kasar 03 party CR KASAR_AMT against slot 2
 *   (kasar), 04 kasar DR KASAR_AMT. Payment 05 party DR, 06 cash CR, 07 party DR kasar, 08 kasar CR kasar.
 * - Save refusals (TR_CASH.cs:2903-2955): employee code when mandatory, the cash-received limit, company type B,
 *   a date outside the year, the lock date, edit rights and a missing voucher number, each with its message.
 */
const DATE_OUTSIDE_YEAR_MESSAGE =
  'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
const EMPLOYEE_REQUIRED_MESSAGE = 'Please Select Employee Code and Try......';
/** The generic web books ask for the bank account; a desktop BANK book shows no picker (B106). */
async function pickBankIfAsked(page) {
  const bank = page.getByLabel('Bank account', { exact: true });
  if (!(await bank.isVisible().catch(() => false))) return;
  await bank.fill(PARTIES.bank.code);
  await bank.locator('xpath=..').getByText(PARTIES.bank.code, { exact: true }).first().waitFor();
  await bank.press('Enter');
}
const partyBalance = async (ctx, ac) =>
  (
    await ctx.rows(
      `SELECT coalesce(sum("DR_AMT"),0)::float - coalesce(sum("CR_AMT"),0)::float bal FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
      ac,
    )
  )[0].bal;

const receiptCount = async (ctx, book = RECEIPT_BOOK) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(DISTINCT "VCH_NO") FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}')::int vch,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}')::int ac`,
    )
  )[0];
const yearOpening = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0].op;
const dayBefore = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const cashBank = {
  feature: 'cash-bank',
  title: 'Transaction → Cash and Bank Received and Payment (TR_CASH)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/PaymentForm.tsx',
    'web/apps/web/lib/cashBankEntry.ts',
    'web/apps/api/src/modules/finance/finance.ts',
    'web/apps/web/test/features/modules/cashBank.mjs',
    'web/apps/web/test/features/modules/cashBankWin2.mjs',
    'web/apps/web/test/features/modules/cashBankWin2Keys.mjs',
    'web/apps/web/test/features/modules/cashBankFormRows.mjs',
    'web/apps/web/test/features/modules/cashBankDesktopForm.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    companySettings:
      'catalogue defaults; the cash-limit case restores CASH_LIMIT, the lock-date case restores LOCK_DATE',
  },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Cash Received' },
      ...{
        open: (page) => openForm(page, '/txn/receipt'),
        grant: ['Transaction', 'Cash Received'],
      },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_CASH.cs:3599 tEmpCode_KeyDown',
      boxes: [
        ['/txn/receipt', 'search employees… (F1)', 'placeholder'],
        ['/txn/payment', 'search employees… (F1)', 'placeholder'],
      ],
    }),
    C(
      'entry.menu-modes',
      'T01',
      'read-only',
      'MDI_FORM.cs:8052-8099: Cash Received/Payment open in cash mode, Bank Received/Payment (?mode=BANK) in bank mode',
      async (ctx) => {
        const { page } = await ctx.session();
        const seen = {};
        for (const path of [
          '/txn/receipt',
          '/txn/receipt?mode=BANK',
          '/txn/payment',
          '/txn/payment?mode=BANK',
        ]) {
          await openForm(page, path);
          seen[path] = await page.getByLabel('Mode', { exact: true }).inputValue();
        }
        assert.deepEqual(seen, {
          '/txn/receipt': 'cash',
          '/txn/receipt?mode=BANK': 'bank',
          '/txn/payment': 'cash',
          '/txn/payment?mode=BANK': 'bank',
        });
        return { observation: JSON.stringify(seen), expected: 'cash, bank, cash, bank' };
      },
    ),
    C(
      'lookup.blank-party-opens-help',
      'T04',
      'read-only',
      'B127: TEXT_ENTRY_KeyDown column 1 (TR_CASH.cs:2216-2249) looks the AcCode up and opens the party help for a code not found, blank included; Esc closes it with nothing picked',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openForm(page, '/txn/receipt');
        const party = page.getByLabel('Line 1 party', { exact: true });
        await party.fill('');
        await party.press('Enter');
        const help = page.getByRole('dialog', { name: 'Line 1 party help' });
        await help.waitFor();
        assert.equal(await party.inputValue(), '', 'a blank code picks nothing');
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await party.inputValue(), '');
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await party.elementHandle(),
        );
        return {
          observation:
            'blank Enter in Party opened the party help; Esc closed it, the box still blank',
          expected: { help: 'Line 1 party help', party: '' },
        };
      },
    ),
    C(
      'lookup.blank-grid-party-opens-help',
      'T04',
      'read-only',
      'B127: in the multi-line grid, TEXT_ENTRY_KeyDown column 1 (TR_CASH.cs:2216-2249) looks the AcCode up and opens the party help for a code not found, blank included; the pick fills the line and leaves the cursor in its AcCode cell',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openForm(page, '/txn/receipt');
        const party = page.getByLabel('Line 1 party', { exact: true });
        await party.fill('');
        await party.press('Enter');
        const help = page.getByRole('dialog', { name: 'Line 1 party help' });
        await help.waitFor();
        assert.equal(await party.inputValue(), '', 'a blank code picks nothing');
        await page.keyboard.type(PARTIES.local.name.toLowerCase());
        await page.waitForFunction((code) => {
          const rows = [...document.querySelectorAll('[data-testid="lookup-help"] tr[data-row]')];
          return rows.length > 0 && rows.every((tr) => tr.dataset.code === code);
        }, PARTIES.local.code);
        await page.keyboard.press('Enter');
        await help.waitFor({ state: 'detached' });
        assert.equal(await party.inputValue(), PARTIES.local.code);
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await party.elementHandle(),
        );
        return {
          observation: `blank Enter in the grid AcCode opened the party help; its pick filled ${PARTIES.local.code} with the cursor in the cell`,
          expected: { help: 'Line 1 party help', party: PARTIES.local.code },
        };
      },
    ),
    C(
      'create.cash-receipt-with-kasar',
      'T05',
      'mutation',
      'Cash_Ledr (Ac_Ledr.cs:565-585): 01 party CR / 02 cash DR the amount; 03 party CR / 04 kasar DR the kasar',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await partyBalance(ctx, PARTIES.local.code);
        const vchNo = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 5000,
          kasar: 50,
          label: 'Save',
        });
        const rows = await legs(ctx, RECEIPT_BOOK, vchNo);
        const shape = rows.map((r) => [r.code, r.ac, r.dr, r.cr]);
        assert.deepEqual(shape, [
          ['01', PARTIES.local.code, 0, 5000],
          ['02', 'CASH', 5000, 0],
          ['03', PARTIES.local.code, 0, 50],
          ['04', 'KASAR', 50, 0],
        ]);
        const after = await partyBalance(ctx, PARTIES.local.code);
        assert.equal(Math.round((before - after) * 100) / 100, 5050, 'the party owes 5,050 less');
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(shape)}`,
          expected: 'legs 01-04 as Cash_Ledr; party balance down 5,050',
          database: { legs: rows },
          downstream: { partyBalanceBefore: before, partyBalanceAfter: after },
        };
      },
    ),
    C(
      'create.cash-payment',
      'T05',
      'mutation',
      'Cash_Ledr (Ac_Ledr.cs:565-585): 05 party DR / 06 cash CR the amount',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await enter(page, {
          path: '/txn/payment',
          party: PARTIES.local.code,
          amount: 3000,
          label: 'Save',
        });
        const rows = await legs(ctx, PAYMENT_BOOK, vchNo);
        const shape = rows.map((r) => [r.code, r.ac, r.dr, r.cr]);
        assert.deepEqual(shape, [
          ['05', PARTIES.local.code, 3000, 0],
          ['06', 'CASH', 0, 3000],
        ]);
        // TR_CASH saves a payment into CASH_DATA, never PAY_DATA (TR_CASH.cs:3005-3069), with the book's MAIN_BOOK as
        // BOOK_NAME (:3033), and numbers it from CASH_DATA (:2674).
        const [{ cash, pay, name }] = await ctx.rows(
          `SELECT (SELECT count(*) FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2 AND "INOUT_TYPE"='O')::int cash,
                  (SELECT count(*) FROM "PAY_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2)::int pay,
                  (SELECT string_agg(DISTINCT "BOOK_NAME",',') FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2) name`,
          vchNo,
        );
        assert.deepEqual([cash, pay, name], [1, 0, 'PAYMENT']);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(shape)}`,
          expected: 'legs 05-06 as Cash_Ledr, the header in CASH_DATA',
          database: { legs: rows },
          downstream: { legs: shape.length },
        };
      },
    ),
    C(
      'reopen-edit-delete.receipt',
      'T09',
      'mutation',
      'TR_CASH: a saved receipt reopens, its amount can be changed and saved, and Delete ("Are You Sure To Delete This Voucher now?", :3215) reverses it',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.interState.code,
          amount: 1200,
          label: 'Save',
        });
        await loadReceipt(page, vchNo);
        const amount = page.getByLabel('Line 1 amount', { exact: true });
        await page.waitForFunction(
          // "0.00" (TR_CASH.cs:2812).
          () => document.querySelector('input[aria-label="Line 1 amount"]')?.value === '1200.00',
        );
        await amount.fill('1500');
        const updated = await save(page, `Update #${vchNo}`);
        assert.equal(updated.status(), 200, await updated.text());
        const edited = await legs(ctx, RECEIPT_BOOK, vchNo);
        assert.deepEqual(
          edited.map((r) => [r.code, r.dr, r.cr]),
          [
            ['01', 0, 1500],
            ['02', 1500, 0],
          ],
        );
        // An edit clears the screen as CLEAR_DATA does (TR_CASH.cs:3092-3103); open the voucher again to delete it.
        await loadReceipt(page, vchNo);
        // The harness accepts the desktop's confirm dialog (harness.mjs).
        await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
        for (let i = 0; i < 50 && (await legs(ctx, RECEIPT_BOOK, vchNo)).length; i++)
          await page.waitForTimeout(100);
        const remaining = await legs(ctx, RECEIPT_BOOK, vchNo);
        assert.equal(remaining.length, 0, 'the ledger legs are reversed');
        return {
          observation: `voucher ${vchNo}: edited to 1,500 then deleted (${remaining.length} legs left)`,
          expected: 'edit moves both legs to 1,500; delete removes them',
          database: { edited, remaining },
          downstream: { remaining: remaining.length },
        };
      },
    ),
    C(
      'refusal.cash-limit',
      'T04',
      'refusal',
      'TR_CASH.cs:2913-2922: with CASH_LIMIT set, cash received from a party beyond the limit is refused with the desktop message',
      async (ctx) => {
        const { page } = await ctx.session();
        const party = PARTIES.interState;
        const prior = (
          await ctx.rows(
            `SELECT coalesce(sum("CR_AMT"),0)::float v FROM "AC_DATA" a WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "LD_CODE"='CASH'`,
            party.code,
          )
        )[0].v;
        const limit = prior + 10000;
        const setLimit = async (value) => {
          await page.goto('/settings');
          await page.getByRole('heading', { name: 'Company Settings', exact: true }).waitFor();
          const control = page.locator('[id="CO_SET.CASH_LIMIT"]');
          const tabs = page.getByRole('tab');
          for (let i = 0; i < (await tabs.count()) && !(await control.count()); i++)
            await tabs.nth(i).click();
          await control.fill(value);
          const [saved] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'POST',
            ),
            page.getByRole('button', { name: /^Save \d+ change\(s\)$/ }).click(),
          ]);
          assert.equal(saved.status(), 200, await saved.text());
        };
        const [own] = await ctx.rows(
          `SELECT coalesce("CASH_LIMIT"::text,'') v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await setLimit(String(limit));
        try {
          await openForm(page, '/txn/receipt');
          await pickParty(page, party.code);
          await page.getByLabel('Line 1 amount', { exact: true }).fill('10500');
          const before = await ctx.rows(
            `SELECT count(*)::int n FROM "CASH_DATA" WHERE tenant_id=$1`,
          );
          const refused = await save(page, 'Save');
          assert.equal(refused.status(), 400, await refused.text());
          const message = await page.locator('.msg.err').innerText();
          assert.match(message, /Cash Recieved Limit Amount = /);
          assert.match(message, /You Can Not Receive More Then Cash Limit/);
          const after = await ctx.rows(
            `SELECT count(*)::int n FROM "CASH_DATA" WHERE tenant_id=$1`,
          );
          assert.equal(after[0].n, before[0].n, 'nothing written');
          return {
            observation: `refused: ${message.slice(0, 160)}`,
            expected: 'the desktop cash-limit message; nothing written',
            database: { cashRowsBefore: before[0].n, cashRowsAfter: after[0].n },
          };
        } finally {
          await setLimit(own.v);
        }
      },
    ),
    C(
      'print.receipt-voucher',
      'T16',
      'output',
      'TR_CASH print: the saved receipt prints as a receipt voucher with its amount',
      async (ctx) => {
        const { page } = await ctx.session();
        await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 777,
          label: 'Save',
        });
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/finance\/receipt-voucher\?/.test(r.url()), {
            timeout: 15_000,
          });
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('button', { name: 'View Cash Received Voucher', exact: true }).click(),
        ]);
        const response = await page.request.get((await documentRequest).url());
        const html = await response.text();
        await popup.close();
        assert.equal(response.status(), 200, html.slice(0, 200));
        assert.ok(html.includes('777'), 'the voucher shows its amount');
        // B134: CashBankBill's captions (report-specs/CashBankBill.spec.json).
        for (const text of [
          'Party Name :',
          'Amt Bal :',
          'Net Due Amount :',
          'Vch Desc :',
          'Party signature.',
        ])
          assert.ok(html.includes(text), text);
        return {
          observation: `receipt voucher ${html.length} bytes`,
          expected: 'a receipt voucher',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'keyboard.voucher-number-keys',
      'T17',
      'read-only',
      'TR_CASH tVchNo_KeyDown (as TR_SALE.cs:17068-17096): Down and Up step to the previous and next saved voucher, Enter opens the typed number and moves to the date',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 101,
          label: 'Save',
        });
        const second = await enter(page, {
          path: '/txn/receipt',
          party: PARTIES.local.code,
          amount: 102,
          label: 'Save',
        });
        await openForm(page, '/txn/receipt');
        const box = page.getByLabel('Voucher No', { exact: true });
        const loaded = (vchNo) =>
          page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        await box.focus();
        await page.keyboard.press('ArrowDown');
        await loaded(second);
        await page.keyboard.press('ArrowDown');
        await loaded(first);
        await page.keyboard.press('ArrowUp');
        await loaded(second);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await fillVoucherNo(page, first);
        await page.keyboard.press('Enter');
        await loaded(first);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher date',
        );
        return {
          observation: `Down #${second}, Down #${first}, Up #${second}, Enter #${first} with the focus on the date`,
          expected: 'the desktop voucher number keys',
        };
      },
    ),
    C(
      'calculations.multi-line-receipt-totals',
      'T03',
      'mutation',
      'TR_CASH grid: each Amount/Kasar cell is stored as Format(Val, "0.00") on leaving it (TR_CASH.cs:1978-1982); MSG_TOT_FILL prints "Total :", Σ Amount "0.00" and Σ Kasar "0.000" (:1846-1853); Save writes ONE CASH_DATA row per grid line with SR_NO, AC_CODE, REC_AMT, KASAR_AMT and the Remark (:2995-3060); Cash_Ledr keys each line STR(SR_NO)+01..04 (Ac_Ledr.cs:565-575)',
      async (ctx) => {
        const { page } = await ctx.session();
        const grid = [
          { party: PARTIES.local.code, amount: '1250.50', kasar: '10.50', remark: 'E2E LINE ONE' },
          {
            party: PARTIES.interState.code,
            amount: '749.25',
            kasar: '0.25',
            remark: 'E2E LINE TWO',
          },
        ];
        // Desktop formula, worked here and not read back from the screen: Format(Val(cell), "0.00") per cell
        // (half-up to 2 places), then Σ printed "0.00" for Amount and "0.000" for Kasar.
        const cell = (v) => Math.round(Number(v) * 100 + 1e-9) / 100;
        const sumAmount = grid.reduce((s, l) => s + cell(l.amount) * 100, 0) / 100;
        const sumKasar = grid.reduce((s, l) => s + cell(l.kasar) * 100, 0) / 100;
        const expected = { amount: sumAmount.toFixed(2), kasar: sumKasar.toFixed(3) };
        assert.deepEqual(expected, { amount: '1999.75', kasar: '10.750' });
        const balances = async () => Promise.all(grid.map((l) => partyBalance(ctx, l.party)));
        const before = await balances();
        await openForm(page, '/txn/receipt');
        await newRow(page);
        for (const [i, l] of grid.entries()) {
          const n = i + 1;
          const party = page.getByLabel(`Line ${n} party`, { exact: true });
          await party.fill(l.party);
          await party.locator('xpath=..').getByText(l.party, { exact: true }).first().waitFor();
          await party.press('Enter');
          await page.getByLabel(`Line ${n} amount`, { exact: true }).fill(l.amount);
          await page.getByLabel(`Line ${n} kasar`, { exact: true }).fill(l.kasar);
          await page.getByLabel(`Line ${n} remark`, { exact: true }).fill(l.remark);
        }
        const shown = {
          amount: (await page.getByLabel('Total amount', { exact: true }).innerText()).trim(),
          kasar: (await page.getByLabel('Total kasar', { exact: true }).innerText()).trim(),
        };
        assert.deepEqual(shown, expected, 'the totals row');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,"KASAR_AMT"::float kasar,"IT_DESC" remark
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(
          rows,
          grid.map((l, i) => ({
            sr: i + 1,
            ac: l.party,
            amt: cell(l.amount),
            kasar: cell(l.kasar),
            remark: l.remark,
          })),
        );
        const [{ n: detail }] = await ctx.rows(
          `SELECT count(*)::int n FROM "PAY_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(detail, 0, 'TR_CASH writes no PAY_DETL');
        const ledger = await ctx.rows(
          `SELECT btrim(substr("LEDR_KEY",22)) k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(
          ledger.map((r) => [r.k, r.ac, r.dr, r.cr]),
          grid.flatMap((l, i) => [
            [`${i + 1}01`, l.party, 0, cell(l.amount)],
            [`${i + 1}02`, 'CASH', cell(l.amount), 0],
            [`${i + 1}03`, l.party, 0, cell(l.kasar)],
            [`${i + 1}04`, 'KASAR', cell(l.kasar), 0],
          ]),
        );
        const after = await balances();
        const moved = after.map((b, i) => Math.round((before[i] - b) * 100) / 100);
        assert.deepEqual(
          moved,
          grid.map((l) => Math.round((cell(l.amount) + cell(l.kasar)) * 100) / 100),
          'each party owes its amount + kasar less',
        );
        return {
          observation: `totals ${shown.amount} / ${shown.kasar}; voucher ${vchNo}: ${rows.length} CASH_DATA rows, ${ledger.length} legs`,
          expected: { ...expected, rows: 2, legs: 8 },
          database: { rows, ledger },
          downstream: { partyMoved: moved },
        };
      },
    ),
    C(
      'calculations.bank-payment-kasar',
      'T03',
      'mutation',
      'Bank_Ledr (Ac_Ledr.cs:585-610): BANK PAY posts 07 party Dr / 08 bank Cr the amount and 09 party Dr / 10 kasar (BOOK_DETL slot 2) Cr the kasar; the cash payment kasar codes 07/08 are the bank payment amount codes',
      async (ctx) => {
        const { page } = await ctx.session();
        const amount = 3000;
        const kasar = 25.5;
        const party0 = await partyBalance(ctx, PARTIES.local.code);
        await openForm(page, '/txn/payment?mode=BANK');
        assert.equal(await page.getByLabel('Mode', { exact: true }).inputValue(), 'bank');
        await pickBankIfAsked(page);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill(String(amount));
        await page.getByLabel('Line 1 kasar', { exact: true }).fill(String(kasar));
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await legs(ctx, BANK_PAYMENT_BOOK, vchNo);
        const shape = rows.map((r) => [r.code, r.ac, r.dr, r.cr]);
        assert.deepEqual(shape, [
          ['07', PARTIES.local.code, amount, 0],
          ['08', BOOK_BANK, 0, amount],
          ['09', PARTIES.local.code, kasar, 0],
          ['10', 'KASAR', 0, kasar],
        ]);
        const party1 = await partyBalance(ctx, PARTIES.local.code);
        const moved = Math.round((party1 - party0) * 100) / 100;
        assert.equal(moved, amount + kasar, 'the party is debited the amount and the kasar');
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(shape)}`,
          expected: 'legs 07/08 amount, 09/10 kasar; party debited 3,025.50',
          database: { legs: rows },
          downstream: { partyMoved: moved },
        };
      },
    ),
    C(
      'settlement.card-upi-plan-flag',
      'T06',
      'mutation',
      'TR_CASH (the form behind all four menus) has no card or UPI mode: the book alone decides cash or bank (TR_CASH.cs:1743-1797) and Save writes CASH_DATA alone (:2995-3060). WEB EXTENSION (owner rule 2026-11-27): CARD/UPI stay on the web screens behind the per-tenant plan flag tenant_feature cashBankCardUpi, default on. Off = desktop TR_CASH (no CARD/UPI mode on screen or API, a bank receipt writes CASH_DATA only); on = the web modes, a card receipt adding CARD_DATA and a UPI receipt UPI_DATA beside its CASH_DATA row',
      async (ctx) => {
        const flag = (enabled) =>
          ctx.owner.$executeRawUnsafe(
            `INSERT INTO tenant_feature(tenant_id,feature,enabled) VALUES ($1,'cashBankCardUpi',$2)
             ON CONFLICT (tenant_id,feature) DO UPDATE SET enabled=$2`,
            ctx.tenantId,
            enabled,
          );
        // The CARD/UPI inputs carry a visible label in their .field box but no aria-label.
        const boxed = (page, label) =>
          page.locator('.field', { has: page.getByText(label, { exact: true }) }).locator('input');
        const modes = async (page) =>
          page.getByLabel('Mode', { exact: true }).locator('option').allTextContents();
        // The one-party request, which carries a mode; a grid saves through /multi, which has none.
        const oneParty = (request) => {
          const { coBook, vchDate } = JSON.parse(request.postData() ?? '{}');
          return { coBook, vchDate, partyAc: PARTIES.local.code, amount: 1200 };
        };
        const pickBank = pickBankIfAsked;
        const detail = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT (SELECT count(*) FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2)::int cash,
                      (SELECT count(*) FROM "CARD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2)::int card,
                      (SELECT count(*) FROM "UPI_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2)::int upi`,
              vchNo,
            )
          )[0];
        const receiptBy = async (page, mode, extra = async () => {}) => {
          await openForm(page, '/txn/receipt?mode=BANK');
          if (mode === 'bank') {
            await pickParty(page, PARTIES.local.code);
            await page.getByLabel('Line 1 amount', { exact: true }).fill('1200');
          } else {
            // The web's own boxes for one party: the desktop grid has no card or UPI cell.
            await page.getByLabel('Mode', { exact: true }).selectOption(mode);
            await pickBank(page);
            await pickParty(page, PARTIES.local.code, 'Party account');
            await page.getByLabel('Amount', { exact: true }).fill('1200');
          }
          await extra();
          const response = await save(page, 'Save');
          assert.equal(response.status(), 201, await response.text());
          return { response, vchNo: String((await response.json()).vchNo).padStart(5, '0') };
        };
        try {
          // Flag OFF: the desktop TR_CASH form.
          await flag(false);
          const off = await ctx.session();
          await openForm(off.page, '/txn/receipt?mode=BANK');
          assert.deepEqual(await modes(off.page), [], 'receipt: no Mode box');
          await openForm(off.page, '/txn/payment?mode=BANK');
          assert.deepEqual(await modes(off.page), [], 'payment: no Mode box');
          const bank = await receiptBy(off.page, 'bank');
          assert.deepEqual(
            await detail(bank.vchNo),
            { cash: 1, card: 0, upi: 0 },
            'CASH_DATA only',
          );
          // The API refuses the mode too: the screen's own request, replayed with mode card under a new key.
          const before = await receiptCount(ctx, BANK_RECEIPT_BOOK);
          const request = bank.response.request();
          const body = oneParty(request);
          const headers = { ...request.headers(), 'idempotency-key': randomUUID() };
          delete headers['content-length'];
          for (const mode of ['card', 'upi']) {
            const refused = await off.page.request.post(request.url().replace(/\/multi$/, ''), {
              headers,
              data: { ...body, mode },
            });
            const text = await refused.text();
            assert.equal(refused.status(), 400, text);
            assert.match(text, new RegExp(`the ${mode.toUpperCase()} mode is not enabled`));
            headers['idempotency-key'] = randomUUID();
          }
          assert.deepEqual(
            await receiptCount(ctx, BANK_RECEIPT_BOOK),
            before,
            'the refused modes wrote nothing',
          );

          // Flag ON (no row: the default): the web CARD and UPI modes.
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM tenant_feature WHERE tenant_id=$1 AND feature='cashBankCardUpi'`,
            ctx.tenantId,
          );
          const on = await ctx.session();
          await openForm(on.page, '/txn/receipt?mode=BANK');
          assert.deepEqual(await modes(on.page), ['CASH', 'BANK', 'CARD', 'UPI']);
          const card = await receiptBy(on.page, 'card', () =>
            boxed(on.page, 'Card commission %').fill('1.5'),
          );
          assert.deepEqual(await detail(card.vchNo), { cash: 1, card: 1, upi: 0 });
          const upi = await receiptBy(on.page, 'upi', () =>
            boxed(on.page, 'UPI txn / VPA').fill('E2E@UPI'),
          );
          assert.deepEqual(await detail(upi.vchNo), { cash: 1, card: 0, upi: 1 });
          return {
            observation: `flag off: no Mode box, bank receipt ${bank.vchNo} wrote CASH_DATA only, API refused card/upi (400); flag on: card receipt ${card.vchNo} + CARD_DATA, UPI receipt ${upi.vchNo} + UPI_DATA`,
            expected: {
              off: { modes: [], writes: ['CASH_DATA'], apiCardUpi: 400 },
              on: { modes: ['CASH', 'BANK', 'CARD', 'UPI'] },
            },
            database: {
              bank: await detail(bank.vchNo),
              card: await detail(card.vchNo),
              upi: await detail(upi.vchNo),
            },
            downstream: { refusedWrites: 0 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM tenant_feature WHERE tenant_id=$1 AND feature='cashBankCardUpi'`,
            ctx.tenantId,
          );
        }
      },
    ),
    C(
      'refusal.date-outside-year',
      'T06',
      'refusal',
      'TR_CASH.cs:2937: a receipt dated the day before the year opens is refused ("Voucher Date Not In Current Year"), and nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        const date = dayBefore(await yearOpening(ctx));
        const before = await receiptCount(ctx);
        await openForm(page, '/txn/receipt');
        await page.getByLabel('Voucher date', { exact: true }).fill(date);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('900');
        const response = await save(page, 'Save');
        const body = await response.text();
        assert.equal(response.status(), 400, body);
        assert.match(
          body,
          new RegExp(DATE_OUTSIDE_YEAR_MESSAGE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        );
        assert.deepEqual(await receiptCount(ctx), before);
        return {
          observation: `dated ${date}: ${response.status()} ${DATE_OUTSIDE_YEAR_MESSAGE}`,
          expected: { status: 400, message: DATE_OUTSIDE_YEAR_MESSAGE, written: 0 },
          database: { before },
        };
      },
      {
        expected: { status: 400, message: DATE_OUTSIDE_YEAR_MESSAGE, written: 0 },
        observe: async (ctx) => ({ counts: await receiptCount(ctx) }),
      },
    ),
    C(
      'reopen.recent-list',
      'T07',
      'read-only',
      'The recent list shows the saved receipt with the party and the amount 5,000',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await receipt(page);
        const cells = (await (await recentRow(page, vchNo)).locator('td').allInnerTexts()).map(
          (t) => t.trim(),
        );
        assert.equal(cells[3], '5,000', `the recent list shows Total ${cells[3]}`);
        return { observation: `recent list: ${cells.slice(0, 4).join(' | ')}`, expected: '5,000' };
      },
    ),
    C(
      'edit.date-keeps-clearing-date',
      'T09',
      'mutation',
      'B367, TR_CASH.cs:2821, :3026-3029: the hidden Clearing Dt of a saved cash row is read back into the grid, so a receipt moved to another date keeps its first CLR_DATE; its legs move to the new date',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await receipt(page, 700);
        const dates = async () =>
          (
            await ctx.rows(
              `SELECT c."VCH_DATE"::date::text vch,c."CLR_DATE"::date::text clr,
                      (SELECT string_agg(DISTINCT a."VCH_DATE"::date::text,',') FROM "AC_DATA" a
                        WHERE a.tenant_id=c.tenant_id AND a."CO_BOOK"=c."CO_BOOK" AND a."VCH_NO"=c."VCH_NO") legs
                 FROM "CASH_DATA" c WHERE c.tenant_id=$1 AND c."CO_BOOK"='${RECEIPT_BOOK}' AND c."VCH_NO"=$2`,
              vchNo,
            )
          )[0];
        const before = await dates();
        assert.deepEqual(before, { vch: before.vch, clr: before.vch, legs: before.vch });
        const moved = dayBefore(before.vch);
        await loadReceipt(page, vchNo);
        await page.getByLabel('Voucher date', { exact: true }).fill(moved);
        const response = await save(page, `Update #${vchNo}`);
        assert.equal(response.status(), 200, await response.text());
        const after = await dates();
        assert.deepEqual(after, { vch: moved, clr: before.vch, legs: moved });
        return {
          observation: `receipt ${vchNo} moved from ${before.vch} to ${moved}: CLR_DATE ${after.clr}`,
          expected: 'the first date stays in CLR_DATE',
          database: { before, after },
          downstream: { legs: after.legs },
        };
      },
    ),
    C(
      'edit.unchanged-save',
      'T08',
      'mutation',
      'An unchanged save of a reopened receipt keeps its number, hidden number, legs and the party balance',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await receipt(page);
        const head = () =>
          ctx.rows(
            `SELECT "VCH_NO","HD_VCH_NO","REC_AMT"::float amt,"VCH_DATE"::date::text d FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
        const [before, legsBefore] = [await head(), await legs(ctx, RECEIPT_BOOK, vchNo)];
        const party0 = await partyBalance(ctx, PARTIES.local.code);
        await loadReceipt(page, vchNo);
        const response = await save(page, `Update #${vchNo}`);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await head(), before);
        assert.deepEqual(await legs(ctx, RECEIPT_BOOK, vchNo), legsBefore);
        assert.equal(await partyBalance(ctx, PARTIES.local.code), party0);
        return {
          observation: `receipt ${vchNo}: unchanged save kept ${legsBefore.length} legs`,
          expected: 'nothing changes',
          database: { before },
          downstream: { legs: legsBefore.length },
        };
      },
    ),
    C(
      'delete.audit',
      'T10',
      'mutation',
      'TR_CASH delete: the receipt and its legs go, the party balance returns, and DELETE_DATA names the user',
      async (ctx) => {
        const { page } = await ctx.session();
        const party0 = await partyBalance(ctx, PARTIES.local.code);
        const vchNo = await receipt(page);
        await loadReceipt(page, vchNo);
        const { response } = await deleteLoaded(page, vchNo);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await legs(ctx, RECEIPT_BOOK, vchNo), []);
        assert.equal(
          Math.round(((await partyBalance(ctx, PARTIES.local.code)) - party0) * 100) / 100,
          0,
        );
        const audit = await ctx.rows(
          `SELECT btrim("DELETE_USER"::text) du FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          audit.map((a) => a.du),
          [USERS.admin.user],
        );
        return {
          observation: `receipt ${vchNo} deleted; DELETE_USER ${audit[0]?.du}`,
          expected: { remaining: 0, deleteUser: USERS.admin.user },
          database: { audit },
          downstream: { remaining: 0 },
        };
      },
    ),
    C(
      'rights.clerk-no-receipt',
      'T11',
      'refusal',
      'USER_SET grants the clerk Sales Invoice only ("You Have No Rights", TR_CASH): the clerk cannot save a receipt',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const before = await receiptCount(ctx);
        await clerk.page.goto('/txn/receipt');
        await clerk.page.waitForTimeout(1500);
        let status = null;
        if (
          await clerk.page
            .getByLabel('Line 1 party', { exact: true })
            .isVisible()
            .catch(() => false)
        ) {
          await pickParty(clerk.page, PARTIES.local.code).catch(() => {});
          await clerk.page
            .getByLabel('Line 1 amount', { exact: true })
            .fill('100')
            .catch(() => {});
          status = (await save(clerk.page, 'Save').catch(() => null))?.status() ?? null;
          assert.notEqual(status, 201);
        }
        assert.deepEqual(await receiptCount(ctx), before);
        return {
          observation: `clerk save answered ${status ?? 'nothing'}`,
          expected: 'no write',
          database: { before },
        };
      },
    ),
    C(
      'concurrency.double-delete',
      'T12',
      'refusal',
      'Two operators delete the same receipt: the second is refused and the party balance returns once',
      async (ctx) => {
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await receipt(first.page);
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        await openForm(second.page, '/txn/receipt');
        await loadReceipt(second.page, vchNo);
        await loadReceipt(first.page, vchNo);
        const before = await partyBalance(ctx, PARTIES.local.code);
        const one = (await deleteLoaded(first.page, vchNo)).response.status();
        const two = (await deleteLoaded(second.page, vchNo)).response.status();
        const after = await partyBalance(ctx, PARTIES.local.code);
        assert.equal(one, 200);
        assert(two >= 400 && two < 500, `second delete answered ${two}`);
        assert.equal(Math.round((after - before) * 100) / 100, 5000);
        return {
          observation: `first delete ${one}, second ${two}; party ${before} → ${after}`,
          expected: 'second refused; balance returned once',
          database: { before, after },
        };
      },
    ),
    C(
      'concurrency.stale-change-and-delete',
      'T12',
      'refusal',
      'docs/handbook/web/web-conditions.md, two users: a receipt another user changed after it was opened here is neither overwritten nor deleted; the message says so and what was typed stays',
      async (ctx) => {
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await receipt(first.page, 1200);
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        await openForm(second.page, '/txn/receipt');
        for (const { page } of [first, second]) {
          await loadReceipt(page, vchNo);
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Line 1 amount"]')?.value === '1200.00',
          );
        }
        await first.page.getByLabel('Line 1 amount', { exact: true }).fill('1500');
        assert.equal((await save(first.page, `Update #${vchNo}`)).status(), 200);
        const saved = await legs(ctx, RECEIPT_BOOK, vchNo);
        await second.page.getByLabel('Line 1 amount', { exact: true }).fill('1600');
        const late = await save(second.page, `Update #${vchNo}`);
        assert.equal(late.status(), 409, await late.text());
        await second.page
          .getByText(/changed by someone else after you opened it/)
          .first()
          .waitFor();
        assert.equal(
          Number(await second.page.getByLabel('Line 1 amount', { exact: true }).inputValue()),
          1600,
        );
        const gone = (await deleteLoaded(second.page, vchNo)).response;
        assert.equal(gone.status(), 409, await gone.text());
        const after = await legs(ctx, RECEIPT_BOOK, vchNo);
        assert.deepEqual(after, saved);
        return {
          observation: `the late change and the late delete of ${vchNo} answered 409; 1,500 stays`,
          expected: { change: 409, delete: 409, amount: 1500 },
          database: { legs: after },
        };
      },
    ),
    C(
      'retry.double-click',
      'T13',
      'mutation',
      'A double-click on Save Receipt creates one receipt',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await receiptCount(ctx);
        await openForm(page, '/txn/receipt');
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('750');
        await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
        await page.waitForTimeout(2500);
        const after = await receiptCount(ctx);
        assert.equal(after.vch - before.vch, 1);
        return {
          observation: `${after.vch - before.vch} receipt created`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.vch - before.vch },
        };
      },
    ),
    C(
      'retry.replayed-request',
      'T13',
      'mutation',
      'N52 (D18): the Save Receipt / Save Payment request replayed byte for byte (a network or proxy retry, not a double-click) answers the first save again with Idempotency-Replayed; one voucher and one set of legs',
      async (ctx) => {
        const { page } = await ctx.session();
        const seen = {};
        for (const [path, label, table, book] of [
          ['/txn/receipt', 'Save', 'CASH_DATA', RECEIPT_BOOK],
          ['/txn/payment', 'Save', 'CASH_DATA', PAYMENT_BOOK],
        ]) {
          const count = async () =>
            (
              await ctx.rows(
                `SELECT (SELECT count(DISTINCT "VCH_NO") FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${book}')::int vch,
                        (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}')::int ac`,
              )
            )[0];
          const before = await count();
          await openForm(page, path);
          await pickParty(page, PARTIES.local.code);
          await page.getByLabel('Line 1 amount', { exact: true }).fill('615');
          const first = await save(page, label);
          assert.equal(first.status(), 201, await first.text());
          assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
          const saved = await count();
          assert.equal(saved.vch - before.vch, 1);
          const replay = await page.request.fetch(first.request());
          assert.equal(replay.status(), 201, await replay.text());
          assert.equal(replay.headers()['idempotency-replayed'], 'true');
          assert.equal(await replay.text(), await first.text());
          assert.deepEqual(await count(), saved, `${label}: the replay wrote nothing`);
          seen[label] = { body: await replay.text(), before, after: saved };
        }
        return {
          observation: JSON.stringify(seen),
          expected: 'each replay answers the first body; one voucher each',
          database: seen,
          downstream: Object.fromEntries(
            Object.entries(seen).map(([k, v]) => [k, v.after.vch - v.before.vch]),
          ),
        };
      },
    ),
    C(
      'rollback.ledger-write-fault',
      'T14',
      'refusal',
      'A fault on the ledger write, after the CASH_DATA row is written, rolls the whole receipt back: no CASH_DATA or AC_DATA rows',
      async (ctx) => {
        const { page } = await ctx.session();
        await ctx.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION e2e_receipt_fault() RETURNS trigger LANGUAGE plpgsql AS $f$
           BEGIN
             IF NEW."CO_BOOK" = '${RECEIPT_BOOK}' AND (NEW."DR_AMT" = 777.77 OR NEW."CR_AMT" = 777.77) THEN RAISE EXCEPTION 'e2e receipt fault'; END IF;
             RETURN NEW;
           END $f$`,
        );
        await ctx.owner.$executeRawUnsafe(
          `CREATE TRIGGER e2e_receipt_fault BEFORE INSERT ON "AC_DATA" FOR EACH ROW EXECUTE FUNCTION e2e_receipt_fault()`,
        );
        try {
          const before = await receiptCount(ctx);
          await openForm(page, '/txn/receipt');
          await pickParty(page, PARTIES.local.code);
          await page.getByLabel('Line 1 amount', { exact: true }).fill('777.77');
          const response = await save(page, 'Save');
          assert.ok(response.status() >= 400, `the save failed: ${response.status()}`);
          assert.deepEqual(await receiptCount(ctx), before);
          return {
            observation: `the save answered ${response.status()}; the counts are unchanged`,
            expected: 'no receipt rows',
            database: { before, after: await receiptCount(ctx) },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS e2e_receipt_fault ON "AC_DATA"`,
          );
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_receipt_fault()`);
        }
      },
    ),
    C(
      'config.employee-mandatory',
      'T15',
      'mutation',
      'TR_CASH.cs:2907-2911 with CO_SET.EMP_CODE_MANDATORY = Y: a receipt without an employee is refused ("Please Select Employee Code and Try......") and nothing is written; with the employee chosen it saves with EMP_CODE in CASH_DATA (:3050) and shows it when the voucher is opened (:2753)',
      async (ctx) => {
        const { page } = await ctx.session();
        const EMP = 'E15'; // EMP_CODE is varchar(3)
        const [{ n: hadRow }] = await ctx.rows(
          `SELECT count(*)::int n FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [{ v: previous } = { v: null }] = await ctx.rows(
          `SELECT "EMP_CODE_MANDATORY" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
        );
        try {
          if (hadRow)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              'feature-e2e',
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","EMP_CODE_MANDATORY") VALUES ($1,'01','Y')`,
              'feature-e2e',
            );
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,'E2E Cashier')`,
            'feature-e2e',
            EMP,
          );
          const before = await receiptCount(ctx);
          await openForm(page, '/txn/receipt');
          await pickParty(page, PARTIES.local.code);
          await page.getByLabel('Line 1 amount', { exact: true }).fill('640');
          const refused = await save(page, 'Save');
          assert.equal(refused.status(), 400, await refused.text());
          await page.getByText(EMPLOYEE_REQUIRED_MESSAGE, { exact: false }).first().waitFor();
          assert.deepEqual(await receiptCount(ctx), before, 'the refused save wrote nothing');

          const employee = page.getByPlaceholder('search employees… (F1)', { exact: true });
          await employee.fill(EMP);
          await employee.locator('xpath=..').getByText(EMP, { exact: true }).first().waitFor();
          await employee.press('Enter');
          const response = await save(page, 'Save');
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const stored = await ctx.rows(
            `SELECT "EMP_CODE" emp FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(
            stored.map((r) => r.emp),
            [EMP],
          );
          const rows = await legs(ctx, RECEIPT_BOOK, vchNo);
          assert.deepEqual(
            rows.map((r) => [r.code, r.ac, r.dr, r.cr]),
            [
              ['01', PARTIES.local.code, 0, 640],
              ['02', 'CASH', 640, 0],
            ],
          );
          // TR_CASH.cs:2753: opening the voucher shows its employee again.
          await openForm(page, '/txn/receipt');
          await loadReceipt(page, vchNo);
          assert.equal(await employee.inputValue(), EMP);
          return {
            observation: `blank employee refused (400); voucher ${vchNo} saved with EMP_CODE ${EMP} and shows it when opened`,
            expected: { refusal: EMPLOYEE_REQUIRED_MESSAGE, empCode: EMP },
            database: { before, stored, legs: rows },
            downstream: { empCode: stored[0]?.emp, legs: rows.length },
          };
        } finally {
          if (hadRow)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              'feature-e2e',
              previous,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              'feature-e2e',
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"=$2`,
            'feature-e2e',
            EMP,
          );
        }
      },
    ),
    C(
      'journey.receipt-then-payment',
      'T18',
      'mutation',
      'A 5,000 receipt and a 3,000 payment for the same party: the party moves by −2,000 and the cash by +2,000',
      async (ctx) => {
        const { page } = await ctx.session();
        const [party0, cash0] = [
          await partyBalance(ctx, PARTIES.local.code),
          await partyBalance(ctx, 'CASH'),
        ];
        await receipt(page, 5000);
        await enter(page, {
          path: '/txn/payment',
          party: PARTIES.local.code,
          amount: 3000,
          label: 'Save',
        });
        const [party1, cash1] = [
          await partyBalance(ctx, PARTIES.local.code),
          await partyBalance(ctx, 'CASH'),
        ];
        const delta = (a, b) => Math.round((a - b) * 100) / 100;
        assert.deepEqual([delta(party1, party0), delta(cash1, cash0)], [-2000, 2000]);
        return {
          observation: `party Δ ${delta(party1, party0)}, cash Δ ${delta(cash1, cash0)}`,
          expected: { partyDelta: -2000, cashDelta: 2000 },
          database: { party0, party1, cash0, cash1 },
          downstream: { partyDelta: delta(party1, party0) },
        };
      },
    ),
    C(
      'create.bank-receipt',
      'T02',
      'mutation',
      'Bank_Ledr (Ac_Ledr.cs:585-593): BANK REC posts 01 party CR / 02 bank DR the amount against the book slot 1; the Bank Received menu opens the BANK REC book (MDI_FORM.cs:8052-8099, B106)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openForm(page, '/txn/receipt?mode=BANK');
        assert.equal(await page.getByLabel('Mode', { exact: true }).inputValue(), 'bank');
        // B106: the menu opens the BANK REC book, which settles to its slot 1; there is no bank picker.
        assert.equal(
          await page.getByRole('combobox', { name: 'Configured book', exact: true }).inputValue(),
          BANK_RECEIPT_BOOK,
        );
        assert.equal(await page.getByLabel('Bank account', { exact: true }).count(), 0);
        await pickBankIfAsked(page);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 amount', { exact: true }).fill('2500');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await legs(ctx, BANK_RECEIPT_BOOK, vchNo);
        const shape = rows.map((r) => [r.code, r.ac, r.dr, r.cr]);
        assert.deepEqual(shape, [
          ['01', PARTIES.local.code, 0, 2500],
          ['02', BOOK_BANK, 2500, 0],
        ]);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(shape)}`,
          expected: '01 party CR / 02 bank DR 2,500',
          database: { legs: rows },
          downstream: { legs: shape.length },
        };
      },
    ),
    C(
      'create.cheque-receipt',
      'T02',
      'mutation',
      'Bank_Ledr (Ac_Ledr.cs:585-593) writes A.CHQ_NO on every leg of a cheque receipt',
      async (ctx) => {
        const { page } = await ctx.session();
        await openForm(page, '/txn/receipt?mode=BANK');
        await pickBankIfAsked(page);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Line 1 chq no', { exact: true }).fill('123456');
        await page.getByLabel('Line 1 amount', { exact: true }).fill('4000');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT right("LEDR_KEY",2) code,"AC_CODE" ac,coalesce("CHQ_NO",'') chq,"DR_AMT"::float dr,"CR_AMT"::float cr
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(
          rows.map((r) => [r.code, r.ac, r.chq, r.dr, r.cr]),
          [
            ['01', PARTIES.local.code, '123456', 0, 4000],
            ['02', BOOK_BANK, '123456', 4000, 0],
          ],
          JSON.stringify(rows),
        );
        return {
          observation: `voucher ${vchNo}: cheque 123456 on both legs`,
          expected: 'CHQ_NO 123456 on legs 01 and 02',
          database: { legs: rows },
          downstream: { legs: rows.length },
        };
      },
    ),
    C(
      'edit.multi-line-grid',
      'T09',
      'mutation',
      'TR_CASH DISPLAY_DATA opens a saved voucher into the grid whatever its row count (TR_CASH.cs:2742-2834) and Save in edit mode deletes the write set and writes the grid again (:2995-3069, :3217-3223): the edited grid is saved as PUT /receipts/multi/:vchNo, the voucher keeps its number, and the ledger follows the new grid (Cash_Ledr keys STR(SR_NO)+01/02, Ac_Ledr.cs:565-575)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await openForm(page, '/txn/receipt');
          const [{ top }] = await ctx.rows(
            `SELECT coalesce(max("VCH_NO"::int),0)::int top FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}'`,
          );
          const next = String(top + 1).padStart(5, '0');
          // B38, U116: the number the save will take is the box's value, as CLEAR_DATA writes it (TR_CASH.cs:2674-2683).
          await page.waitForFunction((n) => {
            const box = document.querySelector('[aria-label="Voucher No"]');
            return box?.getAttribute('placeholder') === n && box?.value === n;
          }, next);
          await newRow(page);
          const fillLine = async (n, party, amount, remark) => {
            const p = page.getByLabel(`Line ${n} party`, { exact: true });
            await p.fill(party);
            await p.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
            await p.press('Enter');
            await page.getByLabel(`Line ${n} amount`, { exact: true }).fill(amount);
            await page.getByLabel(`Line ${n} remark`, { exact: true }).fill(remark);
          };
          await fillLine(1, PARTIES.local.code, '600', 'FIRST');
          await fillLine(2, PARTIES.interState.code, '400', 'SECOND');
          const created = await save(page, 'Save', { keepMenu: true });
          assert.equal(created.status(), 201, await created.text());
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          assert.equal(next, vchNo, 'the Voucher No box showed the number the save took (B38)');
          // G101, U350: the save opens the Print Menu for the saved voucher (TR_CASH.cs:3103, :3262).
          const print = await printedFromMenu(page);
          assert.equal(new URL(print.url).searchParams.get('vchNo'), vchNo);
          assert.ok(print.html.includes('SECOND'), 'the print is the saved voucher');
          // B107: F1 in the voucher number box lists every CASH_DATA row (TR_CASH.cs:3406-3434).
          await page.getByLabel('Voucher No', { exact: true }).focus();
          await page.keyboard.press('F1');
          const f1 = page.getByRole('dialog', { name: 'Voucher help' });
          await f1.waitFor();
          const f1Rows = f1.locator('tbody tr', {
            has: page.getByRole('cell', { name: vchNo, exact: true }),
          });
          assert.equal(await f1Rows.count(), 2, 'one F1 line per grid row');
          assert.ok(
            (await f1Rows.nth(1).innerText()).includes('400.00'),
            'the second row shows its amount',
          );
          // HelpSelect = 0: the last line, the newest voucher's, is current (U380). Esc closes the list and changes nothing.
          assert.equal(
            await f1.locator('tbody tr').last().getAttribute('aria-selected'),
            'true',
            'the newest line is current',
          );
          await page.keyboard.press('Escape');
          await f1.waitFor({ state: 'detached' });
          const [a0, b0] = [
            await partyBalance(ctx, PARTIES.local.code),
            await partyBalance(ctx, PARTIES.interState.code),
          ];
          await loadReceipt(page, vchNo);
          assert.equal(
            await page.getByLabel('Line 1 amount', { exact: true }).inputValue(),
            '600.00',
          );
          assert.equal(
            await page.getByLabel('Line 2 remark', { exact: true }).inputValue(),
            'SECOND',
          );
          // Edit: line 1 600 -> 650, blank line 2, enter in its place the local party 125.
          await page.getByLabel('Line 1 amount', { exact: true }).fill('650');
          // Ctrl+D blanks the row in place after the question (TR_CASH.cs:2111-2124); the next entry goes into it.
          await removeRow(page, 2);
          assert.equal(await page.getByLabel('Line 2 amount', { exact: true }).inputValue(), '');
          await fillLine(2, PARTIES.local.code, '125', 'THIRD');
          assert.equal(
            (await page.getByLabel('Total amount', { exact: true }).innerText()).trim(),
            '775.00',
          );
          const response = await save(page, `Update #${vchNo}`);
          assert.equal(response.status(), 200, await response.text());
          const rows = await ctx.rows(
            `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,"IT_DESC" remark FROM "CASH_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(rows, [
            { sr: 1, ac: PARTIES.local.code, amt: 650, remark: 'FIRST' },
            { sr: 2, ac: PARTIES.local.code, amt: 125, remark: 'THIRD' },
          ]);
          const ledger = await legs(ctx, RECEIPT_BOOK, vchNo);
          assert.deepEqual(
            ledger.map((r) => [r.code, r.ac, r.dr, r.cr]),
            [
              ['01', PARTIES.local.code, 0, 650],
              ['02', 'CASH', 650, 0],
              ['01', PARTIES.local.code, 0, 125],
              ['02', 'CASH', 125, 0],
            ],
          );
          const [a1, b1] = [
            await partyBalance(ctx, PARTIES.local.code),
            await partyBalance(ctx, PARTIES.interState.code),
          ];
          const d = (x, y) => Math.round((x - y) * 100) / 100;
          assert.deepEqual(
            [d(a1, a0), d(b1, b0)],
            [-175, 400],
            'local owes 175 less, interstate 400 more',
          );
          // B105: Vch_Remark(…,3) writes one REMARK_DATA row per remarked grid row (Ac_Tax.cs:684-686).
          const remarks = await ctx.rows(
            `SELECT "SR_NO"::int sr,"AC_CODE" ac,"VCH_REMARK" r FROM "REMARK_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(remarks, [
            { sr: 1, ac: PARTIES.local.code, r: 'FIRST' },
            { sr: 2, ac: PARTIES.local.code, r: 'THIRD' },
          ]);
          // B104: New clears the loaded grid (CLEAR_DATA, TR_CASH.cs:2605-2673); a save then refuses an empty grid.
          await loadReceipt(page, vchNo); // the edit above cleared the screen already
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          assert.equal(await page.getByLabel('Line 1 amount', { exact: true }).inputValue(), '');
          assert.equal(await page.getByLabel('Line 2 amount', { exact: true }).count(), 0);
          await page.getByRole('button', { name: 'Save', exact: true }).click();
          await page
            .getByText('Please Insert Party and Amount and try.....', { exact: true })
            .waitFor();
          return {
            observation: `voucher ${vchNo} edited: ${JSON.stringify(rows)}`,
            expected: 'two rows 650 + 125, interstate line reversed',
            database: { rows, ledger },
            downstream: { localDelta: d(a1, a0), interStateDelta: d(b1, b0) },
          };
        } finally {
          await page.setViewportSize({ width: 1600, height: 1000 });
        }
      },
    ),
    C(
      'edit.payment-has-no-false-banner',
      'T09',
      'mutation',
      'TR_CASH edits a saved payment like a receipt (TR_CASH.cs:2995-3069); the screen sends PUT /payments/:vchNo and no longer claims editing is unavailable',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await enter(page, {
          path: '/txn/payment',
          party: PARTIES.local.code,
          amount: 900,
          label: 'Save',
        });
        await openForm(page, '/txn/payment');
        const row = await recentRow(page, vchNo);
        await row.getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        assert.equal(await page.getByText(/edit is not available/i).count(), 0, 'no false banner');
        await page.getByLabel('Line 1 amount', { exact: true }).fill('950');
        await page.getByLabel('Line 1 remark', { exact: true }).fill('E2E NARRATION');
        const response = await save(page, `Update #${vchNo}`);
        assert.equal(response.status(), 200, await response.text());
        const [r] = await ctx.rows(
          `SELECT "REC_AMT"::float amt,"IT_DESC" remark FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${PAYMENT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(r, { amt: 950, remark: 'E2E NARRATION' });
        return {
          observation: `payment ${vchNo} updated to 950 with its narration`,
          expected: { amt: 950, remark: 'E2E NARRATION' },
          database: { row: r },
          downstream: { amount: r.amt },
        };
      },
    ),
    C(
      'entry.bank-grid-cells-cheques-and-copies',
      'T02',
      'mutation',
      'TR_CASH bank grid (TR_CASH.cs:1754-1772): Chq No, Clearing Dt, Amount, Charges, Kasar, Remark per row, plus the Chq Ac Name and Bank Name boxes (:3699-3736); Bank_Ledr payment legs 07/08 and the charges legs 11/12 (Ac_Ledr.cs:585-610); btnChqPrint prints ChqPrint<book>, one cheque per CASH_DATA row (:3641-3697); the Print Menu prints a copy per ticked box with its caption (:3330-3348)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await openForm(page, '/txn/payment?mode=BANK');
          await pickBankIfAsked(page);
          await newRow(page);
          for (const h of ['Chq No', 'Clearing Dt', 'Charges'])
            await page.getByRole('columnheader', { name: h, exact: true }).waitFor();
          const voucherDate = isoOfBox(
            await page.getByLabel('Voucher date', { exact: true }).inputValue(),
          );
          // Both grid rows open with the voucher date in Clearing Dt (CommPassAdd, TR_CASH.cs:1861-1868; U241).
          for (const n of [1, 2])
            assert.equal(
              isoOfBox(
                await page.getByLabel(`Line ${n} clearing date`, { exact: true }).inputValue(),
              ),
              voucherDate,
            );
          const clearing = new Date(`${voucherDate}T00:00:00Z`);
          clearing.setUTCDate(clearing.getUTCDate() + 5);
          const clr = clearing.toISOString().slice(0, 10);
          const fillLine = async (n, party, cells) => {
            const p = page.getByLabel(`Line ${n} party`, { exact: true });
            await p.fill(party);
            await p.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
            await p.press('Enter');
            for (const [label, value] of Object.entries(cells))
              await page.getByLabel(`Line ${n} ${label}`, { exact: true }).fill(value);
          };
          await fillLine(1, PARTIES.local.code, {
            'chq no': '100201',
            'clearing date': clr,
            amount: '1500',
            charges: '12.5',
            remark: 'BANK LINE 1',
          });
          await page.getByLabel('Row chq ac name', { exact: true }).fill('E2E PAYEE ONE');
          await page.getByLabel('Row bank name', { exact: true }).fill('E2E BANK ONE');
          await fillLine(2, PARTIES.interState.code, {
            'chq no': '100202',
            amount: '2250.25',
            remark: 'BANK LINE 2',
          });
          assert.equal(
            await page.getByLabel('Row chq ac name', { exact: true }).inputValue(),
            PARTIES.interState.name,
            'the Chq Ac Name box is filled with the account name (TR_CASH.cs:2299)',
          );
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px at 1366x768`);
          const response = await save(page, 'Save');
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const rows = await ctx.rows(
            `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,"BANK_CHARGES"::float chg,"KASAR_AMT"::float kasar,
                    "CHQ_NO" chq,left("CLR_DATE"::text,10) clr,"IT_DESC" remark,"CHQ_PRINT_NAME" cpn,"BANK_NAME" bank
               FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_PAYMENT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(rows, [
            {
              sr: 1,
              ac: PARTIES.local.code,
              amt: 1500,
              chg: 12.5,
              kasar: 0,
              chq: '100201',
              clr,
              remark: 'BANK LINE 1',
              cpn: 'E2E PAYEE ONE',
              bank: 'E2E BANK ONE',
            },
            {
              sr: 2,
              ac: PARTIES.interState.code,
              amt: 2250.25,
              chg: 0,
              kasar: 0,
              chq: '100202',
              clr: voucherDate,
              remark: 'BANK LINE 2',
              cpn: PARTIES.interState.name,
              bank: '',
            },
          ]);
          const ledger = await ctx.rows(
            `SELECT btrim(substr("LEDR_KEY",22)) k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_PAYMENT_BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          assert.deepEqual(
            ledger.map((r) => [r.k, r.ac, r.dr, r.cr]),
            [
              ['107', PARTIES.local.code, 1500, 0],
              ['108', BOOK_BANK, 0, 1500],
              ['111', BOOK_BANK, 0, 12.5],
              // B117: slot 3 of the provisioned BANK PAY book is its bank charges account (Ac_Ledr.cs:609).
              ['112', BANK_CHARGES_AC, 12.5, 0],
              ['207', PARTIES.interState.code, 2250.25, 0],
              ['208', BOOK_BANK, 0, 2250.25],
            ],
          );
          // Reopen: every bank cell comes back, and the saved voucher prints its cheques and a labelled copy.
          await openForm(page, '/txn/payment?mode=BANK');
          await loadReceipt(page, vchNo);
          assert.equal(
            await page.getByLabel('Line 1 chq no', { exact: true }).inputValue(),
            '100201',
          );
          assert.equal(
            isoOfBox(await page.getByLabel('Line 1 clearing date', { exact: true }).inputValue()),
            clr,
          );
          // V16-05: a row saved on the voucher date shows it again (TR_CASH.cs:2821).
          assert.equal(
            isoOfBox(await page.getByLabel('Line 2 clearing date', { exact: true }).inputValue()),
            voucherDate,
          );
          assert.equal(
            await page.getByLabel('Line 1 charges', { exact: true }).inputValue(),
            '12.50',
          );
          const fetchPopup = async (button, pattern, within = page) => {
            const req = page
              .context()
              .waitForEvent('request', (r) => pattern.test(r.url()), { timeout: 15_000 });
            const [popup] = await Promise.all([
              page.waitForEvent('popup'),
              within.getByRole('button', { name: button, exact: true }).click(),
            ]);
            const url = (await req).url();
            const res = await page.request.get(url);
            await popup.close();
            assert.equal(res.status(), 200);
            return { url, html: await res.text() };
          };
          const cheques = await fetchPopup('Print Cheques', /\/api\/finance\/cheque-print\?/);
          assert.equal((cheques.html.match(/class="chq"/g) ?? []).length, 2, 'one cheque per row');
          for (const text of [
            'E2E PAYEE ONE',
            'ONE THOUSAND FIVE HUNDRED RUPEES ONLY',
            '2,250.25',
            'Chq: 100202',
          ])
            assert.ok(cheques.html.includes(text), `the cheques show ${text}`);
          await page.getByRole('button', { name: 'Print', exact: true }).click();
          const menu = page.getByRole('dialog', { name: 'Print Menu' });
          await menu.getByLabel('Original', { exact: true }).check();
          await menu.getByLabel('Duplicate', { exact: true }).uncheck();
          await menu.getByLabel('Triplicate', { exact: true }).check();
          const copy = await fetchPopup('Print', /\/api\/finance\/payment-voucher\?/, menu);
          assert.ok(copy.url.endsWith('&copies=OT'), copy.url);
          assert.ok(
            copy.html.indexOf('ORIGINAL FOR RECIPIENT') > 0 &&
              copy.html.indexOf('ORIGINAL FOR RECIPIENT') <
                copy.html.indexOf('TRIPLICATE FOR TRANSPORTER'),
            'one copy per ticked box, each with its caption',
          );
          assert.ok(!copy.html.includes('DUPLICATE FOR SUPPLIER'));
          return {
            observation: `voucher ${vchNo}: 2 rows, ${ledger.length} legs, 2 cheques, original and triplicate print`,
            expected: 'bank grid cells saved, reopened, printed',
            database: { rows, ledger },
            downstream: { cheques: 2 },
            output: Buffer.from(cheques.html),
          };
        } finally {
          await page.setViewportSize({ width: 1600, height: 1000 });
        }
      },
    ),
    C(
      'delete.unknown-rights-ask',
      'T10',
      'refusal',
      'B394 (as B393 on the voucher screens): when the read of the session rights (/me) fails, the Cash/Bank Delete does not say "You Have No Rights....." on its own; it asks "Are You Sure To Delete This Voucher now?" (TR_CASH.cs:3207-3215) and the route decides: for a clerk without FRM_DELETE it refuses 403 and the voucher and its legs stay',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await receipt(admin.page, 432);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Transaction','Cash Received','Y','Y','N','Y')`,
          ctx.tenantId,
          USERS.clerk.user,
        );
        try {
          const before = await legs(ctx, RECEIPT_BOOK, vchNo);
          const clerk = await ctx.session(as(USERS.clerk.user));
          // One lost answer in a session that runs: the layout reads /me first, then the screen opens by its menu link
          // (a client navigation) while its own rights read fails.
          await clerk.page.goto('/dashboard');
          const link = clerk.page.locator('nav a[href="/txn/receipt"]');
          await link.waitFor();
          const answer = await withoutRights(clerk.page, async () => {
            await link.click();
            await clerk.page.getByLabel('Line 1 party', { exact: true }).waitFor();
            await loadReceipt(clerk.page, vchNo);
            const asked = acceptQuestions(clerk.page);
            const { response } = await deleteLoaded(clerk.page, vchNo);
            return { asked, status: response.status() };
          });
          const after = await legs(ctx, RECEIPT_BOOK, vchNo);
          const observation = `asked ${JSON.stringify(answer.asked.slice(0, 1))}; route ${answer.status}; legs ${before.length} -> ${after.length}`;
          const expected = `asked ["Are You Sure To Delete This Voucher now?"]; route 403; legs ${before.length} -> ${before.length}`;
          assert.equal(observation, expected);
          assert.deepEqual(after, before);
          return { observation, expected, database: { before, after } };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Cash Received'`,
            ctx.tenantId,
            USERS.clerk.user,
          );
        }
      },
    ),
    ...zoomCases,
    ...bankEntryCases,
    ...bankDeleteCases,
    ...win2Cases,
    ...win2KeyCases,
    ...formRowCases,
    ...finalQa2Cases,
    ...desktopRuleCases,
    ...desktopFormCases,
    ...lateAnswerCases,
  ],
};
