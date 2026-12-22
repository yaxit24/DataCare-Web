import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { isoOfBox } from './dateBox.mjs';
import {
  BANK_CHARGES_AC,
  BANK_PAYMENT_BOOK,
  BANK_RECEIPT_BOOK,
  BOOK_BANK,
  C,
  RECEIPT_BOOK,
  loadReceipt,
  nextNumber,
  openForm,
  pickParty,
  save,
  voucherNoHolds,
} from './cashBankSupport.mjs';

/**
 * Cash/Bank, WP-V1F: the bank layout of one party, the payee, and the cleared boxes and the cursor after a save, an
 * edit included (desktop TR_CASH; web /txn/receipt and /txn/payment). Part of the `cash-bank` feature, run with
 * cashBank.mjs; apart from it so that module, over the size limit, does not grow.
 *
 *   B117/U117  TR_CASH.cs:1754-1772: a BANK REC / BANK PAY book always lays out Chq No, Clearing Dt and Charges; Bank_Ledr
 *              posts the charges legs to the book's slot 3 (Ac_Ledr.cs:595-609).
 *   B118/U116  :2297-2300 a BANK PAY pick of the last row names the payee; :2609-2619, :2674-2683, :2738 CLEAR_DATA blanks
 *              every box, writes the next number into Voucher No and focuses it, after every save, an edit included
 *              (:3092-3103).
 */

/** The value of a single-party box that has a visible caption but no accessible name. */
const captioned = (page, caption) =>
  page
    .locator('.field', { has: page.locator('label', { hasText: new RegExp(`^${caption}$`) }) })
    .locator('input')
    .inputValue();

/** Wait until a labelled box holds a value: a pick fills the payee a moment after Enter. */
const boxHolds = (page, label, value) =>
  page.waitForFunction(
    // A date box shows dd/mm/yyyy (DesktopDateInput); the cases name the ISO day.
    ([name, wanted]) =>
      document.querySelector(`[aria-label="${name}"]`)?.value ===
      wanted.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1'),
    [label, value],
  );

/** Every box of the single-party entry (TR_CASH CLEAR_DATA blanks them all, :2609-2619). */
async function entryBoxes(page) {
  const named = async (label) => page.getByLabel(label, { exact: true }).inputValue();
  return {
    party: await named('Party account'),
    partyName: await captioned(page, 'Party Name'),
    amount: await named('Amount'),
    narration: await named('Narration'),
    cheque: await named('Cheque No'),
    clearing: isoOfBox(await named('Clearing date')),
    charges: await named('Charges'),
    payee: await named('Chq Ac Name'),
    bank: await named('Bank Name'),
    pan: await named('PAN'),
    kasar: await named('Kasar ₹ (write-off)'),
  };
}

/** Every box of the single-party entry blank, except the Clearing Dt, which holds the voucher date again (U241): what CLEAR_DATA leaves (TR_CASH.cs:2609-2619, the row CommPassAdd appends :1861-1868). */
const BLANK_BOXES = {
  party: '',
  partyName: '',
  amount: '',
  narration: '',
  cheque: '',
  charges: '',
  payee: '',
  bank: '',
  pan: '',
  kasar: '',
};
/** The first day of the company's newest year: a day inside the year that is not today. */
const yearOpening = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0].op;

