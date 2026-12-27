import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import {
  as,
  C,
  ITEM,
  PARTY,
  button,
  COMPLETE,
  dropItemStock,
  dropParty,
  exec,
  openScreen,
  runDataset,
  seedItemStock,
  seedParty,
  withNextYears,
} from './balanceTransferShared.mjs';

/**
 * Balance TrFr cases that need the session in the Transfer Year. The operator opens the carried year the way the
 * desktop does (a company opened on the new year, MS_OPNCOMP) or with the header's Financial year switch
 * (Shell.tsx switchContext); the harness `switchYear` presses that header control, accepts its confirmation and waits
 * for the reload. Each case uses a login slot of its own, because the switch moves the server-side session.
 *
 * Expected figures come from the seed: P1 5000.00 Cr, 1200.50 Dr and 300.25 Dr up to the closing date
 * (BtmSchm.cs:2786 closing = Σ(CR − DR) to the closing date) = 3499.25 Cr; item E2EBI 10 in, 4 out, 6 pcs,
 * 60.300 / 58.950 (BtmSchm.cs:2933-2994).
 */
const P1 = PARTY;
const P2 = { code: 'E2EBT2', name: 'E2E BALANCE TRFR PARTY TWO' };
// An income account (AC_MAIN_GR 3, in no account group): Balance TrFr does not carry it (BtmSchm.cs:2768-2786).
const INCOME = { code: 'E2EBTI', name: 'E2E BT INCOME' };
const PAYMENT = 3000;
const SALE_LINE = { pcs: '2', gross: '20', net: '19.6', touch: '91.6', rate: '50' };

const cellOf = (page, row, column) =>
  page.locator(`[data-grid-row="${row}"][data-grid-column="${column}"] input`).first();
const num = (text) => Number(String(text).replace(/[^0-9.-]/g, ''));

async function admin(ctx, slot) {
  return ctx.session(as(USERS.admin.user, slot));
}

/** Ledger Report (RP_LEDR) detail of one account from `from`: the opening tile and the voucher rows. */
async function ledgerDetail(page, code, from, to) {
  await page.goto('/reports/account-ledger');
  await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
  // The screen fills the Account Summary itself on open (G203); the Run below is then the detail's.
  await page.getByTestId('ledger-summary-grid').waitFor();
  await page.locator('#al-view').selectOption('detail');
  await page.getByLabel('Account', { exact: true }).fill(code);
  await page.locator('#al-from').fill(from);
  await page.locator('#al-to').fill(to);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const tile = (caption) => page.locator('.tile', { hasText: caption }).locator('.kpi').first();
  await tile('Opening Amt').waitFor();
  // A balance reads as a size with its side, "3,499.25 Cr" or "40.00 Dr", never a minus sign (RP_LEDR.cs:7038-7042):
  // here Cr is positive and Dr negative.
  const signed = (text) => (/\bDr\s*$/.test(text) ? -num(text) : num(text));
  // The first row of the grid is the Op Balance row when anything precedes From (RP_LEDR.cs:7023-7083); the entries
  // of the period are the rows after it.
  const rows = [];
  let opBalance = null;
  for (const row of await page.locator('table.grid tbody tr').all()) {
    const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
    if (cells.length < 9) continue;
    if (cells[1] === 'Op Balance') opBalance = cells;
    else rows.push(cells);
  }
  return {
    opening: signed(await tile('Opening Amt').innerText()),
    closing: signed(await tile('Closing Amt').innerText()),
    opBalance,
    rows,
  };
}

/**
 * Ledger Report (RP_LEDR) summary: the accounts listed, as [name, Dr Amt, Cr Amt]. The summary reads every leg through
 * today whatever the From and To boxes hold (RP_LEDR.cs:6417, :6426 `A.VCH_DATE <= MsSysDate`); the helper fills them as
 * an operator would, and a case that needs a leg in the summary dates it on or before today.
 */
