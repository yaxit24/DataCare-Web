import { newRow, removeRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/**
 * The Purchase Invoice footer, party and stone rules of TR_PURC, at the desktop reference size 1366x768: a cash seller's
 * bill, the empty footer of the next bill, a Tax Amt typed over, the stones of a line and a line without an item.
 * `C` is the module's case builder and `s` its purchaseInvoiceSetup.
 */
export function purchaseDesktopEntryCases(C, s) {
  const { BOOK, LINE_G, openPurchase, pickSupplier, fillLine, cell, COL, save, loadVoucher } = s;
  const CASH = '00050';
  /** V16-04: the company provisioning gives a company its cash purchase party (MS_YEAR.cs:1560); no case adds it. */
  const withCashParty = async (ctx, run) => {
    const [had] = await ctx.rows(
      `SELECT "AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='${CASH}'`,
    );
    assert.equal(had?.name, 'CASH PURCHASE A/C', 'a new company has the cash purchase party');
    return run();
  };
  const waitValue = async (page, box, want, what) => {
    for (let i = 0; i < 80 && (await box.inputValue()) !== want; i++)
      await page.waitForTimeout(100);
    assert.equal(await box.inputValue(), want, what);
  };
  const desk = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPurchase(page);
    return page;
  };
  return [
    C(
      'desk.cash-seller',
      'T02',
      'mutation',
      'TR_PURC.cs:15273-15277, :15267-15310, :12571, :15064-15067, :15087-15090: only the cash party 00050 takes a typed name, in capitals; Enter asks "Creat New Addres ?"; Disc % is taken of the labour; the bill is paid in cash by itself',
      async (ctx) =>
        withCashParty(ctx, async () => {
          const page = await desk(ctx);
          const name = page.getByLabel('Supplier Name', { exact: true });
          await pickSupplier(page, PARTIES.local.code);
          await waitValue(page, name, PARTIES.local.name, 'the supplier');
          assert.equal(await name.getAttribute('readonly'), '', 'a supplier name is not typed');
          await pickSupplier(page, CASH);
          for (let i = 0; i < 50 && (await name.getAttribute('readonly')) !== null; i++)
            await page.waitForTimeout(100);
          await name.fill("ramesh d'soni");
          assert.equal(await name.inputValue(), 'RAMESH DSONI');
          await name.press('Enter');
          await page.getByRole('alertdialog', { name: 'Creat New Addres ?' }).waitFor();
          await page.getByRole('button', { name: 'No', exact: true }).click();
          await fillLine(page, 0, LINE_G);
          await page.getByLabel('Disc %', { exact: true }).fill('10');
          // Labour 3,000 x 10% = 300; tax held at 3% of 113,836 = 3,415.08 (B217); 113,836 - 300 + 3,415.08.
          await page.getByTestId('purchase-total-amt').filter({ hasText: '1,16,951.08' }).waitFor();
          // 1,16,951.08 less the cash 1,16,951: eight paise are left (:15092).
          const settlement = await page
            .locator('.panel', { has: page.getByRole('heading', { name: /^Settlement/ }) })
            .last()
            .innerText();
          assert.match(settlement, /Outstanding\s*₹?\s*0\.08/);
          await ctx.shot(page, 'cash-seller');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "AC_NAME" name,"DISC_AMT"::float disc,"TOT_AMT"::float total,"CASH_AMT"::float cash FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(h, { name: 'RAMESH DSONI', disc: 300, total: 116951.08, cash: 116951 });
          // CLEAR_DATA (:11511-11727): nothing of this footer is left for the next bill.
          assert.equal(await page.getByLabel('Disc %', { exact: true }).inputValue(), '');
          return {
            observation: `voucher ${vchNo}: ${h.name}, discount ${h.disc}, total ${h.total}, cash ${h.cash}`,
            expected: { disc: 300, total: 116951.08, cash: 116951 },
            database: h,
            downstream: { discountCleared: true },
          };
        }),
    ),
    C(
      'desk.typed-tax-and-balances',
      'T02',
      'mutation',
      'TR_PURC.cs:14636-14652 and :14319-14362, :15149-15242: Tax Amt may be typed over and stays until the net changes; the balance after the bill is the opening plus its outstanding',
      async (ctx) => {
        const page = await desk(ctx);
        await pickSupplier(page, PARTIES.interState.code);
        await fillLine(page, 0, LINE_G);
        const opening = page.getByTestId('purchase-opening');
        await opening.waitFor();
        const tax = page.getByTestId('purchase-total-tax');
        await waitValue(page, tax, '3,415.08', 'Tax Amt');
        // Keys may come before the page's timers run: the figure typed replaces the old one all the same.
        await page.evaluate(() => {
          const real = window.setTimeout;
          window.setTimeout = (run, ms, ...rest) => real(run, Math.max(ms ?? 0, 400), ...rest);
        });
        await tax.fill('3415');
        await page.getByLabel('Disc Amt', { exact: true }).focus();
        await waitValue(page, tax, '3,415.00', 'the typed Tax Amt');
        await page.getByTestId('purchase-total-amt').filter({ hasText: '1,17,251.00' }).waitFor();
        const amount = async (id) => {
          const m = /([\d.]*) : (Cr|Dr) Amt/.exec(await page.getByTestId(id).innerText());
          return m ? Number(m[1]) * (m[2] === 'Cr' ? 1 : -1) : 0;
        };
        const moved = (await amount('purchase-closing')) - (await amount('purchase-opening'));
        assert(Math.abs(moved - 117251) < 0.005, `the closing moved by ${moved}`);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "TAX_AMT"::float tax,"TOT_AMT"::float total FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { tax: 3415, total: 117251 });
        return {
          observation: `voucher ${vchNo}: tax ${h.tax} as typed, closing balance moved by ${moved}`,
          expected: { tax: 3415, total: 117251 },
          database: h,
          downstream: { closingMoved: moved },
        };
      },
    ),
    C(
      'desk.stones-and-rows',
      'T04',
      'mutation',
      'TR_PURC.cs:5866-5960 the stones work out and reach Oth Amt of their line; :5488-5513 and :6396-6432 a removal asks first; a row with figures and no item is told, not dropped (:12683)',
      async (ctx) => {
        const page = await desk(ctx);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const stone = (label) =>
          page.getByTestId('purchase-line-stones').getByLabel(`${label} row 1`, { exact: true });
        // The stones of a tag row have a grid of their own above this one.
        const stoneGrid = page.getByTestId('purchase-line-stones');
        const inputs = stoneGrid.locator('tbody tr').first();
        await inputs.getByLabel(/^Pcs row 1$/).fill('2');
        await inputs.getByLabel(/^P\/W row 1$/).fill('P');
        await inputs.getByLabel(/^Rate row 1$/).fill('250');
        await inputs.getByLabel(/^Rate row 1$/).press('Tab');
        await waitValue(page, cell(page, 0, COL.othAmt), '500', 'Oth Amt from the stones');
        await ctx.shot(page, 'stones-to-line');
        // The second row has an amount and no item.
        await newRow(page);
        await page.getByLabel('Metal Amt row 2', { exact: true }).fill('900');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await page.getByText('Item row 2 has figures but no item.', { exact: false }).waitFor();
        const asked = [];
        page.on('dialog', (dialog) => asked.push(dialog.message()));
        await cell(page, 1, COL.pcs).press('Control+d');
        for (let i = 0; i < 50 && (await cell(page, 1, COL.pcs).count()); i++)
          await page.waitForTimeout(100);
        assert.deepEqual(asked, ['This Row Record will Removed permantley ?']);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT "IT_CODE" item,"OTH_AMT"::float other,"NET_AMT"::float net FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(rows, [{ item: ITEMS.gold.code, other: 500, net: 114336 }]);
        await loadVoucher(page, vchNo);
        await waitValue(page, cell(page, 0, COL.othAmt), '500', 'Oth Amt after Load');
        await waitValue(page, stone('Pcs'), '2', 'the stone after Load');
        return {
          observation: `voucher ${vchNo}: stones 2 x 250 gave Oth Amt ${rows[0].other}, line ${rows[0].net}`,
          expected: { other: 500, net: 114336 },
          database: rows,
          downstream: { reopened: true, asked },
        };
      },
    ),
    C(
      'desk.totals-and-guards',
      'T04',
      'read-only',
      'TR_PURC.cs:7501-7553, :8680-8727 the total rows; :6692-6696, :10338-10343 Enter does not pass a zero gross weight; :6757-6781 the item stock; :8885-8898 TagNo is read-only; :14636-14652 Tcs Amt is typed; :5488-5513 a stone removal asks',
      async (ctx) => {
        const page = await desk(ctx);
        await pickSupplier(page, PARTIES.local.code);
        const at = (label) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            label,
          );
        // Item typed, gross weight blank: Enter stays in the cell.
        await cell(page, 0, COL.item).fill(ITEMS.gold.code);
        await cell(page, 0, COL.item).press('Escape');
        await cell(page, 0, COL.gross).focus();
        const stock = page.getByTestId('purchase-item-stock');
        await stock.filter({ hasText: `Item Wt ${ITEMS.gold.code}:` }).waitFor();
        await page.keyboard.press('Enter');
        const cellOf = () => page.evaluate(() => document.activeElement?.getAttribute('data-cell'));
        assert.equal(await cellOf(), 'grossWt', 'Enter does not pass a zero weight');
        await fillLine(page, 0, LINE_G);
        const totals = page.getByTestId('purchase-line-totals');
        await totals.filter({ hasText: '20.500' }).filter({ hasText: '113836.00' }).waitFor();
        await page.getByTestId('purchase-total-tcs').fill('12');
        await page.getByTestId('purchase-total-amt').filter({ hasText: '1,17,263.08' }).waitFor();
        // The tag grid.
        await page.getByLabel('Tag ItCode row 1', { exact: true }).fill(ITEMS.gold.code);
        await page.getByLabel('Tag ItCode row 1', { exact: true }).press('Escape');
        const gross = page.getByLabel('Tag GrWt row 1', { exact: true });
        await gross.focus();
        await page.keyboard.press('Enter');
        await at('Tag GrWt row 1');
        const tagNo = page.getByLabel('Tag TagNo row 1', { exact: true });
        assert.equal(await tagNo.getAttribute('readonly'), '', 'TagNo is not typed');
        await gross.fill('5.25');
        await page.getByLabel('Tag LsWt row 1', { exact: true }).fill('0.25');
        await page
          .getByTestId('purchase-tag-totals')
          .filter({ hasText: '5.250' })
          .filter({ hasText: '5.000' })
          .waitFor();
        const asked = [];
        page.on('dialog', (dialog) => asked.push(dialog.message()));
        const stones = page.getByTestId('purchase-line-stones');
        await stones.getByLabel('Pcs row 1', { exact: true }).fill('2');
        await removeRow(page, 1, stones.locator('table').first());
        assert.deepEqual(asked, ['This Row Record will Removed permantley ?']);
        await ctx.shot(page, 'totals-and-guards');
        return {
          observation:
            'total rows, zero-weight guards, item stock, typed Tcs Amt and the stone question',
          expected: { total: '1,17,263.08', tagNet: '5.000' },
        };
      },
    ),
    C(
      'desk.tag-stones-design-and-karigar-help',
      'T04',
      'mutation',
      'PUR-095, PUR-107, PUR-113, PUR-208: F1 on Design and KrCod of a tag opens their help (TR_PURC.cs:9918-9990, :9996-10014); Enter on GrWt goes to the stones of the tag (:10401-10406), whose weight and amount go into its LsWt and OthAmt; the save writes them to BAR_IDTL under the tag (:13060-13143) and the bill reopens with them',
      async (ctx) => {
        // A tag gets its number from the product code of its item; a row without a number is not saved (TR_PURC.cs:13335).
        const setStone = (rate, type) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "ITEM_MAST" SET "OTH_RATE"=$3,"OTH_RATE_TYPE"=$4 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            ctx.tenantId,
            ITEMS.silver.code,
            rate,
            type,
          );
        const [stoneBefore] = await ctx.rows(
          `SELECT "OTH_RATE"::float rate,"OTH_RATE_TYPE" type FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.silver.code,
        );
        const setCodes = (pr, tt) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "ITEM_MAST" SET "PR_CODE"=$3,"TAG_TYPE"=$4 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            ctx.tenantId,
            ITEMS.gold.code,
            pr,
            tt,
          );
        const [before] = await ctx.rows(
          `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        );
        await setCodes('GL', 'T');
        await setStone(4000, 'W');
        try {
          const page = await desk(ctx);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const tag = (label) => page.getByLabel(`Tag ${label} row 1`, { exact: true });
          await tag('ItCode').fill(ITEMS.gold.code);
          await tag('ItCode').press('Escape');
          const helps = {};
          for (const label of ['Design', 'KrCod']) {
            await tag(label).focus();
            await page.keyboard.press('F1');
            const help = page.locator('[role="dialog"][data-lookup-open]');
            await help.waitFor();
            helps[label] = (await help.locator('thead th').allTextContents()).map((t) => t.trim());
            await page.keyboard.press('Escape');
            await help.waitFor({ state: 'detached' });
          }
          await tag('GrWt').fill('10');
          await tag('GrWt').press('Enter');
          const stones = page.getByTestId('purchase-tag-stones');
          const stone = (label) => stones.getByLabel(`${label} row 1`, { exact: true });
          await page.waitForFunction(() =>
            document.activeElement?.closest('[data-testid="purchase-tag-stones"]'),
          );
          // A piece of the silver item stands in for a stone: 0.25 g at 4,000 a gram; Con% 1 takes all of it off the tag (:8188).
          // U337 (:7867-7886): on a tag not saved yet the item brings its own Rate and P/W.
          await stone('ItCode').fill(ITEMS.silver.code);
          await stone('ItCode').press('Enter');
          await waitValue(page, stone('P/W'), 'W', "the stone item's P/W");
          assert.equal(Number(await stone('Rate').inputValue()), 4000);
          await stone('Pcs').fill('5');
          await stone('Weight').fill('0.25');
          await stone('Con%').fill('1');
          await stone('Rate').press('Enter');
          await waitValue(page, tag('LsWt'), '0.25', 'the weight of the stone');
          await waitValue(page, tag('OthAmt'), '1000', 'its amount');
          assert.equal(await tag('NetWt').inputValue(), '9.75');
          await ctx.shot(page, 'tag-stones');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const stored = await ctx.rows(
            `SELECT i."IT_CODE" it,i."IT_PCS"::float pcs,i."IT_GWT"::float gwt,i."IT_NET_AMT"::float net,i."IT_RATE_TYPE" pw,
                  b."ITM_OTH_WT"::float ls,b."OTH_AMT"::float oth,b."KR_OTH_WT"::float krls,b."KR_NET_WT"::float krnet,
                  (SELECT m."KR_NWT"::float FROM "MAIN_STOCK" m WHERE m.tenant_id=i.tenant_id AND m."CO_BOOK"=i."CO_BOOK"
                      AND m."VCH_NO"=i."VCH_NO" AND m."TAG_NO"=i."TAG_NO") stock
             FROM "BAR_IDTL" i JOIN "BAR_DETL" b ON b.tenant_id=i.tenant_id AND b."TAG_NO"=i."TAG_NO" AND b."VCH_SRNO"=i."VCH_SRNO"
            WHERE i.tenant_id=$1 AND i."CO_BOOK"='${BOOK}' AND i."VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(
            stored,
            [
              {
                ...{
                  it: ITEMS.silver.code,
                  pcs: 5,
                  gwt: 0.25,
                  net: 1000,
                  pw: 'W',
                  ls: 0.25,
                  oth: 1000,
                },
                ...{ krls: 0, krnet: 9.75, stock: 9.75 }, // B281: KrNwt = NetWt (:9538-9545)
              },
            ],
            JSON.stringify(stored),
          );
          await openPurchase(page);
          await loadVoucher(page, vchNo);
          await tag('GrWt').focus();
          await waitValue(page, stone('Weight'), '0.25', 'the stone after the reopen');
          return {
            observation: `voucher ${vchNo}: one BAR_IDTL row, LsWt 0.25 and OthAmt 1,000 from it, there after the reopen`,
            expected: stored,
            database: { stored },
            downstream: { helps },
          };
        } finally {
          await setCodes(before.pr, before.tt);
          await setStone(stoneBefore.rate, stoneBefore.type);
        }
      },
    ),
  ];
}
