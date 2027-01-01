import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu } from './printMenu.mjs';
import {
  assertPaper,
  measureCuts,
  measurePaper,
  pdfGrey,
  shootSheets,
  withCompanyHead,
} from './desktopPaperCases.mjs';
import { newRow, removeRow, stoneGrid } from './gridRows.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { tagCancelRowCases } from './tagFormRows.mjs';
import { tagCancelC5Cases } from './tagScreensC5.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, ITEMS, USERS } from '../fixtures/catalogue.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import { tagCancelRaceCases } from './tagCancelRaceCases.mjs';
import { openVoucherHelp } from './voucherBox.mjs';

/**
 * Feature: Other → Tag Cancel (desktop TR_TAG_CAN on a TAG CANCEL book, web /txn/tag-cancel). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Desktop authority for the expected values:
 * - MDI_FORM.cs:8585-8595 opens TR_TAG_CAN after CurBookHelp('TAG CANCEL').
 * - Choosing a tag fills the line from BAR_DETL (TR_TAG_CAN.cs:4002-4110); a tag typed twice is refused with
 *   "Duplicate Tag No" (:3933).
 * - Save (:4950-5120) refuses a date outside the year, a company of type B on a new voucher and the lock date with the
 *   desktop texts, then writes BAR_CAN_DATA / BAR_CAN_DETL and takes the tag out of stock: MAIN_STOCK TR_TYPE 'O',
 *   ITM_SIGN '-', VCH_TYPE the book's short name, BOOK_NAME 'TAG CANCEL' (Ac_Stock).
 * - Delete (:5330-5360) asks "Are You Sure To Delete This Voucher now?" and returns the tag to stock.
 * - Print (:5386-5440) needs UserPrint and prints TagCanBill: book name, ORIGINAL, Vch Date / Vch No, the SNO / Item
 *   Name / Pcs. / Gr Wt. / Net Wt / Rate / Item Amt / Oth Amt / Net Amount columns, TAG - item name, Total, Vch Desc.
 *
 * Each case seeds its own live tag (BAR_DETL + MAIN_STOCK '+', as a tag opening would) so cases never share a tag.
 */
const BOOK = 'TGC';
const TENANT = 'feature-e2e';
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `tag-cancel.${id}`,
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
const blocked = (name, group, reason) => ({
  ...C(`${name}.pending`, group, 'read-only', `Playbook ${group}`, async () => ({})),
  blocked: reason,
});
const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

/** The company column setup of the grid (COL_MAST, BOOK_NAME 'TAG_CAN_DETL', TR_TAG_CAN.cs:2710-2728). */
async function setColumns(ctx, rows) {
  await clearColumns(ctx);
  for (const [name, caption, yesNo] of rows)
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO")
       VALUES ($1,'01','TAG_CAN_DETL',$2,$3,'',$4)`,
      TENANT,
      name,
      caption,
      yesNo,
    );
}
const clearColumns = (ctx) =>
  ctx.owner.$executeRawUnsafe(
    `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_CAN_DETL'`,
    TENANT,
  );
const inView = async (locator) => {
  const box = await locator.boundingBox();
  assert.ok(
    box && box.y >= 0 && box.y + box.height <= 768,
    `visible at 1366x768: ${JSON.stringify(box)}`,
  );
};
const headersOf = async (page, id) =>
  (await page.getByTestId(id).locator('thead th').allInnerTexts())
    .map((t) => t.trim())
    .filter(Boolean);
const dropVoucher = (page, api, voucherNo, book) =>
  page.evaluate(
    (url) => fetch(url, { method: 'DELETE', credentials: 'include' }),
    `${api}/${voucherNo}?coBook=${book}`,
  );
const DEV_WORDING = ['Desktop TR_TAG_CAN', 'MSG_IDTL', 'Enter adds a row'];
const waitFocusLabel = (page, label) =>
  page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    label,
  );
const startYear = fiscalYearStart();
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-07-10`;
let seq = 0;

/** A live gold tag of the fixture item, in stock at location 01 for the current year. */
async function seedTag(
  ctx,
  { gross = 10.5, net = 10, touch = 91.6, counter = '001', component = false } = {},
) {
  seq += 1;
  const tag = `TCE${String(seq).padStart(5, '0')}`;
  const srno = 900100000000 + seq;
  const fine = Math.round(net * touch * 10) / 1000;
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE",
       "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
       "TBL_CODE","IT_TYPE","EMP_ISU")
     VALUES ($1::text,'01','01',$2::text,'TOP','09001',$3::float8,$3::float8,$4::date,'TAG OPENING','I',$5::text,$6::numeric,
             $7::text,1,$8::float8,$9::float8,$10::float8,$11::float8,$12::text,'G','N')`,
    TENANT,
    YEAR,
    seq,
    DAY,
    tag,
    srno,
    ITEMS.gold.code,
    gross,
    net,
    touch,
    fine,
    counter,
  );
  if (component) {
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","ENTRY_TYPE","TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE","IT_PCS","IT_GWT","KR_WT",
         "IT_CON_PRC","IT_CON_WT","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_LBR_RATE","IT_LBR_AMT","IT_NET_AMT","KR_CON_WT")
       VALUES ($1,'01','01',$2,'TOP','09001',$3,1,$4::date,'TAG OPENING','I','O',$5,$6,$7,'D',2,0.4,0.4,0,0.4,'W',100,40,0,0,40,0.4)`,
      TENANT,
      YEAR,
      seq,
      DAY,
      tag,
      srno,
      ITEMS.silver.code,
    );
  }
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
       "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE")
     VALUES ($1::text,'01','01',$2::text,'TOP','09001',$3::float8,1,$4::date,$5::text,$6::text,$7::numeric,'P','+',1,1,
             $8::float8,$9::float8,$10::float8)`,
    TENANT,
    YEAR,
    seq,
    DAY,
    ITEMS.gold.code,
    tag,
    srno,
    gross,
    net,
    fine,
  );
  return { tag, srno, gross, net, fine, counter, sourceLine: seq };
}

const balance = async (ctx, tag) =>
  Number(
    (
      await ctx.rows(
        `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END),0)::int bal FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tag,
      )
    )[0]?.bal ?? 0,
  );
const cancelRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"TAG_NO" tag,"IT_CODE" it,coalesce("ITM_GWT",0)::float gwt,coalesce("ITM_NWT",0)::float nwt
       FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const stockOut = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "TAG_NO" tag,"VCH_TYPE" vt,"BOOK_NAME" bn,"TR_TYPE" tr,"ITM_SIGN" sign
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "TAG_NO"`,
    vchNo,
  );
const vouchers = (ctx) =>
  ctx
    .rows(`SELECT count(*)::int n FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`)
    .then(([r]) => r.n);
const json = (value) =>
  JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item));
async function tenantSnapshot(ctx) {
  const tables = await ctx.owner.$queryRawUnsafe(
    `SELECT table_name name FROM information_schema.columns
      WHERE table_schema='public' AND column_name='tenant_id' AND table_name<>'audit_log'
      GROUP BY table_name ORDER BY table_name`,
  );
  const snapshot = {};
  for (const { name } of tables) {
    snapshot[name] = (await ctx.rows(`SELECT * FROM "${name}" WHERE tenant_id=$1`))
      .map(json)
      .sort();
  }
  return snapshot;
}
const auditSnapshot = (ctx) =>
  ctx.rows(
    `SELECT id::text id,login_name login,co_code company,action,path,status
       FROM audit_log WHERE tenant_id=$1 ORDER BY id`,
  );
async function assertAuditAppend(ctx, before, expected) {
  const beforeById = new Map(before.map((row) => [row.id, row]));
  const expectedCounts = new Map();
  for (const fact of expected) {
    const key = json(fact);
    expectedCounts.set(key, (expectedCounts.get(key) ?? 0) + 1);
  }
  const matched = (rows) => {
    const counts = new Map();
    for (const { id, ...fact } of rows) {
      if (beforeById.has(id)) continue;
      const key = json(fact);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...expectedCounts].every(([key, count]) => (counts.get(key) ?? 0) >= count);
  };
  let after = [];
  const deadline = Date.now() + 5_000;
  do {
    after = await auditSnapshot(ctx);
    if (matched(after)) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);

  const afterById = new Map(after.map((row) => [row.id, row]));
  for (const row of before) {
    assert.deepEqual(afterById.get(row.id), row, `existing audit row ${row.id} stays unchanged`);
  }
  const additions = after.filter((row) => !beforeById.has(row.id));
  assert.ok(matched(after), `required audit appends not found in ${json(additions)}`);
  const remaining = [...additions];
  const required = [];
  for (const expectedFact of expected) {
    const at = remaining.findIndex(({ id: _id, ...fact }) => json(fact) === json(expectedFact));
    assert.notEqual(at, -1, `missing audit append ${json(expectedFact)}`);
    required.push(remaining.splice(at, 1)[0]);
  }
  const duplicateExpectedFacts = remaining.filter(({ id: _id, ...fact }) =>
    expectedCounts.has(json(fact)),
  );
  assert.deepEqual(
    duplicateExpectedFacts,
    [],
    `unexpected duplicate audit facts ${json(duplicateExpectedFacts)}`,
  );
  for (const row of required) assert.match(row.id, /^[1-9][0-9]*$/);
  return required;
}
const sourceRows = (ctx, tag) =>
  ctx.rows(
    `SELECT source,row FROM (
       SELECT 'BAR_DETL' source,to_jsonb(b) row FROM "BAR_DETL" b WHERE tenant_id=$1 AND "TAG_NO"=$2
       UNION ALL SELECT 'BAR_IDTL',to_jsonb(i) FROM "BAR_IDTL" i WHERE tenant_id=$1 AND "TAG_NO"=$2
     ) x ORDER BY source`,
    tag,
  );
