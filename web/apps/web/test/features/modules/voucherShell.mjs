import { collectQuestions, readablePinnedRefusal } from './pinnedRefusal.mjs';
import { closePrintMenu, printMenu } from './printMenu.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import {
  DAY as APPROVAL_DAY,
  createIssue,
  label,
  openApproval,
  reopenApproval,
  saveApproval,
  seedApprovalTag,
  tagState,
} from './approvalHelpers.mjs';
import { fillGrid } from './fineJvShared.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { lastUiLeftoverCases } from './lastUiLeftovers.mjs';
import {
  header as wholesaleHeader,
  open as openWholesale,
  seedTag as seedWholesaleTag,
  sell as sellWholesale,
} from './wholesaleSale.mjs';

/**
 * WP-A2: the shared transaction shell (VoucherChrome, GlobalFormKeys, DesktopDateInput, FormKeyHints) on the Sales
 * Invoice screen at the desktop reference size 1366x768. These three cases run in the sales-invoice module.
 *
 * - U03: the form opens with the cursor in Voucher No (TR_SALE.cs:13989 `CurActCtrl = tVchNo`).
 * - U04: one action bar Print, Save, Cancel, Delete, Exit, captions `&Print &Save &Cancel &Delete E&xit`
 *   (TR_SALE.cs:4877-4936); Alt+X presses Exit.
 * - U05: the screen title sits above the header band, the action bar below the form.
 * - U08: the voucher date is the typed dd/MM/yyyy box (MaskedTextBox, DC_Main.SetDate, DC_Main.cs:1561-1683).
 * - U09: the MDI F-key shortcuts (MDI_FORM.cs:12462-12525) take one compact row.
 * - U02 (shared part): nothing in the shell runs past the right edge.
 *
 * `h` carries C and openSales from salesInvoice.mjs. The WP-A2F cases are the voucher-shell module below.
 */
export function voucherShellCases(h) {
  const { C, openSales } = h;
  const at1366 = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openSales(page);
    return page;
  };
  return [
    C(
      'shell.initial-focus-1366',
      'T17',
      'read-only',
      'TR_SALE.cs:13989 CurActCtrl = tVchNo: the voucher form opens with the cursor in Voucher No',
      async (ctx) => {
        const page = await at1366(ctx);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          undefined,
          { timeout: 5000 },
        );
        return { observation: 'focus: Voucher No', expected: 'focus: Voucher No' };
      },
    ),
    C(
      'shell.layout-1366',
      'T01',
      'read-only',
      'TR_SALE.cs:4877-4936 action bar &Print &Save &Cancel &Delete E&xit; title above the header (U05); typed dd/MM/yyyy date (DC_Main.cs:1561-1683); compact MDI F-key strip (MDI_FORM.cs:12462-12525); nothing past the right edge at 1366x768',
      async (ctx) => {
        const page = await at1366(ctx);
        const facts = await page.evaluate(() => {
          const chrome = document.querySelector('.voucher-chrome');
          const title = chrome?.querySelector('.voucher-title')?.getBoundingClientRect();
          const header = chrome?.querySelector('.voucher-header')?.getBoundingClientRect();
          const bar = chrome?.querySelector('.voucher-actions');
          const barBox = bar?.getBoundingClientRect();
          const strip = document.querySelector('.form-key-hints')?.getBoundingClientRect();
          const date = chrome?.querySelector('input[aria-label="Date"]');
          const captions = Array.from(bar?.querySelectorAll('button[data-mnemonic]') ?? []).map(
            (b) => b.getAttribute('data-mnemonic'),
          );
          const width = document.documentElement.clientWidth;
          const past = Array.from(
            document.querySelectorAll('.voucher-chrome *, .form-key-hints'),
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > width + 1;
          }).length;
          return {
            titleAbove: Boolean(title && header && title.bottom <= header.top + 1),
            barAtBottom: Boolean(barBox && Math.abs(barBox.bottom - window.innerHeight) <= 1),
            captions: captions.join(' '),
            dateTyped: Boolean(date && date.getAttribute('type') !== 'date'),
            dateText: date?.value ?? '',
            stripOneRow: Boolean(strip && strip.height <= 32),
            past,
          };
        });
        const observation = [
          `title above header: ${facts.titleAbove}`,
          `bar at bottom: ${facts.barAtBottom}`,
          `bar: ${facts.captions}`,
          `typed date: ${facts.dateTyped && /^\d{2}\/\d{2}\/\d{4}$/.test(facts.dateText)}`,
          `F-key strip one row: ${facts.stripOneRow}`,
          `controls past the right edge: ${facts.past}`,
        ].join('; ');
        // U253: a new Sales voucher shows the desktop's five buttons, in the desktop's order (Delete and Print act on a loaded bill).
        const expected = [
          'title above header: true',
          'bar at bottom: true',
          'bar: print save cancel delete exit',
          'typed date: true',
          'F-key strip one row: true',
          'controls past the right edge: 0',
        ].join('; ');
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'shell.alt-mnemonic-exit',
      'T17',
      'read-only',
      'TR_SALE.cs:4936 BtnExit.Text = "E&xit": Alt+X presses Exit from any field',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/dashboard');
        await openSales(page);
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await page.keyboard.press('Alt+x');
        await page.waitForURL((url) => !url.pathname.startsWith('/txn/sales'), { timeout: 5000 });
        return { observation: 'Alt+X left the screen', expected: 'Alt+X left the screen' };
      },
    ),
  ];
}

// ================================================================================================================
// voucher-shell (WP-A2F): the shared shell on every screen that uses it, at 1366x768.
// ================================================================================================================

/**
 * Feature: the pieces every voucher screen shares — the VoucherChrome header's Enter flow (B121), the shell message
 * area that shows a save refusal at the top of the work area (U100) and the one-row F-key strip (U101).
 *
 * Expected values come from the desktop source, never from the page:
 * - B121. The header's Enter is the desktop's: a valid date moves on with SendKeys "{TAB}" (DC_Main.SetDate,
 *   DC_Main.cs:1561-1683) to Ref No (TabIndex 2) and Ref No moves on to the party (TabIndex 3): TR_SALE.cs:17136-17160,
 *   :19450-19457, :5262, :5113; TR_PURC.cs:14441-14473, :15664-15671, :4638, :4506; TR_REP_REC.cs:5242-5266,
 *   :6165-6172, :2512, :2380. TR_PR_SL_UAE (Consi Purc) Tabs on to the party too (tAcCode TabIndex 9, :3671): the UAE
 *   rate boxes between them are not on the web, and its Consi No is hidden and read-only (:4304-4312). TR_PHYSTK has no
 *   Ref No: the date opens grid row 1 at TagNo (TR_PHYSTK.cs:4379-4390, cTagNo = 1 :228, :2004), also on the SF PRINT
 *   book of Stone/Dm-Cf (MDI_FORM.cs:8740-8751). Employe, Bank and Vch Desc come after the party and the grid
 *   (TR_REP_REC TabIndex 11-13): Bank Tabs on (TR_REP_REC.cs tBankName_KeyDown) and Vch Desc focuses Save
 *   (TR_REP_REC.cs:5533-5543, TR_PHYSTK.cs:4784-4792). Enter in the header never saves.
 * - U100. A save refusal is a MsgBox in front of the form (Interaction.MsgBox, e.g. TR_SALE.cs:15076-15094). The web
 *   shows the screen's own refusal box at the top of the work area after a save, whole, and makes room for it; it is
 *   visual only (desktop-adaptations.md). The texts of Sales and Purchase are the desktop's: "Please Insert Party and
 *   try" (TR_SALE.cs:15076-15081, TR_PURC.cs:12845-12851), "Please Insert Item Value Nat Amount  = 0 and try"
 *   (TR_SALE.cs:15090-15094), "Please Insert Party Entry And Try....." (TR_PURC.cs:12897-12904).
 * - U101. The desktop binds ten plain and eight Ctrl accelerators (MDI_FORM.cs:12458-12530; F10 is inert) and lists them
 *   in its MenuShort drop-down (MDI_FORM.cs:5542-5627). The web strip keeps one row and lists what does not fit
 *   under More, so all 18 stay reachable at 1366 and 1512 px.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `voucher-shell.${id}`,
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

const NO_PARTY = 'Please Insert Party and try';
const SALE_NO_ITEM_VALUE = 'Please Insert Item Value Nat Amount  = 0 and try';
const PURCHASE_NO_ITEM_VALUE = 'Please Insert Party Entry And Try.....';
const UNEQUAL = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
const DATE_OUTSIDE_YEAR =
  'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
/** Every MDI accelerator the desktop binds: VK 113-120, 122-123 and the eight Ctrl chords (MDI_FORM.cs:12458-12530). */
const DESKTOP_ACCELERATORS = 18;
/** Lite has the thirteen whose screens it has (U424, strip.lite-shortcuts). */
const stripKeys = () => (process.env.FEATURE_E2E_EDITION === 'L' ? 13 : DESKTOP_ACCELERATORS);

