import assert from 'node:assert/strict';

/**
 * Metal Rates (the generic master screen of RATE_MAST, /masters/rates), whose key holds a date (WP-P9). The list sends
 * VCH_DATE as a timestamp, so Update answered "Record not found" and Del said "Deleted" while the row stayed.
 */
const DAYS = ['2001-02-03', '2001-02-04'];
const SR = 97;

export const companyMetalRateCases = [
  {
    id: 'company-master.metal-rates.dated-row-edit-delete',
    group: 'T09',
    kind: 'mutation',
    source:
      'RATE_MAST key CO_CODE, LC_CODE, VCH_DATE, SR_NO (masters/configs.ts); the row the list shows is the row Update and Del act on',
    applicable: true,
    requiredEvidence: ['browser', 'expected', 'database'],
    run: async (ctx) => {
      const { page } = await ctx.session();
      const clean = () =>
        ctx.owner.$executeRawUnsafe(
          `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=${SR}`,
          ctx.tenantId,
        );
      const stored = () =>
        ctx.rows(
          `SELECT "VCH_DATE"::text d,"GR_RATE"::float8 rate FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=${SR} ORDER BY 1`,
        );
      const row = (day) =>
        page
          .locator('table.grid tbody tr')
          .filter({ hasText: `${day}T` })
          .filter({ has: page.getByRole('cell', { name: String(SR), exact: true }) });
      const onDialog = (dialog) => void dialog.accept();
      page.on('dialog', onDialog);
      try {
        await clean();
        for (const day of DAYS)
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
             VALUES ($1,'01','01',$2::date,${SR},'G22',6100)`,
            ctx.tenantId,
            day,
          );
        await page.goto('/masters/rates');
        await row(DAYS[0]).getByRole('button', { name: 'Edit', exact: true }).click();
        const form = page.locator('form.panel');
        const rate = form.locator('.field').filter({ hasText: 'Group Rate' }).locator('input');
        await rate.fill('6150');
        await form.getByRole('button', { name: /^Dates/ }).click();
        const date = await form.locator('input[type="date"]').first().inputValue();
        await form.getByRole('button', { name: 'Update', exact: true }).click();
        await page.getByText('Record updated', { exact: true }).waitFor();
        const updated = await stored();
        assert.equal(date, DAYS[0], 'the date box shows the day of the row');
        assert.deepEqual(updated, [
          { d: DAYS[0], rate: 6150 },
          { d: DAYS[1], rate: 6100 },
        ]);
        await row(DAYS[0]).getByRole('button', { name: 'Del', exact: true }).click();
        await page.getByText('Deleted', { exact: true }).waitFor();
        const left = await stored();
        assert.deepEqual(left, [{ d: DAYS[1], rate: 6100 }]);
        assert.equal(await row(DAYS[0]).count(), 0);
        return {
          observation: `date box ${date}; Update wrote ${JSON.stringify(updated)}; Del left ${JSON.stringify(left)}`,
          expected: 'only the listed row of that date is changed and removed',
          database: { updated, left },
        };
      } finally {
        page.off('dialog', onDialog);
        await clean();
      }
    },
  },
];
