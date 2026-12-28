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
  await page.getByRole('heading', { name: 'Company Master', exact: true }).waitFor();
  // U273: the form opens on a blank new company with the next code (MS_COMPANY.cs:5627-5628, CLEAR_DATA).
  await page.waitForFunction(() =>
    /^\d+$/.test(document.querySelector('#company-code')?.value ?? ''),
  );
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
      // The handler never moves the focus (MS_COMPANY.cs:7258-7268): the operator is still in the box.
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        'company-lock-date',
        'the focus stays in the Lock Date box after a date is set',
      );
      const saved = await lockDate(ctx);
      assert.match(saved, new RegExp(`^${voucherIso}`));
      // Reopened, the box shows the stored date.
      await page.reload();
      await page.getByRole('heading', { name: 'Company Master', exact: true }).waitFor();
      await page.waitForFunction(() =>
        /^\d+$/.test(document.querySelector('#company-code')?.value ?? ''),
      );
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
      const puts = [];
      page.on('request', (r) => {
        if (r.method() === 'PUT' && new URL(r.url()).pathname === '/api/company-identity/lock-date')
          puts.push(r.postData());
      });
      const active = () => page.evaluate(() => document.activeElement?.id);
      const selection = () =>
        page.evaluate(() => {
          const el = document.getElementById('company-lock-date');
          return [el.selectionStart, el.selectionEnd, el.value.length];
        });
      const refusals = [];
      // DC_Main.SetDate (DC_Main.cs:1561-1683): an impossible day is "Date Not Valid...", a month above 12 "Month Not
      // Valid..."; the OK-only message appears, the box is reset to the empty mask and selected, and nothing is saved
      // (RongDate stays true, MS_COMPANY.cs:7263). The date typed is a complete one, so only the checks decide.
      for (const [typed, message] of [
        ['32/01/2026', 'Date Not Valid...'],
        ['30/02/2026', 'Date Not Valid...'],
        ['31/04/2026', 'Date Not Valid...'],
        ['15/13/2026', 'Month Not Valid...'],
      ]) {
        await input.fill(typed);
        await page.waitForFunction(
          ([el, want]) => el?.value === want,
          [await input.elementHandle(), typed],
        );
        await input.press('Enter');
        await page.getByRole('alertdialog', { name: message, exact: true }).waitFor();
        assert.equal(
          await input.inputValue(),
          '__/__/____',
          `${typed}: the box shows the empty mask`,
        );
        await page.getByRole('button', { name: 'OK', exact: true }).press('Enter');
        // The message closes with the focus back in the box and its text selected, ready to be typed over.
        await page.getByRole('alertdialog').waitFor({ state: 'detached' });
        assert.equal(await active(), 'company-lock-date', `${typed}: the focus is in the box`);
        assert.deepEqual(await selection(), [0, 10, 10], `${typed}: the empty mask is selected`);
        refusals.push([typed, message]);
      }
      assert.deepEqual(puts, [], 'a refused date is never sent');
      assert.equal(await lockDate(ctx), original);
      // The operator retypes at once, with no click on the box: the keys land in it and the date is stored.
      await page.keyboard.type('15122026');
      assert.equal(await input.inputValue(), '15/12/2026');
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.request().method() === 'PUT' &&
            new URL(r.url()).pathname === '/api/company-identity/lock-date',
        ),
        page.keyboard.press('Enter'),
      ]);
      assert.equal(response.status(), 200, await response.text());
      assert.deepEqual(response.request().postDataJSON(), { lockDate: '2026-12-15' });
      await ctx.shot(page, 'lock-date-retyped');
      return {
        observation: `${refusals.map(([t, m]) => `${t} → ${m}`).join('; ')}: each showed the desktop text, reset the box to the empty mask, kept the focus in it and sent nothing; the date typed next went straight in and was stored`,
        expected: { refusals, stored: '2026-12-15', putsBeforeRetype: 0 },
        database: { unchangedUntilRetype: original },
      };
    } finally {
      await restore(ctx, original);
    }
  }),
  // The desktop updates CO_SET before the handler returns (MS_COMPANY.cs:7258-7268), so nothing can be typed while the
  // update runs. The web's update takes a round trip: the box must not accept an edit that the answer would then overwrite.
  C('lock-date.typing-while-saving', 'mutation', async (ctx) => {
    const original = await lockDate(ctx);
    const slow = async (on) => {
      if (on) {
        await ctx.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION e2e_lock_slow() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $f$
           BEGIN
             IF NEW.tenant_id = '${ctx.tenantId}' THEN PERFORM pg_sleep(2); END IF;
             RETURN NEW;
           END $f$`,
        );
        await ctx.owner.$executeRawUnsafe(
          `CREATE TRIGGER e2e_lock_slow BEFORE UPDATE ON "CO_SET" FOR EACH ROW EXECUTE FUNCTION e2e_lock_slow()`,
        );
      } else {
        await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS e2e_lock_slow ON "CO_SET"`);
        await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_lock_slow()`);
      }
    };
    const isLockPut = (r) =>
      r.method() === 'PUT' && new URL(r.url()).pathname === '/api/company-identity/lock-date';
    try {
      const { page } = await ctx.session(as(USERS.admin.user, 'company-master-lock'));
      const input = await reveal(page);
      const puts = [];
      page.on('request', (r) => {
        if (isLockPut(r)) puts.push(r.postDataJSON());
      });
      await slow(true);
      // The first date is entered; its save is held by the database for two seconds.
      await input.fill('15/12/2026');
      let answered = false;
      const first = page
        .waitForResponse((r) => isLockPut(r.request()))
        .then((r) => {
          answered = true;
          return r;
        });
      await input.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'company-lock-date');
      // The operator starts on another date at once: the box refuses the keys while the save is pending.
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('20012027');
      await page.keyboard.press('Backspace');
      assert.equal(answered, false, 'typed while the first save was still pending');
      const duringSave = await input.inputValue();
      assert.equal(duringSave, '15/12/2026', 'the box keeps the date being saved');
      const response = await first;
      assert.equal(response.status(), 200, await response.text());
      assert.deepEqual(puts, [{ lockDate: '2026-12-15' }], 'one save, for the first date');
      assert.equal(await input.inputValue(), '15/12/2026');
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        'company-lock-date',
        'the focus is still in the box when the save is done',
      );
      assert.match(await lockDate(ctx), /^2026-12-15/);
      await ctx.shot(page, 'lock-date-saved-while-typing');
      // Once the answer is in, the box takes the next date as usual.
      await slow(false);
      const second = await saveLockDate(page, input, '20/01/2027');
      assert.equal(second.status(), 200, await second.text());
      assert.deepEqual(puts, [{ lockDate: '2026-12-15' }, { lockDate: '2027-01-20' }]);
      assert.match(await lockDate(ctx), /^2027-01-20/);
      return {
        observation:
          'with the first save held for two seconds, typing a second date (select all, digits, Backspace) changed nothing: the box kept 15/12/2026, one PUT went out, the focus stayed in the box; after the answer the box took 20/01/2027 and it was stored',
        expected: { duringSave, puts },
        database: { firstSave: '2026-12-15', afterSecond: '2027-01-20' },
        downstream: { focus: 'company-lock-date' },
      };
    } finally {
      await slow(false);
      await restore(ctx, original);
    }
  }),
];
