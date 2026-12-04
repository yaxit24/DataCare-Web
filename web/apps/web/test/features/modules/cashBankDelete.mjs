import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import {
  C,
  RECEIPT_BOOK,
  as,
  deleteLoaded,
  dmy,
  loadReceipt,
  nextNumber,
  openForm,
  receipt,
  recentRow,
  voucherNoHolds,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank, WP-V1F, U122: the order of a Delete's checks (desktop TR_CASH.cs:3207-3215): the Lock Date, then the delete
 * right (the voucher's own USER_DELETE = Y or the form's FRM_DELETE, :2384), and only then "Are You Sure To Delete This
 * Voucher now?", from the form's Delete and from the Recent vouchers alike; a delete that goes through says "Delete Success."
 * before the form clears (TR_CASH.cs:3224, U213). Part of the `cash-bank` feature, run with cashBank.mjs; apart from it so
 * that module, over the size limit, does not grow.
 */

export const bankDeleteCases = [
  C(
    'delete.lock-date-checked-first',
    'T10',
    'refusal',
    'TR_CASH.cs:3207-3215: Delete checks the Lock Date first ("You Cant Save and Delete This Voucher Becouse Lock Date is = ... ....") and only then asks "Are You Sure To Delete This Voucher now?"; a lock the server finds later shows the same text, not the error name; the cursor returns to Voucher No (:2738)',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      const said = [];
      page.on('dialog', (dialog) => said.push(dialog.message()));
      const vchNo = await receipt(page, 777);
      const [{ vd }] = await ctx.rows(
        `SELECT left("VCH_DATE"::text,10) vd FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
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
      const lockText = `You Cant Save and Delete This Voucher Becouse Lock Date is = ${dmy(vd)} ....`;
      const voucherRows = () =>
        ctx.rows(
          `SELECT (SELECT count(*) FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2)::int cash,
                    (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2)::int ledger`,
          vchNo,
        );
      const deletes = () =>
        requests.filter((r) => r.method === 'DELETE' && /\/api\/receipts\//.test(r.path)).length;
      try {
        await page.setViewportSize({ width: 1366, height: 768 });
        // The lock is already set when the voucher is opened: the first check stops the delete, no question is asked.
        await setLock(vd);
        await openForm(page, '/txn/receipt');
        await loadReceipt(page, vchNo);
        const before = await voucherRows();
        said.length = 0;
        await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
        await page.getByText(lockText, { exact: true }).waitFor();
        assert.deepEqual(said, [], 'no question is asked before the lock check');
        assert.equal(deletes(), 0, 'no delete request is sent');
        assert.deepEqual(await voucherRows(), before);

        // The Recent vouchers' Delete reads the voucher and checks first too: the same text, no question, no request.
        await openForm(page, '/txn/receipt');
        said.length = 0;
        await (
          await recentRow(page, vchNo)
        )
          .getByRole('button', { name: 'Delete', exact: true })
          .click();
        await page.getByText(lockText, { exact: true }).waitFor();
        assert.deepEqual(said, [], 'the list asks nothing before the lock check');
        assert.equal(deletes(), 0, 'the list sends no delete request');
        assert.deepEqual(await voucherRows(), before);

        // The lock is set after the voucher was opened: the screen asks, the server refuses, the desktop text shows.
        await setLock(was);
        await openForm(page, '/txn/receipt');
        await loadReceipt(page, vchNo);
        await setLock(vd);
        said.length = 0;
        await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
        await page.getByText(lockText, { exact: true }).waitFor();
        assert.deepEqual(said, ['Are You Sure To Delete This Voucher now?']);
        assert.equal(deletes(), 1);
        assert.equal(await page.getByText('PeriodLockValidationError').count(), 0);
        assert.deepEqual(await voucherRows(), before);

        // With the lock lifted the same delete goes through, and the cursor is back in Voucher No.
        await setLock(was);
        await openForm(page, '/txn/receipt');
        await loadReceipt(page, vchNo);
        said.length = 0;
        const removed = await deleteLoaded(page, vchNo);
        assert.equal(removed.response.status(), 200, await removed.response.text());
        // The form clears after "Delete Success." (TR_CASH.cs:3224, U213): the cursor is back in Voucher No by then.
        await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
        assert.deepEqual(said, ['Are You Sure To Delete This Voucher now?', 'Delete Success.']);
        assert.deepEqual(await voucherRows(), [{ cash: 0, ledger: 0 }]);
        return {
          observation: `lock ${vd}: voucher ${vchNo} kept with the desktop text and no question; a late lock shows the text; unlocked, the delete asks once and removes it`,
          expected: { text: lockText, questions: 1 },
          database: { before },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
        await setLock(was);
      }
    },
  ),
  C(
    'delete.no-right-says-so-before-asking',
    'T10',
    'refusal',
    "TR_CASH.cs:3207-3215: after the Lock Date Delete checks the delete right (the voucher's own USER_DELETE = Y or the form's FRM_DELETE, :2384) and says \"You Have No Rights.....\" before it asks anything, from the form and from the Recent vouchers alike; the voucher's own flag is the override",
    async (ctx) => {
      const admin = await ctx.session();
      const vchNo = await receipt(admin.page, 321);
      // The clerk may open Cash Received and edit, never delete (USER_SET FRM_DELETE = N).
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Transaction','Cash Received','Y','Y','N','Y')`,
        ctx.tenantId,
        USERS.clerk.user,
      );
      try {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const said = [];
        clerk.page.on('dialog', (dialog) => said.push(dialog.message()));
        const deletes = () =>
          clerk.requests.filter((r) => r.method === 'DELETE' && /\/api\/receipts\//.test(r.path))
            .length;
        const voucherRows = async () =>
          (
            await ctx.rows(
              `SELECT count(*)::int n FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          )[0].n;
        const refusal = 'You Have No Rights.....';

        // The form's Delete: the refusal, no question, no request.
        await openForm(clerk.page, '/txn/receipt');
        await loadReceipt(clerk.page, vchNo);
        said.length = 0;
        await clerk.page.getByRole('button', { name: 'Delete', exact: true }).first().click();
        await clerk.page.getByText(refusal, { exact: true }).waitFor();
        assert.deepEqual(said, [], 'no question is asked before the right is checked');
        assert.equal(deletes(), 0);
        assert.equal(await voucherRows(), 1);

        // The Recent vouchers' Delete: the same.
        await openForm(clerk.page, '/txn/receipt');
        said.length = 0;
        await (
          await recentRow(clerk.page, vchNo)
        )
          .getByRole('button', { name: 'Delete', exact: true })
          .click();
        await clerk.page.getByText(refusal, { exact: true }).waitFor();
        assert.deepEqual(said, []);
        assert.equal(deletes(), 0);
        assert.equal(await voucherRows(), 1);

        // The voucher's own USER_DELETE = Y stands in for the right: the question is asked and the delete goes through.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CASH_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          ctx.tenantId,
          RECEIPT_BOOK,
          vchNo,
        );
        await openForm(clerk.page, '/txn/receipt');
        await loadReceipt(clerk.page, vchNo);
        said.length = 0;
        const removed = await deleteLoaded(clerk.page, vchNo);
        assert.equal(removed.response.status(), 200, await removed.response.text());
        await voucherNoHolds(clerk.page, await nextNumber(ctx, RECEIPT_BOOK));
        assert.deepEqual(said, ['Are You Sure To Delete This Voucher now?', 'Delete Success.']);
        assert.equal(await voucherRows(), 0);
        return {
          observation: `clerk without FRM_DELETE: voucher ${vchNo} kept with "${refusal}" from the form and the list, no question; deleted once its own USER_DELETE was Y`,
          expected: { text: refusal, questionsBeforeOverride: 0 },
          database: { rowsAfterTheOverride: await voucherRows() },
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Cash Received'`,
          ctx.tenantId,
          USERS.clerk.user,
        );
      }
    },
  ),
];
