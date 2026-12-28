import { closePrintMenu, printFromMenu } from './features/modules/printMenu.mjs';
import assert from 'node:assert/strict';
import { fillReturnLine, returnCell, returnGrid } from './features/modules/returnGrid.mjs';

/**
 * N34 / G47 real-browser journey: Purchase Return create, refusal, print, reopen, unchanged save, edit, report and
 * delete, driven through the screen alone; stored rows are read back independently.
 *
 * Desktop authority: TR_KR_ISU in PURC RETURN mode (MDI_FORM.cs:7893-7917) saves a new and a reopened voucher
 * through one handler (BtnSave_Click :4928-5355), keeping the number, hidden number, creator and time of day;
 * the return tender is cheque, card, cash and kasar (:5066-5072). Expected values follow the desktop rules:
 * fine = net x touch / 100, metal = fine x rate, per-gram labour = net x rate, 3% GST split in halves.
 */
export const purchaseReturnFixtureTables = [
  'PR_DATA',
  'PR_DETL',
  'PR_IDTL',
  'MAIN_STOCK',
  'DM_DATA',
  'TAX_DATA',
  'GROUP_MAST',
  'TAX_MAST',
  'BOOK_DETL',
];
const BOOK = 'PRB';
const ACCOUNTS = ['PRSUPP', 'PRPURC', 'PRROF', 'PRGST'];
const TAX_CODE = 'P3';
const VOUCHER_TABLES = [
  'PR_DATA',
  'PR_DETL',
  'PR_IDTL',
  'AC_DATA',
  'TAX_DATA',
  'MAIN_STOCK',
  'DM_DATA',
  'ROJ_MEL_DATA',
  'TEMP_BOOK_DATA',
];

export async function seedPurchaseReturn(sql) {
  await cleanupPurchaseReturn(sql);
  // BOOK_NAME contains "Return": the purchase-return register lists PR_DATA books named so. A GST return book is a
  // tax-invoice book, like the desktop's Debit Note 348 (MS_UPDATE.cs:28045): only then does TR_KR_ISU propose the tax
  // (TR_KR_ISU.cs:4563-4577) and Purc_Rtn_GST write TAX_DATA (Ac_Tax.cs:229-246).
  await sql(
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
     VALUES($1,'01','01',$2,'Browser Purc Return','PRTB','PURC RETURN','O','Y','PR_DATA','T')`,
    BOOK,
  );
  for (const [srNo, account] of [
    [1, 'PRPURC'],
    [2, 'CASH'],
    [3, 'PRROF'],
  ])
    await sql(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES($1,'01','01',$2,$3,$4,'PURC RETURN','O')`,
      BOOK,
      srNo,
      account,
    );
  await sql(`INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES
    ($1,'01','01','PRSUPP','Browser return supplier','L'),
    ($1,'01','01','PRPURC','Browser purchase account','L'),
    ($1,'01','01','PRROF','Browser return round off','L'),
    ($1,'01','01','PRGST','Browser input GST','L')`);
  // A desktop-shaped GST code: the parent row SR_NO 0 and the SGST, CGST and IGST components (Ac_Tax.cs).
  await sql(
    `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC","TAX_GROUP","TAX_AC") VALUES
      ($1,'01',$2,0,'Browser GST 3%',3,'N','PRGST'),
      ($1,'01',$2,1,'Browser GST 3% SGST',1.5,'SGST',NULL),
      ($1,'01',$2,2,'Browser GST 3% CGST',1.5,'CGST',NULL),
      ($1,'01',$2,3,'Browser GST 3% IGST',3,'IGST',NULL)`,
    TAX_CODE,
  );
  // The seeded GOLD item belongs to group G01; its purchase account posts the returned metal.
  await sql(
    `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC") VALUES($1,'01','G01','Gold jewellery','PRPURC')`,
  );
}

