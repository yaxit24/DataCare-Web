import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { readHelp } from './codeHelpShared.mjs';
import {
  BOOK,
  C,
  FROM,
  TO,
  as,
  create,
  enterTo,
  fillGrid,
  focusedName,
  label,
  ledgerRows,
  load,
  openFineJv,
  save,
  sourceRows,
  twoRows,
} from './fineJvShared.mjs';

/**
 * The form rules of the function ledger docs/parity/functions/fine-jv-entry.md that Fine Jv shares with Contra Entry, one
 * form on the desktop (TR_CONTRA). Appended to the module after every earlier case. Every case runs at 1366x768.
 */
const small = async (ctx, who) => {
  const session = await ctx.session(who);
  await session.page.setViewportSize({ width: 1366, height: 768 });
  return session;
};
const reopen = async (page, vchNo) => {
  await openFineJv(page);
  await load(page, vchNo);
};
const dmy = (iso) => iso.split('-').reverse().join('/');
const metals = async (ctx, vchNo) => (await sourceRows(ctx, vchNo)).map((row) => row.metal);

export const desktopCases = [
  C(
    'save.emptied-voucher-is-removed',
    'T06',
    'mutation',
    'TR_CONTRA.cs:2739-2740: Save on an opened voucher deletes its rows and writes them back only when the totals are not both 0 (FJV-054)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await create(page, twoRows({ fine: '6.4' }));
      await reopen(page, vchNo);
      await label(page, 'Fine row 1').fill('');
      const update = page.getByRole('button', { name: `Update #${vchNo}`, exact: true });
      assert.equal(await update.isDisabled(), true, 'one side left: not an empty voucher');
      await label(page, 'Fine row 2').fill('');
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'PUT'),
        update.click(),
      ]);
      assert.equal(response.status(), 200, await response.text());
      await page
        .getByText(`Voucher #${Number(vchNo)} was saved without rows and is deleted`, {
          exact: true,
        })
        .waitFor();
      const rows = await sourceRows(ctx, vchNo);
      const legs = await ledgerRows(ctx, vchNo);
      assert.deepEqual([rows, legs], [[], []]);
      return {
        observation: `voucher ${vchNo} is gone after an update with both fines emptied`,
        expected: 'no voucher and no ledger row',
        database: { rows, legs },
        downstream: { legs: legs.length },
      };
    },
  ),
  C(
    'metal.silver-stays-after-cancel-and-delete',
    'T07',
    'mutation',
    'TR_CONTRA.cs:2349-2365 (CLEAR_DATA) empties text and date boxes only and BtnNew_Click (:3101-3105) runs it, so Item Type stays on Silver and the next voucher is saved as silver (FJV-012).',
    async (ctx) => {
      const { page } = await small(ctx);
      await openFineJv(page);
      await label(page, 'Item Type').selectOption('S');
      await fillGrid(page, twoRows({ fine: '3' }));
      await page.locator('form').getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.waitForFunction(
        () => document.querySelector('[aria-label="AcCode row 1"]')?.value === '',
      );
      assert.equal(await label(page, 'Item Type').inputValue(), 'S', 'Silver stays after Cancel');
      // The next voucher, saved without touching Item Type, is silver in the voucher and in the ledger.
      await fillGrid(page, twoRows({ fine: '4.25' }));
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      assert.deepEqual(await metals(ctx, vchNo), ['S', 'S']);
      const legs = (await ledgerRows(ctx, vchNo)).map((r) => [r.ac, r.sign, r.metal, r.fine]);
      assert.deepEqual(
        legs.sort(),
        [
          [FROM.code, '-', 'S', 4.25],
          [TO.code, '+', 'S', 4.25],
        ].sort(),
      );
      // Delete runs CLEAR_DATA too (:2970).
      page.once('dialog', (dialog) => void dialog.accept().catch(() => {}));
      await load(page, vchNo);
      await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByText('Delete Success.', { exact: true }).waitFor();
      assert.equal(await label(page, 'Item Type').inputValue(), 'S', 'Silver stays after Delete');
      return {
        observation: `Silver, Cancel, then voucher ${vchNo} saved without touching Item Type: silver in CONTRA_DATA and AC_DATA`,
        expected: 'IT_TYPE S on every row',
        database: { legs },
        downstream: { itemType: 'S' },
      };
    },
  ),
  C(
    'delete.lock-then-right-then-question',
    'T10',
    'refusal',
    'TR_CONTRA.cs:2951-2959: Delete checks the Lock Date, then the delete right ("You Have No Rights....."), and only then asks (FJV-073).',
    async (ctx) => {
      const { page, requests } = await small(ctx);
      const vchNo = await create(page, twoRows({ fine: '7.5' }));
      const before = await ledgerRows(ctx, vchNo);
      const [{ vd }] = await ctx.rows(
        `SELECT left("VCH_DATE"::text,10) vd FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 LIMIT 1`,
        vchNo,
      );
      const [{ was }] = await ctx.rows(
        `SELECT "LOCK_DATE" was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      const setLock = (value) =>
        ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          value,
        );
      const text = `You Cant Save and Delete This Voucher Becouse Lock Date is = ${dmy(vd)} ....`;
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      try {
        await setLock(vd);
        await reopen(page, vchNo);
        said.length = 0;
        await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
        await page.getByText(text, { exact: true }).waitFor();
        assert.deepEqual(said, [], 'the lock is said before any question');
      } finally {
        await setLock(was);
      }
      const viewer = await small(ctx, as(USERS.printViewer.user));
      const asked = [];
      viewer.page.on('dialog', (dialog) => asked.push(dialog.message()));
      await reopen(viewer.page, vchNo);
      await viewer.page
        .locator('form')
        .getByRole('button', { name: 'Delete', exact: true })
        .click();
      await viewer.page.getByText('You Have No Rights.....', { exact: true }).waitFor();
      assert.deepEqual(asked, [], 'no question is asked without the right');
      assert.equal(
        [...requests, ...viewer.requests].filter((r) => r.method === 'DELETE').length,
        0,
        'no delete request is sent',
      );
      assert.deepEqual(await ledgerRows(ctx, vchNo), before);
      return {
        observation: `voucher ${vchNo}: the lock text, then "You Have No Rights.....", no question, no request`,
        expected: { text, questions: 0 },
        database: { legs: before.length },
      };
    },
  ),
  C(
    'grid.arrows-ctrl-d-and-account-help',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1842-1916 arrow keys, :1814-1828 Ctrl+D from any cell with its two messages, :1928-1971 Enter on a blank AcCode opens the account help, :1634 and :1649 the fine cell takes 10 characters (FJV-028, 034, 038, 039).',
    async (ctx) => {
      const { page } = await small(ctx);
      await openFineJv(page);
      await fillGrid(page, twoRows({ fine: '1.5' }));
      await label(page, 'Fine row 1').focus();
      await page.keyboard.press('ArrowDown');
      assert.equal(await focusedName(page), 'DrFine row 2');
      assert.equal(await label(page, 'Fine row 1').inputValue(), '1.500');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focusedName(page), 'Fine row 2');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focusedName(page), 'It Desc row 2');
      await page.keyboard.press('ArrowUp');
      assert.equal(await focusedName(page), 'It Desc row 1');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focusedName(page), 'CrFine row 1');
      await label(page, 'Fine row 2').fill('');
      await label(page, 'Fine row 2').pressSequentially('123456789012');
      assert.equal(await label(page, 'Fine row 2').inputValue(), '1234567890');
      // Two rows only, and Ctrl+D still works, from the Ac Name cell.
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      await label(page, 'Ac Name row 1').focus();
      await page.keyboard.press('Control+d');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="AcCode row 1"]')?.value === '',
      );
      assert.equal(await label(page, 'Fine row 1').inputValue(), '');
      assert.equal(await label(page, 'Cr/Dr row 1').inputValue(), 'DR');
      assert.equal(await label(page, 'AcCode row 2').inputValue(), TO.code);
      assert.deepEqual(said, [
        'This Row Record will Removed permantley ?',
        'Please Save This Voucher Then Effect....',
      ]);
      await label(page, 'AcCode row 1').focus();
      await page.keyboard.press('Enter');
      await page.getByTestId('lookup-help').waitFor();
      await ctx.shot(page, 'blank-account-help');
      await page.keyboard.press('Escape');
      return {
        observation: `the arrows walk the cells, 10 characters held, Ctrl+D said ${JSON.stringify(said)} and blanked row 1`,
        expected: 'TEXT_ENTRY_KeyDown',
      };
    },
  ),
  C(
    'number.unused-number-is-a-new-entry',
    'T05',
    'mutation',
    'TR_CONTRA.cs:2599-2602: a number no voucher has goes on to the date in add mode; :2713-2724 the save says when it took another number; :3414 a double click on the title shows the hidden number; :2439-2445 the reopened voucher shows the employee name (FJV-004, 014, 079, 083).',
    async (ctx) => {
      const { page } = await small(ctx);
      await openFineJv(page);
      const box = label(page, 'Vch No');
      await page.waitForFunction(() =>
        /^\d{5}$/.test(document.querySelector('#fine-jv-vch-no')?.value ?? ''),
      );
      const next = await box.inputValue();
      await box.dblclick(); // read-only until then (:3204-3206)
      await box.fill('88888');
      await box.focus();
      await enterTo(page, 'Vch Date').catch(async (error) => {
        // The shared date box is named by its id.
        if ((await focusedName(page)) !== 'fine-jv-date') throw error;
      });
      const [employee] = await ctx.rows(
        `SELECT "EMP_CODE" code,"EMP_NAME" name FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "EMP_CODE" LIMIT 1`,
      );
      assert.ok(employee, 'the fixture company has an employee');
      await label(page, 'Employee').fill(employee.code);
      await label(page, 'Employee').press('Enter');
      await page.getByText(employee.name, { exact: true }).first().waitFor();
      await fillGrid(page, twoRows({ fine: '6.4' }));
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      assert.equal(vchNo, next);
      const text = `Current Voucher No has been changd New Voucher No is  '${next}'`;
      await page.getByText(text.replace('  ', ' ')).waitFor();
      await reopen(page, vchNo);
      await page.locator('form').getByText(employee.name, { exact: true }).waitFor();
      assert.equal(await label(page, 'Hidden voucher No').count(), 0);
      await page.getByRole('heading', { name: 'Fine Jv Entry' }).dblclick();
      const rows = await sourceRows(ctx, vchNo);
      assert.equal(await label(page, 'Hidden voucher No').inputValue(), rows[0].hidden.trim());
      return {
        observation: `88888 typed, ${vchNo} saved and named by the desktop's message; reopened with ${employee.name}`,
        expected: text,
        database: { fine: rows.map((r) => [r.ac, r.crfine, r.drfine]) },
        downstream: { hidden: rows[0].hidden.trim(), employee: employee.name },
      };
    },
  ),
  C(
    'employee.the-users-own-employee',
    'T01',
    'read-only',
    "TR_CONTRA.cs:2388-2391: with Employee as User = Y the blank form shows the user's own employee, again after a Cancel (FJV-016); :3375-3396 Enter on a blank code opens the employee help (FJV-015).",
    async (ctx) => {
      const { page } = await small(ctx);
      const [was] = await ctx.rows(
        `SELECT "EMP_AS_USER" flag FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      assert.ok(was, 'the fixture company has a CO_SET_NEW row');
      const [employee] = await ctx.rows(
        `SELECT "EMP_CODE" code,"USER_NAME" u FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "EMP_CODE" LIMIT 1`,
      );
      const set = async (flag, user) => {
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          flag,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "EMP_MAST" SET "USER_NAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"=$3`,
          ctx.tenantId,
          user,
          employee.code,
        );
      };
      const shown = (code) =>
        page.waitForFunction(
          (want) => document.querySelector('[aria-label="Employee"]')?.value === want,
          code,
        );
      try {
        await openFineJv(page);
        assert.equal(await label(page, 'Employee').inputValue(), '', 'off: the box is blank');
        await label(page, 'Employee').focus();
        await page.keyboard.press('Enter');
        await page.getByTestId('lookup-help').waitFor();
        await page.keyboard.press('Escape');
        await set('Y', USERS.admin.user);
        await openFineJv(page);
        await shown(employee.code);
        await page.locator('form').getByRole('button', { name: 'Cancel', exact: true }).click();
        await shown(employee.code);
      } finally {
        await set(was.flag, employee.u);
      }
      return {
        observation: `N: blank; Y: ${employee.code} on open and after Cancel`,
        expected: employee.code,
      };
    },
  ),
  C(
    'zoom.save-closes-the-form',
    'T09',
    'mutation',
    'TR_CONTRA.cs:2891-2895: a save of a voucher the Ledger Report opened clears and closes the form, without a print (FJV-066).',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await create(page, twoRows({ fine: '4.32' }));
      await page.goto('/reports/account-ledger');
      // The link RP_LEDR's double click follows for a FINE JV row (components/LedgerZoom).
      await page.goto(`/txn/fine-jv?vch=${vchNo}&book=${BOOK}`);
      await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      for (const row of [1, 2]) await label(page, `Fine row ${row}`).fill('4.33');
      const response = await save(page, 'PUT');
      assert.equal(response.status(), 200);
      await page.waitForURL((url) => url.pathname === '/reports/account-ledger');
      const legs = (await ledgerRows(ctx, vchNo)).map((r) => [r.ac, r.sign, r.fine]);
      assert.deepEqual(
        legs.sort(),
        [
          [FROM.code, '-', 4.33],
          [TO.code, '+', 4.33],
        ].sort(),
      );
      return {
        observation: `voucher ${vchNo} saved from the zoom; the screen went back to the ledger`,
        expected: '/reports/account-ledger',
        database: { legs },
        downstream: { url: page.url() },
      };
    },
  ),
  C(
    'save.negative-fine',
    'T07',
    'mutation',
    'TR_CONTRA.cs:2765, :2787-2788: a negative fine is saved with its sign in the row, its mirror and both legs (FJV-052)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await create(page, twoRows({ fine: '-2.5' }));
      const rows = (await sourceRows(ctx, vchNo)).map((r) => [r.ac, r.crfine, r.drfine]);
      assert.deepEqual(rows, [
        [TO.code, -2.5, 0],
        [FROM.code, 0, -2.5],
      ]);
      const legs = (await ledgerRows(ctx, vchNo)).map((r) => [r.ac, r.sign, r.fine]).sort();
      assert.deepEqual(
        legs,
        [
          [FROM.code, '-', -2.5],
          [TO.code, '+', -2.5],
        ].sort(),
      );
      await reopen(page, vchNo);
      assert.equal(await label(page, 'Fine row 1').inputValue(), '-2.500');
      assert.equal(await label(page, 'Fine row 2').inputValue(), '-2.500');
      return {
        observation: `voucher ${vchNo}: -2.500 on both sides, saved and reopened`,
        expected: 'the sign is kept',
        database: { rows },
        downstream: { legs },
      };
    },
  ),
  C(
    'save.fine-without-account',
    'T07',
    'refusal',
    'TR_CONTRA.cs:1505-1517, :2692-2697: a fine typed on a row without an account counts in the totals, so the save is refused with the desktop text; the web never drops the row (FJV-051)',
    async (ctx) => {
      const { page } = await small(ctx);
      const count = async () =>
        (
          await ctx.rows(
            `SELECT count(*)::int n FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "ENTRY_TYPE"='J'`,
          )
        )[0].n;
      const before = await count();
      await openFineJv(page);
      await fillGrid(page, twoRows({ fine: '3' }));
      await page.getByRole('button', { name: '+ Add line', exact: true }).click();
      await label(page, 'Fine row 3').fill('1');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      const text = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
      await page.getByText(text, { exact: true }).waitFor();
      assert.equal(await label(page, 'Fine row 3').inputValue(), '1.000');
      assert.equal(await count(), before);
      return {
        observation: 'refused with the desktop text; the typed row stays on the screen',
        expected: { message: text },
        database: { rows: before },
      };
    },
  ),
  C(
    'entry.locked-number-one-row-and-balance-label',
    'T01',
    'read-only',
    'Vch No is read-only until a double click (TR_CONTRA.cs:2371, :3204-3206; FJV-003); one row (:1417; FJV-023); nothing is said about the totals before Save (:2692-2694; FJV-041); the label shows the fine once Enter took the account and the money when the cursor comes to another row (:1975-2023, :3173-3191; FJV-018)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openFineJv(page);
      const box = label(page, 'Vch No');
      await page.waitForFunction(() =>
        /^\d{5}$/.test(document.querySelector('#fine-jv-vch-no')?.value ?? ''),
      );
      const next = await box.inputValue();
      await box.focus();
      await page.keyboard.type('7');
      assert.equal(await box.inputValue(), next, 'a key does not change the locked number');
      await box.dblclick();
      assert.equal(await box.isEditable(), true);
      assert.equal(await page.getByLabel(/^AcCode row /).count(), 1);
      const balance = page.locator('[aria-label="Account balance"]');
      const reads = (pattern) =>
        page.waitForFunction(
          (source) =>
            new RegExp(source).test(
              document.querySelector('[aria-label="Account balance"]')?.textContent?.trim() ?? '',
            ),
          pattern,
        );
      await reads('Amt$');
      await fillGrid(page, twoRows({ fine: '7' }));
      await reads('Fine$');
      const fine = await balance.innerText();
      await label(page, 'Fine row 1').fill('8');
      await reads('Amt$');
      const money = await balance.innerText();
      assert.equal(
        await page
          .locator('form')
          .getByText(/must equal|Balanced/)
          .count(),
        0,
      );
      await label(page, 'AcCode row 1').focus();
      await page.keyboard.press('Enter');
      await reads('Fine$');
      return {
        observation: `${next} locked; row 2 after its account "${fine}", back on row 1 "${money}"`,
        expected: 'fine after the account, money after a change of row',
      };
    },
  ),
  C(
    'print.copies-original-duplicate-triplicate',
    'T16',
    'output',
    'TR_CONTRA.cs:1169-1208 the Print button; :3005 MS_PRINT; :3070-3088 one copy per ticked box with ORIGINAL FOR RECIPIENT, DUPLICATE FOR SUPPLIER, TRIPLICATE FOR TRANSPORTER (FJV-086, 092).',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await create(page, twoRows({ fine: '9.19' }));
      await reopen(page, vchNo);
      await page.locator('form').getByRole('button', { name: 'Print', exact: true }).click();
      const menu = page.getByRole('dialog', { name: 'Print Menu' });
      await menu.waitFor();
      for (const copy of ['Original', 'Duplicate', 'Triplicate'])
        await menu.getByLabel(copy, { exact: true }).check();
      await ctx.shot(page, 'print-menu');
      await menu.getByRole('button', { name: 'Print', exact: true }).click();
      const frame = page.locator('iframe[title="Fine Jv voucher print"]');
      await frame.waitFor();
      const printed = await frame.getAttribute('srcdoc');
      const captions = [
        'ORIGINAL FOR RECIPIENT',
        'DUPLICATE FOR SUPPLIER',
        'TRIPLICATE FOR TRANSPORTER',
      ];
      const at = captions.map((caption) => printed.indexOf(caption));
      assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], `captions at ${at}`);
      assert.equal(printed.split('9.190').length - 1, 6, 'every copy carries both rows');
      return {
        observation: `voucher ${vchNo}: three copies in one document`,
        expected: captions,
        output: Buffer.from(printed),
      };
    },
  ),
  C(
    'grid.account-help-columns',
    'T05',
    'read-only',
    'TR_CONTRA.cs:1930-1951: the account help of the grid has seven columns (FJV-029)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openFineJv(page);
      await label(page, 'AcCode row 1').focus();
      await page.keyboard.press('Enter');
      const { heads } = await readHelp(page);
      const expected = ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'];
      assert.deepEqual(heads, expected);
      return { observation: 'seven columns in the desktop order', expected };
    },
  ),
];
