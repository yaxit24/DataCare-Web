import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';
import {
  BANK_PAYMENT_BOOK,
  C,
  RECEIPT_BOOK,
  openForm,
  pickParty,
  receipt,
  save,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank opened from the Ledger Report (G110). RP_LEDR's double click opens TR_CASH for the CASH REC, CASH PAY,
 * BANK REC and BANK PAY books (RP_LEDR.cs:10746-10773) with the row's book and number in DC_Main.CurBook / CurBookVch;
 * TR_CASH_Activated writes the number into Voucher No, shows the voucher and puts the cursor in the date
 * (TR_CASH.cs:3384-3392). Part of the `cash-bank` feature, run with cashBank.mjs; apart from it so that module, over the
 * size limit, does not grow. The vouchers are saved through the screen first.
 */
const DATE = '[aria-label="Voucher date"]';
const box = (page, label) => page.getByLabel(label, { exact: true }).inputValue();

export const zoomCases = [
  C(
    'zoom.ledger-opens-cash-received',
    'T05',
    'read-only',
    "RP_LEDR.cs:10746 CASH REC -> TR_CASH (the web company's Cash Received book is RCT, MAIN_BOOK RECEIPT): the Ledger Detail row opens Cash Received on the voucher, the cursor in the date (TR_CASH.cs:3384-3392)",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await receipt(page, 4321);
      const url = await zoomFromLedger(ctx, page, {
        account: PARTIES.local.code,
        book: RECEIPT_BOOK,
        vchNo,
      });
      assert.equal(url.pathname, '/txn/receipt');
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), RECEIPT_BOOK);
      assert.equal(url.searchParams.get('mode'), null, 'a cash book opens in cash mode');
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: DATE,
      });
      const shown = {
        book: await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .inputValue(),
        voucherNo: await box(page, 'Voucher No'),
        party: await box(page, 'Line 1 party'),
        amount: Number(await box(page, 'Line 1 amount')),
      };
      assert.deepEqual(shown, {
        book: RECEIPT_BOOK,
        voucherNo: vchNo,
        party: PARTIES.local.code,
        amount: 4321,
      });
      await ctx.shot(page, 'zoom-cash-received-1366x768');
      return {
        observation: `Ledger row ${RECEIPT_BOOK} ${vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}, cursor in the date`,
        expected: { path: '/txn/receipt', ...shown },
      };
    },
  ),
  C(
    'zoom.ledger-opens-bank-payment',
    'T05',
    'read-only',
    'RP_LEDR.cs:10767 BANK PAY -> TR_CASH: the Ledger Detail row opens Bank Payment (the payment screen in bank mode, MDI_FORM.cs:8052-8099) on the voucher in its BANK PAY book, the cursor in the date (TR_CASH.cs:3384-3392)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openForm(page, '/txn/payment?mode=BANK');
      await pickParty(page, PARTIES.local.code);
      await page.getByLabel('Line 1 chq no', { exact: true }).fill('445566');
      await page.getByLabel('Line 1 amount', { exact: true }).fill('1234');
      const response = await save(page, 'Save');
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const url = await zoomFromLedger(ctx, page, {
        account: PARTIES.local.code,
        book: BANK_PAYMENT_BOOK,
        vchNo,
      });
      assert.equal(url.pathname, '/txn/payment');
      assert.equal(url.searchParams.get('mode'), 'BANK');
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), BANK_PAYMENT_BOOK);
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: DATE,
      });
      const shown = {
        mode: await box(page, 'Mode'),
        book: await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .inputValue(),
        voucherNo: await box(page, 'Voucher No'),
        party: await box(page, 'Line 1 party'),
        cheque: await box(page, 'Line 1 chq no'),
        amount: Number(await box(page, 'Line 1 amount')),
      };
      assert.deepEqual(shown, {
        mode: 'bank',
        book: BANK_PAYMENT_BOOK,
        voucherNo: vchNo,
        party: PARTIES.local.code,
        cheque: '445566',
        amount: 1234,
      });
      return {
        observation: `Ledger row ${BANK_PAYMENT_BOOK} ${vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}, cursor in the date`,
        expected: { path: '/txn/payment', mode: 'BANK', ...shown },
      };
    },
  ),
];
