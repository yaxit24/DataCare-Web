import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import { businessToday, dmy } from '../fixtures/businessClock.mjs';
import { readXlsx } from './gstReport.mjs';
import { printRowsOf } from '../printRows.mjs';

/**
 * Feature: Report -> Cash Bank (desktop RP_CASH_BANK in its "Cash Bank" mode, MDI_FORM.cs:8941-8950; web
 * /reports/cash-book). B02.
 *
 * RP_CASH_BANK is a READ-ONLY report here: it writes nothing, so the mutation groups T07-T10 and T12-T14 are not
 * applicable (each with its reason below). Every expected figure is worked out by hand from the desktop arithmetic
 * (RP_CASH_BANK.cs:3134-3341) over the rows these cases seed into their own accounts and books:
 *
 *   account ZCASH, the report run 10/04/2024 to 20/04/2024:
 *     before From   Cr 1000.00 on 31/03/2024 (the previous year), Dr 300.00 on 05/04/2024      -> Op Balance Cr 700.00
 *     in range      12/04 Cr 250.00 (ZZ CASH IN, Z0003) and Dr 100.00 (ZZ CASH OUT, Z0004); 15/04 Dr 1,200.00;
 *                   18/04 a zero movement
 *     running       700.00 Cr, 950.00 Cr, 850.00 Cr, 350.00 Dr, 350.00 Dr; totals Dr 1,300.00, Cr 950.00, 350.00 Dr
 *   left out      a carried opening copy (book 000, BAL TRFR), another location, another account, another tenant
 *
 * The first case also proves the form's start state: today's date and the company's cash account, the cursor in
 * From, and the whole screen inside 1366x768.
 */
