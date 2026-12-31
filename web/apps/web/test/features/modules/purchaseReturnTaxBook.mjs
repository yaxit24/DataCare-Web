import assert from 'node:assert/strict';
import { hold } from './holdAnswers.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * B397 (Mac, 1 Jan 2027): `purchase-return.wp-t1.non-tax-book` now and then found tax on the non-tax book PRN. TR_KR_ISU
 * proposes TAX_MAST code 10 only from the form's own book, on a 'T' book (CLEAR_DATA, FormBookType,
 * TR_KR_ISU.cs:4396, :4505-4521); any other book keeps the tax row blank. The web proposed from a book a closure
 * remembered: the `[taxCodes]` effect of the render before a book change, and `newReturn` (the number keys' `fresh`)
 * finishing after the `/vouchers/neighbour` await with the book of the render the key was pressed in. These cases hold
 * one answer at a time, pick PRN while it is held where the screen lets it, and then let it go: the tax row must
 * follow the book on the screen, 0 on PRN and code 10 (3 %) back on PRT.
 */
const NT = 'PRN';
const HELD = {
  books: (url) => url.pathname === '/api/context/books',
  // Read twice: useTaxCodes and the page's own entry-helps read.
  'entry-helps': (url) => url.pathname === '/api/purchase-returns/entry-helps',
  settings: (url) => url.pathname === '/api/settings',
};

/** A non-tax PURC RETURN book (BOOK_TYPE NULL), a copy of `book`; the returned function removes it and its rows. */
async function nonTaxBook(ctx, book) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
       "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
     SELECT tenant_id,"CO_CODE","LC_CODE",'${NT}','Estimate Return','PRN',"MAIN_BOOK","BOOK_INOUT",'Y',
            "BOOK_TBL_NAME",NULL
       FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${book}'
        AND NOT EXISTS (SELECT 1 FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}')`,
    ctx.tenantId,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
     SELECT tenant_id,"CO_CODE","LC_CODE",'${NT}',"SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT"
       FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${book}'
        AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}')`,
    ctx.tenantId,
  );
  return async () => {
    for (const table of [
      'AC_DATA',
      'ROJ_MEL_DATA',
      'MAIN_STOCK',
      'PR_DETL',
      'PR_DATA',
      'TAX_DATA',
      'TEMP_BOOK_DATA',
      'BOOK_DETL',
      'BOOK_DATA',
    ])
      await ctx.owner.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}'`,
        ctx.tenantId,
      );
  };
}

const taxPct = (page) => page.getByLabel('Tax %', { exact: true }).inputValue();
const bookBox = (page) =>
  page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
/** Two frames and a pause, so a late proposal that was accepted would be on the screen. */
const settle = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.waitForTimeout(300);
};
/** Wait for the Tax % box to read `want`; the assertion names the value it found. */
async function taxIs(page, want, when) {
  let found = await taxPct(page);
  for (let i = 0; i < 30 && found !== want; i++) {
    await page.waitForTimeout(100);
    found = await taxPct(page);
  }
  assert.equal(found, want, `Tax % ${when}: expected ${want}, found ${found}`);
  return found;
}
/** The tax still reads `want` after the screen has settled: a late proposal would have landed by now. */
async function taxStays(page, want, when) {
  await settle(page);
  return taxIs(page, want, when);
}

