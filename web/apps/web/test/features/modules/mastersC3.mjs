/**
 * Package C3 (masters and tools): cases of several modules that share small helpers. Each list takes the module's own
 * case builder `C`, so a case has the module's id prefix.
 */
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { xlsxFile } from '../fixtures/xlsxFile.mjs';

const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const apiPath = (r) => new URL(r.url()).pathname;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const label = (page, name) => page.getByLabel(name, { exact: true });
const focusedText = (page) => page.evaluate(() => document.activeElement?.textContent);

const COMPLETE = 'Data is Import Ok....';

/** Every dialog the page raises, answered with OK. */
function answers(page) {
  const seen = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => {
    seen.push(d.message());
    void d.accept();
  });
  return seen;
}

/**
 * The whole Exel Import walk: hidden, shown by the screen's own key or click, No writes nothing and stays, a file that is no
 * Excel file is refused in the banner, the sheet is imported, the desktop's text, and the sign-out.
 */
async function excelImport(page, { path, master, question, show, rows }) {
  const url = `/api/masters/${master}-master/excel-import`;
  const sent = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === url) sent.push(r.method());
  });
  const dialogs = answers(page);
  await page.goto(path);
  await page.locator('main .voucher-actions').waitFor();
  await page.waitForLoadState('networkidle');
  const shown = button(page, 'Exel Import');
  assert.equal(await shown.count(), 0, 'hidden on open');
  await show();
  await shown.click();
  const asked = page.getByRole('dialog', { name: question, exact: true });
  await asked.waitFor();
  assert.equal(await focusedText(page), 'Yes');
  await page.keyboard.press('Escape');
  await asked.waitFor({ state: 'detached' });
  assert.equal(new URL(page.url()).pathname, path, 'Esc answers No and does not leave the screen');
  assert.equal(await focusedText(page), 'Exel Import');
  const choose = async (file) => {
    await shown.click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      asked.getByRole('button', { name: 'Yes', exact: true }).click(),
    ]);
    const answered = page.waitForResponse((r) => apiPath(r) === url);
    await chooser.setFiles(file);
    return answered;
  };
  assert.deepEqual(sent, []);
  const refused = await choose({
    name: 'NOTES.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('no sheet'),
  });
  assert.equal(refused.status(), 400);
  await page.locator('.msg.err').filter({ hasText: 'is not an Excel file' }).waitFor();
  const done = await choose(xlsxFile('LIST.xlsx', rows));
  assert.equal(done.status(), 200);
  const body = await done.json();
  await page.waitForURL('**/login', { timeout: 20_000 });
  assert.deepEqual(dialogs, [COMPLETE]);
  return body;
}

export const addressC3Cases = (C) => [
  C(
    'create.excel-import',
    'T07',
    'mutation',
    'MS_ADD_MAST.cs:4663-4666 a double click on the bottom panel shows Exel Import; :4628-4660 names and mobiles; the first row under the header is imported too, where the desktop loses it (:4647, MAD-028)',
    async (ctx) => {
      const clean = () =>
        exec(ctx, `DELETE FROM "ADD_MAST" WHERE tenant_id=$1 AND "AC_NAME" LIKE 'E2EXL %'`);
      await clean();
      try {
        const { page } = await ctx.session(as(USERS.admin.user, 'address-excel'));
        await page.setViewportSize({ width: 1366, height: 768 });
        const body = await excelImport(page, {
          path: '/masters/addresses',
          master: 'address',
          question: 'Are You Sure To Import Old Software Data In Next Software ?',
          show: async () => {
            const panel = page.locator('main .voucher-actions');
            const box = await panel.boundingBox();
            await panel.dblclick({ position: { x: box.width - 4, y: 4 } });
          },
          rows: [
            ['Name', 'Mobile'],
            ['E2EXL first', '1'],
            ['E2EXL one', '98765432109'],
            ['e2exl two', ''],
          ],
        });
        const rows = await ctx.rows(
          `SELECT "AC_NAME" name,"AC_MOBILE" mobile,"AC_GR" gr,"AC_CODE" code FROM "ADD_MAST"
            WHERE tenant_id=$1 AND "AC_NAME" LIKE 'E2EXL %' ORDER BY "AC_CODE"`,
        );
        assert.deepEqual(
          rows.map((r) => [r.name, r.mobile, r.gr]),
          [
            ['E2EXL FIRST', '1', 'ALL'],
            ['E2EXL ONE', '9876543210', 'ALL'],
            ['E2EXL TWO', '', 'ALL'],
          ],
        );
        assert.equal(Number(rows[1].code), Number(rows[0].code) + 1);
        return {
          observation: 'button shown by the double click; three addresses imported, signed out',
          expected: { added: 3 },
          database: rows,
          downstream: body,
        };
      } finally {
        await clean();
      }
    },
  ),
];

