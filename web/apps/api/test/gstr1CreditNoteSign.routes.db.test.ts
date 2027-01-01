import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openShop, type Json, type Shop } from './support/wholeDay.js';

/**
 * G392 (decided by the Mac, 1 Jan 2027): the Gstr 1 print of a month with one sale and one Credit Note 346 prints the note
 * as a minus line, and the Grand Total is the sale less the note. Win(2) D10 put the same month on the Lite desktop (sale
 * 60,000 + 1,800, Credit Note 24,000 + 720): its Gstr 1 printed the note as a plus row and 84,000 / 2,520, because the lab's
 * `Report\Gstr_1.rpt` (25 Nov 2019) has no sign rule. The source's layout has one (`@GrossVal`, `@CGST`, `@SGST`, `@IGST`,
 * `@TotAmt` negate a row whose TAX_SIGN is not '+', `extraction_output/rpt_xml/Gstr_1.xml:248-306`) and `BtnGstr1_Click`
 * passes the rows as written (`RP_GST.cs:1957-1962`), so the web's 36,000 / 1,080 is the source's print.
 * Both vouchers go through the real writers (POST /sales, POST /sales-returns).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const YEAR = '2025-2026';
const DAY = '2026-03-15';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };

(enabled ? describe : describe.skip)('Gstr 1: a credit note is a minus line (G392)', () => {
  let shop: Shop;
  let sale = '';
  let note = '';
  let prefix: Record<string, string> = {};
  const no = (r: Json) => String(r.vchNo ?? r.voucherNo).padStart(5, '0');
  const cellsOf = (row: string) =>
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((m) => m[1]!.replace(/<[^>]+>/g, '').trim());
  const rowsIn = (html: string, part: '<tbody>' | '<tbody class="grand">') =>
    [...html.matchAll(new RegExp(`${part}(.*?)</tbody>`, 'gs'))].map((m) =>
      [...m[1]!.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((row) => cellsOf(row[1]!)),
    );

  beforeAll(async () => {
    shop = await openShop('gstr1-credit-note', `${DAY}T06:00:00Z`);
    await shop.openYear(YEAR);
    await shop.exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','CUST1','Retail One','L','20')`,
    );
    // D10: 10 g at 6,000 = 60,000, GST 3 % 1,800; 4 g of it back on Credit Note 346 = 24,000, GST 720.
    const line = (netWt: number) => ({
      itCode: 'ORG',
      pcs: 1,
      grossWt: netWt,
      netWt,
      touch: 100,
      rate: 6000,
    });
    sale = no(
      await shop.ok('POST', '/sales', {
        ...{ coBook: 'SL', acCode: 'CUST1', vchDate: DAY, ...TAX },
        lines: [line(10)],
      }),
    );
    note = no(
      await shop.ok('POST', '/sales-returns', {
        ...{ coBook: '346', acCode: 'CUST1', vchDate: DAY, ...TAX },
        ...{ origVchNo: sale, origBook: 'SL', origYear: YEAR },
        lines: [{ ...line(4), oldSrNo: 1, fineWt: 4 }],
      }),
    );
    // The invoice cell is BOOK_SR_NAME & "-" & VCH_NO (`Gstr_1.xml` @VchNo).
    prefix = Object.fromEntries(
      (
        await shop.rows<{ b: string; p: string }>(
          `SELECT btrim("CO_BOOK") b, coalesce("BOOK_SR_NAME",'') p FROM "BOOK_DATA" WHERE tenant_id=$1`,
        )
      ).map((r) => [r.b, r.p]),
    );
  }, 120_000);
  afterAll(async () => shop?.close());

  it('the writers leave the sale outward and the note inward in TAX_DATA', async () => {
    const rows = await shop.rows<Json>(
      `SELECT btrim("CO_BOOK") b, "TAX_SIGN" s, sum("TAX_AMT")::float t, max("NET_AMT")::float n
         FROM "TAX_DATA" WHERE tenant_id=$1 GROUP BY 1,2 ORDER BY 1`,
    );
    expect(rows.map((r) => [r.b, r.s, r.n, r.t])).toEqual([
      ['346', '-', 24000, 720],
      ['SL', '+', 60000, 1800],
    ]);
  });

  it('prints the note as a minus line and a Grand Total of 36,000 / 1,080', async () => {
    const r = await shop.call(
      'GET',
      `/reports/gst-report/print?${new URLSearchParams({
        doc: 'gstr1',
        format: 'html',
        fromDate: '2026-03-01',
        toDate: '2026-03-31',
      })}`,
    );
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    const html: string = r.body;
    expect(html).toContain('Gstr 1 Total Entry');
    const table = html.slice(html.indexOf('Invoice</th>'));
    const lines = rowsIn(table, '<tbody>')[0]!;
    const byNo = (book: string, vch: string) =>
      lines.find((cells) => cells[0] === `${prefix[book]}-${vch}`);
    expect(lines).toHaveLength(2);
    // Invoice, Date, Party, GSTIN, Value, IGST % / amount, CGST % / amount, SGST % / amount, Total (State not asserted).
    const lineOf = (b: string[] | undefined) => b?.slice(1, 12);
    expect(lineOf(byNo('SL', sale))).toEqual([
      '15/03/2026',
      'Retail One',
      '',
      '60000.00',
      '-',
      '-',
      '1.50',
      '900.00',
      '1.50',
      '900.00',
      '61800.00',
    ]);
    expect(lineOf(byNo('346', note))).toEqual([
      '15/03/2026',
      'Retail One',
      '',
      '-24000.00',
      '-',
      '-',
      '1.50',
      '-360.00',
      '1.50',
      '-360.00',
      '-24720.00',
    ]);
    // Grand Total: Value 60,000 - 24,000; IGST 0; CGST and SGST 900 - 360 each (GST 1,080); Total 61,800 - 24,720.
    // G502: the Grand Total once, in its own body after the bills (no tfoot repeated on every page).
    expect(html).not.toContain('<tfoot');
    const total = rowsIn(table, '<tbody class="grand">')[0]![0]!;
    expect(total.filter((cell) => /\d/.test(cell))).toEqual([
      '36000.00',
      '0.00',
      '540.00',
      '540.00',
      '37080.00',
    ]);
  });
});
