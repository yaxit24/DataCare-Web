import { newRow } from './gridRows.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { checkHelp, pickHelpRow } from './codeHelpShared.mjs';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';

import assert from 'node:assert/strict';
import { pressWhileLoading } from './pressWhileLoading.mjs';
import { inflateRawSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { salesScreen } from './salesInvoice.mjs';
import { assertGridAligned } from './gridAlignment.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { billHeadRows } from './printColour.mjs';

/** Frozen WP-11 browser contracts. No application report implementation is imported.
 * Template expectations: docs/parity/rpall-sales-inventory.md §4 and §6.2.
 * Accessible labels below are the dedicated-screen contract, not selectors for the generic launcher.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, expected, extra = {}) => ({
  id: `sales-report.${id}`,
  group,
  kind,
  source,
  expected,
  applicable: true,
  requiredEvidence: kind === 'output' ? ['browser', 'expected', 'output'] : ['browser', 'expected'],
  run: async (ctx) => {
    const result = await exercises[id](ctx);
    return { expected, ...result };
  },
  ...extra,
});

const writesNothing = (group) => ({
  id: `sales-report.${group.toLowerCase()}.not-applicable`,
  group,
  kind: 'read-only',
  source: 'docs/agent-prompts/lite/00b-REPORT-ADDENDUM.md (report version of the voucher matrix)',
  applicable: false,
  reason:
    'RP_ALL Sales Report writes nothing (every button only builds a selection formula and opens a template, ' +
    'RP_ALL.cs:7572-7678); the addendum turns the voucher groups into filters, totals, drill-down and output, ' +
    'covered by the T02, T03, T05 and T16 cases',
  requiredEvidence: ['browser', 'expected'],
  run: async () => ({}),
});

const ROUTE = '/reports/sales-report';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const MODES = [
  ['Sales Report', 'SaleReport'],
  ['Sales Reg', 'SalesSumm'],
  ['Item Wise', 'SalesItem'],
  ['Group Sales', 'SalesGroupWise'],
  ['Employ  Sales', 'EmpSaleReport'],
  ['Sale With Order', 'SalesWithOrder'],
];
// RP_ALL.cs:4723 {{BtnSlRpt.Text = "&Sales Report";}}
// RP_ALL.cs:4749 {{BtnSalesReg.Text = "&Sales Reg";}}
// RP_ALL.cs:4775 {{BtnSalesItem.Text = "&Item Wise";}}
const BUTTONS = [
  'Sales Report',
  'Sales Reg',
  'Item Wise',
  'Sales Bill',
  'Wh Sales',
  'Employ  Sales',
  'Cash/Bank Bill',
  'Wh Summ',
  'Emp  WhSales',
  'Counter Sales',
  'Sale With Order',
  'Group Sales',
  'Labour Work',
];
/** Today in the shop, the date the screens and the API default to (fixtures/businessClock.mjs). */
const today = () => businessToday();
// RP_ALL.cs:5619 {{mFromDt.Mask = "00/00/0000";}}: the date boxes are dd/MM/yyyy masks, not ISO inputs.
const display = (iso) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');
async function openReport(page) {
  await page.goto('/dashboard');
  const link = page.getByRole('link', { name: 'Sales Report', exact: true });
  // The sidebar is drawn after /me answers (gstReport.mjs waits the same way); count() alone races the render.
  await link.waitFor();
  assert.equal(await link.count(), 1, 'Reports navigation must expose Sales Report');
  assert.equal(
    await link.getAttribute('href'),
    ROUTE,
    'Sales Report must open its dedicated route',
  );
  await link.click();
  await page.waitForURL(`**${ROUTE}`);
  await page.getByRole('heading', { name: 'Sales Report', exact: true }).waitFor();
}
async function setField(page, label, value) {
  const input = field(page, label);
  if (label === 'From Date' || label === 'To Date') value = display(value);
  if (await input.evaluate((el) => el.tagName === 'SELECT')) await input.selectOption(value);
  else {
    await input.fill(value);
    await input.press('Tab');
  }
}
async function runReport(page, caption = 'Sales Report', answer = false, template = undefined) {
  // RP_ALL.cs:7584 {{if ((int)Interaction.MsgBox((object)"Sales Return (Creditnote) Report", (MsgBoxStyle)260, (object)DC_Main.MsgTitle) == 6)}}
  // RP_ALL.cs:11749 {{if ((int)Interaction.MsgBox((object)"Only Item Sales With Order", (MsgBoxStyle)4, (object)DC_Main.MsgTitle) == 6)}}
  const prompt =
    caption === 'Sale With Order'
      ? 'Only Item Sales With Order'
      : 'Sales Return (Creditnote) Report';
  const needsPrompt = ['Sales Report', 'Sales Reg', 'Item Wise', 'Sale With Order'].includes(
    caption,
  );
  let message;
  const onDialog = async (dialog) => {
    message = dialog.message();
    await (answer ? dialog.accept() : dialog.dismiss());
  };
  if (needsPrompt) page.once('dialog', onDialog);
  try {
    const responsePromise = page.waitForResponse(
      (r) => new URL(r.url()).pathname === `/api${ROUTE}` && r.request().method() === 'GET',
    );
    await button(page, caption).click();
    // Either an accessible web dialog or a native confirm implements the same desktop prompt.
    const dialog = page.getByRole('dialog').filter({ hasText: prompt });
    if (await dialog.count()) {
      message = await dialog.innerText();
      await dialog.getByRole('button', { name: answer ? 'Yes' : 'No', exact: true }).click();
    }
    const response = await responsePromise;
    assert.equal(response.status(), 200, 'report request succeeds');
    if (needsPrompt) assert.ok(message?.includes(prompt), `expected prompt: ${prompt}`);
    const result = await response.json();
    assert.equal(result.template, template ?? MODES.find(([name]) => name === caption)[1]);
    await page.locator('table').first().waitFor();
    return { result, query: new URL(response.url()).search };
  } finally {
    page.removeListener('dialog', onDialog);
  }
}
function ids(result) {
  return [...new Set(result.rows.map((row) => row.voucherKey))].sort();
}
function assertIds(result, vouchers) {
  assert.deepEqual(ids(result), vouchers.map((v) => `01|${v.book}|${v.no}`).sort());
}
async function visibleVouchers(page, vouchers) {
  for (const v of vouchers)
    await page.getByRole('cell', { name: v.no, exact: true }).first().waitFor();
}
function near(actual, expected, label) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < 0.005,
    `${label}: expected ${expected}, received ${actual}`,
  );
}
// SaleReport.xml Section10; SalesSumm.xml Sections7/8; inventory §6.2 explicitly counts bills once.
// Integer-priced fixtures avoid coupling the report oracle to the Sale writer's rounding implementation.
const LINES = [
  {
    itCode: 'GLD22',
    pcs: 1,
    grossWt: 2.2,
    netWt: 2,
    touch: 91.6,
    rate: 6000,
    labourType: 'fixed',
    labourFixed: 100,
  },
  {
    itCode: 'SLV92',
    pcs: 2,
    grossWt: 3.3,
    netWt: 3,
    touch: 92.5,
    rate: 80,
    labourType: 'fixed',
    labourFixed: 20,
  },
];
function sums(vouchers) {
  const out = { net: 0, tax: 0, total: 0, pcs: 0, gwt: 0, nwt: 0, labour: 0 };
  for (const v of vouchers) {
    let net = 0;
    for (const l of v.lines) {
      net += l.netWt * l.rate + (l.labourFixed ?? 0);
      out.pcs += l.pcs;
      out.gwt += l.grossWt;
      out.nwt += l.netWt;
      out.labour += l.labourFixed ?? 0;
    }
    out.net += net;
    out.tax += net * 0.03;
    out.total += net * 1.03;
  }
  return out;
}
function assertTotals(result, vouchers, register = false) {
  const e = sums(vouchers);
  const totals = register
    ? {
        netAmt: e.net,
        cgstTax: e.tax / 2,
        sgstTax: e.tax / 2,
        totAmt: e.total,
        cashAmt: 0,
        chqAmt: 0,
        advAmt: 0,
        oldGlAmt: 0,
        oldSlAmt: 0,
        kasarAmt: 0,
        billOs: e.total,
        nwt: e.nwt,
      }
    : {
        itmAmt: e.net,
        discAmt: 0,
        taxAmt: e.tax,
        vchAmt: e.total,
        pcs: e.pcs,
        gwt: e.gwt,
        nwt: e.nwt,
        lbrAmt: e.labour,
      };
  for (const [key, value] of Object.entries(totals)) near(result.totals[key], value, key);
  assert.equal(result.voucherCount, vouchers.length);
  return totals;
}
async function removeSale(page, voucher) {
  const base = `/api/sales/${voucher.no}?coBook=${voucher.book}`;
  const read = await page.request.get(base);
  if (read.status() === 404) return;
  assert.equal(read.status(), 200, 'cleanup reads current version');
  const body = await read.json();
  const deleted = await page.request.delete(
    `${base}&expectedVersion=${encodeURIComponent(body.version)}`,
  );
  assert.equal(deleted.status(), 200, 'cleanup deletes only its own voucher');
}
async function fixture(ctx, page, work) {
  // AC_MAST.AC_CODE is varchar(8): 'W11' + 5 hex digits is the longest unique code that fits.
  const code = `W11${randomUUID().replaceAll('-', '').slice(0, 5).toUpperCase()}`;
  const vouchers = [];
  await ctx.rows(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE","AC_CITY","AC_AREA")
    VALUES ($1,'01','01',$2,'WP11 SNAPSHOT','10','L','WP11 CITY','WP11 AREA') RETURNING 1`,
    code,
  );
  const create = async ({ date = today(), book = 'SL', lines = LINES } = {}) => {
    const payload = {
      acCode: code,
      acName: 'WP11 SNAPSHOT',
      vchDate: date,
      taxRatePct: 3,
      interState: false,
      lines,
    };
    const response = await page.request.post(`/api/sales?coBook=${book}`, { data: payload });
    assert.equal(response.status(), 201, 'Sales Invoice API seeds source voucher');
    const body = await response.json();
    const v = { no: String(body.vchNo).padStart(5, '0'), book, date, lines, payload };
    vouchers.push(v);
    return v;
  };
  try {
    return await work({ code, vouchers, create });
  } finally {
    for (const v of [...vouchers].reverse()) await removeSale(page, v);
    await ctx.rows(
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2 RETURNING 1`,
      code,
    );
  }
}
async function scoped(page, code, from = today(), to = from) {
  await setField(page, 'From Date', from);
  await setField(page, 'To Date', to);
  await setField(page, 'Party Code', code);
}
async function withFixture(ctx, work) {
  const { page } = await ctx.session();
  await openReport(page);
  return fixture(ctx, page, async (f) => {
    const evidence = await work(page, f);
    await ctx.shot(page, 'sales-report');
    return evidence;
  });
}
async function footprint(ctx) {
  return ctx.rows(`SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sales,
    (SELECT count(*) FROM "SL_DETL" WHERE tenant_id=$1)::int lines,
    (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ledger,
    (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1)::int stock`);
}
/**
 * G397: the room between a printed tag number's last letter and the next text of its line, in CSS px, measured on the
 * print page itself (as approvalReportRp.mjs pending-tag-number-whole does).
 */
