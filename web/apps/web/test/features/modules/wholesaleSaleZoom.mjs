import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';

/**
 * Wh Sales opened from the Ledger Report (G110). RP_LEDR's double click opens TR_WH_SALE for a WH SALES or RATE CUT
 * book (RP_LEDR.cs:10774-10780) with the row's book and number in DC_Main.CurBook / CurBookVch; TR_WH_SALE_Activated
 * writes the number into the box, shows the voucher and puts the cursor in the date (TR_WH_SALE.cs:13894-13903). Part
 * of the `wholesale-sale` feature, run with wholesaleSale.mjs, which passes its own helpers in (that module may not
 * grow, engineering-standards §9). The voucher is saved through the screen first.
 */
export const zoomCases = ({ C, open, seedTag, sell, voucherOf, BOOK }) => [
  C(
    'zoom.ledger-opens-wh-sale',
    'T05',
    'read-only',
    "WHS-400, RP_LEDR.cs:10774 WH SALES -> TR_WH_SALE: the party's Ledger Detail row opens Wh Sales on the voucher, the cursor in the date (TR_WH_SALE.cs:13894-13903). Dated today, inside the Ledger's own From/To (RP_LEDR.cs:4595-4596). At 1366x768.",
    async (ctx) => {
      const t = await seedTag(ctx);
      const { page } = await open(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      const response = await sell(page, {
        tag: t.tag,
        cutFine: t.fine,
        cash: 59540,
        date: businessToday(),
      });
      assert.equal(response.status(), 201, await response.text());
      const vchNo = await voucherOf(response);
      const url = await zoomFromLedger(ctx, page, {
        account: PARTIES.local.code,
        book: BOOK,
        vchNo,
      });
      assert.equal(url.pathname, '/txn/wholesale-sale');
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), BOOK);
      await zoomedVoucherShown(page, {
        shown: page.getByTestId('wholesale-sale-status').getByText(`Loaded voucher ${vchNo}`),
        date: '#wholesale-sale-date',
      });
      const shown = {
        voucherNo: await page.getByLabel('Voucher No', { exact: true }).inputValue(),
        party: await page.getByLabel('Party', { exact: true }).inputValue(),
        tag: await page.getByLabel('TagNo Issue line 1', { exact: true }).inputValue(),
      };
      assert.deepEqual(shown, { voucherNo: vchNo, party: PARTIES.local.code, tag: t.tag });
      await ctx.shot(page, 'zoom-wh-sale-1366x768');
      // WHS-400: FormVchNo set, the save closes the form and prints nothing (:13421-13425).
      await page.getByRole('button', { name: 'Update', exact: true }).click();
      await page.waitForURL((at) => at.pathname !== '/txn/wholesale-sale');
      assert.equal(await page.getByTestId('wholesale-sale-saved-print').count(), 0);
      return {
        observation: `Ledger row ${BOOK} ${vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}, cursor in the date`,
        expected: { path: '/txn/wholesale-sale', ...shown },
      };
    },
  ),
];