const writeCounts = async (ctx) => {
  const out = {};
  for (const table of [
    'TEMP_BOOK_DATA',
    'BAR_CAN_DATA',
    'BAR_CAN_DETL',
    'BAR_CAN_IDTL',
    'MAIN_STOCK',
    'DM_DATA',
  ]) {
    const [row] = await ctx.rows(
      `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
    );
    out[table] = row.n;
  }
  return out;
};
const countDelta = (before, after) =>
  Object.fromEntries(Object.keys(after).map((table) => [table, after[table] - before[table]]));

async function tagStockApi(page, tab, counter) {
  const response = await page.request.get(
    `/api/reports/tag-stock?tab=${tab}&tblCode=${encodeURIComponent(counter)}`,
  );
  assert.equal(response.status(), 200, await response.text());
  return response.json();
}
// WP-15: the screen is the desktop RP_TAG form: it opens empty and each mode button runs its query. It has no
// Counter box (the desktop has none), so the counter isolates this case's tags in the API call and in the grid's
// Counter column.
async function openTagStock(page) {
  await page.keyboard.press('F12');
  await page.getByRole('heading', { name: 'Tag Stock', exact: true }).waitFor();
}
async function runTagStockMode(page, tab, label) {
  // The whole financial year, so the seeded tag's date (and the voucher's) is inside From..To on any run date.
  await page.getByLabel('From', { exact: true }).fill(`01/04/${startYear}`);
  await page.getByLabel('To', { exact: true }).fill(`31/03/${startYear + 1}`);
  const [response] = await Promise.all([
    page.waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname === '/api/reports/tag-stock' && url.searchParams.get('tab') === tab;
    }),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.getByTestId('tag-stock-grid').waitFor();
}
const TOTAL_KEYS = ['count', 'pcs', 'netWt', 'fine', 'mrp'];
async function assertTagStock(page, tab, label, counter, expectedTags, expectedTotals) {
  await runTagStockMode(page, tab, label);
  const report = await tagStockApi(page, tab, counter);
  assert.deepEqual(report.rows.map((row) => row.tagNo).sort(), [...expectedTags].sort());
  assert.deepEqual(
    Object.fromEntries(TOTAL_KEYS.map((k) => [k, report.totals[k]])),
    expectedTotals,
  );
  const visible = await page.getByTestId('tag-stock-grid').evaluate((grid, ctr) => {
    const heads = [...grid.querySelectorAll('thead th')].map((h) => h.textContent.trim());
    const tagAt = heads.indexOf('Tag No'); // U271: the grid caption splits the alias
    const ctrAt = heads.indexOf('Counter');
    return [...grid.querySelectorAll('tbody tr')]
      .map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim()))
      .filter((cells) => cells[ctrAt] === ctr)
      .map((cells) => [cells[tagAt]]);
  }, counter);
  assert.deepEqual(visible.map((row) => row[0]).sort(), [...expectedTags].sort());
  return { report, visible };
}

async function openScreen(page) {
  await page.goto('/txn/tag-cancel');
  await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned TAG CANCEL book is selected');
  // The book's CLEAR_DATA next-number read fills Vch No once it answers. Wait for it, so a number a case types
  // right after opening (reopen) is not replaced by that answer when the book's effect runs after the typing.
  const vchNo = page.getByLabel('Vch No', { exact: true });
  for (let i = 0; i < 100 && !(await vchNo.inputValue()); i++) await page.waitForTimeout(100);
  assert.ok(await vchNo.inputValue(), 'the next voucher number is shown');
  return page;
}

async function open(ctx, who) {
  const { page } = await ctx.session(who);
  return openScreen(page);
}

async function pickTag(page, line, tag) {
  const input = page.getByLabel(`TagNo line ${line}`, { exact: true });
  await input.fill(tag);
  await input.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stock/tag-cancel/source'),
    input.press('Enter'),
  ]);
  await page.waitForFunction(
    ({ line: n }) => {
      const el = document.querySelector(`input[aria-label="ItCode line ${n}"]`);
      return el && el.value;
    },
    { line },
  );
}

async function save(page, method = 'POST', { keepMenu } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === method &&
        /^\/api\/stock\/tag-cancel(\/\d+)?$/.test(new URL(r.url()).pathname),
    ),
    page.getByTestId('tag-cancel-save').click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}

async function create(ctx, tags, { desc } = {}) {
  const page = await open(ctx);
  const narration = page.getByLabel('Vch Desc', { exact: true });
  assert.equal(await narration.getAttribute('maxlength'), '100', 'TR_TAG_CAN.cs:1813');
  if (desc) await narration.fill(desc);
  for (const [i, t] of tags.entries()) await pickTag(page, i + 1, t.tag);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const { voucherNo } = await response.json();
  return { page, voucherNo: String(voucherNo) };
}

/**
 * Wait until the Vch No box shows `expected`. The input has no aria-label attribute; it is named by
 * `<label for>`, so resolve it through that association exactly as `getByLabel('Vch No')` does.
 */
async function waitForVoucherNo(page, expected) {
  await page.waitForFunction((value) => {
    const label = [...document.querySelectorAll('label')].find(
      (candidate) => candidate.textContent?.trim() === 'Vch No',
    );
    const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
    return input instanceof HTMLInputElement && input.value === value;
  }, expected);
}

/**
 * Open a saved voucher the way the desktop does: F1 in the read-only Vch No box opens the voucher help
 * (BtnF1_Click, TR_TAG_CAN.cs:5475-5504); typing the number finds its row and Enter loads it.
 */
async function reopen(page, voucherNo) {
  await openVoucherHelp(page);
  // The list is read again after a save; the help shows the voucher once that answer is in.
  await page
    .locator(`[data-testid="tag-cancel-voucher-list"] tr[data-code="${voucherNo}"]`)
    .waitFor();
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`),
    (async () => {
      await page.keyboard.type(voucherNo);
      await page.keyboard.press('Enter');
    })(),
  ]);
  await page
    .getByTestId('tag-cancel-status')
    .filter({ hasText: `Loaded voucher ${voucherNo}` })
    .waitFor();
}

/** The screen's own steps, for changedStock.mjs (E9). */
export const tagCancelSetup = Object.freeze({ openScreen, pickTag, reopen });