export const partyC3Cases = (C) => [
  C(
    'create.excel-import',
    'T07',
    'mutation',
    'MS_ACCT.cs:6752-6755 Ctrl+O shows Exel Import; :8628-8976 name, mobile, address, state, city, pin; a row without a mobile and a known name are passed over (MPA-058)',
    async (ctx) => {
      const clean = () =>
        exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME" LIKE 'E2EXL %'`);
      await clean();
      try {
        const { page } = await ctx.session(as(USERS.admin.user, 'party-excel'));
        const body = await excelImport(page, {
          path: '/masters/party',
          master: 'party',
          question: 'Are You Sure To Import Old Software Data In Next Software ?',
          show: () => page.keyboard.press('Control+o'),
          rows: [
            ['Name', 'Mobile', 'Add1', 'Add2', 'Add3', 'State', 'City', 'Pin'],
            ['E2EXL one', '9876543210', 'road', '', '', 'Gujarat', 'Surat', '395001'],
            ['E2EXL no mobile', '', '', '', '', '', '', ''],
            ['e2exl ONE', '2', '', '', '', '', '', ''],
          ],
        });
        const rows = await ctx.rows(
          `SELECT "AC_NAME" name,"AC_MOBILE" mobile,"AC_GR" gr,"AC_ADD1" add1,"AC_STATE" state,"AC_CITY" city,"AC_PIN" pin
             FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME" LIKE 'E2EXL %'`,
        );
        assert.deepEqual(rows, [
          {
            name: 'E2EXL ONE',
            mobile: '9876543210',
            gr: '20',
            add1: 'ROAD',
            state: 'GUJARAT',
            city: 'SURAT',
            pin: '395001',
          },
        ]);
        return {
          observation: 'button shown by Ctrl+O; one party imported, two rows passed over',
          expected: { added: 1 },
          database: rows,
          downstream: body,
        };
      } finally {
        await clean();
      }
    },
  ),
  C(
    'create.taken-code-takes-the-next',
    'T07',
    'mutation',
    'MS_ACCT.cs:6621-6644 Ctrl+E opens the code box; :7716-7748 a code a party has gives the new party the next free code without a word (MPA-014)',
    async (ctx) => {
      const clean = () =>
        exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME" LIKE 'E2EXL %'`);
      await clean();
      try {
        const taken = { code: '199951', name: 'E2EXL HAS THE CODE' };
        await exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'20')`,
          taken.code,
          taken.name,
        );
        const { page } = await ctx.session(as(USERS.admin.user, 'party-taken-code'));
        answers(page);
        await page.goto('/masters/party');
        await page.locator('main .voucher-actions').waitFor();
        await page.waitForLoadState('networkidle');
        await page.keyboard.press('Control+e');
        await page.waitForFunction(() => !document.querySelector('#party-code')?.readOnly);
        await page.locator('#party-code').fill(taken.code);
        await label(page, 'Ac Name').fill('E2EXL TAKEN CODE');
        await label(page, 'Ac Group').fill('20');
        const answered = page.waitForResponse(
          (r) => r.request().method() === 'POST' && apiPath(r) === '/api/masters/party-master',
        );
        await button(page, 'Save').click();
        const response = await answered;
        assert.equal(response.status(), 201, await response.text());
        const rows = await ctx.rows(
          `SELECT "AC_CODE" code FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME"='E2EXL TAKEN CODE'`,
        );
        assert.equal(rows.length, 1);
        assert.notEqual(rows[0].code, taken.code);
        const kept = await ctx.rows(
          `SELECT "AC_CODE" code,"AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2`,
          taken.code,
        );
        assert.deepEqual(kept, [taken]);
        return {
          observation: `typed ${taken.code}, saved as ${rows[0].code}`,
          expected: 'the next free code',
          database: rows,
          downstream: { kept },
        };
      } finally {
        await clean();
      }
    },
  ),
  C(
    'field.last-visit-enter-completes-the-date',
    'T04',
    'read-only',
    'MS_ACCT.cs:8371-8383 Enter on Last Visit completes a short date (SetDate) and goes to Save; a wrong one stays (MPA-037)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/masters/party');
      await page.locator('main .voucher-actions').waitFor();
      await page.waitForLoadState('networkidle');
      const box = page.locator('#party-lastVisit');
      const year = businessToday().slice(0, 4);
      await box.fill('3113');
      await box.press('Enter');
      await page.getByText('Month Not Valid...', { exact: true }).waitFor();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'party-lastVisit');
      await box.fill('0504');
      await box.press('Enter');
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Save');
      const shown = await box.inputValue();
      assert.match(shown, new RegExp(`^05/04/(${year}|${Number(year) - 1}|${Number(year) + 1})$`));
      return { observation: `0504 became ${shown}, cursor on Save`, expected: '05/04/yyyy' };
    },
  ),
];

