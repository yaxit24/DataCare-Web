import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * What the Cash/Bank feature modules share (cashBank.mjs, cashBankBankEntry.mjs): the books of the provisioned
 * company, the case constructor and the steps of the screen every case drives. Moved from cashBank.mjs unchanged,
 * so the second module can use them without importing the first.
 */
export const RECEIPT_BOOK = 'RCT';
export const PAYMENT_BOOK = 'PAY';
// The Bank Received / Bank Payment menus open the provisioned BANK REC / BANK PAY books, which settle to their
// BOOK_DETL slot 1 (MDI_FORM.cs:8052-8099, Ac_Ledr.cs:585-610; B106).
export const BANK_RECEIPT_BOOK = 'BKR';
export const BANK_PAYMENT_BOOK = 'BKP';
export const BOOK_BANK = 'BANK';
// Slot 3 of the BANK REC / BANK PAY books: the installer's 00048 BANK CHARGES A/C (BOOK_IDTL SR_NO 3; B117).
export const BANK_CHARGES_AC = 'BANKCHRG';

export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `cash-bank.${id}`,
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

export async function openForm(page, path) {
  await page.goto(path);
  await page.getByLabel('Line 1 party', { exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
  return book;
}
/** `label` is the box: the grid's first AcCode, or `Party account` of a card or UPI receipt (a web addition). */
export async function pickParty(page, code, label = 'Line 1 party') {
  const party = page.getByLabel(label, { exact: true });
  await party.fill(code);
  await party.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await party.press('Enter');
}
export async function save(page, label) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/(receipts|payments)(\/|$)/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  return response;
}
/** A receipt or payment through the screen; returns its voucher number (5 digits). */
export async function enter(page, { path, party, amount, kasar, label }) {
  await openForm(page, path);
  await pickParty(page, party);
  await page.getByLabel('Line 1 amount', { exact: true }).fill(String(amount));
  if (kasar) await page.getByLabel('Line 1 kasar', { exact: true }).fill(String(kasar));
  const response = await save(page, label);
  assert.equal(response.status(), 201, await response.text());
  const vchNo = String((await response.json()).vchNo).padStart(5, '0');
  await page.getByText(`Saved — Voucher #${Number(vchNo)}`, { exact: false }).waitFor();
  return vchNo;
}
export const legs = (ctx, book, vchNo) =>
  ctx.rows(
    `SELECT right("LEDR_KEY",2) code,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr
       FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
/**
 * After a save TR_CASH prints the voucher at once (G101, TR_CASH.cs:3098-3104): the preview is fetched and drawn above
 * the recent list a moment later and pushes the list down. A click aimed at the list before it lands hits the preview
 * instead (CI: the toggle or Load "clicked", no /vouchers/recent or voucher read followed, a 30 s wait). Wait for it.
 */
export async function savedPrintSettled(page) {
  const saved = page.getByText(/^Saved — Voucher #/).first();
  if (!(await saved.isVisible().catch(() => false))) return;
  await page
    .locator('iframe[title$=" voucher print"]')
    .or(page.getByText('You Have No Print Rights.....', { exact: true }))
    .or(page.getByText('print failed', { exact: true }))
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
}
export async function recentRow(page, vchNo) {
  // Wait for the list toggle in either state first; a slow render would otherwise leave the list collapsed.
  await page.getByRole('button', { name: /^[▸▾] Recent vouchers$/ }).waitFor();
  await savedPrintSettled(page);
  const toggle = page.getByRole('button', { name: '▸ Recent vouchers', exact: true });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  await page.getByRole('button', { name: '▾ Recent vouchers', exact: true }).waitFor();
  const cell = page.getByRole('cell', { name: vchNo, exact: true }).last();
  await cell.waitFor();
  return cell.locator('xpath=..');
}
export async function loadReceipt(page, vchNo) {
  const row = await recentRow(page, vchNo);
  await row.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
}
export async function deleteLoaded(page, vchNo) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/receipts\//.test(new URL(r.url()).pathname) && r.request().method() === 'DELETE',
    ),
    page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
  ]);
  return { response, vchNo };
}
export const receipt = (page, amount = 5000) =>
  enter(page, { path: '/txn/receipt', party: PARTIES.local.code, amount, label: 'Save' });
export const dmy = (iso) => iso.split('-').reverse().join('/');
/** The number the next save of a book takes: CLEAR_DATA writes it into Voucher No (TR_CASH.cs:2674-2683). */
export const nextNumber = async (ctx, book) =>
  String(
    (
      await ctx.rows(
        `SELECT coalesce(max("VCH_NO"::int),0)::int top FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}'`,
      )
    )[0].top + 1,
  ).padStart(5, '0');
/** Voucher No holds `value` and has the cursor: CLEAR_DATA writes the number and focuses the box (TR_CASH.cs:2674-2683, :2738). */
export const voucherNoHolds = (page, value) =>
  page.waitForFunction((n) => {
    const box = document.querySelector('[aria-label="Voucher No"]');
    return box?.value === n && document.activeElement === box;
  }, value);
