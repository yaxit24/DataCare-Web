// WP-FX13: "New account" from a form's own account help. F1 in MS_HELP sets MsCreat (MS_HELP.cs:2240-2253), the form opens the
// Party master with its account group, and the saved code comes back to the box the help was opened from.
import assert from 'node:assert/strict';

const any = (page) => page.getByPlaceholder('search accounts… (F1)').first();
const label = (name) => (page) => page.getByLabel(name, { exact: true }).first();
/** Form, its account box, the group it hands over, and the ledger rows this proves. */
const FORMS = [
  ['PUR-014', '/txn/purchase', any, '05'], // TR_PURC.cs:14255-14267
  ['PRT-009', '/txn/purchase-return', label('Supplier account'), '10'], // TR_KR_ISU.cs:5832-5850
  ['SAL-426', '/txn/sales', any, '20'], // TR_SALE.cs:17508-17512
  ['SRT-013', '/txn/sale-return', any, '20'], // TR_SALE_RTN.cs:15566-15572
  ['SOR-012', '/txn/sales-order', label('Customer account'), '20'], // TR_SALE_ORD.cs:10452-10458
  ['WHS-022', '/txn/wholesale-sale', label('Party'), '20'], // TR_WH_SALE.cs:14555-14561
  ['CRC-034', '/txn/receipt', any, ''], // TR_CASH.cs:2254-2260
  ['CPY-034', '/txn/payment', any, ''],
  ['BRC-033', '/txn/receipt?mode=BANK', any, ''],
  ['BPY-034', '/txn/payment?mode=BANK', any, ''],
  ['CON-029', '/txn/contra', label('Account row 1'), ''], // TR_CONTRA.cs:1957-1963
  ['FJV-030', '/txn/fine-jv', label('AcCode row 1'), ''], // the same form in FINE JV mode
  ['POP-006', '/txn/ac-opbl', label('Party Code'), ''], // TR_AC_OPBL.cs:2948-2956
  ['AIS-010', '/txn/tour', label('Party Code'), ''], // TR_APR_ISU.cs:7402-7412
  ['ORC-023', '/txn/order-cancel', label('PaiidAc row 1'), ''], // TR_SL_ORD_ADJ.cs:2713-2719
];

export const newAccountCase = (C) =>
  C(
    'help.new-account-from-every-form',
    'T04',
    'mutation',
    'PUR-014, PRT-009, SAL-426, SRT-013, SOR-012, WHS-022, CRC-034, CPY-034, BRC-033, BPY-034, CON-029, FJV-030, POP-006, AIS-010, ORC-023: F1 in the account help opens a new account with the group of the form (MS_HELP.cs:2240-2253), and the saved code and name come back to the box',
    async (ctx) => {
      const { page } = await ctx.session();
      const made = [];
      const saved = [];
      try {
        for (const [row, route, boxOf, group] of FORMS) {
          await page.goto(route);
          const box = boxOf(page);
          await box.waitFor();
          // A form's opening default (cash account, counter party) may arrive a moment after the box.
          await page.waitForLoadState('networkidle');
          await box.focus();
          await page.keyboard.press('F1');
          await page.getByLabel('Help search', { exact: true }).waitFor();
          // The button in the help does what F1 does (owner decision, 31 Dec).
          if (row === 'SAL-426')
            await page.getByRole('button', { name: 'New Account (F1)', exact: true }).click();
          else await page.keyboard.press('F1');
          const dialog = page.getByRole('dialog', { name: 'New Account' });
          await dialog.waitFor();
          const groupBox = dialog.getByLabel('Account Group', { exact: true });
          assert.equal(await groupBox.inputValue(), group, `${row}: the group the form hands over`);
          if (!group) await groupBox.fill('20');
          const name = `E2EN ${row.replace('-', ' ')}`;
          await dialog.getByLabel('Account Name', { exact: true }).fill(name);
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/masters/party-master' &&
                r.request().method() === 'POST',
            ),
            dialog.getByRole('button', { name: 'Save', exact: true }).click(),
          ]);
          assert.ok(response.status() < 300, `${row}: ${await response.text()}`);
          const { code } = await response.json();
          made.push(code);
          await dialog.waitFor({ state: 'detached' });
          for (let i = 0; i < 50 && (await box.inputValue()) !== code; i++)
            await page.waitForTimeout(100);
          assert.equal(await box.inputValue(), code, `${row}: the new code is in the box`);
          const [account] = await ctx.rows(
            `SELECT "AC_NAME" name,"AC_GR" gr FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            code,
          );
          assert.deepEqual(account, { name, gr: group || '20' }, row);
          saved.push({ row, code, ...account });
        }
        return {
          observation: `${saved.length} forms made an account from their help and took its code`,
          expected: FORMS.map(([row, , , group]) => ({ row, group: group || 'typed: 20' })),
          database: { saved },
          downstream: { boxes: made },
        };
      } finally {
        for (const code of made)
          for (const table of ['AC_MAST', 'AC_MAST_SRNO'])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
              ctx.tenantId,
              code,
            );
      }
    },
  );
