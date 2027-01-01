import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { closePrintMenu } from './printMenu.mjs';

/**
 * The exchange whose last rupees the shop lets off, through the screen (G370, G371, #744; asked for by the Mac, 1 Jan 2027):
 * 10 g taken back at 6,000 = 60,000, a new piece of 10 g at 6,010 = 60,100, so the customer owes 100 (Received,
 * TR_SALE_RTN.cs:16387-16391, no tax on this side). They pay 50 and 50 is kasar. SaleReturn_Ledr posts the kasar as the
 * pair 26 party Cr / 27 book slot 4 Dr (Ac_Ledr.cs:1377-1379), so the party owes nothing.
 */
const BACK = { item: ITEMS.gold.code, pcs: '1', gross: '10', net: '10', rate: '6000' };
const GIVEN = { item: ITEMS.gold.code, pcs: '1', gross: '10', rate: '6010' };
/**
 * What the print says of it: SalesRtnA4 has a Paid and a Received column and prints KASAR_AMT in both (SalesRtnA4.xml);
 * SalesRtnA4Gst, the credit note of a T book, prints the return's own columns (RTN_*), 0 when the customer pays (G114).
 */
const BOOKS = [
  [
    'SRT',
    'sales-return-book',
    [
      'Total Amount : 60000.00 60100.00',
      'Cash Amount : 0.00 50.00',
      'Kasar Amount : 50.00 50.00',
      'Bill Oustanding : 0.00 0.00',
    ],
  ],
  [
    '346',
    'credit-note-book',
    [
      'Net Amount : 60000.00',
      'Total Amount : 0.00',
      'Cash Amount : 0.00',
      'Kasar Amount : 0.00',
      'Bill Outstanding : 0.00',
      // G395: the seller's head of SalesRtnA4Gst (CO_ADD1 :634, @CoAdd2 :646, @CoCity :658, @GstNo :710, CO_STATE :1200).
      'MOCK JEWELLERS',
      '12 MOCK ARCADE',
      'MAIN ROAD , NEAR TOWER',
      'MOCKPUR Mo : 9000000001 Ph : 0790000001',
      'GSTIN : 24AAAAA0000A1Z5',
      'State : Gujarat',
    ],
  ],
];
/** The test shop has the Credit Note book switched off (fixtures/catalogue.mjs); the case needs it in use. */
const useCreditNote = (ctx, on) =>
  ctx.owner.$executeRawUnsafe(
    `UPDATE "BOOK_DATA" SET "CUR_USE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='346'`,
    ctx.tenantId,
    on ? 'Y' : 'N',
  );

/** One note typed through the screen on 346, which fills the tax by itself (code 10, TR_SALE_RTN.cs:10017-10031). */
const NOTES = {
  // 24,000 back: the shop pays, 3% of it is 720.
  plain: { back: { ...BACK, gross: '4', net: '4' } },
  // 60,000 back, 60,100 given: the customer pays 100, no tax; the GST register still gets the return's value with tax 0.
  'customer-pays': { back: BACK, given: GIVEN },
  // 60,000 back, 24,000 given: the shop pays 36,000, 3% of it is 1,080.
  'shop-pays': { back: BACK, given: { ...GIVEN, gross: '4', rate: '6000' } },
};
const NOTE_TAX = {
  plain: { head: [0, 24000, 720, 24720], register: [24000, 360, 24720] },
  'customer-pays': { head: [60100, 60000, 0, 0], register: [60000, 0, 0] },
  'shop-pays': { head: [24000, 60000, 1080, 37080], register: [60000, 540, 37080] },
};

/**
 * G395: a company master with the seller's head filled in (the test shop's has only its name), mock values, put back after
 * the case. SalesRtnA4Gst prints it from CO_MAST (SalesRtnA4Gst.xml:622-710, 1200).
 */