async function tagGap(page, paper, tagNo) {
  const sheet = await page.context().newPage();
  try {
    await sheet.setContent(paper);
    return await sheet.evaluate((text) => {
      const rect = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const tag = [...document.querySelectorAll('tbody b')].find((e) => e.textContent === text);
      const mine = rect(tag);
      const next = [...tag.parentElement.children]
        .filter((e) => e !== tag && e.textContent.trim())
        .map(rect)
        .filter((r) => r.left > mine.left && Math.abs(r.top - mine.top) < 6);
      return Math.min(...next.map((r) => r.left)) - mine.right;
    }, tagNo);
  } finally {
    await sheet.close();
  }
}
const exercises = {
  // G396: the bills the report prints keep their head row without background graphics (printColour.mjs).
  'print.bill-head-rows-without-background-graphics': billHeadRows,
  async 'entry.defaults-and-thirteen-buttons'(ctx) {
    const { page } = await ctx.session();
    await openReport(page);
    // RP_ALL.cs:7197 {{mFromDt.Text = Conversions.ToString(DC_Main.MsSysDate);}}
    // RP_ALL.cs:7203 {{mToDt.Text = Conversions.ToString(DC_Main.MsSysDate);}}
    assert.equal(await field(page, 'From Date').inputValue(), display(today()));
    assert.equal(await field(page, 'To Date').inputValue(), display(today()));
    // RP_ALL.cs:6664 {{((Control)tLcCode).Enabled = false;}}
    assert.equal(await field(page, 'lc Code').inputValue(), '01');
    assert.equal(await field(page, 'lc Code').isDisabled(), true);
    // U272: the name box beside lc Code shows the location's name at open (RP_ALL.cs:6590-6603 tLcName = MLc_Name), and
    // every code box has one.
    await page.setViewportSize({ width: 1366, height: 768 });
    const [lc] = await ctx.rows(
      `SELECT coalesce("LC_NAME",'') n FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'`,
    );
    await page.waitForFunction(
      (want) => document.querySelector('input[data-lookup-name="lc Code"]')?.value === want,
      lc.n,
      { timeout: 8000 },
    );
    for (const caption of ['lc Code', 'Book', 'Pr Code', 'Gr Code', 'Party Code'])
      assert.equal(await page.getByLabel(`${caption} Name`, { exact: true }).count(), 1, caption);
    // RP_ALL.cs:6680 {{((Control)cboEmploy).Visible = true;}}
    // RP_ALL.cs:6681 {{((Control)chkBookSelect).Visible = true;}}
    assert.equal(await field(page, 'Employ').isVisible(), true);
    assert.equal(await field(page, 'Select Book').isVisible(), true);
    assert.equal(await field(page, 'State').isVisible(), false);
    for (const caption of BUTTONS)
      assert.equal(await button(page, caption).isVisible(), true, caption);
    for (const caption of ['Item Bill', 'B2B Bill'])
      assert.equal(await button(page, caption).isVisible(), false);
    const { page: denied } = await ctx.session(as(USERS.printViewer.user));
    assert.equal(
      (await denied.request.get(`/api${ROUTE}?fromDate=${today()}&toDate=${today()}`)).status(),
      403,
    );
    await ctx.shot(page, 'defaults');
    return { observation: 'Dedicated navigation, defaults, Lite actions and API right checked' };
  },
  async 'filters.one-at-a-time'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const a = await create({ lines: [LINES[0]] });
      const b = await create({ lines: [LINES[1]] });
      await scoped(page, code);
      // RP_ALL.cs:7631 {{CurFormula = CurFormula + " And {SL_DATA.AC_CODE} = '" + tAcCode.Text + "'";}}
      const selectors = [
        ['Book', 'SL', [a, b]],
        ['City', 'WP11 CITY', [a, b]],
        ['Area', 'WP11 AREA', [a, b]],
        ['Item Type', 'Gold', [a]],
        ['Item Type', 'Silver', [b]],
        ['Employ', 'WP11-NONE', []],
      ];
      for (const [label, value, expected] of selectors) {
        await setField(page, label, value);
        const { result } = await runReport(page);
        assertIds(result, expected);
        await visibleVouchers(page, expected);
        await setField(page, label, '');
      }
      await setField(page, 'Gr Code', 'E1');
      const item = await runReport(page, 'Item Wise');
      assertIds(item.result, [a]);
      const register = await runReport(page, 'Sales Reg');
      assertIds(register.result, [a, b]);
      assert.ok(register.result.ignoredFilters.includes('grCode'));
      await page
        .getByText(/ignored/i)
        .first()
        .waitFor();
      await setField(page, 'Gr Code', '');
      // RP_ALL.cs:11398 {{Interaction.MsgBox((object)"Book Selection is Ok...", (MsgBoxStyle)0, (object)null);}}
      await field(page, 'Select Book').check();
      // FSL Fine Sale, SL Sales and TSL Tour Sales all contain "SL": pick the book whose code is SL.
      await page.getByRole('checkbox', { name: /^SL / }).check();
      await button(page, 'Ok').click();
      const chosen = page.getByRole('alertdialog', { name: 'Book Selection is Ok...' });
      await chosen.getByRole('button', { name: 'OK', exact: true }).click();
      await chosen.waitFor({ state: 'detached' });
      assertIds((await runReport(page)).result, [a, b]);
      // Taking the tick off only hides the list: the chosen book stays in force (RP_ALL.cs:11287-11303, RSL-014).
      await field(page, 'Select Book').uncheck();
      const hidden = await runReport(page);
      assert.equal(new URLSearchParams(hidden.query).get('books'), 'SL');
      assertIds(hidden.result, [a, b]);
      return {
        observation: 'Independent selector results and ignored group selector checked',
        expected: { gold: 1, silver: 1, book: 2, employee: 0 },
      };
    });
  },
  async 'filters.combined-and-year-boundary'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const year = Number(today().slice(0, 4)) - (Number(today().slice(5, 7)) < 4 ? 1 : 0);
      const from = `${year}-04-01`,
        to = `${year + 1}-03-31`;
      const a = await create({ date: from });
      const b = await create({ date: to });
      await scoped(page, code, from, to);
      await setField(page, 'Book', 'SL');
      await setField(page, 'City', 'WP11 CITY');
      assertIds((await runReport(page)).result, [a, b]);
      await setField(page, 'City', 'WP11 OTHER');
      assertIds((await runReport(page)).result, []);
      await setField(page, 'City', 'WP11 CITY');
      await setField(page, 'From Date', `${year}-04-02`);
      assertIds((await runReport(page)).result, [b]);
      await setField(page, 'To Date', `${year + 1}-03-30`);
      assertIds((await runReport(page)).result, []);
      return {
        observation: 'Fiscal endpoints are inclusive; conjunction and excluded endpoints checked',
      };
    });
  },
  async 'formula.register-report-totals'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const vouchers = [await create(), await create({ lines: [LINES[1]] })];
      await scoped(page, code);
      const report = await runReport(page);
      assertIds(report.result, vouchers);
      const expected = assertTotals(report.result, vouchers);
      await visibleVouchers(page, vouchers);
      const register = await runReport(page, 'Sales Reg');
      const reg = assertTotals(register.result, vouchers, true);
      assert.equal(register.result.groups.length, 1);
      for (const [key, value] of Object.entries(reg))
        near(register.result.groups[0].totals[key], value, key);
      await page.getByRole('cell', { name: 'DATE TOTAL :', exact: true }).waitFor();
      return {
        observation: 'Multi-line bills counted once in both templates and date subtotal',
        expected: { report: expected, register: reg },
      };
    });
  },
  async 'formula.item-group-employee-order'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const v = await create();
      await scoped(page, code);
      for (const mode of ['Item Wise', 'Group Sales']) {
        const { result } = await runReport(page, mode);
        near(result.totals.lineNetAmt, sums([v]).net, 'line net');
        near(result.totals.nwt, 5, 'weight');
        const groups = result.groups.filter((g) => g.depth === 0);
        assert.deepEqual(groups.map((g) => g.key).sort(), ['G', 'S']);
        near(groups.find((g) => g.key === 'G').totals.lineNetAmt, 12100, 'gold subtotal');
        near(groups.find((g) => g.key === 'S').totals.lineNetAmt, 260, 'silver subtotal');
        if (mode === 'Group Sales') {
          assert.deepEqual(result.rows, []);
          near(result.totals.itmTotAmt, 12360 * 1.03, 'group total incl tax');
        }
      }
      const employee = (await runReport(page, 'Employ  Sales')).result;
      assert.equal(employee.grandTotal, false);
      near(employee.groups[0].totals.vchAmt, 12360 * 1.03, 'employee total');
      await page.getByRole('cell', { name: 'Total :', exact: true }).first().waitFor();
      const order = (await runReport(page, 'Sale With Order')).result;
      near(order.totals.lineNetAmt, 12360, 'order detail total');
      near(order.totals.pcs, 3, 'order pcs');
      assert.equal((await runReport(page, 'Sale With Order', true)).result.rows.length, 0);
      return {
        observation: 'Item/group header sums, employee footer and order prompt checked',
        expected: sums([v]),
      };
    });
  },
  async 'lookup.party-book-product-group'(ctx) {
    return withFixture(ctx, async (page, { code }) => {
      for (const [label, value] of [
        ['Party Code', code],
        ['Book', 'SL'],
        ['Gr Code', 'E1'],
      ]) {
        await field(page, label).fill('WP11 UNKNOWN');
        await field(page, label).press('Enter');
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        await page.keyboard.press('Escape');
        assert.equal(await dialog.isVisible(), false);
        await field(page, label).fill(value);
        await field(page, label).press('Enter');
        if (await dialog.isVisible()) await pickHelpRow(page, value);
        assert.equal(await field(page, label).inputValue(), value);
      }
      await field(page, 'Pr Code').fill('WP11 UNKNOWN');
      await field(page, 'Pr Code').press('Enter');
      await page.getByRole('dialog').waitFor();
      await page.keyboard.press('Escape');
      // Exercise real overlapping lookups without mocking either business response.
      await field(page, 'Party Code').fill('WP11 UNKNOWN');
      await field(page, 'Party Code').press('Enter');
      await page.keyboard.press('Escape');
      await field(page, 'Party Code').fill(code);
      await field(page, 'Party Code').press('Tab');
      await page.waitForLoadState('networkidle');
      assert.equal(await field(page, 'Party Code').inputValue(), code);
      // B140: Enter takes the code that was typed (the desktop reads AC_CODE = <typed>, TR_PURC.cs:14628-14630). Sixty-five
      // other codes contain it and sort before it, so the exact code is outside the first rows of the list unless the
      // lookup ranks it first; without it the help opened instead of the party being taken.
      const exact = 'Q140';
      await ctx.rows(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
         SELECT $1,'01','01',c,n,'10'
           FROM (SELECT $2::text c,'B140 EXACT' n
                 UNION ALL SELECT lpad(i::text,3,'0')||$2,'B140 CONTAINS '||i FROM generate_series(1,65) i) t
         RETURNING 1`,
        exact,
      );
      try {
        await field(page, 'Party Code').fill(exact);
        await field(page, 'Party Code').press('Enter');
        // U272: the name shows in the read-only name box beside the code (RP_ALL.cs:7346-7353 tAcName).
        await page.waitForFunction(
          () =>
            document.querySelector('input[data-lookup-name="Party Code"]')?.value === 'B140 EXACT',
        );
        assert.equal(await field(page, 'Party Code').inputValue(), exact);
        assert.equal(await page.getByRole('dialog').count(), 0, 'the help did not open');
        // RSL-008: the help holds every party (66 more here), with the seven columns of RP_ALL.cs:7316-7340.
        const help = await checkHelp(
          page,
          field(page, 'Party Code'),
          ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'],
          67,
        );
        assert.ok(help.rows > 60);
      } finally {
        await ctx.rows(
          `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" LIKE '%'||$2 RETURNING 1`,
          exact,
        );
      }
      return {
        observation:
          'Enter/help, selection, cancellation, overlapping party lookup and the exact code among 65 that contain it checked',
      };
    });
  },
  async 'grouping.templates-and-zoom'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const v = await create();
      await scoped(page, code);
      const expected = [
        ['coBook'],
        ['vchDate'],
        ['itType', 'prCode'],
        ['itType', 'grCode'],
        ['empCode'],
        [],
      ];
      for (let i = 0; i < MODES.length; i++) {
        const { result } = await runReport(page, MODES[i][0]);
        assert.deepEqual(
          result.groupLevels.map((g) => g.key),
          expected[i],
        );
      }
      await runReport(page);
      await page.getByRole('cell', { name: v.no, exact: true }).first().dblclick();
      await page.waitForURL('**/txn/sales**');
      // The Sales Invoice screen loads the voucher after the route opens (GET /sales/:no).
      const voucherNo = page.getByLabel('Voucher No', { exact: true });
      for (let i = 0; i < 50 && (await voucherNo.inputValue()) !== v.no; i++)
        await page.waitForTimeout(100);
      assert.equal(await page.getByLabel('Voucher No', { exact: true }).inputValue(), v.no);
      // The number box alone proves the route opened, not that the sale loaded: the party the GET
      // returned must also render (page.tsx setAcName), so a zoom that loaded nothing cannot pass.
      const customer = salesScreen.field(page, 'Customer Name');
      for (let i = 0; i < 50 && (await customer.inputValue()) !== v.payload.acName; i++)
        await page.waitForTimeout(100);
      assert.equal(await customer.inputValue(), v.payload.acName);
      await page.goBack();
      await page.waitForURL(`**${ROUTE}`);
      await visibleVouchers(page, [v]);
      return {
        observation: 'Six template group hierarchies and voucher zoom/back checked',
        expected: { party: v.payload.acName },
      };
    });
  },
  async 'invalid.dates-and-empty'(ctx) {
    const { page } = await ctx.session();
    await openReport(page);
    const before = await footprint(ctx);
    const requests = [];
    const listener = (r) => {
      if (new URL(r.url()).pathname === `/api${ROUTE}`) requests.push(r.url());
    };
    page.on('request', listener);
    // RP_ALL.cs:7510-7524 mFromDt_KeyDown runs DC_Main.SetDate (DC_Main.cs:1561-1683): an impossible day is refused with
    // "Date Not Valid..." and nothing runs. (An empty box is not invalid: SetDate completes it to today.)
    await field(page, 'From Date').fill('32/01/2026');
    await button(page, 'Sales Report').click();
    await page.getByRole('alertdialog', { name: 'Date Not Valid...' }).waitFor();
    assert.deepEqual(requests, []);
    page.removeListener('request', listener);
    await page.getByRole('alertdialog').getByRole('button', { name: 'OK', exact: true }).click();
    await scoped(page, 'WP11-NONE', '2026-04-02', '2026-04-01');
    const { result } = await runReport(page);
    assert.deepEqual(result.rows, []);
    assert.ok(Object.values(result.totals).every((n) => n === 0));
    await scoped(page, 'WP11-NONE');
    assertIds((await runReport(page)).result, []);
    const after = await footprint(ctx);
    assert.deepEqual(after, before);
    return {
      observation: 'Invalid date refused before request; reversed and empty ranges are empty',
      database: { before, after },
    };
  },
  async 'source.create-edit-delete-return'(ctx) {
    return lifecycle(ctx, false);
  },
  async 'scope.tenant-company-location-year-book-rights'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const v = await create();
      await scoped(page, code);
      const before = await footprint(ctx);
      const { result, query } = await runReport(page);
      assertIds(result, [v]);
      assertTotals(result, [v]);
      await setField(page, 'Book', 'WP11-NONE');
      assertIds((await runReport(page)).result, []);
      const { page: denied } = await ctx.session(as(USERS.printViewer.user));
      for (const suffix of ['', '/export.csv', '/export.xlsx'])
        assert.equal((await denied.request.get(`/api${ROUTE}${suffix}${query}`)).status(), 403);
      // RP_ALL.cs:6660-6665: outside head office the report location is locked; naming one (even repeated)
      // is refused rather than widening or switching the branch.
      for (const extra of ['&reportLcCode=02', '&reportLcCode=01&reportLcCode=02']) {
        const locked = await page.request.get(`/api${ROUTE}${query}${extra}`);
        assert.equal(locked.status(), 400);
        assert.equal((await locked.json()).error, 'location-locked');
      }
      const after = await footprint(ctx);
      assert.deepEqual(after, before);
      return {
        observation:
          'Exact own voucher set, book narrowing and unauthorized report/exports checked',
        database: { before, after },
      };
    });
  },
  async 'history.live-master-and-snapshot'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const v = await create();
      await ctx.rows(
        `UPDATE "AC_MAST" SET "AC_NAME"='WP11 RENAMED' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2 RETURNING 1`,
        code,
      );
      await scoped(page, code);
      // SaleReport.xml Section4 binds SL_DATA.AC_NAME; SalesSumm.xml binds AC_MAST.AC_NAME (inventory §4).
      const report = (await runReport(page)).result;
      assertIds(report, [v]);
      assert.equal(report.rows.find((r) => r.level === 'voucher').cells.acName, 'WP11 SNAPSHOT');
      await page.getByRole('cell', { name: 'WP11 SNAPSHOT', exact: true }).waitFor();
      const register = (await runReport(page, 'Sales Reg')).result;
      assert.equal(
        register.rows.find((r) => r.level === 'voucher').cells.partyName,
        'WP11 RENAMED',
      );
      await page.getByRole('cell', { name: 'WP11 RENAMED', exact: true }).waitFor();
      return { observation: 'Bill snapshot and live party name remain distinct after master edit' };
    });
  },
  async 'output.grid-pdf-xlsx-csv-match'(ctx) {
    return outputs(ctx);
  },
  async 'keyboard.selector-run-flow'(ctx) {
    const { page } = await ctx.session();
    await openReport(page);
    // RSL-015: Cancel blanks the text boxes and dates and keeps the lists' choice (RP_ALL.cs:7140-7158).
    await field(page, 'Item Type').selectOption({ index: 1 });
    const kept = await field(page, 'Item Type').inputValue();
    await field(page, 'Book').fill('SL');
    await button(page, 'Cancel').click();
    assert.equal(await field(page, 'Book').inputValue(), '');
    assert.equal(await field(page, 'Item Type').inputValue(), kept);
    await field(page, 'Item Type').selectOption('');
    // A button pressed while a report loads is kept: each handler opens its report in the click (RP_ALL.cs:7556-7760).
    const kind = async () => (await page.locator('main').innerText()).toUpperCase();
    const { body } = await pressWhileLoading(
      page,
      ROUTE,
      () => button(page, 'Counter Sales').click(),
      () => button(page, 'Group Sales').click(),
    );
    assert.equal(body.mode, 'group');
    assert.ok(
      (await kind()).includes(body.title.toUpperCase()),
      `the last press is shown: ${body.title}`,
    );
    // Enter on an empty Pr Code jumps straight to City (RP_ALL.cs:7505 {{((Control)cboCity).Focus();}}); Gr Code and Party
    // Code send {tab} (:9291, :7427), so they are walked from their own boxes. lc Code is disabled for a location user.
    const walk = async (flow) => {
      await field(page, flow[0]).focus();
      for (let i = 1; i < flow.length; i++) {
        await page.keyboard.press('Enter');
        assert.equal(
          await field(page, flow[i]).evaluate((el) => el === document.activeElement),
          true,
          flow[i],
        );
      }
    };
    await walk(['From Date', 'To Date', 'Book', 'Pr Code', 'City', 'Area', 'Item Type']);
    // U157: a blank Gr Code is "not found" (GROUP_MAST WHERE GR_CODE = '', RP_ALL.cs:9188-9210), so Enter opens the
    // group help instead of moving on; Esc closes it.
    await page.setViewportSize({ width: 1366, height: 768 });
    await field(page, 'Gr Code').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Gr Code help' }).waitFor();
    await page.keyboard.press('Escape');
    await walk(['Party Code', 'City']);
    // U127: the caption's underlined letter is its mnemonic; Alt+S from a selector clicks the first &S button.
    const accesskey = await button(page, 'Sales Report').getAttribute('data-report-key');
    assert.equal(accesskey, 'S', 'Sales Report access key');
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === `/api${ROUTE}`);
    page.once('dialog', (d) => d.dismiss());
    await page.keyboard.press(`Alt+${accesskey}`);
    const dialog = page.getByRole('dialog').filter({ hasText: 'Sales Return (Creditnote) Report' });
    await dialog.waitFor();
    // U488: a message box in the middle of the screen, over the form, with the cursor on No (MsgBoxStyle 260).
    const box = await dialog.boundingBox();
    const view = page.viewportSize();
    assert.ok(Math.abs(box.x + box.width / 2 - view.width / 2) < 20, 'centred across');
    assert.ok(Math.abs(box.y + box.height / 2 - view.height / 2) < 20, 'centred down');
    const covered = await button(page, 'Sales Report').evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !el.contains(top);
    });
    assert.ok(covered, 'the form takes no click under the question');
    const focused = () => page.evaluate(() => document.activeElement?.textContent);
    assert.equal(await focused(), 'No');
    await page.keyboard.press('Tab');
    assert.equal(await focused(), 'Yes', 'Tab stays in the question');
    await page.keyboard.press('Escape');
    assert.equal(await dialog.count(), 1, 'a Yes / No box takes no Esc');
    await page.keyboard.press('n');
    assert.equal((await response).status(), 200);
    await dialog.waitFor({ state: 'detached' });
    assert.ok((await focused())?.includes('Sales Report'), 'the cursor is back on the button');
    // RP_ALL.cs:7261-7263 {{((Form)this).Close();}}
    await page.keyboard.press('Escape');
    await page.waitForURL((url) => url.pathname !== ROUTE);
    return { observation: 'Keyboard selector traversal, access key, No and Escape checked' };
  },
  async 'journey.create-edit-delete-return-reconcile'(ctx) {
    return lifecycle(ctx, true);
  },
};

