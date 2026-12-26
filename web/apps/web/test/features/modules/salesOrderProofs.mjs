import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { checkHelp, pickHelpRow, readHelp } from './codeHelpShared.mjs';
import {
  becomes,
  box,
  button,
  dialogs,
  dropTag,
  exec,
  having,
  PARTY_HEADS,
  press,
  reaches,
  shownDate,
  typedLength,
  value,
  wide,
} from './proofShared.mjs';

/**
 * Rows of docs/parity/functions/sales-order.md that had no case of their own (TR_SALE_ORD), at 1366x768. The expected
 * text and figures are the cited desktop lines'. `h` carries the screen helpers of salesOrder.mjs.
 */
export function salesOrderProofCases(h) {
  const { C, BOOK, LINE_W } = h;
  const ORDER = `tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`;
  const ITEM_HEADS = ['ItemName', 'ItCode', 'Group'];
  const REMOVE = 'This Row Record will Removed permantley ?';
  const open = async (ctx, customer = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await wide(page);
    await h.openOrder(page);
    if (customer) await h.pickCustomer(page, customer);
    return page;
  };
  const saved = async (page, label = 'Save') => {
    const response = await h.save(page, label);
    assert.ok([200, 201].includes(response.status()), await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const specs = async (page, n) => {
    const details = page.locator(`#sales-order-stones-${n - 1}`);
    for (let i = 0; i < 5 && !(await details.evaluate((el) => el.open)); i += 1)
      await details.locator('summary').click();
    return details;
  };
  const type = async (page, name, text) => {
    await box(page, name).fill(text);
    await box(page, name).blur();
  };
  /** The gold item in the product of one Design Book design. */
  const withDesign = (ctx, design, run) =>
    having(ctx, 'ITEM_MAST', `"IT_CODE"='${ITEMS.gold.code}'`, { PR_CODE: 'SP' }, async () => {
      const wipe = () =>
        exec(ctx, `DELETE FROM "DESIGN_DETL" WHERE tenant_id=$1 AND "DESIGN_NO"=$2`, design);
      await wipe();
      await exec(
        ctx,
        `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","PR_CODE","BOOK_NAME","DESIGN_NO","SR_NO","ITM_SIZE","KR_NAME","ITM_TOUCH","ITM_WEST_PRC","LBR_PRC","LBR_RATE")
         VALUES ($1,'01','SP','PROOF BOOK',$2,1,'14','KRP',91.6,2,0,150)`,
        design,
      );
      try {
        return await run();
      } finally {
        await wipe();
      }
    });
  /** A camera that shows a drawn picture (a canvas stream gives a frame only when something is drawn). */
  const withCamera = (page) =>
    page.addInitScript(() => {
      const picture = Object.assign(document.createElement('canvas'), { width: 64, height: 48 });
      setInterval(() => picture.getContext('2d').fillRect(0, 0, 64, 48), 50);
      navigator.mediaDevices.getUserMedia = async () => picture.captureStream(5);
    });

  return [
    C(
      'proof.header-and-helps',
      'T02',
      'read-only',
      'SOR-001: TR_SALE_ORD.cs:8333-8355 the form works in a SALES ORDER book; SOR-011, :10412-10451 the party help of the location; SOR-017, :3081 the name takes 50 characters; SOR-022, :10510-10543 the employee help, name and code; SOR-029, :11933-11951 the function date is checked on Enter; SOR-245, :9930-9947 Cancel clears the form',
      async (ctx) => {
        const page = await open(ctx, '');
        const books = await ctx.rows(
          `SELECT btrim("CO_BOOK") b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("MAIN_BOOK")='SALES ORDER' AND "CUR_USE"='Y' ORDER BY 1`,
        );
        const listed = await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .first()
          .locator('option')
          .evaluateAll((options) => options.map((o) => o.value).filter(Boolean));
        assert.deepEqual(
          listed.sort(),
          books.map((row) => row.b),
          'the SALES ORDER books in use',
        );
        const customer = box(page, 'Customer account');
        const opening = await customer.inputValue();
        const party = await checkHelp(page, customer, PARTY_HEADS, 3);
        assert.ok(party.codes.length > 0);
        const name = box(page, 'Customer Name');
        assert.equal(await typedLength(page, name, 50), 50);
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [emp] = await ctx.rows(
          `SELECT btrim("EMP_CODE") code FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY 1 LIMIT 1`,
        );
        const employee = page.locator('#sales-header-empCode');
        await checkHelp(page, employee, ['EmpName', 'Emp'], n);
        await employee.fill('ZZQ');
        await employee.press('Enter');
        await pickHelpRow(page, emp.code);
        assert.equal(await employee.inputValue(), emp.code);
        await h.openDetails(page);
        const day = page.locator('#sales-header-functionDate');
        await day.fill('45/02/2026');
        await day.press('Enter');
        const wrong = page.getByText('Date Not Valid...', { exact: true });
        await wrong.waitFor();
        await ctx.shot(page, 'sales-order-function-date');
        await page.keyboard.press('Enter');
        await wrong.waitFor({ state: 'detached' });
        await becomes(
          page,
          () => page.evaluate(() => document.activeElement?.id),
          'sales-header-functionDate',
          'the cursor stays in the date',
        );
        const cursor = () => page.evaluate(() => document.activeElement?.id);
        for (const text of [shownDate(businessToday()), '']) {
          await day.focus();
          await day.fill(text);
          await day.press('Enter');
          await becomes(
            page,
            async () => !['sales-header-functionDate', ''].includes(await cursor()),
            true,
            `the date "${text}" goes on`,
          );
        }
        await h.fillLine(page, 1, LINE_W);
        await button(page, 'Cancel').click();
        await becomes(page, () => value(page, 'Item code 1'), '', 'the rows are cleared');
        const cleared = [await customer.inputValue(), await employee.inputValue()];
        assert.deepEqual(cleared, [opening, '']);
        assert.notEqual(await name.inputValue(), 'ABCDEFGHIJ'.repeat(5));
        return {
          observation: `books ${listed.join(', ')}; party help ${party.rows} rows; name 50; employee help ${n}; 45/02/2026 told Date Not Valid...; Cancel left ${JSON.stringify(cleared)}`,
          expected: { books: listed, party: PARTY_HEADS, name: 50, date: 'Date Not Valid...' },
        };
      },
    ),
    C(
      'proof.item-grid-cells',
      'T03',
      'mutation',
      "SOR-053: TR_SALE_ORD.cs:7764-7790 an unknown ItCode opens ItemName, ItCode, Group; SOR-056, :7307-7372 F1 on Design lists the designs of the item's product, the pick fills Size, Touch, West% and the rate; SOR-059, :5678-5685 Pcs without decimals; SOR-077, :7407-7482 the arrows; SOR-082, :5489-5532 the total line; SOR-118, :6803-6814 Lbr% gives LbrRate = ItRate x % / 100; SOR-119, :6732-6799 a typed LbrAmt gives LbrRate = LbrAmt / weight",
      async (ctx) =>
        withDesign(ctx, 'SOP-1', async () => {
          const page = await open(ctx);
          const items = await checkHelp(page, box(page, 'Item code 1'), ITEM_HEADS, 2);
          await h.fillLine(page, 1, LINE_W);
          const lengths = {};
          for (const [name, cell] of Object.entries({
            ...{ ItCode: 'Item code 1', Design: 'Design item 1', Pcs: 'Pieces item 1' },
            ...{ GrWt: 'Gross weight item 1', ItRate: 'Rate item 1' },
          }))
            lengths[name] = await box(page, cell).evaluate((el) => el.maxLength);
          assert.deepEqual(lengths, { ItCode: 5, Design: 20, Pcs: 8, GrWt: 10, ItRate: 10 });
          await type(page, 'Pieces item 1', '2.5');
          assert.equal(await value(page, 'Pieces item 1'), '3', 'Format(2.5, "0")');
          await box(page, 'Design item 1').press('F1');
          const picker = page.getByRole('dialog', { name: 'Choose Design Book design' });
          const design = picker.getByRole('row').filter({ hasText: 'SOP-1' });
          await design.waitFor();
          assert.equal(await picker.locator('tbody tr').count(), 1, "the product's own designs");
          await ctx.shot(page, 'sales-order-design-f1');
          await design.getByRole('button', { name: /^Use SOP-1/ }).click();
          await reaches(page, 'Design item 1', 'the cursor is back in Design');
          assert.deepEqual(
            [await value(page, 'Design item 1'), await value(page, 'Size item 1')],
            ['SOP-1', '14'],
          );
          const row = await specs(page, 1);
          const cell = (field) => page.locator(`#sales-line-0-${field}`);
          assert.deepEqual(
            [
              Number(await cell('touch').inputValue()),
              Number(await cell('westPct').inputValue()),
              Number(await value(page, 'Labour rate item 1')),
            ],
            [91.6, 2, 150],
          );
          // 1,500 x 4% = 60 a gram; 5 g x 60 = 300.
          await cell('labourPct').focus();
          await cell('labourPct').fill('4');
          await cell('labourPct').blur();
          const byPercent = [
            Number(await value(page, 'Labour rate item 1')),
            Number(await value(page, 'Labour amount item 1')),
          ];
          assert.deepEqual(byPercent, [60, 300]);
          await box(page, 'Labour amount item 1').focus();
          await type(page, 'Labour amount item 1', '400');
          assert.equal(Number(await value(page, 'Labour rate item 1')), 80, '400 / 5 g');
          await row.scrollIntoViewIfNeeded();
          await ctx.shot(page, 'sales-order-labour');
          await button(page, '+ Add line').click();
          await h.fillLine(page, 2, { ...LINE_W, pcs: '2', gross: '6', net: '6' });
          await type(page, 'Less weight item 2', '1');
          await type(page, 'Other amount item 2', '25');
          await box(page, 'Pieces item 1').focus();
          await press(page, 'ArrowDown', 'Pieces item 2');
          await press(page, 'ArrowUp', 'Pieces item 1');
          await press(page, 'ArrowRight', 'Gross weight item 1');
          await press(page, 'ArrowLeft', 'Pieces item 1');
          const foot = await page
            .locator('table.grid', { has: box(page, 'Pieces item 1') })
            .locator('tfoot td')
            .allInnerTexts();
          const total = async (name) =>
            Number(await value(page, `${name} item 1`)) +
            Number(await value(page, `${name} item 2`));
          const figures = foot.map((text) => Number(text.replaceAll(',', '')));
          const sums = {
            Pcs: 5,
            GrWt: 11,
            LsWt: 1,
            NetWt: 10,
            ItAmt: await total('Item amount'),
            LbrAmt: await total('Labour amount'),
            OthAmt: 25,
            TotAmt: await total('Total amount'),
          };
          assert.equal(sums.LbrAmt, 640, '400 + 6 g gross x 40');
          assert.equal(sums.TotAmt, sums.ItAmt + sums.LbrAmt + 25);
          for (const [name, sum] of Object.entries(sums))
            assert.ok(figures.includes(sum), `${name} ${sum} in ${foot.join(' | ')}`);
          await ctx.shot(page, 'sales-order-grid-totals');
          const vchNo = await saved(page);
          const lines = await ctx.rows(
            `SELECT btrim("DESIGN_NO") design,"ITM_PCS"::float pcs,"LBR_PRC"::float pct,"LBR_RATE"::float rate,"LBR_AMT"::float amt
               FROM "SL_ORD_DETL" WHERE ${ORDER} ORDER BY "SR_NO"`,
            vchNo,
          );
          const expected = { design: 'SOP-1', pcs: 3, pct: 4, rate: 80, amt: 400 };
          assert.deepEqual(lines[0], expected);
          return {
            observation: `item help ${items.rows} rows; F1 chose SOP-1; Lbr% 4 gave ${byPercent.join(' / ')}; LbrAmt 400 gave 80; totals ${JSON.stringify(sums)}; order ${vchNo}`,
            expected: { line: expected, sums },
            database: { line: lines[0] },
            downstream: { order: vchNo },
          };
        }),
    ),
    C(
      'proof.stones-old-metal-and-upi',
      'T04',
      'read-only',
      'SOR-085: TR_SALE_ORD.cs:4835-4864 an unknown stone code opens the item help; SOR-086, :4902-4921 Enter in NetAmt of the last stone adds a row; SOR-087, :4755 Ctrl+D asks before it removes one; SOR-098, :4031 an old metal row opens with RTyp F; SOR-101, :4162-4191 its item help; SOR-090, :3828-3877 the UPI account help lists the bank and card groups 19, 22, 23, 21, 02 only, in the seven party columns, and a typed code of another group stands',
      async (ctx) => {
        const page = await open(ctx);
        const said = dialogs(page);
        await h.fillLine(page, 1, LINE_W);
        const row = await specs(page, 1);
        const stone = (name, n) => row.getByLabel(`${name} row ${n}`, { exact: true });
        const least = 2;
        await checkHelp(page, stone('ItCode', 1), ITEM_HEADS, least);
        await stone('ItCode', 1).fill(ITEMS.silver.code);
        await stone('ItCode', 1).press('Escape');
        for (const [name, text] of [
          ['Pcs', '2'],
          ['Weight', '0.5'],
          ['Rate', '100'],
        ])
          await stone(name, 1).fill(text);
        await stone('NetAmt', 1).focus();
        await page.keyboard.press('Enter');
        await stone('ItCode', 2).waitFor();
        await becomes(
          page,
          () => stone('ItCode', 2).evaluate((el) => el === document.activeElement),
          true,
          'the cursor is in the new stone row',
        );
        await stone('Pcs', 1).focus();
        await page.keyboard.press('Control+d');
        await becomes(page, async () => said.length, 2);
        assert.deepEqual(said.splice(0), [REMOVE, 'Record is Deleted....']);
        await becomes(page, () => stone('ItCode', 1).inputValue(), '', 'the stone is gone');
        await ctx.shot(page, 'sales-order-stone-row');
        await button(page, '+ Add old metal row').isVisible();
        await box(page, 'Old Gold Amt').focus();
        await page.keyboard.type('1');
        await page.keyboard.press('Enter');
        const metal = box(page, 'Old metal item line 1');
        await metal.waitFor();
        assert.equal(await value(page, 'Old metal rate type line 1'), 'F');
        await checkHelp(page, metal, ITEM_HEADS, least);
        await box(page, 'UPI Amt').press('F1');
        const upi = box(page, 'UPI AcCode line 1');
        await upi.waitFor();
        await upi.fill('ZZQ');
        await upi.press('Enter');
        const help = await readHelp(page);
        const groups = await ctx.rows(
          `SELECT DISTINCT btrim("AC_GR") gr FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")=ANY($2::text[]) ORDER BY 1`,
          help.codes,
        );
        assert.deepEqual(help.heads, PARTY_HEADS);
        assert.ok(help.codes.includes(PARTIES.bank.code), 'the bank account');
        assert.ok(!help.codes.includes(PARTIES.local.code), 'not a customer');
        assert.ok(
          groups.every(({ gr }) => ['19', '22', '23', '21', '02'].includes(gr)),
          JSON.stringify(groups),
        );
        await upi.fill(PARTIES.local.code);
        await upi.press('Enter');
        await becomes(
          page,
          () => page.getByTestId('upi-name-1').innerText(),
          PARTIES.local.name,
          'the typed code of any account is taken (:3828)',
        );
        await ctx.shot(page, 'sales-order-upi-account');
        return {
          observation: `stone help, a second stone on Enter, one removed after its question; RTyp F; UPI help ${help.rows} accounts of groups ${groups.map((g) => g.gr).join(', ')}`,
          expected: { rateType: 'F', upi: PARTY_HEADS, question: REMOVE },
        };
      },
    ),
    C(
      'proof.tag-fills-the-row',
      'T04',
      'mutation',
      'SOR-046: TR_SALE_ORD.cs:7583-7697 the tag fills the counter, bag weight, karigar cells, product code and hallmark numbers with their weights, and the save keeps them',
      async (ctx) => {
        const { tag } = await seedApprovalTag(ctx, 'SOP');
        await exec(
          ctx,
          `UPDATE "BAR_DETL" SET "EMP_ISU"='N',"BAG_WT"=0.35,"KR_NET_WT"=9.8,"KR_TOUCH"=92,"KR_WEST_PRC"=1.5,"KR_FINE"=9.163,"KR_NAME"='KRP',
                  "PR_CODE"='SP',"HM_ID"='HMA1',"HM_ID2"='HMA2',"HM_ID3"='HMA3',"HM_ID4"='HMA4',
                  "HM_ID_WT"=4,"HM_ID2_WT"=3,"HM_ID3_WT"=2,"HM_ID4_WT"=1
            WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        );
        try {
          const page = await open(ctx);
          const cell = box(page, 'Tag item 1');
          await cell.fill(tag);
          await cell.press('Enter');
          await becomes(page, async () => Number(await value(page, 'Gross weight item 1')), 10.5);
          await specs(page, 1);
          const shown = [
            await value(page, 'Counter item 1'),
            Number(await page.locator('#sales-line-0-bagWt').inputValue()),
          ];
          assert.deepEqual(shown, ['001', 0.35]);
          await type(page, 'Rate item 1', '6000');
          await ctx.shot(page, 'sales-order-tag-row');
          const vchNo = await saved(page);
          const [line] = await ctx.rows(
            `SELECT btrim("TBL_CODE") counter,"BAG_WT"::float bag,"KR_NET_WT"::float krnet,"KR_TOUCH"::float krtouch,"KR_WEST_PRC"::float krwest,
                    "KR_FINE"::float krfine,btrim("KR_NAME") kr,btrim("PR_CODE") pr,btrim("HM_ID") h1,btrim("HM_ID2") h2,btrim("HM_ID3") h3,btrim("HM_ID4") h4,
                    "HM_ID_WT"::float w1,"HM_ID2_WT"::float w2,"HM_ID3_WT"::float w3,"HM_ID4_WT"::float w4
               FROM "SL_ORD_DETL" WHERE ${ORDER}`,
            vchNo,
          );
          const expected = {
            ...{ counter: '001', bag: 0.35, krnet: 9.8, krtouch: 92, krwest: 1.5, krfine: 9.163 },
            ...{ kr: 'KRP', pr: 'SP', h1: 'HMA1', h2: 'HMA2', h3: 'HMA3', h4: 'HMA4' },
            ...{ w1: 4, w2: 3, w3: 2, w4: 1 },
          };
          assert.deepEqual(line, expected);
          await h.loadOrder(page, vchNo);
          dialogs(page);
          const deleted = await h.deleteLoaded(page, vchNo);
          assert.equal(deleted.status(), 200, await deleted.text());
          return {
            observation: `${tag} showed counter and bag weight ${shown.join(', ')}; order ${vchNo} kept ${JSON.stringify(line)}`,
            expected,
            database: { line },
            downstream: { deleted: vchNo },
          };
        } finally {
          await dropTag(ctx, tag);
        }
      },
    ),
    C(
      'proof.next-number-stays',
      'T05',
      'mutation',
      'SOR-005, B38: CLEAR_DATA writes MAX(VCH_NO) + 1 into the number box on every clear (TR_SALE_ORD.cs:8496-8507): Cancel on a new order shows it again, and a book setup that answers after the number does not empty the box',
      async (ctx) => {
        const page = await open(ctx, '');
        const number = page.locator('#sales-order-number');
        const shows = (expected, when) =>
          becomes(page, () => number.inputValue(), expected, `the number ${when}`);
        await becomes(page, async () => /^\d{5}$/.test(await number.inputValue()), true);
        const next = await number.inputValue();
        for (const time of ['first', 'second']) {
          await button(page, 'Cancel').click();
          await page.waitForTimeout(800);
          await shows(next, `after the ${time} Cancel`);
        }
        const setup = '**/api/sales-orders/configuration*';
        await page.route(setup, async (route) => {
          await new Promise((done) => setTimeout(done, 2500));
          await route.continue();
        });
        try {
          await page.reload();
          await h.openOrder(page);
          await page.waitForTimeout(3500);
          await shows(next, 'when the setup of the book answers late');
        } finally {
          await page.unroute(setup);
        }
        const vchNo = await h.createOrder(ctx, page);
        assert.equal(vchNo, next, 'the order is saved under the number shown');
        const rows = await ctx.rows(`SELECT "VCH_NO" vch FROM "SL_ORD_DATA" WHERE ${ORDER}`, vchNo);
        assert.deepEqual(rows, [{ vch: next }]);
        return {
          observation: `the box kept ${next} through Cancel and a late setup, and the order took it`,
          expected: { next },
          database: { rows },
          downstream: { saved: vchNo },
        };
      },
    ),
    C(
      'proof.escape-and-blank-number',
      'T05',
      'refusal',
      'SOR-161: TR_SALE_ORD.cs:9742-9768 Esc in the grid goes to the totals, in the totals to the employee, and elsewhere closes the form while nothing changed; the web counts the item codes and the money too; SOR-175, :9045-9049 a save without a number says Please Insert VchNo and try',
      async (ctx) => {
        const page = await open(ctx);
        const count = async () =>
          (
            await ctx.rows(
              `SELECT count(*)::int n FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
            )
          )[0].n;
        const before = await count();
        await h.fillLine(page, 1, LINE_W);
        const number = page.locator('#sales-order-number');
        await number.dblclick(); // the number opens on a double click (:10241-10244)
        await number.fill('');
        await button(page, 'Save').click();
        await page.getByText('Please Insert VchNo and try', { exact: true }).waitFor();
        assert.equal(await count(), before);
        await ctx.shot(page, 'sales-order-blank-number');
        await box(page, 'Gross weight item 1').focus();
        await press(page, 'Escape', 'Tax');
        await press(page, 'Escape', 'Employee');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        const path = () => new URL(page.url()).pathname;
        assert.equal(path(), '/txn/sales-order', 'a changed order stays');
        await button(page, 'Cancel').click();
        await becomes(page, () => value(page, 'Item code 1'), '');
        // Money or an item code alone keeps the order open too (the desktop drops both).
        for (const [cell, text, what] of [
          ['Upi / Cash Amt', '500', 'an advance'],
          ['Item code 1', ITEMS.gold.code, 'an item code'],
        ]) {
          await box(page, cell).fill(text);
          await box(page, cell).blur();
          await box(page, 'Customer Name').focus();
          await page.keyboard.press('Escape');
          await page.waitForTimeout(500);
          assert.equal(path(), '/txn/sales-order', `${what} alone stays`);
          assert.equal(await value(page, cell), text);
          await button(page, 'Cancel').click();
          await becomes(page, () => value(page, cell), '', 'Cancel empties it');
        }
        await box(page, 'Customer Name').focus();
        await page.keyboard.press('Escape');
        await becomes(page, async () => path() !== '/txn/sales-order', true, 'the form closed');
        const left = path();
        const vchNo = await h.createOrder(ctx, page, { advance: 500 });
        await h.openOrder(page);
        await h.loadOrder(page, vchNo);
        await page.locator('#sales-header-vchDesc').focus();
        await page.keyboard.press('Escape');
        await becomes(
          page,
          async () => path() !== '/txn/sales-order',
          true,
          'an opened order not changed closes too',
        );
        return {
          observation: `the save without a number was refused; Esc went to Tax, Employee, stayed with the item, with an advance and with an item code alone, and closed to ${left} without them`,
          expected: { message: 'Please Insert VchNo and try', walk: ['Tax', 'Employee', left] },
          database: { orders: before },
        };
      },
    ),
    C(
      'proof.rate-cut-edit',
      'T05',
      'mutation',
      'SOR-232: TR_SALE_ORD.cs:9124-9135 an order whose advance was cut into gold at a rate opens and saves again: the advance is RCUT_AMT, ADV_AMT is 0, with the rate and the fine; without the rate it is an advance again',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 1, LINE_W);
        const cut = async (rate) => {
          await box(page, 'Tot Adv Rate').focus();
          await box(page, 'Tot Adv Rate').fill(rate);
          await box(page, 'Tot Adv Rate').press('Enter');
        };
        const stored = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT "ADV_AMT"::float adv,"RCUT_AMT"::float cut,"RCUT_RATE"::float rate,"RCUT_FINE"::float fine FROM "SL_ORD_DATA" WHERE ${ORDER}`,
              vchNo,
            )
          )[0];
        await box(page, 'Upi / Cash Amt').fill('3000');
        await cut('6000');
        const vchNo = await saved(page);
        const rows = { created: await stored(vchNo) };
        await h.loadOrder(page, vchNo);
        assert.equal(Number(await value(page, 'Fine')), 0.5);
        await box(page, 'Upi / Cash Amt').fill('4500');
        await cut('5000');
        await ctx.shot(page, 'sales-order-rate-cut');
        await saved(page, 'Update');
        rows.edited = await stored(vchNo);
        await h.loadOrder(page, vchNo);
        await cut('0');
        await saved(page, 'Update');
        rows.advance = await stored(vchNo);
        const expected = {
          created: { adv: 0, cut: 3000, rate: 6000, fine: 0.5 },
          edited: { adv: 0, cut: 4500, rate: 5000, fine: 0.9 },
          advance: { adv: 4500, cut: 0, rate: 0, fine: 0 },
        };
        assert.deepEqual(rows, expected);
        return {
          observation: `order ${vchNo}: ${JSON.stringify(rows)}`,
          expected,
          database: rows,
          downstream: { order: vchNo },
        };
      },
    ),
    C(
      'proof.picture-by-camera',
      'T06',
      'mutation',
      'SOR-271: TR_SALE_ORD.cs:11420-11424, :11472-11476 a row without a design or tag number says Please Insert Design No and Try..; SOR-270, :11410-11464 the camera takes the picture of a new row and of a saved one; SOR-274, :10372-10387 the picture is enlarged and made small again',
      async (ctx) => {
        const { page } = await ctx.session();
        await wide(page);
        await withCamera(page);
        await h.openOrder(page);
        await h.pickCustomer(page, PARTIES.local.code);
        const said = dialogs(page);
        await h.fillLine(page, 1, LINE_W);
        const panel = page.getByTestId('sales-order-new-image');
        const start = panel.getByRole('button', { name: 'Use camera', exact: true });
        await start.click();
        await panel.getByTestId('sales-order-new-image-file').click();
        await becomes(page, async () => said.length, 2);
        const message = 'Please Insert Design No and Try..';
        assert.deepEqual(said.splice(0), [message, message]);
        await box(page, 'Design item 1').fill('SOP-CAM');
        const capture = async (at) => {
          await at.getByRole('button', { name: 'Use camera', exact: true }).click();
          const take = at.getByRole('button', { name: 'Capture photo', exact: true });
          await take.waitFor();
          await page.waitForTimeout(400);
          await take.click();
        };
        await capture(panel);
        await page.getByTestId('sales-order-new-image-name').waitFor();
        await ctx.shot(page, 'sales-order-camera-new-row');
        const vchNo = await saved(page);
        await h.loadOrder(page, vchNo);
        const preview = page.getByTestId('sales-order-image-preview');
        await preview.waitFor();
        const source = () => preview.getAttribute('src');
        const first = await source();
        assert.ok(first.startsWith('data:image/jpeg;base64,'), 'the photograph of the new row');
        const size = () => preview.evaluate((el) => el.style.maxWidth);
        const sizes = [await size()];
        for (const name of ['Enlarge order image', 'Shrink order image']) {
          await page.getByRole('button', { name, exact: true }).click();
          sizes.push(await size());
        }
        assert.deepEqual(sizes, ['220px', '100%', '220px']);
        const [again] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && r.url().includes(`${vchNo}/image`),
          ),
          capture(page.getByTestId('sales-order-image')),
        ]);
        assert.equal(again.status(), 200, await again.text());
        await page.getByText('Loading or saving image…').waitFor({ state: 'detached' });
        await preview.waitFor();
        await preview.scrollIntoViewIfNeeded();
        await ctx.shot(page, 'sales-order-camera-saved-row');
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_KEY" LIKE '%SOP-CAM%'`,
        );
        assert.equal(n, 1);
        return {
          observation: `twice ${message}; the camera's picture came back with order ${vchNo}, ${sizes.join(' / ')}; the saved row took another; ${n} stored`,
          expected: { message, sizes: ['220px', '100%', '220px'] },
          database: { images: n },
          downstream: { order: vchNo },
        };
      },
    ),
  ];
}
