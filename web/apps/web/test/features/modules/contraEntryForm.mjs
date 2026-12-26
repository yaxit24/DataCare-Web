import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { pickHelpRow, readHelp } from './codeHelpShared.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';
import {
  BOOK,
  C,
  as,
  dmy,
  enter,
  enterTo,
  fillRow,
  focusedName,
  label,
  legs,
  loadFromList,
  openContra,
  save,
} from './contraEntryShared.mjs';

/**
 * Contra Entry form rules of the function ledger (docs/parity/functions/contra-entry.md): the seeded book's direction,
 * the order of a Delete's checks, the Print Menu copies, the grid's keys and the voucher number box. Part of the
 * `contra` feature, run with contraEntry.mjs. Every case runs at 1366x768.
 */
const small = async (ctx, who) => {
  const session = await ctx.session(who);
  await session.page.setViewportSize({ width: 1366, height: 768 });
  return session;
};
const TWO = (amount) => [
  { crdr: 'DR', account: 'BANK', amount },
  { crdr: 'CR', account: 'CASH', amount },
];
const loadByNumber = async (page, vchNo) => {
  await openContra(page);
  await loadFromList(page, vchNo);
};

export const formCases = [
  C(
    'delete.lock-then-right-then-question',
    'T10',
    'refusal',
    'TR_CONTRA.cs:2951-2959: Delete checks the Lock Date, then the delete right ("You Have No Rights....."), and only then asks (CON-078, CON-079)',
    async (ctx) => {
      const { page, requests } = await small(ctx);
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      const vchNo = await enter(page, TWO(777));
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
      const before = await legs(ctx, vchNo);
      assert.equal(before.length, 2);
      try {
        await setLock(vd);
        await loadByNumber(page, vchNo);
        said.length = 0;
        await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
        await page.getByText(text, { exact: true }).waitFor();
        assert.deepEqual(said, [], 'the lock is said before any question');
      } finally {
        await setLock(was);
      }
      // The print viewer may view Contra and has no delete right.
      const viewer = await small(ctx, as(USERS.printViewer.user));
      await viewer.page.goto(`/txn/contra?vchNo=${vchNo}&coBook=${BOOK}`);
      await viewer.page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      const rights = await ctx.rows(
        `SELECT "FRM_DELETE" d FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Contra'`,
        USERS.printViewer.user,
      );
      assert.notEqual(
        String(rights[0]?.d ?? 'N').trim(),
        'Y',
        'the fixture user has no delete right',
      );
      const asked = [];
      viewer.page.on('dialog', (dialog) => asked.push(dialog.message()));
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
      assert.deepEqual(await legs(ctx, vchNo), before);
      return {
        observation: `voucher ${vchNo}: the lock text, then "You Have No Rights.....", no question, no request`,
        expected: { text, questions: 0 },
        database: { legs: before },
      };
    },
  ),
  C(
    'grid.arrows-ctrl-d-and-amount-format',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1842-1916 arrow keys, :1814-1828 Ctrl+D from any cell, :1687-1698 the amount redrawn "0.00", :1925-1955 Enter on a blank AcCode opens the help (CON-027, 034, 038, 040)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openContra(page);
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 1500 });
      await page.getByRole('button', { name: '+ Add line', exact: true }).click();
      await label(page, 'Amount row 1').focus();
      await label(page, 'Amount row 1').press('ArrowDown');
      assert.equal(await focusedName(page), 'DrAmt row 2');
      assert.equal(await label(page, 'Amount row 1').inputValue(), '1500.00');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focusedName(page), 'Amount row 2');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focusedName(page), 'Narration row 2');
      await page.keyboard.press('ArrowUp');
      assert.equal(await focusedName(page), 'Narration row 1');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focusedName(page), 'CrAmt row 1');
      // Ctrl+D from the Ac Name cell.
      await label(page, 'Name row 1').focus();
      await page.keyboard.press('Control+d');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Account row 1"]')?.value === '',
      );
      assert.equal(await label(page, 'Amount row 1').inputValue(), '');
      // A blank AcCode opens the account help.
      await label(page, 'Account row 1').focus();
      await page.keyboard.press('Enter');
      await page.getByTestId('lookup-help').waitFor();
      await ctx.shot(page, 'blank-account-help');
      await page.keyboard.press('Escape');
      return {
        observation:
          'the arrows walk the cells, 1500 is redrawn 1500.00, Ctrl+D blanks row 1 from Ac Name',
        expected: 'TEXT_ENTRY_KeyDown',
      };
    },
  ),
  C(
    'number.unused-number-is-a-new-entry',
    'T05',
    'mutation',
    'TR_CONTRA.cs:2599-2602: a number no voucher has goes on to the date in add mode; :2713-2724 the save says when it took another number (CON-087, CON-090)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openContra(page);
      const box = label(page, 'Voucher No');
      await page.waitForFunction(() =>
        /^\d{5}$/.test(document.querySelector('[aria-label="Voucher No"]')?.value ?? ''),
      );
      const next = await box.inputValue();
      await box.dblclick(); // read-only until then (:3204-3206)
      await box.fill('88888');
      await box.focus();
      await enterTo(page, 'Voucher date');
      await fillRow(page, 1, TWO(64)[0]);
      await fillRow(page, 2, TWO(64)[1]);
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      assert.equal(vchNo, next);
      const text = `Current Voucher No has been changd New Voucher No is  '${next}'`;
      await page.getByText(text.replace('  ', ' ')).waitFor();
      const posted = await legs(ctx, vchNo);
      assert.deepEqual(
        posted.map((l) => [l.ac, l.dr, l.cr]),
        [
          ['CASH', 0, 64],
          ['BANK', 64, 0],
        ],
      );
      // The hidden identity shows after a double click on the title (TR_CONTRA.cs:3414, CON-004).
      await loadByNumber(page, vchNo);
      assert.equal(await label(page, 'Hidden voucher No').count(), 0);
      await page.getByRole('heading', { name: 'Contra Entry' }).dblclick();
      const [{ hd }] = await ctx.rows(
        `SELECT btrim("HD_VCH_NO") hd FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 LIMIT 1`,
        vchNo,
      );
      assert.equal(await label(page, 'Hidden voucher No').inputValue(), hd);
      return {
        observation: `88888 typed, ${vchNo} saved and named by the desktop's message`,
        expected: text,
        database: { posted },
        downstream: { hidden: hd },
      };
    },
  ),
  C(
    'zoom.save-closes-the-form',
    'T09',
    'mutation',
    'TR_CONTRA.cs:2891-2895: a save of a voucher the Ledger Report opened clears and closes the form, without a print (CON-072)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await enter(page, [
        { crdr: 'DR', account: PARTIES.local.code, amount: 432 },
        { crdr: 'CR', account: PARTIES.bank.code, amount: 432 },
      ]);
      await zoomFromLedger(ctx, page, { account: PARTIES.local.code, book: BOOK, vchNo });
      await zoomedVoucherShown(page, {
        shown: page.getByRole('button', { name: `Update #${vchNo}`, exact: true }),
        date: '[aria-label="Voucher date"]',
      });
      assert.equal(await label(page, 'Amount row 1').inputValue(), '432.00');
      for (const row of [1, 2]) await label(page, `Amount row ${row}`).fill('433');
      const response = await save(page, `Update #${vchNo}`);
      assert.equal(response.status(), 200, await response.text());
      await page.waitForURL((url) => url.pathname === '/reports/account-ledger');
      const posted = await legs(ctx, vchNo);
      assert.deepEqual(
        posted.map((l) => [l.ac, l.dr, l.cr]).sort(),
        [
          [PARTIES.bank.code, 0, 433],
          [PARTIES.local.code, 433, 0],
        ].sort(),
      );
      return {
        observation: `voucher ${vchNo} saved from the zoom; the screen went back to the ledger`,
        expected: '/reports/account-ledger',
        database: { posted },
        downstream: { url: page.url() },
      };
    },
  ),
  C(
    'print.copies-original-duplicate-triplicate',
    'T16',
    'output',
    'TR_CONTRA.cs:3070-3088: one copy per ticked box with ORIGINAL FOR RECIPIENT, DUPLICATE FOR SUPPLIER, TRIPLICATE FOR TRANSPORTER (CON-099)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await enter(page, TWO(919));
      await loadByNumber(page, vchNo);
      await page.locator('form').getByRole('button', { name: 'Print', exact: true }).click();
      const menu = page.getByRole('dialog', { name: 'Print Menu' });
      await menu.waitFor();
      await menu.getByLabel('Original', { exact: true }).check();
      await menu.getByLabel('Duplicate', { exact: true }).check();
      await menu.getByLabel('Triplicate', { exact: true }).check();
      await ctx.shot(page, 'print-menu');
      await menu.getByRole('button', { name: 'Print', exact: true }).click();
      const frame = page.locator('iframe[title="Contra voucher print"]');
      await frame.waitFor();
      const printed = await frame.getAttribute('srcdoc');
      const captions = [
        'ORIGINAL FOR RECIPIENT',
        'DUPLICATE FOR SUPPLIER',
        'TRIPLICATE FOR TRANSPORTER',
      ];
      const at = captions.map((caption) => printed.indexOf(caption));
      assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], `captions at ${at}`);
      assert.equal(printed.split('919.00').length - 1 >= 6, true, 'every copy carries both rows');
      return {
        observation: `voucher ${vchNo}: three copies in one document`,
        expected: captions,
        output: Buffer.from(printed),
      };
    },
  ),
  C(
    'rows.employee-help-account-help-and-typed-name',
    'T02',
    'mutation',
    'TR_CONTRA.cs:3366-3396: Enter on a blank or unknown employee opens the employee help; :1930-1945: the account help has seven columns; :1621-1622: Ac Name is typed over, 50 characters (CON-012, CON-028, CON-031)',
    async (ctx) => {
      const EMP = 'E19';
      const NAME = 'E2E Contra Employee';
      const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
      await run(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,$3)`,
        EMP,
        NAME,
      );
      try {
        const { page } = await small(ctx);
        await openContra(page);
        const employee = label(page, 'Employee');
        await employee.focus();
        await page.keyboard.press('Enter');
        const blank = await readHelp(page);
        await employee.fill('ZZ9');
        await page.keyboard.press('Enter');
        await pickHelpRow(page, EMP);
        await page.waitForFunction(
          (code) => document.querySelector('[aria-label="Employee"]')?.value === code,
          EMP,
        );
        await page.getByText(NAME, { exact: true }).waitFor();
        await label(page, 'Account row 1').focus();
        await page.keyboard.press('F1');
        const account = await readHelp(page);
        assert.deepEqual(account.heads, [
          'AcName',
          'AcCode',
          'Group',
          'Area',
          'Address',
          'City',
          'Mobile',
        ]);
        for (const [i, row] of TWO(921).entries()) await fillRow(page, i + 1, row);
        const name = label(page, 'Name row 1');
        assert.equal(await name.evaluate((el) => el.maxLength), 50);
        await name.fill('OUR BANK, TYPED');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const stored = await ctx.rows(
          `SELECT "AC_CODE" ac,"AC_NAME" name,"EMP_CODE" emp FROM "CONTRA_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "AC_CODE"='BANK' AND "LDR_TYPE"='1'`,
          vchNo,
        );
        assert.deepEqual(stored, [{ ac: 'BANK', name: 'OUR BANK, TYPED', emp: EMP }]);
        return {
          observation: `the help gave ${EMP}; the typed name is stored on voucher ${vchNo}`,
          expected: { accountHelp: account.heads, name: 'OUR BANK, TYPED' },
          database: { stored },
          downstream: { employeeHelp: blank.heads },
        };
      } finally {
        await run(
          `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"=$2`,
          EMP,
        );
      }
    },
  ),
  C(
    'rows.balance-of-row-1-on-a-reopened-voucher',
    'T05',
    'read-only',
    'TR_CONTRA.cs:2475-2493: a reopened voucher shows the balance of row 1 before its own date and time, so neither it nor a later voucher counts (CON-015)',
    async (ctx) => {
      const { page } = await small(ctx);
      const vchNo = await enter(page, TWO(922.5));
      await page.waitForTimeout(1100);
      await enter(page, TWO(77));
      const [{ opening }] = await ctx.rows(
        `SELECT round(coalesce(sum(coalesce(a."CR_AMT",0)-coalesce(a."DR_AMT",0)),0)::numeric,2)::float opening
           FROM "AC_DATA" a,
                (SELECT max("VCH_DATE") at FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) v
          WHERE a.tenant_id=$1 AND btrim(a."AC_CODE")='BANK' AND a."VCH_DATE"::date <= v.at::date
            AND NOT (a."CO_BOOK"='${BOOK}' AND a."VCH_NO" >= $2)`,
        vchNo,
      );
      const expected =
        opening === 0
          ? ': Amt'
          : `${Math.abs(opening).toFixed(2)} : ${opening > 0 ? 'Cr' : 'Dr'} Amt`;
      await loadByNumber(page, vchNo);
      await page.waitForFunction(
        (text) =>
          document.querySelector('[aria-label="Account balance"]')?.textContent?.trim() === text,
        expected,
      );
      return { observation: `voucher ${vchNo} reopened shows "${expected}"`, expected };
    },
  ),
];
