import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { pick } from '../fixtures/pickers.mjs';
import * as approval from './approvalHelpers.mjs';
import { everyBox, OWN } from './changedScreens.mjs';
import { deleteCancel, deleteOpening, deleteReturn } from './inventoryFlows.mjs';
import { itemOpeningSetup } from './itemOpening.mjs';
import { fillGrid, openFineJv, twoRows } from './fineJvShared.mjs';
import { orderCancelSetup } from './orderCancel.mjs';
import { partyOpeningSetup } from './partyOpening.mjs';
import { purchaseReturnSetup } from './purchaseReturn.mjs';
import { salesOrderSetup } from './salesOrder.mjs';
import { salesReturnSetup } from './salesReturn.mjs';
import { stockAdjustSetup } from './stockAdjust.mjs';
import { tagCancelSetup } from './tagCancel.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/** E9 on the vouchers of returns, approvals, tags and openings, each with its own screen's steps. */
const byTestId = (id) => (page) => page.getByTestId(id).click();
const once = (make) => {
  let made;
  return (...args) => (made ??= make(...args));
};
/** The screens that open in a session of their own take the one of the comparison. */
const sessionOf = (page) => ({ session: async () => ({ page }) });

const fineJv = {
  open: openFineJv,
  type: (page) => fillGrid(page, twoRows()),
  load: async (page, no) => {
    await fillVoucherNo(page, no, 'Vch No');
    await page.getByLabel('Vch No', { exact: true }).press('Enter');
    await page.getByRole('button', { name: /^Update/ }).waitFor();
  },
  api: /^\/api\/fine-jv(\/\d+)?$/,
  table: 'CONTRA_DATA',
};
/** One side alone is refused (the sides must be equal), so its figure is changed on both. */
const BOTH_SIDES = {
  'Fine of both rows': async (page) => {
    for (const row of [1, 2]) await page.getByLabel(`Fine row ${row}`, { exact: true }).fill('7.5');
  },
};
const order = {
  open: salesOrderSetup.openOrder,
  type: (page) =>
    salesOrderSetup.enterOrder(page, { lines: [salesOrderSetup.LINE_O], advance: 5000 }),
  load: salesOrderSetup.loadOrder,
  api: /^\/api\/sales-orders(\/\d+)?$/,
  table: 'SL_ORD_DATA',
};
const purchaseReturn = {
  open: (page) => purchaseReturnSetup.openReturn(page),
  type: async (page) => {
    await purchaseReturnSetup.pickSupplier(page, PARTIES.local.code);
    await purchaseReturnSetup.fillLine(page, 0, purchaseReturnSetup.LINE_W);
  },
  load: purchaseReturnSetup.loadReturn,
  api: /^\/api\/purchase-returns(\/\d+)?$/,
  table: 'PR_DATA',
};
const salesReturn = {
  open: (page) => salesReturnSetup.openReturn(page),
  type: async (page) => {
    await salesReturnSetup.pickParty(page, PARTIES.local.code);
    await salesReturnSetup.fillLine(page, 0, salesReturnSetup.LINE_R);
  },
  load: salesReturnSetup.openSaved,
  remove: deleteReturn,
  api: /^\/api\/sales-returns(\/\d+)?$/,
  table: 'SL_DATA',
};

const orderCancel = () => {
  const order = once((page) => orderCancelSetup.createOrder(page, { advance: 3000 }));
  return {
    open: async (page) => {
      await order(page);
      await orderCancelSetup.openCancel(page);
    },
    type: async (page) =>
      orderCancelSetup.fillRow(page, 1, { ordNo: await order(page), desc: 'cancelled', adj: 1000 }),
    load: orderCancelSetup.load,
    api: /^\/api\/order-cancel(\/\d+)?$/,
    table: 'SL_ORD_ADJ',
  };
};

const approvalIssue = (ctx) => {
  const tag = once(() => approval.seedApprovalTag(ctx, 'E9A'));
  return {
    open: async (page) => {
      await tag();
      await approval.openApproval(ctx, 'issue', { page });
    },
    type: async (page) => {
      await approval.fillIssue(page, (await tag()).tag);
      // The pick leaves the cursor in a new row; the stones are those of the row it is in.
      await page.getByLabel('Pcs line 1', { exact: true }).focus();
    },
    load: (page, no) => approval.reopenApproval(page, 'issue', no),
    press: byTestId('approval-issue-save'),
    api: /^\/api\/tour\/(issue|\d+)$/,
    table: 'APR_DETL',
  };
};
const approvalReturn = (ctx) => {
  const issue = once(async (page) => {
    const { tag } = await approval.seedApprovalTag(ctx, 'E9R');
    return approval.createIssue(ctx, tag, 'browser approval', { page });
  });
  return {
    open: async (page) => {
      await issue(page);
      await approval.openApproval(ctx, 'return', { page });
    },
    type: async (page) => {
      await approval.prepareReturn(ctx, await issue(page), { page });
    },
    load: (page, no) => approval.reopenApproval(page, 'return', no),
    press: byTestId('approval-return-save'),
    api: /^\/api\/tour\/return(\/\d+)?$/,
    table: 'APR_DETL',
  };
};

