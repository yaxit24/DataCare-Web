import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';

/**
 * C8 on the Sales screen: the columns the company hides, the user's employee on every row, and where the cursor goes
 * after a refused save. `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceC8Cases(h) {
  const { C, BOOK, LINE_A } = h;
  const run = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const becomes = async (page, read, want) => {
    for (let i = 0; i < 50 && (await read()) !== want; i++) await page.waitForTimeout(100);
    assert.equal(await read(), want);
  };
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  return [
    C(
      'c8.columns-and-employee',
      'T04',
      'mutation',
      "SAL-018, SAL-019, TR_SALE.cs:8963-8979: Touch and Lbr% with YES_NO 'N' are not on the grid; SAL-105, :8038-8053: the stone grid shows LbrRate and hides LbrAmt as TAG_IDTL says; SAL-032, :9091-9093: with EMP_AS_USER every new row takes the user's employee, whatever the bill's Employee is",
      async (ctx) => {
        for (const [grid, name] of [
          ['SALES', 'Touch'],
          ['SALES', 'Lbr%'],
          ['TAG_IDTL', 'LbrAmt'],
        ])
          await run(
            ctx,
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
             VALUES ($1::text,'01',$2::text,$3::text,'N',$3::text,'N')`,
            grid,
            name,
          );
        await run(
          ctx,
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
           SELECT $1::text,'01','C8U','C8 COUNTER',$2::text
            WHERE NOT EXISTS (SELECT 1 FROM "EMP_MAST" WHERE tenant_id=$1::text AND "USER_NAME"=$2::text)`,
          USERS.admin.user,
        );
        const [own] = await ctx.rows(
          `SELECT btrim("EMP_CODE") emp FROM "EMP_MAST" WHERE tenant_id=$1 AND "USER_NAME"=$2 LIMIT 1`,
          USERS.admin.user,
        );
        await run(ctx, `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`);
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          const employee = page.getByLabel('Employee', { exact: true }).first();
          await becomes(page, () => employee.inputValue(), own.emp);
          const heads = await page
            .locator('table:has([data-testid="sales-items-grid"]) thead th')
            .allInnerTexts();
          for (const gone of ['Touch', 'Touch%', 'Lbr%'])
            assert.equal(heads.includes(gone), false, `${gone} in ${heads.join(', ')}`);
          const stones = await page
            .locator('table:has([data-testid="sales-stone-grid"]) thead th')
            .allInnerTexts();
          assert.deepEqual(stones.slice(-3), ['ItAmt', 'LbrRate', 'NetAmt']);
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, { ...LINE_A, touch: undefined });
          // A second row, then another employee on the bill itself: the rows keep the user's.
          await page.getByRole('button', { name: '+ Add line', exact: true }).click();
          await h.fillLine(page, 1, { ...LINE_A, touch: undefined });
          await employee.fill('001');
          await employee.press('Escape');
          await ctx.shot(page, 'sales-c8-columns');
          const saved = await h.save(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const rows = await ctx.rows(
            `SELECT btrim(d."EMP_CODE") line,btrim(h."EMP_CODE") bill FROM "SL_DETL" d
               JOIN "SL_DATA" h ON h.tenant_id=d.tenant_id AND h."CO_BOOK"=d."CO_BOOK" AND h."VCH_NO"=d."VCH_NO"
                AND h."CO_YEAR"=d."CO_YEAR"
              WHERE d.tenant_id=$1 AND d."CO_BOOK"='${BOOK}' AND d."VCH_NO"=$2 ORDER BY d."SR_NO"`,
            vchNo,
          );
          const want = { line: own.emp, bill: '001' };
          assert.deepEqual(rows, [want, want]);
          // The bill goes again: the modules after this one sell from the same loose stock.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          const [deleted] = await Promise.all([
            page.waitForResponse(
              (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
            ),
            page.getByRole('button', { name: 'Delete', exact: true }).click(),
          ]);
          assert.equal(deleted.status(), 200, await deleted.text());
          return {
            observation: `grid ${heads.join(', ')}; stones ${stones.join(', ')}; saved ${vchNo} ${JSON.stringify(rows)}`,
            expected: { lines: [want, want] },
            database: { rows },
            downstream: { saved: vchNo, deletedAgain: true },
          };
        } finally {
          await run(ctx, `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1`);
          await run(ctx, `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"='C8U'`);
          await run(
            ctx,
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME" IN ('SALES','TAG_IDTL')`,
          );
        }
      },
    ),
    C(
      'c8.refusal-cursor',
      'T07',
      'refusal',
      'SAL-553: after "Please Insert Party and try" the cursor is in the party box (TR_SALE.cs:14909-14914) and after "Please Select Employee Code and Try......" in Employee (:14861-14865); SAL-528, :14827-14834: a tag without its serial is refused with the desktop text and the cursor is in its Tag cell',
      async (ctx) => {
        const [was] = await ctx.rows(
          `SELECT "EMP_CODE_MANDATORY" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const mandatory = (value) =>
          run(
            ctx,
            `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=$2::text WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            value,
          );
        const { page } = await ctx.session();
        const refused = async (text) => {
          const answer = await h.save(page);
          assert.equal(answer.status(), 400, `${text}: ${await answer.text()}`);
          assert.equal((await answer.json()).message, text);
        };
        const inParty = () =>
          page.evaluate(
            () =>
              document.activeElement?.closest('.field')?.querySelector('label')?.textContent ?? '',
          );
        const bills = async () =>
          (
            await ctx.rows(
              `SELECT (SELECT count(*)::int FROM "SL_DATA" WHERE tenant_id=$1) bills,
                      (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1) legs`,
            )
          )[0];
        const before = await bills();
        await h.openSales(page);
        await h.fillLine(page, 0, LINE_A);
        // A new bill opens with the counter party; the box is emptied by hand.
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill('');
        await party.press('Escape');
        await refused('Please Insert Party and try');
        await becomes(page, inParty, 'Party (AC_CODE)');
        await h.pickParty(page, PARTIES.local.code);
        await mandatory('Y');
        try {
          await page.getByLabel('Employee', { exact: true }).first().fill('');
          await refused('Please Select Employee Code and Try......');
          await becomes(page, () => focused(page), 'Employee');
        } finally {
          await mandatory(was?.v ?? null);
        }
        // A tag number typed over a loose row and never looked up has no serial.
        await h.cell(page, 0, 1).fill('NOTAG8');
        await h.field(page, 'Description').focus();
        await refused(' NOTAG8  This TagNo Has No Tag Id Please Re Enter This Tag and Try...');
        await becomes(page, () => focused(page), 'Tag line 1');
        const after = await bills();
        assert.deepEqual(after, before, 'the refused saves wrote nothing');
        return {
          observation: 'party, Employee and Tag line 1 took the cursor after their refusals',
          expected: { focus: ['Party (AC_CODE)', 'Employee', 'Tag line 1'], written: before },
          database: { before, after },
        };
      },
    ),
  ];
}
