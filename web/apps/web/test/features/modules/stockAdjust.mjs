import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { stoneNameHeading } from './gridRows.mjs';
import { stockAdjustC5Cases } from './tagScreensC5.mjs';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, ITEMS, USERS } from '../fixtures/catalogue.mjs';
import { runTemplateBackfill } from '../fixtures/templateBackfill.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import { openVoucherHelp } from './voucherBox.mjs';

/**
 * Feature: Other → Stock Adjust (desktop TR_TAG_CAN on a STOCK ADJUST book, web /txn/stock-adjust). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Desktop authority for the expected values:
 * - MDI_FORM.cs:8616-8627 opens TR_TAG_CAN after CurBookHelp('STOCK ADJUST'); the provisioned book is the desktop's
 *   STADJ out book (MS_UPDATE.cs:24207, :25049).
 * - MSG_CLEAR (TR_TAG_CAN.cs:2514-2566): the Tag Cancel grid without LbrRate, LbrAmt and OthAmt, with Sign after Size, and
 *   TagLot / ItmLot only with Purchase LOT / Item With LOT Stock.
 * - Enter on a blank TagNo moves on (:3866), so a line can be a loose item; Enter on Sign needs + or - ("Please Insert
 *   Item Sign + or - then Try", :4259-4263); a new row starts with the row above's sign (CommPassAdd :2835-2838).
 * - Save writes the register with the line's sign (:5138-5145); Tag_Can_Stk posts MAIN_STOCK TR_TYPE 'I' for + and 'O'
 *   for - (Ac_Stock.cs:53); StkAdj_Lot posts LOT_DETL for a line with a TagLot (Ac_Stock.cs:642-646); DM_DATA is Tag
 *   Cancel's only (Ac_Stock.cs:824-828).
 * - Delete asks "Are You Sure To Delete This Voucher now?" (:5330-5360); Print prints TagCanBill (:5386-5440).
 * Each case seeds its own live tag (BAR_DETL + MAIN_STOCK '+', as a tag opening would) so cases never share one.
 */
