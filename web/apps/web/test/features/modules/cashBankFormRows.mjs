import { closePrintMenu } from './printMenu.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { readHelp } from './codeHelpShared.mjs';
import { C, as, openForm, pickParty, save } from './cashBankSupport.mjs';

/**
 * The rows the four Cash/Bank menus share (docs/parity/functions/cash-received.md, cash-payment.md, bank-received.md,
 * bank-payment.md): box lengths, the employee's name, the account help, the arrow keys, the Alt letters and the print
 * right. Each case drives all four menus. Part of the `cash-bank` feature, run with cashBank.mjs.
 */
const MENUS = [
  ['/txn/receipt', 'Cash Received'],
  ['/txn/receipt?mode=BANK', 'Bank Received'],
  ['/txn/payment', 'Cash Payment'],
  ['/txn/payment?mode=BANK', 'Bank Payment'],
];
const box = (page, name) => page.getByLabel(name, { exact: true });
const focused = (page, label) =>
  page.waitForFunction((l) => document.activeElement?.getAttribute('aria-label') === l, label);
const saveOne = async (page, amount) => {
  await pickParty(page, PARTIES.local.code);
  await box(page, 'Line 1 amount').fill(String(amount));
  const response = await save(page, 'Save');
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
};
const reopen = async (page, vchNo) => {
  await box(page, 'Voucher No').dblclick();
  await box(page, 'Voucher No').fill(vchNo);
  await box(page, 'Voucher No').press('Enter');
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
};