async function lifecycle(ctx, reconcile) {
  return withFixture(ctx, async (page, { code, vouchers }) => {
    await salesScreen.openSales(page);
    await salesScreen.pickParty(page, code);
    await salesScreen.fillLine(page, 0, {
      item: 'GLD22',
      pcs: '1',
      gross: '2.2',
      net: '2',
      touch: '91.6',
      rate: '6000',
      making: '50',
    });
    await newRow(page);
    await salesScreen.fillLine(page, 1, {
      item: 'SLV92',
      pcs: '2',
      gross: '3.3',
      net: '3',
      touch: '92.5',
      rate: '80',
      making: '0',
    });
    const saved = await salesScreen.save(page);
    assert.equal(saved.status(), 201);
    const no = String((await saved.json()).vchNo).padStart(5, '0');
    const v = { no, book: 'SL', lines: [LINES[0], { ...LINES[1], labourFixed: 0 }] };
    vouchers.push(v);
    const observations = [];
    const check = async () => {
      await openReport(page);
      await scoped(page, code);
      const { result } = await runReport(page);
      assertIds(result, [v]);
      assertTotals(result, [v]);
      await visibleVouchers(page, [v]);
      const h = await salesScreen.header(ctx, no);
      const ledger = await salesScreen.ledger(ctx, no);
      const expected = sums([v]);
      near(h[0].net, expected.net, 'persisted net');
      near(h[0].tax, expected.tax, 'persisted tax');
      near(h[0].tot, expected.total, 'persisted bill total');
      if (reconcile) {
        near(
          ledger.reduce((sum, r) => sum + r.dr - r.cr, 0),
          0,
          'balanced ledger',
        );
        near(
          ledger.filter((r) => r.ac === code).reduce((sum, r) => sum + r.dr - r.cr, 0),
          expected.total,
          'party ledger reconciles',
        );
      }
      observations.push({ expected, header: h, ledger });
    };
    await check();
    const load = async () => {
      await salesScreen.openSales(page);
      await fillVoucherNo(page, no);
      await button(page, 'Load').click();
      await page
        .getByTestId('sales-loaded')
        .filter({ hasText: `Loaded #${no}` })
        .waitFor();
    };
    await load();
    await salesScreen.cell(page, 0, 6).fill('6100');
    assert.equal((await salesScreen.save(page, 'Save')).status(), 200);
    v.lines = [{ ...v.lines[0], rate: 6100 }, v.lines[1]];
    await check();
    await load();
    const [deleted] = await Promise.all([
      page.waitForResponse(
        (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
      ),
      button(page, 'Delete').click(),
    ]);
    assert.equal(deleted.status(), 200);
    vouchers.splice(vouchers.indexOf(v), 1);
    await openReport(page);
    await scoped(page, code);
    const empty = (await runReport(page)).result;
    assertIds(empty, []);
    assertTotals(empty, []);
    const remaining = {
      header: await salesScreen.header(ctx, no),
      lines: await salesScreen.lines(ctx, no),
      ledger: await salesScreen.ledger(ctx, no),
    };
    assert.deepEqual(remaining, { header: [], lines: [], ledger: [] });
    // B04: a Sales Return of the same customer is listed only when the operator answers Yes to the return prompt
    // (RP_ALL.cs:7584), selected by RTN_NET_AMT <> 0 with @ItmAmt = RTN_NET_AMT and @VchAmt = RTN_TOT_AMT
    // (SaleRtnReport). Line GLD22 net 2 x 6,000 = 12,000 + labour 100 = 12,100 (TR_SALE_RTN.cs:4955, whole rupees);
    // tax round(12,100 x 3%) = 363 (:16402); total round(12,463) = 12,463 (:16405).
    const posted = await page.request.post('/api/sales-returns?coBook=SRT', {
      data: {
        acCode: code,
        acName: 'WP11 SNAPSHOT',
        vchDate: today(),
        taxRatePct: 3,
        interState: false,
        lines: [LINES[0]],
      },
    });
    assert.equal(posted.status(), 201, await posted.text());
    const rtnNo = String((await posted.json()).vchNo).padStart(5, '0');
    const rtn = { no: rtnNo, book: 'SRT' };
    try {
      await openReport(page);
      await scoped(page, code);
      const saleOnly = (await runReport(page, 'Sales Report', false)).result;
      assertIds(saleOnly, []);
      await openReport(page);
      await scoped(page, code);
      const returns = (await runReport(page, 'Sales Report', true, 'SaleRtnReport')).result;
      assertIds(returns, [rtn]);
      near(returns.totals.itmAmt, 12100, 'return item amount (RTN_NET_AMT)');
      near(returns.totals.taxAmt, 363, 'return tax');
      near(returns.totals.vchAmt, 12463, 'return voucher amount (RTN_TOT_AMT)');
      observations.push({ saleOnly: ids(saleOnly), returns: ids(returns), totals: returns.totals });
    } finally {
      const base = `/api/sales-returns/${rtnNo}?coBook=SRT`;
      const read = await page.request.get(base);
      if (read.status() === 200) {
        const { version } = await read.json();
        const gone = await page.request.delete(
          `${base}&expectedVersion=${encodeURIComponent(version)}`,
        );
        assert.equal(gone.status(), 200, 'cleanup deletes the return');
      }
    }
    return {
      observation: `Sale create/edit/delete executed; return ${rtnNo} listed only under the return prompt`,
      expected: {
        sale: 'create/edit/delete reconcile',
        return: { itmAmt: 12100, taxAmt: 363, vchAmt: 12463 },
      },
      database: { observations, remaining },
      downstream: { empty },
    };
  });
}
function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' && !quoted) {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
async function outputs(ctx) {
  return withFixture(ctx, async (page, { code, create }) => {
    const vouchers = [];
    for (let i = 0; i < 55; i++) vouchers.push(await create({ lines: [LINES[i % 2]] }));
    await scoped(page, code);
    const captures = [];
    for (const [caption] of MODES) {
      const { result } = await runReport(page, caption);
      if (caption === 'Sales Report') assertTotals(result, vouchers);
      if (caption === 'Sales Reg') assertTotals(result, vouchers, true);
      const exports = {};
      for (const [label, suffix] of [
        ['CSV', 'csv'],
        ['Excel', 'xlsx'],
      ]) {
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 60_000 }),
          button(page, label).click(),
        ]);
        assert.equal(await download.failure(), null);
        const stream = await download.createReadStream();
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        exports[suffix] = Buffer.concat(chunks);
      }
      const csv = parseCsv(exports.csv.toString('utf8'));
      const sheets = readXlsx(exports.xlsx);
      assert.equal(sheets.length, 1);
      const width = csv[0].length;
      const normalized = sheets[0].rows.map((row) =>
        Array.from({ length: width }, (_, i) => row[i] ?? ''),
      );
      assert.deepEqual(normalized, csv, 'CSV and XLSX preserve every band and cell');
      const headers = await page.locator('table thead tr').last().locator('th').allTextContents();
      // U155: the grid has no Band column (the export keeps its _band column, the first CSV column).
      assert.deepEqual(headers, csv[0].slice(1), 'grid and export column order');
      // The frozen case requires every page, not only the first visible page.
      const gridRows = [];
      for (let n = 0; n < 100; n++) {
        gridRows.push(
          ...(await page
            .locator('table tbody tr')
            .evaluateAll((rows) =>
              rows.map((row) =>
                [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim()),
              ),
            )),
        );
        const next = button(page, 'Next');
        if (!(await next.count()) || (await next.isDisabled())) break;
        await next.click();
      }
      const footer = await page
        .locator('table tfoot tr')
        .evaluateAll((rows) =>
          rows.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim())),
        );
      // U155: the grid prints a band's label (the export's _band column, indented by exportRows.ts; a table cell's text
      // is trimmed) in the line's first empty data cell; a detail row (voucher / line / sub) prints no label.
      const unindent = (rows) =>
        rows.map(([band, ...rest]) => {
          const label = ['voucher', 'line', 'sub'].includes(band) ? '' : band.trim();
          const out = [...rest];
          if (label) {
            const empty = out.indexOf('');
            if (empty >= 0) out[empty] = label;
            else out[0] = `${label} ${out[0]}`;
          }
          return out;
        });
      assert.deepEqual(
        [...gridRows, ...footer],
        unindent(csv.slice(1)),
        'grid pages and output rows match',
      );
      // Print opens the page the desktop's preview shows (U391): company, title, and the figures of the grid.
      const pdfPath = '/api/reports/sales-report/export.pdf';
      const [popup, asked] = await Promise.all([
        page.waitForEvent('popup'),
        page.context().waitForEvent('request', (r) => new URL(r.url()).pathname === pdfPath),
        button(page, 'Print').click(),
      ]);
      const paper = await (await page.request.get(`${asked.url()}&format=html`)).text();
      const printed = [...paper.matchAll(/<(b|td)[^>]*>([^<]+)<\/\1>/g)].map((m) => m[2]);
      // The print has the number format of each field of the file (U395), so a figure may stand there with other decimals.
      const figures = new Set(printed.map((t) => t.replaceAll(',', '')));
      const missing = unindent(csv.slice(1))
        .flat()
        .filter(
          (cell) =>
            /^-?\d+\.\d{2,3}$/.test(cell) &&
            Number(cell) !== 0 &&
            ![0, 1, 2, 3].some((places) => figures.has(Number(cell).toFixed(places))),
        );
      assert.deepEqual(missing, [], `${caption}: every figure of the grid is on the print`);
      // U397: the page number stands at the end of the title line; Sales Reg prints none.
      const numbered = /@top-right\{content:"\\A" counter\(page\)/.test(paper);
      assert.equal(numbered, caption !== 'Sales Reg', `${caption}: page number`);
      if (caption === 'Sales Report') {
        // U394: SaleReport hides the N of a line without a tag; it stays on the bill itself.
        const [stored] = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DETL" WHERE tenant_id=$1 AND "VCH_NO"=ANY($2::text[]) AND "TAG_NO"='N'`,
          vouchers.map((v) => v.no),
        );
        assert.ok(stored.n > 0, 'bills without a tag are in the report');
        assert.ok(!printed.includes('N') && !gridRows.flat().includes('N'), 'no N for a tag');
        // Q-salesrpt-sales-report-viewer-desk.png: Net Amt, Disc, Tax and Bill Tot of the report total are whole rupees.
        const grand = [...paper.matchAll(/<div class="grand">(.*?)<\/div>/gs)].map((m) =>
          [...m[1].matchAll(/<b[^>]*>([^<]+)<\/b>/g)].map((c) => c[1]),
        );
        assert.equal(grand.length, 1, 'one report total');
        // Pcs is whole as well.
        assert.equal(grand[0].filter((t) => /^\d+$/.test(t)).length, 5, grand[0].join(' '));
      }
      const pdf = await (await page.request.get(asked.url())).body();
      assert.ok(pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
      captures.push({
        caption,
        csv: exports.csv.toString('base64'),
        xlsx: exports.xlsx.toString('base64'),
        pdf: pdf.toString('base64'),
      });
      await popup.close();
    }
    return {
      observation:
        'Six sale templates over 55 vouchers: grid, CSV, Excel and print hold the same rows and totals.',
      expected: { vouchers: 55 },
      output: Buffer.from(JSON.stringify(captures)),
    };
  });
}

