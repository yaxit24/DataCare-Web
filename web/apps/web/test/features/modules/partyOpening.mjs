import assert from 'node:assert/strict';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { partyOpeningC3Cases } from './mastersC3.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { rollbackMatrix, withReadFault } from '../faults.mjs';
import { isoOfBox } from './dateBox.mjs';
import { FIXTURE_MANIFEST, PARTIES, USERS } from '../fixtures/catalogue.mjs';

/**
 * Feature: Master → Party Opening (desktop TR_AC_OPBL, web /txn/ac-opbl).
 *
 * Desktop rules used for the expected values:
 * - One OP_DATA row per party in book '000', voucher '00000', with Cr/Dr signs stored 'C'/'D' (TR_AC_OPBL.cs:2694-2722);
 *   the three combos start on Cr (CLEAR_DATA, :2232-2239). A save deletes and rewrites the row.
 * - AcOp_Ledr (Ac_Ledr.cs:9-28) writes one AC_DATA leg per non-zero head, dated the day before the year opens: 01 amount
 *   Cr, 02 amount Dr, 03 gold Cr ('+'), 04 gold Dr ('-'), 05 silver Cr ('+'), 06 silver Dr ('-'). The balance reads
 *   AC_DATA alone (DC_Main.MsAcBal), so the legs are the opening's whole ledger effect.
 * - Save without a party: "Please Enter Party First..." (:2682). Saved: "Data Are Saved." (:2830).
 * - Delete asks "Are You Sure To Delete This Record now?" (:2870), writes DELETE_DATA SR_NO 0 (amount, gold) and 1
 *   (silver), removes OP_DATA, OP_DETL and the legs, and says "Delete Success." (:2872-2879).
 *
 * - The bill grid saves to OP_DETL (:2724-2760); with bill rows the heads are their signed totals (MSG_TOT_FILL).
 * - The opening list (MSG_AC_FILL :2274-2419) has Sr., AcGr, Account Name, Dr Balance and Cr Balance (the code is a hidden
 *   column, :2338-2339), then a blank row, `Total :` and `Differenc :`, the difference under the smaller side; the first bill
 *   row of a clean screen carries the day before the year opens (MSG_CLEAR :1656, CommPassAdd :1847).
 *
 * Every case uses E2EINT and removes its opening at the end, so other modules see the party unchanged.
 */
const PARTY = PARTIES.interState;
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `party-opening.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});
const isApi = (r, method, path) =>
  r.request().method() === method && new URL(r.url()).pathname === `/api${path}`;
/** The control that holds the focus, named as the screen labels it (aria-label, else its id, else a button's caption). */
async function focusIs(page, name) {
  await page.waitForFunction((want) => {
    const el = document.activeElement;
    const caption = el instanceof HTMLButtonElement ? el.textContent.trim() : '';
    return (el?.getAttribute('aria-label') || el?.id || caption) === want;
  }, name);
}
/** The same name, read now: for a cursor that must NOT have moved, where waiting for it would only time out. */
const focusedName = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const caption = el instanceof HTMLButtonElement ? el.textContent.trim() : '';
    return el?.getAttribute('aria-label') || el?.id || caption;
  });
/** The page moves the cursor in an effect after the render that shows the opening: let that run before looking. */
const settle = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** A party's row of the opening list: the desktop hides the code column (MSG_AC :2338-2339), so the row carries it. */
const listRow = (page, code = PARTY.code) =>
  page.getByRole('region', { name: 'Opening list' }).locator(`tr[data-ac-code="${code}"]`);

async function openScreen(page) {
  await page.goto('/txn/ac-opbl');
  await page.getByRole('heading', { name: 'Party Opening', exact: true }).waitFor();
  await page.getByLabel('Party Code', { exact: true }).waitFor();
}
async function pickParty(page, code) {
  const input = page.getByLabel('Party Code', { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${code}`)),
    input.press('Enter'),
  ]);
  const opening = await response.json();
  // The form fills from this response on the next render; wait for it so later reads and clicks see the opening.
  const amount = opening.exists && Number(opening.amount) ? Number(opening.amount).toFixed(2) : '';
  await page.waitForFunction(
    ([want, exists]) => {
      const box = document.getElementById('opening-amount');
      // A loaded opening locks its party (TR_AC_OPBL.cs:2621-2622).
      const code = document.querySelector('input[aria-label="Party Code"]');
      return Boolean(box && code && box.value === want && code.readOnly === exists);
    },
    [amount, Boolean(opening.exists)],
  );
  return opening;
}
// Sets all three heads and signs, so a save never keeps a value left from an earlier opening.
async function fillHeads(page, heads) {
  const fields = [
    ['Opening Amount', 'amount', 'sign'],
    ['Opening Gold Fine', 'gold', 'goldSign'],
    ['Opening Silver Fine', 'silver', 'silverSign'],
  ];
  for (const [label, value, sign] of fields) {
    await page.getByLabel(label, { exact: true }).fill(String(heads[value] ?? ''));
    await page.getByLabel(`${label} Cr or Dr`, { exact: true }).selectOption(heads[sign] ?? 'C');
  }
}
async function save(page, trigger) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'POST', '/ac-opbl')),
    trigger ? trigger() : page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  return response;
}
async function enter(page, heads, code = PARTY.code) {
  await openScreen(page);
  await pickParty(page, code);
  await fillHeads(page, heads);
  const response = await save(page);
  assert.equal(response.status(), 200, await response.text());
  await page.getByText('Data Are Saved.', { exact: true }).waitFor();
}
async function removeOpening(page, code = PARTY.code) {
  await openScreen(page);
  const opening = await pickParty(page, code);
  if (!opening.exists) return;
  const button = page.getByRole('button', { name: 'Delete', exact: true });
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', `/ac-opbl/${code}`)),
    button.click(),
  ]);
  await page.getByText('Delete Success.', { exact: true }).waitFor();
}
const opData = (ctx, code = PARTY.code) =>
  ctx.rows(
    `SELECT "CO_BOOK" bk, "VCH_NO" vch, coalesce("OP_AMT",0)::float amt, "OP_SIGN" osg, coalesce("FINE_BAL",0)::float g,
            "FINE_SIGN" gsg, coalesce("SL_FINE_BAL",0)::float s, "SL_FINE_SIGN" ssg, "MAIN_USER" mu
       FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
    code,
  );
const legs = (ctx) =>
  ctx.rows(
    `SELECT right(a."LEDR_KEY",2) code, coalesce(a."DR_AMT",0)::float dr, coalesce(a."CR_AMT",0)::float cr, a."IT_TYPE" it,
            a."SIGN" sg, coalesce(a."FINE_WT",0)::float fine, a."VCH_DATE"::date::text dt, (y."OP_DATE"::date - 1)::text expected
       FROM "AC_DATA" a LEFT JOIN "YEAR_MAST" y ON y.tenant_id=a.tenant_id AND y."CO_CODE"=a."CO_CODE" AND y."CO_YEAR"=a."CO_YEAR"
      WHERE a.tenant_id=$1 AND a."CO_BOOK"='000' AND a."VCH_TYPE"='ACOP' AND a."AC_CODE"=$2 ORDER BY a."LEDR_KEY"`,
    PARTY.code,
  );
// The ledger balance: Σ(DR−CR) over the party's AC_DATA (DC_Main.MsAcBal), written as Sales writes it: two
// decimals and the side, Dr when positive, and a zero balance with no side (LOpAmt, TR_SALE.cs:14469-14479). Other
// modules post to the same party in a full run, so the expected text comes from the ledger, not a constant.
async function balanceText(ctx) {
  const [{ bal }] = await ctx.rows(
    `SELECT coalesce(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),0)::float bal FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
    PARTY.code,
  );
  const r = Math.round((Number(bal) + 1e-9) * 100) / 100;
  const shown = Math.abs(r).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return r === 0 ? `₹${shown}` : `₹${shown} ${r > 0 ? 'Dr' : 'Cr'}`;
}
/** POP-011: TR_AC_OPBL draws no running balance of the picked party (its controls: TR_AC_OPBL.cs:1193-1484). */
async function noBalanceOnForm(page, balance) {
  await page.waitForTimeout(500);
  assert.equal(await page.getByText(balance, { exact: true }).count(), 0, 'no balance bar');
}
const legShape = (rows) => rows.map((l) => [l.code, l.dr, l.cr, l.it, l.sg, l.fine]);

/** The screen's own steps, for changedStock.mjs (E9). */
export const partyOpeningSetup = Object.freeze({
  openScreen,
  pickParty,
  fillHeads,
  removeOpening,
  PARTY,
});

