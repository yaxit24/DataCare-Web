import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { mustSet } from './settingsEffects.mjs';

/**
 * B407: the fixture's clerk has no row of Utilities/Settings (catalogue.mjs gives Sales, Purchase, Sales Return and a
 * few more), the case of a user Lite's rights table cannot give that row. The desktop loads CO_SET for every user when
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
  const answer = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'GET',
  );
  await open(page);
  const response = await answer;
  const body = await response.json().catch(() => ({}));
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

/**
 * One case per screen. `open` opens the screen as its module does; `figures`, when given, types the same line and
 * returns what the screen worked out, which must equal the administrator's.
 */
export function settingsClerkReadCase({ C, id, group, screen, open, figures }) {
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
      for (const [table, key, value] of SET) await mustSet(admin, `${table}.${key}`, value);
      try {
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
