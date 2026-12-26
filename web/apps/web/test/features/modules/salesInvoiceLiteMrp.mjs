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
  /** Picks `tag` in the TagNo cell of row `row` (0-based), waiting for its scan. */
  const pickTag = async (page, row, tag) => {
    const box = h.cell(page, row, 1);
    await box.fill(tag);
    await box.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
    const scan = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/sales/tag-scan');
    await box.press('Enter');
    assert.equal((await scan).status(), 200);
  };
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
          // SAL-019: Lbr% is hidden (:8963-8979); LBR_PRC 0 is read from the saved line below.
          assert.equal(await page.getByLabel('Lbr% line 1', { exact: true }).count(), 0);
          const cells = {
            rate: await cell('Rate'),
            making: await cell('Making/g'),
            othAmt: await cell('Oth Amt'),
            lbrAmt: await cell('LbrAmt'),
            tot: await cell('Tot Amt'),
            net: await cell('Net Amt'),
          };
          assert.deepEqual(cells, {
            rate: '',
            making: '',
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
    C(
      'b157.lite-walk-blanks-hidden-cells',
      'T02',
      'mutation',
      'B157 / issue #480 D2, TR_SALE.cs:9214-9240 (NextDm :9143), :10753-10760: on the Lite setup a tag with Touch 91.6, West% 2, Ght% 1, GhtWt 0.05, Bag 0.2 and Style shows no Touch% cell and leaves those cells out of the row fields; the save writes them 0 / blank, TBL_CODE 001 kept, ITM_FINE = NetWt 10, ITM_AMT 10 x 6000 = 60000, NET 60000, tax 1800',
      async (ctx) => {
        // The installer's hidden SALES cells the walk crosses (fixtures/desktop-template/COL_MAST.json, company 01).
        for (const name of [
          ...HIDDEN,
          'BagWt',
          'Counter',
          'Fine',
          'Ght%',
          'GhtWt',
          'Style',
          'Touch',
          'West%',
        ])
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
             VALUES ($1::text,'01','SALES',$2::text,'N',$2::text,'N')`,
            ctx.tenantId,
            name,
          );
        try {
          // The seeded tag: 1 pc, 10.5 g gross, 10 g net, Touch 91.6, Counter 001; the D2 cells added here (a Lite
          // company cannot type them, so they are seeded straight into BAR_DETL).
          const { tag } = await seedApprovalTag(ctx, 'B157H');
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_DETL" SET "ITM_MRP"=0,"ITM_RATE"=0,"ITM_WEST_PRC"=2,"ITM_GHT_PRC"=1,"ITM_GHT_WT"=0.05,
                    "BAG_WT"=0.2,"ITM_STYLE"='RING',"LBR_PRC"=0,"LBR_RATE"=0,"LBR_AMT"=0,"OTH_AMT"=0
              WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
            ctx.tenantId,
            tag,
          );
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          const tagBox = h.cell(page, 0, 1);
          await tagBox.fill(tag);
          await tagBox.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
          const scan = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales/tag-scan',
          );
          await tagBox.press('Enter');
          const scanned = await (await scan).json();
          assert.deepEqual(
            [
              scanned.touch,
              scanned.westPct,
              scanned.ghtPct,
              scanned.ghtWt,
              scanned.bagWt,
              scanned.style,
            ],
            [91.6, 2, 1, 0.05, 0.2, 'RING'],
          );
          const cell = (label) => page.getByLabel(`${label} line 1`, { exact: true });
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Net Wt line 1"]')?.value === '10',
          );
          // SAL-018, SAL-019 (:8963-8979): the hidden Touch% and Lbr% cells are not on the grid; the save shows them at 0.
          for (const gone of ['Touch%', 'Lbr%']) assert.equal(await cell(gone).count(), 0);
          await cell('Rate').fill('6000');
          await cell('Rate').press('Tab');
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Tot Amt line 1"]')?.value === '60000',
          );
          await page.getByText('Item row 1, more fields', { exact: true }).click();
          const panel = page.locator('details', { hasText: 'Item row 1, more fields' });
          const labels = await panel.locator('label').allInnerTexts();
          for (const gone of [
            'Bag Wt',
            'Ghat %',
            'Style',
            'Wastage %',
            'Ghat Wt',
            'Fine Wt (override)',
          ])
            assert.equal(
              labels.includes(gone),
              false,
              `${gone} in row fields ${labels.join(', ')}`,
            );
          assert.equal(labels.includes('Counter'), true);
          await ctx.shot(page, 'sales-lite-hidden-cells');
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const [line] = await ctx.rows(
            `SELECT btrim(coalesce("TBL_CODE",'')) tbl,coalesce("ITM_STYLE",'') style,"BAG_WT"::float bag,
                    "ITM_GHT_PRC"::float ghtpct,"ITM_GHT_WT"::float ghtwt,"ITM_TOUCH"::float touch,
                    "ITM_WEST_PRC"::float west,"ITM_FINE"::float fine,"ITM_AMT"::float amt,"NET_AMT"::float net
               FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(line, {
            tbl: '001',
            style: '',
            bag: 0,
            ghtpct: 0,
            ghtwt: 0,
            touch: 0,
            west: 0,
            fine: 10,
            amt: 60000,
            net: 60000,
          });
          const [head] = await ctx.rows(
            `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax
               FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(head, { net: 60000, tax: 1800 });
          return {
            observation: `tag ${tag}: saved ${vchNo} ${JSON.stringify(line)} ${JSON.stringify(head)}`,
            expected: { touch: 0, fine: 10, tbl: '001', amt: 60000, net: 60000, tax: 1800 },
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
    C(
      'b265.row-change-keeps-tag-cells',
      'T02',
      'mutation',
      "B265, TR_SALE.cs:12716-12733: under CO_SET.SL_ROW_CHANGE 'Y' a tag picked on the last row keeps its hidden cells (Touch 91.6, West% 2, Ght% 1, GhtWt 0.05, Bag 0.2, Style; an MRP tag its Mrp, which prices the row), a new row opens and the cursor is in its TagNo; a tag picked again on an earlier row is walked as with 'N'; the saved lines, stock and ledger follow",
      async (ctx) => {
        for (const name of [...HIDDEN, 'BagWt', 'Fine', 'Ght%', 'GhtWt', 'Style', 'Touch', 'West%'])
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
             VALUES ($1::text,'01','SALES',$2::text,'N',$2::text,'N')`,
            ctx.tenantId,
            name,
          );
        const [was] = await ctx.rows(
          `SELECT "SL_ROW_CHANGE" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const setRowChange = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "SL_ROW_CHANGE"=$2::text WHERE tenant_id=$1::text AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
        await setRowChange('Y');
        try {
          const seed = async (mrp) => {
            const { tag } = await seedApprovalTag(ctx, 'B265');
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "BAR_DETL" SET "ITM_MRP"=$3::float8,"ITM_RATE"=0,"ITM_WEST_PRC"=2,"ITM_GHT_PRC"=1,"ITM_GHT_WT"=0.05,
                      "BAG_WT"=0.2,"ITM_STYLE"='RING',"LBR_PRC"=0,"LBR_TYPE"='G',"LBR_RATE"=0,"LBR_AMT"=0,"OTH_AMT"=0
                WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
              ctx.tenantId,
              tag,
              mrp,
            );
            return tag;
          };
          const first = await seed(0);
          const second = await seed(0);
          const priced = await seed(25000);
          const again = await seed(0);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          const focused = (row) =>
            page.waitForFunction(
              (label) => document.activeElement?.getAttribute('aria-label') === label,
              row,
            );
          const tagLabel = async (row) => h.cell(page, row, 1).getAttribute('aria-label');
          await pickTag(page, 0, first);
          await h.cell(page, 1, 1).waitFor();
          await focused(await tagLabel(1));
          // SAL-018: the kept Touch 91.6 is hidden (:8963-8979); the saved line below carries it.
          assert.equal(await page.getByLabel('Touch% line 1', { exact: true }).count(), 0);
          await pickTag(page, 1, second);
          await h.cell(page, 2, 1).waitFor();
          await focused(await tagLabel(2));
          await pickTag(page, 2, priced);
          await h.cell(page, 3, 1).waitFor();
          await focused(await tagLabel(3));
          assert.equal(
            await page.getByLabel('Tot Amt line 3', { exact: true }).inputValue(),
            '25000',
          );
          // Row 1 is no longer the last row: a tag picked again there is walked, and no row is added.
          await pickTag(page, 0, again);
          assert.equal(await h.cell(page, 4, 1).count(), 0);
          for (const row of [1, 2]) {
            await page.getByLabel(`Rate line ${row}`, { exact: true }).fill('6000');
            await page.getByLabel(`Rate line ${row}`, { exact: true }).press('Tab');
          }
          await ctx.shot(page, 'sales-row-change-y');
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const detail = await ctx.rows(
            `SELECT btrim("TAG_NO") tag,coalesce("ITM_STYLE",'') style,"BAG_WT"::float bag,"ITM_GHT_PRC"::float ghtpct,
                    "ITM_GHT_WT"::float ghtwt,"ITM_TOUCH"::float touch,"ITM_WEST_PRC"::float west,"ITM_FINE"::float fine,
                    "ITM_RATE"::float rate,"ITM_AMT"::float amt,"LBR_AMT"::float lamt,"ITM_MRP"::float mrp,"NET_AMT"::float net
               FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          const tagCells = {
            style: 'RING',
            bag: 0.2,
            ghtpct: 1,
            ghtwt: 0.05,
            touch: 91.6,
            west: 2,
          };
          const blank = { style: '', bag: 0, ghtpct: 0, ghtwt: 0, touch: 0, west: 0 };
          // RtWith N: (NetWt + GhtWt) x rate (NextDm TR_SALE.cs CommPassTotal), so 10 x 6000 = 60000 walked and 10.05 x 6000 =
          // 60300 with the ghat kept; Fine (10 + 0.05) x 93.6 / 100 = 9.407 when kept.
          const rated = (amt) => ({ rate: 6000, amt, lamt: 0, mrp: 0, net: amt });
          assert.deepEqual(detail, [
            { tag: again, ...blank, fine: 10, ...rated(60000) },
            { tag: second, ...tagCells, fine: 9.407, ...rated(60300) },
            {
              tag: priced,
              ...tagCells,
              fine: 9.407,
              rate: 0,
              amt: 0,
              lamt: 0,
              mrp: 25000,
              net: 25000,
            },
          ]);
          const [head] = await ctx.rows(
            `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax FROM "SL_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(head, { net: 145300, tax: 4359 });
          const stock = await ctx.rows(
            `SELECT btrim("TAG_NO") tag,"ITM_SIGN" sign,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt FROM "MAIN_STOCK"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(
            stock,
            [again, second, priced].map((tag) => ({ tag, sign: '-', gwt: 10.5, nwt: 10 })),
          );
          const [party] = await ctx.rows(
            `SELECT sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0))::float net FROM "AC_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND btrim("AC_CODE")='${PARTIES.local.code}'`,
            vchNo,
          );
          assert.deepEqual(party, { net: 149659 });
          return {
            observation: `saved ${vchNo}: ${JSON.stringify(detail)}; ${JSON.stringify(head)}; party ${party.net}`,
            expected: { keptTouch: 91.6, walkedTouch: 0, keptMrp: 25000, net: 145300, tax: 4359 },
            database: { detail, head, stock, party },
            downstream: { saved: vchNo },
          };
        } finally {
          await setRowChange(was?.v ?? null);
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "BOOK_NAME"='SALES'`,
            ctx.tenantId,
          );
        }
      },
    ),
  ];
}
