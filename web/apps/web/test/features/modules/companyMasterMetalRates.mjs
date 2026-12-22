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
    requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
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
      const write = async (method, button) => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === method && new URL(r.url()).pathname === '/api/masters/rates',
          ),
          button.click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
      };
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
        await write('PUT', form.getByRole('button', { name: 'Update', exact: true }));
        await form.waitFor({ state: 'detached' });
        const updated = await stored();
        assert.equal(date, DAYS[0], 'the date box shows the day of the row');
        assert.deepEqual(updated, [
          { d: DAYS[0], rate: 6150 },
          { d: DAYS[1], rate: 6100 },
        ]);
        await write('DELETE', row(DAYS[0]).getByRole('button', { name: 'Del', exact: true }));
        await row(DAYS[0]).waitFor({ state: 'detached' });
        const left = await stored();
        assert.deepEqual(left, [{ d: DAYS[1], rate: 6100 }]);
        const listed = { deleted: await row(DAYS[0]).count(), other: await row(DAYS[1]).count() };
        assert.deepEqual(listed, { deleted: 0, other: 1 });
        return {
          observation: `date box ${date}; Update wrote ${JSON.stringify(updated)}; Del left ${JSON.stringify(left)}`,
          expected: 'only the listed row of that date is changed and removed',
          database: { updated, left },
          downstream: { listed },
        };
      } finally {
        await clean();
      }
    },
  },
];
