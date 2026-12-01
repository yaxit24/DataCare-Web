import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { salesScreen as S } from './salesInvoice.mjs';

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
const salesCount = async (ctx) =>
  (await ctx.rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01'`))[0]
    .n;
async function reveal(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/masters/companies');
  await page.getByRole('heading', { name: 'Company', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('#company-code')?.value === '01');
  const input = page.locator('#company-lock-date');
  assert.equal(await input.count(), 0, 'hidden until double-click');
  // The double-click shows the box and loads the stored date (GET /company-identity/01) into it. Wait for that
  // response before typing: a late answer would otherwise overwrite the typed text. A double-click that lands before
  // the page has finished loading is lost, so it is repeated until the box shows.
  for (let attempt = 0; attempt < 10 && !(await input.count()); attempt += 1) {
    const loaded = page
      .waitForResponse(
        (r) =>
          r.request().method() === 'GET' &&
          new URL(r.url()).pathname === '/api/company-identity/01',
        { timeout: 3000 },
      )
      .catch(() => null);
    await page.getByTestId('company-footer').dblclick();
    if (await loaded) await input.waitFor({ timeout: 3000 }).catch(() => {});
  }
  await input.waitFor({ timeout: 5000 });
  // Let the stored-date answer render into the box before anything is typed.
  await page.waitForTimeout(200);
  return input;
}
/** dd/MM/yyyy as YYYY-MM-DD; the test's own conversion, so a wrong box value fails here and not on the server. */
const isoOfDisplay = (text) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  assert.ok(match, `not a complete dd/MM/yyyy date: "${text}"`);
  return `${match[3]}-${match[2]}-${match[1]}`;
};
const saveLockDate = async (page, input, text) => {
  await input.fill(text);
  // The box must hold exactly what was typed when Enter is pressed.
  await page.waitForFunction(
    ([el, want]) => el?.value === want,
    [await input.elementHandle(), text],
  );
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        new URL(r.url()).pathname === '/api/company-identity/lock-date',
    ),
    input.press('Enter'),
  ]);
  return response;
};

export const companyLockDateCases = [
  C('lock-date.set-and-refuse-voucher', 'mutation', async (ctx) => {
    const original = await lockDate(ctx);
    try {
      const { page } = await ctx.session(as(USERS.admin.user, 'company-master-lock'));
      await page.setViewportSize({ width: 1366, height: 768 });
      // The voucher date the Sales screen proposes, read from the shell's typed Date box (dd/MM/yyyy, WP-A2).
      await S.openSales(page);
      const dateBox = page.getByLabel('Date', { exact: true }).first();
      // The screen fills its date after it loads; wait for a complete dd/MM/yyyy value, never the mask.
      await page.waitForFunction(
        (el) => /^\d{2}\/\d{2}\/\d{4}$/.test(el?.value ?? ''),
        await dateBox.elementHandle(),
        { timeout: 15_000 },
      );
      const voucherDate = await dateBox.inputValue();
      const voucherIso = isoOfDisplay(voucherDate);

      const input = await reveal(page);
      const response = await saveLockDate(page, input, voucherDate);
      assert.deepEqual(response.request().postDataJSON(), { lockDate: voucherIso });
      assert.equal(response.status(), 200, await response.text());
      assert.deepEqual(await response.json(), {
        lockDate: voucherIso,
        message: 'Lock Date Is Set...',
      });
      await page.getByRole('status').filter({ hasText: 'Lock Date Is Set...' }).waitFor();
      const saved = await lockDate(ctx);
      assert.match(saved, new RegExp(`^${voucherIso}`));
      // Reopened, the box shows the stored date.
      await page.reload();
      await page.getByRole('heading', { name: 'Company', exact: true }).waitFor();
      await page.waitForFunction(() => document.querySelector('#company-code')?.value === '01');
      const reopened = await reveal(page);
      await page.waitForFunction(
        ([el, want]) => el?.value === want,
        [await reopened.elementHandle(), voucherDate],
      );
      await ctx.shot(page, 'lock-date-set');

      // The period lock is live: a sale on the lock date is refused with the desktop text and writes nothing
      // (posting.assertPeriodOpen, TR_SALE.cs:15066). Save is the bottom action bar's Alt+S (U04).
      const before = await salesCount(ctx);
      await S.openSales(page);
      await S.pickParty(page, PARTIES.local.code);
      await S.fillLine(page, 0, S.LINE_A);
      const [refused] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
        ),
        page.keyboard.press('Alt+s'),
      ]);
      assert.ok(refused.status() >= 400 && refused.status() < 500, String(refused.status()));
      const text = `You Cant Save and Delete This Voucher Becouse Lock Date is = ${voucherDate} ....`;
      await page.getByText(text, { exact: false }).first().waitFor();
      assert.equal(await salesCount(ctx), before);
      await ctx.shot(page, 'sale-refused');
      return {
        observation: `double-click revealed Lock Date; Enter stored ${voucherDate} ("Lock Date Is Set..."); reopened it shows the date; a sale dated ${voucherDate} was refused with the lock text`,
        expected: { lockDate: voucherIso, refusal: text },
        database: { CO_SET_LOCK_DATE: saved, salesBefore: before, salesAfter: before },
        downstream: { reload: voucherDate, saleStatus: refused.status() },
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
      const response = await saveLockDate(page, input, '31/02/2020');
      // The box converts nothing itself: an impossible date reaches the server, which refuses it (DC_Main.SetDate).
      assert.deepEqual(response.request().postDataJSON(), { lockDate: '2020-02-31' });
      assert.equal(response.status(), 400);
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