export const itemC3Cases = (C) => [
  C(
    'create.excel-import',
    'T07',
    'mutation',
    'MS_ITEM.cs:3151-3155 Ctrl+O shows Exel Import; :3862-3909 products from the first column, item groups from three letters of the second, no items (MIT-038)',
    async (ctx) => {
      const clean = async () => {
        await exec(
          ctx,
          `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_NAME" LIKE 'E2EXL %'`,
        );
        await exec(ctx, `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"='XLG'`);
      };
      const items = async () =>
        (await ctx.rows(`SELECT count(*)::int n FROM "ITEM_MAST" WHERE tenant_id=$1`))[0].n;
      await clean();
      try {
        const before = await items();
        const { page } = await ctx.session(as(USERS.admin.user, 'item-excel'));
        const body = await excelImport(page, {
          path: '/masters/items',
          master: 'item',
          question: 'Are You Sure Import Item Master....?',
          show: () => page.keyboard.press('Control+o'),
          rows: [
            ['Product', 'Group'],
            ['E2EXL ring', 'xlg silver'],
          ],
        });
        const [group] = await ctx.rows(
          `SELECT "GR_NAME" name,"GR_TYPE" type,"SALE_AC" sale,"PURC_AC" purc,"HSN_CODE" hsn FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"='XLG'`,
        );
        assert.deepEqual(group, {
          name: 'XLG Silver Item',
          type: 'S',
          // 00004 and 00009 of a company made on the web (B406).
          sale: 'SLVSALE',
          purc: 'SLVPURC',
          hsn: '7113',
        });
        const products = await ctx.rows(
          `SELECT "PR_CODE" code FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "PR_NAME"='E2EXL RING'`,
        );
        assert.equal(products.length, 1);
        assert.match(products[0].code, /^\d\d$/);
        assert.equal(await items(), before, 'no item is made');
        return {
          observation: 'button shown by Ctrl+O; a product and a group imported',
          expected: { products: 1, groups: 1 },
          database: { group, products },
          downstream: body,
        };
      } finally {
        await clean();
      }
    },
  ),
];