const as = (user, slot, year) => ({
  user,
  slot,
  year,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `cash-bank-report.${id}`,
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
const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

const ROUTE = '/reports/cash-book';
const inHistoricYear = (user) => as(user, undefined, HISTORIC_YEAR);
const FROM = '2024-04-10';
const TO = '2024-04-20';
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const grid = (page) => page.getByRole('table', { name: 'Cash Bank', exact: true });
/** The F1 help is the shared MS_HELP dialog (components/HelpDialog.tsx), named after the box it belongs to. */
const helpDialog = (page, name) => page.getByRole('dialog', { name, exact: true });
/** The help's drawn rows (a help of more than 300 rows draws the ones in view) and its count of rows. */
const helpRows = (page) => page.locator('[data-testid="lookup-help"] tr[data-row]');
const helpCount = (page, n) =>
  page.waitForFunction(
    (want) => document.querySelector('[data-testid="lookup-help"]')?.dataset.rows === String(want),
    n,
  );
const cashBookReads = (requests) => requests.filter((r) => r.path === '/api/reports/cash-book');
const reportResponse = (page, part) =>
  page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/reports/cash-book' &&
      r.url().includes(part) &&
      r.status() === 200,
  );

const ACCOUNTS = ['ZCASH', 'ZBANK', 'Z100', 'Z200'];
const BOOKS = ['ZB1', 'ZB2'];

async function cleanCase(ctx, tenantCtx = ctx) {
  await exec(tenantCtx, `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO" LIKE 'Z%'`);
  await exec(
    tenantCtx,
    `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
    ACCOUNTS,
  );
  await exec(
    tenantCtx,
    `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK" = ANY($2::text[])`,
    BOOKS,
  );
  await exec(
    tenantCtx,
    `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Cash Bank'`,
    USERS.printViewer.user,
  );
}

async function seedMasters(ctx) {
  for (const [code, name, group, area, address, mobile] of [
    ['ZCASH', 'ZZ CASH BOX', '21', null, null, null],
    ['ZBANK', 'ZZ BANK', '22', null, 'RING ROAD', '9800000011'],
    ['Z100', 'ZZ PARTY ONE', '05', 'ZAREA ONE', null, null],
    ['Z200', 'ZZ PARTY TWO', '05', 'ZAREA TWO', null, null],
  ])
    await exec(
      ctx,
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_AREA","AC_CITY","AC_ADD1","AC_MOBILE")
       VALUES($1,'01','01',$2,$3,$4,$5,'RAJKOT',$6,$7)`,
      code,
      name,
      group,
      area,
      address,
      mobile,
    );
  for (const [book, name, main] of [
    ['ZB1', 'ZZ CASH IN', 'CASH REC'],
    ['ZB2', 'ZZ CASH OUT', 'CASH PAY'],
  ])
    await exec(
      ctx,
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","DATA_TYPE")
       VALUES($1,'01','01',$2,$3,$4,'A')`,
      book,
      name,
      main,
    );
}

let seq = 0;
async function seedLeg(ctx, o) {
  seq += 1;
  await exec(
    ctx,
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY",
       "BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_DESC","DATA_TYPE","ENTRY_TIME")
     VALUES($1,'01',$2,$3,$4,$5,'RCT',$6::date,$7,$8,$9,$10,$11,$12,$13,'A',$6::timestamp)`,
    o.lc ?? '01',
    o.year ?? '2024-2025',
    o.book,
    o.vchNo,
    o.date,
    `${ctx.tenantId}-ZK${seq}`,
    o.bookName ?? 'CASH',
    o.account ?? 'ZCASH',
    o.counter ?? 'Z100',
    o.cr ?? 0,
    o.dr ?? 0,
    o.desc ?? null,
  );
}

/** The account's movements as worked in the header comment. */
async function seedCashBox(ctx) {
  await seedMasters(ctx);
  // The opening: the previous year's history and a Dr of the same year.
  await seedLeg(ctx, {
    book: 'ZB1',
    vchNo: 'Z0001',
    date: '2024-03-31',
    year: '2023-2024',
    cr: 1000,
  });
  await seedLeg(ctx, { book: 'ZB2', vchNo: 'Z0002', date: '2024-04-05', dr: 300, counter: 'Z200' });
  // The movements.
  await seedLeg(ctx, { book: 'ZB1', vchNo: 'Z0003', date: '2024-04-12', cr: 250, desc: 'ADVANCE' });
  await seedLeg(ctx, { book: 'ZB2', vchNo: 'Z0004', date: '2024-04-12', dr: 100, counter: 'Z200' });
  await seedLeg(ctx, {
    book: 'ZB2',
    vchNo: 'Z0005',
    date: '2024-04-15',
    dr: 1200,
    counter: 'Z200',
  });
  await seedLeg(ctx, { book: 'ZB1', vchNo: 'Z0006', date: '2024-04-18', cr: 0 });
  // Left out of every run: a carried opening copy, another location, another account.
  await seedLeg(ctx, {
    book: '000',
    bookName: 'BAL TRFR',
    vchNo: 'Z0000',
    date: '2024-04-01',
    cr: 5000,
  });
  await seedLeg(ctx, { book: 'ZB1', vchNo: 'Z0090', date: '2024-04-11', cr: 777, lc: '02' });
  await seedLeg(ctx, {
    book: 'ZB1',
    vchNo: 'Z0091',
    date: '2024-04-11',
    cr: 888,
    account: 'ZBANK',
  });
}

async function withCase(ctx, fn) {
  await cleanCase(ctx);
  try {
    return await fn();
  } finally {
    await cleanCase(ctx);
  }
}

async function openScreen(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(ROUTE);
  await page.getByRole('heading', { name: 'Cash Bank', exact: true }).waitFor();
  await grid(page).waitFor();
  // The form fills its grid at once: wait for the first answer before touching the boxes.
  await page.waitForFunction(
    () => (document.querySelector('input[aria-label="Party Name"]')?.value ?? '') !== '',
  );
}

/** Type a desktop date into one of the two date boxes and press Enter. */
async function typeDate(page, label, digits) {
  const box = page.getByLabel(label, { exact: true });
  await box.focus();
  await box.press('ControlOrMeta+a');
  await box.pressSequentially(digits);
  await box.press('Enter');
}

/** Choose the cash box account. */
async function setCashBox(page) {
  const party = page.getByLabel('Party Code', { exact: true });
  await party.fill('ZCASH');
  await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === '/api/reports/cash-book' &&
        r.url().includes('partyCode=ZCASH') &&
        r.status() === 200,
    ),
    party.press('Enter'),
  ]);
}

/** Run the report for the worked period on the cash box account. */
async function runCashBox(page) {
  await openScreen(page);
  await typeDate(page, 'From Date', '10042024');
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/reports/cash-book' && r.status() === 200,
    ),
    typeDate(page, 'To Date', '20042024'),
  ]);
  void response;
  await setCashBox(page);
  await page.getByRole('cell', { name: 'Op Balance', exact: true }).waitFor();
}

/** The grid as rows of cell texts. */
/** A field filled by a lookup that answers after the grid read does: poll until it shows `want`, then assert it. */
const settledValue = async (field, want, timeout = 10_000) => {
  const end = Date.now() + timeout;
  while ((await field.inputValue()) !== want && Date.now() < end)
    await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(await field.inputValue(), want);
};

const readGrid = (page) =>
  grid(page)
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim())),
    );

/** Sr, Book, VchNo, Date, Party Name, Area, Dr Amt, Cr Amt, Bal Amt, CrDr for the worked period. */
const WORKED = [
  ['1', 'Op Balance', '', '', '', '', '', '700.00', '700.00', 'Cr'],
  [
    '2',
    'ZZ CASH IN',
    'Z0003',
    '12/04/2024',
    'ZZ PARTY ONE',
    'ZAREA ONE',
    '',
    '250.00',
    '950.00',
    'Cr',
  ],
  [
    '3',
    'ZZ CASH OUT',
    'Z0004',
    '12/04/2024',
    'ZZ PARTY TWO',
    'ZAREA TWO',
    '100.00',
    '',
    '850.00',
    'Cr',
  ],
  [
    '4',
    'ZZ CASH OUT',
    'Z0005',
    '15/04/2024',
    'ZZ PARTY TWO',
    'ZAREA TWO',
    '1,200.00',
    '',
    '350.00',
    'Dr',
  ],
  ['5', 'ZZ CASH IN', 'Z0006', '18/04/2024', 'ZZ PARTY ONE', 'ZAREA ONE', '', '', '350.00', 'Dr'],
  ['', '', '', '', 'Total :', '', '1,300.00', '950.00', '350.00', 'Dr'],
];

/**
 * The movements of the worked period are dated April 2024, so those cases open the company in the financial year they
 * belong to, 2024-2025, through the real Open Company screen. The API holds every request to the session year (the
 * Gst Report's rule): a date outside it is refused, and the form's start state stays inside it.
 */
const HISTORIC_YEAR = '2024-2025';
const HISTORIC_FIRST = '2024-04-01';
const HISTORIC_LAST = '2025-03-31';
/** The start state in a historic session: the shop's day, kept inside that year. */
const startDay = (first, last) => {
  const day = businessToday();
  return day < first ? first : day > last ? last : day;
};

/** The company's cash account as the form's start state finds it (RP_CASH_BANK.cs:3118-3119). */
async function defaultAccount(ctx) {
  const rows = await ctx.rows(
    `SELECT "AC_CODE" code, "AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
      AND ("AC_CODE"='00001' OR "AC_GR"='21')
      ORDER BY ("AC_CODE"='00001') DESC, "AC_CODE", row_id LIMIT 1`,
  );
  return rows[0];
}

/**
 * The rows of the Party Code help in their ORDER BY, worked from the desktop query (RP_CASH_BANK.cs:3657-3667) at a branch
 * location: the cash, bank, card and loan accounts (groups 02, 03, 19, 21, 22, 23) of the location, and the accounts
 * numbered below 100.
 */
const partyHelpCodes = async (ctx) =>
  (
    await ctx.rows(
      `SELECT "AC_CODE" code FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"='01'
          AND ( ("AC_GR" = ANY($2::text[])
                 AND ("LC_CODE"='01' OR "LC_CODE" IS NULL OR btrim("LC_CODE")='' OR "LC_CODE"='00'))
             OR (CASE WHEN "AC_CODE" ~ '^[0-9]{1,5}$' THEN "AC_CODE"::int ELSE 100000 END) < 100 )
        ORDER BY "AC_NAME", "AC_CODE"`,
      ['02', '03', '19', '21', '22', '23'],
    )
  ).map((row) => row.code);
/** The rows of the Book help (RP_CASH_BANK.cs:4693-4702): the location's books by name. */
const bookHelpCodes = async (ctx) =>
  (
    await ctx.rows(
      `SELECT "CO_BOOK" code FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' ORDER BY "BOOK_NAME", "CO_BOOK"`,
    )
  ).map((row) => row.code);

