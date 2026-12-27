import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * WP-FX15 on the Sales screen: the opening balance of a reopened bill (SAL-434) and a bill whose credit note stands (SAL-691);
 * and a bill whose party got another Gst Type since (U354).
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceFx15Cases(h) {
  const { C, BOOK, LINE_A } = h;
  const amount = (page) => page.getByTestId('sales-opening-balance');
  const shows = async (page, text) => {
    await amount(page).filter({ hasText: text }).waitFor();
    assert.equal((await amount(page).innerText()).trim(), text);
  };
  return [
    C(
      'fx15.balance-before-the-bill-and-linked-return',
      'T10',
      'refusal',
      'TR_SALE.cs:14274 with DC_Main.cs:1451-1473: a reopened bill shows the balance before it. WEB-CHANGE of TR_SALE.cs:16113-16330: a bill whose goods came back is not deleted while the credit note stands',
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await amount(page).waitFor();
        const before = (await amount(page).innerText()).trim();
        await h.fillLine(page, 0, LINE_A);
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');

        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await h.pickParty(page, PARTIES.local.code);
        await amount(page).waitFor();
        await page.waitForFunction((old) => {
          const shown = document.querySelector('[data-testid="sales-opening-balance"]');
          return shown && shown.textContent.trim() !== old;
        }, before);
        const withBill = (await amount(page).innerText()).trim();
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await h.loadVoucher(page, vchNo);
        await shows(page, before);

        const [{ year }] = await ctx.rows(
          `SELECT "CO_YEAR" AS year FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const note = await page.request.post('/api/sales-returns?coBook=SRT', {
          data: {
            ...{ acCode: PARTIES.local.code, vchDate: businessToday(), taxRatePct: 3 },
            ...{ interState: false, origVchNo: vchNo, origBook: BOOK, origYear: year },
            lines: [
              {
                ...{ itCode: LINE_A.item, pcs: 1, grossWt: 10.25, netWt: 10, touch: 91.6 },
                ...{ rate: 6123.45, making: 237.5, oldSrNo: 1 },
              },
            ],
          },
        });
        assert.equal(note.status(), 201, await note.text());
        const noteNo = String((await note.json()).vchNo).padStart(5, '0');
        const remove = async () => {
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
            ),
            page.getByRole('button', { name: 'Delete', exact: true }).click(),
          ]);
          return response;
        };
        const refused = await remove();
        assert.equal(refused.status(), 400);
        const { message } = await refused.json();
        const [d, m, y] = businessToday().split('-').reverse();
        assert.equal(
          message,
          `This bill cannot be deleted: its goods came back on Sales Return ${noteNo} (book SRT) of ${d}/${m}/${y}. Delete that voucher first.`,
        );
        await page.getByText(message, { exact: false }).first().waitFor();

        const noteUrl = `/api/sales-returns/${noteNo}?coBook=SRT`;
        const { version } = await (await page.request.get(noteUrl)).json();
        const gone = await page.request.delete(
          `${noteUrl}&expectedVersion=${encodeURIComponent(version)}`,
        );
        assert.equal(gone.status(), 200, await gone.text());
        const deleted = await remove();
        assert.equal(deleted.status(), 200, await deleted.text());
        return {
          observation: `bar ${before}, ${withBill} with bill ${vchNo}, ${before} on the bill reopened; ${message}`,
          expected: 'the balance before the bill; the credit note named',
          database: { vchNo, noteNo },
          downstream: { withBill },
        };
      },
    ),
    C(
      'party.gst-type-changed-after-the-bill',
      'T10',
      'refusal',
      'WEB-CHANGE of TR_SALE.cs:14095 and Ac_Tax.cs: a bill of a party whose Gst Type was changed asks for the party again and then takes the new type (MPA-028)',
      async (ctx) => {
        const { page } = await ctx.session();
        const master = '/api/masters/party-master';
        const code = '100871';
        const party = { name: 'GST TYPE CHANGED', group: '20', acType: 'A' };
        const made = await page.request.post(master, { data: { ...party, code, gstType: 'L' } });
        assert.equal(made.status(), 201, await made.text());
        await h.openSales(page);
        await h.pickParty(page, code);
        await h.fillLine(page, 0, LINE_A);
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const { version } = await (await page.request.get(`${master}/${code}`)).json();
        const changed = await page.request.put(`${master}/${code}`, {
          data: { ...party, gstType: 'I', expectedVersion: version },
        });
        assert.equal(changed.status(), 200, await changed.text());

        await h.loadVoucher(page, vchNo);
        const refused = await h.save(page);
        assert.equal(refused.status(), 400);
        const text = 'Enter the party again, then save.';
        await page.getByText(text, { exact: false }).first().waitFor();
        await ctx.shot(page, 'gst-type-changed');
        // Typed again as a clerk does: the box emptied, then the code; the same text over itself is no typing.
        await page.getByPlaceholder('search accounts… (F1)').first().fill('');
        await h.pickParty(page, code);
        const again = await h.save(page);
        assert.equal(again.status(), 200, await again.text());
        const { totals } = await again.json();
        assert.equal(totals.cgst + totals.sgst, 0);
        assert.ok(totals.igst > 0);
        const rows = await ctx.rows(
          `SELECT "TAX_TYPE" AS type, "TAX_AMT"::float AS amt FROM "TAX_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "TAX_AMT"<>0`,
          vchNo,
        );
        assert.deepEqual(rows, [{ type: 'IGST', amt: totals.igst }]);
        return {
          observation: `bill ${vchNo}: refused with "${text}"; after the party was entered again ${totals.igst} IGST`,
          expected: 'the text in words, then the bill and its register row with IGST',
          database: { rows },
          downstream: { total: totals.total },
        };
      },
    ),
  ];
}