export async function cleanupPurchaseReturn(sql) {
  for (const table of [...VOUCHER_TABLES, 'DELETE_DATA', 'BOOK_DETL', 'BOOK_DATA'])
    await sql(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, BOOK);
  await sql(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`, ACCOUNTS);
  await sql(`DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"='G01'`);
  await sql(`DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"=$2`, TAX_CODE);
}

const cell = returnCell;
async function waitForValue(locator, expected) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if ((await locator.inputValue()) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(await locator.inputValue(), expected);
}

async function pickAccount(page, label, code) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).waitFor();
  await input.press('Enter');
}

async function saveAndWait(page, buttonName, method) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith('/api/purchase-returns') &&
        response.request().method() === method,
    ),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  return response;
}

export async function exercisePurchaseReturn(page, { checkpoint, owner, tenantId }) {
  const rows = (sql, ...params) => owner.$queryRawUnsafe(sql, tenantId, ...params);
  /** Every row this voucher owns, without the surrogate key a delete-and-reinsert renumbers. */
  const voucherRows = async () => {
    const all = [];
    for (const table of VOUCHER_TABLES) {
      const found = await rows(
        `SELECT (to_jsonb(t) - 'row_id')::text AS row FROM "${table}" t
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY 1`,
        BOOK,
      );
      all.push(...found.map(({ row }) => `${table} ${row}`));
    }
    return all;
  };
  const header = async () =>
    (
      await rows(
        `SELECT "VCH_NO","HD_VCH_NO","MAIN_USER",left("VCH_DATE"::text,10) AS "vchDate",
                "NET_AMT"::float AS net,"TAX_AMT"::float AS tax,"CGST_TAX"::float AS cgst,
                "SGST_TAX"::float AS sgst,"TOT_AMT"::float AS total
           FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        BOOK,
      )
    )[0];
  const line = async () =>
    (
      await rows(
        `SELECT "ITM_NWT"::float AS net,"ITM_FINE"::float AS fine,"ITM_AMT"::float AS metal,
                "LBR_TYPE" AS "labourType","LBR_AMT"::float AS labour,"NET_AMT"::float AS amount
           FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        BOOK,
      )
    )[0];

  // The only PURC RETURN book is selected by itself, as CurBookHelp does with one book.
  await page.goto('/txn/purchase-return');
  await page.getByRole('heading', { name: 'Purchase Return', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK);

  await page.getByLabel('Voucher date', { exact: true }).fill('2024-06-15');
  await pickAccount(page, 'Supplier account', 'PRSUPP');
  // A new line starts with no item, as the desktop grid does (the old 'GOLD' demo default is gone).
  assert.equal(await cell(page, 0, 'ItCode').inputValue(), '', 'a new return line starts empty');
  await fillReturnLine(page, 0, {
    item: 'GOLD',
    gross: '5',
    net: '5',
    touch: '80',
    rate: '1500',
    making: '40',
  });
  // G96: Enter from the last cell adds a line with the cursor in its TagNo cell. Ctrl+D asks, then empties the row where
  // it stands (TR_KR_ISU.cs:3248-3262); an empty row is not saved.
  await returnGrid(page).locator('tbody tr').first().locator('input').last().press('Enter');
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('aria-label') === 'TagNo line 2',
  );
  const questions = [];
  const answer = (dialog) => {
    questions.push(dialog.message());
    void dialog.accept();
  };
  page.on('dialog', answer);
  await page.keyboard.press('Control+d');
  await page.getByText('Record is Deleted....', { exact: true }).waitFor();
  page.off('dialog', answer);
  assert.deepEqual(questions, ['This Row Record will Removed permantley ?']);
  // fine 5 x 80 / 100 = 4, metal 4 x 1500 = 6000, labour 5 x 40 = 200 -> 6200; 3% GST 186 -> 6386.
  await waitForValue(cell(page, 0, 'Fine'), '4.000');
  await waitForValue(cell(page, 0, 'NetAmt'), '6200.00');
  // The tax row is proposed only from TAX_MAST code '10' on a 'T' book (TR_KR_ISU.cs:4563-4577); this company's GST
  // master is P3, so the row opens blank (total 6,200) and the operator picks the tax, as on the desktop.
  await page
    .getByTestId('purchase-return-total')
    .and(page.getByText('6200.00', { exact: true }))
    .waitFor();
  // The Tax cell takes the tax's typed name (TR_KR_ISU.cs:6319-6361).
  await page.getByLabel('Tax', { exact: true }).fill('Browser GST 3%');
  await page.getByLabel('Tax', { exact: true }).press('Enter');
  await page
    .getByTestId('purchase-return-total')
    .and(page.getByText('6386.00', { exact: true }))
    .waitFor();

  // The desktop return has no UPI tender (:5991-6102) and PR_DATA no UPI column, so the panel has no such box.
  assert.equal(await page.locator('form').getByText('UPI').count(), 0);

  await checkpoint('purchase-return-before-save', page);
  const created = await saveAndWait(page, 'Save', 'POST');
  assert.equal(created.status(), 201, await created.text());
  await page.getByText('Return saved — Voucher #1', { exact: false }).waitFor();
  // B122, TR_KR_ISU.cs:5308-5309: the save clears the form (CLEAR_DATA) and opens the Print Menu for the saved return
  // (BtnPrint_Click, :5385; U350); its Print shows the return.
  await printFromMenu(page);
  await page.getByTestId('purchase-return-saved-print').waitFor();
  // B38: the cleared form's Voucher No holds the book's next number (CLEAR_DATA); this book held only voucher 1.
  const box = page.getByLabel('Voucher No', { exact: true });
  for (let i = 0; i < 50 && (await box.inputValue()) !== '00002'; i++)
    await page.waitForTimeout(100);
  assert.equal(await box.inputValue(), '00002');
  const saved = await header();
  assert.deepEqual(
    { ...saved, HD_VCH_NO: undefined },
    {
      VCH_NO: '00001',
      HD_VCH_NO: undefined,
      MAIN_USER: 'browser',
      vchDate: '2024-06-15',
      net: 6200,
      tax: 186,
      cgst: 93,
      sgst: 93,
      total: 6386,
    },
  );
  assert.match(String(saved.HD_VCH_NO), /^\d{5}$/);
  assert.deepEqual(await line(), {
    net: 5,
    fine: 4,
    metal: 6000,
    labourType: 'N',
    labour: 200,
    amount: 6200,
  });

  // Print from the recent list.
  await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
  const recent = page.locator('table.grid tr', { hasText: '00001' }).last();
  const [printed] = await Promise.all([
    page.waitForEvent('popup'),
    recent.getByRole('link', { name: 'Print', exact: true }).click(),
  ]);
  // The window opens blank and loads the print once the session is fresh (openDocument, G180).
  await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
  await printed.waitForLoadState();
  assert.match(printed.url(), new RegExp(`coBook=${BOOK}`));
  const printedHtml = await printed.content();
  // B357: PrRtnBillGst is headed by the book's name (@RptTitle = BOOK_DATA.BOOK_NAME).
  assert.match(printedHtml, /class="doc-title">Browser Purc Return</);
  assert.match(printedHtml, /6386\.00/);
  await printed.close();

  // Reopen through the recent list (still open after New) and save unchanged: no voucher row may change.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page
    .locator('table.grid tr', { hasText: '00001' })
    .last()
    .getByRole('button', { name: 'Load', exact: true })
    .click();
  await page.getByTestId('purchase-return-loaded').getByText('Loaded #00001').waitFor();
  assert.equal(await page.getByLabel('Supplier account', { exact: true }).inputValue(), 'PRSUPP');
  assert.equal(await page.getByLabel('Voucher date', { exact: true }).inputValue(), '15/06/2024');
  assert.equal(await cell(page, 0, 'NetWt').inputValue(), '5.000');
  assert.equal(await cell(page, 0, 'LRate').inputValue(), '40.00');
  const beforeUnchanged = await voucherRows();
  const unchanged = await saveAndWait(page, 'Update #00001', 'PUT');
  assert.equal(unchanged.status(), 200, await unchanged.text());
  await closePrintMenu(page);
  await page.getByText('Return saved — Voucher #1', { exact: false }).waitFor();
  assert.deepEqual(
    await voucherRows(),
    beforeUnchanged,
    'an unchanged save changes no voucher row',
  );
  // B122: the save cleared the form; open the voucher again to edit it.
  await page.getByLabel('Voucher No', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Load', exact: true }).first().click();
  await page.getByTestId('purchase-return-loaded').getByText('Loaded #00001').waitFor();

  // Edit: a new gross moves net, fine and labour; the item amount waits for the rate (TR_KR_ISU.cs:3943-3960).
  await cell(page, 0, 'GrWt').fill('10');
  await waitForValue(cell(page, 0, 'NetWt'), '10.000');
  assert.equal(await cell(page, 0, 'ItAmt').inputValue(), '6000.00');
  await cell(page, 0, 'Rate').fill('1600');
  // fine 10 x 80 / 100 = 8, metal 8 x 1600 = 12800, labour 10 x 40 = 400 -> 13200; GST 396 -> 13596.
  await waitForValue(cell(page, 0, 'Fine'), '8.000');
  await waitForValue(cell(page, 0, 'NetAmt'), '13200.00');
  await page
    .getByTestId('purchase-return-total')
    .and(page.getByText('13596.00', { exact: true }))
    .waitFor();
  await checkpoint('purchase-return-edited', page);
  const edited = await saveAndWait(page, 'Update #00001', 'PUT');
  assert.equal(edited.status(), 200, await edited.text());
  await closePrintMenu(page);
  await page.getByText('Return saved — Voucher #1', { exact: false }).waitFor();
  assert.deepEqual(await header(), {
    ...saved,
    net: 13200,
    tax: 396,
    cgst: 198,
    sgst: 198,
    total: 13596,
  });
  assert.deepEqual(await line(), {
    net: 10,
    fine: 8,
    metal: 12800,
    labourType: 'N',
    labour: 400,
    amount: 13200,
  });
  const [ledger] = await rows(
    `SELECT sum("DR_AMT")::float AS dr,sum("CR_AMT")::float AS cr FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
    BOOK,
  );
  assert.deepEqual(ledger, { dr: 13596, cr: 13596 });

  // The register shows the edited voucher.
  await page.goto('/reports/purchase-return-register');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const registerRow = page.locator('table.grid tr', { hasText: `${BOOK}/00001` });
  await registerRow.waitFor();
  assert.match((await registerRow.textContent()) ?? '', /13,?596/);
  await checkpoint('purchase-return-register', page);

  // Delete through the screen: full reversal and one DELETE_DATA row.
  await page.goto('/txn/purchase-return');
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  await page.getByLabel('Voucher No', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Load', exact: true }).first().click();
  await page.getByTestId('purchase-return-loaded').getByText('Loaded #00001').waitFor();
  page.once('dialog', (dialog) => void dialog.accept());
  const [removed] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/purchase-returns/00001' &&
        response.request().method() === 'DELETE',
    ),
    // The header's Delete acts on the loaded voucher; the recent list has its own per-row Delete.
    page.locator('.voucher-actions').getByRole('button', { name: 'Delete', exact: true }).click(),
  ]);
  assert.equal(removed.status(), 200, await removed.text());
  assert.deepEqual(await voucherRows(), [], 'delete reverses every voucher row');
  const [audit] = await rows(
    `SELECT count(*)::int AS n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"='00001'`,
    BOOK,
  );
  assert.equal(audit.n, 1);

  return {
    checks: [
      'the only PURC RETURN book is selected by itself',
      'the totals panel has no UPI box',
      'a new return stores fine, metal, per-gram labour (LBR_TYPE N) and 3% GST, read back from PR_DATA and PR_DETL',
      'the saved return prints from the recent list',
      'reopening from the recent list hydrates the voucher, and an unchanged save changes no voucher row',
      'a new gross weight and rate re-derive net, fine, metal and labour and keep the number, hidden number and creator',
      'the purchase return register shows the edited total',
      'delete through the screen reverses every voucher row and writes one DELETE_DATA row',
    ],
    boundary:
      'Engineering evidence on a synthetic fixture; not an independent desktop comparison or business acceptance',
  };
}