export const groupC3Cases = ({ C, withMasters, openScreen, save }) => [
  C(
    'cancel.keeps-the-rate-display-tick',
    'T10',
    'read-only',
    'MS_GROUP.cs:1713-1735 CLEAR_DATA blanks the text boxes and leaves the Rate Display tick (MGR-002)',
    async (ctx) =>
      withMasters(ctx, async () => {
        const { page } = await ctx.session();
        await openScreen(page);
        const tick = label(page, 'Rate Display In Main Screen');
        await label(page, 'Gr Name').fill('GM TICK');
        await tick.check();
        await button(page, 'Cancel').click();
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Gr Name"], #group-name')?.value === '',
        );
        assert.equal(await tick.isChecked(), true);
        return { observation: 'name blank, tick kept', expected: { name: '', tick: true } };
      }),
  ),
  C(
    'rights.account-from-the-help-needs-edit',
    'T11',
    'refusal',
    'MS_GROUP.cs:2222, :2260 an account taken from its help sets EntryMode E, so Save asks for the Edit right (:1844-1848; MGR-012)',
    async (ctx) =>
      withMasters(ctx, async () => {
        const drop = () =>
          exec(
            ctx,
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "SUB_MENU"='Group' AND "USER_NAME"=$2`,
            USERS.clerk.user,
          );
        await drop();
        await exec(
          ctx,
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Master','Group','Y','N','N','N')`,
          USERS.clerk.user,
        );
        try {
          const { page, requests } = await ctx.session(as(USERS.clerk.user, 'group-help-rights'));
          await openScreen(page);
          await label(page, 'Gr Code').fill('GM5');
          await label(page, 'Gr Name').fill('GM FROM HELP');
          await label(page, 'Purchase Ac').fill('GMPUR');
          await label(page, 'Sales Ac').press('Enter');
          const help = page.getByRole('dialog', { name: 'Sales Ac help' });
          await help.locator('tbody tr[data-code="GMSAL"]').dblclick();
          await help.waitFor({ state: 'detached' });
          await button(page, 'Save').click();
          await page.getByText('You Have No Rights.....', { exact: true }).waitFor();
          assert.equal(requests.filter((r) => ['POST', 'PUT'].includes(r.method)).length, 0);
          // The same entry typed is a new group: the View right is enough.
          await button(page, 'Cancel').click();
          await openScreen(page);
          await label(page, 'Gr Code').fill('GM5');
          await label(page, 'Gr Name').fill('GM TYPED');
          await label(page, 'Sales Ac').fill('GMSAL');
          await label(page, 'Purchase Ac').fill('GMPUR');
          assert.equal((await save(page)).status(), 201);
          const rows = await ctx.rows(
            `SELECT "GR_NAME" name FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"='GM5'`,
          );
          assert.deepEqual(rows, [{ name: 'GM TYPED' }]);
          return {
            observation: 'refused after the help pick, saved when typed',
            expected: 'You Have No Rights.....',
            database: rows,
          };
        } finally {
          await exec(ctx, `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"='GM5'`);
          await drop();
        }
      }),
  ),
];

