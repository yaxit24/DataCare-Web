import { newRow, removeRow, stoneGrid } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { ITEMS, USERS } from '../fixtures/catalogue.mjs';
import {
  DAY,
  EMPLOYEE,
  TENANT,
  approvalRows,
  as,
  createIssue,
  createReturn,
  fillIssue,
  label,
  openApproval,
  pick,
  prepareReturn,
  reopenApproval,
  saveApproval,
  seedApprovalStone,
  seedApprovalTag,
} from './approvalHelpers.mjs';

/**
 * The form of Approval Isu and Approval Rtn as TR_APR_ISU keeps it: columns, locks, helps, keys, notices and what Delete
 * checks before it asks. Part of the `approval-issue` and `approval-return` features.
 */
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, TENANT, ...params);
const focused = async (page, name) => {
  await page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    name,
  );
};
const setLock = (ctx, day) =>
  exec(ctx, `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`, day);
const COLUMNS =
  'Sr,TagNo,ItCode,Counter,Design,Size,HmId,BagWt,Pcs,GrWt,LsWt,NetWt,Ght%,GhtWt,Touch,West%,Fine,ItRate,ItAmt,Lbr%,LType,LbrRate,LbrAmt,OthAmt,Mrp,LDisc%,LDiscAmt,NetAmt,KrCode'.split(
    ',',
  );

/** Delete stops at the lock date before any question (:6617-6643). */
const deleteLockCase = (C, kind, create) =>
  C(
    'delete.lock-date-before-the-question',
    'T10',
    'refusal',
    'TR_APR_ISU.cs:6617-6626: Delete tests the lock date and the right before "Are You Sure To Delete This Voucher now?".',
    async (ctx) => {
      const { page, voucherNo, book } = await create(ctx);
      await openApproval(ctx, kind, { page });
      const asked = [];
      page.on('dialog', (dialog) => asked.push(dialog.message()));
      await setLock(ctx, DAY);
      try {
        await reopenApproval(page, kind, voucherNo);
        await page.getByTestId(`approval-${kind}-delete`).click();
        await page.getByRole('alert').filter({ hasText: 'Lock Date is =' }).waitFor();
      } finally {
        await setLock(ctx, null);
      }
      assert.deepEqual(asked, [], 'no question');
      const rows = await approvalRows(ctx, book, voucherNo);
      assert.equal(rows.length, 1);
      return {
        observation: `voucher ${voucherNo}: lock text, no question, still saved`,
        expected: 'refused before the question',
        database: { rows },
      };
    },
  );

