import assert from 'node:assert/strict';
import { assertInSight } from './printMenu.mjs';

/**
 * G30 (WP-P1, D8): the printed master document. Each master's Print opens UT_REPORT with its Crystal report and
 * record selection (MS_ACCT.cs:6688-6702 AcMast, MS_ADD_MAST.cs:3675-3689 PartyMast for the company and location,
 * MS_EMP.cs:1585-1599 EmpMast, MS_TAX.cs:1958-1972 TaxMast, MS_GROUP.cs:1810-1824 GroupMast, each for the company).
 * The web lists the rows on the screen; "Print now" opens the server-built document of the same rows, under the
 * company name and the report's name, with the row count.
 *
 * `h`: { C, openScreen, button, sheet (the on-screen print test id), path (the API path), report, title }.
 */
export function masterPrintDocumentCase(h) {
  return h.C(
    'output.print-document',
    'T16',
    'output',
    `G30: Print now prints the ${h.report} rows as a web document (D8): the company, "${h.title}", the headings and cells shown on the screen in the same order, and "Records : n"`,
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await h.openScreen(page);
      await h.button(page, 'Print').click();
      const sheet = page.getByTestId(h.sheet);
      await sheet.waitFor();
      // B446: the list stands under the form; the page goes to it.
      await assertInSight(sheet, 60);
      await ctx.shot(page, 'print-in-sight');
      const texts = (tr) =>
        [...tr.matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((m) =>
          m[1].replaceAll('&amp;', '&').trim(),
        );
      const shown = await sheet
        .locator('tr')
        .evaluateAll((rows) => rows.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
      const request = page
        .context()
        .waitForEvent('request', (r) => r.url().includes(`/api${h.path}/print?format=html`), {
          timeout: 15_000,
        });
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        sheet.getByRole('button', { name: 'Print now', exact: true }).click(),
      ]);
      const response = await page.request.get((await request).url());
      const html = await response.text();
      await popup.close();
      assert.equal(response.status(), 200, html.slice(0, 200));
      const [company] = await ctx.rows(
        `SELECT "CO_NAME" name FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
      );
      assert.ok(html.includes(`<h1>${company.name}</h1>`), 'the company name');
      assert.ok(html.includes(`<h2>${h.title}</h2>`), 'the report title');
      assert.ok(html.includes(`data-report="${h.report}"`), 'the desktop report');
      const table = html.slice(html.indexOf('<thead>'), html.indexOf('<tfoot>'));
      const printed = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => texts(m[1]));
      assert.deepEqual(printed, shown, 'U336: the headings and every cell as on the screen');
      const count = shown.length - 1;
      assert.ok(html.includes(`Records : ${count}`), 'the row count');
      return {
        observation: `${h.report}: ${count} rows under ${company.name} / ${h.title}`,
        expected: { rows: count, title: h.title },
        output: Buffer.from(html),
      };
    },
  );
}
