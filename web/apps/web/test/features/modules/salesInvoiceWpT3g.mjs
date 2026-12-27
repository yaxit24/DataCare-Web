import { deleteSale } from './inventoryFlows.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/**
 * WP-T3G: the Sale grid's Tot Amt / Tax% / Net Amt cells (U209) and the columns the desktop leaves empty (U25), at
 * 1366x768. Fixture company: SL_AMT_TYPE N, LBR_ROF / ITM_RATE_ROF blank (0, MS_OPNCOMP.cs:819, :827), ALL_ROF_REMOVE
 * blank (line `digits` 0), bill tax code 10 at 3%.
 *
 * Hand calculation (TR_SALE.cs CommPassTotal :11548-11805):
 * - Line 1: GLD22 Gross 10, Net 10, Rate 6,000 -> ItAmt 60,000; LType G, Making 500 -> LbrAmt 5,000; Tot Amt 65,000.
 *   Tax% 3 typed: Net Amt = Round(65,000 / 103 x 100, 0) = 63,107 (63,106.796...); LbrAmt = 63,107 - 60,000 - 0 = 3,107;
 *   LbrRate = Format(3,107 / GrWt 10, "0.00") = 310.70.
 * - Line 2: the same, Tot Amt typed 66,000 (no tax): LbrAmt = 66,000 - 0 - 60,000 = 6,000 (:11390-11398); LbrRate =
 *   Round(6,000 / 10, LBR_ROF 0) = 600 (:11462-11546); Tot = Net = 66,000.
 * - Bill: Net = 63,107 + 66,000 = 129,107 (the sum of column 37, :19192); tax 3% = 3,873.21.
 * - U25: line TAX_PRC 3 and 0 as typed (:15437), ITM_CGST_AMT / ITM_SGST_AMT / ITM_IGST_AMT 0 (never written by the
 *   Sale); IT_TAX_AMT the header tax spread by NET_AMT (:16138-16164): 3,873.21 x 63,107 / 129,107 = 1,893.21 and
 *   3,873.21 x 66,000 / 129,107 = 1,980.00.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceWpT3gCases(h) {
  const { C, BOOK } = h;
  const LINE = {
    item: ITEMS.gold.code,
    pcs: '1',
    gross: '10',
    net: '10',
    touch: '91.6',
    rate: '6000',
    making: '500',
  };
  return [
    C(
      'wp-t3g.line-tax-cells',
      'T01',
      'mutation',
      'U209, TR_SALE.cs:8950-8958, :11290-11816, :15436-15438: the row ends with Tot Amt, Tax% and Net Amt; Tax% 3 on line 1 takes the tax out of Tot Amt into Net Amt and the labour, a typed Tot Amt on line 2 becomes the labour; the save writes TOT_AMT / TAX_PRC / NET_AMT / LBR_AMT / LBR_RATE as the cells hold them and the bill totals column 37. U25: ITM_CGST/SGST/IGST_AMT stay 0, IT_TAX_AMT is the spread',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        const cell = (label, row) => page.getByLabel(`${label} line ${row}`, { exact: true });
        await h.fillLine(page, 0, LINE);
        await cell('LType', 1).selectOption('G');
        const before = {
          tot: await cell('Tot Amt', 1).inputValue(),
          net: await cell('Net Amt', 1).inputValue(),
        };
        assert.deepEqual(before, { tot: '65000', net: '65000' });
        await cell('Tax%', 1).fill('3');
        await cell('Tax%', 1).press('Enter'); // the leave runs CommPassTotal
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="Net Amt line 1"]')?.value === '63107',
        );
        const line1 = {
          tot: await cell('Tot Amt', 1).inputValue(),
          net: await cell('Net Amt', 1).inputValue(),
          lbrAmt: await cell('LbrAmt', 1).inputValue(),
          making: await cell('Making/g', 1).inputValue(),
          focus: await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
        };
        assert.deepEqual(line1, {
          tot: '65000',
          net: '63107',
          lbrAmt: '3107',
          making: '310.7',
          focus: 'Net Amt line 1',
        });
        await newRow(page);
        await h.fillLine(page, 1, LINE);
        await cell('LType', 2).selectOption('G');
        await cell('Tot Amt', 2).fill('66000');
        await cell('Tot Amt', 2).press('Enter');
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="LbrAmt line 2"]')?.value === '6000',
        );
        const line2 = {
          tot: await cell('Tot Amt', 2).inputValue(),
          net: await cell('Net Amt', 2).inputValue(),
          making: await cell('Making/g', 2).inputValue(),
        };
        assert.deepEqual(line2, { tot: '66000', net: '66000', making: '600' });
        await ctx.shot(page, 'sales-line-tax-cells');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const sent = saved.request().postDataJSON().lines;
        assert.deepEqual(
          sent.map((l) => [
            l.taxPct,
            l.totAmt,
            l.netAmt,
            l.labourType,
            l.labourFixed,
            l.labourRate,
          ]),
          [
            [3, 65000, 63107, 'fixed', 3107, 310.7],
            [undefined, undefined, undefined, 'fixed', 6000, 600],
          ],
        );
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const lines = await ctx.rows(
          `SELECT "TOT_AMT"::float tot,"TAX_PRC"::float tax,"NET_AMT"::float net,"LBR_AMT"::float lbr,
                  "LBR_RATE"::float rate,"ITM_AMT"::float amt,"ITM_CGST_AMT"::float cgst,"ITM_SGST_AMT"::float sgst,
                  "ITM_IGST_AMT"::float igst,"IT_TAX_AMT"::float ittax
             FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(lines, [
          {
            tot: 65000,
            tax: 3,
            net: 63107,
            lbr: 3107,
            rate: 310.7,
            amt: 60000,
            cgst: 0,
            sgst: 0,
            igst: 0,
            ittax: 1893.21,
          },
          {
            tot: 66000,
            tax: 0,
            net: 66000,
            lbr: 6000,
            rate: 600,
            amt: 60000,
            cgst: 0,
            sgst: 0,
            igst: 0,
            ittax: 1980,
          },
        ]);
        const [head] = await ctx.rows(
          `SELECT "NET_AMT"::float net,"TAX_PRC"::float tax,"TAX_AMT"::float taxamt,"LBR_AMT"::float lbr
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(head, { net: 129107, tax: 3, taxamt: 3873.21, lbr: 9107 });
        return {
          observation: `line 1 ${JSON.stringify(line1)}; line 2 ${JSON.stringify(line2)}; saved ${vchNo}`,
          expected: { line1: { net: 63107, lbrAmt: 3107 }, line2: { lbrAmt: 6000 } },
          database: { lines, head },
          downstream: { saved: vchNo },
        };
      },
    ),
    C(
      'tcs.head-rate-and-typed-rupees',
      'T01',
      'mutation',
      'SAL-480, SAL-498, SAL-500: TR_SALE.cs:18489-18553 the TCS help lists codes 20 and 00 and fills the rate; :19014-19023 TCS = Round((net + tax - discount) x % / 100, 0); :18014 the rupees can be typed. 60,000 + GST 1,800 = 61,800; 1.111% = 686.598 -> 687; typed 600 is saved and stays on a reopened bill',
      async (ctx) => {
        const { page } = await ctx.session();
        const settle = page.locator('.desk-settle');
        const box = (label) =>
          settle.locator('.field', { hasText: label }).locator('input, select').first();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, { ...LINE, making: '' });
        const head = box('TCS Code');
        const listed = await head.locator('option').evaluateAll((all) => all.map((o) => o.value));
        assert.deepEqual(listed.filter(Boolean), ['00', '20']);
        await head.selectOption('20');
        const rate = Number(await box('TCS %').inputValue());
        assert.ok(rate > 0, 'the head brings its rate');
        assert.equal(await box('TCS ₹').inputValue(), String(Math.round(618 * rate)));
        await box('TCS %').fill('1.111');
        assert.equal(await box('TCS ₹').inputValue(), '687');
        await box('TCS ₹').fill('600');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT btrim("TCS_CODE") code,"TCS_PRC"::float pct,"TCS_AMT"::float amt,"TOT_AMT"::float total
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, { code: '20', pct: 1.111, amt: 600, total: 62400 });
        await h.openSales(page);
        await h.loadVoucher(page, vchNo);
        const reopened = [await head.inputValue(), await box('TCS ₹').inputValue()];
        assert.deepEqual(reopened, ['20', '600']);
        await deleteSale(page, vchNo);
        return {
          observation: `head 20 brought ${rate}%; 1.111% = 687; typed 600 saved on ${vchNo} and shown again`,
          expected: { computed: 687, typed: 600, total: 62400 },
          database: { row },
          downstream: { reopened },
        };
      },
    ),
    C(
      'b341.rate-with-paise',
      'T01',
      'mutation',
      'TR_SALE.cs:10795-10811: ItAmt is the weight x the rate as the cell shows it; ITM_RATE_ROF (0 here) rounds only a rate worked back from an amount (:10854-10870). 20 g x 61.60 = 1,232, not 20 x 62 = 1,240',
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, { ...LINE, gross: '20', net: '20', rate: '61.60', making: '' });
        const shown = await page.getByLabel('Tot Amt line 1', { exact: true }).inputValue();
        assert.equal(shown, '1232');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const lines = await ctx.rows(
          `SELECT "ITM_RATE"::float rate,"ITM_AMT"::float amt FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(lines, [{ rate: 61.6, amt: 1232 }]);
        // The 20 g go back: the settings module sells from the same loose stock.
        await deleteSale(page, vchNo);
        return {
          observation: `Tot Amt ${shown}; saved ${vchNo}`,
          expected: { rate: 61.6, amount: 1232 },
          database: { lines },
          downstream: { saved: vchNo },
        };
      },
    ),
  ];
}
