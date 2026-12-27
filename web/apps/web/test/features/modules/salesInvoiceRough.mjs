import assert from 'node:assert/strict';
import { newRow } from './gridRows.mjs';
import { deleteSale } from './inventoryFlows.mjs';

/**
 * Rough handling of the Sales screen (PRACTICAL-TEST.md, lane E8): a bill of 60 lines, Gujarati and quotes in the free
 * texts, and a rate pasted from a spreadsheet. The routes are proved by roughEntry.routes.db.test.ts. `h` carries the
 * screen helpers of salesInvoice.mjs.
 */
const LINES = 60;
const NAME = `પટેલ "રમેશ" & Son's`;
const DESCRIPTION = `દીકરીના લગ્ન; 50% now, "rest" by Dad's <i>UPI</i>`;
/** The form turns what is typed into capitals (TR_SALE_KeyPress, TR_SALE.cs:14703-14712). */
const SHOWN = DESCRIPTION.toUpperCase();

export function salesInvoiceRoughCases(h) {
  const { C, BOOK, LINE_A } = h;
  return [
    C(
      'rough.sixty-lines-gujarati-paste',
      'T05',
      'mutation',
      'PRACTICAL-TEST.md E8: 60 lines typed, a rate pasted as " 1,000.00 ", Gujarati and quotes in Customer Name and Description; every line is saved in its order, the texts come back the same, and the last line is as quick to type as the first. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        // A new bill opens with the counter party, whose name is typed on the bill (SAL-438).
        await h.field(page, 'Customer Name').fill(NAME);
        const weights = Array.from({ length: LINES }, (_, i) => (1 + (i + 1) / 1000).toFixed(3));
        const line = (net) => ({ item: LINE_A.item, pcs: '1', gross: net, net, rate: '1000' });
        const took = [];
        for (let i = 0; i < LINES; i++) {
          const from = Date.now();
          if (i) await newRow(page);
          await h.fillLine(page, i, line(weights[i]));
          took.push(Date.now() - from);
        }
        // B402: a paste puts the whole text in at once, blanks and grouping included; the other rate is typed so.
        const into = async (box, how) => {
          await box.fill('');
          await box.focus();
          await how();
          return box.inputValue();
        };
        const pasted = await into(h.cell(page, 1, 6), () => page.keyboard.insertText(' 1,000.00 '));
        const typed = await into(h.cell(page, 2, 6), () => page.keyboard.type('1,000'));
        assert.deepEqual({ pasted, typed }, { pasted: '1000.00', typed: '1000' });
        const text = await into(h.field(page, 'Description'), () =>
          page.keyboard.insertText(DESCRIPTION),
        );
        assert.equal(text, SHOWN, 'a text keeps its commas');
        await h.cell(page, LINES - 1, 6).focus();
        await ctx.shot(page, 'sixty-lines');
        const response = await h.save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT "ITM_NWT"::text wt,"ITM_AMT"::float amt FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(
          rows,
          weights.map((wt) => ({ wt, amt: Math.round(Number(wt) * 1000) })),
        );
        await h.loadVoucher(page, vchNo);
        const texts = {
          name: await h.field(page, 'Customer Name').inputValue(),
          description: await h.field(page, 'Description').inputValue(),
        };
        assert.deepEqual(
          texts,
          { name: NAME.toUpperCase(), description: SHOWN },
          JSON.stringify(texts),
        );
        await ctx.shot(page, 'sixty-lines-loaded');
        const mean = (part) => Math.round(part.reduce((a, b) => a + b, 0) / part.length);
        const speed = { first10: mean(took.slice(0, 10)), last10: mean(took.slice(-10)) };
        assert.ok(
          speed.last10 < speed.first10 * 3 + 300,
          `a line took ${JSON.stringify(speed)} ms`,
        );
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => void dialog.accept());
        // The bill goes again: the modules after this one sell from the same loose stock.
        await deleteSale(page, vchNo);
        return {
          observation: `bill ${vchNo}: ${rows.length} lines; a pasted " 1,000.00 " is ${pasted}, a typed 1,000 is ${typed}; ms a line ${JSON.stringify(speed)}`,
          expected: { lines: LINES, ...texts },
          database: { rows: rows.length },
          downstream: { saved: vchNo, deletedAgain: true },
        };
      },
    ),
  ];
}