async function ledgerSummary(page, from, to) {
  await page.goto('/reports/account-ledger');
  await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
  // The screen fills the Account Summary itself on open (G203); the Run below reads it again with the boxes as typed.
  await page.getByTestId('ledger-summary-grid').waitFor();
  await page.locator('#al-view').selectOption('summary');
  await page.locator('#al-from').fill(from);
  await page.locator('#al-to').fill(to);
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/account-ledger'),
    page.getByRole('button', { name: 'Run', exact: true }).click(),
  ]);
  await page.locator('table.grid tbody tr').first().waitFor();
  const rows = [];
  for (const row of await page.locator('table.grid tbody tr').all()) {
    const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
    if (cells.length >= 9) rows.push([cells[1], num(cells[3]), num(cells[4])]);
  }
  return rows;
}

const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * A payment to the party through Payment (TR_CASH, book kind P), dated inside the Transfer Year. A payment debits the
 * party: against a carried 3499.25 Cr (the shop owes the party) it leaves 499.25 Cr. A receipt would credit the party
 * (TR_CASH.cs posts the party Cr on a receipt), which is why the frozen figures are reached with a payment.
 */
export async function postPayment(page, party, amount, date) {
  await page.goto('/txn/payment');
  await page.getByLabel('Line 1 party', { exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
  const input = page.getByLabel('Line 1 party', { exact: true });
  await input.fill(party);
  await input.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
  await input.press('Enter');
  await page.getByLabel('Voucher date', { exact: true }).fill(date);
  await page.getByLabel('Line 1 amount', { exact: true }).fill(String(amount));
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/payments(\/|$)/.test(new URL(r.url()).pathname) && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: /^Save/ }).first().click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

/** A one-line sale through Sales Invoice, dated inside the Transfer Year. Returns its voucher number. */
async function postSale(page, party, item, line, date) {
  await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales Invoice', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
  const input = page.getByPlaceholder('search accounts… (F1)').first();
  await input.fill(party);
  await input.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
  await input.press('Enter');
  // The voucher shell's typed date box takes dd/MM/yyyy (WP-A2, U08).
  await page
    .locator('.voucher-chrome input[aria-label="Date"]')
    .first()
    .fill(date.split('-').reverse().join('/'));
  await cellOf(page, 0, 0).fill(item);
  await cellOf(page, 0, 0).press('Escape');
  for (const [column, value] of [
    [2, line.pcs],
    [3, line.gross],
    [4, line.net],
    [5, line.touch],
    [6, line.rate],
  ])
    await cellOf(page, 0, column).fill(value);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
    ),
    button(page, 'Save').click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

const opData = (ctx, code) =>
  ctx.rows(
    `SELECT "CO_YEAR" yr,"OP_AMT"::float amt,"OP_SIGN" sg,"DATA_TYPE" dt,"DATA_TRFR" tr
       FROM "OP_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY "CO_YEAR","DATA_TYPE"`,
    code,
  );
const itemBalance = async (ctx) =>
  (
    await ctx.rows(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_PCS",0) ELSE -coalesce("ITM_PCS",0) END),0)::float pcs,
              round(coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_NWT",0) ELSE -coalesce("ITM_NWT",0) END),0)::numeric,3)::float net
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
      ITEM.code,
    )
  )[0];

/** Item Opening's answer is there before its grid is drawn: wait for the carried item's row. The case then asserts it. */
const itemRowDrawn = (page) =>
  page
    .waitForFunction(
      (code) =>
        [...document.querySelectorAll('input[aria-label^="ItCode row "]')].some(
          (box) => box.value === code,
        ),
      ITEM.code,
    )
    .catch(() => undefined);

export const nextYearCases = [
  C(
    'reopen.party-opening-screen-shows-carry',
    'T08',
    'mutation',
    'BtmSchm.cs:2801 OP_DATA of the Transfer Year is what TR_AC_OPBL.cs:2534-2546 reloads; saved and deleted there like any other (:2625-2840; POP-043)',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-reopen-party');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate);
        try {
          await openScreen(page);
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200, await response.text());
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          const before = await opData(ctx, P1.code);
          await switchYear(page, next[0].year);
          await page.goto('/txn/ac-opbl');
          await page.getByRole('heading', { name: 'Party Opening', exact: true }).waitFor();
          const code = page.getByLabel('Party Code', { exact: true });
          await code.fill(P1.code);
          await code.locator('xpath=..').getByText(P1.code, { exact: true }).first().waitFor();
          const [opening] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname === `/api/ac-opbl/${P1.code}`),
            code.press('Enter'),
          ]);
          assert.equal(opening.status(), 200);
          await page.waitForFunction(
            () => document.getElementById('opening-amount')?.value === '3499.25',
          );
          assert.equal(
            await page.getByLabel('Opening Amount Cr or Dr', { exact: true }).inputValue(),
            'C',
          );
          const write = async (method, label) => {
            const [answer] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname.startsWith('/api/ac-opbl') &&
                  r.request().method() === method,
              ),
              page.getByRole('button', { name: label, exact: true }).click(),
            ]);
            assert.ok(answer.ok(), await answer.text());
          };
          const load = async (shown) => {
            await page.goto('/txn/ac-opbl');
            await code.fill(P1.code);
            await code.locator('xpath=..').getByText(P1.code, { exact: true }).first().waitFor();
            await code.press('Enter');
            await page.waitForFunction(
              (v) => Number(document.getElementById('opening-amount')?.value) === v,
              shown,
            );
          };
          const from = next[0].opDate;
          const opensWith = async () =>
            (await ledgerDetail(page, P1.code, from, addDays(from, 30))).opening;
          // Saved unchanged, the balance stays.
          await write('POST', 'Save');
          const unchanged = await opensWith();
          assert.equal(unchanged, 3499.25);
          // The shop corrects it to 4000.00 Cr: the new year opens with that.
          await load(3499.25);
          await page.locator('#opening-amount').fill('4000');
          await write('POST', 'Save');
          const edited = await opData(ctx, P1.code);
          assert.deepEqual(
            edited.map((r) => [r.yr, r.amt, r.sg]),
            [[next[0].year, 4000, 'C']],
          );
          const changed = await opensWith();
          assert.equal(changed, 4000);
          await load(4000);
          await ctx.shot(page, 'carried-opening-changed');
          // Deleted, it opens with nothing.
          await write('DELETE', 'Delete');
          const deleted = await opensWith();
          assert.equal(deleted, 0);
          const after = await opData(ctx, P1.code);
          assert.deepEqual(after, []);
          // The closed year keeps its own closing.
          await switchYear(page, current);
          const closed = (await ledgerDetail(page, P1.code, clDate, clDate)).closing;
          assert.equal(closed, 3499.25);
          return {
            observation: `Party Opening shows 3499.25 Cr; the ledger opens with ${unchanged} after an unchanged save, ${changed} after the change, ${deleted} after the delete; ${current} closes at ${closed}`,
            expected: { shown: 3499.25, changed: 4000, deleted: 0, closedYear: 3499.25 },
            database: { before, edited, after },
            downstream: { unchanged, changed, deleted, closed },
          };
        } finally {
          await dropParty(ctx);
        }
      });
    },
  ),
  C(
    'reopen.item-opening-screen-shows-carry',
    'T08',
    'mutation',
    'BtmSchm.cs:2960-2994 ITM_OPBL of the Transfer Year; TR_ITM_OPBL.cs:1269-1370 lists it for the type',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-reopen-item');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedItemStock(ctx, current, clDate);
        try {
          await openScreen(page);
          const { response } = await runDataset(page, 'Item Stock');
          assert.equal(response.status(), 200, await response.text());
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          await switchYear(page, next[0].year);
          await page.goto('/txn/item-opening');
          await page.getByRole('heading', { name: 'Item Opening', exact: true }).waitFor();
          const type = page.getByLabel('Item Type', { exact: true });
          await type.selectOption('G');
          await Promise.all([
            page.waitForResponse((r) =>
              new URL(r.url()).pathname.startsWith('/api/stock/item-opening/type/G'),
            ),
            type.press('Enter'),
          ]);
          // The answer's headers are here before its rows are drawn: the grid is read once the screen says it is loaded.
          await page.getByTestId('item-opening-loaded').waitFor();
          // The type's items are listed in GR_CODE, IT_CODE order; find the carried one.
          await itemRowDrawn(page);
          let at = 0;
          for (let r = 1; r <= 40; r++) {
            const cell = page.getByLabel(`ItCode row ${r}`, { exact: true });
            if ((await cell.count()) && (await cell.inputValue()) === ITEM.code) {
              at = r;
              break;
            }
          }
          assert.ok(at > 0, 'the carried item is on the Item Opening grid');
          const at_ = async (header) =>
            page.getByLabel(`${header} row ${at}`, { exact: true }).inputValue();
          const shown = {
            pcs: Number(await at_('Pcs')),
            gross: Number(await at_('GrWt')),
            net: Number(await at_('NetWt')),
            amount: Number(await at_('ItmAmt')),
          };
          assert.deepEqual(shown, { pcs: 6, gross: 60.3, net: 58.95, amount: 300 });
          // The shop corrects it: 7 pieces, 50 g (TR_ITM_OPBL.cs:1414-1455; IOP-032).
          for (const [header, value] of [
            ['Pcs', '7'],
            ['GrWt', '50'],
            ['NetWt', '48'],
          ]) {
            const box = page.getByLabel(`${header} row ${at}`, { exact: true });
            await box.fill(value);
            await box.press('Enter');
          }
          await ctx.shot(page, 'carried-item-changed');
          const write = async (method, label) => {
            const [answer] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname === '/api/stock/item-opening/type/G' &&
                  r.request().method() === method,
              ),
              button(page, label).click(),
            ]);
            assert.equal(answer.status(), 200, await answer.text());
          };
          const closed = await itemBalance(ctx);
          assert.deepEqual(closed, { pcs: 6, net: 58.95 });
          await write('PUT', 'Save');
          // Stock on hand reads every year: the closed year's history and the correction.
          const changed = await itemBalance(ctx);
          assert.deepEqual(changed, { pcs: 7, net: 48 });
          await page.reload();
          await type.selectOption('G');
          await type.press('Enter');
          await page.getByTestId('item-opening-loaded').waitFor();
          assert.equal(Number(await at_('Pcs')), 7);
          assert.equal(Number(await at_('NetWt')), 48);
          await write('DELETE', 'Delete');
          const deleted = await itemBalance(ctx);
          assert.deepEqual(deleted, { pcs: 0, net: 0 });
          return {
            observation: `Item Opening of ${next[0].year} shows ${JSON.stringify(shown)} for ${ITEM.code}; stock ${JSON.stringify(changed)} after the change, ${JSON.stringify(deleted)} after the delete`,
            expected: { pcs: 6, gross: 60.3, net: 58.95, amount: 300 },
            database: await ctx.rows(
              `SELECT "CO_YEAR" yr,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"ITM_AMT"::float amt
                 FROM "ITM_OPBL" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
              ITEM.code,
            ),
            downstream: { shown, closed, changed, deleted },
          };
        } finally {
          await dropItemStock(ctx);
        }
      });
    },
  ),
  C(
    'journey.item-carry-two-years-running',
    'T18',
    'mutation',
    'BtmSchm.cs:2921-3002 run in two consecutive years; Ac_Stock.cs:11-17: the first carry is MAIN_STOCK of the second year, so the second carry reads it',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-journey-chain');
      return withNextYears(ctx, page, 2, async ({ current, clDate, next }) => {
        await seedItemStock(ctx, current, clDate);
        try {
          // Year N → N+1, then, in N+1, N+1 → N+2. E2EBI has no movement in N+1: its stock reaches N+2 only through the
          // opening that N+1 itself carried.
          await openScreen(page);
          const first = await runDataset(page, 'Item Stock');
          assert.equal(first.response.status(), 200, await first.response.text());
          await switchYear(page, next[0].year);
          await openScreen(page);
          const second = await runDataset(page, 'Item Stock');
          assert.equal(second.response.status(), 200, await second.response.text());
          const rows = await ctx.rows(
            `SELECT "CO_YEAR" yr,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"CARRIED_FROM" "from"
               FROM "ITM_OPBL" WHERE tenant_id=$1 AND "IT_CODE"=$2 ORDER BY "CO_YEAR"`,
            ITEM.code,
          );
          // 10 in and 4 out = 6 pcs, 100.5 - 40.2 = 60.3 gross, 98.25 - 39.3 = 58.95 net, in both years.
          const expected = [
            { yr: next[0].year, pcs: 6, gwt: 60.3, nwt: 58.95, from: current },
            { yr: next[1].year, pcs: 6, gwt: 60.3, nwt: 58.95, from: next[0].year },
          ];
          assert.deepEqual(rows, expected);
          // The second Transfer Year's Item Opening shows the item with its stock.
          await switchYear(page, next[1].year);
          await page.goto('/txn/item-opening');
          await page.getByRole('heading', { name: 'Item Opening', exact: true }).waitFor();
          const type = page.getByLabel('Item Type', { exact: true });
          await type.selectOption('G');
          await Promise.all([
            page.waitForResponse((r) =>
              new URL(r.url()).pathname.startsWith('/api/stock/item-opening/type/G'),
            ),
            type.press('Enter'),
          ]);
          await itemRowDrawn(page);
          let at = 0;
          for (let r = 1; r <= 40; r++) {
            const cell = page.getByLabel(`ItCode row ${r}`, { exact: true });
            if ((await cell.count()) && (await cell.inputValue()) === ITEM.code) {
              at = r;
              break;
            }
          }
          assert.ok(at > 0, 'the item carried two years running is on the Item Opening grid');
          const shown = {
            pcs: Number(await page.getByLabel(`Pcs row ${at}`, { exact: true }).inputValue()),
            net: Number(await page.getByLabel(`NetWt row ${at}`, { exact: true }).inputValue()),
          };
          assert.deepEqual(shown, { pcs: 6, net: 58.95 });
          return {
            observation: `Item Stock carried ${current} → ${next[0].year} → ${next[1].year}: ${ITEM.code} stays 6 pcs / 58.950 in both Transfer Years`,
            expected: { pcs: 6, net: 58.95 },
            database: rows,
            downstream: { itemOpening: shown },
          };
        } finally {
          await dropItemStock(ctx);
        }
      });
    },
  ),
  C(
    'identity.ledger-opening-line-party',
    'T16',
    'output',
    'BtmSchm.cs:2786-2801 carried closing = the Transfer Year opening; RP_LEDR opening = every entry before the From date, counted once (carriedOpening.ts)',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-identity-ledger');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate, P1, { afterVoucher: false });
        try {
          await openScreen(page);
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200, await response.text());
          await switchYear(page, next[0].year);
          const from = next[0].opDate;
          const ledger = await ledgerDetail(page, P1.code, from, addDays(from, 30));
          // 5000.00 − 1200.50 − 300.25 = 3499.25 Cr, once: the carried leg is not added to the closed year's history.
          assert.equal(ledger.opening, 3499.25);
          // The carried balance is the grid's Op Balance row, once: Cr 3,499.25, Bal 3,499.25 Cr.
          assert.deepEqual(
            [ledger.opBalance?.[5], ledger.opBalance?.[7], ledger.opBalance?.[8]],
            ['3,499.25', '3,499.25', 'Cr'],
          );
          assert.equal(ledger.rows.length, 0, 'no entry of its own in the Transfer Year yet');
          return {
            observation: `Ledger Report of ${P1.code} from ${from}: opening ${ledger.opening} Cr`,
            expected: { opening: 3499.25 },
            output: Buffer.from(JSON.stringify(ledger, null, 2)),
          };
        } finally {
          await dropParty(ctx);
        }
      });
    },
    { requiredEvidence: ['browser', 'expected', 'output'] },
  ),
  C(
    'identity.trial-balance-opening-column',
    'T16',
    'output',
    'BtmSchm.cs:2801 OP_DATA of the Transfer Year; the year-scoped Trial Balance counts the carried opening legs once',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-identity-trial');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate, P1, { afterVoucher: false });
        // P2: Cr 700.00 in year N, Dr 0.
        await seedParty(ctx, current, clDate, P2, { afterVoucher: false });
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
          ctx.tenantId,
          P2.code,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","DATA_TYPE","VCH_TYPE","LEDR_KEY")
           VALUES ($1,'01','01',$2,'JV','BT9',$3::date,$4,700,0,'A','A','JV','E2E-BT2-9')`,
          ctx.tenantId,
          current,
          clDate,
          P2.code,
        );
        try {
          await openScreen(page);
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200, await response.text());
          await switchYear(page, next[0].year);
          const [report] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/trial-balance'),
            page.goto('/reports/trial-balance'),
          ]);
          assert.equal(report.status(), 200, await report.text());
          await page.locator('table').first().waitFor();
          const find = async (code) => {
            const row = page.locator('table tbody tr', { hasText: code }).first();
            await row.waitFor();
            return (await row.locator('td').allInnerTexts()).map((t) => t.trim());
          };
          const p1 = await find(P1.code);
          const p2 = await find(P2.code);
          const amounts = (cells) => cells.map(num).filter((n) => Number.isFinite(n));
          assert.ok(amounts(p1).includes(3499.25), `P1 row ${JSON.stringify(p1)}`);
          assert.ok(amounts(p2).includes(700), `P2 row ${JSON.stringify(p2)}`);
          const body = await report.json();
          const row = (code) => body.accounts.find((a) => a.acCode === code);
          // Opening column: Cr 3499.25 and Cr 700.00 (Dr 0), counted once.
          assert.deepEqual([row(P1.code).dr, row(P1.code).cr], [0, 3499.25]);
          assert.deepEqual([row(P2.code).dr, row(P2.code).cr], [0, 700]);
          return {
            observation: `Trial Balance ${next[0].year}: ${P1.code} Cr 3499.25, ${P2.code} Cr 700.00`,
            expected: { [P1.code]: { dr: 0, cr: 3499.25 }, [P2.code]: { dr: 0, cr: 700 } },
            output: Buffer.from(JSON.stringify({ p1, p2 }, null, 2)),
          };
        } finally {
          await dropParty(ctx, P1);
          await dropParty(ctx, P2);
        }
      });
    },
    { requiredEvidence: ['browser', 'expected', 'output'] },
  ),
  C(
    'identity.ledger-summary-income-accounts-start-at-zero',
    'T16',
    'output',
    'BtmSchm.cs:2768-2786 Balance TrFr carries AC_MAIN_GR < 3 only; MS_YEAR.cs:1403-1406 the new year starts the other accounts at zero; RP_LEDR Summary and Detail opening',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-identity-summary');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate, P1, { afterVoucher: false });
        await exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR") VALUES ($1,'01','01',$2,$3,'E2EI','3')`,
          INCOME.code,
          INCOME.name,
        );
        await exec(
          ctx,
          `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","DATA_TYPE","VCH_TYPE","LEDR_KEY")
           VALUES ($1,'01','01',$2,'JV','BTI1',$3::date,$4,1000,0,'A','A','JV','E2E-BTI-1')`,
          current,
          `${current.slice(0, 4)}-06-01`,
          INCOME.code,
        );
        // The summary reads every leg through today (RP_LEDR.cs:6417), and this year closes after today, so a leg dated
        // later would be left out. Those legs move to today: the carry still counts them, they are before the closing
        // date (BtmSchm.cs:2786), and the figures below are the same on every day the case runs.
        await exec(
          ctx,
          `UPDATE "AC_DATA" SET "VCH_DATE"=$2::date WHERE tenant_id=$1 AND "AC_CODE" IN ($3,$4) AND "VCH_DATE">$2::date`,
          businessToday(),
          P1.code,
          INCOME.code,
        );
        try {
          const mine = (rows) =>
            rows
              .filter(([name]) => [P1.name, INCOME.name].includes(name))
              .sort((a, b) => a[0].localeCompare(b[0]));
          // The year being closed lists both: 3499.25 Cr of the party and 1000 Cr of income.
          const closed = mine(await ledgerSummary(page, `${current.slice(0, 4)}-04-01`, clDate));
          assert.deepEqual(closed, [
            [P1.name, 0, 3499.25],
            [INCOME.name, 0, 1000],
          ]);
          await openScreen(page);
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200, await response.text());
          await switchYear(page, next[0].year);
          const from = next[0].opDate;
          const opened = mine(await ledgerSummary(page, from, addDays(from, 364)));
          // The new year lists the carried party at its closing and no income account: that one starts at zero.
          assert.deepEqual(opened, [[P1.name, 0, 3499.25]]);
          const income = await ledgerDetail(page, INCOME.code, from, addDays(from, 364));
          assert.deepEqual([income.opening, income.closing, income.rows.length], [0, 0, 0]);
          await ctx.shot(page, 'summary-new-year');
          return {
            observation: `Ledger Report summary: ${current} lists ${INCOME.name} 1000 Cr and ${P1.name} 3499.25 Cr; ${next[0].year} lists ${P1.name} 3499.25 Cr and no ${INCOME.name} (its detail opens at 0)`,
            expected: { closed, opened },
            output: Buffer.from(JSON.stringify({ closed, opened, income }, null, 2)),
          };
        } finally {
          await dropParty(ctx, INCOME);
          await dropParty(ctx, P1);
        }
      });
    },
    { requiredEvidence: ['browser', 'expected', 'output'] },
  ),
  C(
    'journey.party-carry-then-year-n1-business',
    'T18',
    'mutation',
    'BtmSchm.cs:2786-2801 then TR_CASH (payment) and TR_SALE in the Transfer Year; RP_LEDR running balance from the carried opening',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-journey-party');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedParty(ctx, current, clDate, P1, { afterVoucher: false });
        try {
          await openScreen(page);
          const { response } = await runDataset(page, 'Ac Balence');
          assert.equal(response.status(), 200, await response.text());
          await switchYear(page, next[0].year);
          const day = next[0].opDate;
          const paymentNo = await postPayment(page, P1.code, PAYMENT, day);
          const saleNo = await postSale(page, P1.code, 'GLD22', SALE_LINE, day);
          const [{ tot }] = await ctx.rows(
            `SELECT "TOT_AMT"::float tot FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_YEAR"=$3`,
            saleNo,
            next[0].year,
          );
          assert.ok(
            tot > 499.25,
            `the sale (${tot}) is larger than the balance left after the payment`,
          );
          const ledger = await ledgerDetail(page, P1.code, day, addDays(day, 30));
          // 3499.25 Cr − 3000.00 payment (Dr) = 499.25 Cr; the sale is a Dr: 499.25 − sale (negative = Dr).
          const afterPayment = 499.25;
          const closing = Math.round((afterPayment - tot) * 100) / 100;
          assert.equal(ledger.opening, 3499.25, 'the opening is counted once');
          assert.equal(ledger.closing, closing);
          assert.equal(ledger.rows.length >= 2, true);
          return {
            observation: `payment ${paymentNo} 3000.00 and sale ${saleNo} ${tot}: ledger opening 3499.25 Cr, closing ${closing}`,
            expected: { opening: 3499.25, afterPayment, closing },
            database: { paymentNo, saleNo, saleTotal: tot },
            downstream: { ledger },
          };
        } finally {
          await dropParty(ctx);
        }
      });
    },
  ),
  C(
    'journey.item-carry-then-issue',
    'T18',
    'mutation',
    'BtmSchm.cs:2933-2994 then TR_SALE in the Transfer Year; stock = MAIN_STOCK of every year (Q9), the carry changes no balance',
    async (ctx) => {
      const { page } = await admin(ctx, 'bt-journey-item');
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedItemStock(ctx, current, clDate);
        await seedParty(ctx, current, clDate, P1, { afterVoucher: false });
        try {
          const start = await itemBalance(ctx);
          assert.deepEqual(start, { pcs: 6, net: 58.95 });
          await openScreen(page);
          const { response } = await runDataset(page, 'Item Stock');
          assert.equal(response.status(), 200, await response.text());
          assert.deepEqual(await itemBalance(ctx), start, 'the carry changes no balance');
          await switchYear(page, next[0].year);
          const saleNo = await postSale(page, P1.code, ITEM.code, SALE_LINE, next[0].opDate);
          // 6 − 2 = 4 pcs; 58.950 − 19.600 = 39.350.
          const end = await itemBalance(ctx);
          assert.deepEqual(end, { pcs: 4, net: 39.35 });
          return {
            observation: `sale ${saleNo} of 2 pcs / 19.600: ${ITEM.code} balance ${end.pcs} pcs / ${end.net}`,
            expected: { pcs: 4, net: 39.35 },
            database: { before: start, after: end, sale: saleNo },
            downstream: { balance: end },
          };
        } finally {
          await dropParty(ctx);
          await dropItemStock(ctx);
        }
      });
    },
  ),
];
