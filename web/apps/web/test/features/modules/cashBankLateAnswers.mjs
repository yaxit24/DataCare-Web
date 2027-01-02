import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import {
  BANK_PAYMENT_BOOK,
  BANK_RECEIPT_BOOK,
  C,
  PAYMENT_BOOK,
  RECEIPT_BOOK,
  openForm,
} from './cashBankSupport.mjs';
import { sameWithLateAnswers, voucherRows } from './lateAnswers.mjs';

/**
 * U498 on Cash and Bank Received and Payment (TR_CASH): `tAcCode` is looked up inside the key's own handler (TEXT_ENTRY_KeyDown,
 * TR_CASH.cs:2222-2302), so what is typed meanwhile waits in the message queue. The machine is lateAnswers.mjs.
 */
const voucher = (path, book) => ({
  open: async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openForm(page, path);
    return page;
  },
  save: async (page) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          /\/api\/(receipts|payments)(\/multi)?$/.test(new URL(r.url()).pathname),
      ),
      page.getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  },
  read: (ctx, no) => voucherRows(ctx, ['CASH_DATA', 'AC_DATA'], book, no),
  remove: async (ctx, page, no) => {
    const me = await (await page.request.get('/api/me')).json();
    const gone = await page.request.delete(
      `/api/${path.includes('receipt') ? 'receipts' : 'payments'}/${no}`,
      {
        headers: {
          'x-session-context-id': me.context.sessionId,
          'x-session-context-epoch': String(me.context.contextEpoch),
        },
        data: { coBook: book },
      },
    );
    assert.equal(gone.status(), 200, await gone.text());
  },
});
const answer = (held) => ({
  observation: `saved each time alike: ${JSON.stringify(held.rows.CASH_DATA)}`,
  expected: { same: held.delays },
  database: held.rows,
  downstream: { ledger: held.rows.AC_DATA },
});
const [A, B] = [PARTIES.local.code, PARTIES.interState.code];

export const lateAnswerCases = [
  C(
    'late-answers.cash-keys',
    'T03',
    'mutation',
    'U498. TR_CASH.cs:2222-2326: a Cash Received of two parties by keys alone is the same voucher with every answer 60, 120 or 300 ms late, 2 s late, and in the reverse order',
    async (ctx) =>
      answer(
        await sameWithLateAnswers(ctx, {
          ...voucher('/txn/receipt', RECEIPT_BOOK),
          parts: [
            { click: 'Line 1 party', text: A },
            { text: 'FOR THE OLD BILL', key: 'Enter' },
            { text: '5000', key: 'Enter' },
            { text: '12.5', key: 'Enter' },
            { text: B, key: 'Enter' },
            { text: 'SECOND', key: 'Enter' },
            { text: '750', key: 'Enter' },
          ],
        }),
      ),
  ),
  C(
    'late-answers.bank-keys',
    'T03',
    'mutation',
    'U498. TR_CASH.cs:2222-2326, :3699-3797: a Bank Received by keys alone, through It Desc, Bank Name, Chq Ac Name, Chq No, Clearing Dt and Charges, is the same voucher at every delay',
    async (ctx) =>
      answer(
        await sameWithLateAnswers(ctx, {
          ...voucher('/txn/receipt?mode=BANK', BANK_RECEIPT_BOOK),
          parts: [
            { click: 'Line 1 party', text: A },
            {
              walk: {
                'Row it desc': 'BY CHEQUE',
                'Row bank name': 'STATE BANK',
                'Line 1 chq no': '004411',
                'Line 1 amount': '8000',
                'Line 1 charges': '25',
              },
              until: 'Line 1 kasar',
            },
          ],
        }),
      ),
  ),
  C(
    'late-answers.payment-mouse',
    'T03',
    'mutation',
    'U498. The same with the mouse: the cursor leaves the account before its answer, and the Ac Name typed over it meanwhile stays (TR_CASH.cs:1940-1943, :2275-2300)',
    async (ctx) => {
      const held = await sameWithLateAnswers(ctx, {
        ...voucher('/txn/payment', PAYMENT_BOOK),
        parts: [
          { click: 'Line 1 party', text: A, key: null },
          { click: 'Line 1 name', text: 'OWN NAME', key: null },
          { click: 'Line 1 amount', text: '2500', key: null },
          { click: 'Line 1 remark', text: 'WAGES', key: null },
        ],
      });
      assert.match(held.rows.CASH_DATA[0], /OWN NAME/);
      return answer(held);
    },
  ),
  C(
    'late-answers.bank-payment-mouse',
    'T03',
    'mutation',
    'U498. Bank Payment with the mouse: the payee of the cheque follows the account (TR_CASH.cs:2297-2300) at every delay',
    async (ctx) =>
      answer(
        await sameWithLateAnswers(ctx, {
          ...voucher('/txn/payment?mode=BANK', BANK_PAYMENT_BOOK),
          parts: [
            { click: 'Line 1 party', text: B, key: null },
            { click: 'Line 1 chq no', text: '778899', key: null },
            { click: 'Line 1 amount', text: '1200', key: null },
            { click: 'Line 1 charges', text: '15', key: null },
          ],
        }),
      ),
  ),
  C(
    'late-answers.mode-list',
    'T03',
    'read-only',
    'U498. Mode (card and UPI, D17) by its letter, behind an account that is still looked up: U gives UPI, soon or late',
    async (ctx) => {
      const seen = {};
      for (const ms of [0, 120, 300, 2000]) {
        const { page } = await ctx.session();
        await openForm(page, '/txn/receipt');
        await page.route(
          (url) => url.pathname.startsWith('/api/lookup/'),
          async (route) => {
            await new Promise((done) => setTimeout(done, ms));
            await route.continue().catch(() => undefined);
          },
        );
        await page.getByLabel('Line 1 party', { exact: true }).click();
        await page.keyboard.type(A, { delay: 20 });
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('u');
        const mode = page.getByLabel('Mode', { exact: true });
        for (let i = 0; i < 80 && (await mode.inputValue()) !== 'upi'; i++)
          await page.waitForTimeout(50);
        seen[ms] = await mode.inputValue();
        await page.close();
      }
      assert.deepEqual(seen, { 0: 'upi', 120: 'upi', 300: 'upi', 2000: 'upi' });
      return { observation: JSON.stringify(seen), expected: 'upi at every delay' };
    },
  ),
];