export const bankEntryCases = [
  C(
    'entry.bank-single-line-cells',
    'T02',
    'mutation',
    "TR_CASH.cs:1754-1772: a BANK REC book always lays out Chq No, Clearing Dt and Charges, so one party in Bank Received (BANK mode) takes them; Bank_Ledr posts the charges legs 05/06 to the book's slot 3 (Ac_Ledr.cs:595-597) and the voucher reopens in the bank layout, not as a cheque mode",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/receipt?mode=BANK');
        assert.equal(await page.getByLabel('Mode', { exact: true }).inputValue(), 'bank');
        for (const label of ['Cheque No', 'Clearing date', 'Charges', 'Chq Ac Name', 'Bank Name'])
          await page.getByLabel(label, { exact: true }).waitFor();
        const voucherDate = isoOfBox(
          await page.getByLabel('Voucher date', { exact: true }).inputValue(),
        );
        const clearing = new Date(`${voucherDate}T00:00:00Z`);
        clearing.setUTCDate(clearing.getUTCDate() + 5);
        const clr = clearing.toISOString().slice(0, 10);
        await pickParty(page, PARTIES.local.code);
        await page.getByLabel('Cheque No', { exact: true }).fill('987654');
        await page.getByLabel('Clearing date', { exact: true }).fill(clr);
        await page.getByLabel('Amount', { exact: true }).fill('2500');
        await page.getByLabel('Charges', { exact: true }).fill('18.5');
        await page.getByLabel('Chq Ac Name', { exact: true }).fill('E2E PAYER');
        await page.getByLabel('Bank Name', { exact: true }).fill('E2E BANK ONE');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px at 1366x768`);
        await ctx.shot(page, 'bank-receipt-one-party-1366x768');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const cashRows = () =>
          ctx.rows(
            `SELECT "AC_CODE" ac,"REC_AMT"::float amt,"BANK_CHARGES"::float chg,"CHQ_NO" chq,left("CLR_DATE"::text,10) clr,
                      "CHQ_PRINT_NAME" cpn,"BANK_NAME" bank
                 FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
        const ledgerRows = () =>
          ctx.rows(
            `SELECT btrim(substr("LEDR_KEY",22)) k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr,coalesce("CHQ_NO",'') chq
                 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
        const saved = await cashRows();
        assert.deepEqual(saved, [
          {
            ac: PARTIES.local.code,
            amt: 2500,
            chg: 18.5,
            chq: '987654',
            clr,
            cpn: 'E2E PAYER',
            bank: 'E2E BANK ONE',
          },
        ]);
        // Bank_Ledr: 01 party Cr / 02 bank Dr; 05 bank Cr the charges / 06 the charges account Dr (Ac_Ledr.cs:587-597).
        const shape = (rows) => rows.map((r) => [r.k, r.ac, r.dr, r.cr]);
        const ledger = await ledgerRows();
        assert.deepEqual(shape(ledger), [
          ['101', PARTIES.local.code, 0, 2500],
          ['102', BOOK_BANK, 2500, 0],
          ['105', BOOK_BANK, 0, 18.5],
          ['106', BANK_CHARGES_AC, 18.5, 0],
        ]);
        assert.ok(
          ledger.every((r) => r.chq === '987654'),
          'the cheque number is on every leg',
        );

        // Reopen: the bank layout with its cells, in BANK mode (the reader used to answer CHEQUE for a voucher with a cheque no).
        await openForm(page, '/txn/receipt?mode=BANK');
        await loadReceipt(page, vchNo);
        assert.equal(await page.getByLabel('Mode', { exact: true }).inputValue(), 'bank');
        assert.deepEqual(
          {
            cheque: await page.getByLabel('Cheque No', { exact: true }).inputValue(),
            clearing: isoOfBox(
              await page.getByLabel('Clearing date', { exact: true }).inputValue(),
            ),
            charges: await page.getByLabel('Charges', { exact: true }).inputValue(),
            payee: await page.getByLabel('Chq Ac Name', { exact: true }).inputValue(),
            bank: await page.getByLabel('Bank Name', { exact: true }).inputValue(),
            amount: await page.getByLabel('Amount', { exact: true }).inputValue(),
          },
          {
            cheque: '987654',
            clearing: clr,
            charges: '18.50',
            payee: 'E2E PAYER',
            bank: 'E2E BANK ONE',
            amount: '2500.00',
          },
        );
        // Saved again as it stands, nothing changes (T08).
        const unchanged = await save(page, `Update #${vchNo}`);
        assert.equal(unchanged.status(), 200, await unchanged.text());
        assert.deepEqual(await cashRows(), saved);
        assert.deepEqual(await ledgerRows(), ledger);

        // The save cleared the screen (CLEAR_DATA, TR_CASH.cs:3092-3103): open the voucher again for the edit.
        await loadReceipt(page, vchNo);
        // Edit: other charges, the cheque number and the clearing date cleared.
        await page.getByLabel('Charges', { exact: true }).fill('20');
        await page.getByLabel('Cheque No', { exact: true }).fill('');
        await page.getByLabel('Clearing date', { exact: true }).fill('');
        const edited = await save(page, `Update #${vchNo}`);
        assert.equal(edited.status(), 200, await edited.text());
        const after = await cashRows();
        assert.deepEqual(after, [{ ...saved[0], chg: 20, chq: '', clr: voucherDate }]);
        assert.deepEqual(shape(await ledgerRows()), [
          ['101', PARTIES.local.code, 0, 2500],
          ['102', BOOK_BANK, 2500, 0],
          ['105', BOOK_BANK, 0, 20],
          ['106', BANK_CHARGES_AC, 20, 0],
        ]);
        return {
          observation: `voucher ${vchNo}: charges 18.5 posted to ${BANK_CHARGES_AC}, reopened in BANK mode, unchanged save a no-op, then edited to charges 20`,
          expected: 'bank cells saved, reopened, unchanged and edited',
          database: { saved, ledger, after },
          downstream: { legs: ledger.length },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'entry.bank-payment-clears-and-refocuses',
    'T02',
    'mutation',
    'TR_CASH.cs:2297-2300 (a BANK PAY pick always sets Chq Ac Name), :2609-2619 (CLEAR_DATA blanks every box), :2674-2683 and :2738 (the next number goes into Voucher No and takes the focus): after a cheque is saved no box keeps the old payee, bank or PAN, and the next party pick names the next payee',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/payment?mode=BANK');
        assert.equal(
          await page.getByRole('combobox', { name: 'Configured book', exact: true }).inputValue(),
          BANK_PAYMENT_BOOK,
        );
        const first = await nextNumber(ctx, BANK_PAYMENT_BOOK);
        // The pick names the payee; the operator overtypes it, as a cheque to another name.
        await pickParty(page, PARTIES.local.code);
        // A BANK PAY pick sets the Chq Ac Name box to the account name (TR_CASH.cs:2299).
        await boxHolds(page, 'Chq Ac Name', PARTIES.local.name);
        await page.getByLabel('Chq Ac Name', { exact: true }).fill('E2E PAYEE ONE');
        await page.getByLabel('Bank Name', { exact: true }).fill('E2E BANK ONE');
        await page.getByLabel('PAN', { exact: true }).fill('ABCDE1234F');
        await page.getByLabel('Cheque No', { exact: true }).fill('555111');
        await page.getByLabel('Amount', { exact: true }).fill('120');
        await page.getByLabel('Charges', { exact: true }).fill('3');
        await page.getByLabel('Narration', { exact: true }).fill('FIRST CHEQUE');
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        assert.ok(sideways <= 0, `the page scrolls sideways by ${sideways}px at 1366x768`);
        await ctx.shot(page, 'bank-payment-cheque-1366x768');
        const one = await save(page, 'Save');
        assert.equal(one.status(), 201, await one.text());
        assert.equal(String((await one.json()).vchNo).padStart(5, '0'), first);

        // U116: Voucher No holds the next number as its value (not a placeholder) and has the cursor.
        const second = String(Number(first) + 1).padStart(5, '0');
        await voucherNoHolds(page, second);
        await ctx.shot(page, 'after-save-boxes-cleared');
        // B118: no box keeps what the saved cheque had; the Clearing Dt holds the voucher date again (CommPassAdd,
        // TR_CASH.cs:1861-1868; U241), so the box the save would store is what the operator sees.
        const today = businessToday(); // the browser runs in the business zone (harness.mjs)
        assert.deepEqual(await entryBoxes(page), {
          party: '',
          partyName: '',
          amount: '',
          narration: '',
          cheque: '',
          clearing: today,
          charges: '',
          payee: '',
          bank: '',
          pan: '',
          kasar: '',
        });
        // Enter on the number the next save takes is a new entry: on to the date, no "not found".
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher date',
        );
        assert.equal(
          await page.locator('.msg.err').count(),
          0,
          'no error after Enter on the next number',
        );

        // The next cheque: the pick names its own payee, also over a payee already typed (TR_CASH.cs:2297-2300).
        await pickParty(page, PARTIES.interState.code);
        // The old rule filled the box only when it was empty, so this cheque would have kept the first payee.
        await boxHolds(page, 'Chq Ac Name', PARTIES.interState.name);
        await page.getByLabel('Chq Ac Name', { exact: true }).fill('SOMEONE ELSE');
        await pickParty(page, PARTIES.local.code);
        // A pick sets the payee whether the box is empty or not.
        await boxHolds(page, 'Chq Ac Name', PARTIES.local.name);
        assert.equal(await page.getByLabel('Bank Name', { exact: true }).inputValue(), '');
        await page.getByLabel('Cheque No', { exact: true }).fill('555112');
        await page.getByLabel('Amount', { exact: true }).fill('130');
        const two = await save(page, 'Save');
        assert.equal(two.status(), 201, await two.text());
        const rows = await ctx.rows(
          `SELECT "VCH_NO" v,"CHQ_NO" chq,"CHQ_PRINT_NAME" cpn,"BANK_NAME" bank,"BANK_CHARGES"::float chg,"IT_DESC" remark
               FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_PAYMENT_BOOK}' AND "VCH_NO" IN ($2,$3) ORDER BY "VCH_NO"`,
          first,
          second,
        );
        assert.deepEqual(rows, [
          {
            v: first,
            chq: '555111',
            cpn: 'E2E PAYEE ONE',
            bank: 'E2E BANK ONE',
            chg: 3,
            remark: 'FIRST CHEQUE',
          },
          { v: second, chq: '555112', cpn: PARTIES.local.name, bank: '', chg: 0, remark: '' },
        ]);
        return {
          observation: `cheques ${first} and ${second}: the second carries its own payee and no bank of the first`,
          expected:
            'boxes cleared, payee set on every BANK PAY pick, next number in Voucher No with the focus',
          database: { rows },
          downstream: { next: String(Number(second) + 1).padStart(5, '0') },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
  C(
    'edit.update-clears-like-clear-data',
    'T09',
    'mutation',
    'TR_CASH.cs:3092-3103 runs CLEAR_DATA after every successful save, an edit included: every box blank (:2609-2619), the date back to the system date (:2623), Employee blank (:2669-2673), the next number in Voucher No with the cursor (:2674-2683, :2738); a BANK PAY pick of the last row names the payee also on a voucher read back (:2297-2300, DISPLAY_DATA :2782-2826)',
    async (ctx) => {
      const { page } = await ctx.session();
      const EMP = 'E16'; // EMP_CODE is varchar(3)
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,'E2E Updater')`,
        ctx.tenantId,
        EMP,
      );
      try {
        await page.setViewportSize({ width: 1366, height: 768 });
        await openForm(page, '/txn/payment?mode=BANK');
        assert.equal(
          await page.getByRole('combobox', { name: 'Configured book', exact: true }).inputValue(),
          BANK_PAYMENT_BOOK,
        );
        await pickParty(page, PARTIES.local.code);
        await boxHolds(page, 'Chq Ac Name', PARTIES.local.name);
        await page.getByLabel('Chq Ac Name', { exact: true }).fill('E2E FIRST PAYEE');
        await page.getByLabel('Bank Name', { exact: true }).fill('E2E BANK ONE');
        await page.getByLabel('Cheque No', { exact: true }).fill('777001');
        await page.getByLabel('Amount', { exact: true }).fill('300');
        await page.getByLabel('Charges', { exact: true }).fill('4');
        const employee = page.getByPlaceholder('search employees… (F1)', { exact: true });
        await employee.fill(EMP);
        await employee.locator('xpath=..').getByText(EMP, { exact: true }).first().waitFor();
        await employee.press('Enter');
        const created = await save(page, 'Save');
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');

        // Open it again (the save cleared the screen): the boxes hold what was saved.
        await loadReceipt(page, vchNo);
        assert.equal(
          await page.getByLabel('Chq Ac Name', { exact: true }).inputValue(),
          'E2E FIRST PAYEE',
        );
        // A change of party on the voucher read back names its new payee: its one row is the grid's last row.
        await pickParty(page, PARTIES.interState.code);
        await boxHolds(page, 'Chq Ac Name', PARTIES.interState.name);
        const opening = await yearOpening(ctx);
        const today = businessToday(); // the browser runs in the business zone (harness.mjs)
        assert.notEqual(
          opening,
          today,
          'the edited date differs from the day the screen resets to',
        );
        await page.getByLabel('Voucher date', { exact: true }).fill(opening);
        await page.getByLabel('Amount', { exact: true }).fill('310');
        await ctx.shot(page, 'bank-payment-edit-1366x768');
        const updated = await save(page, `Update #${vchNo}`);
        assert.equal(updated.status(), 200, await updated.text());

        // CLEAR_DATA ran: no voucher open, every box blank, the date and Employee reset, the next number with the cursor.
        await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
        await voucherNoHolds(page, await nextNumber(ctx, BANK_PAYMENT_BOOK));
        await ctx.shot(page, 'after-update-boxes-cleared');
        // CLEAR_DATA's Clearing Dt is the voucher date again (CommPassAdd, TR_CASH.cs:1861-1868; U241).
        const { clearing, ...blankBoxes } = BLANK_BOXES;
        assert.deepEqual(await entryBoxes(page), { ...blankBoxes, clearing: today });
        assert.equal(
          isoOfBox(await page.getByLabel('Voucher date', { exact: true }).inputValue()),
          today,
        );
        assert.equal(await employee.inputValue(), '');
        assert.equal(await page.getByRole('button', { name: /^Update #/ }).count(), 0);

        const [row] = await ctx.rows(
          `SELECT "AC_CODE" ac,"REC_AMT"::float amt,"CHQ_NO" chq,"CHQ_PRINT_NAME" cpn,"BANK_NAME" bank,
                  "BANK_CHARGES"::float chg,"EMP_CODE" emp,left("VCH_DATE"::text,10) vd
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BANK_PAYMENT_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // The payee is the new party's name; the bank, cheque, charges and Employee the voucher had are kept.
        assert.deepEqual(row, {
          ac: PARTIES.interState.code,
          amt: 310,
          chq: '777001',
          cpn: PARTIES.interState.name,
          bank: 'E2E BANK ONE',
          chg: 4,
          emp: EMP,
          vd: opening,
        });
        return {
          observation: `cheque ${vchNo} edited: payee ${row.cpn}, date ${opening}; the screen is clear, Voucher No holds the next number`,
          expected: 'payee follows the pick, every box blank after the update',
          database: { row },
          downstream: { today },
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"=$2`,
          ctx.tenantId,
          EMP,
        );
      }
    },
  ),
  C(
    'edit.multi-line-update-clears',
    'T09',
    'mutation',
    'TR_CASH.cs:3092-3103: an edit of a grid voucher clears the screen as a new one does: the grid is one blank row again, no voucher is open, and the next number is in Voucher No with the cursor (:2605-2738, :2674-2683, :2738)',
    async (ctx) => {
      const { page } = await ctx.session();
      await openForm(page, '/txn/receipt');
      await page.getByRole('checkbox', { name: 'Multi-line' }).check();
      await page.getByRole('button', { name: '+ Add line', exact: true }).click();
      const fillLine = async (n, party, amount) => {
        const box = page.getByLabel(`Line ${n} party`, { exact: true });
        await box.fill(party);
        await box.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
        await box.press('Enter');
        await page.getByLabel(`Line ${n} amount`, { exact: true }).fill(amount);
      };
      await fillLine(1, PARTIES.local.code, '210');
      await fillLine(2, PARTIES.interState.code, '120');
      const created = await save(page, 'Save');
      assert.equal(created.status(), 201, await created.text());
      const vchNo = String((await created.json()).vchNo).padStart(5, '0');

      await loadReceipt(page, vchNo);
      assert.equal(await page.getByLabel('Line 2 amount', { exact: true }).inputValue(), '120.00');
      await page.getByLabel('Line 1 amount', { exact: true }).fill('215');
      const updated = await save(page, `Update #${vchNo}`);
      assert.equal(updated.status(), 200, await updated.text());

      await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
      await voucherNoHolds(page, await nextNumber(ctx, RECEIPT_BOOK));
      assert.equal(await page.getByLabel('Line 1 amount', { exact: true }).inputValue(), '');
      assert.equal(await page.getByLabel('Line 2 amount', { exact: true }).count(), 0);
      const rows = await ctx.rows(
        `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt FROM "CASH_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='${RECEIPT_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      );
      assert.deepEqual(rows, [
        { sr: 1, ac: PARTIES.local.code, amt: 215 },
        { sr: 2, ac: PARTIES.interState.code, amt: 120 },
      ]);
      return {
        observation: `grid voucher ${vchNo} edited to 215 + 120; the grid is one blank row and Voucher No holds the next number`,
        expected: 'the screen clears after an edit as after a new voucher',
        database: { rows },
        downstream: { next: await nextNumber(ctx, RECEIPT_BOOK) },
      };
    },
  ),
  C(
    'layout.cheque-mode-keeps-its-three-boxes',
    'T02',
    'read-only',
    "TR_CASH.cs:1754-1772: a BANK PAY book lays out Chq No, Clearing Dt and Charges, which is the web's BANK mode; the older CHEQUE mode keeps the three boxes it always had (cheque no, payee, bank), with no clearing date or charges",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      try {
        await openForm(page, '/txn/payment?mode=BANK');
        const labels = ['Cheque No', 'Clearing date', 'Charges', 'Chq Ac Name', 'Bank Name'];
        const shown = async () =>
          Promise.all(
            labels.map(
              async (label) => (await page.getByLabel(label, { exact: true }).count()) > 0,
            ),
          );
        assert.deepEqual(await shown(), [true, true, true, true, true]);
        await page.getByLabel('Mode', { exact: true }).selectOption('cheque');
        await page.getByLabel('Clearing date', { exact: true }).waitFor({ state: 'detached' });
        assert.deepEqual(await shown(), [true, false, false, true, true]);
        await ctx.shot(page, 'cheque-mode-three-boxes-1366x768');
        return {
          observation:
            'BANK mode shows the five cells; CHEQUE mode shows cheque no, payee and bank only',
          expected: 'the bank layout in BANK mode, the old three boxes in CHEQUE mode',
        };
      } finally {
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
    },
  ),
];