export const companyC3Cases = (C) => [
  C(
    'tabs.one-of-three-shown',
    'T02',
    'read-only',
    'MS_COMPANY.cs:4051-4069 TabMenu: Company Detail, Tax Detail and Bank Detail are tabs; the form opens on the first (:5684; CMP-019)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/masters/companies');
      await page.waitForFunction(() =>
        /^\d+$/.test(document.querySelector('#company-code')?.value ?? ''),
      );
      const first = {
        'Company Detail': 'Address1',
        'Tax Detail': 'Gst No',
        'Bank Detail': 'IFSC CODE',
      };
      const names = await page.getByRole('tab').allInnerTexts();
      assert.deepEqual(names, Object.keys(first));
      const shown = async () => {
        const out = [];
        for (const [tab, box] of Object.entries(first))
          if (await label(page, box).isVisible()) out.push(tab);
        return out;
      };
      const seen = [await shown()];
      for (const tab of ['Tax Detail', 'Bank Detail', 'Company Detail']) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        seen.push(await shown());
      }
      assert.deepEqual(seen, [
        ['Company Detail'],
        ['Tax Detail'],
        ['Bank Detail'],
        ['Company Detail'],
      ]);
      // MSG_DoubleClick and MSG_KeyDown (:6277-6299): a company of the list opens with the cursor in Co Name.
      const cursor = [];
      for (const how of ['dblclick', 'enter']) {
        await page.getByRole('tab', { name: 'Bank Detail', exact: true }).click();
        const row = page.locator('tbody tr[data-code="01"]');
        await (how === 'enter' ? row.press('Enter') : row.dblclick());
        await page.waitForFunction(
          () =>
            document.activeElement?.id === 'company-CO_NAME' && document.activeElement.value !== '',
        );
        cursor.push(how);
      }
      return {
        observation: `${JSON.stringify(seen)}; cursor in Co Name after ${cursor.join(', ')}`,
        expected: 'one tab at a time; an opened company has the cursor in Co Name',
      };
    },
  ),
];

export const backupC3Cases = (C) => [
  C(
    'exit.logout-asks-for-a-backup',
    'T17',
    'read-only',
    'MDI_FORM.cs:10861-10885 the main Exit asks "Do your Want to Take Backup Now": No ends the program, Yes opens Data Backup, whose Exit then ends it (UT_BKP.cs:1126-1135; DBK-014)',
    async (ctx) => {
      const seen = [];
      const run = async (yes) => {
        const { page } = await ctx.session(as(USERS.admin.user, `backup-exit-${yes}`));
        page.removeAllListeners('dialog');
        page.on('dialog', (d) => {
          seen.push(d.message());
          void (yes ? d.accept() : d.dismiss());
        });
        await page.goto('/dashboard');
        await page.locator('nav.sidebar a').first().waitFor();
        await page.waitForLoadState('networkidle');
        await button(page, 'Logout').click();
        if (yes) {
          await page.waitForURL('**/backup');
          await page.getByRole('heading', { name: 'Backup Data', exact: true }).waitFor();
          await page.waitForLoadState('networkidle');
          await button(page, 'Exit').click();
        }
        await page.waitForURL('**/login', { timeout: 20_000 });
        assert.equal((await page.request.get('/api/me')).status(), 401, 'signed out');
      };
      await run(false);
      await run(true);
      const question = 'Do your Want to Take Backup Now';
      assert.deepEqual(seen, [question, question], 'asked once each time');
      // A session that ends by itself leaves the mark of the Yes in the tab; the next login clears it.
      const { page } = await ctx.session(as(USERS.admin.user, 'backup-exit-timeout'));
      await page.goto('/dashboard');
      await page.locator('nav.sidebar a').first().waitFor();
      await page.waitForLoadState('networkidle');
      await button(page, 'Logout').click();
      await page.waitForURL('**/backup');
      const mark = () => page.evaluate(() => window.sessionStorage.getItem('datacare.takeBackup'));
      assert.equal(await mark(), 'Y');
      await page.context().clearCookies();
      await page.goto('/login');
      await label(page, 'Company Code').fill('01');
      await label(page, 'User').fill(USERS.admin.user);
      await label(page, 'Password').fill(process.env.FEATURE_E2E_PASSWORD);
      await button(page, 'Sign In').click();
      await page.waitForURL('**/select');
      assert.equal(await mark(), null, 'the next login starts without it');
      return {
        observation: seen.join(' / '),
        expected: 'No: login; Yes: Data Backup, Exit: login',
      };
    },
  ),
];