export const tagCancel = {
  feature: 'tag-cancel',
  title: 'Other → Tag Cancel (TR_TAG_CAN, TAG CANCEL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/TagCancelForm.tsx',
    'web/apps/web/lib/tagCancelColumns.ts',
    'web/apps/web/app/(app)/reports/tag-stock/page.tsx',
    'web/apps/api/src/modules/stock/tagCancel.ts',
    'web/apps/api/src/modules/stock/tagCancelBill.ts',
    'web/apps/api/src/modules/vouchers/numbering.ts',
    'web/apps/web/test/features/modules/tagCancel.mjs',
    'web/apps/web/test/features/modules/tagFormRows.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; cases seed their own live tags' },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Tag Cancel' },
      ...{ open: openByHeading('/txn/tag-cancel', 'Tag Cancel'), grant: ['Other', 'Tag Cancel'] },
    }),
    ...tagCancelC5Cases({ C, open, pickTag, save, reopen, seedTag }),
    ...tagCancelRowCases({ C, open, pickTag, seedTag }),
    blankEnterHelpCase(C, {
      source: 'TR_TAG_CAN.cs:5879 tEmpCode_KeyDown',
      boxes: [['/txn/tag-cancel', 'Employee', 'label']],
    }),
    C(
      'entry.tag-cancel-book',
      'T01',
      'read-only',
      "MDI_FORM.cs:8585-8595: Tag Cancel opens only CurBookHelp('TAG CANCEL'); Save waits for a line.",
      async (ctx) => {
        const page = await open(ctx);
        const books = await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .locator('option')
          .evaluateAll((o) => o.map((x) => x.getAttribute('value')).filter(Boolean));
        assert.deepEqual(books, [BOOK]);
        // MSG_CLEAR (TR_TAG_CAN.cs:2604-2629): the Tag Cancel grid has the labour columns and none of Stock Adjust's
        // (Sign, TagLot, ItmLot, :2514-2566), although the three menus share the form.
        const headers = (
          await page.getByTestId('tag-cancel-grid').locator('thead th').allInnerTexts()
        )
          .map((t) => t.trim())
          .filter(Boolean);
        for (const h of ['LbrRate', 'LbrAmt', 'OthAmt', 'Mrp', 'KrCode'])
          assert.ok(headers.includes(h), `Tag Cancel shows ${h}: ${headers}`);
        for (const h of ['Sign', 'TagLot', 'ItmLot', 'TrfrItm'])
          assert.ok(!headers.includes(h), `Tag Cancel hides ${h}`);
        await ctx.shot(page, 'entry');
        return {
          observation: `books ${books.join(',')}; columns ${headers.join(' ')}`,
          expected: BOOK,
        };
      },
    ),
    C(
      'help.f1-before-the-list',
      'T01',
      'read-only',
      "B395: BtnF1_Click (TR_TAG_CAN.cs:5475-5504) opens MS_HELP over the book's vouchers, which the desktop has before the form shows. On the web the list can still be on its way: F1 pressed then opens the help when the list arrives only while the cursor is still in Vch No and no key was pressed there since; a key in between keeps the help shut, so it takes no key that was meant for the form",
      async (ctx) => {
        const { page } = await ctx.session();
        const listing = (url) => url.pathname === '/api/stock/tag-cancel';
        const help = page.getByRole('dialog', { name: 'Voucher help' });
        const box = page.getByLabel('Vch No', { exact: true });
        /** Open the screen with its list held, press F1 in Vch No (and `then`), release the list. */
        const withHeldList = async (then) => {
          let release;
          const gate = new Promise((resolve) => (release = resolve));
          let held;
          const heldSeen = new Promise((resolve) => (held = resolve));
          await page.route(
            (url) => listing(url),
            async (route) => {
              if (route.request().method() !== 'GET') return route.continue();
              held();
              await gate;
              return route.continue();
            },
          );
          try {
            await page.goto('/txn/tag-cancel');
            await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
            await heldSeen;
            await box.focus();
            await box.press('F1');
            assert.equal(await help.count(), 0, 'no help without the list');
            await then();
            const answered = page.waitForResponse(
              (r) => listing(new URL(r.url())) && r.request().method() === 'GET',
            );
            release();
            await answered;
            // The list is in once the next number shows.
            for (let i = 0; i < 100 && !(await box.inputValue()); i++)
              await page.waitForTimeout(100);
            await page.waitForTimeout(300);
          } finally {
            release();
            await page.unroute((url) => listing(url));
          }
        };
        await withHeldList(async () => undefined);
        await help.waitFor();
        const untouched = await page.evaluate(
          () => document.activeElement?.getAttribute('aria-label') ?? '',
        );
        assert.equal(untouched, 'Help search', 'the help opened with the list and has the cursor');
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        await withHeldList(() => box.press('ArrowRight'));
        const typedFirst = await help.count();
        assert.equal(typedFirst, 0, 'a key pressed in between keeps the help shut');
        return {
          observation:
            'F1 while the list was held: the help opened when it arrived, cursor in its search box; with a key pressed in Vch No in between it stayed shut',
          expected: { untouched: 'Help search', typedFirst: 0 },
        };
      },
    ),
    notApplicable(
      'branches',
      'T02',
      'TR_TAG_CAN TAG CANCEL mode has no tender or party branch.',
      'Tag Transfer (the other mode) is covered by tagCancel.routes.db.test.ts.',
    ),
    C(
      'formula.tag-fill',
      'T03',
      'read-only',
      'TR_TAG_CAN.cs:4002-4110: choosing a tag fills item, gross and net weight from BAR_DETL.',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 8.25, net: 8 });
        const page = await open(ctx);
        await pickTag(page, 1, t.tag);
        const it = await page.getByLabel('ItCode line 1', { exact: true }).inputValue();
        const gross = await page.getByLabel('GrWt line 1', { exact: true }).inputValue();
        const net = await page.getByLabel('NetWt line 1', { exact: true }).inputValue();
        assert.equal(it, ITEMS.gold.code);
        assert.equal(Number(gross), 8.25);
        assert.equal(Number(net), 8);
        return {
          observation: `${t.tag}: ${it} ${gross}/${net}`,
          expected: `${ITEMS.gold.code} 8.25/8`,
        };
      },
    ),
    C(
      'b251.tag-line-counter-from-the-tag-no-help',
      'T03',
      'read-only',
      "B251 guard (shared TagCancelForm): a picked tag fills Counter from BAR_DETL.TBL_CODE (TR_TAG_CAN.cs:3979) and the cell is the tag's; Enter there opens no counter help (the help on a blank counter is the tag-less Stock Adjust line's, Q4-05)",
      async (ctx) => {
        const t = await seedTag(ctx, { counter: '001' });
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, t.tag);
        const counter = page.getByLabel('Counter line 1', { exact: true });
        assert.equal(await counter.inputValue(), '001');
        await counter.focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        assert.equal(await page.getByRole('dialog', { name: 'Counter help' }).count(), 0);
        assert.equal(await counter.inputValue(), '001');
        return {
          observation: `${t.tag}: Counter ${await counter.inputValue()}, no counter help`,
          expected: 'Counter 001 from the tag, no help',
        };
      },
    ),
    C(
      'refusal.duplicate-tag-no-write',
      'T04',
      'refusal',
      'TR_TAG_CAN.cs:3933: the same tag on two lines is refused with "Duplicate Tag No".',
      async (ctx) => {
        const t = await seedTag(ctx);
        const before = await vouchers(ctx);
        const page = await open(ctx);
        await pickTag(page, 1, t.tag);
        const second = page.getByLabel('TagNo line 2', { exact: true });
        await second.fill(t.tag);
        await second.locator('xpath=..').getByText(t.tag, { exact: true }).first().waitFor();
        await second.press('Enter');
        await page
          .getByRole('alert')
          .filter({ hasText: /^Duplicate Tag No$/ })
          .waitFor();
        assert.equal(await vouchers(ctx), before);
        assert.equal(await balance(ctx, t.tag), 1);
        return {
          observation: 'second line refused with Duplicate Tag No',
          expected: 'desktop message, no voucher',
          database: { vouchers: before, balance: 1 },
        };
      },
    ),
    C(
      'refusal.lock-date-no-write',
      'T04',
      'refusal',
      'TR_TAG_CAN.cs:4974-4978: "You Cant Save and Delete This Voucher Becouse Lock Date is = dd/MM/yyyy ...."',
      async (ctx) => {
        const t = await seedTag(ctx);
        const before = await vouchers(ctx);
        const page = await open(ctx);
        await page.getByLabel('Vch Date', { exact: true }).fill(DAY);
        await pickTag(page, 1, t.tag);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
          DAY,
        );
        try {
          const response = await save(page);
          assert.equal(response.status(), 400, await response.text());
          const [y, m, d] = DAY.split('-');
          await page
            .getByRole('alert')
            .filter({
              hasText: `You Cant Save and Delete This Voucher Becouse Lock Date is = ${d}/${m}/${y} ....`,
            })
            .waitFor();
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
          );
        }
        assert.equal(await vouchers(ctx), before);
        assert.equal(await balance(ctx, t.tag), 1);
        return {
          observation: 'locked date refused with the desktop text',
          expected: 'no voucher, the tag stays in stock',
          database: { vouchers: before, balance: 1 },
        };
      },
    ),
    C(
      'create.tag-out-of-stock',
      'T05',
      'mutation',
      'TR_TAG_CAN.cs:4990-5120 and Ac_Stock: the cancel writes BAR_CAN rows and takes the tag out (O, -, TGCAN, TAG CANCEL).',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 9.5, net: 9 });
        const { page, voucherNo } = await create(ctx, [t], { desc: 'broken clasp' });
        const lines = await cancelRows(ctx, voucherNo);
        const stock = await stockOut(ctx, voucherNo);
        assert.deepEqual(lines, [{ sr: 1, tag: t.tag, it: ITEMS.gold.code, gwt: 9.5, nwt: 9 }]);
        assert.deepEqual(stock, [
          { tag: t.tag, vt: 'TGCAN', bn: 'TAG CANCEL', tr: 'O', sign: '-' },
        ]);
        assert.equal(await balance(ctx, t.tag), 0);
        await ctx.shot(page, 'saved');
        return {
          observation: `voucher ${voucherNo} cancelled ${t.tag}`,
          expected: 'one BAR_CAN_DETL line and one O/- stock row; the tag balance is 0',
          database: { lines, stock },
          downstream: { balance: 0 },
        };
      },
    ),
    notApplicable(
      'settlement',
      'T06',
      'TR_TAG_CAN writes stock only.',
      'A tag cancel has no tender or ledger.',
    ),
    C(
      'reopen.voucher-number-enter',
      'T07',
      'mutation',
      'TR_TAG_CAN.cs:4702-4880: Enter in Vch No reopens the saved lines.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [t]);
        await page.getByTestId('tag-cancel-new').click();
        await reopen(page, voucherNo);
        const tag = await page.getByLabel('TagNo line 1', { exact: true }).inputValue();
        assert.equal(tag, t.tag);
        return {
          observation: `reopened ${voucherNo} with ${tag}`,
          expected: t.tag,
          database: { lines: await cancelRows(ctx, voucherNo) },
          downstream: { loaded: voucherNo },
        };
      },
    ),
    C(
      'reopen.vch-no-box-is-read-only',
      'T07',
      'read-only',
      'U228, TR_TAG_CAN.cs:1509, :4676: Vch No is read-only; the next-number read that fills the box on entry (CLEAR_DATA) shows when it answers',
      async (ctx) => {
        const { page } = await ctx.session();
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        let held;
        const heldSeen = new Promise((resolve) => (held = resolve));
        const listing = (url) => url.pathname === '/api/stock/tag-cancel';
        await page.route(
          (url) => listing(url),
          async (route) => {
            if (route.request().method() !== 'GET') return route.continue();
            held();
            await gate;
            return route.continue();
          },
        );
        try {
          await page.goto('/txn/tag-cancel');
          await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
          await heldSeen;
          const box = page.getByLabel('Vch No', { exact: true });
          // TR_TAG_CAN.cs:1509, :4676: the box is read-only, so no number can be typed over the next-number read.
          assert.equal(await box.evaluate((el) => el.readOnly), true);
          await assert.rejects(box.fill('98765', { timeout: 1000 }));
          const answered = page.waitForResponse(
            (r) => listing(new URL(r.url())) && r.request().method() === 'GET',
          );
          release();
          await answered;
          await page.waitForFunction(() =>
            /^\d{5}$/.test(document.querySelector('[data-testid$="-vch-no"]')?.value ?? ''),
          );
          assert.match(await box.inputValue(), /^\d{5}$/);
        } finally {
          release();
          await page.unroute((url) => listing(url));
        }
        return {
          observation:
            'the Vch No box refuses typing and fills with the next number when the list answers',
          expected: 'read-only box showing the next number',
          database: {},
          downstream: {},
        };
      },
    ),
    C(
      'save.renumber-notice-when-shown-number-taken',
      'T12',
      'mutation',
      'TR_TAG_CAN.cs:5038-5046: in add mode the save re-checks the shown number; when another operator has saved it, the voucher takes MAX+1 and the operator is told {{New Voucher No: }} with the new number',
      async (ctx) => {
        const first = await seedTag(ctx);
        const second = await seedTag(ctx);
        const page = await open(ctx);
        const shown = await page.getByLabel('Vch No', { exact: true }).inputValue();
        // Another operator saves first and takes the number this screen shows.
        const other = await ctx.session(
          as(USERS.admin.user, `${USERS.admin.user}#tag-cancel-renumber`),
        );
        await openScreen(other.page);
        await pickTag(other.page, 1, first.tag);
        const taken = await save(other.page);
        assert.equal(taken.status(), 201, await taken.text());
        const takenNo = Number((await taken.json()).voucherNo);
        assert.equal(takenNo, Number(shown), 'the other operator took the shown number');
        await pickTag(page, 1, second.tag);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const savedNo = String(Number((await response.json()).voucherNo)).padStart(5, '0');
        assert.equal(Number(savedNo), takenNo + 1);
        const notice = `New Voucher No: ${savedNo}`;
        await page.getByTestId('tag-cancel-status').filter({ hasText: notice }).waitFor();
        await ctx.shot(page, 'renumber-notice');
        return {
          observation: `screen showed ${shown}, another operator saved it, this save got ${savedNo} with the notice`,
          expected: notice,
          database: { lines: await cancelRows(ctx, savedNo) },
          downstream: { shown, taken: takenNo, saved: savedNo },
        };
      },
    ),
    C(
      'edit.add-a-tag',
      'T09',
      'mutation',
      'TR_TAG_CAN save on a loaded voucher rewrites its lines: an added tag leaves stock, the kept one stays out.',
      async (ctx) => {
        const first = await seedTag(ctx);
        const second = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [first]);
        await reopen(page, voucherNo);
        await pickTag(page, 2, second.tag);
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const lines = await cancelRows(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => l.tag),
          [first.tag, second.tag],
        );
        assert.equal(await balance(ctx, first.tag), 0);
        assert.equal(await balance(ctx, second.tag), 0);
        return {
          observation: `voucher ${voucherNo} now cancels ${lines.map((l) => l.tag).join(', ')}`,
          expected: 'both tags out of stock',
          database: { lines },
          downstream: { balances: [0, 0] },
        };
      },
    ),
    C(
      'u250.edit-typed-tag-no-tag-id',
      'T09',
      'refusal',
      'U250, TR_TAG_CAN.cs:5000-5003: a saved voucher whose tag was typed, not picked, is refused with " <tag>  This TagNo Has No Tag Id Please Re Enter This Tag and Try..." and no write',
      async (ctx) => {
        const first = await seedTag(ctx);
        const second = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [first]);
        await reopen(page, voucherNo);
        const input = page.getByLabel('TagNo line 2', { exact: true });
        // A number no lookup resolves stays typed, not picked.
        await input.fill(second.tag + 'X');
        const before = await cancelRows(ctx, voucherNo);
        await page.getByTestId('tag-cancel-save').click();
        const text = ` ${second.tag}X  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`;
        await page.getByText(text, { exact: true }).first().waitFor();
        assert.deepEqual(await cancelRows(ctx, voucherNo), before, 'nothing written');
        return {
          observation: text,
          expected: text,
          database: { lines: before },
        };
      },
    ),
    C(
      'v11-02.edit-typed-tag-saves-on-first-update',
      'T09',
      'mutation',
      'V11-02 (U280), BtnSave_Click (TR_TAG_CAN.cs:4942, :4994-5017): on a loaded voucher a real tag typed in a row (not picked) and one click on Update resolves the tag and saves: one PUT, the tag leaves stock',
      async (ctx) => {
        const first = await seedTag(ctx);
        const second = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [first]);
        await reopen(page, voucherNo);
        const puts = [];
        page.on('request', (r) => {
          if (
            r.method() === 'PUT' &&
            new URL(r.url()).pathname.startsWith('/api/stock/tag-cancel/')
          )
            puts.push(r.url());
        });
        // Typed, not chosen from the list: the click on Update is what leaves the cell.
        await page.getByLabel('TagNo line 2', { exact: true }).fill(second.tag);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'PUT' &&
              new URL(r.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`,
            { timeout: 15_000 },
          ),
          page.getByTestId('tag-cancel-save').click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        await page
          .getByTestId('tag-cancel-status')
          .filter({ hasText: `Updated voucher ${voucherNo}` })
          .waitFor();
        const lines = await cancelRows(ctx, voucherNo);
        const observation = `clicks 1; PUTs ${puts.length}; lines ${lines.map((l) => l.tag).join(',')}; ${second.tag} balance ${await balance(ctx, second.tag)}`;
        const expected = `clicks 1; PUTs 1; lines ${first.tag},${second.tag}; ${second.tag} balance 0`;
        assert.equal(observation, expected);
        return {
          observation,
          expected,
          database: { lines },
          downstream: { balance: 0 },
        };
      },
    ),
    C(
      'edit.unchanged-save',
      'T08',
      'mutation',
      'An unchanged save of a loaded cancel keeps its lines and stock rows.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [t]);
        await reopen(page, voucherNo);
        const before = {
          lines: await cancelRows(ctx, voucherNo),
          stock: await stockOut(ctx, voucherNo),
        };
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = {
          lines: await cancelRows(ctx, voucherNo),
          stock: await stockOut(ctx, voucherNo),
        };
        assert.deepEqual(after, before);
        return {
          observation: `unchanged save of ${voucherNo}`,
          expected: 'identical lines and stock rows',
          database: { before, after },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'delete.tag-back-in-stock',
      'T10',
      'mutation',
      'TR_TAG_CAN.cs:5330-5360: "Are You Sure To Delete This Voucher now?" then the tag returns to stock.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [t]);
        await reopen(page, voucherNo);
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`,
          ),
          page.getByTestId('tag-cancel-delete').click(),
        ]);
        assert.deepEqual(await cancelRows(ctx, voucherNo), []);
        assert.equal(await balance(ctx, t.tag), 1);
        return {
          observation: `deleted ${voucherNo}; ${t.tag} back in stock`,
          expected: 'no cancel lines, balance 1',
          database: { lines: [] },
          downstream: { balance: 1 },
        };
      },
    ),
    C(
      'scope.caption-rights-exact',
      'T11',
      'refusal',
      "MDI_FORM.cs:7034-7046 and TR_TAG_CAN.cs:4403-4412,4980-4985,5342-5345,5390-5394: USER_SET is keyed by the exact 'Tag Cancel' caption and gates view/create, edit/delete and print.",
      async (ctx) => {
        const allowedTag = await seedTag(ctx);
        const deleteTag = await seedTag(ctx);
        const deniedTag = await seedTag(ctx);
        const user = USERS.clerk.user;
        const oldRows = await ctx.rows(
          `SELECT row_id::text id,"CO_CODE" co,"LC_CODE" lc,"MAIN_SRNO" main_srno,
                  "SUB_SRNO" sub_srno,"USER_NAME" user_name,"MAIN_MENU" main,"SUB_MENU" sub,
                  "FRM_VIEW" view,"FRM_EDIT" edit,"FRM_DELETE" del,"FRM_PRINT" print
             FROM "USER_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
               AND "USER_NAME"=$2 AND "SUB_MENU" IN ('Tag Cancel','Tag Cancelled') ORDER BY row_id`,
          user,
        );
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
             AND "USER_NAME"=$2 AND "SUB_MENU" IN ('Tag Cancel','Tag Cancelled')`,
          TENANT,
          user,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Other','Tag Cancel','Y','Y','Y','Y')`,
          TENANT,
          user,
        );
        try {
          const { page } = await ctx.session(as(user, 'tag-cancel-caption-clerk'));
          const allowedAudit = await auditSnapshot(ctx);
          const source = await page.request.get(
            `/api/stock/tag-cancel/source?coBook=${BOOK}&tagNo=${allowedTag.tag}`,
          );
          assert.equal(source.status(), 200, await source.text());
          const created = await page.request.post('/api/stock/tag-cancel', {
            data: { coBook: BOOK, vchDate: DAY, lines: [{ tagNo: allowedTag.tag }] },
          });
          assert.equal(created.status(), 201, await created.text());
          const voucherNo = String((await created.json()).voucherNo);
          const list = await page.request.get(`/api/stock/tag-cancel?coBook=${BOOK}`);
          const read = await page.request.get(`/api/stock/tag-cancel/${voucherNo}?coBook=${BOOK}`);
          assert.equal(read.status(), 200, await read.text());
          const view = await read.json();
          const editPayload = {
            coBook: BOOK,
            vchDate: view.vchDate,
            vchDesc: 'RIGHTS EDIT',
            lines: view.lines.map((line) => ({
              tagNo: line.tagNo,
              vchSrno: line.vchSrno,
              oldSrNo: line.oldSrNo,
            })),
          };
          const updated = await page.request.put(`/api/stock/tag-cancel/${voucherNo}`, {
            data: editPayload,
          });
          const printed = await page.request.get(
            `/api/stock/tag-cancel/${voucherNo}/print?coBook=${BOOK}&format=html`,
          );
          const deleteCreated = await page.request.post('/api/stock/tag-cancel', {
            data: { coBook: BOOK, vchDate: DAY, lines: [{ tagNo: deleteTag.tag }] },
          });
          assert.equal(deleteCreated.status(), 201, await deleteCreated.text());
          const deleteVoucherNo = String((await deleteCreated.json()).voucherNo);
          const removed = await page.request.delete(
            `/api/stock/tag-cancel/${deleteVoucherNo}?coBook=${BOOK}`,
          );
          const allowed = [list, read, updated, printed, removed];
          assert.deepEqual(
            allowed.map((response) => response.status()),
            [200, 200, 200, 200, 200],
          );
          assert.match(await printed.text(), /Tag Cancel/);
          assert.equal(await balance(ctx, deleteTag.tag), 1);
          await assertAuditAppend(ctx, allowedAudit, [
            { login: user, company: '01', action: 'POST', path: '/stock/tag-cancel', status: 201 },
            {
              login: user,
              company: '01',
              action: 'PUT',
              path: '/stock/tag-cancel/:vchNo',
              status: 200,
            },
            { login: user, company: '01', action: 'POST', path: '/stock/tag-cancel', status: 201 },
            {
              login: user,
              company: '01',
              action: 'DELETE',
              path: '/stock/tag-cancel/:vchNo',
              status: 200,
            },
          ]);

          await ctx.owner.$executeRawUnsafe(
            `UPDATE "USER_SET" SET "SUB_MENU"='Tag Cancelled'
              WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
                AND "USER_NAME"=$2 AND "SUB_MENU"='Tag Cancel'`,
            TENANT,
            user,
          );
          const beforeDenied = await tenantSnapshot(ctx);
          const beforeDeniedAudit = await auditSnapshot(ctx);
          const deniedSource = await sourceRows(ctx, deniedTag.tag);
          const denied = [
            await page.request.get(`/api/stock/tag-cancel?coBook=${BOOK}`),
            await page.request.get(`/api/stock/tag-cancel/${voucherNo}?coBook=${BOOK}`),
            await page.request.get(
              `/api/stock/tag-cancel/source?coBook=${BOOK}&tagNo=${deniedTag.tag}`,
            ),
            await page.request.post('/api/stock/tag-cancel', {
              data: { coBook: BOOK, vchDate: DAY, lines: [{ tagNo: deniedTag.tag }] },
            }),
            await page.request.put(`/api/stock/tag-cancel/${voucherNo}`, {
              data: { ...editPayload, vchDesc: 'DENIED EDIT' },
            }),
            await page.request.delete(`/api/stock/tag-cancel/${voucherNo}?coBook=${BOOK}`),
            await page.request.get(
              `/api/stock/tag-cancel/${voucherNo}/print?coBook=${BOOK}&format=html`,
            ),
          ];
          assert.deepEqual(
            denied.map((response) => response.status()),
            [403, 403, 403, 403, 403, 403, 403],
          );
          await assertAuditAppend(ctx, beforeDeniedAudit, [
            { login: user, company: '01', action: 'POST', path: '/stock/tag-cancel', status: 403 },
            {
              login: user,
              company: '01',
              action: 'PUT',
              path: '/stock/tag-cancel/:vchNo',
              status: 403,
            },
            {
              login: user,
              company: '01',
              action: 'DELETE',
              path: '/stock/tag-cancel/:vchNo',
              status: 403,
            },
          ]);
          assert.deepEqual(await tenantSnapshot(ctx), beforeDenied);
          assert.deepEqual(await sourceRows(ctx, deniedTag.tag), deniedSource);
          assert.equal(await balance(ctx, allowedTag.tag), 0);
          assert.equal(await balance(ctx, deleteTag.tag), 1);
          assert.equal(await balance(ctx, deniedTag.tag), 1);
          const foreign = await ctx.owner.$queryRawUnsafe(
            `SELECT "AC_NAME" name,"NET_AMT"::float net FROM "SL_DATA" WHERE tenant_id=$1`,
            SECOND_TENANT,
          );
          assert.deepEqual(foreign, [{ name: 'SENTINEL', net: 111 }]);
          return {
            observation: `exact caption allowed source/create/list/view/edit/print/delete; near miss returned ${denied.map((response) => response.status()).join('/')}`,
            expected: 'exact Tag Cancel grants configured actions; near-miss caption grants none',
            database: { deniedNoWrite: true, balances: [0, 1, 1], foreign },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
               AND "USER_NAME"=$2 AND "SUB_MENU" IN ('Tag Cancel','Tag Cancelled')`,
            TENANT,
            user,
          );
          for (const row of oldRows) {
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "USER_SET"(tenant_id,row_id,"CO_CODE","LC_CODE","MAIN_SRNO","SUB_SRNO","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
               VALUES ($1,$2::bigint,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
              TENANT,
              row.id,
              row.co,
              row.lc,
              row.main_srno,
              row.sub_srno,
              row.user_name,
              row.main,
              row.sub,
              row.view,
              row.edit,
              row.del,
              row.print,
            );
          }
        }
      },
    ),
    C(
      'concurrency.two-browsers-one-tag',
      'T12',
      'mutation',
      'TR_TAG_CAN.cs:4950-5290 writes one cancel owner; signed MAIN_STOCK makes the same source unavailable after the winning transaction.',
      async (ctx) => {
        const tag = await seedTag(ctx);
        const sourceBefore = await sourceRows(ctx, tag.tag);
        const before = await writeCounts(ctx);
        const a = await open(ctx);
        const second = await ctx.session(
          as(USERS.admin.user, `${USERS.admin.user}#tag-cancel-race`),
        );
        await second.page.goto('/txn/tag-cancel');
        await second.page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
        const secondBook = second.page.getByRole('combobox', {
          name: 'Configured book',
          exact: true,
        });
        await secondBook.selectOption(BOOK);
        await Promise.all([pickTag(a, 1, tag.tag), pickTag(second.page, 1, tag.tag)]);
        const responses = await Promise.all([save(a), save(second.page)]);
        assert.deepEqual(
          responses.map((response) => response.status()).sort((x, y) => x - y),
          [201, 400],
        );
        const winner = responses.find((response) => response.status() === 201);
        const loser = responses.find((response) => response.status() !== 201);
        assert.ok(winner && loser);
        assert.match(await loser.text(), /TagNotAvailableError|not available/i);
        const voucherNo = String((await winner.json()).voucherNo);
        const after = await writeCounts(ctx);
        assert.deepEqual(countDelta(before, after), {
          TEMP_BOOK_DATA: 1,
          BAR_CAN_DATA: 1,
          BAR_CAN_DETL: 1,
          BAR_CAN_IDTL: 0,
          MAIN_STOCK: 1,
          DM_DATA: 0,
        });
        const owners = await ctx.rows(
          `SELECT h."VCH_NO" voucher,d."TAG_NO" tag,s."TR_TYPE" tr,s."ITM_SIGN" sign
             FROM "BAR_CAN_DATA" h JOIN "BAR_CAN_DETL" d USING (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO")
             JOIN "MAIN_STOCK" s ON s.tenant_id=d.tenant_id AND s."CO_CODE"=d."CO_CODE" AND s."LC_CODE"=d."LC_CODE"
               AND s."CO_YEAR"=d."CO_YEAR" AND s."CO_BOOK"=d."CO_BOOK" AND s."VCH_NO"=d."VCH_NO" AND s."TAG_NO"=d."TAG_NO"
            WHERE h.tenant_id=$1 AND h."CO_BOOK"='${BOOK}' AND d."TAG_NO"=$2`,
          tag.tag,
        );
        assert.deepEqual(owners, [{ voucher: voucherNo, tag: tag.tag, tr: 'O', sign: '-' }]);
        assert.equal(await balance(ctx, tag.tag), 0);
        assert.deepEqual(await sourceRows(ctx, tag.tag), sourceBefore);
        const listing = await a.request.get(`/api/stock/tag-cancel?coBook=${BOOK}`);
        assert.equal(listing.status(), 200, await listing.text());
        assert.equal(
          (await listing.json()).nextVoucherNo,
          String(Number(voucherNo) + 1).padStart(5, '0'),
        );
        const numbers = await ctx.rows(
          `SELECT 'visible' kind,"VCH_NO" no FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'hidden',"VCH_NO" FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           ORDER BY kind`,
          voucherNo,
        );
        assert.deepEqual(numbers, [
          { kind: 'hidden', no: voucherNo },
          { kind: 'visible', no: voucherNo },
        ]);
        return {
          observation: `concurrent saves ${responses.map((response) => response.status()).join('/')}; ${voucherNo} alone owns ${tag.tag}`,
          expected: 'one 201, one refusal, one visible and hidden number, one O/- row',
          database: { owners, numbers, delta: countDelta(before, after) },
          downstream: { balance: 0 },
        };
      },
    ),
    C(
      'concurrency.two-operators-one-tag',
      'T12',
      'mutation',
      'Two operators cancelling the same tag at once: the tag lock lets one voucher take it, the other is refused',
      async (ctx) => {
        const t = await seedTag(ctx);
        const a = await open(ctx);
        const b = await open(ctx, as(USERS.admin.user, `${USERS.admin.user}#2`));
        for (const page of [a, b]) await pickTag(page, 1, t.tag);
        const before = await vouchers(ctx);
        const [first, second] = await Promise.all([save(a), save(b)]);
        const statuses = [first.status(), second.status()].sort();
        assert.equal(statuses[0], 201, `statuses ${statuses}`);
        assert.ok(statuses[1] >= 400, `the second save is refused: ${statuses}`);
        assert.equal(await vouchers(ctx), before + 1);
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: `statuses ${statuses.join(', ')}`,
          expected: 'one voucher, the tag out once',
          database: { vouchers: before + 1 },
          downstream: { tagBalance: 0 },
        };
      },
    ),
    C(
      'concurrency.stale-delete',
      'T12',
      'refusal',
      'docs/handbook/web/web-conditions.md, two users: a voucher another user changed after it was opened here is not deleted; its tags stay cancelled and the message says why',
      async (ctx) => {
        const one = await seedTag(ctx);
        const two = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [one]);
        await reopen(page, voucherNo);
        const other = await open(ctx, as(USERS.admin.user, `${USERS.admin.user}#2`));
        await reopen(other, voucherNo);
        await pickTag(other, 2, two.tag);
        const changed = await save(other, 'PUT');
        assert.equal(changed.status(), 200, await changed.text());
        const before = await cancelRows(ctx, voucherNo);
        assert.equal(before.length, 2);
        const [refused] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`,
          ),
          page.getByTestId('tag-cancel-delete').click(),
        ]);
        assert.equal(refused.status(), 409, await refused.text());
        await page
          .getByText(/changed by someone else after you opened it/)
          .first()
          .waitFor();
        assert.deepEqual(await cancelRows(ctx, voucherNo), before);
        return {
          observation: `the late delete of ${voucherNo} answered 409; both tags stay cancelled`,
          expected: { status: 409, lines: 2 },
          database: { lines: before },
        };
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'N52 (D18): the save request replayed byte for byte (a network or proxy retry) answers the first save again with Idempotency-Replayed instead of refusing the already-cancelled tag; one voucher stays',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        await pickTag(page, 1, t.tag);
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const before = await vouchers(ctx);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(replay.headers()['idempotency-replayed'], 'true');
        assert.equal(await replay.text(), await first.text());
        assert.equal(await vouchers(ctx), before);
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: `the replay answered ${replay.status()} with the first body`,
          expected: 'the first answer again; no second voucher',
          database: { vouchers: before },
          downstream: { tagBalance: 0 },
        };
      },
    ),
    C(
      'rollback.stock-write-fault',
      'T14',
      'mutation',
      'A fault on the stock write rolls the whole cancel voucher back: no header, no lines, the tag still in stock',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 7.777, net: 7.777 });
        await ctx.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION e2e_tag_cancel_fault() RETURNS trigger LANGUAGE plpgsql AS $f$
           BEGIN
             IF NEW."CO_BOOK" = '${BOOK}' AND NEW."ITM_NWT" = 7.777 THEN RAISE EXCEPTION 'e2e tag cancel fault'; END IF;
             RETURN NEW;
           END $f$`,
        );
        await ctx.owner.$executeRawUnsafe(
          `CREATE TRIGGER e2e_tag_cancel_fault BEFORE INSERT ON "MAIN_STOCK" FOR EACH ROW EXECUTE FUNCTION e2e_tag_cancel_fault()`,
        );
        try {
          const before = await vouchers(ctx);
          const page = await open(ctx);
          await pickTag(page, 1, t.tag);
          const response = await save(page);
          assert.ok(response.status() >= 400, `the save failed: ${response.status()}`);
          assert.equal(await vouchers(ctx), before);
          assert.equal(await balance(ctx, t.tag), 1);
          return {
            observation: `the save answered ${response.status()}; nothing kept`,
            expected: 'no voucher, the tag in stock',
            database: { vouchers: before },
            downstream: { tagBalance: 1 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS e2e_tag_cancel_fault ON "MAIN_STOCK"`,
          );
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_tag_cancel_fault()`);
        }
      },
    ),
    C(
      'rollback.deepest-dm-data',
      'T14',
      'mutation',
      'TR_TAG_CAN.cs:4950-5290: a component whose item posts other detail reaches DM_DATA after register, detail, component and stock writes; the whole save must roll back.',
      async (ctx) => {
        const [setting] = await ctx.rows(
          `SELECT "OTH_DETL_POSTING" value FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.silver.code,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "ITEM_MAST" SET "OTH_DETL_POSTING"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          TENANT,
          ITEMS.silver.code,
        );
        const tag = await seedTag(ctx, { gross: 6.75, net: 6.25, component: true });
        const functionName = 'e2e_tag_cancel_dm_fault';
        const triggerName = 'e2e_tag_cancel_dm_fault';
        try {
          await ctx.owner.$executeRawUnsafe(
            `CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $fault$
             BEGIN
               IF NEW.tenant_id='${TENANT}' AND NEW."TAG_NO"='${tag.tag}' THEN
                 RAISE EXCEPTION 'e2e tag cancel fault after DM_DATA';
               END IF;
               RETURN NEW;
             END $fault$`,
          );
          await ctx.owner.$executeRawUnsafe(
            `CREATE TRIGGER ${triggerName} AFTER INSERT ON "DM_DATA" FOR EACH ROW EXECUTE FUNCTION ${functionName}()`,
          );
          const page = await open(ctx);
          await pickTag(page, 1, tag.tag);
          const before = await tenantSnapshot(ctx);
          const beforeAudit = await auditSnapshot(ctx);
          const beforeCounts = await writeCounts(ctx);
          const failed = await save(page);
          assert.ok(failed.status() >= 400, await failed.text());
          assert.deepEqual(await tenantSnapshot(ctx), before);
          await assertAuditAppend(ctx, beforeAudit, [
            {
              login: USERS.admin.user,
              company: '01',
              action: 'POST',
              path: '/stock/tag-cancel',
              status: failed.status(),
            },
          ]);
          assert.equal(await balance(ctx, tag.tag), 1);
          await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON "DM_DATA"`);
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${functionName}()`);
          const retried = await save(page);
          assert.equal(retried.status(), 201, await retried.text());
          const voucherNo = String((await retried.json()).voucherNo);
          const afterCounts = await writeCounts(ctx);
          assert.deepEqual(countDelta(beforeCounts, afterCounts), {
            TEMP_BOOK_DATA: 1,
            BAR_CAN_DATA: 1,
            BAR_CAN_DETL: 1,
            BAR_CAN_IDTL: 1,
            MAIN_STOCK: 1,
            DM_DATA: 1,
          });
          return {
            observation: `DM_DATA trigger failed the complete save; retry used ${voucherNo}`,
            expected: 'exact pre-save tenant after the fault; one complete voucher after retry',
            database: { rollback: true, voucherNo, delta: countDelta(beforeCounts, afterCounts) },
            downstream: { balance: await balance(ctx, tag.tag) },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON "DM_DATA"`);
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${functionName}()`);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "ITEM_MAST" SET "OTH_DETL_POSTING"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            TENANT,
            ITEMS.silver.code,
            setting?.value ?? null,
          );
        }
      },
    ),
    notApplicable(
      'settings',
      'T15',
      'TR_TAG_CAN.cs:2514-2535',
      'Only the STOCK ADJUST book reads MsPurcLot and MsItmWitLotStk (TagLot / ItmLot columns); the TAG CANCEL book has no company-setting variant. The setting columns are tested in the stock-adjust module (T15).',
    ),
    C(
      'settings.stock-adjust-numbering-is-isolated',
      'T15',
      'read-only',
      'The forward legacy-number reservation applies only when BOOK_DATA.MAIN_BOOK is STOCK ADJUST; TAG CANCEL keeps BAR_CAN_DATA numbering.',
      async (ctx) => {
        const marker = 'e2e-tgcan-no';
        const [{ max }] = await ctx.rows(
          `SELECT coalesce(max(CASE WHEN "VCH_NO"::text ~ '^[0-9]+$' THEN "VCH_NO"::int END),0)::int max
             FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
               AND "CO_YEAR"=$2 AND "CO_BOOK"='${BOOK}'`,
          YEAR,
        );
        const expected = String(Number(max) + 1).padStart(5, '0');
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
             "VCH_DATE","VCH_TYPE","BOOK_NAME","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","MAIN_USER")
           VALUES ($1,'01','01',$2,'${BOOK}','90000',1,2,$3::date,'TGCAN','TAG CANCEL',$4,'N',0,'A','+', $5)`,
          TENANT,
          YEAR,
          DAY,
          ITEMS.gold.code,
          marker,
        );
        try {
          const page = await open(ctx);
          await waitForVoucherNo(page, expected);
          assert.equal(await page.getByLabel('Vch No', { exact: true }).inputValue(), expected);
          return {
            observation: `TAG CANCEL displayed ${expected} despite unrelated MAIN_STOCK voucher 90000`,
            expected: 'Tag Cancel still numbers from its configured BAR_CAN_DATA register only',
            database: { mainStockSentinel: '90000', nextVoucherNo: expected },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
               AND "CO_YEAR"=$2 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"='90000' AND "MAIN_USER"=$3`,
            TENANT,
            YEAR,
            marker,
          );
        }
      },
    ),
    C(
      'print.tag-can-bill',
      'T16',
      'output',
      'TR_TAG_CAN.cs:5386-5440, TagCanBill.spec.json: book name, ORIGINAL, columns, TAG - item, Total, Vch Desc, signatures; G387: the line Oth Amt (system default) grouped in threes, the total (#RTotal5, own format) not.',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 7.5, net: 7.25 });
        const { page, voucherNo } = await create(ctx, [t], { desc: 'loose stone' });
        // The line's Oth Amt as a stone of 1,200 gives it (D5: 016/00004); the print reads BAR_CAN_DETL.OTH_AMT.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_CAN_DETL" SET "OTH_AMT"=1200 WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          TENANT,
          voucherNo,
        );
        await reopen(page, voucherNo);
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByTestId('tag-cancel-print').click(),
        ]);
        await popup.waitForURL(/\/api\/stock\/tag-cancel\/\d+\/print/);
        await popup.waitForLoadState();
        const html = await popup.content();
        // G394: the desktop's paper: an A4 sheet, the 765 px page of TagCanBill.xml (11475 twips), the frame closed, the
        // grey head row, the rules down to the Total band at the foot.
        const sheets = await measurePaper(popup);
        assertPaper(sheets, { lines: [1], head: ['Vch No :', 'Party :', 'Vch Desc :'] });
        assert.equal(sheets[0].pageWidth, 765, 'TagCanBill PageContentWidth 11475 twips');
        await shootSheets(ctx, popup, 'tag-can-bill-a4');
        await ctx.shot(popup, 'tag-can-bill');
        await popup.close();
        for (const text of [
          'Tag Cancel',
          'ORIGINAL',
          'Vch No : ',
          'SNO',
          'Item Name',
          'Net Amount',
          `${t.tag} - ${ITEMS.gold.name}`,
          '7.500',
          '7.250',
          'Total :',
          'LOOSE STONE',
          'Party signature.',
        ])
          assert(html.includes(text), `TagCanBill shows ${text}`);
        assert(html.includes('>1,200.00</td>'), 'G387: the line Oth Amt is grouped: 1,200.00');
        assert(
          html.includes('>1200.00</td>'),
          'G387: the Oth Amt total (#RTotal5) has no separator',
        );
        return {
          observation: `TagCanBill for ${voucherNo}: line Oth Amt 1,200.00, total 1200.00; one A4 sheet, frame ${sheets[0].frameSides[0]}, head row ${sheets[0].headRow}, Total band ${sheets[0].itemsBottom - sheets[0].tfootBottom} px from the foot`,
          expected: 'the report header, columns, line, total and footer',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'print.tag-can-bill-sheets',
      'T16',
      'output',
      'G394 (decided by the Mac, 1 Jan 2027), TagCanBill.xml: the page header (Section1) and page footers (Section8, Section2) on every sheet of the 8199-twip page, 11 lines a sheet and 10 on the last, where the Total section (printed at the bottom of the page) takes its room; the rules reach the Total band. The mends of 1 Jan 2027: 11 lines, one with a 50-letter item name ({@ItemName}, Field17 EnableCanGrow) and a long Vch Desc (Field39): the name and the desc wrap, the split counts their places, nothing is cut, one page a sheet; the Silver head row is grey in a real PDF printed without background graphics.',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 6.4, net: 6.4 });
        const { page, voucherNo } = await create(ctx, [t], { desc: 'sheets' });
        const key = [TENANT, voucherNo, YEAR];
        const where = `tenant_id=$1 AND "CO_YEAR"=$3 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`;
        // The print reads BAR_CAN_DETL alone: the one saved line is copied to 12 and then 40 lines, and removed after.
        const columns = (
          await ctx.rows(
            `SELECT string_agg(format('%I', column_name), ',' ORDER BY ordinal_position) cols FROM information_schema.columns
              WHERE table_schema='public' AND table_name='BAR_CAN_DETL' AND column_name NOT IN ('row_id','SR_NO') AND $1<>''`,
          )
        )[0].cols;
        const grow = (to) =>
          ctx.owner.$executeRawUnsafe(
            `INSERT INTO "BAR_CAN_DETL" (${columns},"SR_NO") SELECT ${columns
              .split(',')
              .map((c) => `d.${c}`)
              .join(
                ',',
              )},g FROM "BAR_CAN_DETL" d, generate_series((SELECT max("SR_NO") FROM "BAR_CAN_DETL" WHERE ${where})::int + 1, ${to}) g
              WHERE d.${where.replaceAll(' AND ', ' AND d.')} AND d."SR_NO"=1`,
            ...key,
          );
        const url = `/api/stock/tag-cancel/${voucherNo}/print?coBook=${BOOK}&format=html`;
        const printed = {};
        // The mends' variant: a copy of the item with a 50-letter name (ITEM_MAST.IT_NAME is 50 long) on line 5.
        const LONG_CODE = 'ZL394';
        const LONG_NAME = '22K GOLD BRIDAL NECKLACE SET WITH KUNDAN MEENA WRK';
        const LONG_DESC =
          'RETURNED FROM THE COUNTER AFTER THE FESTIVAL DISPLAY: KEEP THE PIECES TOGETHER, CHECK THE STONES AGAINST THE OLD TAG LIST AND SEND ALL TO THE SAFE';
        const [{ d: savedDesc }] = await ctx.rows(
          `SELECT "VCH_DESC" d FROM "BAR_CAN_DATA" WHERE ${where} LIMIT 1`,
          ...key.slice(1),
        );
        const itemColumns = (
          await ctx.rows(
            `SELECT string_agg(format('%I', column_name), ',' ORDER BY ordinal_position) cols FROM information_schema.columns
              WHERE table_schema='public' AND table_name='ITEM_MAST' AND column_name NOT IN ('row_id','IT_CODE','IT_NAME') AND $1<>''`,
          )
        )[0].cols;
        const view = await page.context().newPage();
        try {
          return await withCompanyHead(ctx, async () => {
            for (const [count, lines] of [
              [1, [1]],
              [12, [11, 1]],
              [40, [11, 11, 11, 7]],
            ]) {
              if (count > 1) await grow(count);
              await view.setViewportSize({ width: 834, height: 1123 });
              await view.goto(url);
              const sheets = await measurePaper(view);
              assertPaper(sheets, {
                lines,
                head: ['Tag Cancel', 'ORIGINAL', `Vch No : ${voucherNo}`, 'Vch Desc :', 'SHEETS'],
              });
              assert.ok(
                sheets.at(-1).text.includes(`Total :${count}`),
                `${count} lines: the Total of ${count} pcs`,
              );
              await shootSheets(ctx, view, `tag-can-bill-${count}-lines`);
              printed[count] = sheets.map(({ text: _text, ...rest }) => rest);
            }
            // The mends: 11 lines, line 5 with the long name, and the long Vch Desc.
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "BAR_CAN_DETL" WHERE ${where} AND "SR_NO">11`,
              ...key,
            );
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "ITEM_MAST" (${itemColumns},"IT_CODE","IT_NAME") SELECT ${itemColumns},$2,$3 FROM "ITEM_MAST"
                WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$4 LIMIT 1`,
              TENANT,
              LONG_CODE,
              LONG_NAME,
              ITEMS.gold.code,
            );
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "BAR_CAN_DETL" SET "IT_CODE"=$4 WHERE ${where} AND "SR_NO"=5`,
              ...key,
              LONG_CODE,
            );
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "BAR_CAN_DATA" SET "VCH_DESC"=$4 WHERE ${where}`,
              ...key,
              LONG_DESC,
            );
            await view.setViewportSize({ width: 834, height: 1123 });
            await view.goto(url);
            const sheets = await measurePaper(view);
            const cuts = await measureCuts(view);
            const longName = `${t.tag} - ${LONG_NAME}`;
            assert.equal(longName.length >= 55, true, `a long name: ${longName.length} letters`);
            // Bold 9pt Arial, some 500 px in the 202 px Item Name: three lines, three places; the 147-letter desc two or
            // three lines of Field39's 418 px, one or two places on every sheet: 11 lines no longer fit one sheet.
            const lines = sheets.map((s) => s.lines);
            assert.equal(
              lines.length,
              2,
              `11 lines with the long name and desc: ${JSON.stringify(lines)}`,
            );
            assert.equal(lines[0] + lines[1], 11, 'every line printed once');
            assertPaper(sheets, {
              lines,
              head: [
                'Tag Cancel',
                'ORIGINAL',
                `Vch No : ${voucherNo}`,
                'Vch Desc :',
                'KEEP THE PIECES',
              ],
            });
            const row = cuts.flatMap((c) => c.rows).find((r) => r.name === longName);
            assert.ok(row, 'the long name prints whole, as one text');
            assert.ok(row.height >= 2 * 18.73, `the long name's line grows: ${row.height} px`);
            cuts.forEach((c, i) => {
              assert.deepEqual(c.cut, [], `sheet ${i + 1}: nothing cut`);
              assert.ok(
                c.pageHeight <= c.pageMin + 0.5,
                `sheet ${i + 1}: the page keeps its ${c.pageMin} px (${c.pageHeight})`,
              );
              assert.ok(c.sheetHeight <= 1123, `sheet ${i + 1}: one A4 page (${c.sheetHeight} px)`);
              assert.ok(
                c.desc.lines >= 2,
                `sheet ${i + 1}: the Vch Desc wraps (${c.desc.lines} lines)`,
              );
              assert.ok(c.desc.inFrame, `sheet ${i + 1}: the Vch Desc stays in the frame`);
            });
            assert.ok(sheets.at(-1).text.includes('Total :11'), 'the Total of 11 pcs');
            await shootSheets(ctx, view, 'tag-can-bill-long-name-desc');
            const pdf = await pdfGrey(ctx, view, '.dp-items thead tr', 'tag-can-bill-head-row');
            assert.equal(pdf.pages, 2, 'the PDF has the two sheets, one page each');
            assert.ok(pdf.grey >= 0.8, `the head row is Silver on paper: ${JSON.stringify(pdf)}`);
            printed.long = {
              sheets: sheets.map(({ text: _text, ...rest }) => rest),
              cuts: cuts.map(({ rows: r, ...rest }) => ({
                ...rest,
                longRow: r.find((x) => x.name === longName) ?? null,
              })),
              pdf,
            };
            return {
              observation: `voucher ${voucherNo}: 1 line on 1 sheet, 12 on ${printed[12].length}, 40 on ${printed[40].length}; the Total band at the foot of the last sheet only; 11 lines with a ${longName.length}-letter name (${row.height} px line) and a ${LONG_DESC.length}-letter Vch Desc (${cuts[0].desc.lines} lines) go ${lines.join(' + ')}, nothing cut; PDF without background graphics: head row ${pdf.main}, ${Math.round(pdf.grey * 100)}% Silver`,
              expected: {
                1: [1],
                12: [11, 1],
                40: [11, 11, 11, 7],
                long: 'two sheets, nothing cut, grey head row',
              },
              database: { voucherNo, lines: 40 },
              output: Buffer.from(JSON.stringify(printed, null, 2)),
            };
          });
        } finally {
          await view.close();
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BAR_CAN_DETL" WHERE ${where} AND "SR_NO">1`,
            ...key,
          );
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_CAN_DATA" SET "VCH_DESC"=$4 WHERE ${where}`,
            ...key,
            savedDesc,
          );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
            TENANT,
            LONG_CODE,
          );
        }
      },
    ),
    C(
      'output.tag-stock-after-create',
      'T16',
      'output',
      'TR_TAG_CAN.cs:4950-5290 and Ac_Stock: Tag Cancel writes TGCAN O/-; Tag Stock derives Out from signed MAIN_STOCK and In Stock from retained BAR_DETL availability.',
      async (ctx) => {
        const counter = 'C16';
        const tag = await seedTag(ctx, { gross: 7.5, net: 7.25, touch: 80, counter });
        const { page, voucherNo } = await create(ctx, [tag]);
        await openTagStock(page);
        const stock = await assertTagStock(page, 'stock', 'Stock Tag', counter, [], {
          count: 0,
          pcs: 0,
          netWt: 0,
          fine: 0,
          mrp: 0,
        });
        const out = await assertTagStock(page, 'out', 'Out Tag', counter, [tag.tag], {
          count: 1,
          pcs: 1,
          netWt: 7.25,
          fine: 5.8,
          mrp: 0,
        });
        const [{ d: savedDate }] = await ctx.rows(
          `SELECT "VCH_DATE"::date::text d FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 LIMIT 1`,
          voucherNo,
        );
        assert.deepEqual(
          out.report.rows.map((row) => ({
            tagNo: row.tagNo,
            itCode: row.itCode,
            designNo: row.designNo ?? '',
            tblCode: row.tblCode,
            vchType: row.vchType,
            vchDate: row.vchDate,
            pcs: row.pcs,
            grossWt: row.grossWt,
            netWt: row.netWt,
            fine: row.fine,
            mrp: row.mrp,
          })),
          [
            {
              tagNo: tag.tag,
              itCode: ITEMS.gold.code,
              designNo: '',
              tblCode: counter,
              vchType: 'TGCAN',
              vchDate: savedDate,
              pcs: 1,
              grossWt: 7.5,
              netWt: 7.25,
              fine: 5.8,
              mrp: 0,
            },
          ],
        );
        return {
          observation: `${tag.tag} absent from In Stock and present once in Out as TGCAN for ${voucherNo}`,
          expected: 'In Stock zero; Out one tag, 7.25 net and 5.8 fine',
          output: { stock: stock.visible, out: out.visible, totals: out.report.totals },
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_TAG_CAN &Save is the Alt+S mnemonic.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        await pickTag(page, 1, t.tag);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === '/api/stock/tag-cancel',
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: 'Alt+S saved the cancel',
          expected: 'tag out of stock',
          database: { balance: 0 },
          downstream: { balance: 0 },
        };
      },
    ),
    C(
      'journey.tag-stock-create-edit-delete',
      'T18',
      'mutation',
      'TR_TAG_CAN.cs:4950-5290,5331-5362: create/edit rebuild the current TGCAN O/- rows and delete removes them; retained BAR_DETL makes every released source tag live in Tag Stock again.',
      async (ctx) => {
        const counter = 'J18';
        const first = await seedTag(ctx, { gross: 4.5, net: 4, touch: 91.6, counter });
        const kept = await seedTag(ctx, { gross: 6.25, net: 6, touch: 75, counter });
        const { page, voucherNo } = await create(ctx, [first, kept]);
        await openTagStock(page);
        const createdStock = await assertTagStock(page, 'stock', 'Stock Tag', counter, [], {
          count: 0,
          pcs: 0,
          netWt: 0,
          fine: 0,
          mrp: 0,
        });
        const createdOut = await assertTagStock(
          page,
          'out',
          'Out Tag',
          counter,
          [first.tag, kept.tag],
          { count: 2, pcs: 2, netWt: 10, fine: 8.164, mrp: 0 },
        );
        assert.ok(createdOut.report.rows.every((row) => row.vchType === 'TGCAN'));

        const added = await seedTag(ctx, { gross: 8, net: 7.5, touch: 80, counter });
        await openScreen(page);
        await reopen(page, voucherNo);
        await page.getByLabel('TagNo line 1', { exact: true }).click();
        await page.keyboard.press('Control+d');
        await page.getByLabel('TagNo line 1', { exact: true }).waitFor();
        assert.equal(await page.getByLabel('TagNo line 1', { exact: true }).inputValue(), kept.tag);
        await pickTag(page, 2, added.tag);
        const edited = await save(page, 'PUT');
        assert.equal(edited.status(), 200, await edited.text());
        await openTagStock(page);
        const editedStock = await assertTagStock(page, 'stock', 'Stock Tag', counter, [first.tag], {
          count: 1,
          pcs: 1,
          netWt: 4,
          fine: 3.664,
          mrp: 0,
        });
        const editedOut = await assertTagStock(
          page,
          'out',
          'Out Tag',
          counter,
          [kept.tag, added.tag],
          {
            count: 2,
            pcs: 2,
            netWt: 13.5,
            fine: 10.5,
            mrp: 0,
          },
        );
        assert.ok(editedOut.report.rows.every((row) => row.vchType === 'TGCAN'));

        await openScreen(page);
        await reopen(page, voucherNo);
        const [removed] = await Promise.all([
          page.waitForResponse(
            (response) =>
              response.request().method() === 'DELETE' &&
              new URL(response.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`,
          ),
          page.getByTestId('tag-cancel-delete').click(),
        ]);
        assert.equal(removed.status(), 200, await removed.text());
        await openTagStock(page);
        const deletedStock = await assertTagStock(
          page,
          'stock',
          'Stock Tag',
          counter,
          [first.tag, kept.tag, added.tag],
          { count: 3, pcs: 3, netWt: 17.5, fine: 14.164, mrp: 0 },
        );
        const deletedOut = await assertTagStock(page, 'out', 'Out Tag', counter, [], {
          count: 0,
          pcs: 0,
          netWt: 0,
          fine: 0,
          mrp: 0,
        });
        assert.deepEqual(await cancelRows(ctx, voucherNo), []);
        assert.deepEqual(
          await Promise.all([first, kept, added].map((tag) => balance(ctx, tag.tag))),
          [1, 1, 1],
        );
        return {
          observation: `create ${first.tag}/${kept.tag}; edit dropped ${first.tag} and added ${added.tag}; delete restored all three`,
          expected: 'only current cancel tags are Out; released BAR_DETL tags are In Stock',
          database: { deletedCancelRows: [], balances: [1, 1, 1] },
          downstream: {
            created: { stock: createdStock.report, out: createdOut.report },
            edited: { stock: editedStock.report, out: editedOut.report },
            deleted: { stock: deletedStock.report, out: deletedOut.report },
          },
        };
      },
    ),
    C(
      'journey.cancelled-tag-leaves-the-sale-lookup',
      'T18',
      'mutation',
      'A cancelled tag (O row) is not offered by the available-tags lookup every sale uses; the voucher delete offers it again (the Tag Stock report reads the same rows)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        const offered = async () =>
          (
            await (await page.request.get(`/api/lookup/available-tags?q=${t.tag}&limit=10`)).json()
          ).some((r) => String(r.code ?? '').trim() === t.tag);
        assert.equal(await offered(), true);
        await pickTag(page, 1, t.tag);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        assert.equal(await offered(), false, 'cancelled');
        await reopen(page, String(voucherNo));
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `/api/stock/tag-cancel/${voucherNo}`,
          ),
          page.getByTestId('tag-cancel-delete').click(),
        ]);
        assert.equal(await offered(), true, 'offered again after the delete');
        return {
          observation: `${t.tag} left the sale lookup and came back after the delete`,
          expected: 'out, then in',
          database: { tagBalance: await balance(ctx, t.tag) },
          downstream: { offered: true },
        };
      },
    ),
    C(
      'wpm2.stone-row-removed-message',
      'T05',
      'read-only',
      'TR_TAG_CAN.cs:2014: removing a stone row from the stone grid answers "Record is Deleted...."',
      async (ctx) => {
        const t = await seedTag(ctx, { component: true });
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, t.tag);
        // Clearing the row's cells is an edit, not a removal: no message (TR_TAG_CAN.cs:1996-2018).
        for (const label of [
          'Pcs row 1',
          'Weight row 1',
          'KrWt row 1',
          'ItAmt row 1',
          'NetAmt row 1',
        ]) {
          const box = page.getByLabel(label, { exact: true });
          if (await box.count()) await box.first().fill('');
        }
        await page.waitForTimeout(300);
        assert.equal(await page.getByText('Record is Deleted....', { exact: true }).count(), 0);
        const stoneRows = () => stoneGrid(page).locator('tbody tr').count();
        const before = await stoneRows();
        // U252, TR_TAG_CAN.cs:1991: the question comes first; No keeps the row and shows no notice.
        await removeRow(page, 1, stoneGrid(page));
        await page
          .getByText('This Row Record will Removed permantley ?', { exact: true })
          .waitFor();
        await page.getByRole('button', { name: 'No', exact: true }).click();
        assert.equal(await page.getByText('Record is Deleted....', { exact: true }).count(), 0);
        assert.equal(await stoneRows(), before, 'No keeps the row');
        // Yes removes it and the modal notice (:2014) waits for OK.
        await removeRow(page, 1, stoneGrid(page));
        await page.getByRole('button', { name: 'Yes', exact: true }).click();
        await page.getByText('Record is Deleted....', { exact: true }).first().waitFor();
        await page.getByRole('button', { name: 'OK', exact: true }).click();
        assert.equal(await page.getByText('Record is Deleted....', { exact: true }).count(), 0);
        return {
          observation:
            'the question, No kept the row, Yes removed it and the modal text showed until OK',
          expected: 'This Row Record will Removed permantley ? then Record is Deleted....',
        };
      },
    ),

    C(
      'form.employee-duplicates-delete-and-close',
      'T17',
      'mutation',
      "TR_TAG_CAN.cs:4706-4710 (the user's own employee), :3939-3970 (a number in stock twice opens the list of its instances), :5338-5345 (Delete tests the lock date before it asks), :5298-5302 (opened from a report, the form closes after Save), :5364-5382 (Esc closes an unchanged form).",
      async (ctx) => {
        const one = await seedTag(ctx);
        const two = await seedTag(ctx, { gross: 7.5, net: 7 });
        // The second instance carries the first one's number.
        for (const table of ['BAR_DETL', 'MAIN_STOCK'])
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "${table}" SET "TAG_NO"=$2 WHERE tenant_id=$1 AND "TAG_NO"=$3`,
            TENANT,
            one.tag,
            two.tag,
          );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','TCU','OWN EMPLOYEE',$2)`,
          TENANT,
          USERS.admin.user,
        );
        await ctx.rows(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`);
        try {
          const page = await open(ctx);
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Employee"]')?.value === 'TCU',
          );
          const cell = page.getByLabel('TagNo line 1', { exact: true });
          await cell.fill(one.tag);
          await page.waitForTimeout(500);
          await cell.press('Escape');
          await cell.press('Tab');
          const help = page.getByRole('dialog', { name: /^TagNo/ });
          await help.waitFor();
          assert.equal(await help.locator('tr[data-code]').count(), 2);
          await help.locator('tr[data-code]').nth(0).dblclick();
          await help.waitFor({ state: 'detached' });
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="ItCode line 1"]')?.value,
          );
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const voucherNo = String((await response.json()).voucherNo);
          // Opened from a report.
          await page.goto('/');
          await page.goto(`/txn/tag-cancel?coBook=${BOOK}&vchNo=${voucherNo}`);
          const loaded = page
            .getByTestId('tag-cancel-status')
            .filter({ hasText: `Loaded voucher ${voucherNo}` });
          await loaded.waitFor();
          const asked = [];
          page.on('dialog', (dialog) => asked.push(dialog.message()));
          await ctx.rows(
            `UPDATE "CO_SET" SET "LOCK_DATE"='${startYear + 1}-03-31' WHERE tenant_id=$1`,
          );
          await page.reload();
          await loaded.waitFor();
          await page.getByTestId('tag-cancel-delete').click();
          await page
            .getByTestId('tag-cancel-error')
            .filter({ hasText: 'Lock Date is =' })
            .waitFor();
          assert.deepEqual(asked, [], 'no question');
          await ctx.rows(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`);
          const updated = await save(page, 'PUT');
          assert.equal(updated.status(), 200);
          await page.waitForURL((url) => url.pathname === '/dashboard');
          await openScreen(page);
          await page.getByLabel('Employee', { exact: true }).focus();
          await page.keyboard.press('Escape');
          await page.waitForURL((url) => url.pathname === '/dashboard');
          const rows = await cancelRows(ctx, voucherNo);
          assert.equal(rows.length, 1);
          return {
            observation: `voucher ${voucherNo}: employee TCU, two instances listed, lock text without a question, closed after Save and on Esc`,
            expected: 'the desktop form',
            database: { rows },
            downstream: { stock: await stockOut(ctx, voucherNo) },
          };
        } finally {
          await ctx.rows(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`);
          await ctx.rows(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1`);
          await ctx.rows(`DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"='TCU'`);
        }
      },
    ),
    C(
      'grid.grwt-enter-stones-and-back',
      'T02',
      'read-only',
      'TR_TAG_CAN.cs:4265-4279: Enter in GrWt goes to the stone grid; :2061-2069: Enter on an empty stone ItCode goes back to the line, to the cell after GrWt. :5364-5382: Esc in the grid of a changed form goes to Employee.',
      async (ctx) => {
        const t = await seedTag(ctx, { component: true });
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, t.tag);
        await page.getByLabel('GrWt line 1', { exact: true }).press('Enter');
        await waitFocusLabel(page, 'ItCode row 1');
        await newRow(page, stoneGrid(page));
        const blank = page.getByLabel('ItCode row 2', { exact: true });
        await blank.focus();
        await blank.press('Enter');
        await waitFocusLabel(page, 'LsWt line 1');
        await page.getByLabel('LsWt line 1', { exact: true }).press('Escape');
        await waitFocusLabel(page, 'Employee');
        return {
          observation: 'GrWt -> stone ItCode -> LsWt -> Esc -> Employee',
          expected: 'the desktop cursor path',
        };
      },
    ),
    C(
      'save.emptied-voucher-is-deleted',
      'T10',
      'mutation',
      'TR_TAG_CAN.cs:5050-5096: Save of an opened voucher deletes its old rows first and writes the rows of the grid; with every row taken off nothing is left and the tag is in stock again.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page, voucherNo } = await create(ctx, [t]);
        const before = await balance(ctx, t.tag);
        await openScreen(page);
        await reopen(page, voucherNo);
        await page.getByLabel('TagNo line 1', { exact: true }).press('Control+d');
        const yes = page.getByRole('button', { name: 'Yes', exact: true });
        await page.waitForTimeout(300);
        if (await yes.count()) await yes.click();
        await page.waitForFunction(
          () => !document.querySelector('input[aria-label="ItCode line 1"]')?.value,
        );
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const rows = await cancelRows(ctx, voucherNo);
        const stock = await stockOut(ctx, voucherNo);
        const after = await balance(ctx, t.tag);
        assert.deepEqual([rows, stock, before, after], [[], [], 0, 1]);
        return {
          observation: `voucher ${voucherNo} saved without rows is gone; ${t.tag} is in stock`,
          expected: 'no rows, stock 1',
          database: { rows, stock },
          downstream: { balance: after },
        };
      },
    ),
    C(
      'u228.vch-no-enter-walk',
      'T01',
      'read-only',
      'U228, TR_TAG_CAN.cs:5667-5688, :4906-4910, :5707-5719: Enter on the new number goes quietly to Vch Date (no message, no request), Enter in the date goes to TagNo of row 1',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const lookups = [];
        page.on('response', (r) => {
          if (/^\/api\/stock\/tag-cancel\/\d+$/.test(new URL(r.url()).pathname))
            lookups.push(`${r.status()} ${new URL(r.url()).pathname}`);
        });
        await openScreen(page);
        const box = page.getByLabel('Vch No', { exact: true });
        assert.equal(await box.evaluate((el) => el.readOnly), true, 'Vch No is read-only (:1509)');
        await box.focus();
        await box.press('Enter');
        await page.waitForFunction(() => document.activeElement?.id === 'tag-cancel-vch-date');
        assert.equal(
          await page.getByRole('alert').filter({ hasText: /\S/ }).count(),
          0,
          'no red text',
        );
        await page.getByLabel('Vch Date', { exact: true }).press('Enter');
        await waitFocusLabel(page, 'TagNo line 1');
        assert.deepEqual(lookups, [], 'no voucher request and no 400 for the new number');
        return {
          observation: 'Enter, Enter: cursor on TagNo row 1, nothing requested, no message',
          expected: 'no red text, no request, TagNo line 1',
        };
      },
    ),
    C(
      'u228.f1-help-down-enter',
      'T01',
      'mutation',
      'U228, BtnF1_Click (TR_TAG_CAN.cs:5475-5504): F1 opens the modal voucher help VchNo, VchDate, PartyName, VchDesc, User; the newest voucher is current, Enter loads it and puts the cursor on Vch Date',
      async (ctx) => {
        const first = await create(ctx, [await seedTag(ctx)]);
        const second = await create(ctx, [await seedTag(ctx)]);
        const { page } = second;
        try {
          const box = page.getByLabel('Vch No', { exact: true });
          await box.focus();
          await box.press('F1');
          const help = page.getByRole('dialog', { name: 'Voucher help' });
          await help.waitFor();
          // The list is read again after each save; wait until both vouchers are in the help.
          await help.locator(`tr[data-code="${first.voucherNo}"]`).waitFor();
          await help.locator(`tr[data-code="${second.voucherNo}"]`).waitFor();
          assert.deepEqual(
            (await help.locator('thead th').allInnerTexts()).map((t) => t.trim()),
            ['VchNo', 'VchDate', 'PartyName', 'VchDesc', 'User'],
          );
          // The help opens on its last row, the newest voucher (HelpSelect = 0, U380): Up and Down walk from there.
          const codes = await help
            .locator('tr[data-code]')
            .evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-code')));
          assert.deepEqual(codes.slice(-2), [first.voucherNo, second.voucherNo]);
          const current = help.locator('tr[aria-selected="true"]');
          assert.equal(await current.getAttribute('data-code'), second.voucherNo);
          await page.keyboard.press('ArrowUp');
          assert.equal(await current.getAttribute('data-code'), first.voucherNo);
          await page.keyboard.press('ArrowDown');
          await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === `/api/stock/tag-cancel/${second.voucherNo}`,
            ),
            page.keyboard.press('Enter'),
          ]);
          await page
            .getByTestId('tag-cancel-status')
            .filter({ hasText: `Loaded voucher ${second.voucherNo}` })
            .waitFor();
          await page.waitForFunction(() => document.activeElement?.id === 'tag-cancel-vch-date');
          return {
            observation: `F1, Down to ${first.voucherNo} and once more, Enter loaded ${second.voucherNo} with the keyboard`,
            expected: 'the next voucher loaded, cursor on Vch Date',
            database: { second: await cancelRows(ctx, second.voucherNo) },
            downstream: { stock: await stockOut(ctx, second.voucherNo) },
          };
        } finally {
          await dropVoucher(page, '/api/stock/tag-cancel', second.voucherNo, BOOK);
          await dropVoucher(page, '/api/stock/tag-cancel', first.voucherNo, BOOK);
        }
      },
    ),
    C(
      'u229.save-clears-to-next-voucher-and-opens-print-menu',
      'T12',
      'mutation',
      'U229, BtnSave_Click (TR_TAG_CAN.cs:5296-5306), BtnPrint_Click (:5386-5440): after a save the form clears to the next Vch No with an empty grid and the print choice opens; a second Save makes a second voucher',
      async (ctx) => {
        const first = await seedTag(ctx);
        const second = await seedTag(ctx);
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, first.tag);
        const response = await save(page, 'POST', { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const savedNo = String((await response.json()).voucherNo);
        const nextNo = String(Number(savedNo) + 1).padStart(5, '0');
        await waitForVoucherNo(page, nextNo);
        assert.equal(await page.getByLabel('TagNo line 1', { exact: true }).inputValue(), '');
        assert.equal(await page.getByTestId('tag-cancel-save').innerText(), 'Save');
        await page.getByRole('dialog', { name: 'Print Menu' }).waitFor();
        const saved = page
          .getByTestId('tag-cancel-status')
          .filter({ hasText: `Saved voucher ${savedNo}` });
        await saved.waitFor();
        await inView(saved);
        await page
          .getByRole('dialog', { name: 'Print Menu' })
          .getByRole('button', { name: 'Exit', exact: true })
          .click();
        // Exit puts the cursor on Vch No; typing before it lands there would be cut short by that focus move.
        await page.waitForFunction(() => document.activeElement?.id === 'tag-cancel-vch-no');
        await pickTag(page, 1, second.tag);
        const again = await save(page);
        assert.equal(again.status(), 201, await again.text());
        const secondNo = String((await again.json()).voucherNo);
        assert.equal(secondNo, nextNo);
        try {
          return {
            observation: `saved ${savedNo}, cleared to ${nextNo}, a second Save made ${secondNo}`,
            expected: 'two vouchers',
            database: {
              first: await cancelRows(ctx, savedNo),
              second: await cancelRows(ctx, secondNo),
            },
            downstream: {
              first: await stockOut(ctx, savedNo),
              second: await stockOut(ctx, secondNo),
            },
          };
        } finally {
          await dropVoucher(page, '/api/stock/tag-cancel', secondNo, BOOK);
          await dropVoucher(page, '/api/stock/tag-cancel', savedNo, BOOK);
        }
      },
    ),
    C(
      'u231.unknown-tag-opens-stocked-tag-help',
      'T04',
      'read-only',
      'U231, TR_TAG_CAN.cs:3866-3935: a typed tag with no stock opens the modal stocked-tag help (no message); a pick fills the line',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        const input = page.getByLabel('TagNo line 1', { exact: true });
        await input.fill('ZZZ999');
        await input.press('Enter');
        const help = page.getByRole('dialog', { name: /^TagNo.* help$/ });
        await help.waitFor();
        await page.waitForTimeout(500);
        assert.equal(
          await page.getByRole('dialog').count(),
          1,
          'one help, not two over each other',
        );
        assert.equal(await page.getByText('not available for issue').count(), 0, 'no message');
        await page.keyboard.type(t.tag);
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stock/tag-cancel/source'),
          page.keyboard.press('Enter'),
        ]);
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="ItCode line 1"]')?.value,
        );
        return {
          observation: 'ZZZ999 opened the stocked-tag help; the pick filled the line',
          expected: 'help, no message, line filled',
        };
      },
    ),
    C(
      'u231.duplicate-tag-box-is-seen',
      'T04',
      'read-only',
      'U231, TR_TAG_CAN.cs:3933: the box "Duplicate Tag No" (no tag number) is shown where it is seen at 1366x768',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, t.tag);
        const second = page.getByLabel('TagNo line 2', { exact: true });
        await second.fill(t.tag);
        await second.locator('xpath=..').getByText(t.tag, { exact: true }).first().waitFor();
        await second.press('Enter');
        const box = page.getByRole('alert').filter({ hasText: /^Duplicate Tag No$/ });
        await box.waitFor();
        await inView(box);
        await page.waitForTimeout(200);
        await waitFocusLabel(page, 'TagNo line 2'); // the cursor stays in the cell (:3933, U381)
        return {
          observation: 'Duplicate Tag No at the top, the cursor still in TagNo',
          expected: 'visible without scrolling',
        };
      },
    ),
    C(
      'u384.blank-tag-enter-opens-help',
      'T04',
      'read-only',
      'U384, TR_TAG_CAN.cs:3866-3935: Enter on a blank TagNo opens the stocked-tag help; Esc leaves the cursor in the cell and a pick fills the line. U385: the picture beside the stones has no buttons (:5545-5634)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        const box = page.getByLabel('TagNo line 1', { exact: true });
        const help = page.getByRole('dialog', { name: /^TagNo/ });
        await box.focus();
        await box.press('Enter');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        await waitFocusLabel(page, 'TagNo line 1');
        await box.press('Enter');
        await help.waitFor();
        await page.keyboard.type(t.tag);
        await page.keyboard.press('Enter');
        await waitFocusLabel(page, 'TagNo line 2');
        assert.equal(await box.inputValue(), t.tag);
        await page.getByTestId('tag-cancel-image').waitFor();
        assert.equal(await page.getByTestId('tag-cancel-image').getByRole('button').count(), 0);
        return {
          observation: `the help opened on a blank TagNo; ${t.tag} filled line 1`,
          expected: 'help, then the line; a picture without buttons',
        };
      },
    ),
    C(
      'u233.no-developer-wording',
      'T01',
      'read-only',
      'U233: the page shows the title and the form only (C4-tc2-open-desk.png)',
      async (ctx) => {
        const page = await open(ctx);
        const text = await page.locator('main').innerText();
        for (const phrase of DEV_WORDING) assert.ok(!text.includes(phrase), `no "${phrase}"`);
        return { observation: 'no developer wording', expected: 'title and form only' };
      },
    ),
    C(
      'u266.typed-tag-moves-to-next-row',
      'T17',
      'mutation',
      'U266, TEXT_ENTRY_KeyDown col 1 (TR_TAG_CAN.cs:3958-4050): a tag typed into TagNo and left with Enter fills the row and, on the last row, adds a row and puts the cursor in its TagNo (mSG.Col = 1); the save writes the tag out (ITM_SIGN -, :5144). At 1366x768.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.getByLabel('TagNo line 1', { exact: true }).focus();
        await page.keyboard.type(t.tag);
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stock/tag-cancel/source'),
          page.keyboard.press('Enter'),
        ]);
        await waitFocusLabel(page, 'TagNo line 2');
        assert.equal(
          await page.getByLabel('ItCode line 1', { exact: true }).inputValue(),
          ITEMS.gold.code,
        );
        await ctx.shot(page, 'after-tag');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === '/api/stock/tag-cancel',
          ),
          page.getByTestId('tag-cancel-save').click(),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const rows = await ctx.rows(
          `SELECT "TAG_NO" tag FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          BOOK,
          voucherNo,
        );
        assert.deepEqual(
          rows.map((r) => r.tag),
          [t.tag],
        );
        return {
          observation: `${t.tag} typed and Enter: row filled, cursor in TagNo line 2; saved ${voucherNo}`,
          expected: "the row filled and the cursor on the next row's TagNo",
          database: { rows },
          downstream: { focus: 'TagNo line 2' },
        };
      },
    ),
    ...tagCancelRaceCases({ C, open, create, reopen, seedTag, pickTag }),
    hiddenColumnCase(C, {
      ...{ grid: 'TAG_CAN_DETL', table: 'BAR_CAN_DETL', book: BOOK },
      source: 'TR_TAG_CAN.cs:2710-2728',
      enter: async (page, ctx) => {
        const { tag } = await seedTag(ctx);
        await openScreen(page);
        await pickTag(page, 1, tag);
      },
      open: async (page, voucherNo) => {
        await openScreen(page);
        await reopen(page, voucherNo);
      },
      save,
      again: () => 'PUT',
      number: (body) => String(body.voucherNo),
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12' },
    }),
  ],
};