const COMPANY_HEAD = {
  CO_NAME: 'MOCK JEWELLERS',
  CO_ADD1: '12 MOCK ARCADE',
  CO_ADD2: 'MAIN ROAD',
  CO_ADD3: 'NEAR TOWER',
  CO_CITY: 'MOCKPUR',
  CO_MOBILE: '9000000001',
  CO_PHONE: '0790000001',
  CO_GST_NO: '24AAAAA0000A1Z5',
  CO_STATE: 'Gujarat',
};
const withCompanyHead = (run) => async (ctx) => {
  const columns = Object.keys(COMPANY_HEAD);
  const where = `tenant_id=$1 AND "CO_CODE"='01'`;
  const [before] = await ctx.owner.$queryRawUnsafe(
    `SELECT ${columns.map((c) => `"${c}"`).join(',')} FROM "CO_MAST" WHERE ${where}`,
    ctx.tenantId,
  );
  const put = (values) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET ${columns.map((c, i) => `"${c}"=$${i + 2}`).join(',')} WHERE ${where}`,
      ctx.tenantId,
      ...columns.map((c) => values[c] ?? null),
    );
  await put(COMPANY_HEAD);
  try {
    return await run(ctx);
  } finally {
    await put(before);
  }
};

const withBook = (book, run) => async (ctx) => {
  if (book !== '346') return run(ctx);
  await useCreditNote(ctx, true);
  try {
    return await run(ctx);
  } finally {
    await useCreditNote(ctx, false);
  }
};

/** G395: the kasar case of the Credit Note prints with the company head filled in. */
const kasarBook = (book, run) => withBook(book, book === '346' ? withCompanyHead(run) : run);

const noteTaxCase = ({ C, ...s }) =>
  C(
    'tax.credit-note-book-typed',
    'T02',
    'mutation',
    'TR_SALE_RTN.cs:16256 BILL_TOTAL: the tax is on what the shop pays, returned less given, and blank when the customer pays; Ac_Tax.cs:191-195 writes the register for RTN_NET_AMT <> 0. Typed on 346: a plain return, an exchange the customer pays, an exchange the shop pays',
    withBook('346', async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const today = businessToday();
      const gst = async (section) => {
        const answer = await page.request.get(
          `/api/reports/gst-report?view=gstr1&section=${section}&fromDate=${today}&toDate=${today}`,
        );
        assert.equal(answer.status(), 200, await answer.text());
        return (await answer.json()).rows;
      };
      const goods = async () =>
        (await gst('HSN')).reduce((total, row) => total + Number(row.taxableValue), 0);
      const seen = {};
      for (const [name, note] of Object.entries(NOTES)) {
        const hsn = await goods();
        const book = await s.openReturn(page);
        await book.selectOption('346');
        await s.pickParty(page, PARTIES.local.code);
        if (note.given) await s.fillGiven(page, 0, note.given);
        await s.fillLine(page, 0, note.back);
        await page.waitForTimeout(300);
        await ctx.shot(page, `credit-note-${name}-1366`);
        const response = await s.saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "NET_AMT"::float given,"RTN_NET_AMT"::float back,"TAX_AMT"::float tax,"RTN_TOT_AMT"::float total
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='346' AND "VCH_NO"=$2`,
          vchNo,
        );
        const register = await ctx.rows(
          `SELECT btrim("TAX_TYPE") t,"NET_AMT"::float net,"TAX_AMT"::float tax,"TOT_AMT"::float total
             FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='346' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        seen[name] = {
          head: [h.given, h.back, h.tax, h.total],
          register: register.map((r) => [r.t, r.net, r.tax, r.total]),
          gstr1: (await gst('CDNUR'))
            .filter((row) => row.refundVoucherNo.endsWith(`-${vchNo}`))
            .map((row) => [Number(row.taxableValue), Number(row.noteValue)]),
          hsn: (await goods()) - hsn,
        };
      }
      const expected = Object.fromEntries(
        Object.entries(NOTE_TAX).map(([name, { head, register }]) => [
          name,
          {
            head,
            register: ['SGST', 'CGST'].map((type) => [type, ...register]),
            gstr1: [[register[0], register[2]]],
            hsn: -register[0],
          },
        ]),
      );
      assert.deepEqual(seen, expected);
      return {
        observation: JSON.stringify(seen),
        expected,
        database: seen,
        downstream: Object.fromEntries(
          Object.entries(seen).map(([name, { gstr1, hsn }]) => [name, { gstr1, hsn }]),
        ),
      };
    }),
  );

/** U502 (WEB-CHANGE, the Mac, 1 Jan 2027): the clerk reads that a new piece on a tax book carries no GST of its own. */
const NEW_PIECE_NOTE =
  'No GST is charged on the new piece here. For a GST bill, save the return and make a new Sale.';
const newPieceNoteCase = ({ C, ...s }) =>
  C(
    'exchange.new-piece-gst-note',
    'T01',
    'read-only',
    'U502: on the Credit Note (a T book) the note shows once a new piece stands in the exchange and goes with it; never on SRT. It moves no cursor and no box, and is in view with the tax box at 1366x768',
    withBook('346', async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const note = page.getByTestId('sale-return-new-piece-gst');
      const book = await s.openReturn(page);
      await s.fillGiven(page, 0, GIVEN);
      const settlement = page.getByTestId('sale-return-settlement');
      await settlement.getByTestId('received-Net Amt').getByText('60,100.00').waitFor();
      const seen = { salesReturn: await note.count() };

      await book.selectOption('346');
      await note.waitFor();
      seen.creditNote = (await note.innerText()).trim();
      await s.pickParty(page, PARTIES.local.code);
      await s.fillLine(page, 0, BACK);

      const weight = page.getByLabel('GrWt given row 1', { exact: true });
      const tax = page.getByRole('combobox', { name: 'Tax', exact: true });
      const place = async () => {
        const { x, y, width, height } = await tax.boundingBox();
        return [x, y, width, height].map(Math.round);
      };
      await tax.scrollIntoViewIfNeeded();
      const withNote = await place();
      await ctx.shot(page, 'new-piece-gst-note-1366');
      seen.inView = await note.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          r.left >= 0 &&
          r.right <= innerWidth &&
          // Two lines at most: not a narrow column between the boxes.
          r.height <= 2 * parseFloat(getComputedStyle(el).fontSize) * 1.7 &&
          el.scrollWidth <= el.clientWidth
        );
      });
      const code = page
        .getByTestId('sale-return-issued')
        .getByLabel(/^ItCode/)
        .first();
      await code.fill('');
      await weight.fill('');
      await note.waitFor({ state: 'detached' });
      seen.cursorStays = await weight.evaluate((el) => el === document.activeElement);
      await tax.scrollIntoViewIfNeeded();
      seen.boxesStay = JSON.stringify(await place()) === JSON.stringify(withNote);
      const expected = {
        salesReturn: 0,
        creditNote: NEW_PIECE_NOTE,
        inView: true,
        cursorStays: true,
        boxesStay: true,
      };
      assert.deepEqual(seen, expected);
      return { observation: JSON.stringify(seen), expected };
    }),
  );

export const salesReturnKasarCases = ({ C, ...s }) => [
  noteTaxCase({ C, ...s }),
  newPieceNoteCase({ C, ...s }),
  ...BOOKS.map(([book, name, printLines]) =>
    C(
      `exchange.kasar-let-off-${name}`,
      'T07',
      'mutation',
      `G370, G371: Ac_Ledr.cs:1377-1379 the kasar of an exchange is the pair 26 party Cr / 27 slot 4 Dr. Book ${book}: 60,000 back, 60,100 given, cash 50, kasar 50; changed to 60 and 40; deleted. At 1366x768`,
      kasarBook(book, async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const openBook = async () => {
          const box = await s.openReturn(page);
          if (book !== 'SRT') await box.selectOption(book);
          assert.equal(await box.inputValue(), book);
        };
        const rows = (sql, vchNo) => ctx.rows(sql, book, vchNo);
        const look = async (vchNo) => {
          const legs = await rows(
            `SELECT right(btrim("LEDR_KEY"),2) k,btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          const net = (list) => Math.round(list.reduce((t, l) => t + l.dr - l.cr, 0) * 100) / 100;
          const [head] = await rows(
            `SELECT "NET_AMT"::float given,"RTN_NET_AMT"::float back,"CASH_AMT"::float cash,"KASAR_AMT"::float kasar,
                    "BILL_OS"::float os,"TAX_AMT"::float tax
               FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            vchNo,
          );
          return {
            head,
            party: net(legs.filter((l) => l.ac === PARTIES.local.code)),
            voucher: net(legs),
            kasar: legs.filter((l) => l.ac === 'KASAR').map((l) => [l.k, l.dr, l.cr]),
          };
        };
        const settled = (cash, kasar) => ({
          head: { given: 60100, back: 60000, cash, kasar, os: 0, tax: 0 },
          party: 0,
          voucher: 0,
          kasar: [['27', kasar, 0]],
        });

        await openBook();
        await s.pickParty(page, PARTIES.local.code);
        await s.fillGiven(page, 0, GIVEN);
        await s.fillLine(page, 0, BACK);
        const settlement = page.getByTestId('sale-return-settlement');
        await settlement.getByTestId('received-Net Amt').getByText('100.00').waitFor();
        await s.field(page, 'Cash Amt').fill('50');
        await s.field(page, 'Kasar Amt').fill('50');
        await ctx.shot(page, `exchange-kasar-${book}-1366`);
        const response = await s.saveReturn(page, { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          menu.getByRole('button', { name: 'View', exact: true }).click(),
        ]);
        const printed = await popup.waitForResponse(
          (r) => new RegExp(`/api/sales-returns/0*${Number(vchNo)}/print\\?`).test(r.url()),
          { timeout: 15_000 },
        );
        assert.equal(printed.status(), 200);
        const print = (await printed.text())
          .replace(/<style[\s\S]*?<\/style>/g, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ');
        await popup.setViewportSize({ width: 1366, height: 768 });
        await ctx.shot(popup, `exchange-kasar-print-${book}-1366`);
        // The page as an A4 sheet prints it: 794 px is 210 mm at 96 dpi.
        await popup.setViewportSize({ width: 794, height: 1123 });
        await ctx.shot(popup, `exchange-kasar-print-${book}-a4-794`);
        await popup.close();
        await closePrintMenu(page);
        for (const line of printLines) assert.ok(print.includes(line), `${line} in ${print}`);
        const first = await look(vchNo);
        assert.deepEqual(first, settled(50, 50));

        await openBook();
        await s.openSaved(page, vchNo);
        assert.equal(Number(await s.field(page, 'Cash Amt').inputValue()), 50);
        assert.equal(Number(await s.field(page, 'Kasar Amt').inputValue()), 50);
        await s.field(page, 'Cash Amt').fill('60');
        await s.field(page, 'Kasar Amt').fill('40');
        const [put] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === `/api/sales-returns/${vchNo}` &&
              r.request().method() === 'PUT',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        assert.equal(put.status(), 200, await put.text());
        await closePrintMenu(page, put);
        const changed = await look(vchNo);
        assert.deepEqual(changed, settled(60, 40));

        await openBook();
        await s.openSaved(page, vchNo);
        // U491: the Book of a loaded return is locked, and Cancel frees it.
        const bookBox = page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .first();
        assert.equal(await bookBox.isDisabled(), true, 'the Book of a loaded return');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.waitForFunction((el) => !el.disabled, await bookBox.elementHandle());
        await s.openSaved(page, vchNo);
        // The harness accepts "Are You Sure To Delete This Voucher now?" and "Delete Success.".
        const [gone] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales-returns\//.test(r.url()),
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(gone.status(), 200, await gone.text());
        const [left] = await rows(
          `SELECT (SELECT count(*)::int FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) bills,
                  (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) ledger,
                  (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) daybook,
                  (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) stock`,
          vchNo,
        );
        assert.deepEqual(left, { bills: 0, ledger: 0, daybook: 0, stock: 0 });
        return {
          observation: `book ${book}, voucher ${vchNo}: party nil with cash 50 + kasar 50, and with 60 + 40; deleted without a rest`,
          expected: { first: settled(50, 50), changed: settled(60, 40), afterDelete: 0 },
          database: { first, changed },
          downstream: { party: changed.party, left },
        };
      }),
    ),
  ),
];