export const partyOpeningC3Cases = ({
  C,
  openScreen,
  pickParty,
  save,
  opData,
  removeOpening,
  PARTY,
}) => [
  C(
    'children.boxes-typable-beside-bills',
    'T05',
    'mutation',
    'TR_AC_OPBL.cs:1945-1980, :2675 the opening boxes stay open beside bill rows; the save writes the total of the rows into them first (POP-023)',
    async (ctx) => {
      const { page } = await ctx.session();
      try {
        await openScreen(page);
        await pickParty(page, PARTY.code);
        const cell = (name) => label(page, `${name} row 1`);
        await cell('VchNo').fill('00012');
        await cell('ItType').selectOption('A');
        await cell('Amount').fill('700');
        await cell('Cr/Dr').selectOption('D');
        const amount = label(page, 'Opening Amount');
        assert.equal(await amount.inputValue(), '700.00');
        await amount.fill('9');
        assert.equal(await amount.inputValue(), '9', 'the box takes typing');
        const response = await save(page);
        assert.equal(response.status(), 200, await response.text());
        const op = await opData(ctx);
        assert.deepEqual(
          op.map((r) => [r.amt, r.osg]),
          [[700, 'D']],
        );
        await openScreen(page);
        await pickParty(page, PARTY.code);
        const shown = await amount.inputValue();
        assert.equal(shown, '700.00');
        return {
          observation: '9 typed over 700.00; the save wrote the rows total 700 Dr',
          expected: { amount: 700, sign: 'D' },
          database: op,
          downstream: { shown },
        };
      } finally {
        await removeOpening(page);
      }
    },
  ),
];

const removeVoucher = (ctx, spec, vchNo) =>
  ctx.owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
    for (const table of spec.tables)
      await tx.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        ctx.tenantId,
        spec.coBook,
        vchNo,
      );
  });