const stockAdjust = {
  open: (page) => stockAdjustSetup.open(sessionOf(page)),
  type: (page) => stockAdjustSetup.looseLine(page, 1, { gross: 10, less: 0.5, touch: 91.6 }),
  load: stockAdjustSetup.reopen,
  press: byTestId('stock-adjust-save'),
  api: /^\/api\/stock\/stock-adjust(\/\d+)?$/,
  table: 'BAR_CAN_DATA',
};
const tagCancel = (ctx) => {
  const tag = once(() => approval.seedApprovalTag(ctx, 'E9C'));
  return {
    open: async (page) => {
      await tag();
      await tagCancelSetup.openScreen(page);
    },
    type: async (page) => tagCancelSetup.pickTag(page, 1, (await tag()).tag),
    load: tagCancelSetup.reopen,
    remove: deleteCancel,
    press: byTestId('tag-cancel-save'),
    api: /^\/api\/stock\/tag-cancel(\/\d+)?$/,
    table: 'BAR_CAN_DATA',
  };
};

const tagOpening = {
  open: async (page) => {
    await page.goto('/txn/tag-opening');
    const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
    for (let i = 0; i < 60 && (await book.inputValue()) !== 'TOP'; i++)
      await page.waitForTimeout(100);
  },
  type: async (page) => {
    const item = page.getByLabel('Item code row 1', { exact: true });
    await item.fill(ITEMS.gold.code);
    await item.locator('xpath=..').getByText(ITEMS.gold.code, { exact: true }).first().waitFor();
    await item.press('Enter');
    for (const [field, value] of Object.entries({ pcs: '1', grossWt: '10', touch: '91.6' }))
      await page.getByLabel(`Tag opening ${field} row 1`, { exact: true }).fill(value);
  },
  load: async (page, no) => {
    await fillVoucherNo(page, no);
    await page.getByLabel('Voucher No', { exact: true }).press('Enter');
    await page.getByTestId('tag-opening-loaded').waitFor();
  },
  remove: async (page, no) => {
    const answer = await deleteOpening(page, no);
    if (!answer.ok()) throw new Error(`delete ${no}: ${await answer.text()}`);
  },
  press: (page) =>
    page
      .getByRole('button', { name: /^(Save|Update)/ })
      .first()
      .click(),
  api: /^\/api\/stock\/tag-opening(\/\d+)?$/,
  table: 'BAR_DATA',
};

/** Only Tag Entry: the same form on a TAG GEN book, which makes the tags out of loose stock. */
const tagEntry = {
  ...tagOpening,
  open: async (page) => {
    await page.goto('/txn/tag-opening?mode=TAG%20GEN');
    const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
    for (let i = 0; i < 60 && ['', 'TOP'].includes(await book.inputValue()); i++)
      await page.waitForTimeout(100);
  },
  type: async (page) => {
    await pick(page, 'Stock Item Code', ITEMS.gold.code);
    await tagOpening.type(page);
  },
  // The photograph has a Delete button of its own.
  remove: async (page, no) => {
    await tagEntry.open(page);
    await tagOpening.load(page, no);
    const button = page.locator('button.danger').filter({ hasText: /^Delete$/ });
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'DELETE'),
      button.click(),
    ]);
    if (!answer.ok()) throw new Error(`delete ${no}: ${await answer.text()}`);
  },
};

/** The openings have no number: the metal, or the party, is the voucher. */
const itemOpening = {
  open: async (page) => {
    await itemOpeningSetup.openScreen(page);
    await itemOpeningSetup.loadType(page, 'S');
  },
  type: (page) =>
    itemOpeningSetup.enterRow(page, 1, { ItCode: ITEMS.silver.code, Pcs: '2', GrWt: '50' }),
  load: async () => {},
  remove: (page) => itemOpeningSetup.removeOpening(page, 'S'),
  api: /^\/api\/stock\/item-opening\/type\/S$/,
  table: 'ITM_OPBL',
};
const partyOpening = {
  open: async (page) => {
    await partyOpeningSetup.openScreen(page);
    await partyOpeningSetup.pickParty(page, partyOpeningSetup.PARTY.code);
  },
  // With a row of the bill grid: without its ItType every other box of the row is refused.
  type: async (page) => {
    await partyOpeningSetup.fillHeads(page, {
      ...{ amount: '5000', sign: 'D', gold: '10', silver: '20' },
    });
    await page.getByLabel('ItType row 1', { exact: true }).selectOption('G');
    await page.getByLabel('Cr/Dr row 1', { exact: true }).selectOption({ index: 1 });
    for (const [name, value] of Object.entries({
      VchNo: '1',
      GrWt: '10',
      NetWt: '10',
      Touch: '90',
    }))
      await page.getByLabel(`${name} row 1`, { exact: true }).fill(value);
    await page.getByLabel('Touch row 1', { exact: true }).press('Enter');
  },
  load: async () => {},
  remove: (page) => partyOpeningSetup.removeOpening(page),
  api: /^\/api\/ac-opbl$/,
  table: 'OP_DATA',
};

