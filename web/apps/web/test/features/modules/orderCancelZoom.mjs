import assert from 'node:assert/strict';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';

/**
 * Order Cancel opened from the Ledger Report (G110). RP_LEDR's double click opens TR_SL_ORD_ADJ for an ORDER CANCEL book
 * (RP_LEDR.cs:10809-10815) with the row's book and number in DC_Main.CurBook / CurBookVch; TR_SL_ORD_ADJ_Activated
 * writes the number into the box, shows the voucher and puts the cursor in the date (TR_SL_ORD_ADJ.cs:3863-3871). Part
 * of the `order-cancel` feature, run with orderCancel.mjs, which passes its own helpers in so that module does not
 * grow. The order and its cancel are saved through the screens first.
 */
export const zoomCases = ({ C, createOrder, create, label, BOOK, CUSTOMER }) => [
  C(
    'zoom.ledger-opens-order-cancel',
    'T05',
    'read-only',
    'RP_LEDR.cs:10809 ORDER CANCEL -> TR_SL_ORD_ADJ: the Ledger Detail row of the refund (Order_Adj_Ledr debits the customer, Ac_Ledr.cs:928-937) opens Order Cancel on the voucher, the cursor in the date (TR_SL_ORD_ADJ.cs:3863-3871). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const ordNo = await createOrder(page, { advance: 700 });
      const vchNo = await create(page, [{ ordNo }]);
      const url = await zoomFromLedger(ctx, page, { account: CUSTOMER.code, book: BOOK, vchNo });
      assert.equal(url.pathname, '/txn/order-cancel');
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), BOOK);
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: '#order-cancel-date',
      });
      const shown = {
        voucherNo: await page.locator('#order-cancel-vch-no').inputValue(),
        ordNo: await label(page, 'OrdNo row 1').inputValue(),
        adj: Number(await label(page, 'AdjAmt row 1').inputValue()),
      };
      assert.deepEqual(shown, { voucherNo: vchNo, ordNo, adj: 700 });
      await ctx.shot(page, 'zoom-order-cancel-1366x768');
      // The form closes after the save and the report is back (:3672-3677).
      await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).click();
      await page.waitForURL((address) => address.pathname !== '/txn/order-cancel');
      return {
        observation: `Ledger row ${BOOK} ${vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}, cursor in the date`,
        expected: { path: '/txn/order-cancel', ...shown },
      };
    },
  ),
];