// --- page helpers -----------------------------------------------------------------------------------------------
const settle = async (page) => {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(200);
};
async function open(ctx, path) {
  const { page } = await ctx.session();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(path);
  await page.locator('main.content h1').first().waitFor();
  await settle(page);
  return page;
}
/** The focused control, named by its aria-label, its field's caption, or a button's text. */
const focused = (page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return '(nothing)';
    if (element.tagName === 'BUTTON') return element.textContent.trim();
    return (
      element.getAttribute('aria-label') ||
      element.closest('.field')?.querySelector('label')?.textContent?.trim() ||
      element.tagName
    );
  });
/** Press a key and wait (briefly) for the focus to leave the control it was in. */
async function pressAndFollow(page, key) {
  const from = await focused(page);
  await page.keyboard.press(key);
  for (let i = 0; i < 20 && (await focused(page)) === from; i++) await page.waitForTimeout(100);
  return focused(page);
}
/** Writes (any non-GET API call) made while a case runs. */
function writes(page) {
  const seen = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET' && path.startsWith('/api/') && !path.startsWith('/api/auth'))
      seen.push(`${request.method()} ${path}`);
  });
  return seen;
}
/** Rows of every voucher table a refused save could have written. */
const footprint = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sl,
              (SELECT count(*) FROM "SL_ORD_DATA" WHERE tenant_id=$1)::int sl_ord,
              (SELECT count(*) FROM "PR_DATA" WHERE tenant_id=$1)::int pr,
              (SELECT count(*) FROM "CASH_DATA" WHERE tenant_id=$1)::int cash,
              (SELECT count(*) FROM "CONTRA_DATA" WHERE tenant_id=$1)::int contra,
              (SELECT count(*) FROM "APR_DATA" WHERE tenant_id=$1)::int apr,
              (SELECT count(*) FROM "BAR_DETL" WHERE tenant_id=$1)::int bar,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ac,
              (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1)::int stock`,
    )
  )[0];
/** Where the shell shows the refusal: the pinned box, measured against the top bar and the action bar. */
const pinned = (page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll('[data-shell-message="pinned"]')];
    const element = boxes[0];
    const box = element?.getBoundingClientRect();
    const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    const bar = document.querySelector('.voucher-actions')?.getBoundingClientRect().top;
    const floor = Math.min(bar ?? window.innerHeight, window.innerHeight);
    const content = document.querySelector('main.content');
    return {
      count: boxes.length,
      text: (element?.textContent ?? '').trim(),
      atTop: Boolean(box && Math.abs(box.top - top) <= 1),
      whole: Boolean(
        box && box.bottom <= floor + 1 && box.right <= document.documentElement.clientWidth + 1,
      ),
      room: Boolean(content?.hasAttribute('data-shell-message-open')),
    };
  });
async function pinnedRefusal(page) {
  await page.locator('[data-shell-message="pinned"]').waitFor({ timeout: 8000 });
  await page.waitForTimeout(150);
  return pinned(page);
}
const shown = (facts) =>
  `pinned ${facts.count}, at the top ${facts.atTop}, whole ${facts.whole}, room made ${facts.room}`;
const SHOWN = 'pinned 1, at the top true, whole true, room made true';
/** The API answer of a save, waited for while `act` runs. */
async function answerOf(page, pattern, act) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        pattern.test(new URL(r.url()).pathname) && ['POST', 'PUT'].includes(r.request().method()),
    ),
    act(),
  ]);
  return { status: response.status(), message: (await response.json().catch(() => ({}))).message };
}
const pressSave = (page) => page.keyboard.press('Alt+s');
async function pickAccount(page, input, code) {
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
async function openSales(ctx) {
  const page = await open(ctx, '/txn/sales');
  // B100: a new bill holds no tax until the book's tax list answers (components/SaleTaxField.tsx).
  await page.waitForFunction(
    () => (document.querySelector('select[aria-label="Tax"]')?.options.length ?? 0) > 1,
  );
  return page;
}
const salesParty = (page) => page.getByPlaceholder('search accounts… (F1)').first();
const gridCell = (page, row, column) =>
  page.locator(`[data-grid-row="${row}"][data-grid-column="${column}"] input`).first();

// --- B121: Enter from the date, per screen ------------------------------------------------------------------
/** [slug, route, the controls Enter reaches from the date, desktop source]. */
const DATE_FLOWS = [
  [
    'sales',
    '/txn/sales',
    ['Ref No', 'Party Code'],
    'TR_SALE.cs:17136-17160, :19450-19457; TabIndex Ref No 2 (:5262), party 3 (:5113)',
  ],
  [
    'purchase',
    '/txn/purchase',
    ['Ref No', 'Party Code'],
    'TR_PURC.cs:14441-14473, :15664-15671; TabIndex Ref No 2 (:4638), party 3 (:4506)',
  ],
  [
    'sales-quotation',
    '/txn/sales-quotation',
    ['Ref No', 'Party Code'],
    'TR_SALE on the SL QUOT book (MDI_FORM.cs:8218-8229): TR_SALE.cs:17136-17160, :19450-19457',
  ],
  [
    'purchase-quotation',
    '/txn/purchase-quotation',
    ['Ref No', 'Party Code'],
    'TR_PURC on the PR QUOT book (MDI_FORM.cs:8230-8241): TR_PURC.cs:14441-14473, :15664-15671',
  ],
  [
    'consi-purchase',
    '/txn/consi-purchase',
    ['Ref No', 'Party Code'],
    'TR_PR_SL_UAE.cs:8921-8954, :10148-10155 Tab on to tAcCode (TabIndex 9, :3671); the UAE rate boxes between are not on the web and Consi No is hidden and read-only (:4304-4312)',
  ],
  [
    'repair-customer-issue',
    '/txn/repair-customer-issue',
    ['Ref No', 'Customer'],
    'TR_REP_REC.cs:5242-5266, :6165-6172; TabIndex Ref No 2 (:2512), party 3 (:2380), Employe 11 (:2415)',
  ],
  [
    'repair-karigar-issue',
    '/txn/repair-karigar-issue',
    ['Ref No', 'Karigar'],
    'TR_REP_REC on the KRREP ISSUE book (MDI_FORM.cs:9200-9205): TR_REP_REC.cs:5242-5266, :6165-6172, :2512, :2380',
  ],
  [
    'repair-karigar-receipt',
    '/txn/repair-karigar-receipt',
    ['Ref No', 'Karigar'],
    'TR_REP_REC on the KRREP RECEIPT book (MDI_FORM.cs:9212-9217): TR_REP_REC.cs:5242-5266, :6165-6172, :2512, :2380',
  ],
  [
    'repair-receipt',
    '/txn/repair-receipt',
    ['Ref No', 'Party'],
    'TR_REP_REC on the CUSTREP RECEIPT book (MDI_FORM.cs:9188-9193): TR_REP_REC.cs:5242-5266, :6165-6172, :2512, :2380',
  ],
  [
    'physical-stock',
    '/txn/physical-stock',
    ['Scan tag'],
    'TR_PHYSTK.cs:4379-4390: a valid date opens grid row 1 at TagNo (cTagNo = 1, :228, :2004); the web enters a tag in Scan tag',
  ],
  [
    'stone-dm-cf',
    '/txn/stone-dm-cf',
    ['Tag filter'],
    'TR_PHYSTK on the SF PRINT book (MDI_FORM.cs:8740-8751): the date opens grid row 1 at TagNo (TR_PHYSTK.cs:4379-4390); the web brings a tag in through Tag filter',
  ],
];

function dateFlowCase([slug, route, steps, source]) {
  return C(
    `date-enter.${slug}`,
    'T17',
    'read-only',
    `B121. ${source}. Enter never saves.`,
    async (ctx) => {
      const page = await open(ctx, route);
      const seen = writes(page);
      const date = page.locator('.voucher-chrome input[aria-label="Date"]');
      await date.focus();
      const reached = ['Date'];
      for (let i = 0; i < steps.length; i++) reached.push(await pressAndFollow(page, 'Enter'));
      await page.waitForTimeout(300);
      const observation = `${reached.join(' → ')}; writes: ${seen.length}`;
      const expected = `${['Date', ...steps].join(' → ')}; writes: 0`;
      assert.equal(observation, expected);
      return { observation, expected };
    },
  );
}

// --- U101: the strip hosts in the Lite edition (lib/liteMenus.ts) ---------------------------------------------------
const STRIP_HOSTS = [
  '/txn/sales',
  '/txn/purchase',
  '/txn/tag-opening',
  '/txn/item-opening',
  '/txn/tag-print',
  '/masters/books',
  '/masters/party',
  '/masters/items',
  '/masters/groups',
  '/masters/taxes',
  '/masters/employees',
  '/masters/addresses',
  '/masters/products',
  '/masters/auto-item',
];
async function stripFacts(page) {
  // Some screens rewrite their own address after they load (Tag Opening adds its mode), so let the page settle first.
  await settle(page);
  const strip = page.locator('nav.form-key-hints');
  await strip.waitFor();
  await page.waitForFunction(() =>
    document.querySelector('nav.form-key-hints')?.hasAttribute('data-fitted'),
  );
  const more = strip.getByRole('button', { name: 'More shortcuts', exact: true });
  if ((await more.count()) > 0 && (await more.isVisible())) await more.click();
  const facts = await page.evaluate(() => {
    const nav = document.querySelector('nav.form-key-hints');
    const box = nav.getBoundingClientRect();
    const keys = [...nav.querySelectorAll('button[aria-label]')]
      .filter((b) => /^(Ctrl\+)?F\d+: /.test(b.getAttribute('aria-label')))
      .filter((b) => b.getClientRects().length > 0);
    const clipped = keys.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.right > box.right + 1 && !b.closest('[data-form-key-list]');
    }).length;
    return {
      oneRow: box.height <= 32,
      clipped: clipped + (nav.scrollWidth > nav.clientWidth + 1 ? 1 : 0),
      keys: new Set(keys.map((b) => b.getAttribute('aria-label').split(':')[0])).size,
    };
  });
  // Close the list with its own button: Esc is also a screen key (Tag Opening leaves the screen on Esc).
  if ((await more.count()) > 0 && (await more.isVisible())) await more.click();
  return `one row ${facts.oneRow}, clipped ${facts.clipped}, accelerators ${facts.keys}/${stripKeys()}`;
}
const stripOk = () => `one row true, clipped 0, accelerators ${stripKeys()}/${stripKeys()}`;

// --- WP-S4A: U02 fit, U04/U102 one action bar, U08 typed dates, U104 first focus, at 1366x768 --------------------
/**
 * [slug, route, fits, first focus]. `fits`: the work area has no vertical scroll (U02). WP-L1 laid the big voucher
 * screens out as the desktop forms (`desk-form` in globals.css), so every screen here fits; `grid-box.*` below checks
 * that an item grid scrolls inside its own box. `focus` is the caption of the
 * box the desktop form focuses on load (null: not asserted here).
 */
const CHROME_SCREENS = [
  ['contra', '/txn/contra', true, null, 'TR_CONTRA.cs:1155-1208'],
  ['fine-jv', '/txn/fine-jv', true, null, 'TR_CONTRA.cs:1155-1208 (Fine JV is the Contra form)'],
  ['item-opening', '/txn/item-opening', true, null, 'TR_ITM_OPBL.cs:617-670'],
  ['order-cancel', '/txn/order-cancel', true, null, 'TR_SALE.cs:4883-4936 (same bar)'],
  ['receipt', '/txn/receipt', true, null, 'TR_CASH.cs (the voucher bar)'],
  ['payment', '/txn/payment', true, null, 'TR_CASH.cs (the voucher bar)'],
  [
    'sales-order',
    '/txn/sales-order',
    true,
    'Vch No',
    'TR_SALE_ORD.cs:2862-2915; focus :8361 CurActCtrl = tVchNo, :9986 Activated',
  ],
  ['tour', '/txn/tour', true, null, 'TR_APR_ISU.cs:6430-6445 (the voucher bar)'],
  ['tour-return', '/txn/tour-return', true, null, 'TR_APR_ISU.cs (Approval Rtn is the same form)'],
  ['year-create', '/masters/year-create', true, null, 'MS_YEAR.cs:592-657 PnlBotam'],
  [
    'company',
    '/masters/companies',
    true,
    'Co Name',
    'MS_COMPANY.cs (the form bar, U246; focus :5752, :6448 tCoName)',
  ],
  ['tag-print', '/txn/tag-print', true, null, 'UT_TAG_PRINT.cs (the form bar)'],
  [
    'hallmark-sale',
    '/txn/hallmark-sale',
    true,
    null,
    'TR_SALE_HM.cs (the voucher bar, :4877-4936 layout)',
  ],
  ['purchase-return', '/txn/purchase-return', true, null, 'TR_KR_ISU.cs (the voucher bar)'],
  [
    'sale-return',
    '/txn/sale-return',
    true,
    null,
    'TR_SALE_RTN.cs (the voucher bar; MSG 1158x84 :2542, MSG_PR 1159x86 :2676, MSG2_TOTAL 541x185 :2671)',
  ],
  ['wholesale-sale', '/txn/wholesale-sale', true, null, 'TR_WH_SALE.cs (the voucher bar)'],
  [
    'stock-adjust',
    '/txn/stock-adjust',
    true,
    'Vch No',
    'TR_TAG_CAN.cs (Stock Adjust, the voucher bar; focus :4649, :4735 tVchNo)',
  ],
  [
    'tag-cancel',
    '/txn/tag-cancel',
    true,
    'Vch No',
    'TR_TAG_CAN.cs (the voucher bar; focus :4649, :4735 tVchNo)',
  ],
  ['tag-opening', '/txn/tag-opening', true, null, 'TR_TAG_OPBL.cs (the voucher bar)'],
  ['ac-opbl', '/txn/ac-opbl', true, 'Party Code', 'TR_AC_OPBL.cs:2248 focus Party Code'],
  ['daily-rate', '/txn/daily-rate', true, 'Vch Date', 'MS_RATE.cs:1749 focus the date'],
];
async function chromeFacts(page) {
  return page.evaluate(() => {
    const main = document.querySelector('main.content') || document.body;
    const visible = (b) => b.offsetParent !== null || getComputedStyle(b).position === 'fixed';
    const buttons = [...main.querySelectorAll('button')].filter(visible);
    const saves = buttons.filter((b) =>
      /^(Save|Update|Create Year)\b/.test((b.textContent || '').trim()),
    );
    const bar = main.querySelector('.voucher-actions');
    const active = document.activeElement;
    const caption =
      active && active !== document.body
        ? active.closest('.field')?.querySelector('label')?.textContent?.trim() ||
          document.querySelector(`label[for="${active.id}"]`)?.textContent?.trim() ||
          active.getAttribute('aria-label') ||
          active.tagName
        : '(nothing)';
    return {
      vScroll: Math.max(0, main.scrollHeight - main.clientHeight),
      saves: saves.map((b) => (b.textContent || '').trim()),
      saveInBar: saves.every((b) => bar?.contains(b)),
      mnemonics: bar
        ? [...bar.querySelectorAll('[data-mnemonic]')].map((b) => b.dataset.mnemonic)
        : [],
      nativeDates: main.querySelectorAll('input[type="date"]').length,
      caption,
    };
  });
}
/**
 * U02 (WP-L1): screens whose bar, date box and focus are checked elsewhere (the sales-invoice and purchase-invoice
 * modules), so only their fit is asserted here: the desktop form layout (`desk-form` in globals.css) at 1366x768.
 */
const FIT_ONLY_SCREENS = [
  [
    'sales',
    '/txn/sales',
    'TR_SALE.cs:4814-5277 InitializeComponent (MSG 1162x108 grid, MSG2_TOTAL 441x323)',
  ],
  [
    'purchase',
    '/txn/purchase',
    'TR_PURC.cs InitializeComponent (MSG 1158x108 :4452, MSG_PR 1156x85 :4586, MSG2_TOTAL 441x225 :4581)',
  ],
];
const fitCase = (slug, route, source) =>
  C(
    `chrome.fits-1366x768.${slug}`,
    'T17',
    'read-only',
    `U02. ${source}: at 1366x768 the work area of an empty form does not scroll vertically`,
    async (ctx) => {
      const page = await open(ctx, route);
      const facts = await chromeFacts(page);
      const observation = `vertical scroll ${facts.vScroll <= 2 ? 'none' : facts.vScroll + 'px'}`;
      const expected = 'vertical scroll none';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return { observation, expected };
    },
  );
const fitOnlyCases = FIT_ONLY_SCREENS.map(([slug, route, source]) => fitCase(slug, route, source));
/** The heights of the form's blocks (top/height), for a failing fit case's message. */
const blockHeights = (page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.desk-form > *, form.desk-order > *, .desk-split > *, .desk-left > *',
      ),
    ]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}:${Math.round(r.top)}/${Math.round(r.height)}`;
      })
      .join(' '),
  );
