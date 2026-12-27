import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import * as approval from './approvalHelpers.mjs';
import { everyBox } from './changedScreens.mjs';
import { deleteCancel, deleteOpening, deleteReturn } from './inventoryFlows.mjs';
import { itemOpeningSetup } from './itemOpening.mjs';
import { orderCancelSetup } from './orderCancel.mjs';
import { partyOpeningSetup } from './partyOpening.mjs';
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
    type: async (page) => approval.fillIssue(page, (await tag()).tag),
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
  type: (page) =>
    partyOpeningSetup.fillHeads(page, { amount: '5000', sign: 'D', gold: '10', silver: '20' }),
  load: async () => {},
  remove: (page) => partyOpeningSetup.removeOpening(page),
  api: /^\/api\/ac-opbl$/,
  table: 'OP_DATA',
};

export const changedStockCases = (C) => [
  C('sales-return.every-box', everyBox(salesReturn)),
  C('order-cancel.every-box', (ctx) => everyBox(orderCancel())(ctx)),
  C('approval-issue.every-box', (ctx) => everyBox(approvalIssue(ctx))(ctx)),
  C('approval-return.every-box', (ctx) => everyBox(approvalReturn(ctx))(ctx)),
  C('stock-adjust.every-box', everyBox(stockAdjust)),
  C('tag-cancel.every-box', (ctx) => everyBox(tagCancel(ctx))(ctx)),
  C('tag-opening.every-box', everyBox(tagOpening)),
  C('item-opening.every-box', everyBox(itemOpening)),
  C('party-opening.every-box', everyBox(partyOpening)),
];
