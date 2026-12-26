import assert from 'node:assert/strict';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/**
 * The tag grid's order link and HuId boxes (TR_PURC.cs:10016-10060, :15867-16042, :13216-13219; PUR-098, 111, 144, 207, 213,
 * 214), at 1366x768. OrdNo is off in the Lite template, so the case switches the column on and puts it back.
 */
export function purchaseTagOrderCases(C, s) {
  const { BOOK, LINE_G, openPurchase, pickSupplier, fillLine, save, loadVoucher } = s;
  const year = `${fiscalYearStart()}-${fiscalYearStart() + 1}`;
  return [
    C(
      'desk.tag-order-and-huids',
      'T04',
      'mutation',
      "PUR-098, 106, 111, 144, 207, 213, 214: F1 in OrdNo of a tag brings the karigar's open order; the HuId boxes walk with Enter and F1 in GrWt adds their weights; the save keeps all of it and marks the order tagged",
      async (ctx) => {
        const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const [item] = await ctx.rows(
          `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        );
        const setCodes = (pr, tt) =>
          run(
            `UPDATE "ITEM_MAST" SET "PR_CODE"=$2,"TAG_TYPE"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"='${ITEMS.gold.code}'`,
            pr,
            tt,
          );
        const column = `tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL' AND "COL_NAME"='OrdNo'`;
        const had = await ctx.rows(`SELECT "YES_NO" shown FROM "COL_MAST" WHERE ${column}`);
        const showOrder = async (shown) => {
          await run(`DELETE FROM "COL_MAST" WHERE ${column}`);
          await run(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01','TAG_DETL','OrdNo','OrdNo','N',$2)`,
            shown,
          );
        };
        const wipe = async () => {
          await run(`DELETE FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"='90012'`);
          await run(`DELETE FROM "APR_DETL" WHERE tenant_id=$1 AND "ISU_NO"='90012'`);
        };
        const flags = async () =>
          (
            await ctx.rows(
              `SELECT (SELECT "TAG_GEN" FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"='90012') tagged,
                      (SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "ISU_NO"='90012') received`,
            )
          )[0];
        try {
          await wipe();
          await setCodes('GL', 'T');
          await showOrder('N');
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openPurchase(page);
          assert.equal(await page.getByLabel('Tag OrdNo row 1', { exact: true }).count(), 0);

          await showOrder('Y');
          await run(
            `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","IT_CODE","TAG_GEN","TAG_SALE","DESIGN_ISU")
             VALUES ($1,'01','01',$2::text,'SO','90012',1,3,$3,'N','N','Y')`,
            year,
            ITEMS.gold.code,
          );
          await run(
            `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","DESIGN_NO","ITM_SIZE","ISU_REC","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO","ISU_LC_CODE","ISU_AC_NAME")
             VALUES ($1,'01','01',$2::text,'051','00001',1,$3,'D7','12','N','90012',$2::text,'SO',3,'01','ORDER CUSTOMER')`,
            year,
            ITEMS.gold.code,
          );
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const tag = (label) => page.getByLabel(`Tag ${label} row 1`, { exact: true });
          const mark = (label) => page.getByLabel(`Tag ${label}`, { exact: true });
          await tag('OrdNo').focus();
          await page.keyboard.press('F1');
          const help = page.locator('[role="dialog"][data-lookup-open]');
          await help.getByText('ORDER CUSTOMER', { exact: true }).waitFor();
          await ctx.shot(page, 'tag-order-help');
          await page.keyboard.press('Enter');
          await help.waitFor({ state: 'detached' });
          const filled = {};
          for (const label of ['OrdNo', 'ItCode', 'Design', 'Size'])
            filled[label] = await tag(label).inputValue();
          assert.deepEqual(filled, {
            ...{ OrdNo: '90012', ItCode: ITEMS.gold.code, Design: 'D7', Size: '12' },
          });
          // The tag's number comes when the cursor leaves ItCode.
          await tag('ItCode').focus();
          await tag('HuId').focus();
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Tag TagNo row 1"]')?.value,
          );

          const at = (label) =>
            page.waitForFunction(
              (name) => document.activeElement?.getAttribute('aria-label') === name,
              `Tag ${label}`,
            );
          await page.keyboard.type('HU1');
          for (const [text, next] of [
            ['', 'HuWt'],
            ['6', 'HuId2'],
            ['HU2', 'HuId2 weight'],
          ]) {
            if (text) await page.keyboard.type(text);
            await page.keyboard.press('Enter');
            await at(next);
          }
          // A HuId without its weight is held, word for word (:15896-15899).
          const said = new Promise((resolve) => page.once('dialog', (d) => resolve(d)));
          await page.keyboard.press('Enter');
          const dialog = await said;
          assert.equal(dialog.message(), 'Please Insert HmId2 Weight and try...');
          await dialog.accept().catch(() => {});
          await mark('HuId2 weight').fill('4');
          await mark('HuId2 weight').press('Enter');
          await at('HuId3');
          await page.keyboard.press('Enter');
          await at('Pcs row 1');
          await tag('GrWt').focus();
          await page.keyboard.press('F1');
          assert.equal(await tag('GrWt').inputValue(), '10', '6 and 4');
          await ctx.shot(page, 'tag-huids');
          const sideways = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          assert.ok(sideways <= 0, `the page scrolls sideways by ${sideways}px at 1366x768`);

          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [stored] = await ctx.rows(
            `SELECT "ORD_NO" ord,"ORD_SRNO"::int sr,"ORD_YRCD" yr,"ORD_DBCD" book,"HM_ID" h1,"HM_ID2" h2,"HM_ID_WT"::float w1,
                    "HM_ID2_WT"::float w2,"ITM_GWT"::float gwt
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(stored, {
            ...{ ord: '90012', sr: 3, yr: year, book: 'SO', h1: 'HU1', h2: 'HU2' },
            ...{ w1: 6, w2: 4, gwt: 10 },
          });
          assert.deepEqual(await flags(), { tagged: 'Y', received: 'Y' });
          // CLEAR_DATA after the save ends in Vch No (TR_PURC.cs:11727).
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          );

          await openPurchase(page);
          await loadVoucher(page, vchNo);
          assert.equal(await tag('OrdNo').inputValue(), '90012');
          await tag('GrWt').focus();
          assert.equal(await mark('HuId2 weight').inputValue(), '4.000');
          // PUR-106: Enter on Image N passes on; Y opens the camera of a tag without a photograph (:10515-10530).
          await page.evaluate(() => {
            const picture = Object.assign(document.createElement('canvas'), {
              width: 64,
              height: 48,
            });
            // A canvas stream gives a frame only when something is drawn.
            setInterval(() => picture.getContext('2d').fillRect(0, 0, 64, 48), 50);
            navigator.mediaDevices.getUserMedia = async () => picture.captureStream(5);
          });
          const panel = page.getByTestId('purchase-image');
          await tag('Image').fill('N');
          await tag('Image').press('Enter');
          await page.waitForTimeout(300);
          const camera = page.getByTestId('purchase-image-camera-status');
          const status = async () => (await camera.innerText()).trim();
          assert.equal(await status(), 'camera: idle');
          await tag('Image').fill('Y');
          await tag('Image').press('Enter');
          for (let i = 0; i < 100 && (await status()) !== 'camera: live'; i++)
            await page.waitForTimeout(100);
          assert.equal(await status(), 'camera: live');
          await panel.getByRole('button', { name: 'Stop camera', exact: true }).click();
          return {
            observation: `voucher ${vchNo}: order 90012 row 3 on the tag, HuId weights 6 and 4, the order tagged and received`,
            expected: { stored, flags: { tagged: 'Y', received: 'Y' } },
            database: { stored },
            downstream: { flags: await flags() },
          };
        } finally {
          if (had.length) await showOrder(had[0].shown);
          else await run(`DELETE FROM "COL_MAST" WHERE ${column}`);
          await setCodes(item.pr, item.tt);
          await wipe();
        }
      },
    ),
    C(
      'desk.line-f1-lots-touch-and-pswt',
      'T04',
      'mutation',
      'PUR-075, 076, 078, 116: F1 in LotNo and ItmLot makes the next number; F1 in Touch, West % and LRate keeps the figure for the party; PsWt times the pieces is GrWt',
      async (ctx) => {
        const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const [item] = await ctx.rows(
          `SELECT "PR_CODE" pr FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        );
        const [was] = await ctx.rows(
          `SELECT "PURC_LOT" lot,"ITM_WITH_LOT_STK" item FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const settings = (lot, own) =>
          run(
            `UPDATE "CO_SET_NEW" SET "PURC_LOT"=$2,"ITM_WITH_LOT_STK"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            lot,
            own,
          );
        const product = (pr) =>
          run(
            `UPDATE "ITEM_MAST" SET "PR_CODE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"='${ITEMS.gold.code}'`,
            pr,
          );
        const column = `tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='PURC_AC' AND "COL_NAME"='PsWt'`;
        const had = await ctx.rows(`SELECT "YES_NO" shown FROM "COL_MAST" WHERE ${column}`);
        const showWeight = async (shown) => {
          await run(`DELETE FROM "COL_MAST" WHERE ${column}`);
          await run(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01','PURC_AC','PsWt','PsWt','N',$2)`,
            shown,
          );
        };
        const party = `tenant_id=$1 AND "AC_CODE"='${PARTIES.local.code}' AND "AC_IT_CODE"='${ITEMS.gold.code}'`;
        const touch = () =>
          ctx.rows(
            `SELECT "AC_TOUCH"::float touch,"AC_WEST"::float west,"AC_LBR_RATE"::float labour FROM "TOUCH_MAST" WHERE ${party}`,
          );
        const kept = await ctx.rows(`SELECT * FROM "TOUCH_MAST" WHERE ${party}`);
        assert.equal(kept.length, 0, 'the fixture party has no touch of its own');
        try {
          await product('GL');
          await settings('N', 'N');
          await showWeight('N'); // the installer's setup (desktopColumnSetup.ts, PURC_AC PsWt)
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openPurchase(page);
          const extra = (label) => page.getByLabel(`${label} row 1`, { exact: true });
          for (const label of ['Lot No', 'Item Lot', 'Ps Wt'])
            assert.equal(await extra(label).count(), 0, `${label} is off in the Lite layout`);

          await settings('Y', 'Y');
          await showWeight('Y');
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, { ...LINE_G, pcs: '4' });
          await extra('Ps Wt').fill('2.5');
          await extra('Ps Wt').press('Tab');
          const gross = page
            .locator('[data-testid="purchase-line-grid"] [data-cell="grossWt"]')
            .first();
          assert.equal(Number(await gross.inputValue()), 10, '4 pieces of 2.5');

          const month = await page.getByLabel(/^Date/).first().inputValue();
          const digits = {};
          for (const label of ['Lot No', 'Item Lot']) {
            await extra(label).focus();
            await page.keyboard.press('F1');
            await page.waitForFunction(
              (name) => document.querySelector(`[aria-label="${name} row 1"]`)?.value,
              label,
            );
            digits[label] = await extra(label).inputValue();
          }
          assert.match(digits['Lot No'], /^GL1\d{5}$/, 'product, location 01, five digits');
          assert.match(
            digits['Item Lot'],
            new RegExp(`^GL(0[1-9]|1[0-2])${year.slice(3, 4)}1\\d{4}$`),
            `product, month (${month}), year digit, location, four digits`,
          );

          const grid = page.getByTestId('purchase-line-grid');
          for (const [cell, figure] of [
            ['touch', '92'],
            ['westPct', '1.5'],
            ['making', '140'],
          ]) {
            const box = grid.locator(`[data-cell="${cell}"]`).first();
            await box.fill(figure);
            const [answer] = await Promise.all([
              page.waitForResponse((r) => r.url().endsWith('/purchases/touch')),
              box.press('F1'),
            ]);
            assert.equal(answer.status(), 200, await answer.text());
          }
          await page.getByText('Touch Update...', { exact: true }).waitFor();
          assert.deepEqual(await touch(), [{ touch: 92, west: 1.5, labour: 140 }]);
          await ctx.shot(page, 'line-f1-keys');

          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [stored] = await ctx.rows(
            `SELECT "LOT_NO" lot,"ITM_LOT" own,"ITM_GWT"::float gwt FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(stored, { lot: digits['Lot No'], own: digits['Item Lot'], gwt: 10 });
          return {
            observation: `voucher ${vchNo}: lots ${stored.lot} and ${stored.own}, gross 10 from 4 x 2.5, the party's touch kept`,
            expected: { stored },
            database: { stored },
            downstream: { touch: await touch() },
          };
        } finally {
          await settings(was.lot, was.item);
          await product(item.pr);
          if (had.length) await showWeight(had[0].shown);
          else await run(`DELETE FROM "COL_MAST" WHERE ${column}`);
          await run(`DELETE FROM "TOUCH_MAST" WHERE ${party}`);
        }
      },
    ),
    C(
      'desk.one-number-stones-party-and-no-upi',
      'T04',
      'mutation',
      'PUR-005, 015, 055, 086, 171: one Voucher No box, locked until a double click; a double click on the supplier offers Update; Enter in GrWt goes to the stones, which show the item name, and an empty ItCode there goes back; no UPI amount in the settlement',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        const box = page.getByLabel('Voucher No', { exact: true });
        assert.equal(await page.locator('input[data-vch-no]').count(), 0, 'one number box');
        assert.equal(await box.evaluate((el) => el.readOnly), true);
        await box.dblclick();
        assert.equal(await box.evaluate((el) => el.readOnly), false);

        await pickSupplier(page, PARTIES.local.code);
        const update = page.getByRole('button', { name: 'Update', exact: true });
        assert.equal(await update.count(), 0);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.dblclick();
        const [account] = await Promise.all([page.waitForEvent('popup'), update.click()]);
        await account.waitForURL(new RegExp(`/masters/party\\?code=${PARTIES.local.code}$`));
        await account.close();
        assert.equal(await update.count(), 0, 'the button goes with the click');

        assert.equal(await page.getByText('UPI Amt', { exact: true }).count(), 0);

        await fillLine(page, 0, LINE_G);
        const at = (label) =>
          page.waitForFunction(
            (name) => document.activeElement?.getAttribute('aria-label') === name,
            label,
          );
        const gross = page
          .locator('[data-testid="purchase-line-grid"] [data-cell="grossWt"]')
          .first();
        await gross.press('Enter');
        await at('ItCode row 1');
        const stones = page.getByTestId('purchase-line-stones');
        await page.keyboard.press('Enter');
        await at('Oth Wt row 1').catch(async () => {
          const cell = await page.evaluate(() => document.activeElement?.getAttribute('data-cell'));
          assert.equal(cell, 'lessWt', 'an empty ItCode goes back to the cell after GrWt');
        });
        await gross.press('Enter');
        await at('ItCode row 1');
        const code = stones.getByLabel('ItCode row 1', { exact: true });
        await code.fill(ITEMS.gold.code);
        await code.locator('xpath=..').getByText(ITEMS.gold.code, { exact: true }).first().click();
        const name = stones.getByLabel('ItName row 1', { exact: true });
        await page.waitForFunction(
          () =>
            document.querySelector(
              '[data-testid="purchase-line-stones"] [aria-label="ItName row 1"]',
            )?.value,
        );
        const shown = await name.inputValue();
        await stones.getByLabel('Weight row 1', { exact: true }).fill('0.25');
        await stones.getByLabel('Weight row 1', { exact: true }).press('Tab');
        await ctx.shot(page, 'stones-item-name');

        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [stored] = await ctx.rows(
          `SELECT i."IT_CODE" it,i."IT_GWT"::float gwt,m."IT_NAME" name FROM "PR_IDTL" i
             JOIN "ITEM_MAST" m ON m.tenant_id=i.tenant_id AND m."CO_CODE"=i."CO_CODE" AND m."IT_CODE"=i."IT_CODE"
            WHERE i.tenant_id=$1 AND i."CO_BOOK"='${BOOK}' AND i."VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(stored, { it: ITEMS.gold.code, gwt: 0.25, name: shown });

        await openPurchase(page);
        await loadVoucher(page, vchNo);
        assert.equal(await box.evaluate((el) => el.readOnly), true, 'locked again');
        assert.equal(await name.inputValue(), shown, 'the name is read back');
        return {
          observation: `voucher ${vchNo}: a stone ${stored.it} (${shown}) of 0.25`,
          expected: { stored },
          database: { stored },
          downstream: {},
        };
      },
    ),
  ];
}
