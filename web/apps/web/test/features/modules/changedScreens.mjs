import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { pick } from '../fixtures/pickers.mjs';
import { openForm, pickParty } from './cashBankSupport.mjs';
import { changedEqualsFresh, saveScreen, withInstallerSettings } from './changedVoucherShared.mjs';
import { DEPOSIT, fillRow, openContra } from './contraEntryShared.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

const pressSave = (page) => page.locator('[data-save-mnemonic]').click({ timeout: 5000 });

/** Voucher No with Load where the screen has that button, else Enter. */
async function loadByNumber(page, no) {
  await fillVoucherNo(page, no);
  const button = page.getByRole('button', { name: 'Load', exact: true });
  if (await button.count()) await button.first().click();
  else await page.getByLabel('Voucher No', { exact: true }).press('Enter');
  await page.getByRole('button', { name: /^Update/ }).waitFor();
}

/** E9 on the voucher screens that share the action bar: Save, Delete and the Voucher No box with Enter. */
const bar = ({ open, type, api, table, load = loadByNumber, press = pressSave, remove: own }) => {
  const pressDelete = async (page, no) => {
    await open(page);
    await load(page, no);
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'DELETE'),
      page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
    ]);
    if (!answer.ok()) throw new Error(`delete ${no}: ${await answer.text()}`);
  };
  const remove = own ?? pressDelete;
  return {
    ...{ open, type, load, remove },
    save: (page) => saveScreen(page, api, () => press(page)),
    clear: async (page, left) => {
      for (const no of new Set((left[table] ?? []).map((row) => row.VCH_NO)))
        await remove(page, no);
    },
  };
};

/** What a voucher is found by, not a value of it. */
export const OWN =
  /^(Voucher No|Vch No|Book|Configured book|Year|Location|Order number|Order date)/;
export const everyBox =
  (screen, { changes = {}, ...options } = {}) =>
  (ctx) =>
    withInstallerSettings(ctx, async () => {
      const { page } = await ctx.session();
      return changedEqualsFresh(ctx, page, bar(screen), changes, { auto: OWN, ...options });
    });

const wholesale = {
  open: async (page) => {
    await page.goto('/txn/wholesale-sale');
    const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
    for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
  },
  type: async (page) => {
    const box = (name) => page.getByLabel(name, { exact: true });
    await pick(page, 'Party', PARTIES.local.code);
    await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
    await box('Pcs Issue line 1').fill('2');
    await box('GrWt Issue line 1').fill('10');
    await box('Touch Issue line 1').fill('91.6');
    await box('1gm Rate').fill('6500');
    await box('Ac Fine Cr').fill('5');
    await box('Received Cash Amt').fill('1000');
  },
  api: /^\/api\/wholesale-sales(\/\d+)?$/,
  table: 'RATE_CUT_DATA',
};
const money = (path, api) => ({
  open: (page) => openForm(page, path),
  type: async (page) => {
    await pickParty(page, PARTIES.local.code);
    await page.getByLabel('Line 1 amount', { exact: true }).fill('5000');
  },
  api,
  table: 'CASH_DATA',
});
const contra = {
  open: openContra,
  type: async (page) => {
    for (const [i, row] of DEPOSIT.entries()) await fillRow(page, i + 1, row);
  },
  api: /^\/api\/contra(\/\d+)?$/,
  table: 'CONTRA_DATA',
};

/**
 * The rate-cut boxes: a reopened voucher starts from its stored fine, amount and rate (OldAcCrFine, OldFineRate and so on).
 * The line's boxes: DISPLAY_DATA fills the worked cell and the figure it was worked from (:12450-12506), and emptying the
 * source leaves the worked cell (CommPassTotal); a ghat % is saved as its weight only.
 */
const WH_KEEPS = {
  'Ac Amt Dr': 'TR_WH_SALE.cs:15853-15884',
  'Ac Amt Dr emptied': 'TR_WH_SALE.cs:15853-15884',
  'Ac Fine Cr': 'TR_WH_SALE.cs:15886-15917',
  'Ac Fine Cr emptied': 'TR_WH_SALE.cs:15886-15917',
  'Convrt Rate': 'TR_WH_SALE.cs:16116-16152',
  '1gm Rate': 'TR_WH_SALE.cs:16019-16037',
  '1gm Rate emptied': 'TR_WH_SALE.cs:16009-16064',
  'Ac Fine Dr filled, then emptied': 'TR_WH_SALE.cs:15952-15983',
  'Convrt Rate filled, then emptied': 'TR_WH_SALE.cs:16116-16152',
  'Ght% Issue line 1 filled, then emptied': 'TR_WH_SALE.cs:9325-9336, :12453-12454',
  'HmFine Issue line 1 filled, then emptied': 'TR_WH_SALE.cs:9525, :12472-12473',
  'ConRate Issue line 1 filled, then emptied': 'TR_WH_SALE.cs:9604-9641, :12505-12506',
  'LbrRate Issue line 1 filled, then emptied': 'TR_WH_SALE.cs:9742, :12498-12499',
};

/**
 * A saved voucher left without an amount is removed; a new one is refused. A saved row's hidden Clearing Dt is loaded and
 * written back, so it stays on the first date when the voucher's date is changed (B367); every other date follows.
 */
const CASH = {
  keeps: { 'Line 1 amount emptied': 'TR_CASH.cs:2988-2990' },
  kept: { 'CASH_DATA.CLR_DATE': 'TR_CASH.cs:2821, :3022-3029, :3495-3498' },
  ci: ['Line 1 amount', 'Line 1 amount emptied', 'Line 1 remark filled, then emptied'],
};

export const changedScreenCases = (C) => [
  C(
    'wholesale.every-box',
    everyBox(wholesale, {
      keeps: WH_KEEPS,
      // The help offers the items of the voucher's own type (TR_WH_SALE.cs:11063).
      without: /another type$/,
      ci: [
        'Bill No filled, then emptied',
        'ItCode Issue line 1 another',
        'Employee emptied',
        'Received Kasar Amt filled, then emptied',
        'HmFine Issue line 1 filled, then emptied',
        '1gm Rate',
      ],
    }),
  ),
  C('cash-receipt.every-box', everyBox(money('/txn/receipt', /^\/api\/receipts(\/|$)/), CASH)),
  C('cash-payment.every-box', everyBox(money('/txn/payment', /^\/api\/payments(\/|$)/), CASH)),
  C('contra.every-box', everyBox(contra, { ci: ['Name row 1', 'Amount row 1'] })),
];
