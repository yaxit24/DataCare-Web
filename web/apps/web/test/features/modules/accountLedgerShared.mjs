import assert from 'node:assert/strict';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';

/**
 * Helpers of the Ledger Report browser module (RP_LEDR): the case builders, the AC_DATA / AC_MAST seeds, the screen
 * actions and the print helpers. accountLedger.mjs holds the cases of the report's original screen,
 * accountLedgerScreenCases.mjs the WP-R1 cases (Op Balance row, remark, defaults, selectors, summary window, zoom);
 * both import from here so neither imports the other.
 */
export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `account-ledger.${id}`,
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
export const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

export const ROUTE = '/reports/account-ledger';
export const exec = (ctx, sql, ...params) =>
  ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
export const button = (page, name) => page.getByRole('button', { name, exact: true });

/** Codes/names the cases own, so cleanup is exact. */
export const CODES = ['Z100', 'Z200', 'Z300', 'Z400', 'Z500', 'Z600', 'Z700', 'Z800'];

export async function cleanCase(ctx) {
  await exec(
    ctx,
    `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
    CODES,
  );
  await exec(
    ctx,
    `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
    CODES,
  );
  await exec(ctx, `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "VCH_NO" LIKE 'Z%'`);
  await exec(
    ctx,
    `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Ledger Report'`,
    USERS.printViewer.user,
  );
}

export async function seedAccount(ctx, code, name, extra = {}) {
  await exec(
    ctx,
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CITY","AC_MOBILE",
       "AC_TYPE","AC_KHATA_NO","AC_AREA","AC_STATE","AC_REF_CODE","AC_MAIN_GR")
     VALUES($1,'01','01',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    code,
    name,
    extra.gr ?? 'DEBTOR',
    extra.city ?? 'RAJKOT',
    extra.mobile ?? '9000000009',
    extra.type ?? null,
    extra.khata ?? null,
    extra.area ?? null,
    extra.state ?? null,
    extra.ref ?? null,
    // A party (main group below '3') keeps its history across years; income and expense accounts count the session
    // year only (B126). The cases' accounts are parties.
    extra.mainGr ?? '1',
  );
}

let seq = 0;
export async function seedLeg(ctx, code, o) {
  seq += 1;
  await exec(
    ctx,
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY",
       "BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","ENTRY_TIME","DATA_TYPE")
     VALUES($1,'01','01',$2,$3,$4,'SAL',$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::timestamp,'A')`,
    o.year ?? ctx.coYear ?? yearOf(),
    o.book ?? 'SL',
    o.vchNo,
    o.date,
    `${ctx.tenantId}-ZK${seq}`,
    o.bookName ?? 'SALES',
    code,
    o.ldCode ?? null,
    o.cr ?? 0,
    o.dr ?? 0,
    o.itType ?? null,
    o.sign ?? null,
    o.fine ?? null,
    o.entry ?? `${o.date} 09:00:00`,
  );
}

export function yearOf() {
  const start = fiscalYearStart();
  return `${start}-${start + 1}`;
}

/**
 * The session's fiscal year and its opening date, read from the year's own YEAR_MAST row, so a case never computes the
 * year from the day it runs on (RP_LEDR.cs:4595 `MOp_dt`).
 */
export async function sessionYearOpening(ctx, page) {
  const { coYear } = await (await page.request.get('/api/me')).json();
  const [row] = await ctx.rows(
    `SELECT "OP_DATE"::date::text AS opening FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR"=$2`,
    coYear,
  );
  assert.ok(row?.opening, `the session year ${coYear} has an opening date`);
  return { coYear, opening: row.opening };
}

/** The desktop screen opens with the Op Balance row when anything precedes From; these dates bound the 2024 legs. */
export const FROM_2024 = '2024-04-01';
export const TO_2024 = '2024-04-30';

/** A date as the boxes show it (dd/MM/yyyy). */
export const desk = (iso) => iso.split('-').reverse().join('/');
/** Wait until the From box holds a date: the defaults are in. */
export const datesIn = (page) =>
  page.waitForFunction(() =>
    /^\d\d\/\d\d\/\d{4}$/.test(document.querySelector('#al-from')?.value ?? ''),
  );

/** Fill the two date boxes (they open on the year opening and today, RP_LEDR.cs:4595-4596). */
export async function setDates(page, from, to) {
  await page.locator('#al-from').fill(from);
  await page.locator('#al-to').fill(to);
}