// Copied unchanged from gstReport.mjs: private XLSX reader (not exported by that module).
function readXlsx(buffer) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(eocd >= 0, 'xlsx end of central directory');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extra = buffer.readUInt16LE(offset + 30);
    const comment = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    files[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    offset += 46 + nameLength + extra + comment;
  }
  const decode = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  const shared = [...(files['xl/sharedStrings.xml'] ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
  );
  const rels = Object.fromEntries(
    [...(files['xl/_rels/workbook.xml.rels'] ?? '').matchAll(/<Relationship [^>]*>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[0])[1],
      /Target="([^"]+)"/.exec(m[0])[1].replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );
  const sheets = [];
  for (const m of (files['xl/workbook.xml'] ?? '').matchAll(/<sheet [^>]*\/>/g)) {
    const name = decode(/name="([^"]*)"/.exec(m[0])[1]);
    const xml = files[rels[/r:id="([^"]+)"/.exec(m[0])[1]]] ?? '';
    const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
      const cells = [];
      for (const c of row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const column = /r="([A-Z]+)\d+"/.exec(c[1])[1];
        const index = [...column].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
        const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1];
        cells[index] = / t="s"/.test(c[1]) ? shared[Number(v)] : decode(inline ?? v ?? '');
      }
      return Array.from(cells, (cell) => cell ?? '');
    });
    sheets.push({ name, rows });
  }
  return sheets;
}

