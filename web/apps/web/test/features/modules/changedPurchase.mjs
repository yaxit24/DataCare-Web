import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { changedEqualsFresh, saveScreen, withInstallerSettings } from './changedVoucherShared.mjs';
import { newRow } from './gridRows.mjs';
import { deletePurchase } from './inventoryFlows.mjs';
import { purchaseInvoiceSetup } from './purchaseInvoice.mjs';

const { openPurchase, pickSupplier, fillLine, loadVoucher } = purchaseInvoiceSetup;

const LINE = {
  item: ITEMS.gold.code,
  ...{ pcs: '2', gross: '10', net: '9.5', touch: '91.6', west: '1' },
  ...{ rate: '6000', lType: 'G', making: '100', withStock: 'Y' },
};
const LINE_B = { ...LINE, pcs: '1', gross: '6', net: '6', rate: '6100' };

const voucher = (ctx, type) => ({
  open: openPurchase,
  type,
  save: (page) =>
    saveScreen(page, /^\/api\/purchases?(\/\d+)?$/, () =>
      page.locator('form [data-save-mnemonic]').first().click(),
    ),
  load: loadVoucher,
  remove: (page, no) => deletePurchase(ctx, page, no),
  clear: async (page, left) => {
    for (const { VCH_NO: no } of left.PR_DATA ?? []) await deletePurchase(ctx, page, no);
  },
});
const purchase = (line) => async (page) => {
  await pickSupplier(page, PARTIES.local.code);
  await fillLine(page, 0, line);
};
/** What a voucher is found by, not a value of it. */
const OWN = /^(Voucher No|Vch No|Book|Configured book|Year|Location)/;
const compare =
  (line, options = {}) =>
  (ctx) =>
    withInstallerSettings(ctx, async () => {
      const { page } = await ctx.session();
      return changedEqualsFresh(
        ctx,
        page,
        voucher(ctx, purchase(line)),
        {},
        { auto: OWN, ...options },
      );
    });

export const changedPurchaseCases = (C) => [
  C(
    'purchase.every-box',
    compare(LINE, {
      ci: [
        'Rate row 1',
        'L Rate row 1 emptied',
        'L Type row 1',
        'Item Name row 1 emptied',
        'search items… (F1) another',
        'Credit Days filled, then emptied',
      ],
    }),
  ),
  C(
    'purchase.line-added-later',
    compare(LINE, {
      ci: ['Rate row 2', 'Oth Amt row 2 filled, then emptied'],
      later: async (page) => {
        await newRow(page, page.getByTestId('purchase-line-grid').first());
        await fillLine(page, 1, LINE_B);
      },
    }),
  ),
];