export const formRowCases = [
  C(
    'rows.employee-name-and-box-lengths',
    'T02',
    'mutation',
    'TR_CASH.cs:1576-1589, :3612-3621, :2753-2758: the Employee box takes 3 characters and its name stands beside it after a typed code and on a reopened voucher; Voucher No (:1359) and AcCode (:1933) take 8',
    async (ctx) => {
      const EMP = 'E18';
      const NAME = 'E2E Named Employee';
      const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
      await run(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,$3)`,
        EMP,
        NAME,
      );
      const seen = {};
      try {
        const { page } = await ctx.session();
        for (const [path, menu] of MENUS) {
          await openForm(page, path);
          const lengths = [];
          for (const label of ['Voucher No', 'Line 1 party', 'Employee'])
            lengths.push(await box(page, label).evaluate((el) => el.maxLength));
          const name = page.getByTestId('employee-name');
          assert.equal(await name.count(), 0, 'no name beside an empty box');
          await box(page, 'Employee').click();
          await page.keyboard.type(EMP);
          await page.keyboard.press('Enter');
          await name.waitFor();
          await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Save'); // U340
          const typed = await name.innerText();
          const vchNo = await saveOne(page, 73);
          await name.waitFor({ state: 'detached' });
          await reopen(page, vchNo);
          await name.waitFor();
          seen[menu] = { lengths, typed, reopened: await name.innerText() };
        }
        const same = { lengths: [8, 8, 3], typed: NAME, reopened: NAME };
        assert.deepEqual(seen, Object.fromEntries(MENUS.map(([, menu]) => [menu, same])));
        return {
          observation: `${NAME} beside ${EMP} on all four menus, typed and reopened`,
          expected: same,
          database: { seen },
          downstream: { menus: MENUS.length },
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
    'rows.account-help-and-arrows',
    'T05',
    'read-only',
    'TR_CASH.cs:2227-2247: the account help shows name, code, group, area, address, city and mobile; :2139-2213: Left, Right, Up and Down move between the cells',
    async (ctx) => {
      const { page } = await ctx.session();
      const seen = {};
      for (const [path, menu] of MENUS) {
        await openForm(page, path);
        await box(page, 'Line 1 party').focus();
        await page.keyboard.press('F1');
        const { heads } = await readHelp(page);
        await pickParty(page, PARTIES.local.code);
        await newRow(page);
        await box(page, 'Line 1 party').focus();
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowRight');
        await focused(page, 'Line 1 name');
        await page.keyboard.press('ArrowDown');
        await focused(page, 'Line 2 name');
        await page.keyboard.press('ArrowUp');
        await focused(page, 'Line 1 name');
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowLeft');
        await focused(page, 'Line 1 party');
        seen[menu] = heads;
      }
      const heads = ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'];
      assert.deepEqual(seen, Object.fromEntries(MENUS.map(([, menu]) => [menu, heads])));
      return {
        observation: 'seven columns in the desktop order and the four arrows on all four menus',
        expected: { heads },
      };
    },
  ),
  C(
    'rows.alt-letters',
    'T05',
    'mutation',
    'TR_CASH.cs:1393-1446: &Print, &Save, &Cancel, &Delete and E&xit are Alt+P, S, C, D and X',
    async (ctx) => {
      const { page } = await ctx.session();
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      const seen = {};
      for (const [path, menu] of MENUS) {
        await openForm(page, path);
        // Alt+C empties the entry.
        await pickParty(page, PARTIES.local.code);
        await page.keyboard.press('Alt+c');
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Line 1 party"]')?.value === '',
        );
        // Alt+S saves.
        await pickParty(page, PARTIES.local.code);
        await box(page, 'Line 1 amount').fill('74');
        const [saved] = await Promise.all([
          page.waitForResponse(
            (r) =>
              /\/api\/(receipts|payments)(\/|$)/.test(new URL(r.url()).pathname) &&
              r.request().method() === 'POST',
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        await page.getByText(`Saved — Voucher #${Number(vchNo)}`, { exact: false }).waitFor();
        await closePrintMenu(page);
        await reopen(page, vchNo);
        // Alt+P opens the Print Menu.
        await page.keyboard.press('Alt+p');
        const print = page.getByRole('dialog', { name: 'Print Menu' });
        await print.waitFor();
        await page.keyboard.press('Escape');
        await print.waitFor({ state: 'detached' });
        // Alt+D asks and deletes (the runner answers Yes to every question).
        said.length = 0;
        const [removed] = await Promise.all([
          page.waitForResponse((r) => r.request().method() === 'DELETE'),
          page.keyboard.press('Alt+d'),
        ]);
        assert.equal(removed.status(), 200, await removed.text());
        await page.waitForFunction(() => !document.querySelector('[data-mnemonic="delete"]'));
        const question = said[0];
        // Alt+X leaves the form.
        await page.keyboard.press('Alt+x');
        await page.waitForURL((url) => !url.pathname.startsWith('/txn/'));
        seen[menu] = { vchNo, question };
      }
      for (const { question } of Object.values(seen))
        assert.equal(question, 'Are You Sure To Delete This Voucher now?');
      return {
        observation: 'Alt+C, S, P, D and X did their buttons on all four menus',
        expected: { question: 'Are You Sure To Delete This Voucher now?' },
        database: { seen },
        downstream: { menus: MENUS.length },
      };
    },
  ),
  C(
    'rows.print-right',
    'T11',
    'refusal',
    'TR_CASH.cs:3251-3256: without the print right the Print button and the print that follows a save answer "You Have No Print Rights....."',
    async (ctx) => {
      const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
      for (const [, menu] of MENUS)
        await run(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Cash / Bank',$3,'Y','Y','N','N')`,
          USERS.printViewer.user,
          menu,
        );
      const seen = {};
      try {
        const { page } = await ctx.session(as(USERS.printViewer.user));
        const refusal = page.getByText('You Have No Print Rights.....', { exact: true });
        for (const [path, menu] of MENUS) {
          await openForm(page, path);
          const vchNo = await saveOne(page, 75);
          await refusal.first().waitFor();
          await openForm(page, path);
          assert.equal(await refusal.count(), 0);
          await reopen(page, vchNo);
          await page.getByRole('button', { name: 'Print', exact: true }).first().click();
          await refusal.first().waitFor();
          assert.equal(await page.getByRole('dialog', { name: 'Print Menu' }).count(), 0);
          seen[menu] = vchNo;
        }
        return {
          observation: 'the desktop text after a save and on Print, on all four menus',
          expected: { message: 'You Have No Print Rights.....' },
          database: { seen },
        };
      } finally {
        await run(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "MAIN_MENU"='Cash / Bank' AND "SUB_MENU" = ANY($3::text[])`,
          USERS.printViewer.user,
          MENUS.map(([, menu]) => menu),
        );
      }
    },
  ),
];