/**
 * U02 (Win(2) round 4, V11-01): Sales fits in every state, not only once the book is chosen. With more than one SALES
 * book the form opens with no book (BookSelect picks none), and after a save the "Saved" note and the saved bill's print
 * (BtnPrint_Click after the save, TR_SALE.cs:16263-16264) open over the form as the desktop's print window does.
 */
const salesStateFitCases = [
  C(
    'chrome.sales-upi-row-clear-of-totals',
    'T17',
    'read-only',
    'U486. TR_SALE.cs:6627-7029 MSG_UPI: at 1366x768 no box of a UPI row stands over the totals list beside it',
    async (ctx) => {
      const page = await openSales(ctx);
      await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
      await page.getByLabel('UPI Amt line 1', { exact: true }).waitFor();
      await ctx.shot(page, 'sales-upi-row');
      const over = await page.evaluate(() => {
        const left = document.querySelector('.sale-totals').getBoundingClientRect().left;
        return [...document.querySelectorAll('input[aria-label^="UPI "][aria-label$="line 1"]')]
          .filter((box) => box.getBoundingClientRect().right > left)
          .map((box) => box.getAttribute('aria-label'));
      });
      assert.deepEqual(over, []);
      return {
        observation: 'the five UPI boxes end before the totals list',
        expected: { over: [] },
      };
    },
  ),
  C(
    'chrome.fits-1366x768.sales-no-book',
    'T17',
    'read-only',
    'U02. TR_SALE.cs:4814-5277 InitializeComponent: the form is the same size before a book is chosen (CurBookHelp("SALES"), MDI_FORM.cs:7918-7919); at 1366x768 the work area does not scroll with no book',
    async (ctx) => {
      const page = await openSales(ctx);
      await page.getByRole('combobox', { name: 'Configured book', exact: true }).selectOption('');
      await settle(page);
      const facts = await chromeFacts(page);
      await ctx.shot(page, 'fits-sales-no-book');
      const observation = `book none; vertical scroll ${facts.vScroll <= 2 ? 'none' : facts.vScroll + 'px'}`;
      const expected = 'book none; vertical scroll none';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return { observation, expected };
    },
  ),
  C(
    'chrome.fits-1366x768.sales-after-save',
    'T17',
    'mutation',
    'U02. TR_SALE.cs:16263-16264: after the save CLEAR_DATA and BtnPrint_Click (the Print Menu over the form); at 1366x768 the "Saved" note opens over the form, the work area does not scroll and the note is whole in the window',
    async (ctx) => {
      const page = await openSales(ctx);
      const before = await footprint(ctx);
      await pickAccount(page, salesParty(page), PARTIES.local.code);
      // TR_SALE line A of salesInvoice.mjs: GLD22 10 g at 6123.45 with 237.5 making a gram.
      await gridCell(page, 0, 0).fill(ITEMS.gold.code);
      await gridCell(page, 0, 0).press('Escape');
      for (const [column, value] of [
        [2, '1'],
        [3, '10.25'],
        [4, '10'],
        [5, '91.6'],
        [6, '6123.45'],
        [7, '237.5'],
      ])
        await gridCell(page, 0, column).fill(value);
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
        ),
        pressSave(page),
      ]);
      assert.equal(response.status(), 201, await response.text());
      const { vchNo } = await response.json();
      const note = page.getByText(`Saved — Voucher #${vchNo}`, { exact: false });
      await note.waitFor();
      await closePrintMenu(page);
      await settle(page);
      const facts = await chromeFacts(page);
      const box = await note.boundingBox();
      const whole = Boolean(box && box.y >= 0 && box.y + box.height <= 768);
      await ctx.shot(page, 'fits-sales-after-save');
      const after = await footprint(ctx);
      const observation = `saved 201; note whole ${whole}; vertical scroll ${facts.vScroll <= 2 ? 'none' : facts.vScroll + 'px'}`;
      const expected = 'saved 201; note whole true; vertical scroll none';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return {
        observation,
        expected,
        database: { before, after },
        downstream: { vchNo, oneSaleMore: after.sl === before.sl + 1 },
      };
    },
  ),
];
/**
 * U281, U350: Wh Sales after the save. TR_WH_SALE clears the form (CLEAR_DATA, :13467-13482) and opens the Print Menu for
 * the saved voucher (BtnPrint_Click, :13438-13439, :13623) over the form, so the work area keeps its size. Rate Cut and
 * Wh Quotation share the form (components/WholesaleVoucherForm.tsx).
 */
