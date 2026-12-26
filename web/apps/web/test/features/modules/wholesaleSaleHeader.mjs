import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { pick, value } from '../fixtures/pickers.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * Feature: Transaction → Wh Sales, the header's Enter order, its West % box and the Employee / Conv % a new
 * voucher opens with (WP-T4G, U237, B219). The cases live apart from wholesaleSale.mjs, which hands over its
 * case builder and opener (the Party box itself is wholesaleSaleParty.mjs).
 *
 * Desktop authority:
 * - Enter on the date runs SetDate and sends {TAB} (mVchDate_KeyDown, TR_WH_SALE.cs:14440-14449), so the
 *   cursor walks the designer TabIndex: Vch No 0, Date 1 (:4696, :4669), Item Type (cboItemTyp, :5426; its Enter
 *   focuses the West % box, :16145-16157), the header West % (nWestPrc, :5885), Ref No (tBillNo, :4976; its
 *   Enter sends {TAB}, :15764-15772), Ac Code (tAcCode, :5091) and then the grid's first cell, TagNo of issue
 *   line 1 (:14687-14703, U221).
 * - The header West %: Enter formats it "0.00", copies it into the grid's last row and moves to Ref No
 *   (:17335-17355); every new issue row takes it (CommPassAdd, :8372-8374) and a picked tag's West % is
 *   overwritten by it, the row's fine recomputed from net × (touch + West %) / 100 (:10686-10692).
 * - F1 on the header West % of an opened voucher: "Update All Item Westage Adjust" adds the box to every issue
 *   row's West % (a negative box only where the row's is larger), the fine recomputed (:17275-17334).
 * - A new voucher opens with Employee 001 and Conv % 99.50 (CLEAR_DATA, :12013-12020); the save stores
 *   RATE_CUT_DATA.EMP_CODE / CONV_PRC (:12973, :13027), every RATE_CUT_ISU line's EMP_CODE (:13154) and
 *   MAIN_STOCK's (Ac_Stock.Wh_Sale_Stk, Ac_Stock.cs:146, called at :13355).
 */

/** Wait for the cursor to rest on the control named `expected` (its aria-label, else its id) and return it. */
async function focusedControl(page, expected) {
  const now = () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ||
        document.activeElement?.id ||
        '(none)',
    );
  let focused = await now();
  for (let i = 0; i < 40 && focused !== expected; i++) {
    await page.waitForTimeout(100);
    focused = await now();
  }
  assert.equal(focused, expected, `the cursor is in ${focused}, expected ${expected}`);
  return focused;
}