/**
 * A saved tag keeps its first stock date. Its karigar touch and fine, filled from the item's at the first save, are cells of
 * their own when it is opened again, and the item's touch and net weight do not change them.
 */
const KARIGAR = 'TR_TAG_OPBL.cs:10305-10312, :10794-10822';
const TAG = {
  keeps: {
    Date: 'TR_TAG_OPBL.cs:10741-10749',
    // Only a new row (flag A) takes labour, touch and wastage from its item; the fine and the amount follow them.
    'Item code row 1 another': {
      why: 'TR_TAG_OPBL.cs:8074-8127',
      only: /\.(LBR_RATE|LBR_AMT|(KR|ITM)_(WEST|WEST_PRC|FINE))$/,
    },
    ...Object.fromEntries(
      ['netWt', 'touch'].flatMap((cell) =>
        ['', ' emptied'].map((how) => [`Tag opening ${cell} row 1${how}`, KARIGAR]),
      ),
    ),
  },
  // The help offers one type (TR_TAG_OPBL.cs:7997), and a saved tag stays in its group (:8036-8044).
  without: /another type$/,
};

/** The empty row below the line is not there when a voucher is opened again. */
const ONE_LINE = new RegExp(`${OWN.source}|line 2$`);

/** `ci`: the boxes where a fault was found, and one or two more. */
export const changedOtherCases = (C) => [
  C(
    'fine-jv.every-box',
    everyBox(fineJv, { changes: BOTH_SIDES, ci: ['Fine of both rows', 'Vch Date'] }),
  ),
  C(
    'sales-order.every-box',
    everyBox(order, {
      // The type of the item stays on the row; the fresh one never had it.
      keeps: { 'Item code 1 emptied': 'TR_SALE_ORD.cs:7797, :9260' },
      ci: ['Item code 1 another', 'Gross weight item 1 emptied', 'Rate fix item 1 emptied'],
    }),
  ),
  C(
    'purchase-return.every-box',
    everyBox(purchaseReturn, {
      keeps: {
        // An amount that was saved takes the rate with it, one that was never typed does not.
        'ItAmt line 1 emptied': 'TR_KR_ISU.cs:3982-4000, :4810',
        // The labour that was worked out stays when its rate is emptied.
        'LRate line 1 emptied': 'TR_KR_ISU.cs:3962-3979, :4805',
      },
      ci: ['Voucher date emptied', 'Disc % filled, then emptied'],
    }),
  ),
  C(
    'sales-return.every-box',
    everyBox(salesReturn, {
      // The serial of the number the first save gave.
      keeps: {
        'Tag row 1': 'TR_SALE_RTN.cs:10337, :14069, :14388',
        // An item of the same product keeps the row's number (:4172-4179), and the test shop's items have no product. A new
        // row has no number before its save on the web (SRT-061).
        'Item row 1 another type': { why: 'TR_SALE_RTN.cs:4172-4179', only: /\.TAG_NO$/ },
      },
      ci: ['Tag row 1', 'Vch Date', 'Item row 1 another'],
    }),
  ),
  C('order-cancel.every-box', (ctx) =>
    everyBox(orderCancel(), { ci: ['AdjAmt row 1', 'Vch Date'] })(ctx),
  ),
  C('approval-issue.every-box', (ctx) =>
    everyBox(approvalIssue(ctx), {
      auto: ONE_LINE,
      ci: ['Vch Date emptied', 'Party Code emptied', 'TagNo line 1 emptied', 'LDiscAmt line 1'],
    })(ctx),
  ),
  C('approval-return.every-box', (ctx) =>
    everyBox(approvalReturn(ctx), {
      auto: ONE_LINE,
      ci: ['Vch Date emptied', 'Party Code emptied', 'TagNo line 1 emptied'],
    })(ctx),
  ),
  C(
    'stock-adjust.every-box',
    everyBox(stockAdjust, {
      // Without its only row a saved voucher goes; a new one is nothing to save.
      keeps: { 'ItCode line 1 emptied': 'TR_TAG_CAN.cs:5050-5096' },
      ci: ['GrWt line 1', 'Vch Date'],
    }),
  ),
  C('tag-cancel.every-box', (ctx) =>
    everyBox(tagCancel(ctx), { ci: ['GrWt line 1', 'Vch Date'] })(ctx),
  ),
  C(
    'tag-opening.every-box',
    everyBox(tagOpening, {
      ...TAG,
      ci: ['Date', 'Date emptied', 'Item code row 1 another', 'Tag opening touch row 1'],
    }),
  ),
  C(
    'only-tag-entry.every-box',
    everyBox(tagEntry, { ...TAG, ci: ['Date', 'Tag opening pcs row 1'] }),
  ),
  C(
    'item-opening.every-box',
    everyBox(itemOpening, { without: /another type$/, ci: ['GrWt row 1', 'ItCode row 1 another'] }),
  ),
  // The party is what the opening is found by.
  C(
    'party-opening.every-box',
    everyBox(partyOpening, { auto: /^Party Code/, ci: ['Touch row 1', 'GrWt row 1'] }),
  ),
];