export const issueFormCases = (C) => [
  C(
    'grid.columns-locks-and-keys',
    'T02',
    'read-only',
    "TR_APR_ISU.cs:3068-3228 (columns), :3287-3311 and :2505-2523 (COL_MAST books APR_DETL and TAG_IDTL), :3359-3396 (totals), :3513-3577 (ItCode, Counter and Pcs locked on a tag row), :6949 (item name), :5300-5313 (Enter in GrWt goes to the stones), :2640-2649 (back from an empty stone), :4357-4399 and :2568-2594 (Ctrl+D asks), :5754-5758 (the user's own employee). At 1366x768.",
    async (ctx) => {
      const tag = await seedApprovalTag(ctx, 'AFG');
      await seedApprovalStone(ctx, tag);
      await exec(
        ctx,
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO")
         VALUES ($1,'01','APR_DETL','Size','Naap','Y'),($1,'01','APR_DETL','HmId','HmId','N'),
                ($1,'01','TAG_IDTL','DmName','DmName','N')`,
      );
      await exec(
        ctx,
        `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      const [{ was }] = await ctx.rows(
        `SELECT "USER_NAME" was FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"='${EMPLOYEE}'`,
      );
      await exec(
        ctx,
        `UPDATE "EMP_MAST" SET "USER_NAME"=$2 WHERE tenant_id=$1 AND "EMP_CODE"='${EMPLOYEE}'`,
        USERS.admin.user,
      );
      try {
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.waitForFunction(
          (code) => document.querySelector('[aria-label="Employee Code"]')?.value === code,
          EMPLOYEE,
        );
        await label(page, 'Employee Code').fill('');
        await fillIssue(page, tag.tag, 'form');
        const heads = (await page.locator('table.grid').first().locator('thead th').allInnerTexts())
          .map((text) => text.trim())
          .filter(Boolean);
        assert.deepEqual(
          heads,
          COLUMNS.filter((name) => name !== 'HmId').map((name) =>
            name === 'Size' ? 'Naap' : name,
          ),
        );
        assert.equal(await label(page, 'DmName row 1').count(), 0, 'the hidden stone column');
        for (const name of ['ItCode', 'Counter', 'Pcs'])
          assert.equal(
            await label(page, `${name} line 1`).evaluate((el) => el.readOnly),
            true,
            `${name} is locked on a tag row`,
          );
        assert.equal(
          await page.getByTestId('approval-issue-total-grossWt').textContent(),
          '10.500',
        );
        await label(page, 'Pcs line 1').focus();
        const itemName = await page.getByTestId('approval-issue-item-name').textContent();
        assert.match(itemName ?? '', /\S+.* : It Name$/);
        // GrWt -> the stones -> back to the cell after GrWt.
        await label(page, 'GrWt line 1').press('Enter');
        await focused(page, 'ItCode row 1');
        await newRow(page, stoneGrid(page));
        await label(page, 'ItCode row 2').focus();
        await label(page, 'ItCode row 2').press('Enter');
        await focused(page, 'LsWt line 1');
        // Ctrl+D on a stone and on the row.
        const asked = [];
        page.on('dialog', (dialog) => asked.push(dialog.message()));
        await removeRow(page, 1, stoneGrid(page));
        await page.getByText('Record is Deleted....', { exact: true }).first().waitFor();
        await label(page, 'Pcs line 1').press('Control+d');
        await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
        assert.deepEqual(asked, [
          'This Row Record will Removed permantley ?',
          'This Row Record will Removed permantley ?',
        ]);
        return {
          observation: `columns ${heads.join(' ')}; employee ${EMPLOYEE}; ${itemName}`,
          expected: "the desktop's columns, locks, focus path and texts",
        };
      } finally {
        await exec(
          ctx,
          `UPDATE "EMP_MAST" SET "USER_NAME"=$2 WHERE tenant_id=$1 AND "EMP_CODE"='${EMPLOYEE}'`,
          was,
        );
        await exec(
          ctx,
          `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await exec(
          ctx,
          `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME" IN ('APR_DETL','TAG_IDTL')`,
        );
      }
    },
  ),
  C(
    'grid.helps-of-a-loose-line',
    'T02',
    'read-only',
    "TR_APR_ISU.cs:5224-5262 (Enter on a blank ItCode opens the item help), :5271-5298 (an unknown Counter opens the counter help), :4403-4473 (F1 in Design lists the designs of the item's product and fills size, karigar, weight, touch, wastage and labour), :4200-4207 (Lbr% of the item rate).",
    async (ctx) => {
      const [{ was }] = await ctx.rows(
        `SELECT "PR_CODE" was FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='${ITEMS.gold.code}'`,
      );
      const setProduct = (code) =>
        exec(
          ctx,
          `UPDATE "ITEM_MAST" SET "PR_CODE"=$2 WHERE tenant_id=$1 AND "IT_CODE"='${ITEMS.gold.code}'`,
          code,
        );
      const product = was ?? 'ZD';
      await setProduct(product);
      await exec(
        ctx,
        `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","BOOK_NAME","PR_CODE","SR_NO","DESIGN_NO","ITM_SIZE","KR_NAME","ITM_GWT","ITM_TOUCH","ITM_WEST_PRC","LBR_PRC","LBR_RATE")
         VALUES ($1,'01','AFG BOOK',$2,1,'AFG-1','18','KR1',12.5,91.6,3,0,250)`,
        product,
      );
      try {
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        const help = page.getByTestId('lookup-help');
        await label(page, 'ItCode line 1').focus();
        await label(page, 'ItCode line 1').press('Enter');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        await pick(label(page, 'ItCode line 1'), ITEMS.gold.code);
        await label(page, 'Counter line 1').fill('Q9Q');
        await label(page, 'Counter line 1').press('Enter');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        await label(page, 'Counter line 1').fill('');
        await label(page, 'Design line 1').focus();
        await label(page, 'Design line 1').press('F1');
        const designs = page.getByRole('dialog', { name: 'Design', exact: true });
        await designs.locator('tr', { hasText: 'AFG-1' }).getByRole('button').click();
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Design line 1"]')?.value === 'AFG-1',
        );
        const value = async (name) => label(page, `${name} line 1`).inputValue();
        const filled = {
          size: await value('Size'),
          karigar: await value('KrCode'),
          gross: Number(await value('GrWt')),
          net: Number(await value('NetWt')),
          touch: Number(await value('Touch')),
          west: Number(await value('West%')),
          labour: Number(await value('LbrRate')),
          // 12.5 x (91.6 + 3) / 100 = 11.825
          fine: Number(await value('Fine')),
        };
        assert.deepEqual(filled, {
          size: '18',
          karigar: 'KR1',
          gross: 12.5,
          net: 12.5,
          touch: 91.6,
          west: 3,
          labour: 250,
          fine: 11.825,
        });
        return {
          observation: `design AFG-1 filled ${JSON.stringify(filled)}`,
          expected: 'the item, counter and design helps',
        };
      } finally {
        await setProduct(was);
        await exec(ctx, `DELETE FROM "DESIGN_DETL" WHERE tenant_id=$1 AND "BOOK_NAME"='AFG BOOK'`);
      }
    },
  ),
  C(
    'save.number-notice-and-form-close',
    'T12',
    'mutation',
    'TR_APR_ISU.cs:6070-6083: when another operator took the number shown, the save takes the next one and says so; :7528-7531: a double click of the title shows the hidden number; :6433-6438: opened from a report the form closes after Save; :6694-6699: Esc closes an unchanged form.',
    async (ctx) => {
      const one = await seedApprovalTag(ctx, 'AFN');
      const two = await seedApprovalTag(ctx, 'AFN');
      const { page } = await openApproval(ctx);
      const box = label(page, 'Vch No');
      for (let i = 0; i < 60 && !(await box.inputValue()); i++) await page.waitForTimeout(100);
      const shown = await box.inputValue();
      const other = await ctx.session(as(USERS.admin.user, 'approval-form-second'));
      const taken = await createIssue(ctx, one.tag, 'took the number', other);
      assert.equal(Number(taken.voucherNo), Number(shown));
      await fillIssue(page, two.tag, 'second');
      const response = await saveApproval(page);
      assert.equal(response.status(), 201, await response.text());
      const savedNo = String((await response.json()).voucherNo);
      assert.equal(Number(savedNo), Number(shown) + 1);
      await page
        .getByText(`Current Voucher No has been changd New Voucher No is '${savedNo}'`)
        .waitFor();
      // Opened from a report: the voucher shows, its hidden number on request, and the save closes the form.
      await page.goto('/');
      await page.goto(`/txn/tour?coBook=TUR&vchNo=${savedNo}`);
      await page.getByText(`Loaded voucher ${savedNo}`, { exact: true }).waitFor();
      await page.getByRole('heading', { name: 'Approval Issue', exact: true }).dblclick();
      await page.getByTestId('approval-issue-hidden-no').waitFor();
      await label(page, 'Vch Desc').fill('N'.repeat(230));
      assert.equal((await label(page, 'Vch Desc').inputValue()).length, 200, 'TR_APR_ISU.cs:2244');
      await label(page, 'Vch Desc').fill('second, changed');
      const updated = await saveApproval(page, 'issue', 'PUT');
      assert.equal(updated.status(), 200);
      await page.waitForURL((url) => url.pathname === '/dashboard');
      // Esc on an unchanged form.
      await openApproval(ctx, 'issue', { page });
      await label(page, 'Party Code').focus();
      await page.keyboard.press('Escape');
      await page.waitForURL((url) => url.pathname === '/dashboard');
      const rows = await ctx.rows(
        `SELECT "VCH_DESC" remark FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        savedNo,
      );
      assert.deepEqual(rows, [{ remark: 'SECOND, CHANGED' }]);
      return {
        observation: `shown ${shown}, saved ${savedNo} with the notice; the zoomed form closed after Save; Esc closed the empty form`,
        expected: 'notice, close after Save, close on Esc',
        database: { rows },
        downstream: { taken: taken.voucherNo },
      };
    },
  ),
  deleteLockCase(C, 'issue', async (ctx) => {
    const tag = await seedApprovalTag(ctx, 'AFL');
    const { page, voucherNo } = await createIssue(ctx, tag.tag, 'locked');
    return { page, voucherNo, book: 'TUR' };
  }),
];

export const returnFormCases = (C) => [
  C(
    'source.issue-returned-in-full',
    'T04',
    'read-only',
    'TR_APR_ISU.cs:7614-7618: Enter on an issue whose lines all came back opens the list of issues again; :4357-4399: Ctrl+D asks before it empties an imported row.',
    async (ctx) => {
      const tag = await seedApprovalTag(ctx, 'AFR');
      const other = await seedApprovalTag(ctx, 'AFR');
      const issue = await createIssue(ctx, tag.tag, 'all back');
      const pending = await createIssue(ctx, other.tag, 'still out');
      await createReturn(ctx, issue);
      const answerOf = async (page, no) => {
        const response = await page.request.get(
          `/api/tour/return/source?coBook=TRR&isuBook=TUR&isuNo=${Number(no)}`,
        );
        return { status: response.status(), body: await response.text() };
      };
      const page = await prepareReturn(ctx, pending);
      const answer = await answerOf(page, issue.voucherNo);
      assert.ok(
        answer.status !== 200 || JSON.parse(answer.body).lines.length === 0,
        `no open line is offered: ${answer.body}`,
      );
      const asked = [];
      page.on('dialog', (dialog) => asked.push(dialog.message()));
      await label(page, 'GrWt line 1').press('Control+d');
      await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
      assert.deepEqual(asked, ['This Row Record will Removed permantley ?']);
      return {
        observation: `issue ${issue.voucherNo} offers no line (${answer.status}); Ctrl+D asked`,
        expected: 'nothing left to return; the question',
      };
    },
  ),
  deleteLockCase(C, 'return', async (ctx) => {
    const tag = await seedApprovalTag(ctx, 'AFK');
    const issue = await createIssue(ctx, tag.tag, 'locked return');
    const { page, voucherNo } = await createReturn(ctx, { ...issue, tag: tag.tag });
    return { page, voucherNo, book: 'TRR' };
  }),
];
