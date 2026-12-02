import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';
import { BOOK, C, enter, label } from './contraEntryShared.mjs';

/**
 * Contra Entry opened from the Ledger Report (G110). RP_LEDR's double click opens TR_CONTRA for a CONTRA book
 * (RP_LEDR.cs:10781-10787) with the row's book and number in DC_Main.CurBook / CurBookVch; TR_CONTRA_Activated writes
 * the number into Voucher No, shows the voucher and puts the cursor in the date (TR_CONTRA.cs:3113-3121). Part of the
 * `contra` feature, run with contraEntry.mjs, whose cases run on an outward book (Contra_Ledr posts the ledger only
 * then, Ac_Ledr.cs:842-844). The voucher is saved through the screen first.
 */
export const zoomCases = [
  C(
    'zoom.ledger-opens-contra',
    'T05',
    'read-only',
    'RP_LEDR.cs:10781 CONTRA -> TR_CONTRA: the Ledger Detail row opens Contra Entry on the voucher, the cursor in the date (TR_CONTRA.cs:3113-3121)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await enter(page, [
        { crdr: 'DR', account: PARTIES.local.code, amount: 321 },
        { crdr: 'CR', account: PARTIES.bank.code, amount: 321 },
      ]);
      const url = await zoomFromLedger(ctx, page, {
        account: PARTIES.local.code,
        book: BOOK,
        vchNo,
      });
      assert.equal(url.pathname, '/txn/contra');
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), BOOK);
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: '[aria-label="Voucher date"]',
      });
      const shown = {
        voucherNo: await label(page, 'Voucher No').inputValue(),
        rows: [
          [
            await label(page, 'Account row 1').inputValue(),
            Number(await label(page, 'Amount row 1').inputValue()),
          ],
          [
            await label(page, 'Account row 2').inputValue(),
            Number(await label(page, 'Amount row 2').inputValue()),
          ],
        ],
      };
      assert.deepEqual(shown, {
        voucherNo: vchNo,
        rows: [
          [PARTIES.local.code, 321],
          [PARTIES.bank.code, 321],
        ],
      });
      await ctx.shot(page, 'zoom-contra-1366x768');
      return {
        observation: `Ledger row ${BOOK} ${vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}, cursor in the date`,
        expected: { path: '/txn/contra', ...shown },
      };
    },
  ),
];