export const headerCases = ({ C, open: openScreen, seedTag, sell, voucherOf }) => {
  /** The screen at 1366x768, the size every Lite screen must work at (plan §1). */
  const open = async (ctx) => {
    const opened = await openScreen(ctx);
    await opened.page.setViewportSize({ width: 1366, height: 768 });
    return opened;
  };
  /** The Employee / Conv % / header West % boxes of the new-voucher state. */
  const boxes = (page) => ({
    employee: page.getByLabel('Employee', { exact: true }),
    convPct: page.getByLabel('Conv %', { exact: true }),
    westPct: page.getByLabel('West %', { exact: true }),
  });
  return [
    C(
      'keyboard.header-enter-order',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:14440-14449, :16145-16157, :15764-15772, :14687-14703: Enter walks the header in the desktop order Vch No, Date, Item Type, West %, Ref No, Ac Code and then TagNo of issue line 1 (U237)',
      async (ctx) => {
        const { page } = await open(ctx);
        await focusedControl(page, 'wholesale-sale-voucher-no');
        // Vch No Enter on the empty new-entry box moves to the date (the desktop's {TAB} from the number box).
        await page.getByLabel('Voucher No', { exact: true }).press('Enter');
        await focusedControl(page, 'Date');
        // Enter on the date moves on to Item Type (SetDate then SendKeys {TAB}).
        await page.keyboard.press('Enter');
        await focusedControl(page, 'wholesale-sale-item-type');
        // Enter on Item Type goes to the header West % box (cboItemTyp_KeyDown).
        await page.keyboard.press('Enter');
        await focusedControl(page, 'wholesale-sale-header-west');
        // Enter on West % goes to Ref No (Bill No).
        await page.keyboard.press('Enter');
        await focusedControl(page, 'wholesale-sale-bill-no');
        // Enter on Ref No goes to Ac Code (Party); a picked party goes on to the grid (U221).
        await page.keyboard.press('Enter');
        await focusedControl(page, 'Party');
        await pick(page, 'Party', PARTIES.local.code);
        await value(page, 'Party name', PARTIES.local.name);
        const atTag = await focusedControl(page, 'TagNo Issue line 1');
        return {
          observation: `Vch No Enter → Date → Item Type → West % → Bill No → Party → ${atTag}`,
          expected: {
            order: ['Date', 'Item Type', 'West %', 'Bill No', 'Party', 'TagNo Issue line 1'],
          },
        };
      },
    ),
    C(
      'keyboard.tag-enter-moves-on',
      'T17',
      'read-only',
      'U258: TR_WH_SALE.cs:10180-10300 TEXT_ENTRY_KeyDown: Enter on a filled TagNo leaves the cursor in the row, so the next Enter goes on to the following cell.',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        await pick(page, 'Party', PARTIES.local.code);
        await focusedControl(page, 'TagNo Issue line 1');
        await pick(page, 'TagNo Issue line 1', t.tag);
        await value(page, 'ItCode Issue line 1', ITEMS.gold.code);
        const landed = await page.evaluate(() => {
          const e = document.activeElement;
          return {
            tag: e?.tagName,
            label: e?.getAttribute('aria-label') ?? '',
            row: e
              ?.closest('tr')
              ?.contains(document.querySelector('[aria-label="TagNo Issue line 1"]')),
          };
        });
        assert.equal(landed.tag, 'INPUT', `a cell has the focus, landed on ${landed.tag}`);
        assert.ok(landed.row, `the cursor stays in line 1, landed on ${landed.label}`);
        const first = landed.label;
        await page.keyboard.press('Enter');
        const second = await page.evaluate(
          () => document.activeElement?.getAttribute('aria-label') ?? '',
        );
        assert.notEqual(second, first, 'a further Enter moves to the following cell');
        assert.notEqual(second, '', 'the following cell is a labelled input');
        return {
          observation: `after the tag the cursor is in ${first}; Enter goes on to ${second}`,
          expected: { stays: 'line 1', moves: 'next cell' },
        };
      },
    ),
    C(
      'keyboard.header-west-pct-seeds-lines',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:17335-17355 (Enter on the header West % formats 0.00, fills the grid\u2019s last row, moves to Ref No), :8372-8374 (a new issue row takes it) and :10686-10692 (a picked tag\u2019s West % is overwritten by it, the fine recomputed) (U237)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const { westPct } = boxes(page);
        await westPct.fill('1.5');
        await westPct.press('Enter');
        // Enter formats the box and writes the grid's last row (the spare line 1), then moves to Ref No.
        await value(page, 'West %', '1.50');
        await value(page, 'West% Issue line 1', '1.50');
        await focusedControl(page, 'wholesale-sale-bill-no');
        // A tag picked into line 1: the header West % overrides the tag's own and the fine is recomputed
        // 10 × (91.6 + 1.5) / 100 = 9.31, not the stored 9.16.
        await pick(page, 'TagNo Issue line 1', t.tag);
        await value(page, 'West% Issue line 1', '1.50');
        await value(page, 'Fine Issue line 1', '9.310');
        // The new spare row below the active one takes the header West % too (CommPassAdd).
        await value(page, 'West% Issue line 2', '1.50');
        return {
          observation: 'header West % 1.50: line 1 and the new spare line both carry West% 1.50',
          expected: { header: '1.50', line1: '1.50', line2: '1.50', fine1: '9.310' },
        };
      },
    ),
    C(
      'keyboard.header-west-pct-overrides-typed-tag',
      'T17',
      'read-only',
      'TR_WH_SALE.cs:10636-10736 (TEXT_ENTRY_KeyDown fills the row from the tag, typed or picked alike) with :10686-10692: a header West % that is not zero overwrites the tag\u2019s own and the fine is recomputed (U237)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const { westPct } = boxes(page);
        await westPct.fill('1.5');
        await westPct.press('Enter');
        await value(page, 'West %', '1.50');
        // The tag number is typed, never chosen from the list, and the cursor leaves the cell: the web resolves
        // it as the desktop does on Enter.
        const tag = page.getByLabel('TagNo Issue line 1', { exact: true });
        await tag.fill(t.tag);
        await tag.press('Tab');
        await value(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await value(page, 'West% Issue line 1', '1.50');
        // 10 × (91.6 + 1.5) / 100 = 9.31, not the tag's stored 9.16.
        await value(page, 'Fine Issue line 1', '9.310');
        return {
          observation:
            'typed tag with header West % 1.50: West% 1.50 and the fine recomputed to 9.310',
          expected: { westPct: '1.50', fine: '9.310' },
        };
      },
    ),
    C(
      'keyboard.header-west-pct-f1-adjusts-all',
      'T17',
      'mutation',
      'TR_WH_SALE.cs:17275-17334: F1 on the header West % of an opened voucher asks "Are You Sure To Update All Item Westage Adjust As Per West % ?" and adds the box to every issue row’s West %, the fine recomputed; Update then saves it (WP-W1)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const response = await sell(page, { tag: t.tag, cutFine: t.fine, cash: 59540 });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = await voucherOf(response);
        // B244: a save clears the form; reopen the voucher in edit mode (Update). The tag row has no West% and the
        // stored fine 9.160.
        await fillVoucherNo(page, String(Number(vchNo)));
        await page.getByLabel('Voucher No', { exact: true }).press('Enter');
        await page.getByRole('button', { name: 'Update', exact: true }).waitFor();
        await page.waitForLoadState('networkidle');
        await value(page, 'Fine Issue line 1', '9.160');
        const { westPct } = boxes(page);
        await westPct.fill('1.5');
        // The harness accepts every dialog (harness.mjs); the case records what was asked.
        const messages = [];
        const onDialog = (dialog) => messages.push(dialog.message());
        page.on('dialog', onDialog);
        await westPct.press('F1');
        await value(page, 'West% Issue line 1', '1.50');
        // 10 × (91.6 + 1.5) / 100 = 9.31 (:17310).
        await value(page, 'Fine Issue line 1', '9.310');
        assert.deepEqual(messages, [
          'Are You Sure To Update All Item Westage Adjust As Per West % ?',
        ]);
        messages.length = 0;
        await ctx.shot(page, 'wh-west-f1-adjusted');
        // A negative box larger than the row's West % is refused row by row (:17297-17300).
        await westPct.fill('-5');
        await westPct.press('F1');
        for (let i = 0; i < 50 && messages.length < 2; i++) await page.waitForTimeout(100);
        page.off('dialog', onDialog);
        assert.deepEqual(messages, [
          'Are You Sure To Update All Item Westage Adjust As Per West % ?',
          'You Cant Adjust Negative West % Please Change West %...',
        ]);
        await value(page, 'West% Issue line 1', '1.50');
        const [line] = await ctx.rows(
          `SELECT coalesce("ITM_WEST_PRC",0)::float8 AS west, "ITM_FINE"::float8 AS fine FROM "RATE_CUT_ISU"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        );
        // F1 changes the screen only; the stored voucher still holds the sale until Update.
        assert.deepEqual(line, { west: 0, fine: 9.16 });
        return {
          observation: `voucher ${vchNo}: F1 with 1.5 gave West% 1.50 / fine 9.310; -5 was refused`,
          expected: { westPct: '1.50', fine: '9.310', refused: true },
          database: { line },
          downstream: {
            westAfterRefusal: await page
              .getByLabel('West% Issue line 1', { exact: true })
              .inputValue(),
          },
        };
      },
    ),
    C(
      'defaults.new-voucher-reproposes-employee-and-conv-pct',
      'T01',
      'read-only',
      'TR_WH_SALE.cs:12013-12020: CLEAR_DATA runs on every New, so a cleared voucher opens again with Employee 001 and Conv % 99.50 (B219); the header West % stays as it was (no write of nWestPrc in :11964-12155) and the first issue row takes it (:8265, :8372-8374) (WHS-018)',
      async (ctx) => {
        const { page } = await open(ctx);
        const { employee, convPct, westPct } = boxes(page);
        await value(page, 'Employee', '001');
        // The operator changes the boxes on a voucher that was never saved, then presses New.
        await employee.fill('');
        await convPct.fill('95');
        await westPct.fill('1.5');
        await value(page, 'Employee', '');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await value(page, 'Employee', '001');
        assert.equal(await convPct.inputValue(), '99.50', 'New puts the Conv % default back');
        assert.equal(await westPct.inputValue(), '1.5', 'the header West % stays');
        await value(page, 'West% Issue line 1', '1.50');
        return {
          observation:
            'after New on an unsaved voucher: Employee 001, Conv % 99.50, West % 1.5 on the box and row 1',
          expected: { employee: '001', convPct: '99.50', westPct: '1.5' },
        };
      },
    ),
    C(
      'defaults.new-voucher-employee-and-conv-pct',
      'T01',
      'mutation',
      'TR_WH_SALE.cs:12013-12020 (a new voucher opens with Employee 001 and Conv % 99.50; blank employee when CO_SET.EMP_CODE_MANDATORY is Y, the user\u2019s employee when CO_SET_NEW.EMP_AS_USER is Y, :12146-12150) and the save stores EMP_CODE / CONV_PRC (:12973, :13027, :13154; MAIN_STOCK via Ac_Stock.cs:146) (B219)',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const { employee, convPct } = boxes(page);
        await value(page, 'Employee', '001');
        assert.equal(await convPct.inputValue(), '99.50', 'the Conv % box opens with 99.50');
        const response = await sell(page, { tag: t.tag, cutFine: t.fine, cash: 59540 });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = await voucherOf(response);
        await ctx.shot(page, 'wh-header-saved');
        const [voucher] = await ctx.rows(
          `SELECT "EMP_CODE","CONV_PRC"::float8 AS conv_prc FROM "RATE_CUT_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(voucher, { EMP_CODE: '001', conv_prc: 99.5 });
        const [line] = await ctx.rows(
          `SELECT "EMP_CODE" FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(line, { EMP_CODE: '001' });
        const [stock] = await ctx.rows(
          `SELECT "EMP_CODE" FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(stock, { EMP_CODE: '001' });
        // The reload after Save brings the stored values back onto the screen.
        await value(page, 'Employee', '001');
        return {
          observation: `voucher ${vchNo} opened with Employee 001 and Conv % 99.50, saved EMP_CODE 001 / CONV_PRC 99.5`,
          expected: { employee: '001', convPct: '99.50' },
          database: { voucher, line, stock },
          downstream: { reopened: { employee: await employee.inputValue() } },
        };
      },
    ),
  ];
};
