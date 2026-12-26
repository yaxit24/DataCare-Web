import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { salesScreen } from './salesInvoice.mjs';

/**
 * Sales Return form rules at 1366x768 (TR_SALE_RTN.cs): the read-only inter-state box, the own voucher number, the hidden
 * number, the import question, the Design Book help and Esc.
 */
export function salesReturnFormCases(C, s) {
  const { BOOK, LINE_R, openReturn, openSaved, pickParty, fillLine, saveReturn, createReturn } = s;
  const box = (page, label) => page.getByLabel(label, { exact: true });
  const wide = (page) => page.setViewportSize({ width: 1366, height: 768 });
  const padded = (no) => String(no).padStart(5, '0');
  /** Answers the next question with `yes` and keeps its text; the harness has no say in it. */
  const answer = async (page, yes) => {
    const asked = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      // Leaving a page with entries asks through the browser itself, which is not a message of the form.
      if (dialog.type() === 'beforeunload') return void dialog.accept();
      asked.push(dialog.message());
      void (yes ? dialog.accept() : dialog.dismiss());
    });
    return asked;
  };

  return [
    C(
      'form.own-number-hidden-number-and-esc',
      'T09',
      'mutation',
      'SRT-029, 031, 075, 147, 149, 253, 254: Vch No opens on a double click and a typed number is kept, a taken one is renumbered with its message (TR_SALE_RTN.cs:12320-12362, :16710-16715); a double click on Book shows the hidden number (:15690-15694); Esc closes only while the totals are unchanged (:15038-15040); Inter-state only shows the party state',
      async (ctx) => {
        const { page } = await ctx.session();
        await wide(page);
        const asked = await answer(page, true);
        const first = Number(await createReturn(ctx, page));
        await openReturn(page);
        const number = box(page, 'Vch No');
        await page.waitForFunction(
          (want) => document.getElementById('sale-return-vch-no')?.value === want,
          padded(first + 1),
        );
        assert.equal(await number.evaluate((el) => el.readOnly), true);
        assert.equal(await box(page, 'Inter-state').evaluate((el) => el.readOnly), true);

        // The totals walk (:16128-16182): empty cheque, card, cash, kasar with no UPI box between, then the employee.
        assert.equal(await box(page, 'UPI Amt').count(), 0);
        await box(page, 'Cheque Amt').focus();
        for (const next of ['Card Amt', 'Cash Amt', 'Kasar (round-off)', 'Employee']) {
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            next,
          );
        }

        const enter = async (no) => {
          await number.dblclick();
          await number.fill(padded(no));
          await pickParty(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_R);
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          return Number((await response.json()).vchNo);
        };
        const own = first + 5;
        assert.equal(await enter(own), own);
        assert.deepEqual(asked, [], 'no message while the number is free');
        await openReturn(page);
        assert.equal(await enter(own), own + 1);
        const notice = `Current Voucher No has been changd New Voucher No is  '${padded(own + 1)}'`;
        assert.deepEqual(asked, [notice]);

        // Another screen first, so that closing this one shows.
        await page.goto('/txn/purchase-return');
        await openReturn(page);
        await openSaved(page, padded(own));
        const [stored] = await ctx.rows(
          `SELECT btrim("HD_VCH_NO") hd FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          padded(own),
        );
        assert.equal(await page.getByTestId('sale-return-hidden-no').count(), 0);
        await page
          .locator('label')
          .filter({ hasText: /^Book$/ })
          .first()
          .dblclick();
        await page.getByTestId('sale-return-hidden-no').getByText(stored.hd).waitFor();
        await ctx.shot(page, 'sales-return-own-number');

        // Esc: with another amount the form stays; with the opened totals back it closes.
        const other = box(page, 'OthAmt row 1');
        await other.fill('50');
        await box(page, 'Narration').focus();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        assert.match(page.url(), /sale-return/);
        await other.fill('');
        await box(page, 'Narration').focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => !url.pathname.includes('sale-return'));
        return {
          observation: `own number ${own} kept, the second save became ${own + 1} with its message; hidden number ${stored.hd} shown`,
          expected: { own, renumbered: own + 1, notice },
          database: { hidden: stored.hd },
          downstream: { closedOnEsc: true },
        };
      },
    ),

    C(
      'form.import-question-and-design-help',
      'T05',
      'mutation',
      'SRT-228, 063, 064: Enter on the bill number asks "All Sales Tag In This Voucher Import?" (TR_SALE_RTN.cs:16429), No keeps the party alone; F1 on Design lists the design book and a pick fills size, karigar, touch, wastage and labour on a new voucher (:4029-4083)',
      async (ctx) => {
        const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const { page } = await ctx.session();
        await wide(page);
        await salesScreen.openSales(page);
        await salesScreen.pickParty(page, PARTIES.local.code);
        await salesScreen.fillLine(page, 0, salesScreen.LINE_A);
        const sold = await salesScreen.save(page);
        assert.equal(sold.status(), 201, await sold.text());
        const sale = padded((await sold.json()).vchNo);
        const [item] = await ctx.rows(
          `SELECT "PR_CODE" pr FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        );
        const setProduct = (pr) =>
          run(
            `UPDATE "ITEM_MAST" SET "PR_CODE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"='${ITEMS.gold.code}'`,
            pr,
          );
        const wipe = () =>
          run(`DELETE FROM "DESIGN_DETL" WHERE tenant_id=$1 AND "DESIGN_NO"='C7D1'`);
        try {
          await wipe();
          await setProduct('C7');
          await run(
            `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","PR_CODE","BOOK_NAME","DESIGN_NO","SR_NO","ITM_SIZE","KR_NAME","ITM_TOUCH","ITM_WEST_PRC","LBR_PRC","LBR_RATE")
             VALUES ($1,'01','C7','BOOK C7','C7D1',1,'12','KR7',91.6,2,0,150)`,
          );
          await openReturn(page);
          const said = await answer(page, false);
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .nth(1)
            .selectOption('SL');
          await box(page, 'Orig Bill No').fill(sale);
          await box(page, 'Orig Bill No').press('Enter');
          const party = page.getByPlaceholder('search accounts… (F1)').first();
          await page.waitForFunction(
            () => document.querySelector('input[placeholder="search accounts… (F1)"]')?.value,
          );
          const question = 'All Sales Tag In This Voucher Import?';
          assert.deepEqual(said, [question]);
          assert.equal(await box(page, 'Item row 1').inputValue(), '', 'No brings no line');
          assert.equal(await party.evaluate((el) => el === document.activeElement), true);

          await box(page, 'Item row 1').fill(ITEMS.gold.code);
          await box(page, 'Item row 1').press('Enter');
          await box(page, 'GrWt row 1').fill('10');
          await box(page, 'Design row 1').focus();
          await page.keyboard.press('F1');
          const row = page.locator('tr[data-code="C7D1"]').first();
          await row.waitFor();
          await ctx.shot(page, 'sales-return-design-help');
          await row.dblclick();
          await page.waitForFunction(
            () => document.querySelector('[aria-label="LRate row 1"]')?.value === '150.00',
          );
          const got = {};
          for (const label of ['Design', 'Size', 'KrCode', 'Touch', 'West%', 'LRate'])
            got[label] = await box(page, `${label} row 1`).inputValue();
          const expected = {
            Design: 'C7D1',
            Size: '12',
            KrCode: 'KR7',
            Touch: '91.60',
            'West%': '2.00',
            LRate: '150.00',
          };
          assert.deepEqual(got, expected);
          // The × asks the question of Ctrl+D (:3835-3837); No keeps the row.
          await box(page, 'Remove received row 1').click();
          assert.deepEqual(said, [question, 'This Row Record will Removed permantley ?']);
          assert.equal(await box(page, 'Design row 1').inputValue(), 'C7D1');

          const yes = await answer(page, true);
          await openReturn(page);
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .nth(1)
            .selectOption('SL');
          await box(page, 'Orig Bill No').fill(sale);
          await box(page, 'Orig Bill No').press('Enter');
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Item row 1"]')?.value,
          );
          assert.deepEqual(yes, [question], JSON.stringify(yes));
          return {
            observation: `sale ${sale}: No kept the party only, Yes brought its lines; design C7D1 filled the row`,
            expected: { question, design: expected },
            database: { sale },
            downstream: { imported: true },
          };
        } finally {
          await wipe();
          await setProduct(item.pr);
        }
      },
    ),
  ];
}