export const refreshC3Cases = ({ C, openScreen, checkFamily, YEAR, spec }) => [
  C(
    'account.gst-figures-shown',
    'T16',
    'read-only',
    'WIN2-VERIFY-12 (X1-04): a repair that changes the GST register shows the old and the new figure and says that the GST returns change',
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.admin.user, 'refresh-gst-figures'));
      await openScreen(page);
      // GST 3%: a sale without a tax code has no row in the register (B432).
      const taxed = { ...spec.body(businessToday()), taxCode: '10', taxRatePct: 3 };
      const created = await page.request.post(spec.endpoint, { data: taxed });
      assert.equal(created.status(), 201, await created.text());
      const vchNo = String((await created.json()).vchNo).padStart(5, '0');
      const where = `tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`;
      const one = [YEAR, spec.coBook, vchNo];
      try {
        const register = await ctx.rows(
          `SELECT "NET_AMT"::float net, btrim("TAX_TYPE") type FROM "TAX_DATA" WHERE ${where} ORDER BY "SR_NO"`,
          ...one,
        );
        const [before] = register;
        assert.ok(before, 'the sale has a GST row');
        assert.deepEqual(
          register.map((row) => row.type),
          ['SGST', 'CGST'],
        );
        await exec(ctx, `UPDATE "TAX_DATA" SET "NET_AMT"="NET_AMT"+100 WHERE ${where}`, ...one);
        await Promise.all([
          page.waitForResponse(
            (r) => apiPath(r) === '/api/utilities/data-refresh/data-refresh-account/preview',
          ),
          button(page, 'Account').click(),
        ]);
        await page.locator('#account-family').selectOption('sales');
        await checkFamily(page, 'sales');
        const row = page.locator(`tr[data-voucher="${spec.coBook}/${vchNo}"]`);
        const figures = `taxable amount ${(before.net + 100).toFixed(2)} -> ${before.net.toFixed(2)}`;
        await row.getByText(figures).first().waitFor();
        const note = await page.getByRole('note').filter({ hasText: 'GST returns' }).innerText();
        assert.match(note, /changes the GST register/);
        assert.match(note, /old and the new figures/);
        return { observation: `${figures}; ${note}`, expected: 'old and new figure, warning' };
      } finally {
        await removeVoucher(ctx, spec, vchNo);
      }
    },
  ),
  C(
    'account.tax-free-sale-of-an-older-version',
    'T16',
    'read-only',
    'B432: an older version wrote two rows of no tax and no type for a sale without a tax code; Sales_GST writes none (Ac_Tax.cs:92-96). The Account check lists them as extra and says that the GST returns change',
    async (ctx) => {
      const { page } = await ctx.session(as(USERS.admin.user, 'refresh-tax-free'));
      await openScreen(page);
      const created = await page.request.post(spec.endpoint, { data: spec.body(businessToday()) });
      assert.equal(created.status(), 201, await created.text());
      const vchNo = String((await created.json()).vchNo).padStart(5, '0');
      try {
        const added = await exec(
          ctx,
          `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","VCH_DATE","NET_AMT","TAX_AMT","TAX_TYPE")
           SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO",n,'SALES',"VCH_DATE","NET_AMT",0,''
             FROM "SL_DATA", generate_series(1,2) n
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`,
          ...[YEAR, spec.coBook, vchNo],
        );
        assert.equal(added, 2);
        await Promise.all([
          page.waitForResponse(
            (r) => apiPath(r) === '/api/utilities/data-refresh/data-refresh-account/preview',
          ),
          button(page, 'Account').click(),
        ]);
        await page.locator('#account-family').selectOption('sales');
        await checkFamily(page, 'sales');
        const row = page.locator(`tr[data-voucher="${spec.coBook}/${vchNo}"]`);
        const extra = 'GST register: 0 missing, 2 extra, 0 changed';
        await row.getByText(extra).first().waitFor();
        const note = await page.getByRole('note').filter({ hasText: 'GST returns' }).innerText();
        assert.match(note, /changes the GST register/);
        return { observation: `${extra}; ${note}`, expected: 'two extra rows, warning' };
      } finally {
        await removeVoucher(ctx, spec, vchNo);
      }
    },
  ),
  C(
    'hidden.ctrl-o-shows-the-two-buttons',
    'T07',
    'mutation',
    'MS_UPDATE.cs:2285-2302 Ctrl+O shows SrNo Mast Update (:31913-31942) and A Stock Set (:32489-32518); each says its text at the end, and an undo puts the rows back (DRF-042, DRF-044)',
    async (ctx) => {
      const tag = 'E2EC3TAG';
      const serials = () =>
        ctx.rows(
          `SELECT "TAG_NO" tag,"VCH_SRNO" id,"IT_CODE" it FROM "SRNO_MAST" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        );
      const clean = async () => {
        for (const table of ['SRNO_MAST', 'BAR_DETL'])
          await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=$2`, tag);
      };
      await clean();
      await exec(
        ctx,
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","TAG_NO","VCH_SRNO","TAG_SRNO","IT_CODE","DATA_TYPE")
         VALUES ($1,'01','01',$2,$3,990001,77,'RNG','A')`,
        YEAR,
        tag,
      );
      try {
        const { page } = await ctx.session(as(USERS.admin.user, 'refresh-hidden'));
        await openScreen(page);
        assert.equal(await button(page, 'SrNo Mast Update').count(), 0);
        assert.equal(await button(page, 'A Stock Set').count(), 0);
        await page.keyboard.press('Control+o');
        await button(page, 'A Stock Set').waitFor();
        await button(page, 'SrNo Mast Update').click();
        await button(page, 'Apply SrNo Mast Update').click();
        await page.getByText('SrNo Mast Update Ok....', { exact: true }).waitFor();
        const added = await serials();
        assert.deepEqual(added, [{ tag, id: '990001', it: 'RNG' }]);
        await page
          .getByRole('button', { name: /^Undo the SrNo Mast Update repair/ })
          .first()
          .click();
        await button(page, 'Undo this repair').click();
        await page.getByText(/SrNo Mast Update repair was undone/).waitFor();
        assert.deepEqual(await serials(), []);
        return {
          observation: 'hidden, shown by Ctrl+O, applied, undone',
          expected: { added: [{ tag, id: '990001', it: 'RNG' }] },
          database: added,
          downstream: { afterUndo: [] },
        };
      } finally {
        await clean();
      }
    },
  ),
];
