import { cursorInNumber, printMenu, printedFromMenu } from './printMenu.mjs';
import { newRow, withoutSaleColumns } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';

/**
 * WP-T3: the Sales Invoice items of the Lite finish plan, at 1366x768. Expected values are worked from the desktop source
 * beside each case.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceWpT3Cases(h) {
  const { C, BOOK } = h;
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const ITEM = 'T3GLD';
  const GROUP = 'T3';
  /** A gram-wise (RATE_TYPE G) item in a group of its own, so its day rate touches no other case. */
  async function seedRateItem(ctx) {
    await exec(
      ctx,
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       SELECT $1::text,'01',$2::text,'WP-T3 GOLD','SALES','PURCHASE'
        WHERE NOT EXISTS (SELECT 1 FROM "GROUP_MAST" WHERE tenant_id=$1::text AND "GR_CODE"=$2::text)`,
      GROUP,
    );
    await exec(
      ctx,
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE")
       SELECT $1::text,'01',$2::text,'WP-T3 GOLD ITEM','G',$3::text,'G'
        WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "IT_CODE"=$2::text)`,
      ITEM,
      GROUP,
    );
  }

  return [
    C(
      'wp-t3.next-voucher-number',
      'T01',
      'mutation',
      'B38, TR_SALE.cs:14197-14208: a new entry shows the book MAX(VCH_NO) + 1 in Voucher No; after a save the next one',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        const last = await ctx.rows(
          `SELECT max("VCH_NO") v FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
        );
        const expected = String(Number(last[0]?.v ?? 0) + 1).padStart(5, '0');
        const box = page.getByLabel('Voucher No', { exact: true });
        await page.waitForFunction(
          (want) =>
            document
              .querySelector('input[aria-label="Voucher No"]')
              ?.getAttribute('placeholder') === want,
          expected,
        );
        const shown = await box.getAttribute('placeholder');
        // B38 (Win(2) 2 Dec): the number is the box's value, not only its grey placeholder (tVchNo.Text, :14197-14208).
        await page.waitForFunction(
          (want) => document.querySelector('input[aria-label="Voucher No"]')?.value === want,
          expected,
        );
        const value = await box.inputValue();
        const chrome = await page.locator('input[data-vch-no]').count(); // one number box
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, h.LINE_A);
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        assert.equal(vchNo, expected);
        const after = String(Number(expected) + 1).padStart(5, '0');
        // B122: the save clears the form and Voucher No holds the next number at once, without New (:16263-16264).
        await page.waitForFunction(
          (want) => document.querySelector('input[aria-label="Voucher No"]')?.value === want,
          after,
        );
        const afterSave = await box.inputValue();
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.waitForFunction(
          (want) =>
            document
              .querySelector('input[aria-label="Voucher No"]')
              ?.getAttribute('placeholder') === want,
          after,
        );
        return {
          observation: `placeholder ${shown}, value ${value}, Vch No ${chrome}; saved ${vchNo}; after the save ${afterSave}; then ${after}`,
          expected: { before: expected, after },
          database: { saved: vchNo },
          downstream: { nextShown: after },
        };
      },
    ),

    C(
      'wp-t3.tag-scan-rate-and-labour',
      'T02',
      'mutation',
      'B35/B36/B27/B229/B213, TR_SALE.cs:12487-12640: a tag without MRP takes RATE_MAST.GR_RATE / 10 of its group on the voucher date (RateType G, :12545-12566), its LBR_RATE as Making/g (:12590), its KR_NET_WT + KR_GHT_WT (:12594), VCH_SRNO (:12643), counter, design and size (:12513-12516) and print name (:12487-12500); the save writes them (:15388-15449) and Sale_Stk copies design and size (Ac_Stock.cs:114)',
      async (ctx) => {
        await seedRateItem(ctx);
        const { tag, serial } = await seedApprovalTag(ctx, 'T3R');
        await exec(
          ctx,
          `UPDATE "BAR_DETL" SET "IT_CODE"=$2,"ITM_RATE"=0,"ITM_MRP"=0,"LBR_RATE"=450,"LBR_TYPE"='N',
                  "KR_NET_WT"=9.8,"KR_GHT_WT"=0.15,"DESIGN_NO"='D8',"ITM_SIZE"='8',"ITM_REMARK"=''
            WHERE tenant_id=$1 AND "TAG_NO"=$3`,
          ITEM,
          tag,
        );
        await exec(
          ctx,
          `UPDATE "MAIN_STOCK" SET "IT_CODE"=$2 WHERE tenant_id=$1 AND "TAG_NO"=$3`,
          ITEM,
          tag,
        );
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // The rate view is the shop's today (MS_OPNCOMP.cs:1366-1386, MsSysDate), the API's business day.
        const day = businessToday();
        await exec(
          ctx,
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,91,$3,72345)`,
          day,
          GROUP,
        );
        try {
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          const tagBox = h.cell(page, 0, 1);
          await tagBox.fill(tag);
          await tagBox.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
          const scan = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales/tag-scan',
          );
          await tagBox.press('Enter');
          const scanned = await scan;
          assert.equal(scanned.status(), 200);
          const scanBody = await scanned.json();
          // Math.Round(72,345 / 10, 2) = 7,234.50; Making/g 450.
          assert.equal(scanBody.rate, 7234.5, `scan answered ${JSON.stringify(scanBody)}`);
          await page.waitForFunction(
            () =>
              document.querySelector('[data-grid-row="0"][data-grid-column="6"] input')?.value ===
              '7234.5',
          );
          const cells = {
            item: await h.cell(page, 0, 0).inputValue(),
            net: await h.cell(page, 0, 4).inputValue(),
            rate: await h.cell(page, 0, 6).inputValue(),
            making: await h.cell(page, 0, 7).inputValue(),
          };
          assert.deepEqual(cells, { item: ITEM, net: '10', rate: '7234.5', making: '450' });
          // B229: the tag's Design and Size cells (grid columns 8 and 9).
          const shape = {
            design: await h.cell(page, 0, 8).inputValue(),
            size: await h.cell(page, 0, 9).inputValue(),
          };
          assert.deepEqual(shape, { design: 'D8', size: '8' });
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const [line] = await ctx.rows(
            `SELECT "ITM_RATE"::float rate,"LBR_RATE"::float lbr,"LBR_AMT"::float amt,"VCH_SRNO"::float srno,
                    "KR_NET_WT"::float kr FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          // LBR_AMT = Math.Round(10 x 450, 0) = 4,500; KR_NET_WT 9.800 + KR_GHT_WT 0.150 = 9.950 (the line net is 10.000).
          assert.deepEqual(line, { rate: 7234.5, lbr: 450, amt: 4500, srno: serial, kr: 9.95 });
          // B229/B213/B231: the tag's counter 001, design D8, size 8; ITM_REMARK the Print Name box, the item name for a
          // tag without one (:12495-12500); TAG_GWT / TAG_NWT the tag's 10.5 / 10 (:15409-15412).
          const [cellsSaved] = await ctx.rows(
            `SELECT "TBL_CODE" tbl,"DESIGN_NO" design,"ITM_SIZE" size,"ITM_REMARK" remark,"LBR_TYPE" lt,
                    "TAG_GWT"::float tgw,"TAG_NWT"::float tnw
               FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(cellsSaved, {
            tbl: '001',
            design: 'D8',
            size: '8',
            remark: 'WP-T3 GOLD ITEM',
            lt: 'N',
            tgw: 10.5,
            tnw: 10,
          });
          const [stock] = await ctx.rows(
            `SELECT "DESIGN_NO" design,"ITM_SIZE" size FROM "MAIN_STOCK"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "TAG_NO"=$3 AND "SR_NO"=3`,
            vchNo,
            tag,
          );
          assert.deepEqual(stock, { design: 'D8', size: '8' });
          await ctx.shot(page, 'sales-tag-scan');
          return {
            observation: `tag ${tag}: ${JSON.stringify(cells)} ${JSON.stringify(shape)}; saved ${vchNo} ${JSON.stringify(line)} ${JSON.stringify(cellsSaved)}`,
            expected: {
              rate: 7234.5,
              making: 450,
              lbrAmt: 4500,
              vchSrno: serial,
              krNetWt: 9.95,
              design: 'D8',
            },
            database: { line, cellsSaved, stock },
            downstream: { saved: vchNo },
          };
        } finally {
          await exec(ctx, `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "GR_CODE"=$2`, GROUP);
        }
      },
    ),

    C(
      'wp-t3.order-advance-help',
      'T05',
      'read-only',
      'G105, TR_SALE.cs:7293-7356: F1 in Ord No lists the pending orders (Party Name, AcCode, VchNo, Order Dt, Amount, AdjAmt); a pick fills the number and the open advance (ADV_AMT less what was used)',
      async (ctx) => {
        const vchNo = `9${String(Date.now()).slice(-4)}`;
        const [year] = await ctx.rows(
          `SELECT "CO_YEAR" y,left("OP_DATE"::text,10) d FROM "YEAR_MAST" WHERE tenant_id=$1 ORDER BY "OP_DATE" DESC LIMIT 1`,
        );
        await exec(
          ctx,
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT","HD_VCH_NO")
           VALUES ($1,'01','01',$2,'SOR',$3,$4::date,$5,$6,4321,$3)`,
          year.y,
          vchNo,
          year.d,
          PARTIES.local.code,
          PARTIES.local.name,
        );
        // An earlier sale used 321 of it (SL_ORD_ADJ ORD_SIGN '-'): the pick fills 4,321 - 321 = 4,000 (:7302, :7339-7349).
        await exec(
          ctx,
          `INSERT INTO "SL_ORD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ORD_NO","ORD_LC","ORD_YRCD","ORD_DBCD","ORD_SIGN","ORD_AMT")
           VALUES ($1,'01','01',$2,'SL',$3,1,$3,'01',$2,'SOR','-',321)`,
          year.y,
          vchNo,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          await page.getByLabel('Ord No (advance)', { exact: true }).press('F1');
          const help = page.getByRole('dialog', { name: 'Pending orders' });
          await help.waitFor();
          await help.getByLabel('Search pending orders', { exact: true }).fill(vchNo);
          await help.getByText(vchNo, { exact: true }).waitFor();
          await help.getByLabel('Search pending orders', { exact: true }).press('Enter');
          await help.waitFor({ state: 'detached' });
          const got = {
            ordNo: await page.getByLabel('Ord No (advance)', { exact: true }).inputValue(),
            amount: await page.getByLabel('Order Amt', { exact: true }).inputValue(),
          };
          assert.deepEqual(got, { ordNo: vchNo, amount: '4000' });
          return {
            observation: `picked ${JSON.stringify(got)}`,
            expected: { ordNo: vchNo, amount: 4000 },
          };
        } finally {
          await exec(ctx, `DELETE FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "ORD_NO"=$2`, vchNo);
          await exec(ctx, `DELETE FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`, vchNo);
        }
      },
    ),

    C(
      'wp-t3.min-labour-warning',
      'T06',
      'read-only',
      'B14, TR_SALE.cs:13113-13130: leaving Lbr% below the item\'s ITM_WT_MAST.MIN_LBR_PRC shows "You Cant Insert Lbr% Less then  <min>...."',
      async (ctx) => {
        await seedRateItem(ctx);
        await exec(
          ctx,
          `INSERT INTO "ITM_WT_MAST"(tenant_id,"CO_CODE","IT_CODE","SR_NO","FROM_WT","TO_WT","MIN_LBR_PRC")
           VALUES ($1,'01',$2,1,0,50,12) ON CONFLICT DO NOTHING`,
          ITEM,
        );
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.fillLine(page, 0, {
          item: ITEM,
          pcs: '1',
          gross: '10',
          net: '10',
          touch: '91.6',
          rate: '7000',
        });
        const seen = [];
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => {
          seen.push(dialog.message());
          void dialog.accept();
        });
        await h.cell(page, 0, 11).fill('8');
        await h.cell(page, 0, 12).focus();
        for (let i = 0; i < 50 && !seen.length; i++) await page.waitForTimeout(100);
        assert.deepEqual(seen, ['You Cant Insert Lbr% Less then  12....']);
        return {
          observation: `dialog "${seen[0]}"`,
          expected: 'You Cant Insert Lbr% Less then  12....',
        };
      },
    ),

    C(
      'wp-t3.labour-type-and-other-amount',
      'T02',
      'mutation',
      "B119/B120/G107/U120, TR_SALE.cs:11084-11127, :11548: a row's LType decides the labour basis (G on gross), Oth Amt is in the line and bill totals, a typed LbrAmt with no Making/g is a fixed amount, and the grid has one header per cell",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        // Line 1: 10.25 g gross, 10 g net x 6,000 = 60,000; G labour Math.Round(10.25 x 450, 0) = 4,612; other 25.
        await h.fillLine(page, 0, {
          item: ITEMS.gold.code,
          pcs: '1',
          gross: '10.25',
          net: '10',
          touch: '91.6',
          rate: '6000',
          making: '450',
        });
        await page.getByLabel('LType line 1', { exact: true }).selectOption('G');
        await h.cell(page, 0, 12).fill('25');
        await newRow(page);
        // Line 2: 5 g x 6,000 = 30,000; fixed labour 1,250 with LType K beside it (G107: TR_SALE.cs:15425 saves column
        // 25 whatever priced the amount; a LbrAmt with no LbrRate is not recomputed, :11072-11077).
        await h.fillLine(page, 1, {
          item: ITEMS.gold.code,
          pcs: '1',
          gross: '5',
          net: '5',
          touch: '91.6',
          rate: '6000',
        });
        await page.getByLabel('LType line 2', { exact: true }).selectOption('K');
        await page.getByLabel('LbrAmt line 2', { exact: true }).fill('1250');
        // The item grid's own header row (the stone grid under it is a table of its own, U209).
        const headers = await page
          .getByTestId('sales-items-grid')
          .locator('xpath=..')
          .locator('thead th')
          .count();
        const cells = await page
          .locator('[data-testid="sales-items-grid"] tr')
          .first()
          .locator('td')
          .count();
        assert.equal(headers, cells, 'one header per grid cell');
        // Net 64,637 + 31,250 = 95,887; tax 3% = 2,876.61; total 98,763.61.
        const list = page.getByRole('group', { name: 'Totals', exact: true });
        const figure = (caption) =>
          list.locator('.totals-line', { hasText: caption }).locator('.kpi').innerText();
        assert.equal(await figure('Net Amt :'), '95887.00');
        assert.equal(await figure('Total Amt :'), '98763.61');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT "LBR_TYPE" t,"LBR_AMT"::float lbr,"OTH_AMT"::float oth FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(
          rows.map((r) => [r.t, r.lbr, r.oth]),
          [
            ['G', 4612, 25],
            ['K', 1250, 0],
          ],
        );
        const [head] = await ctx.rows(
          `SELECT "TOT_AMT"::float tot FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(head.tot, 98763.61);
        // Reopen: the fixed line shows its LType and LbrAmt (TR_SALE.cs:21091-21096); an unchanged save keeps them.
        await h.loadVoucher(page, vchNo);
        const reopened = {
          lType: await page.getByLabel('LType line 2', { exact: true }).inputValue(),
          lbrAmt: await page.getByLabel('LbrAmt line 2', { exact: true }).inputValue(),
        };
        assert.deepEqual(reopened, { lType: 'K', lbrAmt: '1250' });
        const updated = await h.save(page, 'Save');
        assert.equal(updated.status(), 200, await updated.text());
        const again = await ctx.rows(
          `SELECT "LBR_TYPE" t,"LBR_AMT"::float lbr,"OTH_AMT"::float oth FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(again, rows);
        return {
          observation: `preview net 95,887 / total 98,763.61; saved ${vchNo}: ${JSON.stringify(rows)}; reopened ${JSON.stringify(reopened)}`,
          expected: {
            lines: [
              [4612, 25],
              [1250, 0],
            ],
            total: 98763.61,
          },
          database: { rows, head },
          downstream: { total: head.tot },
        };
      },
    ),

    C(
      'wp-t3.save-clears-and-prints',
      'T01',
      'mutation',
      'B122/G108, TR_SALE.cs:16263-16264: after the save CLEAR_DATA (next number, Employee 001 as :14103-14111 when the employee is not mandatory) then BtnPrint_Click opens the Print Menu for the saved bill (U333)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        assert.equal(await h.field(page, 'Employee').inputValue(), '001');
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, h.LINE_A);
        const saved = await h.save(page, 'Save', { keepMenu: true });
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        // U333: MS_PRINT for the saved bill, Original ticked (:16249-16260).
        assert.equal(
          await printMenu(page).getByLabel('Original', { exact: true }).isChecked(),
          true,
        );
        assert.match((await printedFromMenu(page)).url, new RegExp(`/api/sales/${vchNo}/print\\?`));
        await cursorInNumber(page); // CLEAR_DATA, :14069
        const next = String(Number(vchNo) + 1).padStart(5, '0');
        await page.waitForFunction(
          (want) =>
            document
              .querySelector('input[aria-label="Voucher No"]')
              ?.getAttribute('placeholder') === want,
          next,
        );
        assert.equal(await page.getByTestId('sales-loaded').count(), 0, 'no bill stays loaded');
        assert.equal(
          await page.getByPlaceholder('search accounts… (F1)').first().inputValue(),
          'WALKIN',
        );
        const [head] = await ctx.rows(
          `SELECT "EMP_CODE" e FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(head.e, '001');
        return {
          observation: `saved ${vchNo}; form cleared to ${next}; print shown; EMP_CODE ${head.e}`,
          expected: { next, employee: '001' },
          database: { head },
          downstream: { printShown: true },
        };
      },
    ),

    C(
      'wp-t3.party-enter-and-delete',
      'T17',
      'mutation',
      'U118/U119, TR_SALE.cs:17835-17843 (Enter on the party goes to the grid), :16299-16392 ("Are You Sure To Delete This Voucher now?", "Delete Success.", CLEAR_DATA to Voucher No)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await page.waitForFunction(() =>
          document.activeElement?.closest('[data-grid-row="0"][data-grid-column="1"]'),
        );
        await h.fillLine(page, 0, h.LINE_A);
        const saved = await h.save(page);
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        await h.loadVoucher(page, vchNo);
        const seen = [];
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => {
          seen.push(dialog.message());
          void dialog.accept();
        });
        await page
          .locator('form')
          .getByRole('button', { name: 'Delete', exact: true })
          .first()
          .click();
        await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
        for (let i = 0; i < 50 && seen.length < 2; i++) await page.waitForTimeout(100);
        assert.deepEqual(seen, ['Are You Sure To Delete This Voucher now?', 'Delete Success.']);
        const focus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        assert.equal(focus, 'Voucher No');
        const left = await ctx.rows(
          `SELECT 1 FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(left.length, 0);
        return {
          observation: `Enter on the party reached the Tag cell; delete said ${JSON.stringify(seen)}; focus ${focus}`,
          expected: { dialogs: ['Are You Sure To Delete This Voucher now?', 'Delete Success.'] },
          database: { left },
          downstream: { focus },
        };
      },
    ),

    C(
      'wp-t3.upi-account-name',
      'T02',
      'read-only',
      'U121, TR_SALE.cs:7029-7034: leaving the UPI AcCode cell fills the account name from AC_MAST',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
        await page.getByLabel('UPI AcCode line 1', { exact: true }).fill(PARTIES.bank.code);
        await page.getByLabel('UPI AcCode line 1', { exact: true }).press('Tab');
        const name = page.getByLabel('UPI Name line 1', { exact: true });
        for (let i = 0; i < 50 && (await name.inputValue()) === ''; i++)
          await page.waitForTimeout(100);
        assert.equal(await name.inputValue(), PARTIES.bank.name);
        return { observation: `name ${await name.inputValue()}`, expected: PARTIES.bank.name };
      },
    ),

    C(
      'wp-t3.one-save-button',
      'T17',
      'read-only',
      'U102, TR_SALE.cs:4877-4936: the form has one BtnSave, in the bottom bar beside Print, Cancel, Delete, Exit (Alt+S)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        const saves = await page
          .locator('button')
          .filter({ hasText: /^(Save|Update)( Invoice)?$/ })
          .evaluateAll((els) =>
            els.map((el) => ({
              text: el.textContent?.trim() ?? '',
              inBar: !!el.closest('.voucher-actions'),
              mnemonic: el.getAttribute('data-mnemonic'),
            })),
          );
        assert.deepEqual(saves, [{ text: 'Save', inBar: true, mnemonic: 'save' }]);
        return { observation: JSON.stringify(saves), expected: { saveButtons: 1, inBar: true } };
      },
    ),

    C(
      'wp-t3.item-row-enter-order',
      'T17',
      'read-only',
      'U209, TR_SALE.cs:11896-13173 (TEXT_ENTRY_KeyDown): a tag-less line walks Tag, Item, the Print Name box (:12968, :19656-19665), Design, Size, HuId, Pcs, Gross, the stone grid (:13104-13112; a blank ItCode Enter returns to Net Wt, :8243-8251), Net Wt, Rate, Amount (column 23, :12982-12986), L Type, Lbr Rate, Lbr Amt, Oth Amt, Tot Amt, Tax%, Net Amt (columns 35-37, :13138), then the next row; an Ls Wt edit sets Net Wt = Gross - Ls Wt (:10440, :10482); the headers read in that order',
      withoutSaleColumns(async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        const focused = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
        for (let i = 0; i < 30 && (await focused()) !== 'Tag line 1'; i++)
          await page.waitForTimeout(100);
        const path = [await focused()];
        const step = async (value) => {
          if (value !== undefined) await page.keyboard.type(value);
          await page.keyboard.press('Enter');
          for (let i = 0; i < 20 && (await focused()) === path[path.length - 1]; i++)
            await page.waitForTimeout(50);
          path.push(await focused());
        };
        // Blank tag: Enter moves on to the item (the line is tag-less).
        await step();
        const item = page.getByLabel('Item line 1', { exact: true });
        await item.fill(ITEMS.gold.code);
        await item
          .locator('xpath=..')
          .getByText(ITEMS.gold.code, { exact: true })
          .first()
          .waitFor();
        await step();
        await step(); // Print Name
        await step(); // Design
        await step(); // Size
        await step(); // HuId
        await step('1'); // Pcs
        await step('10'); // Gross -> the stone grid
        await step(); // blank stone ItCode -> Net Wt
        // Ls Wt is off the Enter path (Gross Enter opens the stone grid); a typed Ls Wt still derives Net Wt.
        await page.getByLabel('Ls Wt line 1', { exact: true }).fill('0.5');
        const net = await page.getByLabel('Net Wt line 1', { exact: true }).inputValue();
        await page.getByLabel('Net Wt line 1', { exact: true }).focus();
        await step(); // Net Wt
        await step('6000'); // Rate
        await step(); // Amount
        await step(); // LType
        await step('450'); // Making/g
        await step(); // LbrAmt
        await step(); // Oth Amt
        await step(); // Tot Amt
        await step(); // Tax%
        await step(); // Net Amt
        const want = [
          'Tag line 1',
          'Item line 1',
          'Print Name',
          'Design line 1',
          'Size line 1',
          'HuId line 1',
          'Pcs line 1',
          'Gross line 1',
          'Stone ItCode 1',
          'Net Wt line 1',
          'Rate line 1',
          'Amount line 1',
          'LType line 1',
          'Making/g line 1',
          'LbrAmt line 1',
          'Oth Amt line 1',
          'Tot Amt line 1',
          'Tax% line 1',
          'Net Amt line 1',
          'Tag line 2',
        ];
        assert.deepEqual(path, want);
        assert.equal(net, '9.5', 'Net Wt = 10 - 0.5');
        const headers = await page
          .getByTestId('sales-items-grid')
          .locator('xpath=..')
          .locator('thead th')
          .allInnerTexts();
        assert.deepEqual(headers.slice(0, 16), [
          'Sr', // MSG column 0 (TR_SALE.cs:9063)
          // SAL-022: the desktop's captions (TR_SALE.cs:8690-8950)
          'TagNo',
          'ItCode',
          'Design',
          'Size',
          'HuId',
          'Pcs',
          'GrWt',
          'LsWt',
          'NetWt',
          'ItRate',
          'ItAmt',
          'LType',
          'LbrRate',
          'LbrAmt',
          'OthAmt',
        ]);
        // U209: Tot Amt, Tax% and Net Amt follow.
        assert.deepEqual(headers.slice(16), ['TotAmt', 'Tax%', 'NetAmt']);
        await ctx.shot(page, 'sales-item-enter-order');
        return {
          observation: `focus path ${path.join(' > ')}; Net Wt ${net}`,
          expected: { path: want, netWt: '9.5' },
        };
      }),
    ),

    C(
      'wp-t3.card-account-help',
      'T05',
      'mutation',
      'U210/B228/U247, TR_SALE.cs:18618-18650: Enter after a non-zero Card (or Cheque) amount goes to the account and opens its help, which lists AC_GR 02/19/22/23 (:18630); text that is no account code is refused on save as no account (:15040-15045); the pick fills the code and name, and the save writes SL_DATA.CARD_AC',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, h.LINE_A);
        const card = page.getByLabel('Card ₹', { exact: true });
        await card.fill('1000');
        await card.press('Enter');
        const account = page.getByLabel('Card A/c', { exact: true });
        const focusIs = (label) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            label,
          );
        // U247: the account help opens at once after the non-zero amount (TR_SALE.cs:18618-18650), as F1 does. The case
        // waits for the end state, the Card A/c help open with the cursor in its search (typed keys filter it, as MS_HELP's
        // MSG_KeyPress does, MS_HELP.cs:2280-2340); the cursor stays in Card A/c only until the help's rows arrive, too
        // short a moment to wait on (a key typed in it goes into Card A/c and the help stays shut).
        const dialog = page.getByRole('dialog');
        const cardHelp = page.getByRole('dialog', { name: 'Card A/c help', exact: true });
        await cardHelp.waitFor({ timeout: 10000 });
        await focusIs('Help search');
        await ctx.shot(page, 'sales-card-help-after-amount');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        // The help was the account's: Esc gives the cursor back to Card A/c (TEXT_ENTRY_2, TR_SALE.cs:18407-18418).
        await focusIs('Card A/c');
        // U247: a blank Cheque amount skips its box and opens no help; a non-zero one opens the bank help.
        const cheque = page.getByLabel('Cheque ₹', { exact: true });
        await cheque.focus();
        await cheque.press('Enter');
        await page.waitForTimeout(400);
        assert.equal(await dialog.count(), 0, 'blank cheque amount opens no help');
        await cheque.fill('500');
        await cheque.press('Enter');
        await dialog.waitFor({ timeout: 10000 });
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        await cheque.fill('');
        // B228: text that is no account code (the Win(2) lab's 'xyz') is refused on save and nothing is written.
        const before = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
        );
        await account.fill('xyz');
        await account.press('Tab');
        const refused = await h.save(page);
        assert.equal(refused.status(), 400, await refused.text());
        assert.equal(
          (await refused.json()).message,
          'Please Select Card Bank Account And Try Because Card Amt <> 0......',
        );
        const after = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
        );
        assert.equal(after[0].n, before[0].n);
        await account.fill('E2E');
        await account
          .locator('xpath=..')
          .getByText(PARTIES.bank.code, { exact: true })
          .first()
          .waitFor();
        // Down and up: the operator chooses the first row (B273: Enter alone takes only an exact code).
        await account.press('ArrowDown');
        await account.press('ArrowUp');
        await account.press('Enter');
        await page.getByTestId('sales-card-account-name').waitFor();
        const shown = {
          code: await account.inputValue(),
          name: await page.getByTestId('sales-card-account-name').innerText(),
        };
        assert.deepEqual(shown, { code: PARTIES.bank.code, name: PARTIES.bank.name });
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        // U255: the form clears after the save, the Card A/c caption under the emptied box goes with it.
        await page.getByTestId('sales-card-account-name').waitFor({ state: 'detached' });
        assert.equal(await account.inputValue(), '', 'the Card A/c box is empty after the save');
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "CARD_AC" ac,"CARD_AMT"::float amt FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, { ac: PARTIES.bank.code, amt: 1000 });
        return {
          observation: `picked ${JSON.stringify(shown)}; saved ${vchNo} ${JSON.stringify(row)}`,
          expected: { cardAc: PARTIES.bank.code, cardAmt: 1000 },
          database: { row },
          downstream: { saved: vchNo },
        };
      },
    ),

    C(
      'b246.card-account-help-lists-card-ac',
      'T05',
      'mutation',
      'B246 (Win(2) Q1-01), TR_SALE.cs:18624-18641: at 1366x768 the Card A/c help is MS_HELP AcName / AcCode / GrName over AC_GR 02/19/22/23 and lists BANK A/C (BANK CURRENT A/C) and CARD A/C (SUNDRY D/R - CARDS), the installer 00040 the company now carries; picking CARD A/C saves SL_DATA.CARD_AC CARD and Sales_Ledr debits CARD against the party (legs 17/18, Ac_Ledr.cs:120-122)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, h.LINE_A);
        const card = page.getByLabel('Card ₹', { exact: true });
        await card.fill('1000');
        await card.press('Enter');
        const dialog = page.getByRole('dialog');
        await dialog.waitFor({ timeout: 10000 });
        const headers = (await dialog.locator('thead th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(headers, ['AcName', 'AcCode', 'GrName']);
        const rowsShown = (await dialog.locator('tbody tr').allInnerTexts()).map((t) =>
          t.replace(/\s+/g, ' ').trim(),
        );
        assert.ok(
          rowsShown.some((r) => r === 'BANK A/C BANK BANK CURRENT A/C'),
          `BANK A/C listed: ${JSON.stringify(rowsShown)}`,
        );
        assert.ok(
          rowsShown.some((r) => r === 'CARD A/C CARD SUNDRY D/R - CARDS'),
          `CARD A/C listed: ${JSON.stringify(rowsShown)}`,
        );
        await ctx.shot(page, 'sales-b246-card-help');
        await dialog.locator('tbody tr', { hasText: 'SUNDRY D/R - CARDS' }).first().dblclick();
        await dialog.waitFor({ state: 'hidden' });
        const account = page.getByLabel('Card A/c', { exact: true });
        assert.equal(await account.inputValue(), 'CARD');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "CARD_AC" ac,"CARD_AMT"::float amt FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const legs = await ctx.rows(
          `SELECT right(trim("LEDR_KEY"),2) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND ("AC_CODE"='CARD' OR "LD_CODE"='CARD')
            ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(row, { ac: 'CARD', amt: 1000 });
        assert.deepEqual(legs, [
          { k: '17', ac: PARTIES.local.code, ld: 'CARD', dr: 0, cr: 1000 },
          { k: '18', ac: 'CARD', ld: PARTIES.local.code, dr: 1000, cr: 0 },
        ]);
        return {
          observation: `help ${JSON.stringify(headers)} rows ${JSON.stringify(rowsShown)}; saved ${vchNo} ${JSON.stringify(row)}; legs ${JSON.stringify(legs)}`,
          expected: {
            headers: ['AcName', 'AcCode', 'GrName'],
            cardAc: 'CARD',
            legs: ['17 party Cr', '18 CARD Dr'],
          },
          database: { row, legs },
          downstream: { cardLedger: legs.find((l) => l.k === '18')?.dr },
        };
      },
    ),

    C(
      'wp-t3.employee-as-user',
      'T01',
      'mutation',
      "G108, TR_SALE.cs:14103-14114: a new bill's Employee is 001, and with CO_SET_NEW.EMP_AS_USER = 'Y' the logged-in user's own employee (EMP_MAST.USER_NAME, MS_OPNCOMP.cs:1438-1446); the save writes it to SL_DATA.EMP_CODE",
      async (ctx) => {
        await exec(
          ctx,
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
           SELECT $1::text,'01','T3U','WP-T3 COUNTER',$2::text
            WHERE NOT EXISTS (SELECT 1 FROM "EMP_MAST" WHERE tenant_id=$1::text AND "EMP_CODE"='T3U')`,
          USERS.admin.user,
        );
        await exec(ctx, `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`);
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          const employee = page.getByPlaceholder('search employees… (F1)').first();
          for (let i = 0; i < 50 && (await employee.inputValue()) !== 'T3U'; i++)
            await page.waitForTimeout(100);
          const shown = await employee.inputValue();
          assert.equal(shown, 'T3U');
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, h.LINE_A);
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const [row] = await ctx.rows(
            `SELECT "EMP_CODE" emp FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(row, { emp: 'T3U' });
          return {
            observation: `Employee ${shown}; saved ${vchNo} ${JSON.stringify(row)}`,
            expected: { empCode: 'T3U' },
            database: { row },
            downstream: { saved: vchNo },
          };
        } finally {
          await exec(ctx, `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1`);
          // The next screens' cases have an employee of their own for this user.
          await exec(
            ctx,
            `UPDATE "EMP_MAST" SET "USER_NAME"='' WHERE tenant_id=$1 AND "EMP_CODE"='T3U'`,
          );
        }
      },
    ),
  ];
}