/** Open Ledger Detail (or Voucher Summary) of one account for a period. */
export async function openDrill(page, view, code, from = FROM_2024, to = TO_2024) {
  await openScreen(page);
  await page.locator('#al-view').selectOption(view);
  await page.getByLabel('Account', { exact: true }).fill(code);
  await setDates(page, from, to);
  await button(page, 'Run').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="ledger-detail-grid"]'));
}

/**
 * Press Run (or the given key in a field) and return what the report route answered: its address and the account
 * names, so a case judges the answer the screen received and never the rows of an earlier run still on screen.
 */
export async function runSummary(page, trigger) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/reports/account-ledger?view=summary')),
    trigger ? trigger() : button(page, 'Run').click(),
  ]);
  assert.equal(res.status(), 200);
  const body = await res.json();
  return {
    url: new URL(res.url()),
    names: body.rows.map((r) => r.acName),
    rows: body.rows,
  };
}

/** The text of every cell of the n-th body row of the drill-down grid. */
export async function rowCells(page, n) {
  const row = page.locator('[data-testid="ledger-detail-grid"] tbody tr').nth(n);
  return (await row.locator('td').allInnerTexts()).map((c) => c.trim());
}

/** The footer cells of the drill-down grid. */
export async function footCells(page) {
  const row = page.locator('[data-testid="ledger-detail-grid"] tfoot tr').first();
  return (await row.locator('td').allInnerTexts()).map((c) => c.trim());
}

/** `byMenu`: without loading the page anew, so an entry that waits on another screen stays (O3). */
export async function openScreen(page, { byMenu = false } = {}) {
  if (byMenu) await page.locator(`nav a[href="${ROUTE}"]`).first().click();
  else await page.goto(ROUTE);
  await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
  // Run (the screen's one primary button) is off until the form defaults are in: a key pressed before that runs nothing.
  await page.locator('button.primary:not([disabled])').waitFor();
  // The screen fills the Account Summary itself once they are in (RP_LEDR_Activated, G203). A case starts after that
  // answer, so a request it makes, or a response it waits for, cannot be taken for the screen's own.
  await page.getByTestId('ledger-summary-grid').waitFor();
}

const literally = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/**
 * The Ledger Report's zoom into a voucher an entry screen saved (G110): Ledger Detail of `account` on the form's own
 * dates (From = the year opening, To = today, RP_LEDR.cs:4595-4596), then a double click on the row of `book`/`vchNo`
 * (DGV_DETL_DoubleClick, RP_LEDR.cs:11120), which opens the voucher's entry screen. The row is told apart by its Book
 * cell (the name of the leg's book, BOOK_DATA.BOOK_NAME, RP_LEDR.cs:6889) and its Vch No. Returns the address that opened.
 */
export async function zoomFromLedger(ctx, page, { account, book, vchNo, byMenu }) {
  const [leg] = await ctx.rows(
    `SELECT max(coalesce(b."BOOK_NAME", d."BOOK_NAME")) AS name
       FROM "AC_DATA" d
       LEFT JOIN "BOOK_DATA" b ON b.tenant_id=d.tenant_id AND b."CO_CODE"=d."CO_CODE" AND b."LC_CODE"=d."LC_CODE"
        AND b."CO_BOOK"=d."CO_BOOK"
      WHERE d.tenant_id=$1 AND d."CO_BOOK"=$2 AND d."VCH_NO"=$3 AND d."AC_CODE"=$4`,
    book,
    vchNo,
    account,
  );
  assert.ok(leg?.name, `voucher ${book} ${vchNo} posted a ledger leg of ${account}`);
  await openScreen(page, { byMenu });
  await page.locator('#al-view').selectOption('detail');
  await page.getByLabel('Account', { exact: true }).fill(account);
  await button(page, 'Run').click();
  const row = page
    .getByTestId('ledger-detail-grid')
    .locator('tbody tr')
    .filter({ has: page.locator('td:nth-child(2)', { hasText: literally(leg.name) }) })
    .filter({ has: page.locator('td:nth-child(3)', { hasText: literally(vchNo) }) });
  // A ledger of 400 lines and more draws only the lines in view (lib/rowWindow.ts): page down to the voucher.
  const lines = page.getByTestId('ledger-detail-grid').locator('tbody tr');
  await lines.first().waitFor();
  if (!(await row.count())) await lines.first().hover();
  for (let turns = 0; turns < 200 && !(await row.count()); turns += 1) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(60);
  }
  await row.first().waitFor();
  await Promise.all([
    page.waitForURL((url) => url.pathname !== ROUTE, { timeout: 15_000 }),
    row.first().dblclick(),
  ]);
  return new URL(page.url());
}

