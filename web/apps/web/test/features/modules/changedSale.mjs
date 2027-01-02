import { answered } from '../answered.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { boxesOf, dayBefore, SECOND_ITEMS, setBox, takeCode } from './changedBoxes.mjs';
import { changedEqualsFresh, saveScreen, withInstallerSettings } from './changedVoucherShared.mjs';
import { deleteSale } from './inventoryFlows.mjs';
import { salesScreen } from './salesInvoice.mjs';
import { linkedPurchaseCell, newRow } from './gridRows.mjs';
import { inUae } from './uaeCompany.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

const { openSales, pickParty, fillLine, field, cell, LINE_A } = salesScreen;

/** Types in a box of the grid or the form and leaves it, as Tab does. */
const put = (box, text) => async (page) => {
  const input = box(page);
  await input.fill(text);
  await input.press('Tab');
};
const at = (row, column, text) => put((page) => cell(page, row, column), text);
const box = (label, text) => put((page) => field(page, label), text);

const voucher = (type) => ({
  open: openSales,
  type,
  save: (page) =>
    saveScreen(page, /^\/api\/sales(\/\d+)?$/, () =>
      page.getByRole('button', { name: 'Save', exact: true }).click(),
    ),
  load: async (page, no) => {
    await fillVoucherNo(page, no);
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await page
      .getByTestId('sales-loaded')
      .filter({ hasText: `Loaded #${no}` })
      .waitFor();
  },
  remove: deleteSale,
  clear: async (page, left) => {
    for (const { VCH_NO: no } of left.SL_DATA ?? []) await deleteSale(page, no);
  },
});

/** The item cell has no name of its own, so changedBoxes.mjs does not know it for one. */
const item = (row, code) => (page) => takeCode(page, cell(page, row, 0), code);
const lineChanges = (row, tagged = false) => ({
  // A tag's line has its pieces and its item locked (TR_SALE.cs:9244-9246, :9196-9198).
  ...(tagged
    ? {}
    : {
        pieces: at(row, 2, '3'),
        ...Object.fromEntries(SECOND_ITEMS.map(({ code }) => [`item ${code}`, item(row, code)])),
      }),
  gross: at(row, 3, '11.5'),
  net: at(row, 4, '9.5'),
  touch: at(row, 5, '92'),
  rate: at(row, 6, '6500'),
  'labour a gram': at(row, 7, '300'),
  design: at(row, 8, 'D77'),
  size: at(row, 9, '12'),
  less: at(row, 10, '0.75'),
  'labour %': at(row, 11, '4'),
  'other amount': at(row, 12, '150'),
  'labour amount': at(row, 14, '2222'),
  huid: at(row, 15, 'AB12CD'),
  'item amount': at(row, 134, '60000'),
  counter: at(row, 16, '002'),
  wastage: at(row, 21, '2'),
  'ghat %': at(row, 19, '3'),
  fine: at(row, 22, '9.3'),
});
const upi = (amount) => async (page) => {
  const line = (name) => page.getByLabel(`UPI ${name} line 1`, { exact: true });
  if (!(await line('AcCode').count()))
    await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
  await line('AcCode').fill(PARTIES.bank.code);
  await line('AcCode').press('Tab');
  await answered(page);
  await line('Id').fill('E9-UPI');
  await line('Amt').fill(amount);
  await line('Amt').press('Tab');
};
const account = (label) => async (page) => {
  await field(page, label).fill(PARTIES.bank.code);
  await field(page, label).press('Enter');
};
const all =
  (...steps) =>
  async (page) => {
    for (const step of steps) {
      await step(page);
      await answered(page);
    }
  };
const card = (amount) => all(box('Card ₹', amount), account('Card A/c'));
const cheque = (amount) =>
  all(box('Cheque ₹', amount), account('Cheque Bank A/c'), box('Cheque No', '123456'));
const billChanges = {
  party: (page) => pickParty(page, PARTIES.interState.code),
  'discount %': box('Discount %', '2'),
  discount: box('Discount ₹', '500'),
  'tax %': box('Tax %', '5'),
  'tax amount': box('Tax ₹', '1900'),
  'round off': box('Round Off', '0.5'),
  cash: box('Cash ₹', '20000'),
  upi: upi('3000'),
  card: card('4000'),
  cheque: cheque('5000'),
  kasar: box('Kasar ₹', '17'),
  'credit days': box('CrDay', '9'),
  description: box('Vch Desc', 'CHANGED TEXT'),
  reference: box('Ref No', 'R-77'),
};

const LINE_B = { ...LINE_A, item: ITEMS.silver.code, gross: '50.4', net: '50', rate: '85.5' };
const FILLED = [
  at(0, 10, '0.75'),
  at(0, 8, 'D77'),
  at(0, 9, '12'),
  at(0, 12, '150'),
  at(0, 15, 'AB12CD'),
  at(0, 21, '2'),
  at(0, 19, '3'),
  box('Ref No', 'R-77'),
  box('Discount ₹', '500'),
  box('Cash ₹', '20000'),
  card('4000'),
  cheque('5000'),
  upi('3000'),
  box('Kasar ₹', '17'),
  box('CrDay', '9'),
  box('Vch Desc', 'A TEXT'),
];
const emptied = {
  less: at(0, 10, ''),
  design: at(0, 8, ''),
  size: at(0, 9, ''),
  'other amount': at(0, 12, ''),
  huid: at(0, 15, ''),
  wastage: at(0, 21, ''),
  'ghat %': at(0, 19, ''),
  'net beside ghat': at(0, 4, '9.1'),
  'rate beside ghat': at(0, 6, '6500'),
  'item amount beside ghat': at(0, 134, '60000'),
  'labour a gram': at(0, 7, ''),
  reference: box('Ref No', ''),
  discount: box('Discount ₹', ''),
  cash: box('Cash ₹', ''),
  card: box('Card ₹', ''),
  cheque: box('Cheque ₹', ''),
  upi: upi('0'),
  kasar: box('Kasar ₹', ''),
  'credit days': box('CrDay', ''),
  description: box('Vch Desc', ''),
  'cash for card': all(box('Cash ₹', ''), box('Card ₹', '24000')),
};

