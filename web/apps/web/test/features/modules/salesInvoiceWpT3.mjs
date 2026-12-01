import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';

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
  const today = (page) =>
    page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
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
        const chrome = await page.locator('input[data-vch-no]').inputValue();
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, h.LINE_A);
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        assert.equal(vchNo, expected);
        await page.getByRole('button', { name: 'New', exact: true }).click();
        const after = String(Number(expected) + 1).padStart(5, '0');
        await page.waitForFunction(
          (want) =>
            document
              .querySelector('input[aria-label="Voucher No"]')
              ?.getAttribute('placeholder') === want,
          after,
        );
        return {
          observation: `placeholder ${shown}, Vch No ${chrome}; saved ${vchNo}; then ${after}`,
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
      'B35/B36/B27, TR_SALE.cs:12487-12640: a tag without MRP takes RATE_MAST.GR_RATE / 10 of its group on the voucher date (RateType G, :12545-12566), its LBR_RATE as Making/g (:12590), its KR_NET_WT + KR_GHT_WT (:12594) and VCH_SRNO (:12643); the save writes them (:15440, :15450)',
      async (ctx) => {
        await seedRateItem(ctx);
        const { tag, serial } = await seedApprovalTag(ctx, 'T3R');
        await exec(
          ctx,
          `UPDATE "BAR_DETL" SET "IT_CODE"=$2,"ITM_RATE"=0,"ITM_MRP"=0,"LBR_RATE"=450,"LBR_TYPE"='N',
                  "KR_NET_WT"=9.8,"KR_GHT_WT"=0.15 WHERE tenant_id=$1 AND "TAG_NO"=$3`,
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
        const day = await today(page);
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
          assert.equal((await scan).status(), 200);
          // Math.Round(72,345 / 10, 2) = 7,234.50; Making/g 450.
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
          await ctx.shot(page, 'sales-tag-scan');
          return {
            observation: `tag ${tag}: ${JSON.stringify(cells)}; saved ${vchNo} ${JSON.stringify(line)}`,
            expected: { rate: 7234.5, making: 450, lbrAmt: 4500, vchSrno: serial, krNetWt: 9.95 },
            database: { line },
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
          assert.deepEqual(got, { ordNo: vchNo, amount: '4321' });
          return {
            observation: `picked ${JSON.stringify(got)}`,
            expected: { ordNo: vchNo, amount: 4321 },
          };
        } finally {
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
  ];
}
