import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import {
  BANK_PAYMENT_BOOK,
  C,
  RECEIPT_BOOK,
  legs,
  loadReceipt,
  nextNumber,
  openForm,
  pickParty,
  save,
  voucherNoHolds,
} from './cashBankSupport.mjs';

/**
 * The Cash/Bank form as TR_CASH lays it out (docs/parity/functions/cash-received.md, cash-payment.md, bank-received.md,
 * bank-payment.md rows 003, 005, 017, 035/036, 061/063 and the negative figures): the grid is the entry, Voucher No is
 * locked, Employee as User, Ac Name typed over. Part of the `cash-bank` feature, run with cashBank.mjs, at 1366x768.
 */
const box = (page, name) => page.getByLabel(name, { exact: true });
const small = async (ctx) => {
  const session = await ctx.session();
  await session.page.setViewportSize({ width: 1366, height: 768 });
  return session;
};
const savedNo = async (response, status = 201) => {
  assert.equal(response.status(), status, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
};
const rowsOf = (ctx, book, vchNo) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"AC_NAME" name,"REC_AMT"::float amt,"KASAR_AMT"::float kasar,"EMP_CODE" emp FROM "CASH_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${book}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const desktopFormCases = [
  C(
    'form.grid-is-the-entry',
    'T01',
    'read-only',
    'TR_CASH.cs:1730-1828: every one of the four menus opens with the grid and one empty row; there is no tick to choose it, no one-party form and no PAN box (:2913-2925)',
    async (ctx) => {
      const { page } = await small(ctx);
      const seen = {};
      for (const path of [
        '/txn/receipt',
        '/txn/receipt?mode=BANK',
        '/txn/payment',
        '/txn/payment?mode=BANK',
      ]) {
        await openForm(page, path);
        if (path.endsWith('BANK')) await box(page, 'Line 1 chq no').waitFor();
        const count = (name) => box(page, name).count();
        seen[path] = [
          await count('Line 1 party'),
          await count('Line 2 party'),
          await count('Line 1 chq no'),
          await count('Party account'),
          await count('PAN'),
          await page.getByRole('checkbox', { name: 'Multi-line' }).count(),
        ];
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        assert.ok(sideways <= 0, `${path} scrolls sideways by ${sideways}px at 1366x768`);
      }
      assert.deepEqual(seen, {
        '/txn/receipt': [1, 0, 0, 0, 0, 0],
        '/txn/receipt?mode=BANK': [1, 0, 1, 0, 0, 0],
        '/txn/payment': [1, 0, 0, 0, 0, 0],
        '/txn/payment?mode=BANK': [1, 0, 1, 0, 0, 0],
      });
      await ctx.shot(page, 'bank-payment-grid-entry-1366x768');
      return { observation: JSON.stringify(seen), expected: 'the grid with one row, in each menu' };
    },
  ),
  C(
    'form.voucher-no-locked',
    'T05',
    'mutation',
    'TR_CASH.cs:3428-3430: Voucher No is read-only until a double click, and read-only again once a voucher is shown (DISPLAY_DATA, :2837)',
    async (ctx) => {
      const { page } = await small(ctx);
      await openForm(page, '/txn/receipt');
      const no = box(page, 'Voucher No');
      const next = await nextNumber(ctx, RECEIPT_BOOK);
      await voucherNoHolds(page, next);
      await page.keyboard.type('77');
      assert.equal(await no.inputValue(), next, 'typing changes nothing while it is locked');
      await pickParty(page, PARTIES.local.code);
      await box(page, 'Line 1 amount').fill('71');
      const vchNo = await savedNo(await save(page, 'Save'));
      await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
      await no.dblclick();
      assert.equal(await no.evaluate((el) => el.readOnly), false, 'a double click opens it');
      await no.fill(vchNo);
      await no.press('Enter');
      await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      assert.equal(await no.evaluate((el) => el.readOnly), true, 'locked with a voucher shown');
      return {
        observation: `77 was not taken; after a double click ${vchNo} opened and the box is locked again`,
        expected: 'as tVchNo_DoubleClick and DISPLAY_DATA',
        database: { rows: await rowsOf(ctx, RECEIPT_BOOK, vchNo) },
        downstream: { vchNo },
      };
    },
  ),
  C(
    'form.ac-name-typed-and-negative-figures',
    'T03',
    'mutation',
    "TR_CASH.cs:1940-1943, :3040: Ac Name is typed over, 50 capitals, and stored as the row's AC_NAME; :3014, :3041-3043: a negative Amount is saved and posted as it stands",
    async (ctx) => {
      const { page } = await small(ctx);
      await openForm(page, '/txn/payment?mode=BANK');
      await pickParty(page, PARTIES.local.code);
      const name = box(page, 'Line 1 name');
      await page.waitForFunction(
        (wanted) => document.querySelector('[aria-label="Line 1 name"]')?.value === wanted,
        PARTIES.local.name,
      );
      await name.fill('another name');
      assert.equal(await name.inputValue(), 'ANOTHER NAME');
      assert.equal(await name.getAttribute('maxlength'), '50');
      await box(page, 'Line 1 amount').fill('-250');
      const vchNo = await savedNo(await save(page, 'Save'));
      const [row] = await rowsOf(ctx, BANK_PAYMENT_BOOK, vchNo);
      assert.deepEqual([row.ac, row.name, row.amt], [PARTIES.local.code, 'ANOTHER NAME', -250]);
      const posted = (await legs(ctx, BANK_PAYMENT_BOOK, vchNo)).map((l) => l.dr - l.cr);
      assert.equal(
        posted.reduce((sum, value) => sum + value, 0),
        0,
        'the legs balance',
      );
      assert.ok(posted.includes(-250), JSON.stringify(posted));
      await loadReceipt(page, vchNo);
      assert.equal(await name.inputValue(), 'ANOTHER NAME', 'shown again when it is opened');
      return {
        observation: `voucher ${vchNo}: ANOTHER NAME, -250, legs ${JSON.stringify(posted)}`,
        expected: 'the typed name and the negative amount in CASH_DATA and AC_DATA',
        database: { row, posted },
        downstream: { legs: posted.length },
      };
    },
  ),
  C(
    'form.employee-as-user',
    'T02',
    'mutation',
    'TR_CASH.cs:2669-2672: with Employee as User = Y the form opens with the employee of the user who is logged in, and shows it again after every save',
    async (ctx) => {
      const EMP = 'E17'; // EMP_CODE is varchar(3)
      const run = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
      const [{ was }] = await ctx.rows(
        `SELECT "EMP_AS_USER" was FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      await run(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01',$2,'E2E Own Employee',$3)`,
        EMP,
        USERS.admin.user,
      );
      await run(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`);
      try {
        const { page } = await small(ctx);
        const shown = () =>
          page.waitForFunction(
            (code) => document.querySelector('[aria-label="Employee"]')?.value === code,
            EMP,
          );
        await openForm(page, '/txn/receipt');
        await shown();
        await pickParty(page, PARTIES.local.code);
        await box(page, 'Line 1 amount').fill('72');
        const vchNo = await savedNo(await save(page, 'Save'));
        await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
        await shown();
        const [row] = await rowsOf(ctx, RECEIPT_BOOK, vchNo);
        assert.equal(row.emp, EMP);
        return {
          observation: `Employee ${EMP} on open (${businessToday()}), saved in ${vchNo} and shown again after the save`,
          expected: { employee: EMP },
          database: { row },
          downstream: { vchNo },
        };
      } finally {
        await run(
          `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          was,
        );
        await run(
          `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"=$2`,
          EMP,
        );
      }
    },
  ),
];
