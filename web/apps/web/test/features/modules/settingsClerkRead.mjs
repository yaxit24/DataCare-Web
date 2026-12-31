import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
<<<<<<< HEAD
import { mustSet } from './settingsEffects.mjs';

/**
 * B407: the fixture's clerk has no row of Utilities/Settings (catalogue.mjs gives Sales, Purchase, Sales Return and a
 * few more), the case of a user Lite's rights table cannot give that row. The desktop loads CO_SET for every user when
=======

/**
 * B407: the fixture's clerk has no row of Utilities/Settings (catalogue.mjs gives it Sales / Sales Invoice; a case
 * gives the clerk its own screen's right through `grant`), the case of a user Lite's rights table cannot give that row. The desktop loads CO_SET for every user when
>>>>>>> agent/w3-o12-new-user-rights
 * a company opens (`MS_OPNCOMP.cs:657-684`), so the clerk's screen must read the same settings as the administrator's:
 * `GET /settings` answers 200, the three settings set away from their blank defaults arrive as set, and the screen shows
 * no "could not be loaded" alert. Screen only: nothing is saved, and the settings are put back by SQL.
 */
const SET = [
  ['CO_SET_NEW', 'LBR_WITH_GHT', 'N'], // blank is Y
  ['CO_SET', 'EMP_CODE_MANDATORY', 'Y'], // blank is N
  ['CO_SET_NEW', 'SL_NWT_LOCK', 'Y'], // blank is N
];

const as = (user) => ({
  user,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

/** What one user's screen read: the status and the three values of `GET /settings`, the alert, and the figures. */
async function readOn(page, open, figures) {
<<<<<<< HEAD
=======
  // The page a session opens (the dashboard) reads the settings too: let its answers finish first, so the answer
  // caught below is the screen's own read after `open` navigates.
  await page.waitForLoadState('networkidle');
>>>>>>> agent/w3-o12-new-user-rights
  const answer = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'GET',
  );
  await open(page);
  const response = await answer;
<<<<<<< HEAD
  const body = await response.json().catch(() => ({}));
=======
  const body = await response.json();
>>>>>>> agent/w3-o12-new-user-rights
  const values = Object.fromEntries(
    SET.map(([table, key]) => [key, body.values?.[`${table}.${key}`] ?? null]),
  );
  return {
    status: response.status(),
    values,
    alert: await page.getByTestId('company-settings-error').count(),
    figures: figures ? await figures(page) : null,
  };
}

/** Open a screen by its address and wait for its heading (for screens whose module opener needs more than a page). */
export const openByHeading = (path, heading) => async (page) => {
  await page.goto(path);
  await page.getByRole('heading', { name: heading, exact: true }).waitFor();
};

/**
 * One case per screen. `open` opens the screen as its module does; `figures`, when given, types the same line and
 * returns what the screen worked out, which must equal the administrator's. `grant` ([main menu, sub menu]) gives the
 * clerk the screen's own right for the case, never Utilities/Settings.
 */
export function settingsClerkReadCase({ C, id, group, screen, open, figures, grant }) {
  return C(
    id,
    group,
    'read-only',
    `B407, MS_OPNCOMP.cs:657-684: a user without the Utilities/Settings row reads the settings on ${screen} as the administrator does (LBR_WITH_GHT, EMP_CODE_MANDATORY, SL_NWT_LOCK away from their defaults)`,
    async (ctx) => {
      const admin = (await ctx.session()).page;
      const before = {};
      for (const [table, key] of SET)
        before[key] =
          (
            await ctx.rows(
              `SELECT "${key}"::text v FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            )
          )[0]?.v ?? null;
      let granted = [];
      try {
<<<<<<< HEAD
        for (const [table, key, value] of SET) await mustSet(admin, `${table}.${key}`, value);
=======
        // Set by SQL as the owner role (the finally puts them back the same way): what is tested is the reading, not
        // the Settings page, which Lite has as Company / Settings without LBR_WITH_GHT.
        for (const [table, key, value] of SET)
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "${table}" SET "${key}"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
>>>>>>> agent/w3-o12-new-user-rights
        if (grant)
          granted = await ctx.rows(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,$3,$4,'Y','N','N','N') RETURNING row_id::text id`,
            USERS.clerk.user,
            ...grant,
          );
        const clerk = await readOn((await ctx.session(as(USERS.clerk.user))).page, open, figures);
        const boss = await readOn(admin, open, figures);
        const wanted = Object.fromEntries(SET.map(([, key, value]) => [key, value]));
        assert.equal(clerk.status, 200, 'the clerk reads GET /settings');
        assert.deepEqual(clerk.values, wanted, 'the clerk gets the three settings as set');
        assert.deepEqual(clerk.values, boss.values, 'the same values as the administrator');
        assert.equal(clerk.alert, 0, 'no "could not be loaded" alert for the clerk');
        assert.deepEqual(clerk.figures, boss.figures, 'the same figures as the administrator');
        return {
          observation: `clerk ${JSON.stringify(clerk)}; administrator ${JSON.stringify(boss)}`,
          expected: `200, ${JSON.stringify(wanted)}, no alert, figures equal`,
        };
      } finally {
        for (const { id: rowId } of granted)
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND row_id::text=$2`,
            ctx.tenantId,
            rowId,
          );
        for (const [table, key] of SET)
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "${table}" SET "${key}"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            before[key],
          );
      }
    },
  );
}