const wholesaleStateFitCases = [
  C(
    'chrome.fits-1366x768.wholesale-after-save',
    'T17',
    'mutation',
    'U281. TR_WH_SALE.cs:13427, :13438-13439 (NextDm): after the save the Print Menu opens over the form; at 1366x768 it is whole in the window, the work area does not scroll, and Exit takes it away',
    async (ctx) => {
      const t = await seedWholesaleTag(ctx, { net: 5, touch: 92 });
      const { page } = await openWholesale(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      await settle(page);
      const before = await chromeFacts(page);
      const response = await sellWholesale(page, { tag: t.tag, cash: 1000, keepMenu: true });
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const panel = printMenu(page);
      await panel.waitFor();
      await settle(page);
      const facts = await chromeFacts(page);
      const box = await panel.boundingBox();
      const whole = Boolean(box && box.y >= 0 && box.y + box.height <= 768);
      await ctx.shot(page, 'fits-wholesale-after-save');
      await closePrintMenu(page);
      const scroll = (f) => (f.vScroll <= 2 ? 'none' : f.vScroll + 'px');
      const observation = `saved 201; scroll before ${scroll(before)}; menu whole ${whole}; vertical scroll ${scroll(facts)}`;
      const expected = 'saved 201; scroll before none; menu whole true; vertical scroll none';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return {
        observation,
        expected,
        database: { head: await wholesaleHeader(ctx, vchNo) },
        downstream: { vchNo },
      };
    },
  ),
  C(
    'c13.cash-party-under-the-company-code',
    'T01',
    'read-only',
    'C13: a voucher opens with the counter party under the code its company has: WALKIN in a company made on the web, 00045 in one with the desktop numbers (TR_SALE.cs:13986-13988); clearing the form brings the same one back',
    async (ctx) => {
      const seen = {};
      for (const [code, answer] of [
        ['WALKIN', null],
        ['00045', '00045'],
      ]) {
        for (const [route, clear] of [
          ['/txn/sales-quotation', 'New'],
          ['/txn/hallmark-sale', 'Cancel'],
        ]) {
          const { page } = await ctx.session();
          if (answer)
            await page.route(/\/api\/sales\/entry-helps$/, async (r) => {
              const response = await r.fetch();
              await r.fulfill({ json: { ...(await response.json()), cashParty: answer } });
            });
          await page.goto(route);
          const party = page.getByPlaceholder('search accounts… (F1)').first();
          for (let i = 0; i < 50 && (await party.inputValue()) !== code; i++)
            await page.waitForTimeout(100);
          seen[`${route} ${code}`] = await party.inputValue();
          await party.fill('ZZ');
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: clear, exact: true }).first().click();
          await page.waitForTimeout(300);
          seen[`${route} ${code}, cleared`] = await party.inputValue();
        }
      }
      for (const [name, party] of Object.entries(seen))
        assert.equal(party, name.match(/ (WALKIN|00045)/)[1], name);
      return { observation: JSON.stringify(seen), expected: { party: ['WALKIN', '00045'] } };
    },
  ),
  C(
    'chrome.fits-1366x768.wholesale-long-balances',
    'T17',
    'read-only',
    'U468. TR_WH_SALE.cs:4879-4881, :5434, :5895-5897 (NextDm): the item name stands over the grid beside Opening and Closing, its stock under the grid; with the figures of a busy party and item the heading stays one line, so the work area does not scroll at 1366x768 and the balances and the stock are whole',
    async (ctx) => {
      const { page } = await openWholesale(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      // Only the size of the figures is made: a party and an item of a shop that has traded for years.
      await page.route(/\/api\/party\/[^/]+\/balance/, async (route) => {
        const response = await route.fetch();
        const json = { ...(await response.json()), amount: -12345678.5, gold: 1234.567 };
        await route.fulfill({ response, json: { ...json, silver: 12345.678 } });
      });
      await page.route(/\/wholesale-sales\/entry-helps\?.*stockOf=/, async (route) => {
        const response = await route.fetch();
        const stock = { pcs: 1234, grossWt: 12785.8, netWt: 12748.8 };
        await route.fulfill({ response, json: { ...(await response.json()), stock } });
      });
      const party = page.getByLabel('Party', { exact: true });
      await party.fill(PARTIES.local.code);
      await party
        .locator('xpath=..')
        .getByText(PARTIES.local.code, { exact: true })
        .first()
        .waitFor();
      await party.press('Enter');
      const item = page.getByLabel('ItCode Issue line 1', { exact: true });
      await item.fill(ITEMS.gold.code);
      await item.locator('xpath=..').getByText(ITEMS.gold.code, { exact: true }).first().waitFor();
      await item.press('Enter');
      const stock = page.getByTestId('wholesale-sale-row-stock');
      await stock.filter({ hasText: 'N = 12748.80' }).waitFor();
      await settle(page);
      const scroll = (await chromeFacts(page)).vScroll;
      const whole = {};
      for (const name of ['opening-amount', 'closing-silver', 'row-stock'])
        whole[name] = await page.getByTestId(`wholesale-sale-${name}`).evaluate((el) => {
          const own = el.getBoundingClientRect();
          const panel = el.closest('.panel').getBoundingClientRect();
          return own.height < 24 && own.left >= panel.left && own.right <= panel.right;
        });
      await ctx.shot(page, 'fits-wholesale-long-balances');
      const observation = `scroll ${scroll}; whole ${JSON.stringify(whole)}`;
      const expected =
        'scroll 0; whole {"opening-amount":true,"closing-silver":true,"row-stock":true}';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return { observation, expected };
    },
  ),
  C(
    'chrome.fits-1366x768.wholesale-status-line',
    'T17',
    'mutation',
    'U287 (Win(2) round 6, V13-01). TR_WH_SALE.cs:13427, :13438-13439 (NextDm): the form never grows after a save or a load; at 1366x768 the green Saved / Loaded line sits in the fixed action bar, so the work area scrolls not even 2 px (it read 726/724) after Save, after Close and after Load, and the line is whole in the window',
    async (ctx) => {
      const t = await seedWholesaleTag(ctx, { net: 5, touch: 92 });
      const { page } = await openWholesale(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      await settle(page);
      const exact = async () => (await chromeFacts(page)).vScroll;
      const before = await exact();
      const response = await sellWholesale(page, { tag: t.tag, cash: 1000, keepMenu: true });
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const status = page.getByTestId('wholesale-sale-status');
      await status.filter({ hasText: `Saved voucher ${vchNo}` }).waitFor();
      await printMenu(page).waitFor();
      await settle(page);
      const saved = await exact();
      const lineBox = await status.boundingBox();
      const lineWhole = Boolean(lineBox && lineBox.y >= 0 && lineBox.y + lineBox.height <= 768);
      await ctx.shot(page, 'fits-wholesale-status-saved');
      await closePrintMenu(page);
      await settle(page);
      const closed = await exact();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await fillVoucherNo(page, String(Number(vchNo)));
      await page.getByLabel('Voucher No', { exact: true }).press('Enter');
      await status.filter({ hasText: `Loaded voucher ${vchNo}` }).waitFor();
      await settle(page);
      const loaded = await exact();
      await ctx.shot(page, 'fits-wholesale-status-loaded');
      const observation = `scroll before ${before}; after Save ${saved}; line whole ${lineWhole}; after Close ${closed}; after Load ${loaded}`;
      const expected =
        'scroll before 0; after Save 0; line whole true; after Close 0; after Load 0';
      assert.equal(observation, expected, `${observation}; ${await blockHeights(page)}`);
      return {
        observation,
        expected,
        database: { head: await wholesaleHeader(ctx, vchNo) },
        downstream: { vchNo },
      };
    },
  ),
];
/** U253, U254: the desktop's five-button bar (TR_SALE.cs:4877-4936) on Sales, Purchase and Sales Return at 1366x768. */
const DESKTOP_BAR_SCREENS = [
  ['sales', '/txn/sales', 'TR_SALE.cs:4877-4936'],
  ['purchase', '/txn/purchase', 'TR_PURC.cs (the same bar as TR_SALE.cs:4877-4936)'],
  ['sale-return', '/txn/sale-return', 'TR_SALE_RTN.cs:2422-2429 BtnDelete; :15059 BtnDelete_Click'],
];
const desktopBarCases = DESKTOP_BAR_SCREENS.map(([slug, route, source]) =>
  C(
    `chrome.desktop-bar.${slug}`,
    'T17',
    'read-only',
    `U253, U254. ${source}: at 1366x768 the one bottom bar has Print, Save, Cancel, Delete, Exit (Alt+P/S/C/D/X), inside the viewport, and the work area does not scroll`,
    async (ctx) => {
      const page = await open(ctx, route);
      const facts = await page.evaluate(() => {
        const bar = document.querySelector('main.content .voucher-actions');
        const box = bar?.getBoundingClientRect();
        return {
          keys: bar
            ? [...bar.querySelectorAll('[data-mnemonic]')].map((b) => b.dataset.mnemonic)
            : [],
          captions: bar ? [...bar.querySelectorAll('button')].map((b) => b.textContent.trim()) : [],
          bottom: box ? Math.round(box.bottom) : -1,
          height: window.innerHeight,
        };
      });
      const chrome = await chromeFacts(page);
      await ctx.shot(page, `desktop-bar-${slug}`);
      const observation = `keys ${facts.keys.join(',')}; captions ${facts.captions.filter((c) => /^(Print|Save|Cancel|Delete|Exit)$/.test(c)).join('|')}; bar inside viewport ${facts.bottom > 0 && facts.bottom <= facts.height}; scroll ${chrome.vScroll <= 2 ? 'none' : chrome.vScroll + 'px'}`;
      const expected =
        'keys print,save,cancel,delete,exit; captions Print|Save|Cancel|Delete|Exit; bar inside viewport true; scroll none';
      assert.equal(observation, expected);
      return { observation, expected };
    },
  ),
);
const chromeCases = CHROME_SCREENS.flatMap(([slug, route, fits, focus, source]) => [
  C(
    `chrome.one-bar-typed-date.${slug}`,
    'T17',
    'read-only',
    `U04, U102, U08. ${source}: one bar with Save, Cancel and Exit (Alt+S/C/X, the desktop's &Save &Cancel E&xit), no second differently named Save, no native date picker`,
    async (ctx) => {
      const page = await open(ctx, route);
      const facts = await chromeFacts(page);
      await ctx.shot(page, `chrome-${slug}`);
      const observation = `saves ${facts.saves.length} (${facts.saves.join('|')}) in bar ${facts.saveInBar}; bar keys ${['save', 'cancel', 'exit'].filter((k) => facts.mnemonics.includes(k)).join(',')}; native dates ${facts.nativeDates}`;
      const expected = `saves 1 (${facts.saves[0] ?? ''}) in bar true; bar keys save,cancel,exit; native dates 0`;
      assert.equal(observation, expected);
      assert.equal(facts.saves.length, 1);
      return { observation, expected };
    },
  ),
  ...(fits ? [fitCase(slug, route, source)] : []),
  ...(focus
    ? [
        C(
          `chrome.first-focus.${slug}`,
          'T17',
          'read-only',
          `U104. ${source}: the form opens with the cursor in ${focus}`,
          async (ctx) => {
            const page = await open(ctx, route);
            const facts = await chromeFacts(page);
            const observation = `focus ${facts.caption}`;
            const expected = `focus ${focus}`;
            assert.equal(observation, expected);
            return { observation, expected };
          },
        ),
      ]
    : []),
]);

/** [slug, route, the Voucher No box, the desktop's CLEAR_DATA]. */
const CANCEL_HOME = [
  ['sales', '/txn/sales', 'Voucher No', 'TR_SALE.cs:13840, :13989'],
  ['sales-return', '/txn/sale-return', 'Vch No', 'TR_SALE_RTN.cs:10007'],
  ['sales-order', '/txn/sales-order', 'Order number', 'TR_SALE_ORD.cs:8521'],
  ['wh-sales', '/txn/wholesale-sale', 'Voucher No', 'TR_WH_SALE.cs:12152'],
  ['tag-opening', '/txn/tag-opening', 'Voucher No', 'TR_TAG_OPBL.cs:10193'],
];
const cancelHomeCase = ([slug, route, box, source]) =>
  C(
    `cancel.voucher-no.${slug}`,
    'T17',
    'read-only',
    `B445. ${source}: Cancel is CLEAR_DATA, which ends with the cursor in Voucher No, for Alt+C in a field and for a click`,
    async (ctx) => {
      const page = await open(ctx, route);
      const after = async (act) => {
        await page
          .getByLabel(/^(Vch |Order )?date$/i)
          .first()
          .focus();
        await act();
        await settle(page);
        return focused(page);
      };
      const alt = await after(() => page.keyboard.press('Alt+c'));
      await ctx.shot(page, `cancel-voucher-no-${slug}`);
      const click = await after(() => page.locator('button[data-mnemonic="cancel"]').click());
      const observation = `after Alt+C ${alt}; after a click ${click}`;
      const expected = `after Alt+C ${box}; after a click ${box}`;
      assert.equal(observation, expected);
      return { observation, expected };
    },
  );

export const voucherShell = {
  feature: 'voucher-shell',
  title: 'Shared voucher shell: header Enter, save refusals at the top, F-key strip (WP-A2F)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/VoucherChrome.tsx',
    'web/apps/web/components/ActionBar.tsx',
    'web/apps/web/components/DesktopDateInput.tsx',
    'web/apps/web/components/FormKeys.tsx',
    'web/apps/web/components/GlobalFormKeys.tsx',
    'web/apps/web/components/ShellMessage.tsx',
    'web/apps/web/lib/voucherHeaderFlow.ts',
    'web/apps/web/lib/shellMessage.ts',
    'web/apps/web/lib/formKeyStrip.ts',
    'web/apps/web/lib/voucherMnemonics.ts',
    'web/apps/web/app/globals.css',
    'web/apps/web/app/(app)/txn/consi-purchase/page.tsx',
    'web/apps/web/app/(app)/txn/physical-stock/page.tsx',
    'web/apps/web/app/(app)/txn/stone-dm-cf/page.tsx',
    'web/apps/web/app/(app)/txn/repair-customer-issue/page.tsx',
    'web/apps/web/app/(app)/txn/repair-karigar-issue/page.tsx',
    'web/apps/web/app/(app)/txn/repair-karigar-receipt/page.tsx',
    'web/apps/web/app/(app)/txn/repair-receipt/page.tsx',
    'web/apps/api/src/modules/sales/sales.ts',
    'web/apps/api/src/modules/purchase/purchase.ts',
    'web/apps/web/test/features/modules/voucherShell.mjs',
    'web/apps/web/test/features/modules/approvalHelpers.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults' },
  cases: [
    // ---- T17: the header's Enter, on every VoucherChrome screen ----
    C(
      'date-enter.from-voucher-no',
      'T17',
      'read-only',
      'B121. TR_SALE.cs:17093-17096: Enter in the empty Voucher No runs DISPLAY_DATA, which focuses the date for a new voucher (:14850); the date then goes on to Ref No and the party (TR_SALE.cs:17136-17160, :19450-19457)',
      async (ctx) => {
        const page = await openSales(ctx);
        const seen = writes(page);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          undefined,
          { timeout: 5000 },
        );
        const reached = ['Voucher No'];
        for (let i = 0; i < 3; i++) reached.push(await pressAndFollow(page, 'Enter'));
        await page.waitForTimeout(300);
        const observation = `${reached.join(' → ')}; writes: ${seen.length}`;
        const expected = 'Voucher No → Date → Ref No → Party Code; writes: 0';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    ...DATE_FLOWS.map(dateFlowCase),
    ...CANCEL_HOME.map(cancelHomeCase),
    C(
      'header-enter.bank-desc-save',
      'T17',
      'read-only',
      'B121. TR_REP_REC: Bank Tabs on (tBankName_KeyDown SendKeys "{TAB}", TabIndex 12 → 13) and Vch Desc focuses Save (tVchDesc_KeyDown BtnSave.Focus(), TR_REP_REC.cs:5533-5543); Save is focused, not pressed',
      async (ctx) => {
        const page = await open(ctx, '/txn/repair-customer-issue');
        const seen = writes(page);
        await page.locator('.voucher-chrome input[placeholder="deposit bank"]').focus();
        const reached = [await focused(page)];
        for (let i = 0; i < 2; i++) reached.push(await pressAndFollow(page, 'Enter'));
        await page.waitForTimeout(300);
        const observation = `${reached.join(' → ')}; writes: ${seen.length}`;
        const expected = 'Bank → Vch Desc → Save; writes: 0';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),

    // ---- T06: a save refusal at the top of the work area (U100) ----
    C(
      'refusal.sales-no-party',
      'T06',
      'refusal',
      'U100. TR_SALE.cs:15076-15081: a blank party is refused with "Please Insert Party and try"; the refusal shows at the top of the work area, whole, and Esc puts it back',
      async (ctx) => {
        const page = await openSales(ctx);
        const before = await footprint(ctx);
        await salesParty(page).fill('');
        const answer = await answerOf(page, /^\/api\/sales$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const titleClear = await page.evaluate(() => {
          const message = document.querySelector('[data-shell-message="pinned"]');
          const title = document.querySelector('.voucher-title');
          return Boolean(
            message &&
            title &&
            title.getBoundingClientRect().top >= message.getBoundingClientRect().bottom - 1,
          );
        });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        const afterEsc = await pinned(page);
        // Esc only unpins: the screen stays open and its refusal box stays where the screen draws it.
        const stayed = new URL(page.url()).pathname === '/txn/sales';
        const kept = await page
          .locator('main.content .msg.err')
          .evaluateAll(
            (boxes, text) => boxes.filter((b) => b.textContent.trim() === text).length,
            NO_PARTY,
          );
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}; title not covered ${titleClear}; after Esc on the screen ${stayed}, refusal kept ${kept}, pinned ${afterEsc.count}`;
        const expected = `400 "${NO_PARTY}"; shown "${NO_PARTY}"; ${SHOWN}; title not covered true; after Esc on the screen true, refusal kept 1, pinned 0`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.sales-no-item',
      'T06',
      'refusal',
      'U100. TR_SALE.cs:15090-15094: after MSG_TOT_FILL a bill with no item value is refused with "Please Insert Item Value Nat Amount  = 0 and try", shown at the top',
      async (ctx) => {
        const page = await openSales(ctx);
        const before = await footprint(ctx);
        await pickAccount(page, salesParty(page), PARTIES.local.code);
        const answer = await answerOf(page, /^\/api\/sales$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}`;
        const expected = `400 "${SALE_NO_ITEM_VALUE}"; shown "${SALE_NO_ITEM_VALUE}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.purchase-no-party',
      'T06',
      'refusal',
      'U100. TR_PURC.cs:12845-12851: a blank party is refused with "Please Insert Party and try", shown at the top',
      async (ctx) => {
        const page = await open(ctx, '/txn/purchase');
        const before = await footprint(ctx);
        const answer = await answerOf(page, /^\/api\/purchases$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}`;
        const expected = `400 "${NO_PARTY}"; shown "${NO_PARTY}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.purchase-no-item',
      'T06',
      'refusal',
      'U100. TR_PURC.cs:12897-12904: after MSG_TOT_FILL a voucher with no item value is refused with "Please Insert Party Entry And Try.....", shown at the top',
      async (ctx) => {
        const page = await open(ctx, '/txn/purchase');
        const before = await footprint(ctx);
        await pickAccount(
          page,
          page.getByPlaceholder('search accounts… (F1)').first(),
          PARTIES.local.code,
        );
        const answer = await answerOf(page, /^\/api\/purchases$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}`;
        const expected = `400 "${PURCHASE_NO_ITEM_VALUE}"; shown "${PURCHASE_NO_ITEM_VALUE}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.cash-bank',
      'T06',
      'refusal',
      'U100. TR_CASH.cs:2937: a receipt dated before the year opens is refused with "You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...", shown at the top',
      async (ctx) => {
        const [{ op }] = await ctx.rows(
          `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
        );
        const day = new Date(`${op}T00:00:00Z`);
        day.setUTCDate(day.getUTCDate() - 1);
        const page = await open(ctx, '/txn/receipt');
        const before = await footprint(ctx);
        await page.getByLabel('Voucher date', { exact: true }).fill(day.toISOString().slice(0, 10));
        await pickAccount(
          page,
          page.getByLabel('Line 1 party', { exact: true }),
          PARTIES.local.code,
        );
        await page.getByLabel('Line 1 amount', { exact: true }).fill('900');
        const answer = await answerOf(page, /^\/api\/(receipts|payments)\/multi$/, () =>
          pressSave(page),
        );
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}`;
        const expected = `400 "${DATE_OUTSIDE_YEAR}"; shown "${DATE_OUTSIDE_YEAR}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.contra',
      'T06',
      'refusal',
      'U100. TR_CONTRA.cs:2692-2697: unequal Dr and Cr totals are refused with "You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....", shown at the top',
      async (ctx) => {
        const page = await open(ctx, '/txn/contra');
        const before = await footprint(ctx);
        for (const [row, crdr, account, amount] of [
          [1, 'DR', 'BANK', '3000'],
          [2, 'CR', 'CASH', '2500'],
        ]) {
          if (!(await page.getByLabel(`Account row ${row}`, { exact: true }).count()))
            await newRow(page);
          if (row === 1)
            await page.getByLabel(`Dr/Cr row ${row}`, { exact: true }).selectOption(crdr);
          const picker = page.getByLabel(`Account row ${row}`, { exact: true });
          await picker.fill(account);
          const option = picker.locator('xpath=..').getByText(account, { exact: true }).first();
          await option.waitFor();
          await option.dispatchEvent('mousedown');
          await page.getByLabel(`Amount row ${row}`, { exact: true }).fill(amount);
        }
        await pressSave(page);
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `shown "${facts.text}"; ${shown(facts)}`;
        const expected = `shown "${UNEQUAL}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.fine-jv',
      'T06',
      'refusal',
      'U100. TR_CONTRA.cs:2692-2697 (the Fine JV form): unequal fine totals are refused with "You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....", shown at the top',
      async (ctx) => {
        const page = await open(ctx, '/txn/fine-jv');
        const before = await footprint(ctx);
        // The grid is filled as the Fine Jv module fills it (fineJvShared.mjs), so a change to the screen is made in one
        // place. TR_CONTRA.cs:1530-1545 and :1625-1631: the operator chooses row 1's side; every later row is read-only
        // and holds the other side, which fillGrid reads back and asserts (row 2 must show CR).
        await fillGrid(page, [
          { crdr: 'DR', code: PARTIES.local.code, fine: '5' },
          { crdr: 'CR', code: PARTIES.interState.code, fine: '4' },
        ]);
        const answer = await answerOf(page, /^\/api\/fine-jv$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `${answer.status} "${answer.message}"; shown "${facts.text}"; ${shown(facts)}`;
        const expected = `400 "${UNEQUAL}"; shown "${UNEQUAL}"; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.approval-then-loaded',
      'T06',
      'refusal',
      'U100. TR_APR_ISU.cs:6055-6060: a tag without a party is refused with "Please Insert Party and try", shown at the top; when the same status box then turns into "Loaded voucher …" the shell lets it go',
      async (ctx) => {
        const issued = await createIssue(ctx, (await seedApprovalTag(ctx, 'VSA')).tag);
        const tag = await seedApprovalTag(ctx, 'VSB');
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await footprint(ctx);
        await label(page, 'Vch Date').fill(APPROVAL_DAY);
        const tagInput = label(page, 'TagNo line 1');
        await tagInput.fill(tag.tag);
        await tagInput.locator('xpath=..').getByText(tag.tag, { exact: false }).first().waitFor();
        await tagInput.press('Enter');
        const response = await saveApproval(page);
        const message = (await response.json().catch(() => ({}))).message;
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        assert.equal((await tagState(ctx, tag.tag)).balance, 1, 'the tag is still in stock');
        await reopenApproval(page, 'issue', issued.voucherNo);
        const loaded = await pinned(page);
        const observation = `${response.status()} "${message}"; shown "${facts.text}"; ${shown(facts)}; after the load pinned ${loaded.count}, room made ${loaded.room}`;
        const expected = `400 "${NO_PARTY}"; shown "${NO_PARTY}"; ${SHOWN}; after the load pinned 0, room made false`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    ...[
      [
        'sale-return',
        '/txn/sale-return',
        /^\/api\/sales-returns$/,
        'U100. The Sales Return save refusal shows at the top, with the text the server sent (the return writer words its own refusals, WP-T2)',
      ],
      [
        'tag-opening',
        '/txn/tag-opening',
        /^\/api\/stock\/tag-opening$/,
        'U100. The Tag Opening save refusal shows at the top, with the text the server sent (the tag writer words its own refusals, WP-M2)',
      ],
    ].map(([slug, route, api, source]) =>
      C(`refusal.${slug}`, 'T06', 'refusal', source, async (ctx) => {
        const page = await open(ctx, route);
        const before = await footprint(ctx);
        const answer = await answerOf(page, api, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        assert.equal(answer.status, 400);
        assert.ok(answer.message, 'the server names the refusal');
        // The independent source of the text is the server's answer; the shell must show it whole, unchanged.
        const observation = `${answer.status}; shown is the server's text ${facts.text === answer.message}; ${shown(facts)}`;
        const expected = `400; shown is the server's text true; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      }),
    ),
    C(
      'refusal.sales-order',
      'T06',
      'refusal',
      'U100. The Sales Order screen refuses a save without a customer before calling the server; the refusal shows at the top (its text is the screen’s own, WP-T3)',
      async (ctx) => {
        const page = await open(ctx, '/txn/sales-order');
        const seen = writes(page);
        const before = await footprint(ctx);
        await pressSave(page);
        const facts = await pinnedRefusal(page);
        const after = await footprint(ctx);
        assert.deepEqual(after, before, 'nothing written');
        const observation = `writes ${seen.length}; text shown ${facts.text.length > 0}; ${shown(facts)}`;
        const expected = `writes 0; text shown true; ${SHOWN}`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'refusal.cleared-by-the-next-save',
      'T06',
      'mutation',
      'U100. The refusal stays at the top until the screen clears it: after a good save the refusal is gone, the work area gives back its room and the "Saved" note is not pinned',
      async (ctx) => {
        const page = await openSales(ctx);
        await pickAccount(page, salesParty(page), PARTIES.local.code);
        const refused = await answerOf(page, /^\/api\/sales$/, () => pressSave(page));
        const facts = await pinnedRefusal(page);
        const before = await footprint(ctx);
        // TR_SALE line A of salesInvoice.mjs: GLD22 10 g at 6123.45 with 237.5 making a gram.
        await gridCell(page, 0, 0).fill(ITEMS.gold.code);
        await gridCell(page, 0, 0).press('Escape');
        for (const [column, value] of [
          [2, '1'],
          [3, '10.25'],
          [4, '10'],
          [5, '91.6'],
          [6, '6123.45'],
          [7, '237.5'],
        ])
          await gridCell(page, 0, column).fill(value);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
          ),
          pressSave(page),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const { vchNo } = await response.json();
        await page.getByText(`Saved — Voucher #${vchNo}`, { exact: false }).waitFor();
        const afterSave = await pinned(page);
        const after = await footprint(ctx);
        const legs = await ctx.rows(
          `SELECT coalesce(sum("DR_AMT"),0)::float dr, coalesce(sum("CR_AMT"),0)::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          String(vchNo).padStart(5, '0'),
        );
        const balanced = legs[0].dr > 0 && Math.abs(legs[0].dr - legs[0].cr) < 0.005;
        const observation = `refused ${refused.status} "${refused.message}" (${shown(facts)}); saved ${response.status()}; then pinned ${afterSave.count}, room made ${afterSave.room}; one sale more ${after.sl === before.sl + 1}; ledger balanced ${balanced}`;
        const expected = `refused 400 "${SALE_NO_ITEM_VALUE}" (${SHOWN}); saved 201; then pinned 0, room made false; one sale more true; ledger balanced true`;
        assert.equal(observation, expected);
        return {
          observation,
          expected,
          database: { before, after },
          downstream: { vchNo, ledger: legs[0], balanced },
        };
      },
    ),
    C(
      'refusal.delete-pinned-before-question',
      'T06',
      'refusal',
      'B377. TR_WH_SALE.cs:13515-13523 (and TR_SALE.cs:16124-16130): Delete without the right answers "You Have No Rights....." before any question; the shell pins it at the top of the work area after the bar\'s Delete as after a save, so it is read at 1366x768 without scrolling (Z1 found it below the window, y 770)',
      async (ctx) => {
        const t = await seedWholesaleTag(ctx, { net: 5, touch: 92 });
        const { page } = await openWholesale(ctx);
        const sold = await sellWholesale(page, { tag: t.tag, cash: 1000 });
        assert.equal(sold.status(), 201, await sold.text());
        const vchNo = String((await sold.json()).vchNo).padStart(5, '0');
        const before = await wholesaleHeader(ctx, vchNo);
        // e2eprint may open Wh Sales and edit, never delete or print (catalogue.mjs).
        const viewer = await openWholesale(ctx, as(USERS.printViewer.user));
        await viewer.page.setViewportSize({ width: 1366, height: 768 });
        const asked = collectQuestions(viewer.page);
        await fillVoucherNo(viewer.page, String(Number(vchNo)));
        await viewer.page.getByLabel('Voucher No', { exact: true }).press('Enter');
        await viewer.page
          .getByTestId('wholesale-sale-status')
          .filter({ hasText: `Loaded voucher ${vchNo}` })
          .waitFor();
        const sent = viewer.session.requests.length;
        await viewer.page.locator('.voucher-actions [data-mnemonic="delete"]').click();
        const seen = await readablePinnedRefusal(viewer.page, 'You Have No Rights.....');
        const deletes = viewer.session.requests.slice(sent).filter((r) => r.method === 'DELETE');
        const after = await wholesaleHeader(ctx, vchNo);
        assert.deepEqual(asked, [], 'no question before the right is checked');
        assert.deepEqual(deletes, [], 'no delete request');
        assert.deepEqual(after, before, 'the voucher stays');
        return {
          observation: `"${seen.text}" pinned at y ${seen.top}-${seen.bottom}; questions ${asked.length}; deletes ${deletes.length}`,
          expected:
            'You Have No Rights..... pinned in view, no question, no request; voucher unchanged',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.not-pinned-without-save',
      'T06',
      'read-only',
      'U100 is scoped to save refusals: a message after another button (Load of a voucher that is not there) stays where the screen draws it',
      async (ctx) => {
        const page = await openSales(ctx);
        await fillVoucherNo(page, '99999');
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page.locator('main.content .msg.err').first().waitFor();
        await page.waitForTimeout(300);
        const facts = await pinned(page);
        const observation = `pinned ${facts.count}, room made ${facts.room}`;
        const expected = 'pinned 0, room made false';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),

    // ---- T01: the F-key strip (U101) ----
    C(
      'strip.fits-1366',
      'T01',
      'read-only',
      'U101. Every Lite screen with the strip, at 1366x768: one row, nothing clipped, all 18 desktop accelerators reachable in the row or under More (MDI_FORM.cs:12458-12530, MenuShort MDI_FORM.cs:5542-5627)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const facts = [];
        for (const path of STRIP_HOSTS) {
          await page.goto(path);
          facts.push(`${path}: ${await stripFacts(page)}`);
        }
        const observation = facts.join('; ');
        const expected = STRIP_HOSTS.map((path) => `${path}: ${stripOk()}`).join('; ');
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'strip.fits-1512',
      'T01',
      'read-only',
      'U101. The QA report size, 1512x982: Sales and Books keep one row, nothing clipped, all 18 accelerators reachable',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1512, height: 982 });
        const facts = [];
        for (const path of ['/txn/sales', '/masters/books']) {
          await page.goto(path);
          facts.push(`${path}: ${await stripFacts(page)}`);
        }
        const observation = facts.join('; ');
        const expected = ['/txn/sales', '/masters/books']
          .map((path) => `${path}: ${stripOk()}`)
          .join('; ');
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'strip.more-runs-shortcut',
      'T17',
      'read-only',
      'U101. A shortcut under More still runs: Ctrl+F8 opens the bank receipt (MDI_FORM.cs:12458-12530)',
      async (ctx) => {
        const page = await openSales(ctx);
        const strip = page.locator('nav.form-key-hints');
        await page.waitForFunction(() =>
          document.querySelector('nav.form-key-hints')?.hasAttribute('data-fitted'),
        );
        await strip.getByRole('button', { name: 'More shortcuts', exact: true }).click();
        await page.getByRole('button', { name: 'Ctrl+F8: Bank receipt', exact: true }).click();
        await page.waitForURL('**/txn/receipt?mode=BANK', { timeout: 5000 });
        await page
          .getByRole('option', { name: /Bank Received/ })
          .first()
          .waitFor({ state: 'attached' });
        assert.equal(new URL(page.url()).search, '?mode=BANK');
        return {
          observation: 'More → Ctrl+F8 opened the bank receipt',
          expected: 'More → Ctrl+F8 opened the bank receipt',
        };
      },
    ),
    C(
      'strip.lite-shortcuts',
      'T17',
      'read-only',
      'U424. Lite hides F11 Rojmel and Ctrl+F2 Order Zoom (MDI_FORM.cs:11169, :5559) and those keys and Ctrl+F12 open nothing (:14053, :14653, :14157); F3 still opens the Stock Report',
      async (ctx) => {
        const page = await openSales(ctx);
        // The test server has no edition gate: this page is told it runs Lite, as a shop's server says it.
        await page.route('**/api/me', async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            json: { ...(await response.json()), edition: { code: 'L', name: 'Lite', beta: false } },
          });
        });
        await page.reload();
        await page.waitForFunction(() =>
          document.querySelector('nav.form-key-hints')?.hasAttribute('data-fitted'),
        );
        const keys = await page
          .locator('nav.form-key-hints [data-form-key]')
          .evaluateAll((all) => all.map((button) => button.getAttribute('data-form-key')));
        for (const key of ['F11', 'Control+F2', 'Control+F12']) await page.keyboard.press(key);
        await page.waitForTimeout(500);
        assert.equal(new URL(page.url()).pathname, '/txn/sales');
        await page.keyboard.press('F3');
        await page.waitForURL('**/reports/stock-report', { timeout: 5000 });
        const plain = ['F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F12'];
        const expected = [...plain, 'Ctrl+F1', 'Ctrl+F8', 'Ctrl+F9', 'Ctrl+F11'];
        assert.deepEqual(keys, expected);
        return { observation: `shortcuts of a Lite shop: ${keys.join(', ')}`, expected };
      },
    ),

    // ---- WP-S4A: the action bar, typed dates, fit and first focus of the transaction screens ----
    ...chromeCases,
    ...fitOnlyCases,
    ...salesStateFitCases,
    ...wholesaleStateFitCases,
    ...desktopBarCases,
    ...lastUiLeftoverCases({ C, open, focused }),

    // ---- groups the shell has no part in ----
    ...[
      [
        'field-route',
        'T02',
        'The shell carries no business field: the screen sends what its boxes hold.',
      ],
      ['formula', 'T03', 'No business arithmetic in the header, the message area or the strip.'],
      [
        'lookup',
        'T04',
        'No lookup of its own; the screens and LookupPicker own them (shared-lookup module).',
      ],
      ['children', 'T05', 'No child rows.'],
      [
        'create',
        'T07',
        'The shell creates nothing; the screens save (their modules hold the write sets).',
      ],
      ['reopen', 'T08', 'No record to reopen.'],
      ['edit', 'T09', 'No record to edit.'],
      ['delete', 'T10', 'No record to delete.'],
      ['rights', 'T11', "The shell checks no right; the screens' routes do."],
      ['concurrency', 'T12', 'No record, so no concurrent save.'],
      ['retry', 'T13', 'No request of its own to retry.'],
      ['rollback', 'T14', 'No transaction of its own.'],
      ['history', 'T15', 'No setting is read by the shell.'],
      ['output', 'T16', 'No report or print.'],
      [
        'journey',
        'T18',
        'The header, the message area and the strip are steps of every voucher journey of the screen modules.',
      ],
    ].map(([name, group, reason]) =>
      notApplicable(
        name,
        group,
        'WP-A2F shared shell (components/VoucherChrome.tsx, ShellMessage.tsx, FormKeys.tsx)',
        reason,
      ),
    ),
  ],
};