const sale =
  (type, changes, options) =>
  async (ctx, show = {}) => {
    const { page } = await ctx.session();
    const party = async (p) => pickParty(p, PARTIES.local.code);
    return withInstallerSettings(ctx, () =>
      changedEqualsFresh(ctx, page, voucher(all(party, type(ctx, show))), changes, options),
    );
  };
const loose = () => (page) => fillLine(page, 0, LINE_A);
const tagged = (ctx, seen) => async (page) => {
  seen.tag ??= (await seedApprovalTag(ctx, 'E9S')).tag;
  const input = cell(page, 0, 1);
  await input.fill(seen.tag);
  await input.locator('xpath=..').getByText(seen.tag, { exact: true }).first().waitFor();
  await input.press('Enter');
  await page.waitForFunction(
    (code) =>
      document.querySelector('[data-grid-row="0"][data-grid-column="0"] input')?.value === code,
    ITEMS.gold.code,
  );
  await at(0, 6, '6123.45')(page);
  await at(0, 7, '237.5')(page);
};

/** Boxes with a case of their own or none: the number and the book of the voucher, and the codes it is found by. */
const OWN = /^(Voucher No|Vch No|Book|Configured book|Year|Location|Tag line|Item line)/;

/** A row keeps the employee it was saved with; the header's is only for a row without one (TR_SALE.cs:14410, :15306-15312). */
const ROW_EMPLOYEE = {
  'SL_DETL.EMP_CODE': 'the row keeps its employee',
  'MAIN_STOCK.EMP_CODE': 'the stock row is written from the row',
};

/** The Gold URD purchase a tax invoice opens for its old gold (TR_SALE.cs:18756-18842). */
const URD = '043';
const inUse = (ctx, yes) =>
  ctx.owner.$executeRawUnsafe(
    `UPDATE "BOOK_DATA" SET "CUR_USE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='${URD}'`,
    ctx.tenantId,
    yes,
  );
const oldGold = (values) => async (page) => {
  await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Old Gold purchase' });
  await dialog.waitFor();
  for (const [name, text] of Object.entries(values))
    await linkedPurchaseCell(dialog, name).fill(text);
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
};
const OLD = {
  ...{ itCode: ITEMS.gold.code, pcs: '1', grossWt: '2.1', netWt: '2' },
  ...{ touch: '90', rate: '5000' },
};
const oldGoldCase = async (ctx) => {
  const { page } = await ctx.session();
  const shop = voucher(async (p) => {
    await pickParty(p, PARTIES.local.code);
    await fillLine(p, 0, LINE_A);
    await oldGold(OLD)(p);
  });
  await inUse(ctx, 'Y');
  try {
    return await withInstallerSettings(ctx, () =>
      changedEqualsFresh(ctx, page, shop, {
        'old gold rate': oldGold({ rate: '5500' }),
        'old gold weight': oldGold({ grossWt: '3.1', netWt: '3' }),
        'old gold touch': oldGold({ touch: '80' }),
        'old gold removed': (p) =>
          p.getByRole('button', { name: 'Remove Old Gold purchase', exact: true }).click(),
        'party beside old gold': billChanges.party,
        'rate beside old gold': at(0, 6, '6500'),
        'cash beside old gold': billChanges.cash,
        'date beside old gold': async (p) => {
          const [date] = (await boxesOf(p)).filter(({ key }) => /^(Vch )?Date$/.test(key));
          await setBox(date, dayBefore(date.value))(p);
        },
      }),
    );
  } finally {
    await inUse(ctx, 'N');
  }
};

export const changedSaleCases = (C) => [
  C('sale.old-gold', oldGoldCase),
  C('sale.rate-unfixed', (ctx) =>
    inUae(ctx, () =>
      sale(loose, {
        'rate unfixed': async (page) => {
          await page.getByText('Posting accounts and flags', { exact: true }).click();
          await field(page, 'Rate Unfix').fill('Y');
        },
      })(ctx),
    ),
  ),
  C(
    'sale.every-box',
    sale(
      loose,
      {},
      {
        auto: OWN,
        kept: ROW_EMPLOYEE,
        ci: ['Employee emptied', 'CrDay filled, then emptied'],
      },
    ),
  ),
  C('sale.loose-line', sale(loose, { ...lineChanges(0), ...billChanges })),
  C('sale.tag-line', sale(tagged, lineChanges(0, true))),
  C(
    'sale.line-added-later',
    sale(loose, lineChanges(1), {
      later: async (page) => {
        await newRow(page);
        await fillLine(page, 1, LINE_B);
        // The line's item is known before the case types another code over it, as it is to the desktop's operator.
        await answered(page);
      },
    }),
  ),
  C(
    'sale.boxes-emptied',
    sale(() => all(loose(), ...FILLED), emptied),
  ),
];
