import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';

/**
 * B157: on a Lite company (COL_MAST 'SALES' hides Mrp) a picked MRP tag prices into the labour, as the desktop's Enter
 * walk leaves the row (core saleLiteMrp.ts; TR_SALE.cs of the NextDm Lite build: MSG_CLEAR :8963-8979, tag pick
 * :12481, MRP branch :11109-11165, MSG_EnterCell :9148-9154, TotAmt leave :11245-11252, save :15257-15271).
 *
 * Win(2)'s live Lite test (issue #480 D1 item 2, D1-q2-sale-rowdone.png): tag Mrp 25000 -> ItRate and ItAmt blank,
 * LbrAmt 25000, TotAmt 25000; saved SL_DETL ITM_RATE 0, ITM_AMT 0, LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT 25000;
 * Net 25000, GST 3% 750.
 *
 * Hand-derived here: the tag also carries Lbr% 5 and OthAmt 300; the MRP branch blanks OthAmt and the walk the hidden
 * Lbr%, so the row is LbrAmt 25000 alone; bill tax 3% (fixture tax code) = 750.
 *
 * The fixture company starts with no column setup (catalogue.mjs): the case writes the installer's SALES rows
 * (fixtures/desktop-template/COL_MAST.json, company 01: Mrp, Lbr%, LDisc%, LDiscAmt YES_NO 'N') and removes them.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceLiteMrpCases(h) {
  const { C, BOOK } = h;
  const HIDDEN = ['Mrp', 'Lbr%', 'LDisc%', 'LDiscAmt'];
  return [
    C(
      'b157.lite-mrp-tag-into-labour',
      'T02',
      'mutation',
      'B157, TR_SALE.cs (NextDm) :8963-8979, :12481, :11109-11165, :9148-9154, :11245-11252, :15257-15271: under COL_MAST SALES Mrp YES_NO N an MRP tag shows Rate, Making/g, Lbr% and Oth Amt blank, LbrAmt and Tot Amt the MRP, no MRP field; the save writes LBR_AMT 25000, ITM_AMT 0, ITM_MRP 0, NET_AMT 25000 and the bill tax 750',
      async (ctx) => {
        for (const name of HIDDEN)
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
             VALUES ($1::text,'01','SALES',$2::text,'N',$2::text,'N')`,
            ctx.tenantId,
            name,
          );
        try {
          const { tag } = await seedApprovalTag(ctx, 'B157');
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_DETL" SET "ITM_MRP"=25000,"ITM_RATE"=0,"LBR_PRC"=5,"LBR_TYPE"='G',"LBR_RATE"=0,"LBR_AMT"=0,
                    "OTH_AMT"=300
              WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
            ctx.tenantId,
            tag,
          );
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          const helps = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales/entry-helps',
          );
          await h.openSales(page);
          const hidden = (await (await helps).json()).hiddenColumns;
          assert.deepEqual([...hidden].sort(), ['LBR%', 'LDISC%', 'LDISCAMT', 'MRP']);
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
          assert.equal((await scanned.json()).mrp, 25000);
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="LbrAmt line 1"]')?.value === '25000',
          );
          const cell = (label) => page.getByLabel(`${label} line 1`, { exact: true }).inputValue();
          const cells = {
            rate: await cell('Rate'),
            making: await cell('Making/g'),
            lbrPct: await cell('Lbr%'),
            othAmt: await cell('Oth Amt'),
            lbrAmt: await cell('LbrAmt'),
            tot: await cell('Tot Amt'),
            net: await cell('Net Amt'),
          };
          assert.deepEqual(cells, {
            rate: '',
            making: '',
            lbrPct: '',
            othAmt: '',
            lbrAmt: '25000',
            tot: '25000',
            net: '25000',
          });
          // The hidden Mrp cell is not offered in the row's other fields (TR_SALE.cs:8963-8979 width 0).
          await page.getByText('Item row 1, more fields', { exact: true }).click();
          const panel = page.locator('details', { hasText: 'Item row 1, more fields' });
          const labels = await panel.locator('label').allInnerTexts();
          assert.equal(labels.includes('MRP'), false, `row fields ${labels.join(', ')}`);
          assert.equal(labels.includes('Counter'), true);
          await ctx.shot(page, 'sales-lite-mrp-tag');
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const [sent] = saved.request().postDataJSON().lines;
          assert.deepEqual(
            [sent.mrp, sent.labourType, sent.labourFixed, sent.otherAmount ?? 0],
            [undefined, 'fixed', 25000, 0],
          );
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const [line] = await ctx.rows(
            `SELECT "ITM_RATE"::float rate,"ITM_AMT"::float amt,"LBR_PRC"::float pct,"LBR_RATE"::float lrate,
                    "LBR_AMT"::float lamt,"OTH_AMT"::float oth,"ITM_MRP"::float mrp,"TOT_AMT"::float tot,
                    "NET_AMT"::float net
               FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(line, {
            rate: 0,
            amt: 0,
            pct: 0,
            lrate: 0,
            lamt: 25000,
            oth: 0,
            mrp: 0,
            tot: 25000,
            net: 25000,
          });
          const [head] = await ctx.rows(
            `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax,"LBR_AMT"::float lbr,"OTH_AMT"::float oth
               FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(head, { net: 25000, tax: 750, lbr: 25000, oth: 0 });
          return {
            observation: `tag ${tag}: ${JSON.stringify(cells)}; saved ${vchNo} ${JSON.stringify(line)} ${JSON.stringify(head)}`,
            expected: { lbrAmt: 25000, itmAmt: 0, itmMrp: 0, net: 25000, tax: 750 },
            database: { line, head },
            downstream: { saved: vchNo },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "BOOK_NAME"='SALES'`,
            ctx.tenantId,
          );
        }
      },
    ),
  ];
}
