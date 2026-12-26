import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/** Cases that are the same on several voucher forms: the number after Cancel, and a party without a GST type. */
const until = async (page, read, want, what) => {
  let got = await read();
  for (let i = 0; i < 80 && got !== want; i++) {
    await page.waitForTimeout(100);
    got = await read();
  }
  assert.equal(got, want, what);
};

/** Cancel is CLEAR_DATA, which writes MAX(VCH_NO) + 1 of the book: also when no voucher was open. */
export const cancelNumberCase = (C, { source, open, label = 'Voucher No', table, book }) =>
  C(
    'cancel.next-number-again',
    'T01',
    'read-only',
    `${source}: Cancel on a new voucher shows the book's next number again, over a number typed meanwhile too`,
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await open(page);
      const [{ n }] = await ctx.rows(
        `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        book,
      );
      const next = String(n).padStart(5, '0');
      const number = () => page.getByLabel(label, { exact: true }).first().inputValue();
      await until(page, number, next, 'on open');
      const cancel = async (what) => {
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.waitForLoadState('networkidle');
        await until(page, number, next, what);
      };
      await cancel('after Cancel');
      await fillVoucherNo(page, '09876', label);
      await cancel('after a typed number and Cancel');
      return { observation: `${next} on open and after both Cancels`, expected: { next } };
    },
  );

/** Only AC_GST_TYPE I is inter-state, a blank one is local (Ac_Tax.cs:92-128): the box, the split and the reopened voucher. */
export const blankGstTypeCase = (C, { source, create, reopen, table, book }) =>
  C(
    'tax.blank-gst-type-is-local',
    'T02',
    'mutation',
    `Ac_Tax.cs:92-128, ${source}: a party without a GST type is local: no IGST, half CGST and half SGST, the same on reopen`,
    async (ctx) => {
      const type = (value) =>
        ctx.owner.$executeRawUnsafe(
          `UPDATE "AC_MAST" SET "AC_GST_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
          ctx.tenantId,
          value,
          PARTIES.local.code,
        );
      await type(null);
      try {
        const { page } = await ctx.session();
        const box = () => page.getByLabel('Inter-state', { exact: true }).inputValue();
        const vchNo = await create(ctx, page);
        const [tax] = await ctx.rows(
          `SELECT "TAX_AMT"::float8 tax,"CGST_TAX"::float8 cgst,"SGST_TAX"::float8 sgst,"IGST_TAX"::float8 igst FROM "${table}"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          book,
          vchNo,
        );
        assert(tax.tax > 0, JSON.stringify(tax));
        assert.deepEqual(tax, { tax: tax.tax, cgst: tax.tax / 2, sgst: tax.tax / 2, igst: 0 });
        await reopen(page, vchNo);
        assert.match(await box(), /CGST\+SGST/);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(tax)}, "${await box()}" on reopen`,
          expected: { igst: 0, halves: true },
          database: { tax },
          downstream: { reopened: await box() },
        };
      } finally {
        await type(PARTIES.local.gstType);
      }
    },
  );
