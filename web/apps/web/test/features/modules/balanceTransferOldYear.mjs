import { closePrintMenu } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import { postPayment } from './balanceTransferNextYear.mjs';
import {
  as,
  C,
  COMPLETE,
  PARTY,
  dropParty,
  exec,
  openScreen,
  runDataset,
  seedParty,
  withNextYears,
} from './balanceTransferShared.mjs';

/**
 * C14: what the operator is told when a carry would lose a balance (B324) or no longer agrees with the closed year
 * (B326). The desktop says neither (BtmSchm.cs:2695-2731); desktop-adaptations.md "Year change".
 */
const ORPHAN = 'E2ENOAC';
const opening = (ctx, year) =>
  ctx.rows(
    `SELECT "OP_AMT"::float8 amt, "OP_SIGN" sg FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "CO_YEAR"=$3`,
    PARTY.code,
    year,
  );
/** Removes the payments the case saved in the closed year, found by the party's own ledger legs. */
const dropPayments = async (ctx, vchNos) => {
  for (const { book, no } of await ctx.rows(
    `SELECT DISTINCT "CO_BOOK" book, "VCH_NO" no FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "VCH_NO" = ANY($3::text[])`,
    PARTY.code,
    vchNos,
  ))
    for (const table of ['CASH_DATA', 'AC_DATA', 'ROJ_MEL_DATA'])
      await exec(
        ctx,
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        book,
        no,
      );
};
const carry = async (page) => {
  await openScreen(page);
  const { response } = await runDataset(page, 'Ac Balence');
  return response;
};

export const oldYearCases = [
  C(
    'invalid.balance-without-an-account',
    'T06',
    'refusal',
    "BtmSchm.cs:2695-2709 LEFT JOIN AC_MAST with AC_MAIN_GR < '3' drops a code without an account; the web names it and writes nothing (B324)",
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.admin.user, 'bt-no-account'));
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate);
        try {
          await exec(
            ctx,
            `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","DATA_TYPE","VCH_TYPE","LEDR_KEY")
             VALUES ($1,'01','01',$2,'JV','BT9',$3::date,$4,0,12960,'A','A','JV','E2E-NOAC')`,
            current,
            clDate,
            ORPHAN,
          );
          const refused = await carry(page);
          assert.equal(refused.status(), 400);
          const alert = page.locator('.msg[role="alert"]');
          await alert.waitFor();
          const said = (await alert.innerText()).trim();
          assert.match(said, new RegExp(`${ORPHAN} \\(12,960\\.00 Dr\\)`));
          assert.match(said, /Nothing was transferred/);
          assert.deepEqual(await opening(ctx, next[0].year), []);
          await ctx.shot(page, 'balance-without-an-account');
          await exec(ctx, `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`, ORPHAN);
          assert.equal((await carry(page)).status(), 200);
          const database = await opening(ctx, next[0].year);
          assert.deepEqual(database, [{ amt: 3499.25, sg: 'C' }]);
          return { observation: said, expected: { refused: 400, then: database }, database };
        } finally {
          await exec(ctx, `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`, ORPHAN);
          await dropParty(ctx);
        }
      });
    },
  ),
  C(
    'config.old-year-voucher-says-carry-again',
    'T18',
    'mutation',
    'BtmSchm.cs:2682-2731 is the only writer of the new year openings; the web says that Balance TrFr has to run again after a voucher of the carried year, and Data Refresh names the party (B326)',
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.admin.user, 'bt-old-year'));
      const notice = page.getByTestId('carried-year-notice');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate);
        const saved = [];
        try {
          saved.push(await postPayment(page, PARTY.code, 100, businessToday()));
          assert.equal(await notice.count(), 0, 'the year is not carried yet');
          assert.equal((await carry(page)).status(), 200);
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          assert.equal(await notice.count(), 0);
          // B453: Party Opening works its contra opening out again when it opens; nothing moved, so nothing is said.
          await Promise.all([
            page.waitForResponse((r) => r.url().endsWith('/ac-opbl/contra-opening') && r.ok()),
            page.goto('/txn/ac-opbl'),
          ]);
          await page.waitForLoadState('networkidle');
          assert.equal(await notice.count(), 0, 'nothing changed by opening Party Opening');
          await ctx.shot(page, 'party-opening-no-notice');

          saved.push(await postPayment(page, PARTY.code, 200, businessToday()));
          await notice.waitFor();
          const said = (await notice.innerText()).replace(/\s+/g, ' ').trim();
          assert.match(said, new RegExp(`of ${current} were already carried to ${next[0].year}`));
          assert.equal(
            await notice.evaluate((el) => el.contains(document.activeElement)),
            false,
            'the notice does not take the cursor',
          );
          await ctx.shot(page, 'carry-again');

          await switchYear(page, next[0].year);
          await page.goto('/utilities/data-refresh');
          await page.getByRole('button', { name: 'Account', exact: true }).click();
          await page.locator('#account-family').selectOption('party-opening');
          await page.getByRole('button', { name: 'Check vouchers', exact: true }).click();
          const row = page.locator('tr', { hasText: `${PARTY.code}/A` }).first();
          await row.waitFor();
          const listed = (await row.innerText()).replace(/\s+/g, ' ');
          assert.match(listed, /closes at 3,199\.25 Cr, carried 3,399\.25 Cr/);
          await ctx.shot(page, 'data-refresh-out-of-date');

          // Opening Balance TrFr takes the notice away; the new run brings the new year up to date.
          await switchYear(page, current);
          saved.push(await postPayment(page, PARTY.code, 50, businessToday()));
          await notice.waitFor();
          await closePrintMenu(page);
          await page.getByRole('link', { name: 'Balance TrFr', exact: true }).first().click();
          await page.getByRole('heading', { name: 'Balance TrFr', exact: true }).waitFor();
          await notice.waitFor({ state: 'detached' });
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200);
          const database = await opening(ctx, next[0].year);
          assert.deepEqual(database, [{ amt: 3149.25, sg: 'C' }]);
          return {
            observation: `${said}; Data Refresh: ${listed}`,
            expected: { closing: 3149.25 },
            database,
            downstream: { listed },
          };
        } finally {
          await dropPayments(ctx, saved);
          await dropParty(ctx);
        }
      });
    },
  ),
];