const BOOK = 'SAJ';
const TENANT = 'feature-e2e';
const API = '/api/stock/stock-adjust';
const SIGN_REQUIRED = 'Please Insert Item Sign + or - then Try';
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `stock-adjust.${id}`,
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
const startYear = fiscalYearStart();
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-07-12`;
let seq = 0;

/** A live gold tag of the fixture item, in stock at location 01 for the current year. */
async function seedTag(ctx, { gross = 10.5, net = 10, touch = 91.6 } = {}) {
  seq += 1;
  const tag = `SAE${String(seq).padStart(5, '0')}`;
  const srno = 900200000000 + seq;
  const fine = Math.round(net * touch * 10) / 1000;
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE",
       "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
       "TBL_CODE","IT_TYPE","EMP_ISU")
     VALUES ($1::text,'01','01',$2::text,'TOP','09002',$3::float8,$3::float8,$4::date,'TAG OPENING','I',$5::text,$6::numeric,
             $7::text,1,$8::float8,$9::float8,$10::float8,$11::float8,'001','G','N')`,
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
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
       "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
     VALUES ($1::text,'01','01',$2::text,'TOP','09002',$3::float8,1,$4::date,$5::text,$6::text,$7::numeric,'P','+',1,1,
             $8::float8,$9::float8)`,
    TENANT,
    YEAR,
    seq,
    DAY,
    ITEMS.gold.code,
    tag,
    srno,
    gross,
    net,
  );
  return { tag, srno, gross, net };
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
/** The signed loose net weight of an item, every book. */
const looseNet = async (ctx, itCode) =>
  Number(
    (
      await ctx.rows(
        `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_NWT" ELSE -"ITM_NWT" END),0)::text wt
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2 AND "TAG_NO"='N'`,
        itCode,
      )
    )[0]?.wt ?? 0,
  );
const adjRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"TAG_NO" tag,"IT_CODE" it,"ITM_SIGN" sign,coalesce("ITM_GWT",0)::float gwt,
            coalesce("ITM_NWT",0)::float nwt,coalesce("ITM_FINE",0)::float fine,coalesce("LOT_NO",'') lot
       FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const adjStock = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"TAG_NO" tag,"IT_CODE" it,"TR_TYPE" tr,"ITM_SIGN" sign,"VCH_TYPE" vt,"BOOK_NAME" bn,
            coalesce("ITM_NWT",0)::float nwt
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const vouchers = (ctx) =>
  ctx
    .rows(`SELECT count(*)::int n FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`)
    .then(([r]) => r.n);
const focusedLabel = (page) =>
  page.evaluate(
    () =>
      document.activeElement?.getAttribute('aria-label') ||
      document.activeElement?.textContent?.trim() ||
      '',
  );
const waitFocus = (page, label) =>
  page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    label,
  );
const cell = (page, label, line) => page.getByLabel(`${label} line ${line}`, { exact: true });
const alert = (page, text) => page.getByRole('alert').filter({ hasText: text }).waitFor();
/**
 * B251: Enter in the blank Counter of a tag-less line with an item opens the location's counter help, as the running Lite
 * desktop does (final QA Q4-05, Q-stockadj-5-desk.png); Enter takes the first counter by name, the cursor stays in
 * Counter, and the next Enter moves on to Design. Returns the code picked.
 */
async function counterFromHelp(page, line) {
  await waitFocus(page, `Counter line ${line}`);
  assert.equal(await cell(page, 'Counter', line).inputValue(), '', 'the counter starts blank');
  await page.keyboard.press('Enter');
  const help = page.getByRole('dialog', { name: 'Counter help' });
  await help.waitFor();
  await page.keyboard.press('Enter');
  await help.waitFor({ state: 'detached' });
  await waitFocus(page, `Counter line ${line}`);
  const code = await cell(page, 'Counter', line).inputValue();
  assert.ok(code, 'the help filled the counter');
  await page.keyboard.press('Enter');
  await waitFocus(page, `Design line ${line}`);
  return code;
}

async function open(ctx, user) {
  const session = await ctx.session(user);
  const { page } = session;
  await page.goto('/txn/stock-adjust');
  await page.getByRole('heading', { name: 'Stock Adjust', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned STOCK ADJUST book is selected');
  // The book's voucher list (with the company column setup) answers once; the grid is final after it.
  const vchNo = page.getByLabel('Vch No', { exact: true });
  for (let i = 0; i < 100 && !(await vchNo.inputValue()); i++) await page.waitForTimeout(100);
  assert.ok(await vchNo.inputValue(), 'the next voucher number is shown');
  return { page, requests: session.requests };
}

async function pickTag(page, line, tag) {
  const input = cell(page, 'TagNo', line);
  await input.fill(tag);
  await input.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `${API}/source`),
    input.press('Enter'),
  ]);
  await page.waitForFunction(
    (n) => document.querySelector(`input[aria-label="ItCode line ${n}"]`)?.value,
    line,
  );
}

/** A loose line: Enter on the blank TagNo moves to ItCode (:3866), the item comes from its help, then the weights. */
async function looseLine(page, line, { gross, less = 0, touch = 0, sign }) {
  const tagBox = cell(page, 'TagNo', line);
  await tagBox.focus();
  await tagBox.press('Enter');
  await waitFocus(page, `ItCode line ${line}`);
  const item = cell(page, 'ItCode', line);
  await item.fill(ITEMS.gold.code);
  await item.locator('xpath=..').getByText(ITEMS.gold.code, { exact: true }).first().waitFor();
  await item.press('Enter');
  // The pick moves on to Counter (advanceOnPick), as the desktop's item help does.
  await waitFocus(page, `Counter line ${line}`);
  assert.equal(await item.inputValue(), ITEMS.gold.code);
  if (sign !== undefined) await cell(page, 'Sign', line).fill(sign);
  await cell(page, 'GrWt', line).fill(String(gross));
  await cell(page, 'GrWt', line).press('Enter');
  if (less) {
    await cell(page, 'LsWt', line).fill(String(less));
    await cell(page, 'LsWt', line).press('Enter');
  }
  if (touch) {
    await cell(page, 'Touch', line).fill(String(touch));
    await cell(page, 'Touch', line).press('Enter');
  }
}

async function save(page, method = 'POST', { keepMenu } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === method &&
        /^\/api\/stock\/stock-adjust(\/\d+)?$/.test(new URL(r.url()).pathname),
    ),
    page.getByTestId('stock-adjust-save').click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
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
    .locator(`[data-testid="stock-adjust-voucher-list"] tr[data-code="${voucherNo}"]`)
    .waitFor();
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `${API}/${voucherNo}`),
    (async () => {
      await page.keyboard.type(voucherNo);
      await page.keyboard.press('Enter');
    })(),
  ]);
  await page
    .getByTestId('stock-adjust-status')
    .filter({ hasText: `Loaded voucher ${voucherNo}` })
    .waitFor();
}

/** A voucher with a + loose line of 10 g net and a - line of a fresh tag. */
async function createMixed(ctx, user, options) {
  const t = await seedTag(ctx, { gross: 9.5, net: 9 });
  const { page } = await open(ctx, user);
  await looseLine(page, 1, { gross: 10.5, less: 0.5, touch: 91.6, sign: '+' });
  await pickTag(page, 2, t.tag);
  await cell(page, 'Sign', 2).fill('-');
  const response = await save(page, 'POST', options);
  assert.equal(response.status(), 201, await response.text());
  const { voucherNo } = await response.json();
  return { page, t, voucherNo: String(voucherNo), response };
}

/** The screen's own steps, for changedStock.mjs (E9). */
export const stockAdjustSetup = Object.freeze({ open, looseLine, reopen });

export const stockAdjust = {
  feature: 'stock-adjust',
  title: 'Other → Stock Adjust (TR_TAG_CAN, STOCK ADJUST)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/TagCancelForm.tsx',
    'web/apps/web/components/HelpDialog.tsx',
    'web/apps/web/lib/msHelp.ts',
    'web/apps/web/lib/tagCancelVoucher.ts',
    'web/apps/api/src/modules/stock/tagCancel.ts',
    'web/apps/api/src/modules/stock/tagCancelRows.ts',
    'web/apps/api/src/modules/stock/stockAdjustLots.ts',
    'web/apps/api/src/modules/vouchers/numbering.ts',
    'web/packages/db/prisma/migrations/20261102120000_stock_adjust_legacy_numbering/migration.sql',
    'web/packages/db/prisma/migrations/20261220120000_col_mast_backfill/migration.sql',
    'web/apps/api/src/modules/ops/desktopColumnSetup.ts',
    'web/apps/web/test/features/fixtures/templateBackfill.mjs',
    'web/apps/web/test/features/modules/stockAdjust.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    companySettings:
      'catalogue defaults; T15 covers Purchase LOT and legacy-number isolation, restoring both fixtures',
  },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Stock Adjust' },
      ...{
        open: openByHeading('/txn/stock-adjust', 'Stock Adjust'),
        grant: ['Other', 'Stock Adjust'],
      },
    }),
    ...stockAdjustC5Cases({ C, open, pickTag, seedTag, save, balance }),
    C(
      'entry.one-action-bar-with-typed-date',
      'T01',
      'read-only',
      'TR_TAG_CAN.cs (the voucher bar: &Save &Cancel &Delete E&xit), WP-S4A U04, U08: one Save in the shared bar with Alt mnemonics, and the Vch Date is the typed dd/MM/yyyy box',
      async (ctx) => {
        const { page } = await open(ctx);
        const keys = await page
          .locator('.voucher-actions [data-mnemonic]')
          .evaluateAll((els) => els.map((e) => e.getAttribute('data-mnemonic')));
        assert.deepEqual(
          ['save', 'cancel', 'delete', 'exit'].filter((k) => keys.includes(k)),
          ['save', 'cancel', 'delete', 'exit'],
        );
        assert.equal(await page.getByRole('button', { name: /^Save/ }).count(), 1);
        assert.equal(await page.locator('main input[type=date]').count(), 0);
        return { observation: keys.join(','), expected: 'save,cancel,delete,exit' };
      },
    ),
    C(
      'entry.first-focus-vch-no',
      'T17',
      'read-only',
      'U249: Stock Adjust opens with the cursor in Vch No (TR_TAG_CAN.cs:4649, :4735 tVchNo)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/stock-adjust');
        await page.waitForFunction(
          () => document.activeElement?.id === 'stock-adjust-vch-no',
          null,
          {
            timeout: 8000,
          },
        );
        const box = await page.evaluate(() => ({
          readOnly: document.activeElement.readOnly,
          selected: document.activeElement.selectionEnd - document.activeElement.selectionStart,
          length: document.activeElement.value.length,
        }));
        assert.equal(box.selected, box.length, 'the box text is selected');
        return {
          observation: 'Stock Adjust opened in Vch No',
          expected: 'stock-adjust-vch-no focused and selected',
        };
      },
    ),
    C(
      'entry.stock-adjust-book-and-grid',
      'T01',
      'read-only',
      "MDI_FORM.cs:8616-8627 opens only CurBookHelp('STOCK ADJUST'); MSG_CLEAR (:2514-2566) the grid without LbrRate, LbrAmt and OthAmt, with Sign after Size, no lot columns while the lot settings are off",
      async (ctx) => {
        const { page } = await open(ctx);
        const books = await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .locator('option')
          .evaluateAll((o) => o.map((x) => x.getAttribute('value')).filter(Boolean));
        assert.deepEqual(books, [BOOK]);
        const headers = (
          await page.getByTestId('stock-adjust-grid').locator('thead th').allInnerTexts()
        )
          .map((t) => t.trim())
          .filter(Boolean);
        for (const h of [
          'TagNo',
          'ItCode',
          'Size',
          'Sign',
          'BagWt',
          'GrWt',
          'NetWt',
          'Mrp',
          'KrCode',
        ])
          assert.ok(headers.includes(h), `grid shows ${h}: ${headers}`);
        for (const h of ['LbrRate', 'LbrAmt', 'OthAmt', 'TagLot', 'ItmLot', 'TrfrItm'])
          assert.ok(!headers.includes(h), `grid hides ${h}`);
        assert.equal(headers.indexOf('Sign'), headers.indexOf('Size') + 1, 'Sign follows Size');
        assert.equal(await page.getByTestId('stock-adjust-save').isDisabled(), true);
        // C10: the desktop's stone grid has no buttons; Enter adds a row and Ctrl+D removes one (TR_TAG_CAN.cs:2014).
        await page.locator('.desk-subgrid').first().waitFor();
        assert.equal(await page.locator('.desk-subgrid button').count(), 0);
        await stoneNameHeading(page);
        await ctx.shot(page, 'entry');
        return {
          observation: `book ${books}; columns ${headers.join(' ')}`,
          expected: { books, headers },
        };
      },
    ),
    C(
      'branch.plus-tag-adds-stock',
      'T02',
      'mutation',
      "Ac_Stock.cs:53: a + line posts TR_TYPE 'I'; the tag stays an instance in stock, so its balance rises and its delete gives nothing back",
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await pickTag(page, 1, t.tag);
        await cell(page, 'Sign', 1).fill('+');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const stock = await adjStock(ctx, voucherNo);
        assert.deepEqual(
          stock.map((r) => [r.tag, r.tr, r.sign, r.vt, r.bn]),
          [[t.tag, 'I', '+', 'STADJ', 'STOCK ADJUST']],
        );
        assert.equal(await balance(ctx, t.tag), 2);
        await reopen(page, voucherNo);
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `${API}/${voucherNo}`,
          ),
          page.getByTestId('stock-adjust-delete').click(),
        ]);
        assert.equal(await balance(ctx, t.tag), 1);
        return {
          observation: `${t.tag} + made its balance 2; the delete brought it back to 1`,
          expected: 'I/+ STADJ row, balance 2 then 1',
          database: { stock },
          downstream: { balance: 1 },
        };
      },
    ),
    C(
      'formula.loose-net-and-fine',
      'T03',
      'mutation',
      'CommPassTotal (tagCancelRecompute): NetWt = GrWt - LsWt, Fine = NetWt x (Touch + West%) / 100; the register keeps what the grid shows',
      async (ctx) => {
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 10.5, less: 0.5, touch: 91.6, sign: '+' });
        assert.equal(await cell(page, 'NetWt', 1).inputValue(), '10.000');
        assert.equal(await cell(page, 'Fine', 1).inputValue(), '9.160');
        const before = await looseNet(ctx, ITEMS.gold.code);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const lines = await adjRows(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => [l.it, l.tag, l.sign, l.gwt, l.nwt, l.fine]),
          [[ITEMS.gold.code, 'N', '+', 10.5, 10, 9.16]],
        );
        const after = await looseNet(ctx, ITEMS.gold.code);
        assert.equal(Math.round((after - before) * 1000) / 1000, 10);
        return {
          observation: 'NetWt 10.000 and Fine 9.160 shown and stored; loose stock +10',
          expected: { net: 10, fine: 9.16 },
          database: { lines },
          downstream: { looseDelta: 10 },
        };
      },
    ),
    C(
      'lookup.tag-and-item-helps',
      'T04',
      'read-only',
      'TR_TAG_CAN.cs:3866-3960: the tag help lists live tags; a blank TagNo moves to ItCode, whose help lists the items',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const tagBox = cell(page, 'TagNo', 1);
        await tagBox.fill(t.tag.slice(0, 6));
        await tagBox.locator('xpath=..').getByText(t.tag, { exact: true }).first().waitFor();
        await tagBox.fill('');
        await tagBox.press('Enter');
        await waitFocus(page, 'ItCode line 1');
        const item = cell(page, 'ItCode', 1);
        await item.fill(ITEMS.gold.code.slice(0, 3).toLowerCase());
        await item
          .locator('xpath=..')
          .getByText(ITEMS.gold.code, { exact: true })
          .first()
          .waitFor();
        return {
          observation: `the tag help listed ${t.tag}; Enter on the blank tag went to ItCode; the item help listed ${ITEMS.gold.code}`,
          expected: 'both helps, and the blank-tag move',
        };
      },
    ),
    C(
      'children.lines-copy-the-sign',
      'T05',
      'mutation',
      "CommPassAdd (TR_TAG_CAN.cs:2835-2838): a new Stock Adjust row starts with the row above's sign; each line keeps its own",
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 2, sign: '-' });
        await pickTag(page, 2, t.tag);
        assert.equal(await cell(page, 'Sign', 2).inputValue(), '-', 'line 2 took the sign above');
        await looseLine(page, 3, { gross: 1.25 });
        assert.equal(await cell(page, 'Sign', 3).inputValue(), '-', 'line 3 took the sign above');
        await cell(page, 'Sign', 3).fill('+');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const lines = await adjRows(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => [l.sr, l.tag, l.sign]),
          [
            [1, 'N', '-'],
            [2, t.tag, '-'],
            [3, 'N', '+'],
          ],
        );
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: 'three lines saved with - - +',
          expected: 'the copied signs and the changed one',
          database: { lines },
          downstream: { tagBalance: 0 },
        };
      },
    ),
    C(
      'required.sign-refusals',
      'T06',
      'refusal',
      'TEXT_ENTRY_KeyDown col 8 (TR_TAG_CAN.cs:4259-4263): Enter on a Sign that is not + or - says "Please Insert Item Sign + or - then Try" and keeps the cursor; a save with another letter in it is refused; nothing written',
      async (ctx) => {
        const before = await vouchers(ctx);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 3 });
        const sign = cell(page, 'Sign', 1);
        await sign.fill('');
        await sign.press('Enter');
        await alert(page, SIGN_REQUIRED);
        assert.equal(await focusedLabel(page), 'Sign line 1');
        await sign.fill('x');
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        assert.equal((await response.json()).message, SIGN_REQUIRED);
        await alert(page, SIGN_REQUIRED);
        assert.equal(await vouchers(ctx), before);
        return {
          observation: 'the Enter refusal kept the cursor; the save with x was refused',
          expected: SIGN_REQUIRED,
          database: { vouchers: before },
        };
      },
    ),
    C(
      'create.blank-sign-goes-out',
      'T07',
      'mutation',
      'TR_TAG_CAN.cs:5138-5141 writes the Sign cell as it is, and Tag_Can_Stk (Ac_Stock.cs:53) counts every sign but + as going out: a line whose Sign was passed with the mouse is saved blank and leaves stock (STA-015)',
      async (ctx) => {
        const before = await looseNet(ctx, ITEMS.gold.code);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 3 });
        await cell(page, 'Sign', 1).fill('');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const lines = await adjRows(ctx, voucherNo);
        const stock = await adjStock(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => [l.it, l.sign, l.nwt]),
          [[ITEMS.gold.code, '', 3]],
        );
        assert.deepEqual(
          stock.map((r) => [r.tr, r.sign, r.nwt]),
          [['O', '', 3]],
        );
        const after = await looseNet(ctx, ITEMS.gold.code);
        assert.equal(Math.round((after - before) * 1000) / 1000, -3);
        return {
          observation: `voucher ${voucherNo}: 3 g with a blank Sign left stock`,
          expected: 'ITM_SIGN blank, TR_TYPE O',
          database: { lines, stock },
          downstream: { looseDelta: -3 },
        };
      },
    ),
    C(
      'create.signed-register-and-stock',
      'T07',
      'mutation',
      'TR_TAG_CAN.cs:5103-5160 and Tag_Can_Stk (Ac_Stock.cs:53): the register keeps each sign; MAIN_STOCK gets I/+ and O/- rows under STADJ / STOCK ADJUST; no DM_DATA or LOT_DETL',
      async (ctx) => {
        const before = await looseNet(ctx, ITEMS.gold.code);
        const { voucherNo, t } = await createMixed(ctx);
        const lines = await adjRows(ctx, voucherNo);
        const stock = await adjStock(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => [l.sr, l.tag, l.it, l.sign, l.nwt]),
          [
            [1, 'N', ITEMS.gold.code, '+', 10],
            [2, t.tag, ITEMS.gold.code, '-', 9],
          ],
        );
        assert.deepEqual(
          stock.map((r) => [r.sr, r.tag, r.tr, r.sign, r.vt, r.bn, r.nwt]),
          [
            [1, 'N', 'I', '+', 'STADJ', 'STOCK ADJUST', 10],
            [2, t.tag, 'O', '-', 'STADJ', 'STOCK ADJUST', 9],
          ],
        );
        const [extra] = await ctx.rows(
          `SELECT (SELECT count(*)::int FROM "DM_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) dm,
                  (SELECT count(*)::int FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) lot`,
          voucherNo,
        );
        assert.deepEqual(extra, { dm: 0, lot: 0 });
        assert.equal(await balance(ctx, t.tag), 0);
        const after = await looseNet(ctx, ITEMS.gold.code);
        assert.equal(Math.round((after - before) * 1000) / 1000, 10);
        return {
          observation: `voucher ${voucherNo}: +10 g loose and ${t.tag} out`,
          expected: 'signed register, I and O stock rows, no DM_DATA or LOT_DETL',
          database: { lines, stock, extra },
          downstream: { tagBalance: 0, looseDelta: 10 },
        };
      },
    ),
    C(
      'reopen.voucher-number-enter',
      'T08',
      'mutation',
      'TR_TAG_CAN.cs:4702-4880: Enter in Vch No reopens the saved lines with their signs and weights',
      async (ctx) => {
        const { page, voucherNo, t } = await createMixed(ctx);
        await page.getByTestId('stock-adjust-new').click();
        await reopen(page, voucherNo);
        const shown = [];
        for (const line of [1, 2])
          shown.push([
            await cell(page, 'TagNo', line).inputValue(),
            await cell(page, 'Sign', line).inputValue(),
            await cell(page, 'NetWt', line).inputValue(),
          ]);
        assert.deepEqual(shown, [
          ['', '+', '10.000'],
          [t.tag, '-', '9.000'],
        ]);
        return {
          observation: `reopened ${voucherNo}: ${JSON.stringify(shown)}`,
          expected: 'the saved lines',
          database: { lines: await adjRows(ctx, voucherNo) },
          downstream: { loaded: voucherNo },
        };
      },
    ),
    C(
      'reopen.vch-no-box-is-read-only',
      'T08',
      'read-only',
      'U228, TR_TAG_CAN.cs:1509, :4676: Vch No is read-only; the next-number read (CLEAR_DATA) fills it when it answers (the Stock Adjust screen shares the Tag Cancel form)',
      async (ctx) => {
        const { page } = await ctx.session();
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        let held;
        const heldSeen = new Promise((resolve) => (held = resolve));
        const listing = (url) => url.pathname === '/api/stock/stock-adjust';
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
          await page.goto('/txn/stock-adjust');
          await page.getByRole('heading', { name: 'Stock Adjust', exact: true }).waitFor();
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
      'edit.flip-a-sign',
      'T09',
      'mutation',
      "Save on a loaded voucher rewrites its lines and stock rows: a + line changed to - posts 'O' instead of 'I'",
      async (ctx) => {
        const before = await looseNet(ctx, ITEMS.gold.code);
        const { page, voucherNo, t } = await createMixed(ctx);
        await reopen(page, voucherNo);
        await cell(page, 'Sign', 1).fill('-');
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const stock = await adjStock(ctx, voucherNo);
        assert.deepEqual(
          stock.map((r) => [r.sr, r.tr, r.sign]),
          [
            [1, 'O', '-'],
            [2, 'O', '-'],
          ],
        );
        const after = await looseNet(ctx, ITEMS.gold.code);
        assert.equal(Math.round((after - before) * 1000) / 1000, -10);
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: `voucher ${voucherNo}: the loose line now takes 10 g out`,
          expected: 'O/- rows; loose stock -10',
          database: { stock },
          downstream: { looseDelta: -10, tagBalance: 0 },
        };
      },
    ),
    C(
      'delete.question-and-reversal',
      'T10',
      'mutation',
      'TR_TAG_CAN.cs:5330-5360: "Are You Sure To Delete This Voucher now?", then the register, stock rows and lots go; the tag is back in stock',
      async (ctx) => {
        const before = await looseNet(ctx, ITEMS.gold.code);
        const { page, voucherNo, t } = await createMixed(ctx);
        await reopen(page, voucherNo);
        const asked = [];
        page.removeAllListeners('dialog');
        page.on('dialog', (d) => {
          asked.push(d.message());
          void d.accept();
        });
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `${API}/${voucherNo}`,
          ),
          page.getByTestId('stock-adjust-delete').click(),
        ]);
        assert.deepEqual(asked, ['Are You Sure To Delete This Voucher now?']);
        assert.deepEqual(await adjRows(ctx, voucherNo), []);
        assert.deepEqual(await adjStock(ctx, voucherNo), []);
        assert.equal(await balance(ctx, t.tag), 1);
        assert.equal(
          Math.round(((await looseNet(ctx, ITEMS.gold.code)) - before) * 1000) / 1000,
          0,
        );
        return {
          observation: `deleted ${voucherNo} after the question; ${t.tag} back in stock`,
          expected: 'no rows left, balance 1, loose stock as before',
          database: { lines: [], stock: [] },
          downstream: { tagBalance: 1 },
        };
      },
    ),
    C(
      'reopen.help-keeps-typed-number-over-new-list',
      'T08',
      'mutation',
      'B395: MS_HELP is modal over one fixed list (BtnF1_Click, TR_TAG_CAN.cs:5475-5504), so nothing typed in it is lost; on the web the list read again under the open help (here after a Delete, :5330-5360) keeps the typed number, and Enter opens that voucher, not the last one',
      async (ctx) => {
        const { page, voucherNo: typed } = await createMixed(ctx);
        // Two more vouchers: after the Delete of the newest one the other is the last row, the one a reset would take.
        const more = [];
        for (let i = 0; i < 2; i++) {
          // The Print Menu's Exit puts the cursor back in Vch No; typing starts once it is there.
          await page.waitForFunction(() => document.activeElement?.id === 'stock-adjust-vch-no');
          await looseLine(page, 1, { gross: 10.5, less: 0.5, touch: 91.6, sign: '+' });
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          more.push(String((await response.json()).voucherNo));
        }
        const [last, gone] = more;
        await reopen(page, gone);
        page.removeAllListeners('dialog');
        page.on('dialog', (d) => void d.accept());
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        let held;
        const heldSeen = new Promise((resolve) => (held = resolve));
        const listing = (url) => url.pathname === API;
        await page.route(
          (url) => listing(url),
          async (route) => {
            if (route.request().method() !== 'GET') return route.continue();
            held();
            await gate;
            return route.continue();
          },
        );
        const help = page.getByRole('dialog', { name: 'Voucher help' });
        const list = page.getByTestId('stock-adjust-voucher-list');
        const status = page.getByTestId('stock-adjust-status');
        let seen;
        try {
          await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'DELETE' && new URL(r.url()).pathname === `${API}/${gone}`,
            ),
            page.getByTestId('stock-adjust-delete').click(),
          ]);
          // The list read after the Delete is held: the help opens over the list it had, the deleted voucher in it.
          await heldSeen;
          await openVoucherHelp(page);
          await list.locator(`tr[data-code="${gone}"]`).waitFor();
          await page.keyboard.type(typed);
          await list.locator(`tr[aria-selected="true"][data-code="${typed}"]`).waitFor();
          const answered = page.waitForResponse(
            (r) => listing(new URL(r.url())) && r.request().method() === 'GET',
          );
          release();
          await answered;
          // The screen names the Delete once the new list is in (remove: refreshListing, then the status).
          await status.filter({ hasText: `Delete Success. Voucher ${gone}` }).waitFor();
          seen = {
            text: await help.getByLabel('Help search').inputValue(),
            current: await list.locator('tr[aria-selected="true"]').getAttribute('data-code'),
          };
          assert.deepEqual(seen, { text: typed, current: typed }, 'the typed number stays');
          await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname === `${API}/${typed}`),
            page.keyboard.press('Enter'),
          ]);
        } finally {
          release();
          await page.unroute((url) => listing(url));
        }
        await help.waitFor({ state: 'detached' });
        await status.filter({ hasText: `Loaded voucher ${typed}` }).waitFor();
        await waitForVoucherNo(page, typed);
        const lines = await adjRows(ctx, typed);
        assert.equal(lines.length, 2, 'the opened voucher has its two lines');
        assert.deepEqual(await adjRows(ctx, gone), []);
        return {
          observation: `typed ${typed} in the voucher help while the list after deleting ${gone} was held; after it answered the help still read ${seen.text} with ${seen.current} current, and Enter opened ${typed} (not the last voucher ${last})`,
          expected: { text: typed, current: typed, opened: typed },
          database: { typedLines: lines.length, goneLines: 0 },
          downstream: { opened: typed, notOpened: last },
        };
      },
    ),
    C(
      'rights.no-stock-adjust-right',
      'T11',
      'refusal',
      "MS rights: a user without the Stock Adjust form right cannot list, save or print, and another tenant's voucher stays untouched",
      async (ctx) => {
        const { voucherNo } = await createMixed(ctx);
        const sentinelBefore = await ctx.owner.$queryRawUnsafe(
          `SELECT count(*)::int n FROM "BAR_CAN_DATA" WHERE tenant_id=$1`,
          SECOND_TENANT,
        );
        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.goto('/txn/sales');
        const statuses = await clerk.page.evaluate(
          async ({ api, vch, book }) => {
            const list = await fetch(`${api}?coBook=${book}`, { credentials: 'include' });
            const create = await fetch(api, {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                coBook: book,
                lines: [{ itCode: 'X', itmSign: '+', grossWt: 1 }],
              }),
            });
            const print = await fetch(`${api}/${vch}/print?coBook=${book}&format=html`, {
              credentials: 'include',
            });
            return [list.status, create.status, print.status];
          },
          { api: API, vch: voucherNo, book: BOOK },
        );
        assert.deepEqual(statuses, [403, 403, 403]);
        const sentinelAfter = await ctx.owner.$queryRawUnsafe(
          `SELECT count(*)::int n FROM "BAR_CAN_DATA" WHERE tenant_id=$1`,
          SECOND_TENANT,
        );
        assert.deepEqual(sentinelAfter, sentinelBefore);
        return {
          observation: `clerk: list ${statuses[0]}, save ${statuses[1]}, print ${statuses[2]}`,
          expected: '403 for each, nothing written',
          database: { sentinel: sentinelAfter },
        };
      },
    ),
    C(
      'concurrency.two-operators-one-tag',
      'T12',
      'mutation',
      "Two operators adjusting the same tag out at once: the tag lock lets one voucher take it, the other is refused (the desktop's two saves would both post an O row)",
      async (ctx) => {
        const t = await seedTag(ctx);
        const a = (await open(ctx)).page;
        const b = (await open(ctx, as(USERS.admin.user, `${USERS.admin.user}#2`))).page;
        for (const page of [a, b]) {
          await pickTag(page, 1, t.tag);
          await cell(page, 'Sign', 1).fill('-');
        }
        const before = await vouchers(ctx);
        const [first, second] = await Promise.all([save(a), save(b)]);
        const statuses = [first.status(), second.status()].sort();
        assert.equal(statuses[0], 201);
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
      'concurrency.stale-change-and-delete',
      'T12',
      'refusal',
      'docs/handbook/web/web-conditions.md, two users: a voucher another user changed after it was opened here is neither overwritten nor deleted, its stock stays and the message says why',
      async (ctx) => {
        const { page, voucherNo } = await createMixed(ctx);
        await reopen(page, voucherNo);
        const other = (await open(ctx, as(USERS.admin.user, `${USERS.admin.user}#2`))).page;
        await reopen(other, voucherNo);
        await cell(other, 'GrWt', 1).fill('12.5');
        await cell(other, 'GrWt', 1).press('Enter');
        const changed = await save(other, 'PUT');
        assert.equal(changed.status(), 200, await changed.text());
        const before = {
          rows: await adjRows(ctx, voucherNo),
          stock: await adjStock(ctx, voucherNo),
        };
        await cell(page, 'GrWt', 1).fill('20.5');
        await cell(page, 'GrWt', 1).press('Enter');
        const late = await save(page, 'PUT');
        assert.equal(late.status(), 409, await late.text());
        await page
          .getByText(/changed by someone else after you opened it/)
          .first()
          .waitFor();
        const [gone] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `${API}/${voucherNo}`,
          ),
          page.getByTestId('stock-adjust-delete').click(),
        ]);
        assert.equal(gone.status(), 409, await gone.text());
        const after = {
          rows: await adjRows(ctx, voucherNo),
          stock: await adjStock(ctx, voucherNo),
        };
        assert.deepEqual(after, before);
        return {
          observation: `the late change and the late delete of ${voucherNo} answered 409; its stock stays`,
          expected: { change: 409, delete: 409 },
          database: after,
        };
      },
    ),
    C(
      'concurrency.tag-adjust-stale-delete',
      'T12',
      'refusal',
      'N51 (D17): a Tag Adjust voucher (TR_TAG_CAN, TAG ADJ book) deleted with the version its load returned after another request changed it is refused 409 voucher-version-conflict with the conflict message, and the changed voucher stays',
      async (ctx) => {
        const t = await seedTag(ctx);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
             "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
           VALUES ($1,'01','01','TAD','Tag Adjust','TADJ','TAG ADJ','T','Y','BAR_CAN_DATA')
           ON CONFLICT DO NOTHING`,
          TENANT,
        );
        try {
          const { page } = await open(ctx);
          await page.goto('/txn/tag-adjust');
          await page.getByRole('heading', { name: 'Tag Adjust', exact: true }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          for (let i = 0; i < 50 && (await book.inputValue()) !== 'TAD'; i++)
            await page.waitForTimeout(100);
          assert.equal(await book.inputValue(), 'TAD', 'the TAG ADJ book is selected');
          const row = page.locator('table.grid tbody tr').first().locator('input');
          await row.nth(0).fill(t.tag);
          await row.nth(1).fill(ITEMS.gold.code);
          await row.nth(2).fill(String(t.srno));
          await row.nth(3).fill('R');
          const [saved] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'POST' &&
                new URL(r.url()).pathname === '/api/stock/tag-adjust',
            ),
            page.getByRole('button', { name: 'Save Tag Adjust', exact: true }).click(),
          ]);
          assert.equal(saved.status(), 201, await saved.text());
          const savedBody = await saved.json();
          const voucherNo = String(savedBody.vchNo).padStart(5, '0');
          // The screen now holds the saved voucher and the version token the save returned.
          await page.getByRole('button', { name: 'Update Tag Adjust', exact: true }).waitFor();
          // Load reopens it: the GET returns the voucher as JSON (BIGINT columns as numbers) with its version.
          await page.getByPlaceholder('Voucher no').fill(voucherNo);
          const [loadedRes] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'GET' &&
                new URL(r.url()).pathname === `/api/stock/tag-adjust/${voucherNo}`,
            ),
            page.getByRole('button', { name: 'Load', exact: true }).click(),
          ]);
          assert.equal(loadedRes.status(), 200, await loadedRes.text());
          assert.equal(
            (await loadedRes.json()).version,
            savedBody.version,
            'Load returns the saved version',
          );
          const vchDate = await page.locator('input[type=date]').inputValue();
          // A second request changes the voucher with its CURRENT token: the token the screen holds is now stale.
          const changed = await page.evaluate(
            async ({ vch, tag, srno, it, version, date }) => {
              const res = await fetch(`/api/stock/tag-adjust/${vch}`, {
                method: 'PUT',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  book: 'TAD',
                  coBook: 'TAD',
                  expectedVersion: version,
                  vchDate: date,
                  lines: [{ tagNo: tag, itCode: it, vchSrno: srno, dataType: 'N' }],
                }),
              });
              return res.status;
            },
            {
              vch: voucherNo,
              tag: t.tag,
              srno: t.srno,
              it: ITEMS.gold.code,
              version: savedBody.version,
              date: vchDate,
            },
          );
          assert.equal(changed, 200, 'the second request saved with the current token');
          const rowsOf = () =>
            ctx.rows(
              `SELECT "TAG_NO" tag,"DATA_TYPE" dt FROM "BAR_CAN_DETL"
                WHERE tenant_id=$1 AND "CO_BOOK"='TAD' AND "VCH_NO"=$2`,
              voucherNo,
            );
          const before = await rowsOf();
          assert.deepEqual(before, [{ tag: t.tag, dt: 'N' }]);
          const [refused] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'DELETE' &&
                new URL(r.url()).pathname === `/api/stock/tag-adjust/${voucherNo}`,
            ),
            page.getByRole('button', { name: 'Delete', exact: true }).click(),
          ]);
          assert.equal(refused.status(), 409, await refused.text());
          assert.equal((await refused.json()).error, 'voucher-version-conflict');
          await page
            .locator('.msg.err')
            .filter({ hasText: 'changed by someone else after you opened it' })
            .waitFor();
          assert.deepEqual(await rowsOf(), before, 'the stale delete removed nothing');
          const [head] = await ctx.rows(
            `SELECT count(*)::int n FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TAD' AND "VCH_NO"=$2`,
            voucherNo,
          );
          assert.equal(head.n, 1);
          return {
            observation: `stale delete of ${voucherNo} answered 409 and the screen shows the conflict`,
            expected: { status: 409, register: 'unchanged' },
            database: { rows: await rowsOf(), headers: head.n },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BAR_CAN_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='TAD'`,
            TENANT,
          );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TAD'`,
            TENANT,
          );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TAD'`,
            TENANT,
          );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TAD'`,
            TENANT,
          );
        }
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'N52 (D18): the save request replayed byte for byte (a network or proxy retry) answers the first save again with Idempotency-Replayed and posts nothing: one voucher, the loose weight and the tag moved once',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 3.25, sign: '+' });
        await pickTag(page, 2, t.tag);
        await cell(page, 'Sign', 2).fill('-');
        const loose = await looseNet(ctx, ITEMS.gold.code);
        const before = await vouchers(ctx);
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const after = {
          vouchers: await vouchers(ctx),
          loose: await looseNet(ctx, ITEMS.gold.code),
        };
        assert.equal(after.vouchers, before + 1);
        assert.equal(Number((after.loose - loose).toFixed(3)), 3.25);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(replay.headers()['idempotency-replayed'], 'true');
        assert.equal(await replay.text(), await first.text());
        assert.equal(await vouchers(ctx), before + 1);
        assert.equal(await looseNet(ctx, ITEMS.gold.code), after.loose);
        assert.equal(await balance(ctx, t.tag), 0);
        return {
          observation: `the replay answered ${replay.status()} with the first body (${await replay.text()})`,
          expected: 'the first answer again; one voucher',
          database: { vouchers: before + 1 },
          downstream: { tagBalance: 0, looseNet: after.loose },
        };
      },
    ),
    C(
      'retry.reused-key-other-body',
      'T13',
      'refusal',
      'N52 (D18): the same Idempotency-Key with a changed body is refused with 409 idempotency-key-reused; nothing is posted',
      async (ctx) => {
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 1.75, sign: '+' });
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        const before = await vouchers(ctx);
        const request = first.request();
        const body = JSON.parse(request.postData() ?? '{}');
        body.vchDesc = `${body.vchDesc ?? ''} changed`;
        const changed = await page.request.fetch(request, { data: body });
        assert.equal(changed.status(), 409, await changed.text());
        assert.equal((await changed.json()).error, 'idempotency-key-reused');
        assert.equal(await vouchers(ctx), before);
        return {
          observation: `the changed replay answered ${changed.status()}`,
          expected: '409 idempotency-key-reused',
          database: { vouchers: before },
        };
      },
    ),
    C(
      'rollback.stock-write-fault',
      'T14',
      'mutation',
      'A fault on the stock write rolls the whole voucher back: no register rows, the tag still in stock',
      async (ctx) => {
        const t = await seedTag(ctx, { gross: 7.777, net: 7.777 });
        await ctx.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION e2e_stock_adjust_fault() RETURNS trigger LANGUAGE plpgsql AS $f$
           BEGIN
             IF NEW."CO_BOOK" = '${BOOK}' AND NEW."ITM_NWT" = 7.777 THEN RAISE EXCEPTION 'e2e stock adjust fault'; END IF;
             RETURN NEW;
           END $f$`,
        );
        await ctx.owner.$executeRawUnsafe(
          `CREATE TRIGGER e2e_stock_adjust_fault BEFORE INSERT ON "MAIN_STOCK" FOR EACH ROW EXECUTE FUNCTION e2e_stock_adjust_fault()`,
        );
        try {
          const before = await vouchers(ctx);
          const { page } = await open(ctx);
          await pickTag(page, 1, t.tag);
          await cell(page, 'Sign', 1).fill('-');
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
            `DROP TRIGGER IF EXISTS e2e_stock_adjust_fault ON "MAIN_STOCK"`,
          );
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_stock_adjust_fault()`);
        }
      },
    ),
    C(
      'settings.purchase-lot-tag-lot',
      'T15',
      'mutation',
      'MsPurcLot shows TagLot (MSG_CLEAR :2514-2526); its help lists LOT_DETL lots with a balance and fills the line (:4089-4135); StkAdj_Lot posts the signed LOT_DETL row (Ac_Stock.cs:642-646)',
      async (ctx) => {
        const lot = `E2ELT${String(Date.now() % 100000).padStart(5, '0')}`;
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
             "ENTRY_TYPE","IT_CODE","LOT_NO","IT_PCS","IT_GWT","IT_NWT","IT_SIGN")
           VALUES ($1,'01','01',$2,'PR','09003',1,$3::date,'L',$4,$5,2,6.5,6.2,'+')`,
          TENANT,
          YEAR,
          DAY,
          ITEMS.gold.code,
          lot,
        );
        const [{ n: hadRow }] = await ctx.rows(
          `SELECT count(*)::int n FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [{ v: previous } = { v: null }] = await ctx.rows(
          `SELECT "PURC_LOT" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
        );
        if (hadRow)
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "PURC_LOT"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
          );
        else
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PURC_LOT") VALUES ($1,'01','Y')`,
            TENANT,
          );
        try {
          const { page } = await open(ctx);
          const headers = (
            await page.getByTestId('stock-adjust-grid').locator('thead th').allInnerTexts()
          ).map((t) => t.trim());
          assert.equal(
            headers.indexOf('TagLot'),
            headers.indexOf('TagNo') + 1,
            `TagLot after TagNo: ${headers}`,
          );
          const box = cell(page, 'TagLot', 1);
          await box.fill(lot.toLowerCase());
          await box.locator('xpath=..').getByText(lot, { exact: true }).first().waitFor();
          await box.press('Enter');
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="GrWt line 1"]')?.value === '6.500',
          );
          const filled = {
            item: await cell(page, 'ItCode', 1).inputValue(),
            pcs: await cell(page, 'Pcs', 1).inputValue(),
            gross: await cell(page, 'GrWt', 1).inputValue(),
            less: await cell(page, 'LsWt', 1).inputValue(),
            net: await cell(page, 'NetWt', 1).inputValue(),
          };
          assert.deepEqual(filled, {
            item: ITEMS.gold.code,
            pcs: '2',
            gross: '6.500',
            less: '0.300',
            net: '6.200',
          });
          await cell(page, 'Sign', 1).fill('-');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const { voucherNo } = await response.json();
          const lots = await ctx.rows(
            `SELECT "LOT_NO" lot,"IT_CODE" it,"IT_SIGN" sign,"ENTRY_TYPE" et,"VCH_TYPE" vt,"IT_NWT"::float nwt
               FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            voucherNo,
          );
          assert.deepEqual(lots, [
            { lot, it: ITEMS.gold.code, sign: '-', et: 'L', vt: 'STADJ', nwt: 6.2 },
          ]);
          // MSG_EnterCell cols 2 and 3 (TR_TAG_CAN.cs:2969-2987): the lots of a saved voucher are read-only (STA-021).
          await reopen(page, voucherNo);
          assert.equal(await cell(page, 'TagLot', 1).inputValue(), lot);
          assert.equal(await cell(page, 'TagLot', 1).isEditable(), false);
          const help = await (
            await page.request.get(`${API}/lots?kind=tag&q=${lot}&coBook=${BOOK}`)
          ).json();
          assert.deepEqual(help, [], 'the lot is used up, so its help leaves it out');
          return {
            observation: `TagLot ${lot} filled the line and the save posted its - LOT_DETL row`,
            expected: { filled, lots },
            database: { lots },
            downstream: { help },
          };
        } finally {
          if (hadRow)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET_NEW" SET "PURC_LOT"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
              previous,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "LOT_DETL" WHERE tenant_id=$1 AND "LOT_NO"=$2 AND "CO_BOOK"='PR'`,
            TENANT,
            lot,
          );
        }
      },
    ),
    C(
      'b360.row-after-a-tag-starts-minus',
      'T04',
      'read-only',
      "B360, TR_TAG_CAN.cs:2835-2838, :3980-3982: a new row copies the Sign above it, and a found tag's Sign is '-': the row after a tag starts with '-', also below a '+' line",
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 5, touch: 91.6, sign: '+' });
        await pickTag(page, 2, t.tag);
        assert.equal(await cell(page, 'Sign', 2).inputValue(), '-', "the tag's sign");
        await looseLine(page, 3, { gross: 1 });
        assert.equal(await cell(page, 'Sign', 3).inputValue(), '-', 'the row after the tag');
        return { observation: 'signs + - -', expected: ['+', '-', '-'] };
      },
    ),
    C(
      'settings.purchase-lot-help-lists-every-lot',
      'T15',
      'read-only',
      'B143, TR_TAG_CAN.cs:4089-4135: the TagLot help lists every LOT_DETL lot with a balance, and MS_HELP lists its whole query (MS_HELP.cs:1745-1852); the web answered the first 50 lots only. The type-ahead under the box keeps its page',
      async (ctx) => {
        const prefix = 'E2EHL';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
             "ENTRY_TYPE","IT_CODE","LOT_NO","IT_PCS","IT_GWT","IT_NWT","IT_SIGN")
           SELECT $1,'01','01',$2,'PR','09004',i,$3::date,'L',$4,$5||lpad(i::text,3,'0'),1,2,1.5,'+'
             FROM generate_series(1,60) i`,
          TENANT,
          YEAR,
          DAY,
          ITEMS.gold.code,
          prefix,
        );
        const [{ n: hadRow }] = await ctx.rows(
          `SELECT count(*)::int n FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [{ v: previous } = { v: null }] = await ctx.rows(
          `SELECT "PURC_LOT" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
        );
        if (hadRow)
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "PURC_LOT"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
          );
        else
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PURC_LOT") VALUES ($1,'01','Y')`,
            TENANT,
          );
        try {
          // Every lot of the location that still has a balance, the desktop's query (:4089-4135).
          const [{ n: expected }] = await ctx.rows(
            `SELECT count(*)::int n FROM (
               SELECT "LOT_NO","IT_CODE" FROM "LOT_DETL"
                WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND coalesce("LOT_NO",'')<>''
                GROUP BY "LOT_NO","IT_CODE"
               HAVING SUM(CASE WHEN "IT_SIGN"='+' THEN coalesce("IT_GWT",0) ELSE -coalesce("IT_GWT",0) END)
                    + SUM(CASE WHEN "IT_SIGN"='+' THEN coalesce("IT_NWT",0) ELSE -coalesce("IT_NWT",0) END) <> 0) t`,
          );
          assert.ok(expected >= 60, `the sixty seeded lots are in the query (${expected})`);
          const { page } = await open(ctx);
          const box = cell(page, 'TagLot', 1);
          await box.focus();
          await box.press('F1');
          const help = page.getByTestId('lookup-help');
          await help.waitFor();
          await page.waitForFunction(
            (want) => document.querySelector('[data-testid="lookup-help"]')?.dataset.rows === want,
            String(expected),
          );
          // The type-ahead is a page, not the help.
          await page.keyboard.press('Escape');
          await help.waitFor({ state: 'detached' });
          await box.fill(prefix);
          await box
            .locator('xpath=..')
            .getByText(`${prefix}001`, { exact: true })
            .first()
            .waitFor();
          const listed = await box.locator('xpath=..').locator('b').count();
          assert.ok(listed > 0 && listed <= 50, `the type-ahead lists a page (${listed})`);
          return {
            observation: `F1 in TagLot listed all ${expected} lots with a balance; the type-ahead listed ${listed}`,
            expected: { helpRows: expected },
          };
        } finally {
          if (hadRow)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET_NEW" SET "PURC_LOT"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
              previous,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "LOT_DETL" WHERE tenant_id=$1 AND "VCH_NO"='09004' AND "CO_BOOK"='PR'`,
            TENANT,
          );
        }
      },
    ),
    C(
      'migration.legacy-main-stock-number-reservation',
      'T15',
      'mutation',
      'Pre-N221 web Stock Adjust rows have only MAIN_STOCK; the migrated STOCK ADJUST book must reserve those numbers without making the reduced row editable',
      async (ctx) => {
        const marker = 'e2e-legacy-saj';
        const currentWriteSet = async (voucherNo, hiddenVoucherNo) => {
          const rows = {};
          for (const table of [
            'BAR_CAN_DATA',
            'BAR_CAN_DETL',
            'BAR_CAN_IDTL',
            'MAIN_STOCK',
            'LOT_DETL',
            'DM_DATA',
          ]) {
            rows[table] = await ctx.rows(
              `SELECT to_jsonb(t)::text raw FROM "${table}" t
                WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2
                  AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3 ORDER BY to_jsonb(t)::text`,
              YEAR,
              voucherNo,
            );
          }
          rows.TEMP_BOOK_DATA = hiddenVoucherNo
            ? await ctx.rows(
                `SELECT to_jsonb(t)::text raw FROM "TEMP_BOOK_DATA" t
                  WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
                    AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY to_jsonb(t)::text`,
                hiddenVoucherNo,
              )
            : [];
          return rows;
        };
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
             "VCH_DATE","VCH_TYPE","BOOK_NAME","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN",
             "ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT","MAIN_USER")
           VALUES ($1,'01','01',$2,'${BOOK}','00090',90,2,$3::date,'STADJ','STOCK ADJ',$4,'N',0,'A','+',1,1,1,1,$5)`,
          TENANT,
          YEAR,
          DAY,
          ITEMS.gold.code,
          marker,
        );
        const legacy = () =>
          ctx.rows(
            `SELECT to_jsonb(s)::text raw,xmin::text revision,ctid::text locator
               FROM "MAIN_STOCK" s WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"='00090'
                 AND "MAIN_USER"=$2`,
            marker,
          );
        const before = await legacy();
        assert.equal(before.length, 1, 'the legacy MAIN_STOCK fixture is visible');
        let voucherNo = '';
        let hiddenVoucherNo = '';
        try {
          const { page } = await open(ctx);
          await waitForVoucherNo(page, '00091');
          assert.equal(await page.getByLabel('Vch No', { exact: true }).inputValue(), '00091');
          await looseLine(page, 1, { gross: 2, touch: 91.6, sign: '+' });
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const saved = await response.json();
          voucherNo = String(saved.voucherNo);
          hiddenVoucherNo = String(saved.hiddenVoucherNo ?? '');
          assert.equal(voucherNo, '00091');
          const createdRows = await currentWriteSet(voucherNo, hiddenVoucherNo);
          assert.deepEqual(
            Object.fromEntries(
              Object.entries(createdRows).map(([table, rows]) => [table, rows.length]),
            ),
            {
              BAR_CAN_DATA: 1,
              BAR_CAN_DETL: 1,
              BAR_CAN_IDTL: 0,
              MAIN_STOCK: 1,
              LOT_DETL: 0,
              DM_DATA: 0,
              TEMP_BOOK_DATA: 1,
            },
          );
          assert.deepEqual(await legacy(), before);

          await reopen(page, voucherNo);
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => void dialog.accept());
          const [removed] = await Promise.all([
            page.waitForResponse(
              (candidate) =>
                candidate.request().method() === 'DELETE' &&
                new URL(candidate.url()).pathname === `${API}/${voucherNo}`,
            ),
            page.getByTestId('stock-adjust-delete').click(),
          ]);
          assert.equal(removed.status(), 200, await removed.text());
          const afterDelete = await currentWriteSet(voucherNo, hiddenVoucherNo);
          assert.deepEqual(
            Object.fromEntries(
              Object.entries(afterDelete).map(([table, rows]) => [table, rows.length]),
            ),
            {
              BAR_CAN_DATA: 0,
              BAR_CAN_DETL: 0,
              BAR_CAN_IDTL: 0,
              MAIN_STOCK: 0,
              LOT_DETL: 0,
              DM_DATA: 0,
              TEMP_BOOK_DATA: 0,
            },
          );
          const deleteAudit = await ctx.rows(
            `SELECT to_jsonb(d)::text raw FROM "DELETE_DATA" d
              WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2
                AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3 ORDER BY row_id`,
            YEAR,
            voucherNo,
          );
          assert.equal(deleteAudit.length, 1);
          await waitForVoucherNo(page, '00091');
          const nextVoucherNo = await page.getByLabel('Vch No', { exact: true }).inputValue();
          assert.deepEqual(await legacy(), before);
          return {
            observation: `legacy 00090 remained physical while the UI offered, saved and deleted ${voucherNo}`,
            expected:
              '00091 reserved after the hidden legacy key; legacy row byte/tuple identity unchanged',
            database: { legacy: before, created: createdRows, current: afterDelete, deleteAudit },
            downstream: { nextVoucherNo },
          };
        } finally {
          if (voucherNo) {
            for (const table of [
              'BAR_CAN_IDTL',
              'BAR_CAN_DETL',
              'BAR_CAN_DATA',
              'MAIN_STOCK',
              'LOT_DETL',
              'DM_DATA',
            ]) {
              await ctx.owner.$executeRawUnsafe(
                `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
                   AND "CO_YEAR"=$2 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3`,
                TENANT,
                YEAR,
                voucherNo,
              );
            }
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
                 AND "CO_YEAR"=$2 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3`,
              TENANT,
              YEAR,
              voucherNo,
            );
          }
          if (hiddenVoucherNo) {
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
                 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              TENANT,
              hiddenVoucherNo,
            );
          }
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
               AND "CO_YEAR"=$2 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"='00090' AND "MAIN_USER"=$3`,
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
      'TR_TAG_CAN.cs:5386-5440: TagCanBill for the Stock Adjust book: book name, ORIGINAL, the lines (TAG - item name on a tag line), Total, Vch Desc',
      async (ctx) => {
        const { page, voucherNo, t } = await createMixed(ctx);
        await reopen(page, voucherNo);
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByTestId('stock-adjust-print').click(),
        ]);
        await popup.waitForURL(/\/api\/stock\/stock-adjust\/\d+\/print/);
        await popup.waitForLoadState();
        const html = await popup.content();
        await ctx.shot(popup, 'tag-can-bill');
        await popup.close();
        for (const text of [
          'Stock Adjust',
          'ORIGINAL',
          'Vch No : ',
          'Item Name',
          ITEMS.gold.name,
          `${t.tag} - ${ITEMS.gold.name}`,
          '10.500',
          '9.000',
          'Total :',
        ])
          assert(html.includes(text), `TagCanBill shows ${text}`);
        return {
          observation: `TagCanBill for ${voucherNo}`,
          expected: 'the bill header, both lines and the total',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'v11-02.typed-tag-saves-on-first-click',
      'T09',
      'mutation',
      'V11-02 (U280), BtnSave_Click (TR_TAG_CAN.cs:4942, :5011-5017): the Stock Adjust form is TR_TAG_CAN; a real tag typed in a row (not picked) and one click on Save resolves the tag and saves: one POST, the tag leaves stock',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await looseLine(page, 1, { gross: 10.5, less: 0.5, touch: 91.6, sign: '+' });
        await cell(page, 'Sign', 2).fill('-');
        // Typed, not chosen from the list: the click on Save is what leaves the cell.
        await cell(page, 'TagNo', 2).fill(t.tag);
        const posts = [];
        page.on('request', (r) => {
          if (r.method() === 'POST' && new URL(r.url()).pathname === API) posts.push(r.url());
        });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const voucherNo = String((await response.json()).voucherNo).padStart(5, '0');
        const lines = await adjRows(ctx, voucherNo);
        const observation = `clicks 1; POSTs ${posts.length}; lines ${lines.length}; ${t.tag} balance ${await balance(ctx, t.tag)}`;
        const expected = `clicks 1; POSTs 1; lines 2; ${t.tag} balance 0`;
        assert.equal(observation, expected);
        return { observation, expected, database: { lines }, downstream: { balance: 0 } };
      },
    ),
    C(
      'keyboard.enter-walk-and-alt-s',
      'T17',
      'mutation',
      'TEXT_ENTRY_KeyDown (TR_TAG_CAN.cs:3859-4300): Enter on a blank TagNo goes to ItCode, Enter walks the editable cells, the Sign refuses x, and &Save is Alt+S',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'TagNo', 1).focus();
        await page.keyboard.press('Enter');
        await waitFocus(page, 'ItCode line 1');
        await page.keyboard.type(ITEMS.gold.code);
        await cell(page, 'ItCode', 1)
          .locator('xpath=..')
          .getByText(ITEMS.gold.code, { exact: true })
          .first()
          .waitFor();
        await page.keyboard.press('Enter');
        await counterFromHelp(page, 1);
        await page.keyboard.press('Enter');
        await waitFocus(page, 'Size line 1');
        await page.keyboard.press('Enter');
        await waitFocus(page, 'Sign line 1');
        await page.keyboard.type('x');
        await page.keyboard.press('Enter');
        await alert(page, SIGN_REQUIRED);
        assert.equal(await focusedLabel(page), 'Sign line 1');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('+');
        await page.keyboard.press('Enter');
        await waitFocus(page, 'BagWt line 1');
        await page.keyboard.press('Enter');
        await waitFocus(page, 'Pcs line 1');
        await page.keyboard.press('Enter');
        await waitFocus(page, 'GrWt line 1');
        await page.keyboard.type('4.25');
        await page.keyboard.press('Enter');
        await waitFocus(page, 'LsWt line 1');
        await page.keyboard.press('Enter');
        assert.equal(await cell(page, 'NetWt', 1).inputValue(), '4.250');
        const before = await looseNet(ctx, ITEMS.gold.code);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === API,
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const after = await looseNet(ctx, ITEMS.gold.code);
        assert.equal(Math.round((after - before) * 1000) / 1000, 4.25);
        return {
          observation: 'the Enter walk reached GrWt through Sign; Alt+S saved +4.25 g',
          expected: 'every desktop key in order',
          database: { looseDelta: 4.25 },
          downstream: { saved: (await response.json()).voucherNo },
        };
      },
    ),
    C(
      'journey.adjusted-tag-leaves-the-sale-lookup',
      'T18',
      'mutation',
      'A tag adjusted out (O row) is not offered by the available-tags lookup every sale uses; its delete offers it again',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const offered = async () =>
          (
            await (await page.request.get(`/api/lookup/available-tags?q=${t.tag}&limit=10`)).json()
          ).some((r) => String(r.code ?? '').trim() === t.tag);
        assert.equal(await offered(), true);
        await pickTag(page, 1, t.tag);
        await cell(page, 'Sign', 1).fill('-');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        assert.equal(await offered(), false, 'adjusted out');
        await reopen(page, voucherNo);
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'DELETE' &&
              new URL(r.url()).pathname === `${API}/${voucherNo}`,
          ),
          page.getByTestId('stock-adjust-delete').click(),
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
      'wpm2.no-tag-id-refusal',
      'T06',
      'refusal',
      'TR_TAG_CAN.cs:4995-5002: saving an opened voucher with a tag row that has no tag id is refused with the desktop text',
      async (ctx) => {
        const { page, t, voucherNo } = await createMixed(ctx);
        try {
          const before = await adjRows(ctx, voucherNo);
          // The screen always fills the tag id when a tag is picked; the request a stale screen would send carries the
          // tag number alone.
          const view = await page.evaluate(
            async (url) => (await fetch(url, { credentials: 'include' })).json(),
            `${API}/${voucherNo}?coBook=${BOOK}`,
          );
          const refused = await page.evaluate(
            async ({ url, body }) => {
              const response = await fetch(url, {
                method: 'PUT',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
              });
              return { status: response.status, json: await response.json() };
            },
            {
              url: `${API}/${voucherNo}`,
              body: {
                coBook: BOOK,
                vchDate: view.vchDate,
                lines: [{ tagNo: t.tag, itmSign: '-' }],
              },
            },
          );
          assert.equal(refused.status, 400, JSON.stringify(refused.json));
          const message = refused.json.message;
          assert.equal(
            message,
            ` ${t.tag}  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`,
          );
          const after = await adjRows(ctx, voucherNo);
          assert.deepEqual(after, before);
          return {
            observation: message,
            expected: 'the desktop refusal; the voucher unchanged',
            database: { before, after },
          };
        } finally {
          await page.evaluate(
            (url) => fetch(url, { method: 'DELETE', credentials: 'include' }),
            `${API}/${voucherNo}?coBook=${BOOK}`,
          );
        }
      },
    ),

    C(
      'u230.company-column-setup-drives-the-grid',
      'T17',
      'mutation',
      'U230, MSG_CLEAR (TR_TAG_CAN.cs:2710-2728): COL_MAST TAG_CAN_DETL YES_NO N hides BagWt, Ght% and GhtWt, so Enter walks Size, Sign, Pcs, GrWt; COL_NEW_NAME renames a caption',
      async (ctx) => {
        await setColumns(ctx, [
          ['BagWt', null, 'N'],
          ['Ght%', null, 'N'],
          ['GhtWt', null, 'N'],
          ['Mrp', 'Price', 'Y'],
          ['West%', '', 'Y'],
        ]);
        let page;
        let voucherNo;
        try {
          ({ page } = await open(ctx));
          const headers = await headersOf(page, 'stock-adjust-grid');
          for (const hidden of ['BagWt', 'Ght%', 'GhtWt'])
            assert.ok(!headers.includes(hidden), hidden);
          assert.ok(
            headers.includes('Price') && !headers.includes('Mrp'),
            'the caption is renamed',
          );
          // An empty COL_NEW_NAME blanks the header, as the desktop assigns it whatever it holds (:2726).
          assert.ok(!headers.includes('West%'), 'an empty new name blanks the caption');
          await cell(page, 'TagNo', 1).focus();
          await page.keyboard.press('Enter');
          await waitFocus(page, 'ItCode line 1');
          await page.keyboard.type(ITEMS.gold.code);
          await cell(page, 'ItCode', 1)
            .locator('xpath=..')
            .getByText(ITEMS.gold.code, { exact: true })
            .first()
            .waitFor();
          await page.keyboard.press('Enter');
          await counterFromHelp(page, 1);
          for (const label of ['Design', 'Size']) {
            await waitFocus(page, `${label} line 1`);
            await page.keyboard.press('Enter');
          }
          await waitFocus(page, 'Sign line 1');
          await page.keyboard.type('+');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'Pcs line 1');
          await page.keyboard.type('1');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'GrWt line 1');
          await page.keyboard.type('0.500');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'LsWt line 1');
          await page.keyboard.press('Enter');
          assert.equal(await cell(page, 'Pcs', 1).inputValue(), '1');
          assert.equal(await cell(page, 'GrWt', 1).inputValue(), '0.500');
          assert.equal(await cell(page, 'NetWt', 1).inputValue(), '0.500');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          voucherNo = String((await response.json()).voucherNo);
          const [row] = await adjRows(ctx, voucherNo);
          assert.equal(row.gwt, 0.5);
          assert.equal(row.nwt, 0.5);
          return {
            observation: 'Pcs 1, GrWt 0.500, Net 0.500 saved with the hidden columns skipped',
            expected: 'Size, Sign, Pcs, GrWt, LsWt, NetWt',
            database: { row },
            downstream: { stock: await adjStock(ctx, voucherNo) },
          };
        } finally {
          await clearColumns(ctx);
          if (voucherNo) await dropVoucher(page, API, voucherNo, BOOK);
        }
      },
    ),
    C(
      'u231.blank-itcode-opens-item-help-and-counter-help',
      'T17',
      'read-only',
      'U231, TEXT_ENTRY_KeyDown cols 4 and 5 (TR_TAG_CAN.cs:4191-4258): Enter on a blank ItCode opens the item help ItemName, ItCode, Group; a typed counter not in TABLE_MAST opens the counter help; a blank counter on the tag-less line opens it too (B251)',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'TagNo', 1).focus();
        await page.keyboard.press('Enter');
        await waitFocus(page, 'ItCode line 1');
        await page.keyboard.press('Enter');
        const items = page.getByRole('dialog', { name: /ItCode line 1 help/ });
        await items.waitFor();
        assert.deepEqual(
          (await items.locator('thead th').allInnerTexts()).map((t) => t.trim()),
          ['ItemName', 'ItCode', 'Group'],
        );
        await page.keyboard.type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await items.waitFor({ state: 'detached' });
        assert.equal(await cell(page, 'ItCode', 1).inputValue(), ITEMS.gold.code);
        // B251: a blank counter on this tag-less line opens the counter help (the running desktop, Q4-05).
        await cell(page, 'Counter', 1).focus();
        await counterFromHelp(page, 1);
        await cell(page, 'Counter', 1).fill('ZZ9');
        await cell(page, 'Counter', 1).press('Enter');
        const counters = page.getByRole('dialog', { name: 'Counter help' });
        await counters.waitFor();
        assert.deepEqual(
          (await counters.locator('thead th').allInnerTexts()).map((t) => t.trim()),
          ['Counter', 'Code'],
        );
        await page.keyboard.press('Enter');
        await counters.waitFor({ state: 'detached' });
        assert.notEqual(await cell(page, 'Counter', 1).inputValue(), 'ZZ9');
        return {
          observation:
            'blank ItCode opened the item help; ZZ9 opened the counter help and a pick replaced it',
          expected: 'ItemName/ItCode/Group, Counter/Code',
        };
      },
    ),
    C(
      'b251.tagless-line-counter-from-help-is-saved',
      'T17',
      'mutation',
      'B251, final QA Q4-05: after the item pick of a tag-less line, Enter in the blank Counter opens the location counter help (Q-stockadj-5-desk.png); the picked code is saved in BAR_CAN_DETL.TBL_CODE (TR_TAG_CAN.cs:5133) and MAIN_STOCK.TBL_CODE (Ac_Stock.cs:48-58, A.TBL_CODE)',
      async (ctx) => {
        // The help lists TABLE_MAST of the location by name (TR_TAG_CAN.cs:4238); Enter takes its first row.
        const [first] = await ctx.rows(
          `SELECT "TABLE_CODE" code FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
            ORDER BY "TABLE_NAME" LIMIT 1`,
        );
        assert.ok(first?.code, 'the feature company has a counter');
        const { page } = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        let voucherNo;
        try {
          await cell(page, 'TagNo', 1).focus();
          await page.keyboard.press('Enter');
          await waitFocus(page, 'ItCode line 1');
          await page.keyboard.type(ITEMS.gold.code);
          await cell(page, 'ItCode', 1)
            .locator('xpath=..')
            .getByText(ITEMS.gold.code, { exact: true })
            .first()
            .waitFor();
          await page.keyboard.press('Enter');
          const picked = await counterFromHelp(page, 1);
          assert.equal(picked, first.code);
          await page.keyboard.press('Enter');
          await waitFocus(page, 'Size line 1');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'Sign line 1');
          await page.keyboard.type('+');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'BagWt line 1');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'Pcs line 1');
          await cell(page, 'Pcs', 1).fill('1');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'GrWt line 1');
          await page.keyboard.type('0.500');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'LsWt line 1');
          await page.keyboard.press('Enter');
          assert.equal(await cell(page, 'Pcs', 1).inputValue(), '1');
          assert.equal(await cell(page, 'NetWt', 1).inputValue(), '0.500');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          voucherNo = String((await response.json()).voucherNo);
          const detail = await ctx.rows(
            `SELECT "TAG_NO" tag,"TBL_CODE" tbl,"ITM_SIGN" sign FROM "BAR_CAN_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            voucherNo,
          );
          assert.deepEqual(detail, [{ tag: 'N', tbl: first.code, sign: '+' }]);
          const stock = await ctx.rows(
            `SELECT "TAG_NO" tag,"TBL_CODE" tbl,"ITM_SIGN" sign,"TR_TYPE" tr,coalesce("ITM_NWT",0)::float nwt
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            voucherNo,
          );
          assert.deepEqual(stock, [{ tag: 'N', tbl: first.code, sign: '+', tr: 'I', nwt: 0.5 }]);
          return {
            observation: `the counter help filled ${picked}; the + line saved TBL_CODE ${picked}`,
            expected: `BAR_CAN_DETL and MAIN_STOCK TBL_CODE ${first.code}`,
            database: { detail },
            downstream: { stock },
          };
        } finally {
          if (voucherNo) await dropVoucher(page, API, voucherNo, BOOK);
        }
      },
    ),
    C(
      'u229.save-clears-to-next-voucher-and-opens-print-menu',
      'T12',
      'mutation',
      'U229, BtnSave_Click (TR_TAG_CAN.cs:5296-5306): Stock Adjust clears to the next voucher and opens the print choice',
      async (ctx) => {
        const { page, voucherNo } = await createMixed(ctx, undefined, { keepMenu: true });
        try {
          await page.setViewportSize({ width: 1366, height: 768 });
          const nextNo = String(Number(voucherNo) + 1).padStart(5, '0');
          await waitForVoucherNo(page, nextNo);
          assert.equal(await page.getByTestId('stock-adjust-save').innerText(), 'Save');
          await page.getByRole('dialog', { name: 'Print Menu' }).waitFor();
          assert.equal(await cell(page, 'TagNo', 1).inputValue(), '');
          const rows = await adjRows(ctx, voucherNo);
          const stock = await adjStock(ctx, voucherNo);
          assert.ok(
            rows.length > 0 && stock.length > 0,
            'the saved voucher has its lines and stock rows',
          );
          return {
            observation: `saved ${voucherNo}, cleared to ${nextNo}, print menu open`,
            expected: 'next number, empty grid, print choice',
            database: { rows },
            downstream: { stock },
          };
        } finally {
          await dropVoucher(page, API, voucherNo, BOOK);
        }
      },
    ),
    C(
      'u233.no-developer-wording',
      'T01',
      'read-only',
      'U233: the page shows the title and the form only (C4-sa3-open-web.png)',
      async (ctx) => {
        const { page } = await open(ctx);
        const text = await page.locator('main').innerText();
        for (const phrase of DEV_WORDING) assert.ok(!text.includes(phrase), `no "${phrase}"`);
        return { observation: 'no developer wording', expected: 'title and form only' };
      },
    ),

    C(
      'b234.template-column-setup-backfill-hides-columns',
      'T17',
      'mutation',
      "B234: a company provisioned before B234 has no COL_MAST row, so Stock Adjust and Tag Cancel drew BagWt, Ght% and GhtWt. Migration 20261220120000_col_mast_backfill gives it company 01's 371 rows, as the desktop's new company has them (MS_YEAR.cs:1572); MSG_CLEAR (TR_TAG_CAN.cs:2710-2728) then hides the TAG_CAN_DETL columns marked N (BagWt, Color, Ght%, GhtWt, Lbr%, LCode, LotNo), so Enter walks Size, Sign, Pcs, GrWt; Tag Cancel hides the same; a second run inserts nothing",
      async (ctx) => {
        const clearAll = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
          );
        await clearAll();
        try {
          let { page } = await open(ctx);
          await page.setViewportSize({ width: 1366, height: 768 });
          const before = await headersOf(page, 'stock-adjust-grid');
          for (const shown of ['BagWt', 'Ght%', 'GhtWt'])
            assert.ok(before.includes(shown), `${shown} before the backfill: ${before}`);
          const inserted = await runTemplateBackfill(ctx, '20261220120000_col_mast_backfill');
          assert.equal(inserted, 371);
          assert.equal(
            await runTemplateBackfill(ctx, '20261220120000_col_mast_backfill'),
            0,
            'a second run inserts nothing',
          );
          const setup = await ctx.rows(
            `SELECT "COL_NAME" c,"YES_NO" y FROM "COL_MAST"
              WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_CAN_DETL' ORDER BY row_id`,
          );
          assert.deepEqual(
            setup.filter((r) => r.y === 'N').map((r) => r.c),
            ['BagWt', 'Color', 'Ght%', 'GhtWt', 'Lbr%', 'LCode', 'LotNo'],
          );
          ({ page } = await open(ctx));
          const headers = await headersOf(page, 'stock-adjust-grid');
          for (const hidden of ['BagWt', 'Ght%', 'GhtWt'])
            assert.ok(!headers.includes(hidden), `${hidden} hidden: ${headers}`);
          await cell(page, 'TagNo', 1).focus();
          await page.keyboard.press('Enter');
          await waitFocus(page, 'ItCode line 1');
          await page.keyboard.type(ITEMS.gold.code);
          await cell(page, 'ItCode', 1)
            .locator('xpath=..')
            .getByText(ITEMS.gold.code, { exact: true })
            .first()
            .waitFor();
          await page.keyboard.press('Enter');
          await counterFromHelp(page, 1);
          for (const label of ['Design', 'Size']) {
            await waitFocus(page, `${label} line 1`);
            await page.keyboard.press('Enter');
          }
          await waitFocus(page, 'Sign line 1');
          await page.keyboard.type('+');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'Pcs line 1');
          await page.keyboard.type('1');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'GrWt line 1');
          await page.keyboard.type('0.500');
          await page.keyboard.press('Enter');
          await waitFocus(page, 'LsWt line 1');
          assert.equal(await cell(page, 'Pcs', 1).inputValue(), '1');
          assert.equal(await cell(page, 'GrWt', 1).inputValue(), '0.500');
          // Tag Cancel reads the same TAG_CAN_DETL rows.
          await page.goto('/txn/tag-cancel');
          await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
          const vchNo = page.getByLabel('Vch No', { exact: true });
          for (let i = 0; i < 100 && !(await vchNo.inputValue()); i++)
            await page.waitForTimeout(100);
          const cancelHeaders = await headersOf(page, 'tag-cancel-grid');
          for (const hidden of ['BagWt', 'Ght%', 'GhtWt'])
            assert.ok(
              !cancelHeaders.includes(hidden),
              `Tag Cancel hides ${hidden}: ${cancelHeaders}`,
            );
          return {
            observation: `before: ${before.join(' ')}; backfill ${inserted} rows then 0; after: ${headers.join(' ')}; Enter walked Size, Sign, Pcs, GrWt`,
            expected: 'BagWt, Ght%, GhtWt not drawn on Stock Adjust or Tag Cancel',
            database: { inserted, tagCanDetl: setup },
            downstream: { tagCancelHeaders: cancelHeaders },
          };
        } finally {
          await clearAll();
        }
      },
    ),
    C(
      'u266.typed-tag-fills-sign-and-moves-on',
      'T17',
      'mutation',
      "U266, TEXT_ENTRY_KeyDown col 1 (TR_TAG_CAN.cs:3958-4050): a tag typed into TagNo and left with Enter fills the row, writes Sign '-' (:3980-3982) and, on the last row, adds a row and puts the cursor in its TagNo (mSG.Col = 1, CommPassAdd). Tag Cancel takes the same path. At 1366x768.",
      async (ctx) => {
        const t = await seedTag(ctx);
        const other = await seedTag(ctx);
        const { page } = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await cell(page, 'TagNo', 1).focus();
        await page.keyboard.type(t.tag);
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === `${API}/source`),
          page.keyboard.press('Enter'),
        ]);
        await waitFocus(page, 'TagNo line 2');
        assert.equal(await cell(page, 'ItCode', 1).inputValue(), ITEMS.gold.code);
        assert.equal(await cell(page, 'Sign', 1).inputValue(), '-', "a found tag writes Sign '-'");
        await ctx.shot(page, 'after-tag');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const lines = await adjRows(ctx, voucherNo);
        assert.deepEqual(
          lines.map((l) => [l.sr, l.tag, l.sign]),
          [[1, t.tag, '-']],
        );
        // Tag Cancel: the same fill moves the cursor to the next row's TagNo.
        await page.goto('/txn/tag-cancel');
        await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
        const vchNo = page.getByLabel('Vch No', { exact: true });
        for (let i = 0; i < 100 && !(await vchNo.inputValue()); i++) await page.waitForTimeout(100);
        await cell(page, 'TagNo', 1).focus();
        await page.keyboard.type(other.tag);
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stock/tag-cancel/source'),
          page.keyboard.press('Enter'),
        ]);
        await waitFocus(page, 'TagNo line 2');
        assert.equal(await cell(page, 'ItCode', 1).inputValue(), ITEMS.gold.code);
        return {
          observation: `Stock Adjust: ${t.tag} filled, Sign '-', cursor in TagNo line 2, saved ${voucherNo}; Tag Cancel: ${other.tag} filled, cursor in TagNo line 2`,
          expected: "the row filled, Sign '-', the cursor on the next row's TagNo",
          database: { lines },
          downstream: { tagCancelFocus: 'TagNo line 2' },
        };
      },
    ),
  ],
};
