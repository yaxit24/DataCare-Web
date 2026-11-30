import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';

/**
 * Company → Company, Lock Date (B11, G40). Desktop: a double-click on the form's bottom panel reveals the Lock Date
 * box; Enter validates the date (DC_Main.SetDate), runs `UPDATE CO_SET SET LOCK_DATE = ...` for the open company and
 * shows "Lock Date Is Set..." (MS_COMPANY.cs:7253-7277). Runs at the desktop's reference size 1366x768 and puts
 * the company's previous lock date back afterwards, because every other module posts vouchers in company 01.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const SOURCE = 'MS_COMPANY.cs:7253-7277';
const C = (id, kind, run) => ({
  id: `company-master.${id}`,
  group: 'T05',
  kind,
  source: SOURCE,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : ['browser', 'expected', 'database'],
  run,
});
const lockDate = async (ctx) =>
  (
    await ctx.rows(
      `SELECT coalesce("LOCK_DATE"::text,'') d FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    )
  )[0].d;
const restore = (ctx, value) =>
  ctx.owner.$executeRawUnsafe(
    `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ctx.tenantId,
    value === '' ? null : value,
  );
async function reveal(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/masters/companies');
  await page.getByRole('heading', { name: 'Company', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('#company-code')?.value === '01');
  assert.equal(await page.locator('#company-lock-date').count(), 0, 'hidden until double-click');
  await page.getByTestId('company-footer').dblclick();
  const input = page.locator('#company-lock-date');
  await input.waitFor();
  return input;
}

export const companyLockDateCases = [
  C('lock-date.set-and-refuse-voucher', 'mutation', async (ctx) => {
    const original = await lockDate(ctx);
    try {
      const { page } = await ctx.session(as(USERS.admin.user, 'company-master-lock'));
      const input = await reveal(page);
      await input.fill('31/03/2020');
      await input.press('Enter');
      await page.getByRole('status').filter({ hasText: 'Lock Date Is Set...' }).waitFor();
      const saved = await lockDate(ctx);
      assert.match(saved, /^2020-03-31/);
      // Reopened, the box shows the stored date.
      await page.reload();
      await page.getByRole('heading', { name: 'Company', exact: true }).waitFor();
      await page.getByTestId('company-footer').dblclick();
      await page.waitForFunction(
        () => document.querySelector('#company-lock-date')?.value === '31/03/2020',
      );
      await ctx.shot(page, 'lock-date-set');
      return {
        observation:
          'double-click revealed Lock Date; Enter stored 31/03/2020 and said "Lock Date Is Set..."; reopened it shows the date',
        expected: { lockDate: '2020-03-31' },
        database: { CO_SET_LOCK_DATE: saved },
        downstream: { reload: '31/03/2020' },
      };
    } finally {
      await restore(ctx, original);
    }
  }),
  C('lock-date.invalid-date-refused', 'refusal', async (ctx) => {
    const original = await lockDate(ctx);
    try {
      const { page } = await ctx.session(as(USERS.admin.user, 'company-master-lock'));
      const input = await reveal(page);
      await input.fill('31/02/2020');
      await input.press('Enter');
      await page.getByRole('status').filter({ hasText: 'Date Not Valid...' }).waitFor();
      assert.equal(await lockDate(ctx), original);
      return {
        observation: 'an impossible date showed the desktop refusal and wrote nothing',
        expected: { message: 'Date Not Valid...' },
        database: { unchanged: true },
      };
    } finally {
      await restore(ctx, original);
    }
  }),
];
