import assert from 'node:assert/strict';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { pick, value } from '../fixtures/pickers.mjs';

/**
 * Package C8, Transaction → Wh Sales: the boxes, keys and settings of TR_WH_SALE the web form had not. Part of the
 * `wholesale-sale` feature; every citation is a line of the NextDm TR_WH_SALE.cs.
 */
const cell = (page, name) => page.getByLabel(name, { exact: true });
const QUESTION = 'Creat New Addres ?';

/** Answer the question Enter in Party Name asks (:15758-15850). */
export async function answerAddress(page, answer) {
  await page
    .getByRole('alertdialog', { name: QUESTION })
    .getByRole('button', { name: answer, exact: true })
    .click();
}
/** Enter in Party Name, Yes: the address panel with the cursor in its first line. */
export async function openAddress(page) {
  await cell(page, 'Party name').press('Enter');
  await answerAddress(page, 'Yes');
  await cell(page, 'City').waitFor();
}
async function focusOn(page, name) {
  const now = () =>
    page.evaluate(() => {
      const at = document.activeElement;
      return at?.getAttribute('aria-label') || at?.id || '';
    });
  for (let i = 0; i < 40 && (await now()) !== name; i++) await page.waitForTimeout(100);
  assert.equal(await now(), name, `the cursor is on ${name}`);
}

