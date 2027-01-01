import { printedFromMenu } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * WP-P1 (D8): the retail sale bill's content. Expected values are worked by hand from TR_SALE.cs and the
 * SalesBillA4Gst layout (web/apps/api/report-specs/SalesBillA4Gst.spec.json), not read from the web output.
 *
 * Line A (salesInvoice.mjs): metal 61,234 + labour 2,375 = 63,609. With a 1,000 bill discount the desktop taxes
 * 62,609 (TR_SALE.cs:19202): 3% = 1,878.27, the figure create.discount checks in SL_DATA.
 *
 * `h` carries the screen helpers of salesInvoice.mjs (C, BOOK, LINE_A, openSales, pickParty, fillLine, field, save,
 * loadVoucher).
 */
export function salesInvoicePrintCases(h) {
  const { C, BOOK, LINE_A } = h;
  const money = (v) => Number(v).toFixed(2); // SalesBillA4Gst: no thousands separator (U415)
  const saveNew = async (page) => {
    const response = await h.save(page);
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  /** Print the loaded voucher from the screen and return the document the new window opened. */
  const printed = async (page, vchNo) => {
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await h.loadVoucher(page, vchNo);
    const request = page
      .context()
      .waitForEvent('request', (r) => /\/api\/sales\/\d+\/print\?.*format=html/.test(r.url()), {
        timeout: 15_000,
      });
    const popup = await h.printFromMenu(page);
    const response = await page.request.get((await request).url());
    assert.equal(response.status(), 200, await response.text());
    const html = await response.text();
    await popup.close();
    return html;
  };
  return [
    C(
      'print.hsn-after-discount',
      'T16',
      'output',
      'B116: TR_SALE.cs:19202 taxes (net − discount); the HSN summary prints the value taxed. 63,609 − 1,000 = 62,609 at 3% = 1,878.27 (939.135 + 939.135)',
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, LINE_A);
        await h.field(page, 'Discount ₹').fill('1000');
        const vchNo = await saveNew(page);
        const html = await printed(page, vchNo);
        const table = html.slice(html.indexOf('class="hsn"'), html.indexOf('class="tot"'));
        const row =
          /<tr><td>([^<]*)<\/td><td>([^<]*)<\/td>(?:<td>[^<]*<\/td>)*<td>([^<]*)<\/td><\/tr>/.exec(
            table,
          );
        assert.ok(row, 'an HSN row');
        assert.equal(row[2], '62609.00', 'HSN taxable = net − discount');
        assert.equal(row[3], '1878.27', 'HSN tax = the bill tax');
        // B132: the SalesBillA4Gst line columns and page footer.
        for (const text of [
          '<th>Amount</th><th>Other Charg</th><th>Taxable Value</th>',
          'Party signatory',
          'Authorised signatory',
        ])
          assert.ok(html.includes(text), text);
        return {
          observation: `voucher ${vchNo}: HSN ${row[1]} taxable ${row[2]}, tax ${row[3]}`,
          expected: { taxable: '62609.00', tax: '1878.27' },
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'print.settlement-and-balances',
      'T16',
      'output',
      "G106: the bill prints the SalesBillA4Gst rows (Cash `@Cashamt` while CASH_AMT is not 0, Bill Outstanding BILL_OS always, no Total Received and no UPI row) and, in the header, the party's OpAmt / ClAmt with Cr/Dr (TR_SALE.cs:16503-16507: Sum(CR_AMT − DR_AMT) before and after the voucher; OpAmtCrDr: > 0 Cr else Dr)",
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, LINE_A);
        await h.field(page, 'Cash ₹').fill('10000');
        const vchNo = await saveNew(page);
        const [bill] = await ctx.rows(
          `SELECT "AC_CODE" ac,"CASH_AMT"::float cash,"BILL_OS"::float os
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // The party's ledger in the voucher's company, location and year before (<) and up to (<=) the voucher time
        // (DC_Main.MsAcBal: ENTRY_TIME against the voucher's date and time); the difference is this voucher's legs.
        const [bal] = await ctx.rows(
          `SELECT coalesce(sum(CASE WHEN coalesce(a."ENTRY_TIME",a."VCH_DATE"::timestamp) < s."VCH_TIME"
                    THEN coalesce(a."CR_AMT",0)-coalesce(a."DR_AMT",0) ELSE 0 END),0)::float opening,
                  coalesce(sum(CASE WHEN coalesce(a."ENTRY_TIME",a."VCH_DATE"::timestamp) <= s."VCH_TIME"
                    THEN coalesce(a."CR_AMT",0)-coalesce(a."DR_AMT",0) ELSE 0 END),0)::float closing,
                  coalesce(sum(CASE WHEN a."CO_BOOK"=s."CO_BOOK" AND a."VCH_NO"=s."VCH_NO"
                    THEN coalesce(a."CR_AMT",0)-coalesce(a."DR_AMT",0) ELSE 0 END),0)::float own
             FROM "SL_DATA" s JOIN "AC_DATA" a ON a.tenant_id=s.tenant_id AND a."CO_CODE"=s."CO_CODE"
                  AND a."LC_CODE"=s."LC_CODE" AND a."CO_YEAR"=s."CO_YEAR" AND a."AC_CODE"=s."AC_CODE"
            WHERE s.tenant_id=$1 AND s."CO_BOOK"='${BOOK}' AND s."VCH_NO"=$2`,
          vchNo,
        );
        const html = await printed(page, vchNo);
        const crDr = (v, zero = '0.00') =>
          `${v === 0 ? zero : money(Math.abs(v))} ${v > 0 ? 'Cr' : 'Dr'}`;
        const round2 = (v) => Math.round(v * 100) / 100;
        const expected = {
          cash: money(bill.cash),
          due: money(bill.os),
          opening: crDr(round2(bal.opening)),
          closing: crDr(round2(bal.closing), ''), // a closing balance of 0 is blank
        };
        assert.equal(bill.cash, 10000);
        assert.equal(
          round2(bal.closing - bal.opening),
          round2(bal.own),
          'closing includes the bill',
        );
        assert.ok(
          html.includes(`<td>Cash Amount :</td><td class="r">${expected.cash}</td>`),
          'cash',
        );
        // SalesBillA4Gst has no Total Received row and no UPI row (the file's @TotalRecAmt is placed by no object).
        assert.ok(!html.includes('Total Received'), 'no Total Received row');
        assert.ok(!html.includes('UPI Amount'), 'no UPI row');
        // Section34: Bill Outstanding has no suppress condition, so it prints even at 0.00, with "Ref By :".
        assert.ok(
          html.includes(`<td>Bill Outstanding :</td><td class="r">${expected.due}</td>`),
          `due ${expected.due}`,
        );
        assert.ok(html.includes('Ref By :'), 'Ref By');
        // Section1 (page header): the balances sit beside the invoice number and date, not under the totals.
        const header = html.slice(0, html.indexOf('<table class="items">'));
        assert.ok(
          header.includes(`<td class="k">Ledger Opening Bal :</td><td>${expected.opening}</td>`),
          `opening ${expected.opening}`,
        );
        assert.ok(
          header.includes(`<td class="k">Ledger Closing Bal :</td><td>${expected.closing}</td>`),
          `closing ${expected.closing}`,
        );
        assert.ok(!html.includes('<td>Ledger Opening Bal :</td>'), 'not under the totals');
        return {
          observation: `voucher ${vchNo}: cash ${expected.cash}, due ${expected.due}, opening ${expected.opening}, closing ${expected.closing}`,
          expected,
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'print.menu-copies-and-chosen-file',
      'T16',
      'output',
      'SAL-665, SAL-669, SAL-670, SAL-672, TR_SALE.cs:16249-16370: Print opens the Print Menu for the loaded bill, or with none loaded for the bill just saved, and prints the chosen file once per ticked copy; the print after the save uses the chosen file as well',
      async (ctx) => {
        const { page } = await ctx.session();
        const [book] = await ctx.rows(
          `SELECT btrim("MAIN_BOOK"::text) m, btrim(coalesce("BOOK_TYPE"::text,'')) t FROM "BOOK_DATA"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' LIMIT 1`,
        );
        await ctx.rows(
          `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","BOOK_TYPE","PRINT_FILE","PRINT_SET_A")
           VALUES ($1,'01',$2,$3,'SalesBillA4','Y'),($1,'01',$2,$3,'SalesBillGst','N')`,
          book.m,
          book.t,
        );
        try {
          await h.openSales(page);
          const file = page.getByLabel('Print file', { exact: true });
          await file.locator('option', { hasText: 'SalesBillGst' }).waitFor({ state: 'attached' });
          await file.selectOption('SalesBillGst');
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, LINE_A);
          const saved = await h.save(page, 'Save', { keepMenu: true });
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const { url: shown } = await printedFromMenu(page);
          assert.ok(
            shown.includes(`/api/sales/${vchNo}/print?`),
            `the print after the save: ${shown}`,
          );
          const after = await page.request.get(shown);
          assert.equal(after.headers()['x-print-template'], 'tax-invoice; file=SalesBillGst');
          assert.equal(await page.getByTestId('sales-loaded').count(), 0, 'no bill is loaded');
          const request = page
            .context()
            .waitForEvent('request', (r) => /\/api\/sales\/\d+\/print\?/.test(r.url()));
          const popup = await h.printFromMenu(page, ['Duplicate']);
          const url = (await request).url();
          await popup.close();
          assert.ok(url.includes(`/api/sales/${vchNo}/print?`), `the bill just saved: ${url}`);
          const response = await page.request.get(url);
          assert.equal(response.headers()['x-print-template'], 'tax-invoice; file=SalesBillGst');
          const html = await response.text();
          assert.ok(html.includes('ORIGINAL FOR'), 'original');
          assert.ok(html.includes('DUPLICATE FOR'), 'duplicate');
          assert.ok(!html.includes('TRIPLICATE FOR'), 'triplicate is not ticked');
          return {
            observation: `voucher ${vchNo}: ${shown}; the menu printed ${url}`,
            expected: 'the chosen file, original and duplicate in one document',
            output: Buffer.from(html),
          };
        } finally {
          await ctx.rows(`DELETE FROM "PRINT_MAST" WHERE tenant_id=$1`);
        }
      },
    ),
    C(
      'print.labour-column-and-location-head',
      'T16',
      'output',
      'B356: SalesBillA4 prints Labour (@LbrAmt: LBR_PRC %, else LBR_RATE, else LBR_AMT) and Other Charg = OTH_AMT, SalesBillA4Gst Amount and LBR_AMT + OTH_AMT; B358: Report Hader = Location heads both with LOCT_MAST (@CoName), "For : " stays the company (@for)',
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, LINE_A);
        const vchNo = await saveNew(page);
        const [line] = await ctx.rows(
          `SELECT "LBR_PRC"::float prc,"LBR_RATE"::float rate,"LBR_AMT"::float lbr,"OTH_AMT"::float oth,"ITM_AMT"::float amt
             FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [co] = await ctx.rows(
          `SELECT c."CO_NAME" name,c."REP_ADD_TYPE" head,l."LC_NAME" shop FROM "CO_MAST" c
             JOIN "LOCT_MAST" l ON l.tenant_id=c.tenant_id AND l."CO_CODE"=c."CO_CODE" AND l."LC_CODE"='01'
            WHERE c.tenant_id=$1 AND c."CO_CODE"='01'`,
        );
        assert.notEqual(co.shop, co.name);
        const head = (value) =>
          ctx.rows(
            `UPDATE "CO_MAST" SET "REP_ADD_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' RETURNING 1`,
            value,
          );
        const paper = await page.context().newPage();
        const read = async (file) => {
          const query = `coBook=${BOOK}&file=${file}&format=html&copies=O`;
          const answer = await paper.goto(
            new URL(`/api/sales/${vchNo}/print?${query}`, page.url()).href,
          );
          assert.equal(answer.status(), 200);
          await ctx.shot(paper, file);
          const row = paper.locator('table.items tbody tr').first().locator('td');
          return {
            name: await paper.locator('.co-name').innerText(),
            signed: (await paper.locator('.sign .for').innerText()).trim(),
            caption: await paper.locator('table.items th').nth(7).innerText(),
            shown: [await row.nth(7).innerText(), await row.nth(8).innerText()],
          };
        };
        const labour = line.prc ? `${money(line.prc)}%` : money(line.rate || line.lbr);
        const other = (v) => (v ? money(v) : '-'); // Other Charg prints a dash for 0 (U416)
        const plain = { caption: 'Labour', shown: [labour, other(line.oth)] };
        const gst = { caption: 'Amount', shown: [money(line.amt), other(line.lbr + line.oth)] };
        const signed = `For : ${co.name}`;
        assert.deepEqual(await read('SalesBillA4'), { name: co.name, signed, ...plain });
        await head('L');
        try {
          assert.deepEqual(await read('SalesBillA4'), { name: co.shop, signed, ...plain });
          assert.deepEqual(await read('SalesBillA4Gst'), { name: co.shop, signed, ...gst });
        } finally {
          await head(co.head);
        }
        const output = Buffer.from(await paper.content());
        await paper.close();
        return {
          output,
          observation: `voucher ${vchNo}: Labour ${plain.shown.join(' / ')}, Amount ${gst.shown.join(' / ')}; head ${co.name}, then ${co.shop}`,
          expected: { plain, gst },
        };
      },
    ),
    C(
      'print.estimate-hz-and-vr',
      'T16',
      'output',
      'W9 (B356), TR_SALE.cs:13780-13817, :16288-16315: a type M book offers SalesBillA4, SalesBillHz and SalesBillVr; the chosen one prints its own columns: Hz Lbr Rate and Oth Amt, Vr Lbr Rate alone, both without HSN and, as the book has no tax, without a Tax row; G387: Vr Os Bal (system default) grouped in threes; G388: SalesBillA4 of a book without a series prints the number alone',
      async (ctx) => {
        const { page } = await ctx.session();
        const type = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' RETURNING btrim("MAIN_BOOK"::text) m`,
            value,
          );
        const series = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" b SET "BOOK_SR_NAME"=$2 FROM "BOOK_DATA" o
              WHERE b.row_id=o.row_id AND b.tenant_id=$1 AND b."CO_CODE"='01' AND b."CO_BOOK"='${BOOK}'
              RETURNING o."BOOK_SR_NAME" was`,
            value,
          );
        const [book] = await type('M');
        // G388: the estimate books of the installer have no series (BOOK_DATA 032 BOOK_SR_NAME NULL).
        const [kept] = await series(null);
        try {
          await ctx.rows(
            `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","BOOK_TYPE","PRINT_FILE","PRINT_SET_A")
             VALUES ($1,'01',$2,'M','SalesBillA4','Y'),($1,'01',$2,'M','SalesBillHz','N'),($1,'01',$2,'M','SalesBillVr','N')`,
            book.m,
          );
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, LINE_A);
          const vchNo = await saveNew(page);
          const [line] = await ctx.rows(
            `SELECT d."LBR_RATE"::float rate,d."OTH_AMT"::float oth,d."NET_AMT"::float net,s."TAX_AMT"::float tax,s."TOT_AMT"::float total
               FROM "SL_DETL" d JOIN "SL_DATA" s USING (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO")
              WHERE d.tenant_id=$1 AND d."CO_BOOK"='${BOOK}' AND d."VCH_NO"=$2`,
            vchNo,
          );
          const pages = [];
          const read = async (file) => {
            await page.getByLabel('Print file', { exact: true }).selectOption(file);
            const popup = await h.printFromMenu(page);
            const table = popup.locator('table.items');
            await table.waitFor();
            await ctx.shot(popup, file);
            const shown = {
              heads: (await table.locator('th').allInnerTexts()).slice(5),
              cells: (await table.locator('tbody tr').first().locator('td').allInnerTexts()).slice(
                6,
              ),
              totals: await popup.locator('.tot tr').allInnerTexts(),
              hsn: await popup.locator('.hsn').count(),
            };
            pages.push(await popup.content());
            await popup.close();
            return { ...shown, totals: shown.totals.map((row) => row.split('\t')).slice(1) };
          };
          const totals = [
            ['Total Amount :', money(line.total)],
            ['Bill Oustanding :', money(line.total)],
          ];
          assert.equal(line.tax, 0);
          const hz = await read('SalesBillHz');
          assert.deepEqual(hz, {
            heads: ['Rate', 'Lbr Rate', 'Oth Amt', 'Net Amount'],
            cells: [money(line.rate), money(line.oth), money(line.net)],
            ...{ totals, hsn: 0 },
          });
          const vr = await read('SalesBillVr');
          assert.deepEqual(vr, {
            heads: ['Rate', 'Lbr Rate', 'Net Amount'],
            cells: [money(line.rate), money(line.net)],
            ...{ totals, hsn: 0 },
          });
          await read('SalesBillA4');
          // G387: `@ClAmt` is a system-default field, grouped in threes as the View prints SalesRtnA4's Os Bal.
          const osBal = /<b>Os Bal :<\/b>\s*([^<]*)</.exec(pages[1])?.[1].trim();
          assert.match(osBal ?? '', /^-?\d{1,3}(,\d{3})+\.\d{2} (Dr|Cr)$/, `Vr Os Bal ${osBal}`);
          const invoiceNo = /Invoice No<\/td><td>([^<]*)</.exec(pages[2])?.[1];
          assert.equal(invoiceNo, vchNo, 'G388: the number alone, no leading dash');
          return {
            observation: `voucher ${vchNo}: Hz ${hz.cells.join(' / ')}; Vr ${vr.cells.join(' / ')}; Vr Os Bal ${osBal}; A4 Invoice No ${invoiceNo}`,
            expected: { totals },
            output: Buffer.from(pages.join('\n')),
          };
        } finally {
          await ctx.rows(`DELETE FROM "PRINT_MAST" WHERE tenant_id=$1`);
          await type('T');
          await series(kept?.was ?? null);
        }
      },
    ),
    C(
      'print.whatsapp-share',
      'T16',
      'output',
      'X03 (D6): TR_SALE_HM.cs:11612 builds "Dear : party Bill No = n Total :amt" and WappReport (:12006-12033) sends it to MsCountryId + party mobile when the mobile is longer than 5 characters; the web opens https://wa.me/<91 + 10 digits>?text=<message> in a new tab and is disabled, with a tooltip, for a party without a mobile',
      async (ctx) => {
        const setMobile = (mobile) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "AC_MOBILE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
            ctx.tenantId,
            mobile,
            PARTIES.local.code,
          );
        const company = (
          await ctx.owner.$queryRawUnsafe(
            `SELECT btrim("CO_NAME") n FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
            ctx.tenantId,
          )
        )[0]?.n;
        await setMobile('98250 12345');
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, LINE_A);
          const vchNo = await saveNew(page);
          await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
          const row = page.locator('table.grid tr', { hasText: vchNo }).first();
          await row.waitFor();
          const share = row.getByTestId('whatsapp-share');
          const href = await share.getAttribute('href');
          assert.equal(await share.getAttribute('target'), '_blank', 'opens a new tab');
          const url = new URL(href);
          assert.equal(url.origin + url.pathname, 'https://wa.me/919825012345', '10 digits get 91');
          assert.deepEqual(
            [...url.searchParams.keys()],
            ['text'],
            'only the message is in the link',
          );
          const text = url.searchParams.get('text');
          const total = (await row.locator('td').nth(3).innerText()).trim();
          assert.ok(text.includes(`Dear : ${PARTIES.local.name}`), text);
          assert.ok(text.includes(`No = ${vchNo}`), text);
          assert.ok(text.includes(`Total :${total}`), text);
          assert.ok(text.includes((await row.locator('td').nth(1).innerText()).trim()), 'date');
          assert.ok(company && text.includes(company), `company ${company}: ${text}`);
          await setMobile('');
          await Promise.all([
            page.waitForResponse((r) => r.url().includes('/vouchers/recent')),
            page.getByRole('button', { name: 'Refresh', exact: true }).click(),
          ]);
          const none = page
            .locator('table.grid tr', { hasText: vchNo })
            .first()
            .locator('button[data-testid="whatsapp-share"]');
          await none.waitFor();
          assert.equal(await none.isDisabled(), true, 'disabled without a mobile');
          assert.equal(await none.getAttribute('title'), 'The party has no mobile number');
          return {
            observation: `voucher ${vchNo}: ${href}`,
            expected: 'https://wa.me/919825012345?text=<message>',
            output: Buffer.from(`${href}\n${text}\n`),
          };
        } finally {
          await setMobile('');
        }
      },
    ),
  ];
}