export const partyOpening = {
  feature: 'party-opening',
  title: 'Master → Party Opening (TR_AC_OPBL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/test/features/faults.mjs',
    'web/apps/web/app/(app)/txn/ac-opbl/page.tsx',
    'web/apps/web/app/(app)/txn/ac-opbl/openingList.ts',
    'web/apps/web/app/(app)/txn/ac-opbl/BillGrid.tsx',
    'web/apps/web/app/(app)/txn/ac-opbl/HeadBox.tsx',
    'web/apps/web/app/(app)/txn/ac-opbl/bills.ts',
    'web/apps/web/app/(app)/txn/ac-opbl/billGridKeys.ts',
    'web/apps/web/app/(app)/txn/ac-opbl/PartyCodeBox.tsx',
    'web/apps/web/app/(app)/txn/ac-opbl/partyPick.ts',
    'web/apps/web/app/(app)/txn/ac-opbl/useOpeningContra.ts',
    'web/apps/web/app/(app)/txn/ac-opbl/useOpeningCursor.ts',
    'web/apps/api/src/modules/finance/partyOpening.ts',
    'web/apps/api/src/modules/finance/partyOpeningContra.ts',
    'web/apps/api/src/modules/shared/carriedOpening.ts',
    'web/apps/api/src/routes/partyOpening.ts',
    'web/apps/web/test/features/modules/partyOpening.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    blankEnterHelpCase(C, {
      source: 'TR_AC_OPBL.cs:2959',
      boxes: [['/txn/ac-opbl', 'Party Code', 'label']],
    }),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'TR_AC_OPBL.cs:2232-2239 and CLEAR_DATA: the three Cr/Dr combos start on Cr, the heads are empty; BtnDelete_Click (:2820-2828) without a party says "Please Select Account Details." and asks nothing',
      async (ctx) => {
        const { page, requests } = await ctx.session();
        await openScreen(page);
        const signs = [];
        for (const label of ['Opening Amount', 'Opening Gold Fine', 'Opening Silver Fine']) {
          signs.push(await page.getByLabel(`${label} Cr or Dr`, { exact: true }).inputValue());
          assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), '');
        }
        assert.deepEqual(signs, ['C', 'C', 'C']);
        const sent = requests.length;
        await page.getByRole('button', { name: 'Delete', exact: true }).click();
        await page
          .locator('.msg.err')
          .filter({ hasText: 'Please Select Account Details.' })
          .waitFor();
        assert.equal(requests.slice(sent).filter((r) => r.method === 'DELETE').length, 0);
        assert.equal(await page.getByLabel('Balance Type', { exact: true }).inputValue(), 'amount');
        return {
          observation: `signs ${signs.join('/')}, empty heads; Delete without a party: Please Select Account Details.`,
          expected: 'Cr/Cr/Cr',
        };
      },
    ),
    C(
      'field.gold-sign',
      'T02',
      'mutation',
      'AcOp_Ledr: gold Dr stores FINE_SIGN D and posts leg 04 with SIGN "-"; gold Cr posts leg 03 with "+"',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { gold: '5.5', goldSign: 'D' });
          const [op] = await opData(ctx);
          const posted = await legs(ctx);
          assert.deepEqual([op.g, op.gsg], [5.5, 'D']);
          assert.deepEqual(legShape(posted), [['04', 0, 0, 'G', '-', 5.5]]);
          return {
            observation: `FINE_SIGN ${op.gsg}; legs ${JSON.stringify(legShape(posted))}`,
            expected: 'FINE_SIGN D; leg 04 G - 5.5',
            database: { op, legs: posted },
            downstream: { legs: posted.length },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'formula.rounding',
      'T03',
      'mutation',
      'TR_AC_OPBL formats the amount "0.00" and the fines "0.000" (MSG_TOT_FILL, DISPLAY_DATA :2552, :2561); the saved heads are rounded to those places. The form clears after the save (CLEAR_DATA, :2831), so the rounded heads are read by picking the party again',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '1234.567', sign: 'D', gold: '1.23456' });
          const [op] = await opData(ctx);
          assert.deepEqual([op.amt, op.g], [1234.57, 1.235]);
          await pickParty(page, PARTY.code);
          assert.equal(
            await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            '1234.57',
          );
          assert.equal(
            await page.getByLabel('Opening Gold Fine', { exact: true }).inputValue(),
            '1.235',
          );
          const posted = await legs(ctx);
          assert.deepEqual(legShape(posted), [
            ['02', 1234.57, 0, 'A', '', 0],
            ['03', 0, 0, 'G', '+', 1.235],
          ]);
          return {
            observation: `saved ${op.amt} / ${op.g}`,
            expected: '1234.57 / 1.235',
            database: { op, legs: posted },
            downstream: { legs: posted.length },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'lookup.party-name',
      'T04',
      'read-only',
      'B447, TR_AC_OPBL.cs:1214-1219, :2968: the party name (tAcName) stands beside the code once the party is taken, and goes with Cancel (CLEAR_DATA)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        const name = page.getByLabel('Party Name', { exact: true });
        const names = [await name.inputValue()];
        await pickParty(page, PARTY.code);
        names.push(await name.inputValue());
        await ctx.shot(page, 'party-name');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        names.push(await name.inputValue());
        const [{ nm }] = await ctx.rows(
          `SELECT "AC_NAME" nm FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2`,
          PARTY.code,
        );
        assert.ok(nm);
        assert.deepEqual(names, ['', nm, '']);
        return { observation: names.join(' / '), expected: ['', nm, ''] };
      },
    ),
    C(
      'lookup.switch-party',
      'T04',
      'read-only',
      'TR_AC_OPBL reloads the opening of the party typed in Party Code (:2534); once an opening is loaded the code is read-only (:2622), so the next party is chosen after Cancel (CLEAR_DATA, :2474-2524); choosing a party without an opening shows empty heads',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '900', sign: 'D' });
          await openScreen(page);
          await pickParty(page, PARTY.code);
          assert.equal(
            await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            '900.00',
          );
          assert.equal(
            await page.getByLabel('Party Code', { exact: true }).evaluate((el) => el.readOnly),
            true,
            'the loaded opening keeps its party',
          );
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Party Code"]')?.value === '',
          );
          await pickParty(page, PARTIES.local.code);
          assert.equal(await page.getByLabel('Opening Amount', { exact: true }).inputValue(), '');
          assert.equal(
            await page.getByLabel('Party Code', { exact: true }).evaluate((el) => el.readOnly),
            false,
          );
          return {
            observation:
              'E2EINT shows 900.00 with its code locked; after Cancel E2ELOC shows an empty opening',
            expected: 'per-party reload through Cancel',
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'children.remove-asks',
      'T05',
      'read-only',
      'POP-027 (web only: the desktop grid has no key to remove a row): Ctrl+D asks "This Row Record will Removed permantley ?" as the other voucher grids do (TR_TAG_OPBL.cs:4223); No keeps the row, Yes removes it',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await pickParty(page, PARTY.code);
        const bill = (row) => page.getByLabel(`BillNo row ${row}`, { exact: true });
        await bill(1).fill('B12');
        const asked = [];
        page.removeAllListeners('dialog'); // the harness answers every question with Yes
        const press = async (answer) => {
          page.once('dialog', (d) => {
            asked.push(d.message());
            void d[answer]();
          });
          await bill(1).press('Control+d');
          await settle(page);
          return bill(1).inputValue();
        };
        const kept = await press('dismiss');
        const removed = await press('accept');
        page.on('dialog', (d) => void d.accept());
        assert.deepEqual([kept, removed], ['B12', '']);
        const question = 'This Row Record will Removed permantley ?';
        assert.deepEqual(asked, [question, question]);
        return {
          observation: `No kept "${kept}", Yes removed the row`,
          expected: { question, no: 'the row stays', yes: 'the row goes' },
        };
      },
    ),
    C(
      'children.bill-rows',
      'T05',
      'mutation',
      'TR_AC_OPBL bill grid (MSG, :1562-1675, saved to OP_DETL :2724-2760): Enter on the last cell adds a row, and the heads are the signed row totals (MSG_TOT_FILL: 30,000 Dr + 5,000 Cr = 25,000 Dr)',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await openScreen(page);
          await pickParty(page, PARTY.code);
          const cell = (label, row) => page.getByLabel(`${label} row ${row}`, { exact: true });
          await cell('VchNo', 1).fill('00012');
          await cell('BillNo', 1).fill('B12');
          await cell('ItType', 1).selectOption('A');
          await cell('Amount', 1).fill('30000');
          await cell('Cr/Dr', 1).selectOption('D');
          await cell('Cr/Dr', 1).press('Enter');
          await cell('VchNo', 2).waitFor();
          await cell('VchNo', 2).fill('00015');
          await cell('Amount', 2).fill('5000');
          // Cr/Dr starts empty (:1841-1851): a save before it is chosen is refused with the desktop's message (:3069-3073).
          await page.getByRole('button', { name: 'Save', exact: true }).click();
          await page
            .locator('.msg.err')
            .filter({ hasText: 'Please Enter C or D and Try Again...' })
            .waitFor();
          await cell('Cr/Dr', 2).selectOption('C');
          assert.equal(
            await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            '25000.00',
          );
          assert.equal(
            await page.getByLabel('Opening Amount Cr or Dr', { exact: true }).inputValue(),
            'D',
          );
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          const op = await opData(ctx);
          const posted = await legs(ctx);
          const bills = await ctx.rows(
            `SELECT "SR_NO" sr, "VCH_NO" vch, "BILL_NO" bill, coalesce("ITM_AMT",0)::float amt, "ITM_SIGN" sg
               FROM "OP_DETL" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY "SR_NO"`,
            PARTY.code,
          );
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg]),
            [[25000, 'D']],
          );
          assert.deepEqual(legShape(posted), [['02', 25000, 0, 'A', '', 0]]);
          assert.deepEqual(
            bills.map((b) => [b.sr, b.vch, b.bill, b.amt, b.sg]),
            [
              ['1', '00012', 'B12', 30000, 'D'],
              ['2', '00015', '', 5000, 'C'],
            ],
          );
          // Reopen shows the two bills and a new blank row.
          await openScreen(page);
          await pickParty(page, PARTY.code);
          assert.equal(await cell('VchNo', 1).inputValue(), '00012');
          assert.equal(await cell('VchNo', 2).inputValue(), '00015');
          assert.equal(await cell('VchNo', 3).inputValue(), '');
          return {
            observation: `OP_DATA ${JSON.stringify(op)}; OP_DETL ${JSON.stringify(bills)}`,
            expected: 'heads 25,000 Dr from the rows; two OP_DETL rows; reopen shows them',
            database: { op, legs: posted, bills },
            downstream: { reopenedRows: 2 },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'refusal.no-party',
      'T06',
      'refusal',
      'TR_AC_OPBL.cs:2682: Save without a party says "Please Enter Party First..." and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ n: before }] = await ctx.rows(
          `SELECT count(*)::int n FROM "OP_DATA" WHERE tenant_id=$1`,
        );
        await openScreen(page);
        await fillHeads(page, { amount: '100' });
        const response = await save(page);
        assert.equal(response.status(), 400);
        await page.getByText('Please Enter Party First...', { exact: true }).waitFor();
        const [{ n: after }] = await ctx.rows(
          `SELECT count(*)::int n FROM "OP_DATA" WHERE tenant_id=$1`,
        );
        assert.equal(after, before);
        return {
          observation: 'refused with the desktop message',
          expected: 'Please Enter Party First...',
          database: { before, after },
        };
      },
    ),
    C(
      'create.amount-and-gold',
      'T07',
      'mutation',
      'TR_AC_OPBL save and AcOp_Ledr: 25,000 Dr and 5.5 g gold Cr store one OP_DATA row (000/00000) and legs 02 and 03 dated the day before the year opens',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '25000', sign: 'D', gold: '5.5' });
          const op = await opData(ctx);
          const posted = await legs(ctx);
          assert.deepEqual(
            op.map((r) => [r.bk, r.vch, r.amt, r.osg, r.g, r.gsg, r.s, r.ssg]),
            [['000', '00000', 25000, 'D', 5.5, 'C', 0, 'C']],
          );
          assert.deepEqual(legShape(posted), [
            ['02', 25000, 0, 'A', '', 0],
            ['03', 0, 0, 'G', '+', 5.5],
          ]);
          for (const l of posted)
            assert.equal(l.dt, l.expected, 'leg date is the day before the year opens');
          const row = listRow(page);
          await row.getByText('25,000.00', { exact: true }).waitFor();
          // The form clears after the save (CLEAR_DATA).
          await pickParty(page, PARTY.code);
          const balance = await balanceText(ctx);
          await noBalanceOnForm(page, balance);
          return {
            observation: `OP_DATA ${JSON.stringify(op)}; legs ${JSON.stringify(legShape(posted))}; list 25,000.00 Dr; ledger balance ${balance}, not on the form`,
            expected: 'one OP_DATA row; legs 02 and 03',
            database: { op, legs: posted },
            downstream: { list: '25,000.00 Dr', balance },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'reopen.unchanged-save',
      'T08',
      'mutation',
      'TR_AC_OPBL reload (:2534-2546) shows the saved heads; saving them unchanged keeps one OP_DATA row, the same legs and the first user',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '1200', silver: '2.25', silverSign: 'D' });
          const firstLegs = legShape(await legs(ctx));
          await openScreen(page);
          await pickParty(page, PARTY.code);
          assert.equal(
            await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            '1200.00',
          );
          assert.equal(
            await page.getByLabel('Opening Amount Cr or Dr', { exact: true }).inputValue(),
            'C',
          );
          assert.equal(
            await page.getByLabel('Opening Silver Fine', { exact: true }).inputValue(),
            '2.250',
          );
          assert.equal(
            await page.getByLabel('Opening Silver Fine Cr or Dr', { exact: true }).inputValue(),
            'D',
          );
          assert.equal(
            await page.getByLabel('Party Code', { exact: true }).evaluate((el) => el.readOnly),
            true,
          );
          const response = await save(page);
          assert.equal(response.status(), 200);
          const op = await opData(ctx);
          const again = legShape(await legs(ctx));
          assert.equal(op.length, 1);
          assert.deepEqual(again, firstLegs);
          assert.deepEqual(again, [
            ['01', 0, 1200, 'A', '', 0],
            ['06', 0, 0, 'S', '-', 2.25],
          ]);
          return {
            observation: `reopened 1200.00 Cr / 2.250 Dr; unchanged save kept ${op.length} row and legs ${JSON.stringify(again)}`,
            expected: 'one row, legs 01 and 06 unchanged',
            database: { op, legs: again },
            downstream: { legs: again.length },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'edit.replaces-legs',
      'T09',
      'mutation',
      "TR_AC_OPBL save deletes the party's legs before AcOp_Ledr (:2770): changing 25,000 Dr + gold to 400 Cr leaves only leg 01",
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '25000', sign: 'D', gold: '5.5' });
          await openScreen(page);
          await pickParty(page, PARTY.code);
          await fillHeads(page, { amount: '400', sign: 'C', gold: '' });
          const response = await save(page);
          assert.equal(response.status(), 200);
          const op = await opData(ctx);
          const posted = await legs(ctx);
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg, r.g]),
            [[400, 'C', 0]],
          );
          assert.deepEqual(legShape(posted), [['01', 0, 400, 'A', '', 0]]);
          await pickParty(page, PARTY.code);
          const balance = await balanceText(ctx);
          await noBalanceOnForm(page, balance);
          return {
            observation: `OP_DATA ${JSON.stringify(op)}; legs ${JSON.stringify(legShape(posted))}`,
            expected: '400 Cr; leg 01 only',
            database: { op, legs: posted },
            downstream: { balance },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'delete.audit-and-remove',
      'T10',
      'mutation',
      'TR_AC_OPBL.cs:2856-2880: Delete confirms, writes DELETE_DATA SR_NO 0 and 1, removes OP_DATA and the legs, and says "Delete Success."',
      async (ctx) => {
        const { page } = await ctx.session();
        await enter(page, { amount: '3000', sign: 'D', silver: '2', silverSign: 'C' });
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'DELETE', `/ac-opbl/${PARTY.code}`)),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        await page.getByText('Delete Success.', { exact: true }).waitFor();
        const op = await opData(ctx);
        const posted = await legs(ctx);
        const audit = await ctx.rows(
          `SELECT coalesce("SR_NO",0)::int sr, "VCH_TYPE" vt, coalesce("VCH_VAL_DR",0)::float dr, "FINE_TYPE" ft,
                  coalesce("VCH_FINE_CR",0)::float fcr
             FROM "DELETE_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "VCH_TYPE"='OPBAL' ORDER BY "DELETE_TIME" DESC, "SR_NO" LIMIT 2`,
          PARTY.code,
        );
        assert.equal(op.length, 0);
        assert.equal(posted.length, 0);
        assert.deepEqual(
          audit.map((a) => [a.sr, a.vt, a.dr, a.ft, a.fcr]),
          [
            [0, 'OPBAL', 3000, 'A', 0],
            [1, 'OPBAL', 0, 'S', 2],
          ],
        );
        assert.equal(await page.getByLabel('Party Code', { exact: true }).inputValue(), '');
        await listRow(page).first().waitFor({ state: 'detached' });
        const listed = await listRow(page).count();
        assert.equal(listed, 0);
        return {
          observation: `removed; audit ${JSON.stringify(audit)}`,
          expected: 'no OP_DATA, no legs, two DELETE_DATA rows',
          database: { op, legs: posted, audit },
          downstream: { listed },
        };
      },
    ),
    C(
      'rights.desktop-row',
      'T11',
      'refusal',
      'MDI_FORM.cs:7034-7046 reads USER_SET by the menu caption \'Party Opening\'; TR_AC_OPBL reads FRM_EDIT/FRM_DELETE of that row (:2020-2030): a new opening needs only the view right, a change to one says "You Have No Rights....." (:2647-2650) and so does Delete (:2862-2864)',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Master','Party Opening','Y','N','N','N')`,
          ctx.tenantId,
          USERS.clerk.user,
        );
        const admin = (await ctx.session()).page;
        try {
          await removeOpening(admin);
          const { page, requests } = await ctx.session(as(USERS.clerk.user));
          // A new opening needs only the view right.
          await openScreen(page);
          await pickParty(page, PARTY.code);
          await fillHeads(page, { amount: '1500', sign: 'D' });
          const created = await save(page);
          assert.equal(created.status(), 200, await created.text());
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          const afterNew = await opData(ctx);
          // A change to the saved opening needs the edit right.
          await pickParty(page, PARTY.code);
          await fillHeads(page, { amount: '2500', sign: 'D' });
          const changed = await save(page);
          assert.equal(changed.status(), 403);
          await page.getByText('You Have No Rights.....', { exact: true }).waitFor();
          // Delete checks the right before it asks anything (:2820-2823): the message, and no request. The API refuses too.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await page.locator('.msg.err').waitFor({ state: 'detached' });
          await pickParty(page, PARTY.code);
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await page.locator('.msg.err').filter({ hasText: 'You Have No Rights.....' }).waitFor();
          const afterRefusals = await opData(ctx);
          assert.deepEqual(afterRefusals, afterNew, 'the refused change and delete wrote nothing');
          assert.equal(requests.filter((r) => r.method === 'DELETE').length, 0);
          assert.equal(
            requests.filter(
              (r) => r.method === 'POST' && r.status === 200 && r.path === '/api/ac-opbl',
            ).length,
            1,
            'one save went through',
          );
          return {
            observation: `new opening ${created.status()}; change ${changed.status()}; delete refused before the question; OP_DATA unchanged by the refusals`,
            expected: 'view right: a new opening only; the desktop text for a change and a delete',
            database: { afterNew, afterRefusals },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Party Opening'`,
            ctx.tenantId,
            USERS.clerk.user,
          );
          await removeOpening(admin);
        }
      },
    ),

    C(
      'print.rights-message',
      'T11',
      'refusal',
      'TR_AC_OPBL.cs:2629-2635 BtnPrint_Click only checks UserPrint: without FRM_PRINT it answers "You Have No Print Rights....." and prints nothing; with the right it does nothing',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Master','Party Opening','Y','N','N','N')`,
          ctx.tenantId,
          USERS.clerk.user,
        );
        try {
          const { page } = await ctx.session(as(USERS.clerk.user));
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await page.waitForLoadState('networkidle');
          const printBox = await page
            .getByRole('button', { name: 'Print', exact: true })
            .boundingBox();
          assert.ok(
            printBox && printBox.x + printBox.width <= 1366 && printBox.y + printBox.height <= 768,
            `Print inside 1366x768: ${JSON.stringify(printBox)}`,
          );
          await page.getByRole('button', { name: 'Print', exact: true }).click();
          const refused = page
            .locator('.msg.err')
            .filter({ hasText: 'You Have No Print Rights.....' });
          await refused.waitFor();
          assert.equal((await refused.innerText()).trim(), 'You Have No Print Rights.....');
          const admin = (await ctx.session()).page;
          await openScreen(admin);
          await admin.waitForLoadState('networkidle');
          await admin.getByRole('button', { name: 'Print', exact: true }).click();
          assert.equal(
            await admin.locator('.msg.err').count(),
            0,
            'a user with the Print right sees no refusal',
          );
          return {
            observation:
              'Print without FRM_PRINT answers the desktop text; with the right it does nothing',
            expected: 'You Have No Print Rights.....',
            database: { unchanged: true },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Party Opening'`,
            ctx.tenantId,
            USERS.clerk.user,
          );
        }
      },
    ),
    C(
      'contra.opening-location-wise',
      'T02',
      'mutation',
      'TR_AC_OPBL.cs:2246 runs OpStk_Val when the form loads (:3314-3360): with more than one location it asks "Are You Sure To insert Opning blance Entry In Contra Data  Location Wise...?" (:3321), then for a BAL_GR row whose CLG_AC has an opening it writes CONTRA_DATA book 017, Cr CLG_AC / Dr OP_AC dated the year\'s opening date, and Contra_Ledr\'s two ledger legs; a later load updates the pair. A company made on the web has no book 017: the pair goes to its own Contra book CON (B404)',
      async (ctx) => {
        const CLG = PARTY.code;
        const OPA = PARTIES.bank.code;
        const owner = (sql, ...p) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...p);
        const admin = (await ctx.session()).page;
        let onDialog;
        const cleanup = async () => {
          await owner(`DELETE FROM "BAL_GR" WHERE tenant_id=$1 AND "CLG_AC"=$2`, CLG);
          await owner(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON'`);
          await owner(`DELETE FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON'`);
          await owner(`DELETE FROM "LOCT_MAST" WHERE tenant_id=$1 AND "LC_CODE"='99'`);
        };
        await cleanup();
        try {
          await enter(admin, { amount: '125000', sign: 'D' });
          await owner(
            `INSERT INTO "BAL_GR"(tenant_id,"CO_CODE","TRAD_TYPE","TRAD_NAME","CLG_AC","OP_AC") VALUES ($1,'01','E2E','E2E',$2,$3)`,
            CLG,
            OPA,
          );
          await owner(
            `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,'01','99','SECOND LOCATION')`,
          );
          const questions = [];
          // The harness accepts every dialog; this listener only records the question.
          onDialog = (dialog) => questions.push(dialog.message());
          admin.on('dialog', onDialog);
          const posts = [];
          admin.on('response', (r) => {
            if (isApi(r, 'POST', '/ac-opbl/contra-opening')) posts.push(r);
          });
          await Promise.all([
            admin.waitForResponse(
              async (r) =>
                isApi(r, 'POST', '/ac-opbl/contra-opening') &&
                (await r.json().catch(() => ({}))).inserted === 1,
            ),
            openScreen(admin),
          ]);
          assert.deepEqual(questions, [
            'Are You Sure To insert Opning blance Entry In Contra Data  Location Wise...?',
          ]);
          const contra = () =>
            ctx.rows(
              `SELECT "VCH_NO" vch, "SR_NO" sr, "VCH_DATE"::date::text dt, "AC_CODE" ac, "LD_CODE" ld, coalesce("DR_AMT",0)::float dr,
                      coalesce("CR_AMT",0)::float cr, "CRDR_TYPE" crdr, "VCH_TYPE" vt, "BOOK_NAME" bn
                 FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON' ORDER BY "VCH_NO","SR_NO"`,
            );
          const ledger = () =>
            ctx.rows(
              `SELECT "AC_CODE" ac, coalesce("DR_AMT",0)::float dr, coalesce("CR_AMT",0)::float cr, "BOOK_NAME" bn
                 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON' ORDER BY "LEDR_KEY"`,
            );
          const [{ op }] = await ctx.rows(
            `SELECT y."OP_DATE"::date::text op FROM "YEAR_MAST" y JOIN "OP_DATA" o ON o.tenant_id=y.tenant_id AND o."CO_YEAR"=y."CO_YEAR"
              WHERE y.tenant_id=$1 AND o."AC_CODE"='${CLG}' LIMIT 1`,
          );
          const written = await contra();
          assert.deepEqual(
            written.map((r) => [r.vch, r.sr, r.dt, r.ac, r.ld, r.dr, r.cr, r.crdr, r.vt, r.bn]),
            [
              ['00001', 1, op, CLG, OPA, 0, 125000, 'Cr', 'CON', 'CONTRA'],
              ['00001', 2, op, OPA, CLG, 125000, 0, 'Dr', 'CON', 'CONTRA'],
            ],
          );
          assert.deepEqual(
            (await ledger()).map((l) => [l.ac, l.dr, l.cr, l.bn]),
            [
              [CLG, 0, 125000, 'CONTRA'],
              [OPA, 125000, 0, 'CONTRA'],
            ],
          );
          // The opening changes; the next load of the screen updates the same voucher.
          await enter(admin, { amount: '90000', sign: 'D' });
          await Promise.all([
            admin.waitForResponse(
              async (r) =>
                isApi(r, 'POST', '/ac-opbl/contra-opening') &&
                (await r.json().catch(() => ({}))).updated === 1,
            ),
            openScreen(admin),
          ]);
          const updated = await contra();
          assert.deepEqual(
            updated.map((r) => [r.vch, r.sr, r.dr, r.cr]),
            [
              ['00001', 1, 0, 90000],
              ['00001', 2, 90000, 0],
            ],
          );
          return {
            observation: `question "${questions[0]}"; pair ${JSON.stringify(written.map((r) => [r.vch, r.sr, r.ac, r.dr, r.cr]))}; updated to 90000 on the next load`,
            expected:
              'Cr CLG_AC / Dr OP_AC in the Contra book on the year opening date, two legs, one voucher updated in place',
            database: { contra: updated, ledger: await ledger() },
            downstream: { ledgerLegs: (await ledger()).length },
          };
        } finally {
          if (onDialog) admin.off('dialog', onDialog);
          await cleanup();
          await removeOpening(admin);
        }
      },
    ),
    C(
      'concurrency.stale-save-refused',
      'T12',
      'mutation',
      'TR_AC_OPBL.cs:2694, :2710 replace the party opening whoever saved it before (one computer). Web (docs/handbook/web/web-conditions.md, two users): the second save is refused with a message, and after the party is read again it is saved',
      async (ctx) => {
        const { page: a } = await ctx.session();
        const { page: b } = await ctx.session(as(USERS.admin.user, 'wp35-party-second'));
        try {
          for (const page of [a, b]) {
            await openScreen(page);
            await pickParty(page, PARTY.code);
          }
          await fillHeads(a, { amount: '777' });
          await fillHeads(b, { amount: '888' });
          assert.equal((await save(a)).status(), 200);
          const late = await save(b);
          assert.equal(late.status(), 409, await late.text());
          await b
            .getByText(/changed by someone else after you opened it/)
            .first()
            .waitFor();
          const kept = await opData(ctx);
          assert.deepEqual(
            kept.map((r) => [r.vch, r.amt, r.osg]),
            [['00000', 777, 'C']],
          );
          await openScreen(b);
          await pickParty(b, PARTY.code);
          await fillHeads(b, { amount: '888' });
          assert.equal((await save(b)).status(), 200);
          const rows = await opData(ctx),
            posted = await legs(ctx);
          assert.equal(rows.length, 1);
          assert.equal(rows[0].vch, '00000');
          assert.equal(rows[0].amt, 888);
          assert.equal(rows[0].osg, 'C');
          assert.deepEqual(legShape(posted), [['01', 0, 888, 'A', '', 0]]);
          return {
            observation: 'the late save was refused; read again and saved, it replaced the opening',
            expected: { first: 777, afterReading: 888 },
            database: rows,
            downstream: posted,
          };
        } finally {
          await removeOpening(a);
        }
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'A replayed save returns the first result and leaves one party opening row and one set of legs.',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await openScreen(page);
          await pickParty(page, PARTY.code);
          await fillHeads(page, { amount: '777', sign: 'D' });
          const first = await save(page);
          assert.equal(first.status(), 200);
          // Replay the screen's own request (same headers, session context and body), as a lost acknowledgement would.
          assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
          const firstBody = await first.text();
          const replay = await page.request.fetch(first.request());
          assert.equal(replay.status(), 200);
          assert.equal(replay.headers()['idempotency-replayed'], 'true');
          assert.equal(await replay.text(), firstBody);
          const op = await opData(ctx);
          const posted = await legs(ctx);
          assert.equal(op.length, 1);
          assert.deepEqual(legShape(posted), [['02', 777, 0, 'A', '', 0]]);
          return {
            observation: `replay answered ${replay.status()}; ${op.length} row, legs ${JSON.stringify(legShape(posted))}`,
            expected: 'one row, one leg',
            database: { op, legs: posted },
            downstream: { replay: replay.status() },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),

    C(
      'rollback.save',
      'T14',
      'refusal',
      'WP-35 cases.md; TR_AC_OPBL.cs:2706 fixed 00000; :2765-2785 desktop split transactions are hardened.',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await openScreen(page);
          await pickParty(page, PARTY.code);
          const cell = (name, n) => page.getByLabel(`${name} row ${n}`, { exact: true });
          await cell('VchNo', 1).fill('00012');
          await cell('BillNo', 1).fill('B12');
          await cell('ItType', 1).selectOption('A');
          await cell('Amount', 1).fill('30000');
          await cell('Cr/Dr', 1).selectOption('D');
          await cell('Cr/Dr', 1).press('Enter');
          await cell('VchNo', 2).fill('00015');
          await cell('BillNo', 2).fill('B15');
          await cell('Amount', 2).fill('5000');
          await cell('Amount', 2).press('Tab');
          await cell('Cr/Dr', 2).selectOption('C');
          const result = await rollbackMatrix(ctx, {
            tables: ['OP_DATA', 'OP_DETL', 'AC_DATA'],
            book: '000',
            headerTable: 'OP_DATA',
            fixedVoucherNo: true,
            voucherNoOf: async () => '00000',
            submit: () => save(page),
          });
          assert.equal((await opData(ctx))[0].amt, 25000);
          return {
            observation: JSON.stringify(result),
            expected: 'No partial opening or legs',
            database: result,
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'config.data-type-a-only',
      'T15',
      'mutation',
      'WP-35 cases.md D3; TR_AC_OPBL.cs:2499, :2519; MS_OPNCOMP.cs:612 Lite data type A.',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '100' });
          assert.equal(await page.getByRole('button', { name: /A.*B.*Merge/i }).count(), 0);
          assert.equal(await page.locator('select option[value="B"]').count(), 0);
          const rows = await ctx.rows(
            'SELECT "DATA_TYPE" type FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2',
            PARTY.code,
          );
          assert.deepEqual(rows, [{ type: 'A' }]);
          return {
            observation: 'Single A opening; no B choice or merge',
            expected: 'A',
            database: rows,
            downstream: await legs(ctx),
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'config.ab-merge',
      'T15',
      'read-only',
      'WP-35 cases.md D3; TR_AC_OPBL.cs:2499, :3387 Advance/Enterprise only.',
      async () => ({}),
      { applicable: false, reason: 'A/B Merge is Advance/Enterprise only; outside Lite.' },
    ),
    C(
      'keyboard.esc-and-keys',
      'T17',
      'read-only',
      'WP-35 cases.md; TR_AC_OPBL.cs:2916, :2924 uppercase, swallow apostrophe, Esc depends on changed total.',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await page.getByLabel('Opening Amount', { exact: true }).press('Escape');
        await page.waitForURL((url) => url.pathname !== '/txn/ac-opbl');
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await page.getByLabel('Opening Amount', { exact: true }).fill('123');
        await page.getByLabel('Opening Amount', { exact: true }).press('Escape');
        assert.equal(new URL(page.url()).pathname, '/txn/ac-opbl');
        assert.ok(
          await page
            .getByRole('button', { name: 'Save', exact: true })
            .evaluate((el) => el === document.activeElement),
        );
        const bill = page.getByLabel('BillNo row 1', { exact: true });
        await bill.fill('');
        await bill.pressSequentially("ab'c");
        assert.equal(await bill.inputValue(), 'ABC');
        // TR_AC_OPBL.cs:2905-2916: the form-wide KeyPress also normalises the Party Code box.
        const party = page.getByLabel('Party Code', { exact: true });
        await party.fill('');
        await party.pressSequentially("ab'c");
        assert.equal(await party.inputValue(), 'ABC');
        return {
          observation: 'Esc follows dirty state; text keys normalized',
          expected: 'ABC and Save focus',
        };
      },
    ),
    C(
      'output.list-by-type',
      'T16',
      'output',
      'TR_AC_OPBL.cs:2299-2311: the opening list shows the chosen balance type, 2 decimals for the amount and 3 for the fine, under Dr Balance and Cr Balance (:2327-2388)',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '700', gold: '1.25', goldSign: 'D', silver: '3' });
          const [{ gr }] = await ctx.rows(
            `SELECT coalesce("AC_GR",'') gr FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            PARTY.code,
          );
          // Sr. is dropped: AcGr, Account Name, Dr Balance, Cr Balance.
          const cells = async () => (await listRow(page).locator('td').allInnerTexts()).slice(1);
          // The list re-renders after its response arrives: wait for the row to change before reading it.
          const cellsAfter = async (previous) => {
            const deadline = Date.now() + 5000;
            let current = await cells();
            while (current.join('|') === previous.join('|') && Date.now() < deadline) {
              await page.waitForTimeout(100);
              current = await cells();
            }
            return current;
          };
          await listRow(page).waitFor();
          const amount = await cells();
          await Promise.all([
            page.waitForResponse(
              (r) => isApi(r, 'GET', '/ac-opbl') && r.url().includes('balanceType=gold'),
            ),
            page.getByLabel('Balance Type', { exact: true }).selectOption('gold'),
          ]);
          const gold = await cellsAfter(amount);
          await Promise.all([
            page.waitForResponse(
              (r) => isApi(r, 'GET', '/ac-opbl') && r.url().includes('balanceType=silver'),
            ),
            page.getByLabel('Balance Type', { exact: true }).selectOption('silver'),
          ]);
          const silver = await cellsAfter(gold);
          assert.deepEqual(amount, [gr, PARTY.name, '', '700.00']);
          assert.deepEqual(gold, [gr, PARTY.name, '1.250', '']);
          assert.deepEqual(silver, [gr, PARTY.name, '', '3.000']);
          const text = `amount ${amount.join('|')}; gold ${gold.join('|')}; silver ${silver.join('|')}`;
          return {
            observation: text,
            expected: 'Cr 700.00; Dr 1.250; Cr 3.000',
            output: Buffer.from(text),
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'output.list-total-and-difference',
      'T16',
      'output',
      'MSG_AC_FILL (TR_AC_OPBL.cs:2274-2419): the opening list has Sr., AcGr, Account Name, Dr Balance and Cr Balance (:2327-2339, the code is a hidden column), then a blank row, `Total :` and `Differenc :`, the difference under the smaller side (:2392-2417); the rows are numbered by the grid, the added ones too (MSG_AC_RowPrePaint :3230-3236) (U207, C5-15)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await enter(page, { amount: '700', gold: '1.25', goldSign: 'D', silver: '3' });
          const [{ gr }] = await ctx.rows(
            `SELECT coalesce("AC_GR",'') gr FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            PARTY.code,
          );
          await listRow(page).waitFor();
          const table = page.getByTestId('opening-list');
          const headers = (await table.locator('thead th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(headers, ['Sr.', 'AcGr', 'Account Name', 'Dr Balance', 'Cr Balance']);
          const read = async () =>
            table.locator('tbody tr').evaluateAll((trs) =>
              trs.map((tr) => ({
                kind: tr.dataset.kind,
                code: tr.dataset.acCode ?? null,
                cells: [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()),
              })),
            );
          const rows = await read();
          const parties = rows.filter((r) => r.kind === 'party');
          const tail = rows.slice(parties.length);
          assert.deepEqual(
            tail.map((r) => r.kind),
            ['blank', 'total', 'difference'],
            'a blank row, Total : and Differenc : follow the parties',
          );
          assert.deepEqual(
            rows.map((r) => r.cells[0]),
            rows.map((_, i) => String(i + 1)),
            'every row is numbered, the added ones too',
          );
          const mine = parties.find((r) => r.code === PARTY.code);
          assert.deepEqual(mine.cells.slice(1), [gr, PARTY.name, '', '700.00']);
          assert.deepEqual(
            tail[0].cells.slice(1),
            ['', '', '', ''],
            'the blank row shows only its number',
          );
          const money = (text) => Number(text.replace(/,/g, '') || 0);
          const two = (v) => Math.round(v * 100) / 100;
          const show = (v) => (v ? v.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '');
          const dr = two(parties.reduce((t, r) => t + money(r.cells[3]), 0));
          const cr = two(parties.reduce((t, r) => t + money(r.cells[4]), 0));
          assert.deepEqual(tail[1].cells.slice(1), ['', 'Total :', show(dr), show(cr)]);
          // The difference is the amount that would make the sides equal: it stands under the smaller one.
          const gap = two(dr - cr);
          assert.deepEqual(tail[2].cells.slice(1), [
            '',
            'Differenc :',
            gap < 0 ? show(-gap) : '',
            gap > 0 ? show(gap) : '',
          ]);
          // The added rows open nothing; a party's row still does (lookup.opening-list-row).
          assert.equal(
            await table.locator('tbody tr[data-kind="total"]').evaluate((tr) => tr.style.cursor),
            '',
          );
          const text = JSON.stringify({
            headers,
            parties: parties.length,
            total: tail[1].cells,
            difference: tail[2].cells,
          });
          return {
            observation: text,
            expected:
              'Sr. / AcGr / Account Name / Dr Balance / Cr Balance, then blank, Total :, Differenc :',
            output: Buffer.from(text),
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'entry.first-bill-row-date',
      'T01',
      'read-only',
      "MSG_CLEAR (TR_AC_OPBL.cs:1656) and CommPassAdd (:1847) give the bill grid's first row the day before the year starts, the date a loaded opening's rows show, so VchDate of row 1 is not blank on a clean screen nor after a party with no opening is chosen (U207, C5-15)",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const year = (await (await page.request.get('/api/me')).json()).coYear;
        const [{ expected }] = await ctx.rows(
          `SELECT (y."OP_DATE"::date - 1)::text expected FROM "YEAR_MAST" y WHERE y.tenant_id=$1 AND y."CO_CODE"='01' AND y."CO_YEAR"=$2`,
          year,
        );
        assert.match(expected, /^\d{4}-\d{2}-\d{2}$/);
        await openScreen(page);
        const date = page.getByLabel('VchDate row 1', { exact: true });
        await page.waitForFunction((want) => {
          const shown = document.querySelector('[aria-label="VchDate row 1"]')?.value ?? '';
          return shown === want.split('-').reverse().join('/');
        }, expected);
        await pickParty(page, PARTY.code);
        assert.equal(
          isoOfBox(await date.inputValue()),
          expected,
          'a party with no opening keeps it',
        );
        return {
          observation: `VchDate of row 1 is ${expected} on a clean screen and after ${PARTY.code} was chosen`,
          expected,
        };
      },
    ),
    C(
      'keyboard.alt-s',
      'T17',
      'mutation',
      'TR_AC_OPBL BtnSave is "&Save" (:1456): Alt+S saves the opening',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await openScreen(page);
          await pickParty(page, PARTY.code);
          await fillHeads(page, { amount: '50' });
          const response = await save(page, () => page.keyboard.press('Alt+s'));
          assert.equal(response.status(), 200);
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          const op = await opData(ctx);
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg]),
            [[50, 'C']],
          );
          return {
            observation: 'Alt+S saved 50 Cr',
            expected: 'saved',
            database: { op },
            downstream: { saved: true },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'journey.balance-on-receipt',
      'T18',
      'mutation',
      'DC_Main.MsAcBal reads AC_DATA: the opening legs make the party balance on the Cash Received screen show the opening once',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await enter(page, { amount: '25000', sign: 'D' });
          await page.goto('/txn/receipt');
          const party = page.getByLabel('Line 1 party', { exact: true });
          await party.waitFor();
          // The balance is read 300 ms after the code stops changing (PartyBalance, G182), which a slow lookup can outlast:
          // the wait starts before the code is typed, so that read is not missed.
          const balanceRead = page.waitForResponse((r) =>
            isApi(r, 'GET', `/party/${PARTY.code}/balance`),
          );
          await party.fill(PARTY.code);
          await party.locator('xpath=..').getByText(PARTY.code, { exact: true }).first().waitFor();
          await party.press('Enter');
          await balanceRead;
          // The label under the grid (LOpAmt, TR_CASH.cs:2275-2289): the figure as 0.00, then "Dr Amt" for a debit balance.
          const [{ bal }] = await ctx.rows(
            `SELECT coalesce(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),0)::float bal FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            PARTY.code,
          );
          assert.ok(bal > 0, `the opening is a debit balance: ${bal}`);
          const balance = `${bal.toFixed(2)} : Dr Amt`;
          await page
            .getByTestId('cash-grid-party-balance')
            .getByText(balance, { exact: true })
            .waitFor();
          return {
            observation: `Cash Received shows ${balance}, the party's ledger balance with the opening counted once`,
            expected: 'the AC_DATA balance, not that balance plus the opening again',
            database: { legs: legShape(await legs(ctx)) },
            downstream: { receiptBalance: balance },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    // ---- WP-M1F: B110 (locked Party Code, clear after save), U109 (keyboard order), U104 (initial focus) ----------
    C(
      'focus.initial-party-code',
      'T17',
      'read-only',
      'TR_AC_OPBL.cs:2248 CurActCtrl = tAcCode, :2263 _Activated sets ActiveControl to it and CLEAR_DATA ends with tAcCode.Focus() (:2523): the form opens with the cursor in Party Code and no list open (U104)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        await focusIs(page, 'Party Code');
        await ctx.shot(page, 'party-opening-1366');
        assert.equal(
          await page.locator('[data-lookup-open]').count(),
          0,
          'the desktop opens its help only when Enter finds no account for the code: no list opens over the grid',
        );
        // Reached from the sidebar, the clicked link holds the focus; the screen takes it, as the desktop form does.
        await page.goto('/dashboard');
        await page.locator('nav a[href="/txn/ac-opbl"]').first().click();
        await page.getByRole('heading', { name: 'Party Opening', exact: true }).waitFor();
        await focusIs(page, 'Party Code');
        return {
          observation: 'the cursor is in Party Code after a load and after the sidebar link',
          expected: 'focus: Party Code',
        };
      },
    ),
    C(
      'lock.party-code-after-load',
      'T04',
      'mutation',
      'TR_AC_OPBL.cs:2621-2622 DISPLAY_DATA ends with EntryMode "E" and tAcCode.ReadOnly = true, so a loaded opening cannot be saved under another party (B110); Cancel (CLEAR_DATA, :2474-2524) blanks the code and puts the cursor in it',
      async (ctx) => {
        const OTHER = PARTIES.local.code;
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const amountsOf = (code) =>
          ctx.rows(
            `SELECT coalesce("OP_AMT",0)::float amt FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            code,
          );
        try {
          await enter(page, { amount: '900', sign: 'D' });
          await openScreen(page);
          await pickParty(page, PARTY.code);
          const code = page.getByLabel('Party Code', { exact: true });
          assert.equal(
            await code.evaluate((el) => el.readOnly),
            true,
            'the loaded opening keeps its party',
          );
          await ctx.shot(page, 'locked-code');
          // Typing and F1 change nothing: no other code reaches the box and no list opens over it.
          await code.click();
          await page.keyboard.type(OTHER);
          await page.keyboard.press('F1');
          assert.equal(await code.inputValue(), PARTY.code);
          assert.equal(await page.locator('[data-lookup-open]').count(), 0);
          // The save carries the loaded party and copies nothing to the other one.
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          assert.equal(response.request().postDataJSON().acCode, PARTY.code);
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          assert.deepEqual(await amountsOf(OTHER), [], 'no opening was copied to the other party');
          assert.deepEqual(await amountsOf(PARTY.code), [{ amt: 900 }]);
          // Cancel clears the loaded opening and unlocks the code.
          await pickParty(page, PARTY.code);
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Party Code"]')?.value === '',
          );
          const after = {
            readOnly: await code.evaluate((el) => el.readOnly),
            amount: await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
          };
          assert.deepEqual(after, { readOnly: false, amount: '' });
          await focusIs(page, 'Party Code');
          return {
            observation: `typing ${OTHER} into the loaded ${PARTY.code} did nothing; the save wrote ${PARTY.code} only; Cancel unlocked the code`,
            expected: 'Party Code read-only while an opening is loaded; no copy to another party',
            database: { other: await amountsOf(OTHER), loaded: await amountsOf(PARTY.code) },
            downstream: { after },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'lookup.opening-list-row',
      'T04',
      'mutation',
      'TR_AC_OPBL.cs:3250-3256 MSG_AC_DoubleClick: a row of the opening list loads that party (DISPLAY_DATA) and leaves the cursor in Party Code, which is read-only once an opening is loaded (:2622)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await enter(page, { amount: '650', sign: 'D' });
          const row = listRow(page);
          const [response] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${PARTY.code}`)),
            row.click(),
          ]);
          assert.equal(response.status(), 200);
          await page.waitForFunction(
            () => document.getElementById('opening-amount')?.value === '650.00',
          );
          await focusIs(page, 'Party Code');
          const code = page.getByLabel('Party Code', { exact: true });
          assert.equal(await code.inputValue(), PARTY.code);
          assert.equal(await code.evaluate((el) => el.readOnly), true);
          return {
            observation: `the list row of ${PARTY.code} loaded 650.00, the code is locked and holds the cursor`,
            expected: 'opening shown, Party Code read-only with the focus',
            database: { op: await opData(ctx) },
            downstream: { shown: '650.00', codeLocked: true },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'save.clears-the-form',
      'T07',
      'mutation',
      'TR_AC_OPBL.cs:2830-2831: after "Data Are Saved." the form runs CLEAR_DATA (:2474-2524): every text box blank, the three combos on Cr, the bill grid cleared to one blank row, the opening list read again and the cursor in Party Code (B110)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await openScreen(page);
          await pickParty(page, PARTY.code);
          const cell = (name, row) => page.getByLabel(`${name} row ${row}`, { exact: true });
          await cell('VchNo', 1).fill('00041');
          await cell('BillNo', 1).fill('B41');
          await cell('ItType', 1).selectOption('A');
          await cell('Amount', 1).fill('4100');
          await cell('Cr/Dr', 1).selectOption('D');
          // Amount and Cr/Dr are the grid's last columns: the section is scrolled to the right until the screen clears.
          const billsPanel = page.getByRole('region', { name: 'Bill-wise opening' });
          assert.ok(
            await billsPanel.evaluate((el) => el.scrollLeft > 0),
            'the wide grid was scrolled',
          );
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          const code = page.getByLabel('Party Code', { exact: true });
          const heads = ['Opening Amount', 'Opening Gold Fine', 'Opening Silver Fine'];
          const shown = {
            code: await code.inputValue(),
            codeReadOnly: await code.evaluate((el) => el.readOnly),
            heads: await Promise.all(
              heads.map((label) => page.getByLabel(label, { exact: true }).inputValue()),
            ),
            signs: await Promise.all(
              heads.map((label) =>
                page.getByLabel(`${label} Cr or Dr`, { exact: true }).inputValue(),
              ),
            ),
            vchNo: await cell('VchNo', 1).inputValue(),
            billAmount: await cell('Amount', 1).inputValue(),
            billRows: await page.getByLabel(/^VchNo row \d+$/).count(),
            billsScrollLeft: await billsPanel.evaluate((el) => el.scrollLeft),
          };
          assert.deepEqual(shown, {
            code: '',
            codeReadOnly: false,
            heads: ['', '', ''],
            signs: ['C', 'C', 'C'],
            vchNo: '',
            billAmount: '',
            billRows: 1,
            billsScrollLeft: 0,
          });
          await focusIs(page, 'Party Code');
          await ctx.shot(page, 'cleared-after-save');
          // The opening was saved: the table, the bill row and the list show it, and picking the party shows it again.
          const op = await opData(ctx);
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg]),
            [[4100, 'D']],
          );
          const bills = await ctx.rows(
            `SELECT "VCH_NO" vch, "BILL_NO" bill, coalesce("ITM_AMT",0)::float amt, "ITM_SIGN" sg
               FROM "OP_DETL" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY "SR_NO"`,
            PARTY.code,
          );
          assert.deepEqual(
            bills.map((b) => [b.vch, b.bill, b.amt, b.sg]),
            [['00041', 'B41', 4100, 'D']],
          );
          const listed = listRow(page);
          await listed.getByText('4,100.00', { exact: true }).waitFor();
          await pickParty(page, PARTY.code);
          assert.equal(await cell('VchNo', 1).inputValue(), '00041');
          assert.equal(
            await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            '4100.00',
          );
          return {
            observation: `cleared: ${JSON.stringify(shown)}; saved ${JSON.stringify(op)} with bill ${JSON.stringify(bills)}`,
            expected: 'blank code, heads, signs Cr, one blank bill row, cursor in Party Code',
            database: { op, bills },
            downstream: { list: '4,100.00 Dr', reopened: '00041' },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'keyboard.party-code-then-bill-grid',
      'T17',
      'mutation',
      'TR_AC_OPBL.cs tab order: Party Code (TabIndex 0, :1229), the bill grid (1, :1388), Opening Amount to Cr/Dr silver (2-7, :1317-1367), Save (8, :1455); Enter in Party Code loads the party and puts the cursor in the grid, row 1 VchNo (:3016-3030); Enter on a blank VchNo leaves the grid for Opening Amount (:3088-3094) (U109)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await openScreen(page);
          const order = await page.evaluate(() =>
            [...document.querySelectorAll('main input, main select, main button')]
              .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0)
              .map((el) => el.getAttribute('aria-label') || el.id || el.textContent.trim()),
          );
          const chain = [
            'Party Code',
            'VchNo row 1',
            'Cr/Dr row 1',
            'opening-amount',
            'Opening Amount Cr or Dr',
            'opening-gold',
            'Opening Gold Fine Cr or Dr',
            'opening-silver',
            'Opening Silver Fine Cr or Dr',
            'Save',
          ];
          const at = chain.map((name) => order.indexOf(name));
          assert.ok(
            at.every((p, i) => p >= 0 && (i === 0 || p > at[i - 1])),
            `tab order ${chain.join(' > ')} in ${JSON.stringify(order)}`,
          );
          // Tab from Party Code enters the grid; Enter on its blank VchNo goes to Opening Amount; Shift+Tab comes back.
          await page.getByLabel('Party Code', { exact: true }).focus();
          await page.keyboard.press('Tab');
          await focusIs(page, 'VchNo row 1');
          await page.keyboard.press('Enter');
          await focusIs(page, 'opening-amount');
          await page.keyboard.press('Shift+Tab');
          await focusIs(page, 'Cr/Dr row 1');
          // Enter in Party Code (a party without an opening) loads it and enters the grid.
          await pickParty(page, PARTY.code);
          await focusIs(page, 'VchNo row 1');
          // A party with an opening is loaded locked; Enter in the locked code enters the grid again.
          await fillHeads(page, { amount: '700' });
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          await pickParty(page, PARTY.code);
          await focusIs(page, 'VchNo row 1');
          await page.getByLabel('Party Code', { exact: true }).focus();
          await focusIs(page, 'Party Code');
          await page.keyboard.press('Enter');
          await focusIs(page, 'VchNo row 1');
          return {
            observation: `tab order ${chain.join(' > ')}; Tab and Enter from Party Code reach VchNo row 1; Enter on a blank VchNo reaches Opening Amount`,
            expected: 'Party Code > bill grid > heads > Save',
            database: { opening: await opData(ctx) },
            downstream: { order: at },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'field.fine-worked-out-on-leave',
      'T02',
      'read-only',
      'TR_AC_OPBL.cs:1783-1880 MSG_LeaveCell and CommPassTotal: leaving a figure works the fine out again, so 10.000 x (90 + 2) / 100 = 9.200 replaces a typed 5; the opening boxes take digits and a point only, 12 characters (:1312, :3221-3241), and Enter shows two or three places (:3101-3150)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await pickParty(page, PARTIES.local.code);
        const cell = (name) => page.getByLabel(`${name} row 1`, { exact: true });
        await cell('VchNo').fill('00061');
        await cell('ItType').selectOption('G');
        await cell('NetWt').fill('10');
        await cell('Touch').fill('90');
        await cell('West%').fill('2');
        await cell('Gold Fine').fill('5');
        await cell('Gold Fine').press('Enter');
        const fine = Number(await cell('Gold Fine').inputValue());
        assert.equal(fine, 9.2);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="Party Code"]')?.value === '',
        );
        const amount = page.locator('#opening-amount');
        await amount.focus();
        await page.keyboard.type('-1a2.5');
        assert.equal(await amount.inputValue(), '12.5');
        await page.keyboard.press('Enter');
        assert.equal(await amount.inputValue(), '12.50');
        await page.locator('#opening-gold').focus();
        await page.keyboard.type('12345678901234');
        const gold = await page.locator('#opening-gold').inputValue();
        assert.equal(gold, '123456789012');
        return {
          observation: `fine ${fine}; -1a2.5 became 12.50; fourteen digits became ${gold}`,
          expected: '9.2, 12.50, twelve digits',
        };
      },
    ),
    C(
      'field.net-from-gross-on-leave',
      'T02',
      'read-only',
      'B272: TR_AC_OPBL.cs:1816-1822 MSG_LeaveCell: a blank NetWt takes the GrWt when the cursor leaves GrWt, not while it is typed; a NetWt already there stays',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await pickParty(page, PARTIES.local.code);
        const cell = (name) => page.getByLabel(`${name} row 1`, { exact: true });
        await cell('VchNo').fill('00062');
        await cell('GrWt').focus();
        await page.keyboard.type('10');
        assert.equal(Number(await cell('NetWt').inputValue()), 0, 'nothing while typing');
        await page.keyboard.press('Enter');
        const net = await cell('NetWt').inputValue();
        assert.equal(Number(net), 10);
        await cell('GrWt').focus();
        await cell('GrWt').fill('12');
        await page.keyboard.press('Enter');
        assert.equal(Number(await cell('NetWt').inputValue()), 10, 'a net already there stays');
        return { observation: `GrWt 10 gave NetWt ${net} on leaving the cell`, expected: 10 };
      },
    ),
    C(
      'grid.column-setup',
      'T03',
      'read-only',
      "TR_AC_OPBL.cs:1634-1650 MSG_CLEAR: a COL_MAST row of book AC_OPBL with YES_NO 'N' hides its column and COL_NEW_NAME is the caption; Enter passes the hidden column",
      async (ctx) => {
        const saved = await ctx.rows(
          `SELECT row_id::text id,"COL_NEW_NAME" caption,"YES_NO" shown FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='AC_OPBL' AND "COL_NAME" IN ('Days','Touch')`,
        );
        const own = saved.length === 0;
        try {
          if (own)
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO") VALUES ($1,'01','AC_OPBL','Days','Days','N'),($1,'01','AC_OPBL','Touch','Purity','Y')`,
              ctx.tenantId,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "COL_MAST" SET "YES_NO"=CASE WHEN "COL_NAME"='Days' THEN 'N' ELSE 'Y' END,"COL_NEW_NAME"=CASE WHEN "COL_NAME"='Days' THEN 'Days' ELSE 'Purity' END WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='AC_OPBL' AND "COL_NAME" IN ('Days','Touch')`,
              ctx.tenantId,
            );
          const { page } = await ctx.session();
          await openScreen(page);
          await page.getByRole('columnheader', { name: 'Purity', exact: true }).waitFor();
          await pickParty(page, PARTIES.local.code);
          const heads = await page
            .getByRole('region', { name: 'Bill-wise opening' })
            .locator('thead th')
            .allInnerTexts();
          assert.ok(!heads.some((h) => h.trim().toLowerCase() === 'days'), heads.join(','));
          await page.getByLabel('BillNo row 1', { exact: true }).focus();
          await page.keyboard.press('Enter');
          await focusIs(page, 'Item Name row 1');
          return {
            observation: `columns ${heads.join(', ')}; Enter on BillNo went to Item Name`,
            expected: 'no Days, Touch shown as Purity',
          };
        } finally {
          if (own)
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='AC_OPBL' AND "COL_NAME" IN ('Days','Touch')`,
              ctx.tenantId,
            );
          for (const row of saved)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "COL_MAST" SET "COL_NEW_NAME"=$3,"YES_NO"=$4 WHERE tenant_id=$1 AND row_id=$2::bigint`,
              ctx.tenantId,
              row.id,
              row.caption,
              row.shown,
            );
        }
      },
    ),
    C(
      'keyboard.bill-grid-enter-flow',
      'T17',
      'read-only',
      "TR_AC_OPBL.cs:3111-3130 TEXT_ENTRY_KeyDown column 18: Enter on the last row adds a row and puts the cursor in the new row's VchNo, on any other row it goes to the next row's VchNo; every column before it takes the cursor in turn (U109)",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await focusIs(page, 'VchNo row 1');
        await page.keyboard.type('00051');
        const columns = [
          'VchNo',
          'VchDate',
          'BillNo',
          'Days',
          'Item Name',
          'ItType',
          'GrWt',
          'NetWt',
          'GhtWt',
          'Touch',
          'West%',
          'Gold Fine',
          'Silver Fine',
          'DmPcs',
          'DmWt',
          'DmAmt',
          'Amount',
          'Cr/Dr',
        ];
        for (const column of columns.slice(1)) {
          await page.keyboard.press('Enter');
          await focusIs(page, `${column} row 1`);
          // ItType and Cr/Dr start empty and Enter does not leave them empty (:3061-3073).
          const refusal = {
            ItType: 'Please insert ItmType  G = Gold S = Silver Or A = Amount and try',
            'Cr/Dr': 'Please Enter C or D and Try Again...',
          }[column];
          if (!refusal) continue;
          const list = page.getByLabel(`${column} row 1`, { exact: true });
          assert.equal(await list.inputValue(), '');
          await page.keyboard.press('Enter');
          await page.locator('.msg.err').filter({ hasText: refusal.trim() }).waitFor();
          await focusIs(page, `${column} row 1`);
          await list.selectOption(column === 'ItType' ? 'G' : 'D');
        }
        const rows = () => page.getByLabel(/^VchNo row \d+$/).count();
        assert.equal(await rows(), 1);
        await page.keyboard.press('Enter');
        await focusIs(page, 'VchNo row 2');
        assert.equal(await rows(), 2, 'Enter on the last Cr/Dr added one row');
        // The new row takes the ItType of the row above (CommPassAdd, :1841-1851); its Cr/Dr is empty.
        assert.equal(await page.getByLabel('ItType row 2', { exact: true }).inputValue(), 'G');
        assert.equal(await page.getByLabel('Cr/Dr row 2', { exact: true }).inputValue(), '');
        // Enter on Cr/Dr of a row that is not the last goes to the next row and adds none.
        await page.getByLabel('Cr/Dr row 1', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await focusIs(page, 'VchNo row 2');
        assert.equal(await rows(), 2);
        return {
          observation:
            'Enter walked the 18 columns of row 1 and added row 2 with the cursor in its VchNo',
          expected: 'VchNo > ... > Amount > Cr/Dr > next row VchNo',
        };
      },
    ),
    C(
      'keyboard.esc-from-the-bill-grid',
      'T17',
      'read-only',
      'TR_AC_OPBL.cs:2920-2945 TR_AC_OPBL_KeyDown (KeyPreview): Esc closes the form when nothing changed, otherwise leaves the grid and puts the cursor on Save; the cursor is in the grid once the code is entered (:3016-3030)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await focusIs(page, 'VchNo row 1');
        // A changed bill row: Esc keeps the screen and the cursor goes to Save.
        await page.keyboard.type('00061');
        await page.keyboard.press('Escape');
        await focusIs(page, 'Save');
        assert.equal(new URL(page.url()).pathname, '/txn/ac-opbl');
        // Nothing changed: Esc from the grid closes the screen.
        await page.goto('/dashboard');
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await focusIs(page, 'VchNo row 1');
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => url.pathname !== '/txn/ac-opbl');
        return {
          observation:
            'Esc from the grid: Save focused after a change, the screen closed without one',
          expected: 'Esc follows the changed state, from the grid too',
        };
      },
    ),
    // ---- PR 349 review: a failed load, Enter in the locked code, a pick from the help list -------------------------
    C(
      'lookup.load-failure-keeps-the-loaded-party',
      'T14',
      'mutation',
      "TR_AC_OPBL.cs:2621-2622 DISPLAY_DATA: the code on the screen is the code of the opening shown (the desktop reads a local database and has no failed read to copy). Web: when the read of the next party fails (a database read fault on OP_DATA), party A stays on screen under A's own code, locked, and Save posts A and leaves B as it was",
      async (ctx) => {
        const OTHER = PARTIES.local.code;
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await enter(page, { amount: '480', sign: 'C' }, OTHER);
          await enter(page, { amount: '900', sign: 'D' });
          await openScreen(page);
          await pickParty(page, PARTY.code);
          const code = page.getByLabel('Party Code', { exact: true });
          const row = listRow(page, OTHER);
          await row.waitFor();
          // A's opening is loaded and its code locked, so a row of the opening list is the way to ask for B.
          const fault = await withReadFault(ctx, 'OP_DATA', async () => {
            const [response] = await Promise.all([
              page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${OTHER}`)),
              row.click(),
            ]);
            await page.locator('.msg.err').waitFor();
            return response.status();
          });
          assert.equal(fault.fired, true, 'the read fault fired inside the read of the opening');
          assert.ok(fault.result >= 400, `the read of ${OTHER} failed (answered ${fault.result})`);
          const shown = {
            code: await code.inputValue(),
            codeReadOnly: await code.evaluate((el) => el.readOnly),
            amount: await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            sign: await page.getByLabel('Opening Amount Cr or Dr', { exact: true }).inputValue(),
          };
          await ctx.shot(page, 'load-failure-keeps-the-loaded-party');
          assert.deepEqual(
            shown,
            { code: PARTY.code, codeReadOnly: true, amount: '900.00', sign: 'D' },
            "the failed read of B leaves A's opening under A's code",
          );
          // Save posts the party that is shown: A again, and B keeps its own opening.
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          assert.equal(response.request().postDataJSON().acCode, PARTY.code);
          await page.getByText('Data Are Saved.', { exact: true }).waitFor();
          const op = await opData(ctx);
          const other = await opData(ctx, OTHER);
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg]),
            [[900, 'D']],
          );
          assert.deepEqual(
            other.map((r) => [r.amt, r.osg]),
            [[480, 'C']],
            "B's opening was not replaced by A's",
          );
          return {
            observation: `the read of ${OTHER} answered ${fault.result}; the screen kept ${JSON.stringify(shown)}; the save posted ${PARTY.code}`,
            expected: `${PARTY.code} on screen, locked, saved under ${PARTY.code}; ${OTHER} unchanged`,
            database: { op, other },
            downstream: { shown, savedAcCode: PARTY.code },
          };
        } finally {
          await removeOpening(page);
          await removeOpening(page, OTHER);
        }
      },
    ),
    C(
      'keyboard.enter-in-locked-code-rereads-the-party',
      'T17',
      'mutation',
      'TR_AC_OPBL.cs:2959-3030 tAcCode_KeyDown: Enter in Party Code reads the account, runs DISPLAY_DATA() again and then enters the grid, also in the read-only code of a loaded opening (:2622): what was typed since the load is discarded and the cursor goes to row 1 VchNo (U109)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await enter(page, { amount: '700', sign: 'D' });
          await openScreen(page);
          await pickParty(page, PARTY.code);
          await focusIs(page, 'VchNo row 1');
          // Edits that are not saved: a bill row, which also takes over the heads (the head is the row's total).
          const cell = (name) => page.getByLabel(`${name} row 1`, { exact: true });
          await cell('VchNo').fill('00071');
          await cell('Amount').fill('123');
          await page.waitForFunction(
            () => document.getElementById('opening-amount')?.value === '123.00',
          );
          const code = page.getByLabel('Party Code', { exact: true });
          await code.focus();
          const [response] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${PARTY.code}`)),
            page.keyboard.press('Enter'),
          ]);
          assert.equal(response.status(), 200, 'Enter read the party again');
          await page.waitForFunction(
            () => document.getElementById('opening-amount')?.value === '700.00',
          );
          await focusIs(page, 'VchNo row 1');
          const shown = {
            vchNo: await cell('VchNo').inputValue(),
            billAmount: await cell('Amount').inputValue(),
            head: await page.getByLabel('Opening Amount', { exact: true }).inputValue(),
            sign: await page.getByLabel('Opening Amount Cr or Dr', { exact: true }).inputValue(),
            codeReadOnly: await code.evaluate((el) => el.readOnly),
            billRows: await page.getByLabel(/^VchNo row \d+$/).count(),
          };
          assert.deepEqual(shown, {
            vchNo: '',
            billAmount: '',
            head: '700.00',
            sign: 'D',
            codeReadOnly: true,
            billRows: 1,
          });
          const op = await opData(ctx);
          const [{ n: savedBills }] = await ctx.rows(
            `SELECT count(*)::int n FROM "OP_DETL" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            PARTY.code,
          );
          assert.deepEqual(
            op.map((r) => [r.amt, r.osg]),
            [[700, 'D']],
          );
          assert.equal(savedBills, 0, 'the edits were never saved');
          return {
            observation: `Enter in the locked ${PARTY.code} read it again: ${JSON.stringify(shown)}, cursor in row 1 VchNo`,
            expected: 'unsaved edits discarded, the saved opening shown, cursor in the grid',
            database: { op, savedBills },
            downstream: { shown },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'keyboard.help-pick-stays-in-party-code',
      'T17',
      'mutation',
      'TR_AC_OPBL.cs:3007-3014 tAcCode_KeyDown: a party chosen in the help list is loaded (DISPLAY_DATA) and the cursor stays in Party Code (tAcCode.Focus(); return); only Enter on a code that exists goes on to the grid (:3015-3030), the second Enter (U109)',
      async (ctx) => {
        const OTHER = PARTIES.local.code;
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // A part of a code is no account: the list opens, and Enter on its row is a pick from the help.
        const pickFromHelp = async (party) => {
          const box = page.getByLabel('Party Code', { exact: true });
          await box.fill(party.slice(0, 5));
          await box.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
          // Down and up: the operator chooses the first row (B273: Enter alone takes only an exact code).
          await box.press('ArrowDown');
          await box.press('ArrowUp');
          const [response] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${party}`)),
            box.press('Enter'),
          ]);
          await settle(page);
          return response.json();
        };
        // The second Enter: the code exists now, so the party is read again and the cursor enters the grid.
        const enterOnTheCode = async (party) => {
          await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/ac-opbl/${party}`)),
            page.keyboard.press('Enter'),
          ]);
          await focusIs(page, 'VchNo row 1');
        };
        try {
          await enter(page, { amount: '820', sign: 'D' });
          await openScreen(page);
          // A party with an opening: loaded and locked, the cursor still in Party Code.
          const withOpening = await pickFromHelp(PARTY.code);
          assert.equal(withOpening.exists, true);
          await page.waitForFunction(
            () => document.getElementById('opening-amount')?.value === '820.00',
          );
          await settle(page);
          const afterPick = {
            focus: await focusedName(page),
            locked: await page
              .getByLabel('Party Code', { exact: true })
              .evaluate((el) => el.readOnly),
            listOpen: await page.locator('[data-lookup-open]').count(),
          };
          await ctx.shot(page, 'help-pick-stays-in-party-code');
          assert.deepEqual(afterPick, { focus: 'Party Code', locked: true, listOpen: 0 });
          await enterOnTheCode(PARTY.code);
          // A party without an opening: not locked, the cursor still in Party Code, the second Enter enters the grid.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await focusIs(page, 'Party Code');
          const without = await pickFromHelp(OTHER);
          assert.equal(without.exists, false);
          assert.equal(await focusedName(page), 'Party Code');
          assert.equal(
            await page.getByLabel('Party Code', { exact: true }).evaluate((el) => el.readOnly),
            false,
          );
          await enterOnTheCode(OTHER);
          return {
            observation: `a pick from the help list left the cursor in Party Code (${JSON.stringify(afterPick)}); the second Enter entered the grid; the same with ${OTHER}, which has no opening`,
            expected: 'help pick: cursor stays in Party Code; Enter on the code: row 1 VchNo',
            database: { op: await opData(ctx), other: await opData(ctx, OTHER) },
            downstream: { afterPick },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    C(
      'u268.enter-walks-the-cr-dr-lists',
      'T17',
      'mutation',
      'U268: nOpAmt, nOpGoldFine and nOpSilverFine send Tab on Enter (TR_AC_OPBL.cs:3101-3150); cboAmt and cboGold send Tab (:3152-3170), and cboSilver enables and focuses Save (:3172-3181). So Enter walks Opening Amount > Cr/Dr > Opening Gold Fine > Cr/Dr > Opening Silver Fine > Cr/Dr > Save. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await removeOpening(page);
        await openScreen(page);
        await pickParty(page, PARTY.code);
        await page.locator('#opening-amount').focus();
        await page.keyboard.type('500');
        const walk = ['opening-amount'];
        for (const name of [
          'Opening Amount Cr or Dr',
          'opening-gold',
          'Opening Gold Fine Cr or Dr',
          'opening-silver',
          'Opening Silver Fine Cr or Dr',
          'Save',
        ]) {
          if (name === 'opening-gold') {
            await page.keyboard.press('Enter');
            await focusIs(page, name);
            await page.keyboard.type('8.797');
          } else {
            await page.keyboard.press('Enter');
            await focusIs(page, name);
          }
          walk.push(name);
        }
        await ctx.shot(page, 'walk');
        const response = await save(page, () => page.keyboard.press('Enter'));
        assert.equal(response.status(), 200, await response.text());
        await page.getByText('Data Are Saved.', { exact: true }).waitFor();
        const rows = await opData(ctx);
        try {
          return {
            observation: `Enter walk ${walk.join(' > ')}; saved by Enter on Save`,
            expected: 'the desktop walk through the three Cr/Dr lists to Save',
            database: { opData: rows },
            downstream: { walk },
          };
        } finally {
          await removeOpening(page);
        }
      },
    ),
    hiddenColumnCase(C, {
      ...{ grid: 'AC_OPBL', table: 'OP_DETL', source: 'TR_AC_OPBL.cs:1634-1650' },
      cell: 'BillNo row 1',
      enter: async (page) => {
        await openScreen(page);
        await pickParty(page, PARTY.code);
        const cell = (label) => page.getByLabel(`${label} row 1`, { exact: true });
        await cell('VchNo').fill('00010');
        await cell('BillNo').fill('C10');
        await cell('Item Name').fill('C10 ITEM');
        await cell('ItType').selectOption('A');
        await cell('Amount').fill('30000');
        await cell('Cr/Dr').selectOption('D');
      },
      open: async (page) => {
        await openScreen(page);
        await pickParty(page, PARTY.code);
      },
      save: (page) => save(page),
      number: () => PARTY.code,
      rows: (ctx, code) =>
        ctx.rows(
          `SELECT * FROM "OP_DETL" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY "SR_NO"`,
          code,
        ),
      leave: (page) => removeOpening(page),
    }),
    ...partyOpeningC3Cases({ C, openScreen, pickParty, save, opData, removeOpening, PARTY }),
  ],
};
