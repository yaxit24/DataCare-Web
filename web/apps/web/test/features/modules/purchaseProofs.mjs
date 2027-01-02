import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { businessTimeZone, businessToday, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { openDrill } from './accountLedgerShared.mjs';
import { printedFromMenu } from './printMenu.mjs';
import { sameWithLateAnswers, voucherRows } from './lateAnswers.mjs';

/**
 * Rows of docs/parity/functions/purchase.md that had no case of their own (TR_PURC), at 1366x768. Each expected figure is
 * worked out from the cited desktop lines. A case that changes a setting, book, item or party puts it back.
 * `C` is the module's case builder and `s` its purchaseInvoiceSetup.
 */
export function purchaseProofCases(C, s) {
  const { BOOK, LINE_G, LINE_S, openPurchase, pickSupplier, fillLine, cell, COL, save } = s;
  const { loadVoucher } = s;
  const HELP = '[role="dialog"][data-lookup-open]';
  const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
  const weekday = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  const shownDate = (iso) => iso.split('-').reverse().join('/');

  const desk = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPurchase(page);
    return page;
  };
  const waitValue = async (page, box, want, what) => {
    for (let i = 0; i < 80 && (await box.inputValue()) !== want; i++)
      await page.waitForTimeout(100);
    assert.equal(await box.inputValue(), want, what);
  };
  const waitText = async (page, box, want, what) => {
    for (let i = 0; i < 80 && (await box.innerText()).trim() !== want; i++)
      await page.waitForTimeout(100);
    assert.equal((await box.innerText()).trim(), want, what);
  };
  const waitReadOnly = async (page, box, want, what) => {
    for (let i = 0; i < 80 && (await box.evaluate((el) => el.readOnly)) !== want; i++)
      await page.waitForTimeout(100);
    assert.equal(await box.evaluate((el) => el.readOnly), want, what);
  };
  const focused = (page, label) =>
    page.waitForFunction(
      (want) => document.activeElement?.getAttribute('aria-label') === want,
      label,
    );
  const box = (page, label) => page.getByLabel(label, { exact: true });
  /** The input under a caption of the settlement panel. */
  const tender = (page, caption) =>
    page
      .getByTestId('tender-panel')
      .locator('.field')
      .filter({ has: page.locator('label', { hasText: caption }) })
      .locator('input')
      .first();
  const supplier = (page) => page.getByPlaceholder('search accounts… (F1)').first();
  const bookBox = (page) => page.getByRole('combobox', { name: 'Configured book', exact: true });
  const chooseBook = async (page, code) => {
    for (
      let i = 0;
      i < 80 && !(await bookBox(page).locator(`option[value="${code}"]`).count());
      i++
    )
      await page.waitForTimeout(100);
    await bookBox(page).selectOption(code);
  };
  /** The open help: its headers and the text of each row's cells. */
  const readHelp = async (page) => {
    const help = page.locator(HELP);
    await help.waitFor();
    await help.locator('tbody tr[data-row]').first().waitFor();
    const heads = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
    const rows = await help
      .locator('tbody tr[data-row]')
      .evaluateAll((trs) =>
        trs.map((tr) => Array.from(tr.children).map((td) => td.textContent.trim())),
      );
    return { heads, rows, codes: rows.map((r) => r[1]) };
  };
  const closeHelp = async (page) => {
    await page.keyboard.press('Escape');
    await page.locator(HELP).waitFor({ state: 'detached' });
  };
  const savedNo = async (response) => {
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

  /** Set columns of the one row `where` names (its only parameter is the tenant), run, and put them back. */
  const having = async (ctx, table, where, values, run) => {
    const names = Object.keys(values);
    const scope = `tenant_id=$1 AND "CO_CODE"='01'${where ? ` AND ${where}` : ''}`;
    const before = await ctx.rows(
      `SELECT ${names.map((n) => `"${n}"`).join(',')} FROM "${table}" WHERE ${scope}`,
    );
    assert.equal(before.length, 1, `one ${table} row for ${where || 'the company'}`);
    const plain = (v) => (v != null && typeof v === 'object' ? Number(v) : v);
    const write = (row) =>
      exec(
        ctx,
        `UPDATE "${table}" SET ${names.map((n, i) => `"${n}"=$${i + 2}`).join(',')} WHERE ${scope}`,
        ...names.map((n) => plain(row[n])),
      );
    await write(values);
    try {
      return await run();
    } finally {
      await write(before[0]);
    }
  };
  const book = (code) => `"CO_BOOK"='${code}'`;
  const item = (code) => `"IT_CODE"='${code}'`;
  const tax = (code) => `"TAX_CODE"='${code}' AND "SR_NO"=0`;
  const party = (code) => `"AC_CODE"='${code}'`;
  const removeVoucher = async (page, vchNo) => {
    const me = await (await page.request.get('/api/me')).json();
    const headers = {
      'x-session-context-id': me.context.sessionId,
      'x-session-context-epoch': String(me.context.contextEpoch),
    };
    const url = `/api/purchases/${vchNo}?coBook=${BOOK}`;
    const view = await (await page.request.get(url, { headers })).json();
    const gone = await page.request.delete(
      `${url}&expectedVersion=${encodeURIComponent(String(view.version))}`,
      { headers },
    );
    assert.equal(gone.status(), 200, await gone.text());
  };

  const PURCHASE_TABLES = ['PR_DATA', 'PR_DETL', 'PR_IDTL', 'MAIN_STOCK', 'AC_DATA'];
  /** One bill, entered again and again by the machine of U498 (lateAnswers.mjs). */
  const latePurchase = {
    open: async (ctx) => {
      const page = await desk(ctx);
      await openPurchase(page);
      return page;
    },
    save: async (page) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/purchases',
        ),
        page.getByRole('button', { name: 'Save', exact: true }).click(),
      ]);
      return savedNo(response);
    },
    read: (ctx, no) => voucherRows(ctx, PURCHASE_TABLES, BOOK, no),
    remove: (ctx, page, no) => removeVoucher(page, no),
    boxes: Object.fromEntries(
      [1, 2, 3].map((n) => [
        `Item line ${n}`,
        `[data-testid="purchase-line-grid"] tbody tr:nth-child(${n}) td:nth-child(2) input`,
      ]),
    ),
  };

  return [
    C(
      'late-answers.keys',
      'T03',
      'mutation',
      'U498. TR_PURC.cs:6560-6700, :14619-14657 look an item and a supplier up inside the key handler, so the keys typed meanwhile wait in the message queue. A bill by keys alone (supplier, two items with their weights, touch, rate and labour) is the same bill with every answer 60, 120 or 300 ms late, 2 s late, and in the reverse order',
      async (ctx) => {
        const held = await sameWithLateAnswers(ctx, {
          ...latePurchase,
          parts: [
            { click: 'Party Code', text: PARTIES.local.code },
            {
              walk: {
                'Item line 1': ITEMS.gold.code,
                'Gross row 1': '20.5',
                'Touch% row 1': '91.6',
                'Rate row 1': '6050',
                'L Rate row 1': '150',
              },
              until: 'Item line 2',
            },
            {
              walk: {
                'Item line 2': ITEMS.silver.code,
                'Gross row 2': '100.4',
                'Touch% row 2': '92.5',
                'Rate row 2': '80',
              },
              until: 'Item line 3',
            },
          ],
        });
        return {
          observation: `saved each time alike: ${JSON.stringify(held.rows.PR_DATA)}`,
          expected: { same: held.delays },
          database: held.rows,
          downstream: { stock: held.rows.MAIN_STOCK, ledger: held.rows.AC_DATA },
        };
      },
    ),

    C(
      'late-answers.mouse',
      'T03',
      'mutation',
      'U498. The same with the mouse, with two tag rows: every box clicked, so the cursor leaves a code before its answer, and the touch, the rate and a KrCod typed meanwhile stay',
      async (ctx) => {
        const held = await sameWithLateAnswers(ctx, {
          ...latePurchase,
          parts: [
            { click: 'Party Code', text: PARTIES.local.code, key: 'Tab' },
            { click: 'Item line 1', text: ITEMS.gold.code, key: null },
            { click: 'Gross row 1', text: '20.5', key: null },
            { click: 'Touch% row 1', text: '91.6', key: null },
            { click: 'Rate row 1', text: '6050', key: null },
            { click: 'L Rate row 1', text: '150', key: null },
            { click: 'Tag ItCode row 1', text: ITEMS.gold.code, key: null },
            { click: 'Tag GrWt row 1', text: '20.5', key: null },
            { click: 'Tag KrCod row 1', text: 'KX', key: null },
            { click: 'Gross row 1', key: null },
          ],
        });
        return {
          observation: `saved each time alike: ${JSON.stringify(held.rows.PR_DETL)}`,
          expected: { same: held.delays },
          database: held.rows,
          downstream: { tags: held.rows.PR_IDTL, stock: held.rows.MAIN_STOCK },
        };
      },
    ),

    C(
      'late-answers.lists',
      'T03',
      'mutation',
      'U498. The lists of a purchase by keys behind an item that is still looked up: TCS Code by an arrow. The code and its amount are saved alike at every delay (TR_PURC.cs:18075-18102)',
      async (ctx) => {
        const enter = () =>
          sameWithLateAnswers(ctx, {
            ...latePurchase,
            open: async () => {
              const page = await latePurchase.open(ctx);
              await page.getByText('More header fields', { exact: true }).click();
              return page;
            },
            parts: [
              { click: 'Party Code', text: PARTIES.local.code, key: 'Tab' },
              { click: 'Item line 1', text: ITEMS.gold.code, key: null },
              { click: 'Gross row 1', text: '20.5', key: null },
              { click: 'Touch% row 1', text: '91.6', key: null },
              { click: 'Rate row 1', text: '6050', key: null },
              { click: 'Item line 1', text: ITEMS.gold.code },
              { click: 'Cheque No', text: '11', key: 'Tab' },
              { keys: ['ArrowDown'], key: null },
            ],
          });
        const held = await having(ctx, 'TAX_MAST', tax('20'), { TAX_AC: PARTIES.bank.code }, enter);
        const bill = JSON.parse(held.rows.PR_DATA[0]);
        assert.equal(bill.TCS_CODE, '20');
        assert.ok(bill.TCS_AMT > 0, `TCS ${bill.TCS_AMT}`);
        return {
          observation: `TCS ${bill.TCS_CODE} ${bill.TCS_AMT} at every delay`,
          expected: { tcs: '20', same: held.delays },
          database: held.rows,
          downstream: { ledger: held.rows.AC_DATA },
        };
      },
    ),

    C(
      'proof.menu-right',
      'T11',
      'refusal',
      'PUR-001: MDI_FORM.cs:6958-6985 a menu without USER_SET FRM_VIEW Y answers "You Have No Rights....." and opens nothing',
      async (ctx) => {
        const { page } = await ctx.session({
          user: USERS.clerk.user,
          get password() {
            return process.env.FEATURE_E2E_PASSWORD;
          },
        });
        const rights = await ctx.rows(
          `SELECT "FRM_VIEW" v FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Purchase Invoice'`,
          USERS.clerk.user,
        );
        assert.deepEqual(rights, [], 'the clerk has no Purchase right');
        await page.goto('/txn/purchase');
        await page.waitForLoadState('networkidle');
        await ctx.shot(page, 'menu-right');
        const text = await page.locator('main').innerText();
        assert.match(text, /You Have No Rights/, text.slice(0, 400));
        assert.equal(await page.getByRole('button', { name: 'Save', exact: true }).count(), 0);
        return {
          observation: 'a clerk without the right gets the message and no form',
          expected: 'You Have No Rights.....',
          database: { rights },
        };
      },
    ),
    C(
      'proof.header-date-day-time-refno',
      'T02',
      'mutation',
      'PUR-004, PUR-006, PUR-007, PUR-008, PUR-010: TR_PURC.cs:11530-11532 a new bill has today, the time it was cleared and the full day name; :11746-11748 a stored bill has its own; :4571 tBillNo.MaxLength = 20',
      async (ctx) => {
        const page = await desk(ctx);
        const day = page.getByTestId('purchase-day');
        const time = page.getByTestId('purchase-time');
        const now = {
          date: businessToday(),
          time: new Intl.DateTimeFormat('en-GB', {
            timeZone: businessTimeZone(),
            timeStyle: 'medium',
          }).format(Date.now()),
        };
        assert.equal(await box(page, 'Date').inputValue(), shownDate(now.date), 'today');
        assert.equal(await day.innerText(), weekday(now.date), 'the day, "dddd"');
        const opened = await time.innerText();
        assert.match(opened, /^\d\d:\d\d:\d\d$/);
        assert(opened <= now.time, `${opened} is when the form opened, not after ${now.time}`);
        assert.equal(await page.getByRole('button', { name: 'Save', exact: true }).count(), 1);
        assert.equal(await page.getByTestId('purchase-loaded').count(), 0, 'Add mode');

        // 2 April of the open year, typed as the operator does: Enter takes it and goes to Ref No.
        const typed = `${fiscalYearStart()}-04-02`;
        await box(page, 'Date').fill(shownDate(typed));
        await box(page, 'Date').press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('data-header-box') === 'refNo',
        );
        await waitText(page, day, weekday(typed), 'the day follows the date');
        await page.keyboard.type('REF-1234567890-ABCDEFGHIJ'); // 25 characters
        const refNo = page.locator('input[data-header-box="refNo"]');
        assert.equal(await refNo.inputValue(), 'REF-1234567890-ABCDE', 'the first 20');
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await ctx.shot(page, 'header');
        const vchNo = await savedNo(await save(page));
        const [stored] = await ctx.rows(
          `SELECT to_char("VCH_DATE",'YYYY-MM-DD') "day",to_char("VCH_TIME",'YYYY-MM-DD') time_day,
                  to_char("VCH_TIME",'HH24:MI:SS') clock,"BILL_NO" ref
             FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const { clock: storedClock, ...rest } = stored;
        assert.deepEqual(rest, { day: typed, time_day: typed, ref: 'REF-1234567890-ABCDE' });
        // CLEAR_DATA after the save: today again.
        await waitValue(page, box(page, 'Date'), shownDate(now.date), 'today for the next bill');
        await waitText(page, day, weekday(now.date), 'its day');
        await loadVoucher(page, vchNo);
        await waitValue(page, box(page, 'Date'), shownDate(typed), 'the stored date');
        await waitText(page, day, weekday(typed), 'the stored day');
        await waitText(page, time, storedClock, 'the stored time');
        return {
          observation: `voucher ${vchNo} of ${typed} (${weekday(typed)}) ${storedClock}, Ref No cut at 20`,
          expected: rest,
          database: stored,
          downstream: { reopened: true },
        };
      },
    ),
    C(
      'proof.cash-party-default',
      'T02',
      'read-only',
      'PUR-021, PUR-022: TR_PURC.cs:11590-11604 a new bill starts with 00050 CASH PURCHASE A/C under CASH_PURC_AC Y, and always on books 037 and 038',
      async (ctx) => {
        const name = (page) => box(page, 'Supplier Name');
        const page = await desk(ctx);
        assert.equal(await supplier(page).inputValue(), '', 'N: no party');
        await having(ctx, 'CO_SET', '', { CASH_PURC_AC: 'Y' }, async () => {
          await openPurchase(page);
          await waitValue(page, supplier(page), '00050', 'the party under Y');
          assert.equal(await name(page).inputValue(), 'CASH PURCHASE A/C');
          await ctx.shot(page, 'cash-party');
        });
        const seen = {};
        await having(ctx, 'BOOK_DATA', book('037'), { CUR_USE: 'Y' }, () =>
          having(ctx, 'BOOK_DATA', book('038'), { CUR_USE: 'Y' }, async () => {
            await page.goto('/txn/purchase');
            for (const code of ['037', '038']) {
              await chooseBook(page, BOOK);
              await waitValue(page, supplier(page), '', 'no party on an ordinary book');
              await chooseBook(page, code);
              await waitValue(page, supplier(page), '00050', `the party of book ${code}`);
              seen[code] = await name(page).inputValue();
            }
            // Cancel is CLEAR_DATA: the party is there again.
            await page.getByRole('button', { name: 'Cancel', exact: true }).click();
            await waitValue(page, supplier(page), '00050', 'the party after Cancel');
          }),
        );
        assert.deepEqual(seen, { '037': 'CASH PURCHASE A/C', '038': 'CASH PURCHASE A/C' });
        return {
          observation: `CASH_PURC_AC Y and the books 037 and 038 start with 00050; ${BOOK} under N with no party`,
          expected: { party: '00050', name: 'CASH PURCHASE A/C' },
        };
      },
    ),
    C(
      'proof.employee-help-and-proposal',
      'T02',
      'mutation',
      "PUR-025, PUR-026: TR_PURC.cs:14391-14414 Enter on an unknown employee lists EmpName and Emp by name, and the pick fills both; :11697-11701 EMP_AS_USER Y proposes the user's employee",
      async (ctx) => {
        const codes = ['E91', 'E92'];
        const wipe = () =>
          exec(ctx, `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE" IN ('E91','E92')`);
        await wipe();
        // By code E91 is first; by name E92 is.
        for (const [code, name] of [
          ['E91', 'PROOF SELLER'],
          ['E92', 'PROOF ALPHA'],
        ])
          await exec(
            ctx,
            `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,$3)`,
            code,
            name,
          );
        try {
          const page = await desk(ctx);
          const employee = box(page, 'Employee');
          assert.equal(await employee.inputValue(), '', 'EMP_AS_USER N: none proposed');
          await employee.fill('ZZ9');
          await employee.press('Enter');
          const byEnter = await readHelp(page);
          assert.deepEqual(byEnter.heads, ['EmpName', 'Emp']);
          const mine = byEnter.codes.filter((c) => codes.includes(c));
          assert.deepEqual(mine, ['E92', 'E91'], 'ORDER BY EMP_NAME');
          await ctx.shot(page, 'employee-help');
          await page.keyboard.type('PROOF SELLER');
          await page.keyboard.press('Enter');
          await page.locator(HELP).waitFor({ state: 'detached' });
          await waitValue(page, employee, 'E91', 'the picked code');
          await waitText(page, page.getByTestId('employee-name'), 'PROOF SELLER', 'its name');
          await focused(page, 'Employee');
          await page.keyboard.press('F1');
          assert.deepEqual((await readHelp(page)).heads, ['EmpName', 'Emp'], 'F1');
          await closeHelp(page);

          await exec(
            ctx,
            `UPDATE "EMP_MAST" SET "USER_NAME"=$2 WHERE tenant_id=$1 AND "EMP_CODE"='E91'`,
            USERS.admin.user,
          );
          return await having(ctx, 'CO_SET_NEW', '', { EMP_AS_USER: 'Y' }, async () => {
            await openPurchase(page);
            await waitValue(page, employee, 'E91', "the user's employee");
            await waitText(page, page.getByTestId('employee-name'), 'PROOF SELLER', 'its name');
            await pickSupplier(page, PARTIES.local.code);
            await fillLine(page, 0, LINE_G);
            const vchNo = await savedNo(await save(page));
            const [h] = await ctx.rows(
              `SELECT "EMP_CODE" emp FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            );
            assert.deepEqual(h, { emp: 'E91' });
            await waitValue(page, employee, 'E91', 'proposed again for the next bill');
            await removeVoucher(page, vchNo);
            return {
              observation: `help ${byEnter.heads.join(', ')}; employee E91 proposed and saved on ${vchNo}`,
              expected: { heads: ['EmpName', 'Emp'], emp: 'E91' },
              database: h,
              downstream: { nextBill: 'E91' },
            };
          });
        } finally {
          await wipe();
        }
      },
    ),
    C(
      'proof.item-help-of-the-book',
      'T04',
      'read-only',
      'PUR-040, PUR-041: TR_PURC.cs:6565-6594 Enter on an unknown item opens ItemName 300, ItCode 100, Group 250; a gold book lists gold items only',
      async (ctx) => {
        const page = await desk(ctx);
        const cellBox = cell(page, 0, COL.item);
        const ask = async (typed) => {
          await cellBox.fill(typed);
          await cellBox.press('Enter');
          return readHelp(page);
        };
        const all = await ask('ZZZ9');
        assert.deepEqual(all.heads, ['ItemName', 'ItCode', 'Group']);
        for (const it of [ITEMS.gold, ITEMS.silver]) assert(all.codes.includes(it.code), it.code);
        await ctx.shot(page, 'item-help');
        await page.keyboard.type(ITEMS.silver.name);
        await page.keyboard.press('Enter');
        await page.locator(HELP).waitFor({ state: 'detached' });
        await waitValue(page, cellBox, ITEMS.silver.code, 'the picked code');
        await waitValue(page, box(page, 'Item Name row 1'), ITEMS.silver.name, 'its name');
        const gold = await having(ctx, 'BOOK_DATA', book(BOOK), { ITM_TYPE: 'G' }, async () => {
          await openPurchase(page);
          const help = await ask('ZZZ9');
          await closeHelp(page);
          // A silver code is an unknown one on this book (:6560-6564).
          const silver = await ask(ITEMS.silver.code);
          await closeHelp(page);
          assert.deepEqual(silver.codes, help.codes);
          return help;
        });
        const types = await ctx.rows(
          `SELECT DISTINCT "IT_TYPE" t FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("IT_CODE"::text)=ANY($2::text[])`,
          gold.codes,
        );
        assert.deepEqual(types, [{ t: 'G' }]);
        assert(gold.codes.includes(ITEMS.gold.code));
        return {
          observation: `all metals: ${all.codes.length} items; gold book: ${gold.codes.length}, all gold`,
          expected: { heads: ['ItemName', 'ItCode', 'Group'], types: ['G'] },
        };
      },
    ),
    C(
      'proof.item-cell-rules',
      'T04',
      'mutation',
      'PUR-052, PUR-059, PUR-119, PUR-132: TR_PURC.cs:6818-6830 Pcs has no decimals; :7110-7118 West% adds to the touch; :7127-7130 no touch and no west gives net + ghat; :7220-7238 a new LRate works the typed LAmt out again',
      async (ctx) => {
        const page = await desk(ctx);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const fine = box(page, 'Fine Wt row 1');
        const at = (n) => cell(page, 0, n);
        // Format(2.5, "0") rounds the half away from zero: 3.
        await at(COL.pcs).fill('2.5');
        await at(COL.pcs).press('Tab');
        await waitValue(page, at(COL.pcs), '3', 'Pcs');
        // 20 x (91.6 + 1.5) / 100 = 18.620.
        await at(COL.west).fill('1.5');
        await at(COL.west).press('Tab');
        await waitValue(page, fine, '18.62', 'the fine with West%');
        await at(COL.west).fill('');
        await at(COL.touch).fill('');
        await at(COL.touch).press('Tab');
        await waitValue(page, fine, '20', 'no touch, no west: the net weight');
        await box(page, 'Ghat Wt row 1').fill('0.5');
        await box(page, 'Ghat Wt row 1').press('Tab');
        await waitValue(page, fine, '20.5', 'net 20 + ghat 0.5');
        // LAmt typed 500, then LRate 200 on L Type N: (20 + 0.5) x 200 = 4,100.
        await at(COL.lAmt).fill('500');
        await at(COL.lAmt).press('Tab');
        await waitValue(page, at(COL.lAmt), '500', 'the typed LAmt');
        await at(COL.lRate).fill('200');
        await at(COL.lRate).press('Tab');
        await waitValue(page, at(COL.lAmt), '4100', 'LAmt after LRate');
        await ctx.shot(page, 'item-cells');
        const vchNo = await savedNo(await save(page));
        const [d] = await ctx.rows(
          `SELECT "ITM_PCS"::float pcs,"ITM_TOUCH"::float touch,"ITM_WEST_PRC"::float west,"ITM_FINE"::float fine,
                  "ITM_AMT"::float amt,"LBR_AMT"::float lbr FROM "PR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // 20.5 x 6,050 = 124,025.
        const want = { pcs: 3, touch: 0, west: 0, fine: 20.5, amt: 124025, lbr: 4100 };
        assert.deepEqual(d, want);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(d)}`,
          expected: want,
          database: d,
          downstream: { fineWithWest: 18.62 },
        };
      },
    ),
    C(
      'proof.rate-f1',
      'T04',
      'read-only',
      "PUR-061: TR_PURC.cs:6438-6470 F1 in an empty Rate brings GR_RATE of the item's group on the bill's date: rate type G / 10 at 2 decimals, K / 10 whole, 1 whole",
      async (ctx) => {
        const page = await desk(ctx);
        const iso = (await box(page, 'Date').inputValue()).split('/').reverse().join('-');
        const rate = cell(page, 0, COL.rate);
        const ask = async () => {
          await openPurchase(page);
          await cell(page, 0, COL.item).fill(ITEMS.gold.code);
          await cell(page, 0, COL.item).press('Escape');
          await rate.focus();
          await Promise.all([
            page.waitForResponse((r) => r.url().includes('/purchases/item-info?') && r.ok()),
            rate.press('F1'),
          ]);
          await page.waitForLoadState('networkidle');
        };
        const mine = `tenant_id=$1 AND "GR_CODE"='${ITEMS.gold.group}' AND "VCH_DATE"=$2::date`;
        const kept = await ctx.rows(`SELECT 1 FROM "RATE_MAST" WHERE ${mine}`, iso);
        assert.equal(kept.length, 0, 'no rate of the day yet');
        await ask();
        assert.equal(await rate.inputValue(), '', 'a day without a rate leaves the cell empty');
        await exec(
          ctx,
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,9391,'${ITEMS.gold.group}',70426.8)`,
          iso,
        );
        const seen = {};
        try {
          for (const [type, want] of [
            ['G', 7042.68],
            ['K', 7043],
            ['1', 70427],
          ])
            await having(ctx, 'ITEM_MAST', item(ITEMS.gold.code), { RATE_TYPE: type }, async () => {
              await ask();
              for (let i = 0; i < 50 && !(await rate.inputValue()); i++)
                await page.waitForTimeout(100);
              seen[type] = Number(await rate.inputValue());
              assert.equal(seen[type], want, `rate type ${type}`);
            });
          await ctx.shot(page, 'rate-f1');
          // A rate that is there stays (:6440-6443).
          await openPurchase(page);
          await fillLine(page, 0, { item: ITEMS.gold.code, rate: '5000' });
          await rate.press('F1');
          await box(page, 'L Rate row 1').focus();
          await page.waitForLoadState('networkidle');
          assert.equal(await rate.inputValue(), '5000', 'a typed rate');
        } finally {
          await exec(ctx, `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=9391`);
        }
        return {
          observation: `GR_RATE 70,426.80: ${JSON.stringify(seen)}`,
          expected: { G: 7042.68, K: 7043, 1: 70427 },
        };
      },
    ),
    C(
      'proof.fine-lock-and-column-setup',
      'T04',
      'read-only',
      'PUR-071, PUR-072, PUR-073: TR_PURC.cs:6958-6961 ITM_FINE_LOCK Y makes Fine read-only; :6280-6288 COL_MAST PURC_AC hides a column with YES_NO N and shows COL_NEW_NAME as its header',
      async (ctx) => {
        const page = await desk(ctx);
        const fine = box(page, 'Fine Wt row 1');
        await waitReadOnly(page, fine, false, 'Fine under N');
        await having(ctx, 'CO_SET_NEW', '', { ITM_FINE_LOCK: 'Y' }, async () => {
          await openPurchase(page);
          assert.equal(await fine.count(), 1);
          await waitReadOnly(page, fine, true, 'Fine under Y');
        });
        const heads = async () =>
          (await page.getByTestId('purchase-line-grid').locator('thead th').allInnerTexts()).map(
            (t) => t.trim(),
          );
        await openPurchase(page);
        // A company without a setup shows every column (TR_PURC.cs:6266-6290).
        const lines = page.getByTestId('purchase-line-grid');
        await lines.getByRole('columnheader', { name: 'Counter', exact: true }).waitFor();
        const before = await heads();
        assert.equal(before[0], 'Sr', 'U485: the row number stands first');
        assert(before.includes('Oth Wt') && before.includes('Rate'), before.join());
        const mine = `tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='PURC_AC'`;
        const [{ n: had }] = await ctx.rows(`SELECT count(*)::int n FROM "COL_MAST" WHERE ${mine}`);
        assert.equal(had, 0, 'the fixture company has no column setup');
        let after;
        try {
          for (const [col, name, shown] of [
            ['OthWt', 'OthWt', 'N'],
            ['Rate', 'Bhav', 'Y'],
          ])
            await exec(
              ctx,
              `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01','PURC_AC',$2,$3,'N',$4)`,
              col,
              name,
              shown,
            );
          await openPurchase(page);
          await lines.getByRole('columnheader', { name: 'Bhav', exact: true }).waitFor();
          after = await heads();
          await ctx.shot(page, 'column-setup');
        } finally {
          await exec(ctx, `DELETE FROM "COL_MAST" WHERE ${mine}`);
        }
        assert.deepEqual(
          after,
          before.filter((h) => h !== 'Oth Wt').map((h) => (h === 'Rate' ? 'Bhav' : h)),
        );
        return {
          observation: 'Fine locked; Oth Wt hidden and Rate shown as Bhav',
          expected: { hidden: 'Oth Wt', renamed: 'Bhav' },
        };
      },
    ),
    C(
      'proof.lots-locked-and-enter-walk',
      'T04',
      'mutation',
      'PUR-077, PUR-079, PUR-081: TR_PURC.cs:6870-6884 LotNo and ItmLot are read-only in Edit mode; :6722-6746 Enter in the last cell goes to ItCode of the next row, a new one after the last; :6711-6715 RTyp takes N or F',
      async (ctx) =>
        // LotNo and ItmLot stand in the grid with these settings alone (TR_PURC.cs:6078-6103).
        having(ctx, 'CO_SET_NEW', '', { PURC_LOT: 'Y', ITM_WITH_LOT_STK: 'Y' }, async () => {
          const page = await desk(ctx);
          for (const label of ['Lot No row 1', 'Item Lot row 1'])
            await waitReadOnly(page, box(page, label), false, `${label} of a new bill`);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const rows = page.getByTestId('purchase-line-grid').locator('tbody tr');
          /** The row and column the cursor is in. */
          const place = () =>
            page.evaluate(() => {
              const td = document.activeElement?.closest('[data-testid="purchase-line-grid"] td');
              const tr = td?.parentElement;
              return tr ? [Array.from(tr.parentElement.children).indexOf(tr), td.cellIndex] : null;
            });
          const enterLast = async (row) => {
            await rows
              .nth(row - 1)
              .locator('[data-enter-stop]')
              .last()
              .focus();
            await page.keyboard.press('Enter');
          };
          assert.equal(await rows.count(), 1);
          await enterLast(1);
          await rows.nth(1).waitFor();
          for (let i = 0; i < 50 && (await place())?.[0] !== 1; i++) await page.waitForTimeout(100);
          assert.deepEqual(await place(), [1, 1], 'ItCode of the added row');
          await enterLast(1);
          assert.deepEqual(await place(), [1, 1], 'ItCode of the row that was there');
          assert.equal(await rows.count(), 2, 'no third row');
          const vchNo = await savedNo(await save(page));
          await loadVoucher(page, vchNo);
          for (const label of ['Lot No row 1', 'Item Lot row 1'])
            await waitReadOnly(page, box(page, label), true, `${label} of a saved bill`);

          const MESSAGE = 'Please Slelect Rate type = N - Net Wise Or F - Fine Wise';
          await having(ctx, 'BOOK_DATA', book('037'), { CUR_USE: 'Y' }, async () => {
            await page.goto('/txn/purchase');
            await chooseBook(page, '037');
            const type = box(page, 'RTyp row 1');
            await waitValue(page, type, 'F', 'RTyp of a new row');
            await type.fill('x');
            await type.press('Enter');
            await page.getByText(MESSAGE, { exact: true }).waitFor();
            await focused(page, 'RTyp row 1');
            await ctx.shot(page, 'rate-type-message');
            await type.fill('n');
            await type.press('Enter');
            await focused(page, 'Metal Amt row 1');
            assert.equal(await page.getByText(MESSAGE, { exact: true }).count(), 0);
          });
          const [{ n }] = await ctx.rows(
            `SELECT count(*)::int n FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(n, 1, 'the empty added row is not saved');
          return {
            observation: `voucher ${vchNo}: lots locked on reopening; Enter added row 2; RTyp X held with the message`,
            expected: { rows: 1, message: MESSAGE },
            database: { rows: n },
            downstream: { lotsLocked: true },
          };
        }),
    ),
    C(
      'proof.stone-item-help-and-rate',
      'T04',
      'read-only',
      'PUR-083, PUR-084: TR_PURC.cs:5572-5600 an unknown stone item opens ItemName, ItCode, Group over every metal; :5603-5612 the item fills an empty Rate from OTH_RATE and an empty Con% from CON_PRC',
      async (ctx) =>
        having(ctx, 'ITEM_MAST', item(ITEMS.silver.code), { OTH_RATE: 4000, CON_PRC: 1.5 }, () =>
          having(ctx, 'BOOK_DATA', book(BOOK), { ITM_TYPE: 'G' }, async () => {
            const page = await desk(ctx);
            await fillLine(page, 0, LINE_G);
            const stones = page.getByTestId('purchase-line-stones');
            const stone = (label, row = 1) =>
              stones.getByLabel(`${label} row ${row}`, { exact: true });
            const pick = async (row) => {
              await stone('ItCode', row).fill('ZZZ9');
              await stone('ItCode', row).press('Enter');
              const help = await readHelp(page);
              await page.keyboard.type(ITEMS.silver.name);
              await page.keyboard.press('Enter');
              await page.locator(HELP).waitFor({ state: 'detached' });
              await waitValue(page, stone('ItCode', row), ITEMS.silver.code, 'the picked stone');
              return help;
            };
            const help = await pick(1);
            assert.deepEqual(help.heads, ['ItemName', 'ItCode', 'Group']);
            for (const it of [ITEMS.gold, ITEMS.silver])
              assert(help.codes.includes(it.code), `${it.code} on a gold book`);
            await waitValue(page, stone('ItName'), ITEMS.silver.name, 'its name');
            await waitValue(page, stone('Rate'), '4000', 'OTH_RATE');
            await waitValue(page, stone('Con%'), '1.5', 'CON_PRC');
            await ctx.shot(page, 'stone-item');
            await newRow(page, stones.locator('table').first());
            await stone('Rate', 2).fill('250');
            await stone('Con%', 2).fill('2');
            await pick(2);
            await waitValue(page, stone('ItName', 2), ITEMS.silver.name, 'the second name');
            assert.equal(await stone('Rate', 2).inputValue(), '250', 'a typed rate stays');
            assert.equal(await stone('Con%', 2).inputValue(), '2', 'a typed Con% stays');
            return {
              observation:
                'the help lists both metals; Rate 4000 and Con% 1.5 filled, 250 and 2 kept',
              expected: { rate: 4000, con: 1.5 },
            };
          }),
        ),
    ),
    C(
      'proof.tag-size-pcs-and-party-karigar',
      'T04',
      'mutation',
      'PUR-096, PUR-099, PUR-108: TR_PURC.cs:8737 a tag row starts with Pcs 1; :14296-14299 KrCod of the first row is AC_SHORT of the party; Size is saved in BAR_DETL',
      async (ctx) =>
        having(ctx, 'ITEM_MAST', item(ITEMS.gold.code), { PR_CODE: 'GL', TAG_TYPE: 'T' }, () =>
          having(ctx, 'AC_MAST', party(PARTIES.local.code), { AC_SHORT: 'E2K' }, async () => {
            const page = await desk(ctx);
            const tag = (label) => box(page, `Tag ${label} row 1`);
            assert.equal(await tag('Pcs').inputValue(), '1');
            assert.equal(await tag('KrCod').inputValue(), '');
            await pickSupplier(page, PARTIES.local.code);
            await waitValue(page, tag('KrCod'), 'E2K', 'KrCod from the party');
            await fillLine(page, 0, LINE_G);
            await tag('ItCode').fill(ITEMS.gold.code);
            await tag('ItCode').press('Escape');
            await tag('Size').fill('12');
            await tag('GrWt').fill('10');
            await page.waitForFunction(
              () => document.querySelector('[aria-label="Tag TagNo row 1"]')?.value,
            );
            await ctx.shot(page, 'tag-row');
            const vchNo = await savedNo(await save(page));
            const [b] = await ctx.rows(
              `SELECT "ITM_SIZE" size,"ITM_PCS"::float pcs,"KR_NAME" kr FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            );
            assert.deepEqual(b, { size: '12', pcs: 1, kr: 'E2K' });
            await loadVoucher(page, vchNo);
            await waitValue(page, tag('Size'), '12', 'the size after the reopen');
            await waitValue(page, tag('Pcs'), '1', 'the pieces after the reopen');
            return {
              observation: `voucher ${vchNo}: tag of size 12, 1 piece, karigar E2K`,
              expected: { size: '12', pcs: 1, kr: 'E2K' },
              database: b,
              downstream: { reopened: true },
            };
          }),
        ),
    ),
    C(
      'proof.tcs-and-tds',
      'T07',
      'mutation',
      'PUR-154, PUR-160: TR_PURC.cs:14856-14882 the TCS help lists code 20 and fills its rate; :14300-14318 a party WITH_TDS_TAX Y brings code 25 on a new bill of a T book under PR_TDS_TAX Y',
      async (ctx) =>
        // The seeded TCS and TDS codes have no account yet, and a save needs one.
        having(ctx, 'TAX_MAST', tax('20'), { TAX_AC: PARTIES.bank.code }, () =>
          having(ctx, 'TAX_MAST', tax('25'), { TAX_AC: PARTIES.bank.code }, async () => {
            const page = await desk(ctx);
            const total = page.getByTestId('purchase-total-amt');
            const open = () => page.getByText('More header fields', { exact: true }).click();
            await pickSupplier(page, PARTIES.local.code);
            await fillLine(page, 0, LINE_G);
            await open();
            const tcs = box(page, 'TCS Code');
            const listed = await tcs
              .locator('option')
              .evaluateAll((options) => options.map((o) => o.value).filter(Boolean));
            assert.deepEqual(listed, ['20']);
            await tcs.selectOption('20');
            // (113,836 + 3,415.08) x 0.1% = 117.25 -> 117; 117,251.08 + 117.
            await waitValue(page, page.getByTestId('purchase-total-tcs'), '117.00', 'Tcs Amt');
            await total.filter({ hasText: '1,17,368.08' }).waitFor();
            const first = await savedNo(await save(page));
            const read = (vchNo) =>
              ctx.rows(
                `SELECT btrim(coalesce("TCS_CODE",'')) tcs,"TCS_AMT"::float tcs_amt,btrim(coalesce("TDS_CODE",'')) tds,"TDS_PRC"::float tds_prc,
                    "TDS_AMT"::float tds_amt,"TOT_AMT"::float total,"BILL_OS"::float os
               FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
                vchNo,
              );
            const [withTcs] = await read(first);
            assert.deepEqual(withTcs, {
              ...{ tcs: '20', tcs_amt: 117, tds: '', tds_prc: 0, tds_amt: 0 },
              ...{ total: 117368.08, os: 117368.08 },
            });
            await removeVoucher(page, first);
            return having(ctx, 'CO_SET_NEW', '', { PR_TDS_TAX: 'Y' }, () =>
              having(ctx, 'AC_MAST', party(PARTIES.local.code), { WITH_TDS_TAX: 'Y' }, async () => {
                await openPurchase(page);
                await open();
                const tds = box(page, 'TDS Code');
                // A party without TDS brings none.
                await Promise.all([
                  page.waitForResponse((r) => r.url().includes('acCode=') && r.ok()),
                  pickSupplier(page, PARTIES.interState.code),
                ]);
                assert.equal(await tds.inputValue(), '');
                await pickSupplier(page, PARTIES.local.code);
                await waitValue(page, tds, '25', 'the proposed code');
                await fillLine(page, 0, LINE_G);
                // 113,836 x 0.1% = 113.84 -> 114, taken off what is paid: 117,251.08 - 114.
                await waitValue(page, box(page, 'Tds Amt'), '114', 'Tds Amt');
                await total.filter({ hasText: '1,17,137.08' }).waitFor();
                await ctx.shot(page, 'tds');
                const second = await savedNo(await save(page));
                const [withTds] = await read(second);
                // TOT_AMT = the total row + the TDS (:12596).
                assert.deepEqual(withTds, {
                  ...{ tcs: '', tcs_amt: 0, tds: '25', tds_prc: 0.1, tds_amt: 114 },
                  ...{ total: 117251.08, os: 117137.08 },
                });
                await removeVoucher(page, second);
                return {
                  observation: `TCS 20: 117 on ${first}; TDS 25: 114 on ${second}`,
                  expected: { tcs: 117, tds: 114 },
                  database: { withTcs, withTds },
                  downstream: { partyWithoutTds: 'none' },
                };
              }),
            );
          }),
        ),
    ),
    C(
      'proof.cheque-and-card',
      'T07',
      'mutation',
      'PUR-162, PUR-163, PUR-164, PUR-165: TR_PURC.cs:14748-14756 the Cheque row lists the accounts of groups 02, 22, 03, 23 and the Card row those of 19, 22, 23 by name, with AcName, AcCode and GrName; each keeps its own account',
      async (ctx) => {
        const CARD = 'E2ECARD';
        const wipe = () =>
          exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='${CARD}'`);
        await wipe();
        await exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','${CARD}','E2E CARD MACHINE','19')`,
        );
        const inGroups = async (groups) =>
          (
            await ctx.rows(
              `SELECT btrim(a."AC_CODE"::text) code,a."AC_NAME" name,coalesce(g."AC_GR_NAME",'') grp FROM "AC_MAST" a
                 LEFT JOIN "AC_GROUP" g ON g.tenant_id=a.tenant_id AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR"
                WHERE a.tenant_id=$1 AND a."CO_CODE"='01' AND a."AC_GR"=ANY($2::text[])`,
              groups,
            )
          ).map((r) => [r.name, r.code, r.grp]);
        const byCode = (rows) => [...rows].sort((a, b) => (a[1] < b[1] ? -1 : 1));
        try {
          const page = await desk(ctx);
          const bank = tender(page, 'Bank A/c');
          const card = box(page, 'Card A/c');
          const check = async (target, groups, name, shot) => {
            await target.fill('ZZZ9');
            await target.press('Enter');
            const help = await readHelp(page);
            assert.deepEqual(help.heads, ['AcName', 'AcCode', 'GrName']);
            assert.deepEqual(byCode(help.rows), byCode(await inGroups(groups)));
            await ctx.shot(page, shot);
            await page.keyboard.type(name);
            await page.keyboard.press('Enter');
            await page.locator(HELP).waitFor({ state: 'detached' });
            return help;
          };
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const banks = await check(
            bank,
            ['02', '22', '03', '23'],
            PARTIES.bank.name,
            'cheque-help',
          );
          await waitValue(page, bank, PARTIES.bank.code, 'the bank');
          const cards = await check(card, ['19', '22', '23'], 'E2E CARD MACHINE', 'card-help');
          await waitValue(page, card, CARD, 'the card account');
          assert(!banks.codes.includes(CARD) && !cards.codes.includes(PARTIES.bank.code));
          assert.equal(await bank.inputValue(), PARTIES.bank.code, 'the bank stays its own');
          await tender(page, 'Cheque Amt').fill('50000');
          await tender(page, 'Card Amt').fill('20000');
          // 117,251.08 - 50,000 - 20,000.
          await page.getByTestId('tender-panel').getByText('47,251.08', { exact: true }).waitFor();
          const vchNo = await savedNo(await save(page));
          const [h] = await ctx.rows(
            `SELECT "CHQ_AMT"::float chq,btrim("BANK_AC") bank,"CARD_AMT"::float card,btrim("CARD_AC") card_ac,"BILL_OS"::float os
               FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const want = {
            ...{ chq: 50000, bank: PARTIES.bank.code },
            ...{ card: 20000, card_ac: CARD, os: 47251.08 },
          };
          assert.deepEqual(h, want);
          await loadVoucher(page, vchNo);
          await waitValue(page, tender(page, 'Cheque Amt'), '50000', 'the cheque reopened');
          await waitValue(page, tender(page, 'Card Amt'), '20000', 'the card reopened');
          await waitValue(page, bank, PARTIES.bank.code, 'the bank reopened');
          await waitValue(page, card, CARD, 'the card account reopened');
          await removeVoucher(page, vchNo);
          return {
            observation: `voucher ${vchNo}: cheque 50,000 on ${h.bank}, card 20,000 on ${h.card_ac}, 47,251.08 left`,
            expected: want,
            database: h,
            downstream: { banks: banks.rows, cards: cards.rows },
          };
        } finally {
          await wipe();
        }
      },
    ),
    C(
      'proof.estimate-bank-lock',
      'T07',
      'read-only',
      'PUR-170: TR_PURC.cs:14639-14645 ESTMATE_BANK_LOCK Y makes Cheque and Card read-only on a book that is not a tax invoice',
      async (ctx) => {
        const page = await desk(ctx);
        const locks = async (want, what) => {
          await openPurchase(page);
          for (const caption of ['Cheque Amt', 'Card Amt'])
            await waitReadOnly(page, tender(page, caption), want, `${caption} ${what}`);
          assert.equal(await tender(page, 'Cash Amt').evaluate((el) => el.readOnly), false);
        };
        await having(ctx, 'CO_SET_NEW', '', { ESTMATE_BANK_LOCK: 'Y' }, async () => {
          await locks(false, 'on a T book');
          await having(ctx, 'BOOK_DATA', book(BOOK), { BOOK_TYPE: 'F' }, async () => {
            await locks(true, 'on an F book');
            await ctx.shot(page, 'bank-lock');
          });
        });
        await having(ctx, 'CO_SET_NEW', '', { ESTMATE_BANK_LOCK: 'N' }, () =>
          having(ctx, 'BOOK_DATA', book(BOOK), { BOOK_TYPE: 'F' }, () =>
            locks(false, 'on an F book under N'),
          ),
        );
        return {
          observation: 'Cheque and Card locked on the F book under Y only; Cash open',
          expected: { locked: ['Cheque Amt', 'Card Amt'] },
        };
      },
    ),
    C(
      'proof.cancel-and-exit',
      'T13',
      'mutation',
      'PUR-268, PUR-269: TR_PURC.cs:13685-13701 Cancel is CLEAR_DATA; :12335-12345 Exit closes the form',
      async (ctx) => {
        const page = await desk(ctx);
        const before = await s.counts(ctx);
        await page.goto('/dashboard');
        await page.locator('nav.sidebar').waitFor();
        await openPurchase(page);
        const refNo = page.locator('input[data-header-box="refNo"]');
        await refNo.fill('R1');
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await box(page, 'Tag ItCode row 1').fill(ITEMS.gold.code);
        await box(page, 'Tag GrWt row 1').fill('5');
        await box(page, 'Disc Amt').fill('100');
        await tender(page, 'Cash Amt').fill('1000');
        await box(page, 'Narration').fill('CANCELLED');
        const number = await box(page, 'Voucher No').inputValue();
        assert.match(number, /^\d{5}$/);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await focused(page, 'Voucher No');
        const left = {
          refNo: await refNo.inputValue(),
          supplier: await supplier(page).inputValue(),
          name: await box(page, 'Supplier Name').inputValue(),
          narration: await box(page, 'Narration').inputValue(),
          item: await cell(page, 0, COL.item).inputValue(),
          gross: await cell(page, 0, COL.gross).inputValue(),
          tagItem: await box(page, 'Tag ItCode row 1').inputValue(),
          tagGross: await box(page, 'Tag GrWt row 1').inputValue(),
          discount: await box(page, 'Disc Amt').inputValue(),
          cash: await tender(page, 'Cash Amt').inputValue(),
          total: (await page.getByTestId('purchase-total-amt').innerText()).trim(),
        };
        const empty = {
          ...Object.fromEntries(Object.keys(left).map((k) => [k, ''])),
          total: '0.00',
        };
        assert.deepEqual(left, empty);
        await waitValue(page, box(page, 'Voucher No'), number, 'the same next number');
        assert.deepEqual(await s.counts(ctx), before, 'nothing was saved');
        await ctx.shot(page, 'cancelled');
        await page.getByRole('button', { name: 'Exit', exact: true }).click();
        await page.waitForURL(/\/dashboard/);
        await page
          .getByRole('heading', { name: 'Purchase', exact: true })
          .waitFor({ state: 'detached' });
        return {
          observation:
            'Cancel emptied header, grids, totals and settlement; Exit went back to the screen before',
          expected: empty,
          database: { before, after: before },
          downstream: { exit: '/dashboard' },
        };
      },
    ),
    C(
      'proof.escape-walk',
      'T13',
      'mutation',
      'PUR-270, PUR-271, PUR-272: TR_PURC.cs:13494-13537 Esc goes from the items to the tags, from the tags to row 1 column 3 of the totals (Disc Amt), from the totals to Employee, and there closes a form whose figures did not change',
      async (ctx) => {
        const page = await desk(ctx);
        const vchNo = await s.createOne(ctx, page);
        const enter = async () => {
          await page.goto('/dashboard');
          await page.locator('nav.sidebar').waitFor();
          await openPurchase(page);
        };
        /** Esc in Employee leaves the form where it is: give a navigation the time it would need. */
        const stays = async () => {
          await box(page, 'Employee').focus();
          await page.keyboard.press('Escape');
          await page.waitForTimeout(500);
          assert.match(page.url(), /\/txn\/purchase/);
        };
        await enter();
        // An untouched new form: the whole walk ends in the screen before.
        await cell(page, 0, COL.item).focus();
        await page.keyboard.press('Escape');
        await focused(page, 'Tag ItCode row 1');
        await page.keyboard.press('Escape');
        await focused(page, 'Disc Amt');
        await page.keyboard.press('Escape');
        await focused(page, 'Employee');
        await ctx.shot(page, 'escape-employee');
        await page.keyboard.press('Escape');
        await page.waitForURL(/\/dashboard/);

        // A typed row holds the form (the web counts the item rows as well).
        await enter();
        await fillLine(page, 0, LINE_G);
        await tender(page, 'Cash Amt').focus();
        await page.keyboard.press('Escape');
        await focused(page, 'Employee');
        await stays();
        assert.equal(await cell(page, 0, COL.gross).inputValue(), LINE_G.gross, 'the row is there');

        // A stored bill stays open after a change and closes while it is as it was opened.
        await enter();
        await loadVoucher(page, vchNo);
        await cell(page, 0, COL.gross).fill('21');
        await stays();
        await enter();
        await loadVoucher(page, vchNo);
        await box(page, 'Employee').focus();
        await page.keyboard.press('Escape');
        await page.waitForURL(/\/dashboard/);
        const [h] = await ctx.rows(
          `SELECT "TOT_AMT"::float total FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { total: s.ONE.total });
        return {
          observation: `items, tags, Disc Amt, Employee, closed; a typed row and a changed bill ${vchNo} stay open`,
          expected: ['Tag ItCode row 1', 'Disc Amt', 'Employee', '/dashboard'],
          database: h,
          downstream: { unchangedBillCloses: true },
        };
      },
    ),
    C(
      'proof.opened-from-the-ledger',
      'T05',
      'mutation',
      'PUR-274: TR_PURC.cs:13705-13725 a bill opened from a report is shown with the cursor in the date; closing it goes back to the report',
      async (ctx) => {
        const page = await desk(ctx);
        const iso = (await box(page, 'Date').inputValue()).split('/').reverse().join('-');
        const vchNo = await s.createOne(ctx, page);
        await openDrill(page, 'detail', PARTIES.local.code, iso, iso);
        await page
          .locator('[data-testid="ledger-detail-grid"] tbody tr')
          .filter({ has: page.getByText(vchNo, { exact: true }) })
          .filter({ hasText: /PURCHASE/i })
          .first()
          .dblclick();
        await page.waitForURL(/\/txn\/purchase\?/);
        const url = new URL(page.url());
        assert.deepEqual(
          [url.searchParams.get('vchNo'), url.searchParams.get('coBook')],
          [vchNo, BOOK],
        );
        await page
          .getByTestId('purchase-loaded')
          .filter({ hasText: `Loaded #${vchNo}` })
          .waitFor();
        await waitValue(page, supplier(page), PARTIES.local.code, 'the party');
        await waitValue(page, cell(page, 0, COL.item), ITEMS.gold.code, 'the item');
        await page.getByTestId('purchase-total-amt').filter({ hasText: '1,17,251.08' }).waitFor();
        await focused(page, 'Date');
        await ctx.shot(page, 'from-ledger');
        await page.keyboard.press('Escape');
        await page.waitForURL(/\/reports\/account-ledger/);
        const [h] = await s.header(ctx, vchNo);
        return {
          observation: `ledger row of ${vchNo} opened the bill with the cursor in the date; Esc went back to the ledger`,
          expected: { vchNo, coBook: BOOK, focus: 'Date' },
          database: h,
          downstream: { back: '/reports/account-ledger' },
        };
      },
    ),
    C(
      'proof.gst-bill-figures',
      'T16',
      'output',
      'PUR-281: TR_PURC.cs:13638-13641 PurcBillA4Gst prints PR_DETL (Pcs, weights, Rate, ITM_AMT, NET_AMT), the totals of the lines and the footer of PR_DATA; every figure of the printed bill',
      async (ctx) => {
        const page = await desk(ctx);
        const printed = async () => {
          const { html } = await printedFromMenu(page);
          const parts = await page.evaluate((text) => {
            const doc = new DOMParser().parseFromString(text, 'text/html');
            const cells = (tr) => Array.from(tr.children).map((c) => c.textContent.trim());
            const all = (selector) => Array.from(doc.querySelectorAll(selector)).map(cells);
            return {
              heads: all('table.items thead tr')[0],
              lines: all('table.items tbody tr'),
              total: all('table.items tfoot tr')[0],
              footer: all('.tot tr'),
              words: doc.querySelector('.words')?.textContent.trim(),
            };
          }, html);
          return { html, ...parts };
        };
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await newRow(page);
        await fillLine(page, 1, LINE_S);
        // Net 113,836 + 7,400 = 121,236; tax 3% = 3,637.08, kept when only the discount is typed (B217).
        await waitValue(page, page.getByTestId('purchase-total-tax'), '3,637.08', 'Tax Amt');
        await box(page, 'Disc Amt').fill('500');
        // 121,236 - 500 + 3,637.08.
        await page.getByTestId('purchase-total-amt').filter({ hasText: '1,24,373.08' }).waitFor();
        await tender(page, 'Cash Amt').fill('20000');
        await tender(page, 'Kasar').fill('73.08');
        const vchNo = await savedNo(await save(page, 'Save', { keepMenu: true }));
        const bill = await printed();
        await ctx.shot(page, 'gst-bill');
        assert.deepEqual(bill.heads, [
          ...['SNo', 'Product', 'HSN Code', 'Pcs', 'Gr Wt.', 'Net Wt', 'Rate', 'Amount'],
          ...['Other Charg', 'Taxable Value'],
        ]);
        const noHsn = (cells) => cells.filter((_, i) => i !== 2);
        // Other Charg of a line is suppressed by @LbrPrint = 'N'; its total prints.
        assert.deepEqual(bill.lines.map(noHsn), [
          [
            ...['1', ITEMS.gold.name, '1', '20.500', '20.000'],
            ...['6050.00', '110836.00', '', '113836.00'],
          ],
          [
            ...['2', ITEMS.silver.name, '3', '100.400', '100.000'],
            ...['80.00', '7400.00', '', '7400.00'],
          ],
        ]);
        assert.deepEqual(bill.total, [
          ...['Total', '4', '120.900', '120.000', '', '118236.00', '3000.00', '121236.00'],
        ]);
        // Outstanding: 124373.08 - 20,000 - 73.08.
        assert.deepEqual(bill.footer, [
          ['Net Amount :', '121236.00'],
          ['Discount Amt :', '500.00'],
          ['CGST : 1.50% :', '1818.54'],
          ['SGST : 1.50% :', '1818.54'],
          ['Total Amount :', '124373.08'],
          ['Cash Amount :', '20000.00'],
          ['Kasar Amount :', '73.08'],
          ['Bill Outstanding :', '104300.00'],
        ]);
        assert.equal(
          bill.words,
          'RUPEES : ONE LAKHS TWENTY-FOUR THOUSAND THREE HUNDRED SEVENTY-THREE AND EIGHT PAISA ONLY',
        );
        // A supplier of another state: one IGST row with the whole tax.
        await openPurchase(page);
        await pickSupplier(page, PARTIES.interState.code);
        await fillLine(page, 0, LINE_G);
        const other = await savedNo(await save(page, 'Save', { keepMenu: true }));
        const inter = await printed();
        assert.deepEqual(inter.footer, [
          ['Net Amount :', '113836.00'],
          ['IGST : 3.00% :', '3415.08'],
          ['Total Amount :', '117251.08'],
          ['Bill Outstanding :', '117251.08'],
        ]);
        return {
          observation: `bills ${vchNo} and ${other}: every line, total and footer figure as worked out`,
          expected: { total: '124373.08', outstanding: '104300.00', igst: '3415.08' },
          output: Buffer.from(bill.html),
        };
      },
    ),
  ];
}