export const cashBankReport = {
  feature: 'cash-bank-report',
  title: 'Reports → Cash Bank (RP_CASH_BANK)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/reports/cash-book/page.tsx',
    'web/apps/web/app/(app)/reports/cash-book/useCashBank.ts',
    'web/apps/web/app/(app)/reports/cash-book/CashBankGrid.tsx',
    'web/apps/api/src/modules/reports/cashBankReport.ts',
    'web/apps/api/src/modules/reports/cashBankOutput.ts',
    'web/apps/api/src/routes/cashBankReport.ts',
    'web/apps/web/test/features/modules/cashBankReport.mjs',
  ],
  fixtureManifest: {
    base: FIXTURE_MANIFEST.base,
    cases:
      'seed accounts ZCASH/ZBANK/Z100/Z200, books ZB1/ZB2 and AC_DATA legs directly; the journey saves a Cash Received',
  },
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'RP_CASH_BANK.cs:3103-3123 CLEAR_DATA: From = To = today, Party Code 00001 CASH ON HAND, the grid filled at once, the cursor in From; :1555-1608 the bottom bar Print, Excel, Cancel, Exit',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          const today = dmy(businessToday());
          assert.equal(await page.getByLabel('From Date', { exact: true }).inputValue(), today);
          assert.equal(await page.getByLabel('To Date', { exact: true }).inputValue(), today);
          const account = await defaultAccount(ctx);
          assert.equal(
            await page.getByLabel('Party Code', { exact: true }).inputValue(),
            account.code,
          );
          assert.equal(
            await page.getByLabel('Party Name', { exact: true }).inputValue(),
            account.name,
          );
          assert.equal(await page.getByLabel('Book', { exact: true }).inputValue(), '');
          assert.equal(
            await page.evaluate(() => document.activeElement?.id),
            'cb-from',
            'the cursor starts in From',
          );
          const captions = await grid(page).locator('thead th').allInnerTexts();
          assert.deepEqual(captions, [
            'Sr',
            'Book',
            'VchNo',
            'Date',
            'Party Name',
            'Area',
            'Dr Amt',
            'Cr Amt',
            'Bal Amt',
            'CrDr',
          ]);
          // 1366x768: the action bar and the whole grid sit inside the window; nothing overflows sideways.
          for (const name of ['Print', 'Excel', 'Cancel', 'Exit']) {
            const box = await button(page, name).boundingBox();
            assert.ok(
              box && box.y + box.height <= 768 && box.x + box.width <= 1366,
              `${name} is on screen`,
            );
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          assert.ok(overflow <= 0, `no horizontal overflow (${overflow})`);
          await ctx.shot(page, 'defaults-1366x768');
          return {
            observation: `today ${today}, ${account.code} ${account.name}, From has the cursor, bar inside 1366x768`,
            expected: { from: today, to: today, account, focus: 'cb-from', captions },
          };
        }),
    ),
    C(
      'entry.start-state-inside-the-session-year',
      'T02',
      'read-only',
      'RP_CASH_BANK.cs:3103-3105 starts both dates on MsSysDate in a database that holds one year; the web holds every year, so a session in a past year starts on the last day of that year (desktop-adaptations.md, Cash Bank report)',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          const day = dmy(startDay(HISTORIC_FIRST, HISTORIC_LAST));
          assert.equal(await page.getByLabel('From Date', { exact: true }).inputValue(), day);
          assert.equal(await page.getByLabel('To Date', { exact: true }).inputValue(), day);
          assert.equal(
            await page.getByLabel('Financial year', { exact: true }).inputValue(),
            HISTORIC_YEAR,
            'the session is in the financial year the case asked for',
          );
          await ctx.shot(page, 'historic-start-state');
          return {
            observation: `a session in ${HISTORIC_YEAR} starts both dates on ${day}, inside that year`,
            expected: { day, year: HISTORIC_YEAR },
          };
        }),
    ),
    C(
      'field.dates-account-book-route',
      'T02',
      'read-only',
      'RP_CASH_BANK.cs:4641-4735 (dates and Book Enter) and :3613-3696 (Party Code Enter) each refill the grid for the three boxes',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          // The same book before From in the year itself: the one row its opening may count (B331).
          await seedLeg(ctx, { book: 'ZB1', vchNo: 'Z0007', date: '2024-04-06', cr: 40 });
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          const ours = requests.filter((r) => r.path === '/api/reports/cash-book');
          const last = new URLSearchParams(ours.at(-1).query);
          assert.deepEqual(Object.fromEntries(last), {
            partyCode: 'ZCASH',
            fromDate: FROM,
            toDate: TO,
          });
          // Book: a typed code is looked up on Enter, the grid narrows to that book (opening included).
          const book = page.getByLabel('Book', { exact: true });
          await book.fill('ZB1');
          await Promise.all([
            page.waitForResponse((r) => r.url().includes('bookCode=ZB1') && r.status() === 200),
            book.press('Enter'),
          ]);
          await settledValue(page.getByLabel('Book Name', { exact: true }), 'ZZ CASH IN');
          // The grid repaints from the same response: wait for its last book row before reading it.
          await page.getByRole('cell', { name: 'Z0006', exact: true }).waitFor();
          const rows = await readGrid(page);
          // Book ZB1 before From: Cr 40 of this year. Not last year's Cr 1,000: a desktop year has its own database, where
          // that is one carried row of book 000 (RP_CASH_BANK.cs:3160). Then Z0003 Cr 250 and the zero row; no Z0004 or Z0005.
          assert.deepEqual(
            rows.map((r) => [r[1], r[2], r[7], r[8], r[9]]),
            [
              ['Op Balance', '', '40.00', '40.00', 'Cr'],
              ['ZZ CASH IN', 'Z0003', '250.00', '290.00', 'Cr'],
              ['ZZ CASH IN', 'Z0006', '', '290.00', 'Cr'],
              ['', '', '290.00', '290.00', 'Cr'],
            ],
          );
          // A blank book clears the filter and refills the whole account.
          await book.fill('');
          await page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/reports/cash-book' &&
              !r.url().includes('bookCode'),
          );
          await page.getByRole('cell', { name: 'Z0004', exact: true }).waitFor();
          await settledValue(page.getByLabel('Book Name', { exact: true }), '');
          return {
            observation:
              'dates, account and book each refill the grid; the book narrows the opening too',
            expected: { query: Object.fromEntries(last), bookRows: ['Z0003', 'Z0006'] },
          };
        }),
    ),
    C(
      'grid.running-balance',
      'T03',
      'read-only',
      'RP_CASH_BANK.cs:3219-3336: an Op Balance row from the entries before From, Bal Amt = |sum Cr - sum Dr| with CrDr, a Total : row',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          const rows = await readGrid(page);
          assert.deepEqual(rows, WORKED);
          await ctx.shot(page, 'running-balance');
          return {
            observation:
              'Op Balance Cr 700, balances 950 Cr, 850 Cr, 350 Dr, 350 Dr, totals Dr 1,300 / Cr 950 / 350 Dr',
            expected: { rows: WORKED },
          };
        }),
    ),
    C(
      'output.print-uses-the-date-boxes',
      'T16',
      'output',
      'RCB-025: BtnPrint_Click reads mFromDt and mToDt as they stand (RP_CASH_BANK.cs:3461-3520), not the dates of the last run',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          await page.locator('#cb-to').fill('2024-04-12');
          const request = page
            .context()
            .waitForEvent('request', (r) => /cash-book.*(pdf|print)/.test(r.url()), {
              timeout: 15_000,
            });
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            page.locator('[data-mnemonic="print"]').click(),
          ]);
          const url = (await request).url();
          await popup.close();
          assert.equal(new URL(url).searchParams.get('toDate'), '2024-04-12');
          const answer = await page.request.get(url);
          assert.equal(answer.status(), 200);
          return {
            observation: `To changed to 12/04/2024 without a run: the print asked ${new URL(url).search}`,
            expected: { toDate: '2024-04-12' },
            output: await answer.body(),
          };
        }),
    ),
    C(
      'grid.opening-only-has-no-total',
      'T03',
      'read-only',
      'RP_CASH_BANK.cs:3315-3336: the Total : row is written inside the branch that has movement rows',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          // From 01/05/2024: everything is before the period. Cr 700 + 250 - 100 - 1,200 + 0 = Dr 350.
          await typeDate(page, 'From Date', '01052024');
          await Promise.all([
            page.waitForResponse(
              (r) => r.url().includes('fromDate=2024-05-01') && r.status() === 200,
            ),
            typeDate(page, 'To Date', '31052024'),
          ]);
          await page.getByRole('cell', { name: 'Op Balance', exact: true }).waitFor();
          const rows = await readGrid(page);
          assert.deepEqual(rows, [
            ['1', 'Op Balance', '', '', '', '', '350.00', '', '350.00', 'Dr'],
          ]);
          return {
            observation: 'a period with only an opening shows the Op Balance row and no Total row',
            expected: { rows },
          };
        }),
    ),
    C(
      'lookup.party-code-help',
      'T04',
      'read-only',
      'RP_CASH_BANK.cs:3613-3696: Party Code Enter accepts any AC_MAST code; a code that is not found, blank included, opens MS_HELP over the cash, bank, card and loan accounts (groups 02, 03, 19, 21, 22, 23) in the party help columns (AcName 270, AcCode 80, Group 170, Area 180, Address 220, City 160, Mobile 110), and a pick fills the code and the name and reads the grid (:3688-3690)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          const party = page.getByLabel('Party Code', { exact: true });
          const name = page.getByLabel('Party Name', { exact: true });
          const dialog = helpDialog(page, 'Party Code help');
          const [{ n: groupName }] = await ctx.rows(
            `SELECT "AC_GR_NAME" n FROM "AC_GROUP" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR"='22' ORDER BY row_id LIMIT 1`,
          );
          // F1 opens the modal help over the whole help query: the accounts of those groups, by name.
          await party.focus();
          await party.press('F1');
          await dialog.waitFor();
          assert.equal(await dialog.getAttribute('aria-modal'), 'true');
          assert.deepEqual(
            (await dialog.locator('th').allInnerTexts()).map((t) => t.trim()),
            ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'],
          );
          const listed = await helpRows(page).evaluateAll((trs) =>
            trs.map((tr) => tr.dataset.code),
          );
          assert.deepEqual(listed, await partyHelpCodes(ctx), 'every row of the help query');
          assert.ok(listed.includes('ZCASH') && listed.includes('ZBANK'), listed.join());
          assert.ok(!listed.includes('Z100') && !listed.includes('Z200'), 'a debtor is not listed');
          const bank = await page
            .locator('[data-testid="lookup-help"] tr[data-code="ZBANK"] td')
            .allInnerTexts();
          assert.deepEqual(
            bank.map((t) => t.trim()),
            ['ZZ BANK', 'ZBANK', groupName, '', 'RING ROAD', 'RAJKOT', '9800000011'],
          );
          // Typing filters the name column; Enter takes the row, fills the boxes and reads the grid for it.
          await page.keyboard.type('ZZ B');
          await helpCount(page, 1);
          assert.equal(await helpRows(page).first().getAttribute('data-code'), 'ZBANK');
          await Promise.all([
            reportResponse(page, 'partyCode=ZBANK'),
            page.keyboard.press('Enter'),
          ]);
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(await party.inputValue(), 'ZBANK');
          assert.equal(await name.inputValue(), 'ZZ BANK');
          assert.equal(
            await page.evaluate(() => document.activeElement?.id),
            'cb-party',
            'the help hands the cursor back to the box',
          );
          // Esc closes the help with no pick and reads nothing.
          const reads = cashBookReads(requests).length;
          await party.press('F1');
          await dialog.waitFor();
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(await party.inputValue(), 'ZBANK');
          assert.equal(cashBookReads(requests).length, reads, 'a closed help reads nothing');
          // A code that is not found opens the help; so does a blank code (the box is mandatory).
          await party.fill('NOPE');
          await Promise.all([dialog.waitFor(), party.press('Enter')]);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          await party.fill('');
          await Promise.all([dialog.waitFor(), party.press('Enter')]);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(cashBookReads(requests).length, reads, 'neither help read the grid');
          // An exact code of another group is accepted without the help.
          await party.fill('Z100');
          await Promise.all([reportResponse(page, 'partyCode=Z100'), party.press('Enter')]);
          await page.waitForFunction(
            () =>
              document.querySelector('input[aria-label="Party Name"]')?.value === 'ZZ PARTY ONE',
          );
          assert.equal(await dialog.count(), 0, 'an exact code opens no help');
          await ctx.shot(page, 'party-help');
          return {
            observation:
              'F1 opens MS_HELP with the seven party columns over the cash, bank, card and loan accounts; a pick reads the grid; Esc, an unknown code and a blank code behave as the desktop help; an exact Z100 is accepted',
            expected: { listed: await partyHelpCodes(ctx), picked: 'ZBANK', accepted: 'Z100' },
          };
        }),
    ),
    C(
      'lookup.book-help',
      'T04',
      'read-only',
      "RP_CASH_BANK.cs:4685-4735: Book Enter accepts a book code of the location and reads the grid; a code that is not found opens MS_HELP over the location's books by name (BookName 300, Book 100), and a pick fills the code and the name and reads nothing (:4708-4721, U159)",
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          const book = page.getByLabel('Book', { exact: true });
          const dialog = helpDialog(page, 'Book help');
          await book.focus();
          await book.press('F1');
          await dialog.waitFor();
          assert.deepEqual(
            (await dialog.locator('th').allInnerTexts()).map((t) => t.trim()),
            ['BookName', 'Book'],
          );
          const listed = await helpRows(page).evaluateAll((trs) =>
            trs.map((tr) => tr.dataset.code),
          );
          assert.deepEqual(listed, await bookHelpCodes(ctx), 'every book of the location by name');
          assert.ok(listed.includes('ZB1') && listed.includes('ZB2'), listed.join());
          await page.keyboard.type('ZZ CASH I');
          await helpCount(page, 1);
          assert.equal(await helpRows(page).first().getAttribute('data-code'), 'ZB1');
          // U159: the help pick fills Book and its name and refills nothing (RP_CASH_BANK.cs:4708-4721)...
          const beforePick = cashBookReads(requests).length;
          await page.keyboard.press('Enter');
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(await book.inputValue(), 'ZB1');
          await settledValue(page.getByLabel('Book Name', { exact: true }), 'ZZ CASH IN');
          await page.waitForTimeout(400);
          assert.equal(cashBookReads(requests).length, beforePick, 'a help pick reads nothing');
          // ...and Enter on the code it filled reads the grid (:4723-4729).
          await Promise.all([reportResponse(page, 'bookCode=ZB1'), book.press('Enter')]);
          // Esc closes the help with no pick and reads nothing; an unknown code opens it again.
          const reads = cashBookReads(requests).length;
          await book.press('F1');
          await dialog.waitFor();
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(await book.inputValue(), 'ZB1');
          await book.fill('ZZ9');
          await Promise.all([dialog.waitFor(), book.press('Enter')]);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          assert.equal(cashBookReads(requests).length, reads, 'a closed help reads nothing');
          await ctx.shot(page, 'book-help');
          return {
            observation:
              "F1 opens MS_HELP with BookName and Book over the location's books; a pick fills the boxes and reads nothing, Enter then reads the grid; Esc and an unknown code behave as the desktop help",
            expected: { listed: await bookHelpCodes(ctx), picked: 'ZB1' },
          };
        }),
    ),
    C(
      'lookup.party-code-enter-reads-leave-does-not',
      'T04',
      'read-only',
      'RP_CASH_BANK.cs:3613-3696: tAcCode_KeyDown (Enter) looks the code up and reads the grid whether or not it changed; the form has no handler for the cursor leaving the box',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedMasters(ctx);
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          const account = await defaultAccount(ctx);
          const party = page.getByLabel('Party Code', { exact: true });
          const book = page.getByLabel('Book', { exact: true });
          const lookedUp = () =>
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/reports/cash-book/accounts' &&
                r.status() === 200,
            );
          assert.equal(
            await party.inputValue(),
            account.code,
            'the form opens on the cash account',
          );
          // Leaving the code the form opened on, without Enter: the shared picker looks it up and finds the account the
          // grid already shows, which reads nothing.
          const before = cashBookReads(requests).length;
          await party.focus();
          await Promise.all([lookedUp(), book.focus()]);
          await page.waitForTimeout(300);
          assert.equal(
            cashBookReads(requests).length,
            before,
            'leaving the account on show reads nothing',
          );
          // Enter on that same code reads the grid again, once.
          await party.focus();
          await Promise.all([
            reportResponse(page, `partyCode=${account.code}`),
            party.press('Enter'),
          ]);
          await page.waitForTimeout(300);
          assert.equal(cashBookReads(requests).length, before + 1, 'Enter reads the grid once');
          // A different code typed and left without Enter is still resolved by the picker: one read for that account.
          await party.focus();
          await party.fill('ZBANK');
          await Promise.all([reportResponse(page, 'partyCode=ZBANK'), book.focus()]);
          await page.waitForTimeout(300);
          assert.equal(cashBookReads(requests).length, before + 2, 'a changed code is read once');
          assert.equal(
            await page.getByLabel('Party Name', { exact: true }).inputValue(),
            'ZZ BANK',
          );
          return {
            observation:
              'leaving the account the grid shows reads nothing, Enter on it reads once, a changed code left without Enter reads once',
            expected: { reads: [0, 1, 1] },
          };
        }),
    ),
    notApplicable(
      'children',
      'T05',
      'RP_CASH_BANK.cs:3134-3341 fills one flat grid; no row owns child rows',
      'a flat report grid has no parent/child rows to insert, reorder or copy',
    ),
    C(
      'refuse.invalid-date',
      'T06',
      'refusal',
      'DC_Main.SetDate (DC_Main.cs:1561-1683) behind mFromDt_KeyDown/mToDt_KeyDown (RP_CASH_BANK.cs:4641-4671): Date Not Valid... clears the box and keeps the cursor',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page, requests } = await ctx.session();
          await openScreen(page);
          const before = requests.filter((r) => r.path === '/api/reports/cash-book').length;
          const from = page.getByLabel('From Date', { exact: true });
          await typeDate(page, 'From Date', '30022024');
          const box = page.getByRole('alertdialog', { name: 'Date Not Valid...' });
          await box.waitFor();
          assert.equal(
            await from.inputValue(),
            '__/__/____',
            'the box is cleared to the empty mask',
          );
          await box.getByRole('button', { name: 'OK', exact: true }).click();
          await box.waitFor({ state: 'detached' });
          assert.equal(
            await page.evaluate(() => document.activeElement?.id),
            'cb-from',
            'the cursor stays',
          );
          assert.equal(
            requests.filter((r) => r.path === '/api/reports/cash-book').length,
            before,
            'no report request for a refused date',
          );
          await ctx.shot(page, 'date-refused');
          return {
            observation:
              'an impossible date shows Date Not Valid..., clears the box and sends no query',
            expected: { message: 'Date Not Valid...', mask: '__/__/____' },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'entry.any-two-dates',
      'T06',
      'read-only',
      'RP_CASH_BANK.cs:3160-3162: any two dates are taken; From after To, or dates of another year, list no voucher (RCB-004)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          await setCashBox(page);
          const alert = page.getByTestId('cash-bank-error');
          const between = async (from, to) => {
            await typeDate(page, 'From Date', from);
            const [answer] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname === '/api/reports/cash-book' &&
                  r.url().includes(`toDate=${to.slice(4)}-${to.slice(2, 4)}-${to.slice(0, 2)}`),
              ),
              typeDate(page, 'To Date', to),
            ]);
            assert.equal(answer.status(), 200, await answer.text());
            return (await answer.json()).rows.map((r) => r.vchNo).filter(Boolean);
          };
          const seen = {
            reversed: await between('20042024', '10042024'),
            after: await between('10042025', '20042025'),
            before: await between('10032023', '20032023'),
            inside: await between('10042024', '20042024'),
          };
          assert.deepEqual([seen.reversed, seen.after, seen.before], [[], [], []]);
          assert.ok(seen.inside.includes('Z0003'), 'the period itself lists its vouchers');
          assert.equal(await alert.count(), 0, 'no message for any of them');
          assert.equal(requests.filter((r) => r.status >= 400).length, 0);
          return {
            observation: `no voucher and no message for dates the wrong way round or in another year; the period itself lists ${seen.inside.join(', ')}`,
            expected: { empty: ['reversed', 'after', 'before'] },
          };
        }),
    ),
    C(
      'entry.date-typed-before-the-first-answer',
      'T03',
      'read-only',
      'RP_CASH_BANK.cs:3103-3105 fills both dates before the form takes a key; what is typed after stays (U330)',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          let release;
          const held = new Promise((done) => (release = done));
          const slow = async (route) => {
            await held;
            await route.continue();
          };
          await page.route('**/api/reports/cash-book?**', slow);
          await page.goto(ROUTE);
          const from = page.getByLabel('From Date', { exact: true });
          await from.click();
          await page.keyboard.type('1004');
          const typed = await from.inputValue();
          const [answer] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/cash-book'),
            release(),
          ]);
          await answer.finished();
          const to = page.getByLabel('To Date', { exact: true });
          await page.waitForFunction(() =>
            /\d{4}$/.test(document.querySelector('#cb-to')?.value ?? ''),
          );
          await page.unroute('**/api/reports/cash-book?**', slow);
          assert.equal(await from.inputValue(), typed, 'the half-typed date is still there');
          assert.match(await to.inputValue(), /^\d{2}\/\d{2}\/\d{4}$/, 'the other box is filled');
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            () => document.querySelector('#cb-from')?.value === '10/04/2024',
          );
          return {
            observation: `"${typed}" typed before the first answer stayed and was completed to 10/04/2024`,
            expected: { kept: true },
          };
        }),
    ),
    notApplicable(
      'create',
      'T07',
      'RP_CASH_BANK writes nothing',
      'a read-only report creates no document',
    ),
    notApplicable(
      'reopen',
      'T08',
      'RP_CASH_BANK writes nothing',
      'a read-only report has no reopen or unchanged save',
    ),
    notApplicable('edit', 'T09', 'RP_CASH_BANK writes nothing', 'a read-only report has no edit'),
    notApplicable(
      'delete',
      'T10',
      'RP_CASH_BANK writes nothing',
      'a read-only report has no delete, cancel or reverse',
    ),
    C(
      'rights.excel-needs-print-right',
      'T11',
      'refusal',
      'RP_CASH_BANK.cs:2389 and :2540 BtnSave_Click: UserPrint <> Y refuses with "You Have No Print Rights....."; BtnPrint_Click (:3461) tests no right',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          await exec(
            ctx,
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES($1,'01','01',$2,'Report','Cash Bank','Y','N','N','N')`,
            USERS.printViewer.user,
          );
          const { page } = await ctx.session(inHistoricYear(USERS.printViewer.user));
          await runCashBox(page);
          const downloads = [];
          page.on('download', (download) => downloads.push(download.suggestedFilename()));
          await button(page, 'Excel').click();
          const message = page.locator('.msg[role="status"]');
          await message.waitFor();
          assert.equal((await message.innerText()).trim(), 'You Have No Print Rights.....');
          await button(page, 'CSV').click();
          await page.waitForFunction(
            () =>
              document.querySelector('[role="status"]')?.textContent ===
              'You Have No Print Rights.....',
          );
          assert.deepEqual(downloads, [], 'no file is written');
          // The same refusal straight from the API, and the Print route that the desktop leaves to the View right.
          const direct = await page.evaluate(async () => {
            const q = 'partyCode=ZCASH&fromDate=2024-04-10&toDate=2024-04-20';
            const excel = await fetch(`/api/reports/cash-book/export.xlsx?${q}`, {
              credentials: 'include',
            });
            const print = await fetch(`/api/reports/cash-book/print?${q}&format=html`, {
              credentials: 'include',
            });
            return { excel: excel.status, print: print.status };
          });
          assert.deepEqual(direct, { excel: 403, print: 200 });
          return {
            observation:
              'a view-only user gets the desktop text on Excel and CSV; the API refuses with 403; Print answers 200',
            expected: { message: 'You Have No Print Rights.....', direct },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'scope.other-tenant-location-and-account',
      'T11',
      'read-only',
      'RP_CASH_BANK.cs:3154-3163: the queries are scoped to the session company, location and the one account',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const other = { ...ctx, tenantId: SECOND_TENANT };
          await cleanCase(ctx, other);
          try {
            // The sentinel tenant holds the same account code with a large movement on a day of the period.
            await exec(
              other,
              `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES($1,'01','01','ZCASH','ZZ SENTINEL CASH','21')`,
            );
            await seedLeg(other, { book: 'ZB1', vchNo: 'Z0050', date: '2024-04-12', cr: 123456 });
            const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
            await runCashBox(page);
            const rows = await readGrid(page);
            assert.deepEqual(rows, WORKED, 'only this tenant, location and account');
            const text = (await grid(page).innerText()).replace(/\s+/g, ' ');
            for (const leak of ['123,456', '777', '888', '5,000', 'SENTINEL'])
              assert.ok(!text.includes(leak), `${leak} never appears`);
            return {
              observation:
                'the sentinel tenant, the other location, the other account and the carried copy never appear',
              expected: { rows: WORKED.length },
            };
          } finally {
            await cleanCase(ctx, other);
          }
        }),
    ),
    notApplicable(
      'concurrency',
      'T12',
      'RP_CASH_BANK writes nothing',
      'a read-only report has no lost update or double issue',
    ),
    notApplicable(
      'retry',
      'T13',
      'RP_CASH_BANK writes nothing',
      'a repeated read is idempotent by nature',
    ),
    notApplicable(
      'rollback',
      'T14',
      'RP_CASH_BANK writes nothing',
      'a read-only report has no partial write to roll back',
    ),
    C(
      'history.opening-spans-years-and-skips-the-carried-copy',
      'T15',
      'read-only',
      'RP_CASH_BANK.cs:3160: the opening is every entry of the account before From, whatever its year; the web keeps all years in one database, where Balance TrFr copies are excluded (carriedOpening.ts)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          const opening = (await readGrid(page))[0];
          // Cr 1,000 of 2023-24 less Dr 300 of 2024-25; the Cr 5,000 BAL TRFR copy would make it 5,700.
          assert.deepEqual(opening, WORKED[0]);
          return {
            observation: 'the Op Balance counts the previous year once and not the carried copy',
            expected: { opening: '700.00 Cr' },
          };
        }),
    ),
    C(
      'output.excel',
      'T16',
      'output',
      'RP_CASH_BANK.cs:2357-2784 BtnSave_Click writes every DGV_DETL column under its caption (hidden CoBook / AcCode / MainBook too, :3178-3213), the Date column MM/dd/yyyy (:2529-2533), the blank row and the Total : row last (:3315-3324); U159',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          // U159: CrDr is centred (DGV_DETL Columns[9] Alignment MiddleCenter, RP_CASH_BANK.cs:3207).
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.locator('table[aria-label="Cash Bank"] tbody tr').first().waitFor();
          const sides = await page.evaluate(() => {
            const table = document.querySelector('table[aria-label="Cash Bank"]');
            const index = [...table.querySelectorAll('thead th')].findIndex(
              (th) => th.textContent.trim() === 'CrDr',
            );
            return [...table.querySelectorAll('tbody tr')].map(
              (tr) => getComputedStyle(tr.children[index]).textAlign,
            );
          });
          assert.ok(sides.length > 0 && sides.every((a) => a === 'center'), JSON.stringify(sides));
          const [download] = await Promise.all([
            page.waitForEvent('download'),
            button(page, 'Excel').click(),
          ]);
          assert.match(download.suggestedFilename(), /\.xlsx$/);
          const { readFileSync } = await import('node:fs');
          const bytes = readFileSync(await download.path());
          const [sheet] = readXlsx(bytes);
          assert.equal(sheet.name, 'Cash Bank');
          assert.deepEqual(sheet.rows[0], [
            'Sr',
            'Book',
            'VchNo',
            'Date',
            'Party Name',
            'Area',
            'Dr Amt',
            'Cr Amt',
            'Bal Amt',
            'CrDr',
            'CoBook',
            'AcCode',
            'MainBook',
          ]);
          // Numbers are numbers; the dates read MM/dd/yyyy; a blank row, then the total closes the sheet.
          assert.deepEqual(sheet.rows[1], [
            '1',
            'Op Balance',
            '',
            '',
            '',
            '',
            '0',
            '700',
            '700',
            'Cr',
          ]);
          assert.deepEqual(sheet.rows[4], [
            '4',
            'ZZ CASH OUT',
            'Z0005',
            '04/15/2024',
            'ZZ PARTY TWO',
            'ZAREA TWO',
            '1200',
            '0',
            '350',
            'Dr',
            'ZB2',
            'Z200',
            'CASH PAY',
          ]);
          assert.deepEqual(sheet.rows.at(-1), [
            '',
            '',
            '',
            '',
            'Total :',
            '',
            '1300',
            '950',
            '350',
            'Dr',
          ]);
          assert.ok(
            sheet.rows.at(-2).every((cell) => cell === ''),
            `a blank row before the total: ${JSON.stringify(sheet.rows.at(-2))}`,
          );
          assert.equal(
            sheet.rows.length,
            WORKED.length + 2,
            'caption row, five grid rows, the blank row and the total',
          );
          return {
            observation: 'the Excel file carries the grid captions, its rows and the Total : row',
            expected: { rows: sheet.rows.length },
            output: bytes,
          };
        }),
    ),
    C(
      'output.csv',
      'T16',
      'output',
      'the web adds CSV of the same rows as the Excel button writes',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          const [download] = await Promise.all([
            page.waitForEvent('download'),
            button(page, 'CSV').click(),
          ]);
          assert.match(download.suggestedFilename(), /\.csv$/);
          const { readFileSync } = await import('node:fs');
          const text = readFileSync(await download.path(), 'utf8');
          const lines = text.trim().split('\n');
          assert.equal(lines[0], 'Sr,Book,VchNo,Date,Party Name,Area,Dr Amt,Cr Amt,Bal Amt,CrDr');
          assert.equal(
            lines[2],
            '2,ZZ CASH IN,Z0003,12/04/2024,ZZ PARTY ONE,ZAREA ONE,0,250,950,Cr',
          );
          assert.equal(lines.at(-1), ',,,,Total :,,1300,950,350,Dr');
          return {
            observation: 'the CSV repeats the grid rows',
            expected: { lines: lines.length },
            output: Buffer.from(text),
          };
        }),
    ),
    C(
      'output.print',
      'T16',
      'output',
      'RP_CASH_BANK.cs:3461-3585 BtnPrint_Click prints AcLedger.RPT: company, title, Opening Balance, one line per AC_DATA record by VCH_DATE and VCH_NO, Transaction Total, Closing Balance',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page } = await ctx.session(inHistoricYear(USERS.admin.user));
          await runCashBox(page);
          const printed = page.context().waitForEvent('response', {
            predicate: (r) => new URL(r.url()).pathname === '/api/reports/cash-book/print',
          });
          await button(page, 'Print').click();
          const response = await printed;
          assert.equal(response.status(), 200);
          assert.match(response.headers()['content-type'] ?? '', /application\/pdf/);
          const query = new URL(response.url()).search;
          assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), {
            partyCode: 'ZCASH',
            fromDate: FROM,
            toDate: TO,
          });
          // The same document as HTML: what the PDF is built from.
          const html = await page.evaluate(async (q) => {
            const res = await fetch(`/api/reports/cash-book/print${q}&format=html`, {
              credentials: 'include',
            });
            return res.text();
          }, query);
          const text = html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
          assert.ok(text.includes('Cash and Bank Report From 10/04/2024 To 20/04/2024'));
          assert.ok(text.includes('|ZZ CASH BOX|'));
          // AcLedger: records by VCH_DATE, VCH_NO; the counter account, not the book; IT_DESC under its line.
          const order = ['Z0003', 'Z0004', 'Z0005'].map((no) => text.indexOf(`|${no}|`));
          assert.ok(
            order.every((at) => at > 0) && [...order].sort((a, b) => a - b).join() === order.join(),
            `order ${order}`,
          );
          assert.ok(text.includes('ADVANCE'));
          // AcLedger.xml Section6 is suppressed while CR_AMT + DR_AMT = 0: the record without money prints no line.
          assert.ok(!text.includes('Z0006'), 'a record without money has no line');
          // Opening Cr 700 stands in the Credit column; closing Dr 350 is the balancing figure in the Credit column.
          assert.deepEqual(printRowsOf(html, 'opening')[0].slice(0, 3), [
            'Opening Balance :',
            '',
            '700.00',
          ]);
          assert.deepEqual(printRowsOf(html, 'transaction-total')[0].slice(0, 3), [
            'Transaction Total :',
            '1300.00',
            '950.00',
          ]);
          assert.deepEqual(printRowsOf(html, 'closing')[0], [
            'Closing Balance :',
            '',
            '350.00',
            '350.00',
            'Dr',
          ]);
          return {
            observation:
              'Print serves the AcLedger document from the same dataset: opening 700 Cr, totals 1,300 / 950, closing 350 Dr',
            expected: { query: Object.fromEntries(new URLSearchParams(query)) },
            output: Buffer.from(html),
          };
        }),
    ),
    C(
      'keyboard.enter-flow-and-mnemonics',
      'T17',
      'read-only',
      'RP_CASH_BANK.cs:4641-4735 and :3438: Enter walks From, To, Party Code and Book; the captions &Print &Excel &Cancel E&xit are Alt+P, Alt+E, Alt+C, Alt+X; Esc closes the form',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedCashBox(ctx);
          const { page, requests } = await ctx.session(inHistoricYear(USERS.admin.user));
          await openScreen(page);
          const id = () => page.evaluate(() => document.activeElement?.id);
          assert.equal(await id(), 'cb-from');
          await typeDate(page, 'From Date', '10042024');
          assert.equal(await id(), 'cb-to', 'Enter on From moves to To');
          await Promise.all([
            page.waitForResponse(
              (r) => r.url().includes('toDate=2024-04-20') && r.status() === 200,
            ),
            typeDate(page, 'To Date', '20042024'),
          ]);
          assert.equal(await id(), 'cb-party', 'Enter on To refills and moves to Party Code');
          // Alt+C is Cancel: back to the start state, the shop's day inside the session year (2024-2025), Book blank.
          const today = dmy(startDay(HISTORIC_FIRST, HISTORIC_LAST));
          await page.keyboard.press('Alt+KeyC');
          await page.waitForFunction((d) => document.getElementById('cb-from')?.value === d, today);
          assert.equal(await page.getByLabel('To Date', { exact: true }).inputValue(), today);
          // Alt+E is Excel: a file is saved.
          const [download] = await Promise.all([
            page.waitForEvent('download'),
            page.keyboard.press('Alt+KeyE'),
          ]);
          assert.match(download.suggestedFilename(), /\.xlsx$/);
          // Alt+P is Print: the document is requested.
          const printed = page.context().waitForEvent('response', {
            predicate: (r) => new URL(r.url()).pathname === '/api/reports/cash-book/print',
          });
          await page.keyboard.press('Alt+KeyP');
          assert.equal((await printed).status(), 200);
          // Esc closes the form.
          await page.goto('/dashboard');
          await page.goto(ROUTE);
          await page.getByRole('heading', { name: 'Cash Bank', exact: true }).waitFor();
          await page.getByRole('heading', { name: 'Cash Bank', exact: true }).click();
          await page.keyboard.press('Escape');
          await page.waitForURL('**/dashboard');
          assert.ok(requests.length > 0);
          return {
            observation: 'Enter walks the boxes, Alt+C resets, Alt+E and Alt+P output, Esc leaves',
            expected: { order: ['cb-from', 'cb-to', 'cb-party'], leaves: '/dashboard' },
          };
        }),
    ),
    C(
      'journey.receipt-appears-in-cash-bank',
      'T18',
      'read-only',
      'TR_CASH posts the receipt to the cash account (Ac_Ledr.cs:565-585); RP_CASH_BANK reads that ledger (:3149): the voucher saved on the screen is a row of the report, its party and amount as entered',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          // Save a Cash Received of 5,000 for the catalogue's local customer through the real screen.
          await page.goto('/txn/receipt');
          await page.getByLabel('Line 1 party', { exact: true }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
          const party = page.getByLabel('Line 1 party', { exact: true });
          await party.fill(PARTIES.local.code);
          await party
            .locator('xpath=..')
            .getByText(PARTIES.local.code, { exact: true })
            .first()
            .waitFor();
          await party.press('Enter');
          await page.getByLabel('Line 1 amount', { exact: true }).fill('5000');
          const [saved] = await Promise.all([
            page.waitForResponse(
              (r) =>
                /\/api\/receipts(\/|$)/.test(new URL(r.url()).pathname) &&
                r.request().method() === 'POST',
            ),
            button(page, 'Save').click(),
          ]);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          // The report, on its start state, lists the voucher on the cash account with the party and the money in.
          await openScreen(page);
          const row = grid(page)
            .locator('tbody tr', { hasText: vchNo })
            .filter({ hasText: PARTIES.local.name })
            .last();
          await row.waitFor();
          const cells = await row.locator('td').allInnerTexts();
          assert.equal(cells[2].trim(), vchNo);
          assert.equal(cells[4].trim(), PARTIES.local.name);
          assert.equal(cells[6].trim(), '5,000.00', 'money in is the cash account Dr');
          // The balance on the row is the independent running sum of the account's ledger (cash Dr minus Cr).
          const account = await defaultAccount(ctx);
          const [{ net }] = await ctx.rows(
            `SELECT coalesce(sum(coalesce("CR_AMT",0)-coalesce("DR_AMT",0)),0)::float net FROM "AC_DATA"
              WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "AC_CODE"=$2`,
            account.code,
          );
          const total = (await grid(page).locator('tbody tr.totals td').allInnerTexts()).map((t) =>
            t.trim(),
          );
          const shown = Number(total[8].replace(/,/g, '')) * (total[9] === 'Dr' ? -1 : 1);
          assert.ok(
            Math.abs(shown - net) < 0.005,
            `the report ends on the account's balance ${net}, shows ${shown}`,
          );
          await ctx.shot(page, 'receipt-in-cash-bank');
          // G113: a double click on the row opens the voucher in its own screen (DGV_DETL_DoubleClick,
          // RP_CASH_BANK.cs:3697-4132: CASH REC -> TR_CASH), the cursor in the date (TR_CASH.cs:3384-3392).
          await Promise.all([
            page.waitForURL((url) => url.pathname === '/txn/receipt', { timeout: 15_000 }),
            row.dblclick(),
          ]);
          const zoomed = new URL(page.url());
          assert.equal(zoomed.searchParams.get('vchNo'), vchNo);
          await button(page, `Update #${vchNo}`).waitFor({ timeout: 15_000 });
          await page.waitForFunction(
            () => document.activeElement === document.querySelector('[aria-label="Voucher date"]'),
            undefined,
            { timeout: 10_000 },
          );
          // The loaded voucher fills the boxes after the Update button shows; read them once the party and amount are in.
          await page.waitForFunction(
            () =>
              Boolean(document.querySelector('[aria-label="Line 1 party"]')?.value) &&
              Number(document.querySelector('input[aria-label="Line 1 amount"]')?.value) > 0,
            undefined,
            { timeout: 10_000 },
          );
          const opened = {
            voucherNo: await page.getByLabel('Voucher No', { exact: true }).inputValue(),
            party: await page.getByLabel('Line 1 party', { exact: true }).inputValue(),
            amount: Number(await page.getByLabel('Line 1 amount', { exact: true }).inputValue()),
          };
          assert.deepEqual(opened, { voucherNo: vchNo, party: PARTIES.local.code, amount: 5000 });
          await ctx.shot(page, 'cash-bank-zoom-1366x768');
          return {
            observation: `receipt ${vchNo} of 5,000 for ${PARTIES.local.code} is a row of the cash account; the closing balance equals the ledger sum; a double click opens ${zoomed.pathname}${zoomed.search}: ${JSON.stringify(opened)}`,
            expected: {
              vchNo,
              party: PARTIES.local.name,
              drAmt: '5,000.00',
              closing: net,
              ...opened,
            },
          };
        }),
    ),
  ],
};
