// WP-FX13: how a new Sales Order opens (CLEAR_DATA, TR_SALE_ORD.cs:8447, :8491-8494), the counter party's question
// (:11703-11738), the bank lock of an estimate book (:10780-10784) and the copies of its Print Menu (:9794, :9899-9917).
import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';

export const salesOrderOpeningCases = ({ C, openOrder, createOrder, loadOrder }) => [
  C(
    'open.counter-party-employee-and-bank-lock',
    'T02',
    'read-only',
    'SOR-003, SOR-015, SOR-018, SOR-023, SOR-162: a new order opens on the order counter party; Enter in its name asks "Creat New Addres ?", Yes goes to the address and No to the grid; EMP_AS_USER proposes the own employee; ESTMATE_BANK_LOCK makes cheque and card read only on a book that is not T',
    async (ctx) => {
      const { page } = await ctx.session();
      const party = page.getByLabel('Customer account', { exact: true });
      const holds = async (box, want) => {
        for (let i = 0; i < 50 && (await box.inputValue()) !== want; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), want);
      };
      const setting = (value) =>
        ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=$2,"ESTMATE_BANK_LOCK"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          value,
        );
      await openOrder(page);
      await holds(party, 'ORDADV');
      // SOR-003: the day name and the time beside the date (mDay, mTime; :2836-2847).
      const day = await page.getByTestId('sales-order-day').innerText();
      const time = await page.getByTestId('sales-order-time').innerText();
      assert.match(day, /^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day$/);
      assert.match(time, /^\d\d:\d\d:\d\d$/);
      const name = page.getByLabel('Customer Name', { exact: true });
      const asked = [];
      let answer = true;
      page.removeAllListeners('dialog');
      page.on('dialog', (dialog) => {
        // The browser's own question about leaving an unsaved entry is not one of the program's.
        if (dialog.type() === 'beforeunload') return void dialog.accept();
        asked.push(dialog.message());
        void (answer ? dialog.accept() : dialog.dismiss());
      });
      const focus = () =>
        page.evaluate(
          () => document.activeElement?.id || document.activeElement?.getAttribute('aria-label'),
        );
      await name.fill('MEENA');
      await name.press('Enter');
      const yes = await focus();
      answer = false;
      await name.press('Enter');
      const no = await focus();
      assert.deepEqual([yes, no], ['sales-header-address1', 'Tag item 1']);
      assert.deepEqual(asked, ['Creat New Addres ?', 'Creat New Addres ?']);
      const cheque = page.getByLabel('Cheque Amt', { exact: true });
      const open = await cheque.evaluate((el) => el.readOnly);
      const employee = { code: 'SOU' };
      await setting('Y');
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01',$2,'OWN EMPLOYEE',$3)`,
        ctx.tenantId,
        employee.code,
        USERS.admin.user,
      );
      try {
        await openOrder(page);
        await holds(party, 'ORDADV');
        await page.getByText('Order details', { exact: true }).click();
        await holds(page.locator('#sales-header-empCode'), employee.code);
        const locked = [];
        for (const label of ['Cheque Amt', 'Card Amt', 'Upi / Cash Amt'])
          locked.push(await page.getByLabel(label, { exact: true }).evaluate((el) => el.readOnly));
        assert.deepEqual([open, ...locked], [false, true, true, false]);
        return {
          observation: `opened on ORDADV, ${day} ${time}; Yes ${yes}, No ${no}; employee ${employee.code}; cheque and card locked`,
          expected: { party: 'ORDADV', question: 'Creat New Addres ?', locked: ['Cheque', 'Card'] },
        };
      } finally {
        await setting('N');
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"=$2`,
          ctx.tenantId,
          employee.code,
        );
      }
    },
  ),
  C(
    'print.menu-copies',
    'T16',
    'output',
    'SOR-261: Print asks for the copies (MS_PRINT) and prints a sheet for each ticked one with its caption (TR_SALE_ORD.cs:9794, :9899-9917)',
    async (ctx) => {
      const { page } = await ctx.session();
      const vchNo = await createOrder(ctx, page);
      await page.reload();
      await openOrder(page);
      await loadOrder(page, vchNo);
      await page.getByRole('button', { name: 'Print', exact: true }).first().click();
      const menu = page.getByRole('dialog', { name: 'Print Menu' });
      await menu.waitFor();
      await menu.getByLabel('Triplicate', { exact: false }).check();
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        menu.getByRole('button', { name: 'Print', exact: true }).click(),
      ]);
      await popup.locator('.order-page').first().waitFor();
      const sheets = await popup.locator('.order-page').count();
      const text = await popup.locator('body').innerText();
      const captions = [
        'ORIGINAL FOR RECIPIENT',
        'DUPLICATE FOR SUPPLIER',
        'TRIPLICATE FOR TRANSPORTER',
      ];
      const shown = captions.filter((caption) => text.includes(caption));
      await popup.close();
      assert.equal(sheets, 2);
      assert.deepEqual(shown, [captions[0], captions[2]]);
      return {
        observation: `order ${vchNo}: ${sheets} sheets, ${shown.join(' and ')}`,
        expected: { sheets: 2, captions: [captions[0], captions[2]] },
        output: { sheets, captions: shown },
      };
    },
  ),
];
