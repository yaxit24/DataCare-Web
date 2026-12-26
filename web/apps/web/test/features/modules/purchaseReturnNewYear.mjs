import assert from 'node:assert/strict';
import { USERS, PARTIES } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import {
  as,
  COMPLETE,
  ITEM,
  dropItemStock,
  exec,
  openScreen as openBalanceTransfer,
  runDataset,
  seedItemStock,
  withNextYears,
} from './balanceTransferShared.mjs';

/**
 * Purchase Return in a new year (B320). With NEGATIVE_STK_SALE 'N' the desktop checks the loose stock of the open
 * year (TR_KR_ISU.cs:3859-3862), and that year's MAIN_STOCK begins with the carried stock (Ac_Stock.cs:11-17
 * Itm_Opbl_Stk). So stock that was only carried can go back to the supplier, and no gram more.
 * The carried figures are the seeded rows of balanceTransferShared.mjs seedItemStock: 6 pcs, 60.300 gross, 58.950 net.
 */
const negativeStock = (ctx, value) =>
  exec(
    ctx,
    `UPDATE "CO_SET_NEW" SET "NEGATIVE_STK_SALE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    value,
  );
const dmy = (iso) => iso.split('-').reverse().join('/');

export const purchaseReturnNewYearCases = (C, { openReturn, pickSupplier, fillLine, save }) => [
  C(
    'create.carried-stock-in-new-year',
    'T08',
    'mutation',
    "Ac_Stock.cs:11-17 the carried stock is the new year's opening stock; the loose stock check of TR_KR_ISU.cs:3859-3862 counts it (B320)",
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.admin.user, 'pr-new-year'));
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedItemStock(ctx, current, clDate);
        const [before] = await ctx.rows(
          `SELECT "NEGATIVE_STK_SALE" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        assert.ok(before, 'the company has its settings row');
        try {
          await openBalanceTransfer(page);
          const { response } = await runDataset(page, 'Item Stock');
          assert.equal(response.status(), 200, await response.text());
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          const { year, opDate } = next[0];
          await switchYear(page, year);
          await negativeStock(ctx, 'N');
          const line = { item: ITEM.code, pcs: '6', touch: '91.6', rate: '100' };
          await openReturn(page);
          const date = page.getByLabel('Voucher date', { exact: true });
          await date.fill(dmy(opDate));
          await date.press('Enter');
          await pickSupplier(page, PARTIES.local.code);
          // A thousandth of a gram more than was carried is refused with the carried weight in the message.
          await fillLine(page, 0, { ...line, gross: '60.301', net: '58.95' });
          const refused = await save(page);
          const said = await refused.text();
          assert.equal(refused.status(), 400, said);
          assert.match(said, /Negative Stock is Not Allow Curent Stock = 60\.300/);
          await fillLine(page, 0, { ...line, gross: '60.3', net: '58.95' });
          const saved = await save(page);
          assert.equal(saved.status(), 201, await saved.text());
          await page.getByText(/Return saved — Voucher #/).waitFor();
          await ctx.shot(page, 'carried-stock-returned');
          const rows = await ctx.rows(
            `SELECT "CO_YEAR" y,"ITM_SIGN" s,"ITM_PCS"::float8 pcs,"ITM_GWT"::float8 gwt,"ITM_NWT"::float8 nwt
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2 AND "CO_YEAR"=$3`,
            ITEM.code,
            year,
          );
          assert.deepEqual(rows, [{ y: year, s: '-', pcs: 6, gwt: 60.3, nwt: 58.95 }]);
          return {
            observation: `${year}: 60.301 of the carried item refused (Curent Stock = 60.300), 60.300 returned`,
            expected: { refused: 60.301, returned: 60.3 },
            database: { rows },
            downstream: { left: 0 },
          };
        } finally {
          await negativeStock(ctx, before.v);
          await dropItemStock(ctx);
        }
      });
    },
  ),
];