export const c8Cases = ({
  C,
  open: openScreen,
  seedTag,
  sell,
  save,
  voucherOf,
  load,
  setFlag,
  day,
}) => {
  const open = async (ctx, credentials) => {
    const opened = await openScreen(ctx, credentials);
    await opened.page.setViewportSize({ width: 1366, height: 768 });
    return opened;
  };
  /** Company settings for one case, put back afterwards. */
  const withSettings = async (ctx, settings, run) => {
    const undo = [];
    try {
      for (const [table, column] of settings)
        undo.push(await setFlag(ctx, { table, column, where: `"CO_CODE"='01'` }, 'Y'));
      return await run();
    } finally {
      for (const back of undo.reverse()) await back();
    }
  };
  const loose = async (page, row, weight) => {
    await pick(page, `ItCode Issue line ${row}`, ITEMS.gold.code);
    await cell(page, `GrWt Issue line ${row}`).fill(String(weight));
    await cell(page, `Touch Issue line ${row}`).fill('100');
  };
  return [
    C(
      'c8.header-boxes-and-address',
      'T01',
      'mutation',
      'WHS-005, 007, 012, 030: Voucher No is read-only until a double click (:11988, :14339-14342); a double click on Book shows the hidden number (:14757-14760); the time stands beside the date (:11984); Enter in Party Name asks "Creat New Addres ?" starting on No, and Yes opens the address, whose Mobile goes on to the grid (:15758-15850)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const number = cell(page, 'Voucher No');
        assert.equal(await number.isEditable(), false, 'locked');
        await number.dblclick();
        assert.equal(await number.isEditable(), true, 'a double click unlocks it');
        assert.match(
          await page.getByTestId('wholesale-sale-time').textContent(),
          /^\d\d:\d\d:\d\d$/,
          'the time the form opened',
        );
        for (const label of ['City', 'Mobile', 'Address 1'])
          assert.equal(await cell(page, label).count(), 0, `${label} is not on the form`);
        await cell(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        await cell(page, 'Party name').press('Enter');
        await page.getByRole('alertdialog', { name: QUESTION }).waitFor();
        await page.keyboard.press('Enter'); // the default button is No
        await focusOn(page, 'TagNo Issue line 1');
        assert.equal(await cell(page, 'City').count(), 0);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await value(page, 'Party', '');
        const typeAddress = async () => {
          await openAddress(page);
          await focusOn(page, 'sales-address-address1');
          await ctx.shot(page, 'c8-address');
          for (const text of ['SHOP 4', 'RING ROAD', 'NEAR GATE', 'SURAT', '9824000008']) {
            await page.keyboard.type(text);
            await page.keyboard.press('Enter');
          }
          await focusOn(page, 'TagNo Issue line 1');
        };
        const made = await sell(page, {
          tag: t.tag,
          cutFine: t.fine,
          cash: 59540,
          before: typeAddress,
        });
        assert.equal(made.status(), 201, await made.text());
        const no = await voucherOf(made);
        const [row] = await ctx.rows(
          `SELECT "ADD1","ADD2","ADD3","CITY","HD_VCH_NO" FROM "RATE_CUT_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          no,
        );
        assert.deepEqual(
          [row.ADD1, row.ADD2, row.ADD3, row.CITY],
          ['SHOP 4', 'RING ROAD', 'NEAR GATE', 'SURAT'],
        );
        await load(page, no);
        // U491: the Book of a loaded voucher is locked, and dblclick() waits for the box of a caption to be enabled. So the
        // mouse itself presses twice on the caption, as the operator does.
        const caption = await page.getByText('Book', { exact: true }).first().boundingBox();
        await page.mouse.dblclick(caption.x + caption.width / 2, caption.y + caption.height / 2);
        await value(page, 'Hidden voucher no', String(row.HD_VCH_NO));
        await ctx.shot(page, 'c8-hidden-number');
        return {
          observation: `voucher ${no}: address stored, hidden number ${row.HD_VCH_NO}`,
          expected: { city: 'SURAT' },
          database: { row },
          downstream: { hidden: row.HD_VCH_NO },
        };
      },
    ),
    C(
      'c8.removed-row-keeps-numbers',
      'T09',
      'mutation',
      'WHS-140, 391: a removed issue row stays as an empty numbered row with "Please Save This Voucher Then Effect...." (:10240-10256) and is left out of the save, so row 3 keeps SR_NO 3 (:13040, :13058); the delete says "Delete Success." (:13548)',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        for (const [row, weight] of [
          [1, 1],
          [2, 2],
          [3, 3],
        ])
          await loose(page, row, weight);
        await cell(page, 'GrWt Issue line 2').press('Control+d');
        await value(page, 'ItCode Issue line 2', '');
        await page
          .getByTestId('wholesale-sale-status')
          .getByText('Please Save This Voucher Then Effect....')
          .waitFor();
        await value(page, 'GrWt Issue line 3', '3');
        await ctx.shot(page, 'c8-removed-row');
        const made = await save(page);
        assert.equal(made.status(), 201, await made.text());
        const no = await voucherOf(made);
        const lines = await ctx.rows(
          `SELECT "SR_NO"::int sr,"ITM_GWT"::float8 wt FROM "RATE_CUT_ISU"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY 1`,
          no,
        );
        assert.deepEqual(lines, [
          { sr: 1, wt: 1 },
          { sr: 3, wt: 3 },
        ]);
        await load(page, no);
        await page.getByRole('button', { name: 'Delete', exact: true }).click();
        await page.getByTestId('wholesale-sale-status').getByText('Delete Success.').waitFor();
        return {
          observation: `voucher ${no}: rows 1 and 3 kept their numbers`,
          expected: { sr: [1, 3] },
          database: { lines },
          downstream: { deleted: no },
        };
      },
    ),
    C(
      'c8.escape-steps-and-closes',
      'T17',
      'read-only',
      'WHS-143: Esc goes from the issue grid to the first receive row, from there to Ac Amt Dr, from the totals to the Employee, and closes the form while its figures are those it opened with (:13552-13605); a typed weight keeps it open',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'GrWt Issue line 1').press('Escape');
        await focusOn(page, 'ItCode Receive line 1');
        await page.keyboard.press('Escape');
        await focusOn(page, 'wholesale-sale-settleDrAmt');
        await cell(page, 'Received Cash Amt').press('Escape');
        await focusOn(page, 'Employee');
        await loose(page, 1, 2);
        await cell(page, 'Bill No').press('Escape');
        await page.waitForTimeout(500);
        assert.equal(new URL(page.url()).pathname, '/txn/wholesale-sale', 'changed: stays');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await value(page, 'GrWt Issue line 1', '');
        await cell(page, 'Bill No').press('Escape');
        await page.waitForURL((at) => at.pathname !== '/txn/wholesale-sale');
        return { observation: 'Esc walked the grids and closed', expected: { closed: true } };
      },
    ),
    C(
      'c8.hidden-issue-cells',
      'T01',
      'read-only',
      'WHS-108, 124, 126: the issue grid has no NetFine, tag cost, tag detail or source voucher cells, which have no width on the desktop (:7966-8226), on a company whose setup hides nothing; ItmLot stands only on a company with ITM_WITH_LOT_STK = Y (:7988-7998)',
      async (ctx) => {
        const { page } = await open(ctx);
        const heads = await page
          .getByRole('table', { name: 'Issue lines' })
          .getByRole('columnheader')
          .allTextContents();
        assert(heads.includes('Counter'), 'the setup hides nothing');
        const hidden =
          'NetFine,TagCost,LotNo,KrName,PrCode,TagGwt,TagNwt,McxRate,AdjWt,IsuLc,IsuYear,IsuBook,OrdNo,IsuSr,ItmLot';
        const found = hidden.split(',').filter((name) => heads.includes(name));
        assert.deepEqual(found, []);
        const received = await page
          .getByRole('table', { name: 'Receive lines' })
          .getByRole('columnheader')
          .allTextContents();
        assert(
          received.includes('Counter') && !received.includes('NetFine'),
          'WHS-173, :6133-6312',
        );
        return { observation: heads.join(','), expected: { hidden } };
      },
    ),
    C(
      'c8.company-settings',
      'T04',
      'mutation',
      'WHS-049, 051, 055, 061, 074, 137 on a company with the settings: the Oth Wt Less box after the party (:14643-14645), whose tick takes a marked stone off the weight (:10893-10910, :14026-14035); the Itm Img box (:11830); the design first in the tag help (:10500-10538); a lot’s stock in GrWt and NetWt (:11005-11056); Enter on the last cell saves the party’s touch (:11305-11323); a double click on the form opens New Print Insert (:17308-17332)',
      (ctx) =>
        withSettings(
          ctx,
          [
            ['CO_SET_NEW', 'OTH_ITM_WT_REMOVE'],
            ['CO_SET_NEW', 'WH_BILL_IMG'],
            ['CO_SET_NEW', 'DESIGN_HELP'],
            ['CO_SET_NEW', 'ITM_WITH_LOT_STK'],
            ['CO_SET', 'TOUCH_AUTO_SAVE'],
          ],
          async () => {
            const run = (sql, ...args) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...args);
            await run(
              `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","OTH_ITM_WT_REMOVE")
               SELECT $1::text,'01','C8BD','C8 BEADS','O','Y'
                WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "IT_CODE"='C8BD')`,
            );
            const t = await seedTag(ctx, { net: 10 });
            await run(
              `UPDATE "BAR_DETL" SET "DESIGN_NO"='C8DSN' WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
              t.tag,
            );
            await run(
              `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","TAG_NO","VCH_SRNO",
                 "IT_CODE","IT_PCS","IT_GWT","IT_CON_PRC","IT_CON_WT","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_NET_AMT")
               SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO",1,"TAG_NO","VCH_SRNO",'C8BD',2,0.5,0,0,'G',0,0,0
                 FROM "BAR_DETL" WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
              t.tag,
            );
            await run(
              `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
                 "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT","ITM_LOT")
               VALUES ($1::text,'01','01',$2::text,'TOP','09274',1,1,$3::date,$4::text,'N',0,'O','+',1,1,7.25,7.25,'C8LOT')`,
              day.slice(0, 4) + '-' + (Number(day.slice(0, 4)) + 1),
              day,
              ITEMS.gold.code,
            );
            const { page } = await open(ctx);
            await cell(page, 'Date').fill(day);
            await pick(page, 'Party', PARTIES.local.code);
            await focusOn(page, 'wholesale-sale-oth-wt-less');
            await page.keyboard.press('Space');
            await page.keyboard.press('Enter');
            await focusOn(page, 'TagNo Issue line 1');
            await page.getByRole('checkbox', { name: 'Itm Img' }).waitFor();
            // An unknown tag opens the tag help, DesignNo first.
            await page.keyboard.type('NOTAG');
            await page.keyboard.press('Enter');
            const help = page.getByRole('dialog');
            await help.waitFor();
            const heads = await help.getByRole('columnheader').allTextContents();
            assert.match(heads[0], /DesignNo/, `the design leads: ${heads}`);
            await ctx.shot(page, 'c8-design-help');
            await page.keyboard.press('Escape');
            await help.waitFor({ state: 'detached' });
            await pick(page, 'TagNo Issue line 1', t.tag);
            await value(page, 'OthWt Issue line 1', '0.5');
            await value(page, 'NetWt Issue line 1', '9.5');
            // A lot with stock gives its weight; an unknown one opens the list.
            const lot = cell(page, 'ItmLot Issue line 2');
            await pick(page, 'ItCode Issue line 2', ITEMS.gold.code);
            await lot.fill('NOLOT');
            await lot.press('Enter');
            const lots = page.getByRole('dialog', { name: 'Item lots' });
            await lots.getByText('C8LOT', { exact: true }).waitFor();
            await ctx.shot(page, 'c8-lots');
            await page.keyboard.press('Escape');
            await lots.waitFor({ state: 'detached' });
            await lot.fill('C8LOT');
            await lot.press('Enter');
            await value(page, 'GrWt Issue line 2', '7.250');
            await value(page, 'NetWt Issue line 2', '7.250');
            await cell(page, 'Touch Issue line 2').fill('92');
            await cell(page, 'West% Issue line 2').fill('1.5');
            await cell(page, 'LbrRate Issue line 2').fill('40');
            const saved = page.waitForResponse((r) => r.url().includes('/wholesale-sales/touch'));
            await cell(page, 'Mrp Issue line 2').press('Enter'); // column 41 (:11301)
            assert.equal((await saved).status(), 200);
            const [touch] = await ctx.rows(
              `SELECT "AC_TOUCH"::float8 t,"AC_WEST"::float8 w,"AC_LBR_RATE"::float8 l FROM "TOUCH_MAST"
                WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "AC_IT_CODE"=$3`,
              PARTIES.local.code,
              ITEMS.gold.code,
            );
            assert.deepEqual(touch, { t: 92, w: 1.5, l: 40 });
            await page.getByRole('heading', { name: 'Wh Sales', exact: true }).dblclick();
            const name = cell(page, 'New Print Insert');
            await name.fill('C8Print');
            await name.press('F1');
            await page
              .getByText('New Report is Insert ok...Please This Form Close And Reopen...')
              .waitFor();
            const made = await save(page);
            assert.equal(made.status(), 201, await made.text());
            const no = await voucherOf(made);
            const lines = await ctx.rows(
              `SELECT "ITM_OTH_WT"::float8 oth,"ITM_NWT"::float8 net,"ITM_LOT" lot FROM "RATE_CUT_ISU"
                WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              no,
            );
            assert.deepEqual(
              lines.map(({ oth, net }) => [oth, net]),
              [
                [0.5, 9.5],
                [0, 7.25],
              ],
            );
            assert.equal(lines[1].lot, 'C8LOT');
            const files = await ctx.rows(
              `SELECT "CO_CODE" FROM "PRINT_MAST" WHERE tenant_id=$1 AND "PRINT_FILE"='C8Print'`,
            );
            assert.equal(files.length, 1);
            await run(
              `DELETE FROM "TOUCH_MAST" WHERE tenant_id=$1::text AND "AC_CODE"=$2::text`,
              PARTIES.local.code,
            );
            await run(
              `DELETE FROM "PRINT_MAST" WHERE tenant_id=$1::text AND "PRINT_FILE"='C8Print'`,
            );
            return {
              observation: `voucher ${no}: 0.500 beads off the tag, lot C8LOT 7.250, touch list 92 / 1.5 / 40`,
              expected: { net: 9.5, lot: 7.25 },
              database: { lines, touch },
              downstream: { files },
            };
          },
        ),
    ),
    C(
      'c8.rights-and-changed-number',
      'T06',
      'refusal',
      'WHS-253, 386: without the right an edit and a delete answer "You Have No Rights....." (:12822-12826, :13508-13520); WHS-393: a number another user took is announced as "Current Voucher No has been changd New Voucher No is ..." (:12887)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const other = await seedTag(ctx);
        const { page } = await open(ctx);
        // A second screen saves first, so this one's number is taken.
        const messages = [];
        page.on('dialog', (dialog) => messages.push(dialog.message()));
        const second = await openScreen(ctx);
        const first = await sell(second.page, { tag: other.tag, cutFine: other.fine, cash: 59540 });
        assert.equal(first.status(), 201, await first.text());
        const made = await sell(page, { tag: t.tag, cutFine: t.fine, cash: 59540 });
        assert.equal(made.status(), 201, await made.text());
        const no = await voucherOf(made);
        assert.deepEqual(messages, [
          `Current Voucher No has been changd New Voucher No is  '${no}'`,
        ]);
        const clerk = await open(ctx, {
          user: USERS.printViewer.user,
          password: process.env.FEATURE_E2E_PASSWORD,
        });
        await load(clerk.page, no);
        const asked = [];
        for (const [button, method] of [
          ['Update', 'PUT'],
          ['Delete', 'DELETE'],
        ]) {
          await clerk.page.route('**/api/wholesale-sales/**', (route) =>
            route.request().method() === method
              ? route.fulfill({ status: 403, json: { error: 'forbidden' } })
              : route.continue(),
          );
          await clerk.page.getByRole('button', { name: button, exact: true }).click();
          await clerk.page.getByRole('alert').getByText('You Have No Rights.....').waitFor();
          asked.push(button);
          await clerk.page.unroute('**/api/wholesale-sales/**');
        }
        const [kept] = await ctx.rows(
          `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          no,
        );
        assert.equal(kept.n, 1);
        return {
          observation: `${asked.join(' and ')} refused in the desktop's words; ${messages[0]}`,
          expected: { text: 'You Have No Rights.....' },
          database: { kept },
        };
      },
    ),
  ];
};