export const purchaseReturnTaxBookCases = (C, setup) => {
  const S = () => setup();
  const heldCase = (name, group) =>
    C(
      `b397.non-tax-book-${name}-held`,
      group,
      'read-only',
      `B397: TR_KR_ISU proposes code 10 only on its own 'T' book (TR_KR_ISU.cs:4396, :4505-4521). With ${name} held, PRN chosen ${name === 'books' ? 'as soon as the book box takes a pick' : 'before the answer is let go'} keeps Tax % 0 after it lands; PRT then proposes 3 and PRN 0 again`,
      async (ctx) => {
        const { BOOK } = S();
        const drop = await nonTaxBook(ctx, BOOK);
        try {
          const { page } = await ctx.session();
          const held = await hold(page, HELD[name]);
          const seen = {};
          try {
            await page.goto('/txn/purchase-return');
            await held.asked;
            const book = bookBox(page);
            if (name === 'books') {
              // The book box offers no book until /context/books answers: nothing can be chosen before.
              assert.equal(await book.isDisabled(), true, 'the book box waits for its books');
              await held.release();
              await book.locator(`option[value="${NT}"]`).waitFor({ state: 'attached' });
              await book.selectOption(NT);
            } else {
              for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++)
                await page.waitForTimeout(100);
              assert.equal(await book.inputValue(), BOOK, `${BOOK} is the book on open`);
              await book.selectOption(NT);
              seen.whileHeld = await taxIs(page, '0', `on ${NT} while ${name} is held`);
              await held.release();
            }
            seen.afterRelease = await taxStays(page, '0', `on ${NT} after ${name} answered`);
            assert.equal(await book.inputValue(), NT, `${NT} stays the book on the screen`);
            await book.selectOption(BOOK);
            seen.taxBook = await taxIs(page, '3', `back on the tax book ${BOOK}`);
            await book.selectOption(NT);
            seen.nonTaxAgain = await taxStays(page, '0', `on ${NT} again`);
            seen.asked = held.count();
          } finally {
            await held.stop();
          }
          return {
            observation: `${name} held (${seen.asked} read(s)): Tax % on ${NT} ${seen.whileHeld ?? '-'} while held, ${seen.afterRelease} after; ${BOOK} ${seen.taxBook}; ${NT} again ${seen.nonTaxAgain}`,
            expected: { afterRelease: '0', taxBook: '3', nonTaxAgain: '0' },
            output: seen,
          };
        } finally {
          await drop();
        }
      },
    );

  return [
    heldCase('books', 'T05'),
    heldCase('entry-helps', 'T05'),
    heldCase('settings', 'T05'),
    C(
      'b397.non-tax-book-neighbour-held',
      'T05',
      'mutation',
      "B397: Up in Vch No steps to the next number (tVchNo_KeyDown, TR_KR_ISU.cs:5637-5756) and, at the book's next number, clears the form (CLEAR_DATA, :4502-4521), which proposes tax only on the form's own 'T' book. With /vouchers/neighbour held, PRN is chosen; the late clear must not bring PRT's 3 % to PRN. The save writes TAX_AMT 0 and no GST-register row (Purc_Rtn_GST, Ac_Tax.cs:229-246)",
      async (ctx) => {
        const { BOOK, LINE_W, EXPECT_W, openReturn, pickSupplier, fillLine, save } = S();
        const drop = await nonTaxBook(ctx, BOOK);
        try {
          const { page } = await ctx.session();
          const book = await openReturn(page);
          const onTaxBook = await taxIs(page, '3', `on ${BOOK} once the tax list is read`);
          const number = page.getByLabel('Voucher No', { exact: true });
          let next = '';
          for (let i = 0; i < 50 && !(next = await number.inputValue()); i++)
            await page.waitForTimeout(100);
          assert.ok(next, 'Voucher No shows the next number');
          // One below the next number: Up then reaches the next number, so the answer is "new" (list.ts neighbourVoucher).
          const below = String(Math.max(Number(next) - 1, 0)).padStart(5, '0');
          await fillVoucherNo(page, below);
          const held = await hold(page, (url) => url.pathname === '/api/vouchers/neighbour');
          let afterRelease;
          try {
            await number.press('ArrowUp');
            await held.asked;
            await book.selectOption(NT);
            await taxIs(page, '0', `on ${NT} while the neighbour answer is held`);
            await held.release();
            afterRelease = await taxStays(page, '0', `on ${NT} after the late clear`);
          } finally {
            await held.stop();
          }
          assert.equal(await book.inputValue(), NT, `${NT} stays the book on the screen`);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_W);
          const atSave = await taxIs(page, '0', 'at save');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "TAX_AMT"::float tax,"TAX_PRC"::float prc,"TOT_AMT"::float tot FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${NT}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const [register] = await ctx.rows(
            `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(
            [h, register.n],
            [{ tax: 0, prc: 0, tot: EXPECT_W.net }, 0],
            `saved ${JSON.stringify(h)}, TAX_DATA rows ${register.n}`,
          );
          return {
            observation: `${BOOK} proposed ${onTaxBook}; Up held, ${NT} chosen: Tax % ${afterRelease} after the late clear, ${atSave} at save; voucher ${vchNo} TAX_AMT ${h.tax}, total ${h.tot}, TAX_DATA rows ${register.n}`,
            expected: { taxBook: '3', proposedTax: '0', tax: 0, total: EXPECT_W.net, taxRows: 0 },
            database: { header: h, taxRows: register.n },
            downstream: { gstRegister: register.n },
          };
        } finally {
          await drop();
        }
      },
    ),
  ];
};
