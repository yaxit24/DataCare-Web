import assert from 'node:assert/strict';

/**
 * Company → Company, Exit (U246, Win(2) batch 13 C6-02). The desktop bar ends with `E&xit` (MS_COMPANY.cs Save 0, Print 1,
 * Cancel 2, Delete 3, Exit 4); `BtnExit_Click` closes the form (MS_COMPANY.cs:5991-5994) and the form asks nothing on
 * close (`MS_COMPANY_Closed`, :6972-6982, only shows the MDI picture). The shell's Alt+X presses the screen's Exit
 * (`data-mnemonic`, lib/voucherMnemonics.ts). Runs at the desktop's reference size 1366x768.
 */
const C = (id, run) => ({
  id: `company-master.${id}`,
  group: 'T06',
  kind: 'read-only',
  source:
    'MS_COMPANY.cs:5991-5994 BtnExit_Click closes the form; :6972-6982 nothing is asked on close; E&xit is Alt+X (U246)',
  applicable: true,
  requiredEvidence: ['browser', 'expected', 'database'],
  run,
});
const identity = (ctx) =>
  ctx.rows(`SELECT to_jsonb(c) row FROM "CO_MAST" c WHERE tenant_id=$1 ORDER BY "CO_CODE"`);
async function openCompany(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/dashboard');
  await page.goto('/masters/companies');
  await page.getByRole('heading', { name: 'Company', exact: true }).waitFor();
  // U273: the form opens on a blank new company with the next code (MS_COMPANY.cs:5627-5628, CLEAR_DATA).
  await page.waitForFunction(() =>
    /^\d+$/.test(document.querySelector('#company-code')?.value ?? ''),
  );
  await page.getByTestId('company-list').locator('tr[data-code="01"]').click();
  await page.waitForFunction(() => document.querySelector('#company-code')?.value === '01');
}
const leaves = (page, press) =>
  Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/masters/companies'), { timeout: 10_000 }),
    press(),
  ]);

export const companyExitCases = [
  C('bar.exit-leaves', async (ctx) => {
    const { page } = await ctx.session();
    const before = await identity(ctx);
    const dialogs = [];
    const onDialog = (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    };
    page.on('dialog', onDialog);
    try {
      await openCompany(page);
      const exit = page.getByRole('button', { name: 'Exit', exact: true });
      const box = await exit.boundingBox();
      assert.ok(box && box.x + box.width <= 1366, `Exit is within 1366 px: ${JSON.stringify(box)}`);
      // The desktop bar is Print, Save, Cancel, Delete, Exit (MS_COMPANY.cs:4002-4061 locations 827..1215); the web puts
      // New and Edit in front of it, so Exit stays last.
      const names = await page
        .getByRole('toolbar', { name: 'Voucher actions' })
        .getByRole('button')
        .allInnerTexts();
      assert.equal(names.at(-1)?.trim(), 'Exit', `Exit is the last button: ${names.join(', ')}`);
      // A clean form: Exit leaves at once.
      await leaves(page, () => exit.click());
      assert.equal(new URL(page.url()).pathname, '/dashboard');
      // A form in edit mode with a typed name: Exit still leaves without a question, and nothing is saved.
      await openCompany(page);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByLabel('Co Name', { exact: true }).fill('E2E EXIT NOT SAVED');
      await leaves(page, () => page.keyboard.press('Alt+KeyX'));
      assert.equal(new URL(page.url()).pathname, '/dashboard');
    } finally {
      page.off('dialog', onDialog);
    }
    const after = await identity(ctx);
    assert.deepEqual(dialogs, [], 'Exit asks nothing');
    assert.deepEqual(after, before, 'Exit saves nothing');
    return {
      observation:
        'Exit (click) on a clean form and Alt+X on an edited form left Company for the dashboard without a question; CO_MAST unchanged',
      expected: { leavesTo: '/dashboard', dialogs: 0 },
      database: { companies: after.length },
    };
  }),
  // WP-A1 (U137): MS_COMPANY_KeyDown closes the form on Esc from any control (NextDm MS_COMPANY.cs:6313-6316, KeyPreview
  // :5251), also with no control focused; the captions are the desktop labels (Label11 "IFSC CODE" :4687 over tRtgsNo,
  // Label13 "Branch Name" :4705 over tBankArea, Label2 "Co Code" :4487, Label1 "Co Name" :4497).
  C('keys.escape-leaves-and-captions', async (ctx) => {
    const { page } = await ctx.session();
    const before = await identity(ctx);
    await openCompany(page);
    for (const caption of ['Co Code', 'Co Name', 'Branch Name', 'Bank AcNo', 'IFSC CODE', 'Gst No'])
      await page.getByLabel(caption, { exact: true }).waitFor({ state: 'attached' });
    await page.getByLabel('Co Name', { exact: true }).focus();
    await leaves(page, () => page.keyboard.press('Escape'));
    assert.equal(new URL(page.url()).pathname, '/dashboard');
    // No control focused: Esc still closes the form.
    await openCompany(page);
    await page.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null,
    );
    await leaves(page, () => page.keyboard.press('Escape'));
    assert.equal(new URL(page.url()).pathname, '/dashboard');
    const after = await identity(ctx);
    assert.deepEqual(after, before, 'Esc saves nothing');
    return {
      observation:
        'Esc from Co Name and with no focus left Company for the dashboard; the captions Co Code, Co Name, Branch Name, Bank AcNo, IFSC CODE, Gst No are shown',
      expected: { leavesTo: '/dashboard', captions: 'desktop labels' },
      database: { companies: after.length },
    };
  }),
];