// G53 (WP-R2): the seven further PanelSale buttons, their templates and prompts (salesMoreLayouts.ts).
const MORE_MODES = [
  ['Sales Bill', null, 'Sales Return (Creditnote) Report'],
  ['Wh Sales', 'WhSalesIsuRec', null],
  ['Cash/Bank Bill', null, null],
  ['Wh Summ', 'WhSalesSumm', 'Wh Sales Bill Print'],
  ['Emp  WhSales', 'WhSalesEmp', null],
  ['Counter Sales', 'CounterSale', null],
  ['Labour Work', 'LbrWorkRpt', null],
];
/** Run a further button: answer its prompt if it has one, return the API result. */
async function runMore(page, caption, answer = false) {
  const [, template, prompt] = MORE_MODES.find(([name]) => name === caption);
  const responsePromise = page.waitForResponse(
    (r) => new URL(r.url()).pathname === `/api${ROUTE}` && r.request().method() === 'GET',
  );
  await button(page, caption).click();
  if (prompt) {
    const dialog = page.getByRole('dialog').filter({ hasText: prompt });
    await dialog.waitFor();
    await dialog.getByRole('button', { name: answer ? 'Yes' : 'No', exact: true }).click();
  }
  const response = await responsePromise;
  assert.equal(response.status(), 200, `${caption} runs`);
  const result = await response.json();
  // A Yes to "Wh Sales Bill Print" prints the bills, whose template is the PRINT_MAST file (RP_ALL.cs:11020-11059).
  if (template && !(answer && caption === 'Wh Summ')) assert.equal(result.template, template);
  await page.locator('table').first().waitFor();
  return { result, query: new URL(response.url()).searchParams };
}
Object.assign(exercises, {
  async 'actions.further-buttons'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      const sale = await create({ lines: [LINES[0]] });
      await scoped(page, code);
      const seen = {};
      // RP_ALL.cs:9053 Sales Bill asks "Sales Return (Creditnote) Report" (default Yes); No lists the bills.
      const bill = await runMore(page, 'Sales Bill', false);
      assert.deepEqual(
        bill.result.bills.map((b) => b.voucherKey.split('|').slice(2, 4).join('|')),
        [`${sale.book}|${sale.no}`],
      );
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        page
          .locator('table.grid tbody tr')
          .getByRole('button', { name: 'Print', exact: true })
          .first()
          .click(),
      ]);
      await popup.waitForLoadState();
      await popup.waitForURL(/\/api\/sales\/\d+\/print\?/);
      const billHtml = await popup.content();
      assert.doesNotMatch(billHtml, /"error"/, 'the bill print opens, not a refusal');
      assert.match(billHtml, /DUPLICATE FOR SUPPLIER/, 'the copy text (RP_ALL.cs:9059)');
      await popup.close();
      // RSL-056: every bill of the list in one print, as the desktop's button gives them (RP_ALL.cs:9049-9064).
      const [together] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('button', { name: 'Print All', exact: true }).click(),
      ]);
      await together.waitForURL(/\/api\/reports\/sales-report\/bills\.html\?/);
      await together.waitForLoadState();
      assert.equal(await together.locator('.page').count(), bill.result.bills.length);
      await together.close();
      seen['Sales Bill'] = bill.result.template;
      // A real Sales Return of the fixture party, through the Sales Return API (book SRT, SL_DETL_RTN lines).
      const made = await page.request.post('/api/sales-returns?coBook=SRT', {
        data: {
          acCode: code,
          acName: 'WP11 SNAPSHOT',
          vchDate: today(),
          taxRatePct: 3,
          interState: false,
          lines: [LINES[0]],
        },
      });
      assert.equal(made.status(), 201, await made.text());
      const returnNo = String((await made.json()).vchNo).padStart(5, '0');
      try {
        // Yes: the bills that carry return lines print their credit note (RP_ALL.cs:9053-9064).
        const ret = await runMore(page, 'Sales Bill', true);
        assert.equal(ret.query.get('returns'), 'yes');
        assert.deepEqual(
          ret.result.bills.map((b) => b.print),
          [`/sales-returns/${returnNo}/print?coBook=SRT&format=html&copy=D`],
        );
        const [note] = await Promise.all([
          page.waitForEvent('popup'),
          page
            .locator('table.grid tbody tr')
            .getByRole('button', { name: 'Print', exact: true })
            .first()
            .click(),
        ]);
        await note.waitForURL(/\/api\/sales-returns\/\d+\/print\?/);
        const html = await note.content();
        assert.doesNotMatch(html, /"error"/, 'the credit note opens, not a refusal');
        assert.match(html, /DUPLICATE FOR SUPPLIER/); // RP_ALL.cs:9059
        // SalesRtnA4Print prints the return's own lines (RP_ALL.cs:8985-8998): here its weight and its total.
        const stored = await ctx.rows(
          `SELECT l."ITM_NWT"::float nwt, d."RTN_TOT_AMT"::float total FROM "SL_DATA" d
             JOIN "SL_DETL_RTN" l USING (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO")
            WHERE d.tenant_id=$1 AND d."CO_BOOK"='SRT' AND d."VCH_NO"=$2 AND d."AC_CODE"=$3`,
          returnNo,
          code,
        );
        assert.equal(stored.length, 1);
        assert.ok(stored[0].total > 0);
        const printed = (await note.locator('body').innerText()).replaceAll(',', '');
        assert.ok(printed.includes(stored[0].nwt.toFixed(3)), 'the credit note prints the weight');
        assert.ok(printed.includes(stored[0].total.toFixed(2)), 'the credit note prints the total');
        await note.close();
        const [notes] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('button', { name: 'Print All', exact: true }).click(),
        ]);
        await notes.waitForURL(/\/api\/reports\/sales-report\/bills\.html\?/);
        await notes.waitForLoadState();
        assert.equal(await notes.locator('.page').count(), 1);
        await notes.close();
      } finally {
        const read = await page.request.get(`/api/sales-returns/${returnNo}?coBook=SRT`);
        if (read.status() === 200) {
          const version = (await read.json()).version;
          const gone = await page.request.delete(
            `/api/sales-returns/${returnNo}?coBook=SRT&expectedVersion=${encodeURIComponent(version)}`,
          );
          assert.equal(gone.status(), 200, 'cleanup deletes the fixture return');
        }
      }
      // RP_ALL.cs:9810 Cash/Bank Bill refuses with no book, before any request.
      let asked = false;
      const watch = (r) => {
        if (new URL(r.url()).pathname === `/api${ROUTE}`) asked = true;
      };
      page.on('request', watch);
      await button(page, 'Cash/Bank Bill').click();
      await page
        .getByRole('alertdialog', { name: 'Please Select Book Code First And Try...' })
        .waitFor();
      page.off('request', watch);
      assert.equal(asked, false, 'no report request without a book');
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      for (const caption of ['Wh Sales', 'Emp  WhSales', 'Labour Work']) {
        const { result } = await runMore(page, caption);
        seen[caption] = result.template;
      }
      const summ = await runMore(page, 'Wh Summ', false);
      assert.equal(summ.query.get('billPrint'), null);
      const summBills = await runMore(page, 'Wh Summ', true);
      assert.equal(summBills.query.get('billPrint'), 'yes');
      seen['Wh Summ'] = `${summ.result.template} / ${summBills.result.template}`;
      // Counter Sales lists the sale's MAIN_STOCK TR_TYPE 'S' rows (RP_ALL.cs:11669).
      const stock = await ctx.rows(
        `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "AC_CODE"=$2 AND "TR_TYPE"='S'`,
        code,
      );
      const counter = await runMore(page, 'Counter Sales');
      assert.equal(counter.result.rows.length, stock[0].n);
      // A sale line with no counter is listed under counter 001, as after the desktop's Data Refresh (MS_UPDATE.cs:3047);
      // the web has no Data Refresh (owner decision, 2 Jan 2027), so the report reads a blank counter as 001.
      assert.deepEqual(
        (counter.result.groups ?? []).filter((g) => String(g.label ?? '').trim() === ''),
        [],
      );
      seen['Counter Sales'] = counter.result.template;
      // U126: at 1366x768 every printed row keeps its cells under their column headers.
      const item0 = await runReport(page, 'Sales Report');
      assert.ok(item0.result.rows.length > 0);
      seen.aligned = await assertGridAligned(page);
      // B102: Item Wise now applies City (RP_ALL.cs:7893 {AC_MAST.AC_CITY}).
      await setField(page, 'City', 'WP11 CITY');
      const item = await runReport(page, 'Item Wise');
      assertIds(item.result, [sale]);
      // U270 (Q-salesrpt-item-wise-viewer-desk.png): SalesItem prints Bill Date dd/MM/yy, a zero Other as "-" and a
      // zero MRP as nothing in the rows, a zero Other / MRP as "-" in the bands and in "Total:".
      await page.setViewportSize({ width: 1366, height: 768 });
      const itemHeads = (await page.locator('table.rp-grid thead th').allInnerTexts()).map((t) =>
        t.trim(),
      );
      const firstLine = item.result.rows.find((row) => row.level === 'line');
      const lineCells = (
        await page.locator('table.rp-grid tbody tr.rp-row').first().locator('td').allInnerTexts()
      ).map((t) => t.trim());
      const cellAt = (caption) => lineCells[itemHeads.indexOf(caption)];
      const [yy, mm, dd] = String(firstLine.cells.vchDate).slice(0, 10).split('-');
      assert.equal(cellAt('Bill Date'), `${dd}/${mm}/${yy.slice(2)}`, 'Bill Date dd/MM/yy');
      const zeroOr = (value, zero) => (Number(value ?? 0) === 0 ? zero : Number(value).toFixed(2));
      assert.equal(cellAt('Other'), zeroOr(firstLine.cells.othAmt, '-'), 'Other');
      assert.equal(cellAt('MRP'), zeroOr(firstLine.cells.mrp, ''), 'MRP');
      const totalCells = (
        await page.locator('table.rp-grid tfoot tr').first().locator('td').allInnerTexts()
      ).map((t) => t.trim());
      assert.equal(
        totalCells[itemHeads.indexOf('Other')],
        zeroOr(item.result.totals.othAmt, '-'),
        'Total: Other',
      );
      seen.itemWiseFormat = {
        date: cellAt('Bill Date'),
        other: cellAt('Other'),
        mrp: cellAt('MRP'),
      };
      await setField(page, 'City', '');
      // B102: Group Sales applies Area through the bill party (RP_ALL.cs:11969 {AC_MAST.AC_AREA}); it prints group
      // bands only, so the fixture sale shows in its totals, and another area leaves none.
      await setField(page, 'Area', 'WP11 AREA');
      const group = await runReport(page, 'Group Sales');
      assert.ok(group.result.totals.lineNetAmt > 0, 'the fixture sale is in its area');
      assert.equal(group.result.ignoredFilters.includes('area'), false);
      await setField(page, 'Area', 'WP11 NO AREA');
      const none = await runReport(page, 'Group Sales');
      assert.equal(none.result.totals.lineNetAmt, 0, 'another area selects nothing');
      await setField(page, 'Area', '');
      await ctx.shot(page, 'further-buttons');
      return { observation: `every further button ran: ${JSON.stringify(seen)}` };
    });
  },
  async 'output.pdf'(ctx) {
    return withFixture(ctx, async (page, { code, create }) => {
      const sale = await create({ lines: [LINES[0]] });
      // G398b (decided by the Mac, 1 Jan 2027): a party longer than its box (SaleReport.xml:1033 Field7 W4200, Arial 10
      // bold) is cut at the box with whole letters at its own size, as the desktop cuts it (W1-sr-print-desk.png).
      const long = 'WP11 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADE'; // 50, the column's length
      await ctx.rows(
        `UPDATE "AC_MAST" SET "AC_NAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
        long,
        code,
      );
      await ctx.rows(
        `UPDATE "SL_DATA" SET "AC_NAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
        long,
        code,
      );
      await scoped(page, code);
      await runReport(page, 'Sales Report');
      const pdfPath = '/api/reports/sales-report/export.pdf';
      const [popup, asked] = await Promise.all([
        page.waitForEvent('popup'),
        page.context().waitForEvent('request', (r) => new URL(r.url()).pathname === pdfPath),
        button(page, 'Print').click(),
      ]);
      const paper = await (await page.request.get(`${asked.url()}&format=html`)).text();
      await popup.close();
      const party = paper.match(/<b class="i\d+"(?: style="([^"]*)")?>(WP11 SHREE[^<]*)<\/b>/);
      assert(party, 'the party is on the print');
      assert(long.startsWith(party[2]) && party[2].length < long.length, `cut: ${party[2]}`);
      assert.match(party[2], /^WP11 SHREE MAHALAXMI JEWELLERS/);
      assert.doesNotMatch(party[1] ?? '', /font-size/, 'at its own size, not smaller letters');
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 60_000 }),
        button(page, 'Download PDF').click(),
      ]);
      assert.equal(await download.failure(), null);
      await page.getByText("sales-report.pdf is in the browser's downloads.").waitFor(); // U489
      const chunks = [];
      for await (const chunk of await download.createReadStream()) chunks.push(chunk);
      const pdf = Buffer.concat(chunks);
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
      // G397 (WEB-CHANGE, decided by the Mac, 1 Jan 2027): a tag number prints whole in its own box (SaleReport.xml
      // Section5 TAG_NO L120 W1200), 90 twips (6 px) short of the Item column, which starts where the box ends (L1320):
      // room 1110 twips. ORG100009 (1011 twips in Arial 9) prints at its own size; ORG1000099 (1111) at 8.9 pt.
      const printedTag = async (tagNo) => {
        await ctx.rows(
          `UPDATE "SL_DETL" SET "TAG_NO"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$3`,
          tagNo,
          sale.no,
        );
        await runReport(page, 'Sales Report');
        const [popup, asked] = await Promise.all([
          page.waitForEvent('popup'),
          page.context().waitForEvent('request', (r) => new URL(r.url()).pathname === pdfPath),
          button(page, 'Print').click(),
        ]);
        const paper = await (await page.request.get(`${asked.url()}&format=html`)).text();
        await popup.close();
        const tag = paper.match(new RegExp(`<b class="(i\\d+)"(?: style="([^"]*)")?>${tagNo}</b>`));
        assert(tag, `the whole tag ${tagNo} is on the print`);
        // The file's size of the field on this page: 9 pt times the page's scale (the class of the line band).
        const base = Number(
          paper.match(new RegExp(`\\.line>\\.${tag[1]}\\{[^}]*font-size:([\\d.]+)pt`))[1],
        );
        return { style: tag[2], scale: base / 9, gap: await tagGap(page, paper, tagNo) };
      };
      const nine = await printedTag('ORG100009');
      assert.equal(nine.style, undefined, 'ORG100009 fits at its own size');
      assert(nine.gap >= 6, `a visible gap after ORG100009 (${nine.gap.toFixed(1)} px)`);
      const ten = await printedTag('ORG1000099');
      assert.equal(
        ten.style,
        `font-size:${(8.9 * ten.scale).toFixed(1)}pt`,
        'ORG1000099 at 8.9 pt',
      );
      assert(ten.gap >= 6, `a visible gap after ORG1000099 (${ten.gap.toFixed(1)} px)`);
      return {
        observation: `PDF ${pdf.length} bytes; the long party prints cut: ${party[2].trim()}; ORG100009 at its own size, ORG1000099 whole at 8.9 pt, gaps ${nine.gap.toFixed(1)} / ${ten.gap.toFixed(1)} px`,
        output: pdf,
      };
    });
  },
  async 'grid.labels-and-every-list-value'(ctx) {
    // U156: City / Area / Employ list every value (RP_ALL.cs:7019 GROUP BY AC_CITY, :7053 AC_AREA, :7070 EMP_MAST).
    const codes = Array.from({ length: 55 }, (_, i) => `U156${String(i + 1).padStart(2, '0')}`);
    const emps = Array.from({ length: 55 }, (_, i) => `Y${String(i + 1).padStart(2, '0')}`);
    const cleanup = async () => {
      await ctx.rows(
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
        codes,
      );
      await ctx.rows(`DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_NAME" LIKE 'U156 EMP %'`);
    };
    await cleanup();
    try {
      for (const [i, code] of codes.entries()) {
        await ctx.rows(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_CITY","AC_AREA")
           VALUES($1,'01','01',$2,$2,$3,$4)`,
          code,
          `ZZ CITY ${code}`,
          `ZZ AREA ${code}`,
        );
        await ctx.rows(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES($1,'01',$2,$3)`,
          emps[i],
          `U156 EMP ${emps[i]}`,
        );
      }
      return await withFixture(ctx, async (page, { code, create }) => {
        await page.setViewportSize({ width: 1366, height: 768 });
        const listed = {};
        for (const [caption, mark] of [
          ['City', 'ZZ CITY '],
          ['Area', 'ZZ AREA '],
          ['Employ', 'U156 EMP '],
        ]) {
          await page.waitForFunction(
            ([label, want]) => {
              const box = document.querySelector(`[aria-label="${label}"]`);
              const id = box?.getAttribute('list');
              const options = id
                ? document.querySelectorAll(`#${CSS.escape(id)} option`)
                : (box?.querySelectorAll('option') ?? []);
              return [...options].filter((o) => o.value.includes(want)).length >= 55;
            },
            [caption, mark],
            { timeout: 10000 },
          );
          listed[caption] = 55;
        }
        // U155: no Band column; a band's label prints in a data cell (C7-rt-ord-summ-no-viewer-desk.png).
        await create({ lines: [LINES[0]] });
        await scoped(page, code);
        await runReport(page, 'Sales Report');
        const headers = (await page.locator('table.rp-grid thead th').allTextContents()).map((t) =>
          t.trim(),
        );
        assert(!headers.includes('Band'), `no Band column: ${headers.join(' | ')}`);
        const lines = await page
          .locator('table.rp-grid tbody tr, table.rp-grid tfoot tr')
          .evaluateAll((trs) =>
            trs.map((tr) => ({
              band: (tr.getAttribute('data-band') ?? '').trim(),
              cells: [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()),
            })),
          );
        assert(lines.length > 0, 'the report prints lines');
        for (const line of lines) {
          // The Sales Bill print column is the only extra cell; Sales Report has none.
          assert.equal(line.cells.length, headers.length, `one cell per caption: ${line.cells}`);
          if (['voucher', 'line', 'sub'].includes(line.band))
            assert(!line.cells.includes(line.band), `no internal band name in ${line.cells}`);
          else if (line.band)
            assert(line.cells.includes(line.band), `${line.band} prints in a data cell`);
        }
        return {
          observation: `City, Area and Employ list 55 seeded values each; grid ${headers.length} captions, no Band`,
          expected: { listed, bandColumn: false },
        };
      });
    } finally {
      await cleanup();
    }
  },
});
export const salesReport = {
  feature: 'sales-report',
  title: 'Reports → Sales Report (RP_ALL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/api/src/modules/reports/rpAll/engine.ts',
    'web/apps/api/src/modules/reports/rpAll/filters.ts',
    'web/apps/api/src/modules/reports/rpAll/salesLayouts.ts',
    'web/apps/api/src/modules/reports/rpAll/salesQuery.ts',
    'web/apps/api/src/modules/reports/rpAll/index.ts',
    'web/apps/api/src/routes/rpAllReport.ts',
    'web/apps/web/test/features/modules/salesReport.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    MsDataType:
      'the server session type (B10); the catalogue sessions are All (C), the A/B split is proved by rpAllSalesMore.db.test.ts',
    masters:
      'cases set distinct AC_CITY/AC_AREA, product and group codes; vouchers via real screens',
  },
  cases: [
    C(
      'entry.defaults-and-thirteen-buttons',
      'T01',
      'read-only',
      'MDI_FORM.cs:8901-8910; RP_ALL.cs:6676-6698, 7195-7198 (From = system date), 4364-4378',
      'Reports nav opens the dedicated screen; From and To default to today; lc Code shows the session location and is locked unless it is 00; Employ and Select Book are visible, State is not (Lite); the thirteen Lite buttons in desktop order; refused by the API for a user without the Sales Report right',
    ),
    C(
      'grid.labels-and-every-list-value',
      'T04',
      'read-only',
      'RP_ALL.cs:6998-7070 (City / Area GROUP BY, every EMP_MAST row; U156); C7-rt-ord-summ-no-viewer-desk.png (no column of band names; U155)',
      'City, Area and Employ list every value (55 seeded each, past the old 50 cap); the report grid has no Band column and a band label prints in a data cell',
    ),
    C(
      'filters.one-at-a-time',
      'T02',
      'read-only',
      'RP_ALL.cs:7620-7665, 7771-7809, 7875-7925, 9147-9185, 11947-11997, 11753-11795',
      'Each selector alone (location, book, Select Book, party, city, area, employee, product, group, item type) yields exactly the voucher ids its button formula selects; a selector the button does not use is listed as ignored',
    ),
    C(
      'filters.combined-and-year-boundary',
      'T02',
      'read-only',
      'RP_ALL.cs:7618 (VCH_DATE >= From and <= To, inclusive)',
      'Combinations narrow as an AND; a voucher on From and on To is included, the day before and after are not; two sale books split exactly',
    ),
    C(
      'formula.register-report-totals',
      'T03',
      'read-only',
      'SaleReport.xml Section10 running totals; SalesSumm.xml Section7/8 (DATE TOTAL, GRAND TOTAL)',
      'Net Amt, Disc, Tax, Bill Tot, Pcs, Gross/Net Wt, LbrAmt and every register column equal the sums of the created vouchers, each bill counted once even with two lines (inventory §6 deliberate difference)',
    ),
    C(
      'formula.item-group-employee-order',
      'T03',
      'read-only',
      'SalesItem.xml, SalesGroupWise.xml (@ItmTotAmt = NET_AMT + IT_TAX_AMT - IT_DISC_AMT), EmpSaleReport.xml (@VchAmt = TOT_AMT - KASAR_AMT), SalesWithOrder.xml',
      'Item-type and product/group header subtotals, the employee "Total :" band and the order-line grand total equal hand sums of the created lines',
    ),
    C(
      'lookup.party-book-product-group',
      'T04',
      'read-only',
      'RP_ALL.cs:7288-7331 (book help), 7336-7430 (party help), 7431-7509 (product help), 9208-9295 (group help)',
      'Enter on an unknown code opens the help, picking fills code and name, Esc cancels, a stale lookup response never overwrites a newer one',
    ),
    C(
      'grouping.templates-and-zoom',
      'T05',
      'read-only',
      'SaleReport.xml groups CO_BOOK/@VchGroup/@SrNo; SalesSumm VCH_DATE; SalesItem IT_TYPE/PR_CODE; EmpSaleReport EMP_CODE',
      'Group bands and nesting match each template; a voucher row zooms to the voucher screen, which renders the loaded sale (number and party name), and back',
    ),
    C(
      'invalid.dates-and-empty',
      'T06',
      'refusal',
      'RP_ALL.cs:7510-7541 (SetDate/RongDate); no From/To comparison in any handler',
      'An impossible date is refused before the run; From after To prints an empty report with zero totals and no crash; an empty period prints an empty report',
      { requiredEvidence: ['browser', 'expected', 'database'] },
    ),
    C(
      'source.create-edit-delete-return',
      'T07',
      'read-only',
      'TR_SALE_RTN.cs:12623 (NET_AMT = sale part), 12707 (RTN_NET_AMT = return part)',
      'A sale created on the Sales Invoice screen appears; editing it re-totals; deleting it removes it; a Sales Return appears only under the return prompt (B04: the web return writes RTN_NET_AMT and RTN_TOT_AMT)',
    ),
    C(
      'actions.further-buttons',
      'T05',
      'read-only',
      'RP_ALL.cs:9005-9133 (Sales Bill), 8913-9003 (Wh Sales), 9797-9895 (Cash/Bank Bill, :9810 refusal), 10996-11202 (Wh Summ, :11009 prompt), 11265-11353 (Emp WhSales), 11658-11733 (Counter Sales), 12020-12110 (Labour Work); B102 RP_ALL.cs:7893-7901',
      'Each of the seven further buttons runs its template with its own prompt; Sales Bill lists the bill and its row Print opens the sale bill; Cash/Bank Bill without a book shows "Please Select Book Code First And Try..." and sends nothing; Counter Sales lists the MAIN_STOCK sale rows; Item Wise applies City',
    ),
    C(
      'output.pdf',
      'T16',
      'output',
      'G54: RP_ALL.cs:7665-7677 opens the Crystal preview; D8 prints the same content as a web PDF',
      'Download PDF after a run gives a PDF of the same result',
    ),
    ...['T08', 'T09', 'T10'].map(writesNothing),
    C(
      'scope.tenant-company-location-year-book-rights',
      'T11',
      'refusal',
      'RP_ALL.cs:7618 (CO_CODE, CO_YEAR), 6660-6671 (location lock); 00b addendum T11',
      'Sentinel vouchers in another tenant, company, location, year and book never appear in the grid, totals or exports; no List right → 403 from the API; no Print right → export refused',
      { requiredEvidence: ['browser', 'expected', 'database'] },
    ),
    ...['T12', 'T13', 'T14'].map(writesNothing),
    C(
      'history.live-master-and-snapshot',
      'T15',
      'read-only',
      'SaleReport prints SL_DATA.AC_NAME (snapshot); SalesSumm prints AC_MAST.AC_NAME (live)',
      'After renaming the party, Sales Report keeps the bill-time name and Sales Reg shows the new one; an older year is never mixed in',
    ),
    C(
      'output.grid-pdf-xlsx-csv-match',
      'T16',
      'output',
      'SaleReport.xml, SalesSumm.xml, SalesItem.xml, SalesGroupWise.xml, EmpSaleReport.xml, SalesWithOrder.xml',
      'Grid, CSV, Excel and print show the same rows and totals in desktop column order and captions over more rows than one page; the return print of Sales Bill (SalesRtnA4Print, RP_ALL.cs:8985-8998) is checked in actions.further-buttons',
    ),
    C(
      'keyboard.selector-run-flow',
      'T17',
      'read-only',
      'RP_ALL.cs:7257-7265 (Esc closes), 7510-7568 (Enter walks the selectors), tab order :4778-6549',
      'The whole run is done with the keyboard: Enter walks From → To → lc → Book → Pr → Gr → Party → City → Area → Item Type, Alt-key buttons run, Esc closes',
    ),
    C(
      'journey.create-edit-delete-return-reconcile',
      'T18',
      'read-only',
      '00b-REPORT-ADDENDUM.md T18; 01-sales-report.md case emphasis',
      'Two item groups on one bill, local and inter-state GST, old-gold exchange, hallmark, order advance, then a Sales Return, all through their screens; the report reconciles to the hand totals and to the ledger, then follows an edit, a delete and the return',
    ),
    C(
      'print.bill-head-rows-without-background-graphics',
      'T16',
      'output',
      'G396 (Mac, 1 Jan 2027); G394b: the blue head row of docChrome.ts DOC_CSS (#0b5cab, white captions) printed white without background graphics',
      'The sale on SalesBillA4Gst, the Credit Note (346), a purchase (PR) and a cash receipt (RCT) printed to a real PDF without background graphics: each head row keeps its fill and its captions (print-color-adjust:exact on the page)',
    ),
  ],
};
