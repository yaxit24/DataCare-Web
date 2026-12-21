import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * WP-S5 browser cases of the Purchase Invoice screen, at the desktop reference size 1366x768.
 * - B38: Voucher No holds the book's next number as its value, on open and right after a save (CLEAR_DATA writes tVchNo,
 *   the Sales Invoice rule).
 * - U14: F1 in Narration lists the book's earlier narrations and picks one (tVchDesc_KeyDown, TR_PURC.cs:14845-14870).
 * - Rate Unfixed: chkRateUnFix is Visible = false in the designer and shown only for a UAE company
 *   (TR_PURC_HM.cs:3703, :6941-6944).
 * `C` is the module's case builder and `s` its purchaseInvoiceSetup.
 */
export function purchaseLeftoverCases(C, s) {
  const { BOOK, LINE_G, openPurchase, pickSupplier, fillLine, save } = s;
  const nextNo = async (ctx) =>
    String(
      (
        await ctx.rows(
          `SELECT coalesce(max("VCH_NO"::int),0)::int top FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
        )
      )[0].top + 1,
    ).padStart(5, '0');
  return [
    C(
      'b38.next-voucher-number',
      'T01',
      'mutation',
      'B38: CLEAR_DATA writes the book next number into tVchNo as its value (the Sales Invoice rule, TR_SALE.cs:14197-14208): Voucher No holds it on open and right after a save, not a grey hint',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await nextNo(ctx);
        await openPurchase(page);
        const box = page.getByLabel('Voucher No', { exact: true });
        for (let i = 0; i < 60 && (await box.inputValue()) !== before; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), before, 'Voucher No holds the next number on open');
        assert.equal(await box.getAttribute('placeholder'), null, 'a value, not a grey hint');
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(saved, before, 'the save took the number the box showed');
        const after = await nextNo(ctx);
        assert.notEqual(after, before);
        for (let i = 0; i < 60 && (await box.inputValue()) !== after; i++)
          await page.waitForTimeout(100);
        assert.equal(
          await box.inputValue(),
          after,
          'Voucher No holds the next number after the save',
        );
        await ctx.shot(page, 'b38-next-number');
        return {
          observation: `Voucher No showed ${before}, the save took it, then it showed ${after}`,
          expected: 'the next number as the box value on open and after the save',
          database: { saved: before },
          downstream: { next: after },
        };
      },
    ),
    C(
      'u14.narration-f1-list',
      'T04',
      'mutation',
      'U14: F1 in Narration opens the list of narrations already used in the book and a pick fills the box (tVchDesc_KeyDown, TR_PURC.cs:14845-14870); the pick is saved to PR_DATA.VCH_DESC',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // The narration is put on the book's first voucher in the database, which re-posts nothing, so its day-book
        // rows (Purc_Rojmel copies VCH_DESC into IT_DESC, Ac_Rojmel.cs:115-177) no longer match it; Data Refresh's
        // Account check, later in the same company, then lists that voucher. The case puts the narration back.
        const [seeded] = await ctx.rows(
          `SELECT "VCH_NO"::text v,"VCH_DESC"::text d FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" LIMIT 1`,
        );
        const setNarration = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "PR_DATA" SET "VCH_DESC"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3`,
            ctx.tenantId,
            value,
            seeded.v,
          );
        await setNarration('U14 PURCHASE NARRATION');
        try {
          await openPurchase(page);
          const narration = page.getByLabel('Narration', { exact: true });
          await narration.focus();
          await narration.press('F1');
          const help = page.getByRole('dialog', { name: 'Narration help', exact: true });
          await help.getByRole('button', { name: 'U14 PURCHASE NARRATION', exact: true }).click();
          assert.equal(await narration.inputValue(), 'U14 PURCHASE NARRATION');
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "VCH_DESC"::text descr FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(h, { descr: 'U14 PURCHASE NARRATION' });
          return {
            observation: `F1 listed the book's narrations; the pick was saved on voucher ${vchNo}`,
            expected: { narration: 'U14 PURCHASE NARRATION' },
            database: { header: h },
            downstream: { voucher: vchNo },
          };
        } finally {
          await setNarration(seeded.d);
        }
      },
    ),
    C(
      'rate-unfixed.uae-only',
      'T01',
      'mutation',
      'TR_PURC_HM.cs:3703 chkRateUnFix.Visible = false, :6941-6944 shown only where MCo_SName is UAE: the Rate Unfixed box is not on the screen of a non-UAE company and appears for a UAE one',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const [prior] = await ctx.rows(
          `SELECT "CO_SNAME"::text s FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const set = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_MAST" SET "CO_SNAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
        const shown = async () => {
          await openPurchase(page);
          await page.getByLabel('Voucher No', { exact: true }).waitFor();
          await page.waitForTimeout(500);
          return page.getByText('Rate Unfixed', { exact: true }).count();
        };
        try {
          await set('IND');
          const hidden = await shown();
          await set('UAE');
          const visible = await shown();
          assert.deepEqual({ hidden, visible }, { hidden: 0, visible: 1 });
          await ctx.shot(page, 'rate-unfixed-uae');
          return {
            observation: `Rate Unfixed boxes: ${hidden} for a non-UAE company, ${visible} for a UAE one`,
            expected: { hidden: 0, visible: 1 },
            database: { companyShortName: prior?.s ?? null },
            downstream: { restored: true },
          };
        } finally {
          await set(prior?.s ?? null);
        }
      },
    ),
  ];
}