/**
 * The entry screen opened from a zoom shows the voucher and puts the cursor in the date, as the desktop form's
 * _Activated does with DC_Main.CurBookVch (TR_CASH.cs:3384-3392 and its twins): waits for `shown` (what the screen
 * shows once the voucher is in) and for the date box `date` (a selector) to hold the focus.
 */
export async function zoomedVoucherShown(page, { shown, date }) {
  await shown.waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    (selector) => document.activeElement === document.querySelector(selector),
    date,
    { timeout: 10_000 },
  );
}

export async function withCase(ctx, fn) {
  await cleanCase(ctx);
  try {
    return await fn();
  } finally {
    await cleanCase(ctx);
  }
}

/** Scenario A account: money -40 -> Dr 40; gold +1.75 -> Cr; silver -6.25 -> Dr. */
export async function seedAlpha(ctx) {
  await seedAccount(ctx, 'Z100', 'ZZ ALPHA');
  await seedLeg(ctx, 'Z100', { vchNo: 'Z0001', date: '2024-04-01', cr: 100 });
  await seedLeg(ctx, 'Z100', { vchNo: 'Z0002', date: '2024-04-02', dr: 140 });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0003',
    date: '2024-04-03',
    itType: 'G',
    sign: '+',
    fine: 2.5,
  });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0004',
    date: '2024-04-04',
    itType: 'G',
    sign: '-',
    fine: 0.75,
  });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0005',
    date: '2024-04-05',
    itType: 'S',
    sign: '-',
    fine: 6.25,
  });
}

/**
 * WP-20 print account Z600 (cases.md output.gold-figures): opening before the from date CR 100, G+ 1.5, S+ 2.256;
 * 2024-05-10 DR 40 with G- 0.5; 2024-06-15 CR 60 with G+ 2.0 and S- 1.0.
 */
export const PRINT_FROM = '2024-04-01';
export const PRINT_TO = '2024-06-30';
export async function seedPrintAccount(ctx) {
  await seedAccount(ctx, 'Z600', 'ZZ PRINT');
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6001',
    date: '2024-03-31',
    cr: 100,
    itType: 'G',
    sign: '+',
    fine: 1.5,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6002',
    date: '2024-03-31',
    itType: 'S',
    sign: '+',
    fine: 2.256,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6003',
    date: '2024-05-10',
    dr: 40,
    itType: 'G',
    sign: '-',
    fine: 0.5,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6004',
    date: '2024-06-15',
    cr: 60,
    itType: 'G',
    sign: '+',
    fine: 2.0,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6005',
    date: '2024-06-15',
    bookName: 'FINE JV',
    itType: 'S',
    sign: '-',
    fine: 1.0,
  });
}

/**
 * Double-click Z600 into its detail drill-down and run it for the print dates. The double click puts the year's opening
 * date (Z600 has no Ledger Date) in From (RP_LEDR.cs:6691-6724, B149), so the operator types the print dates again and
 * runs the drill-down for them.
 */
export async function drillIntoPrintAccount(page) {
  await openScreen(page);
  const row = page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first();
  await row.waitFor();
  await row.dblclick();
  await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
  await button(page, 'Gold').waitFor();
  await setDates(page, PRINT_FROM, PRINT_TO);
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes('/api/reports/account-ledger?view=detail') &&
        r.url().includes(`fromDate=${PRINT_FROM}`),
    ),
    button(page, 'Run').click(),
  ]);
}

/** Click a print button, answer the layout question, and return the question and the PDF response. */
export async function pressPrint(page, name, answerYes) {
  let question = null;
  // The harness accepts every dialog by default; this print answers its own question, then restores it.
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    question = dialog.message();
    void (answerYes ? dialog.accept() : dialog.dismiss());
  });
  try {
    const [response] = await Promise.all([
      page.waitForResponse((r) =>
        /\/api\/reports\/account-ledger\/[a-z-]+\/export\.pdf/.test(r.url()),
      ),
      button(page, name).click(),
    ]);
    return {
      question,
      url: response.url(),
      status: response.status(),
      type: response.headers()['content-type'] ?? '',
    };
  } finally {
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());
  }
}

/** The JSON behind a print: the same query the PDF used, from its data route. */
export async function printData(page, pdfUrl) {
  const path = new URL(pdfUrl).pathname.replace('/export.pdf', '') + new URL(pdfUrl).search;
  return page.evaluate(async (p) => {
    const res = await fetch(p, { credentials: 'include' });
    return { status: res.status, body: await res.json() };
  }, path);
}
