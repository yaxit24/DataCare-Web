import assert from 'node:assert/strict';
import {
  BOOK,
  as,
  C,
  setDirection,
  openContra,
  fillRow,
  save,
  enter,
  contraRows,
  legs,
  balance,
  loadFromList,
} from './contraEntryShared.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { printFromMenu } from './printMenu.mjs';

export const directionCases = [
  C(
    'save.emptied-voucher-is-removed',
    'T06',
    'mutation',
    'TR_CONTRA.cs:2739-2740: Save on an opened voucher deletes its rows and writes them back only when the totals are not both 0 (CON-053)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await enter(page, [
        { crdr: 'DR', account: 'BANK', amount: 64 },
        { crdr: 'CR', account: 'CASH', amount: 64 },
      ]);
      await openContra(page);
      await loadFromList(page, vchNo);
      // One side emptied: unequal, and the voucher stays.
      await page.getByLabel('Amount row 1', { exact: true }).fill('');
      const unequal = await save(page, `Update #${vchNo}`);
      assert.equal(unequal.status(), 400, await unequal.text());
      assert.equal((await contraRows(ctx, vchNo)).length, 2);
      await page.getByLabel('Amount row 2', { exact: true }).fill('');
      const response = await save(page, `Update #${vchNo}`);
      assert.equal(response.status(), 200, await response.text());
      await page
        .getByText(`Voucher #${Number(vchNo)} was saved without rows and is deleted`, {
          exact: true,
        })
        .waitFor();
      await ctx.shot(page, 'voucher-emptied');
      const rows = await contraRows(ctx, vchNo);
      const posted = await legs(ctx, vchNo);
      assert.deepEqual([rows, posted], [[], []]);
      return {
        observation: `voucher ${vchNo} is gone after an update with both amounts emptied`,
        expected: 'no voucher and no ledger row',
        database: { rows, legs: posted },
        downstream: { legs: posted.length },
      };
    },
  ),
  C(
    'book.inward-posts-no-ledger-leg',
    'T05',
    'mutation',
    "Ac_Ledr.cs:842, :844: Contra_Ledr inserts the legs only WHERE B.MAIN_BOOK = 'CONTRA' AND B.BOOK_INOUT = 'O'; Ac_Rojmel.cs:336-340 has no such condition. An inward book keeps CONTRA_DATA, the day book and the print, and posts nothing to AC_DATA (B108). At 1366x768.",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const [bank0, cash0] = [await balance(ctx, 'BANK'), await balance(ctx, 'CASH')];
      const vchNo = await enter(
        page,
        [
          { crdr: 'DR', account: 'BANK', amount: 410.25 },
          { crdr: 'CR', account: 'CASH', amount: 410.25 },
        ],
        { keepMenu: true },
      );
      const rows = await contraRows(ctx, vchNo);
      assert.deepEqual(
        rows.map((r) => [r.sr, r.ldr, r.crdr, r.ac, r.ld, r.dr, r.cr]),
        [
          [1, '0', 'CR', 'CASH', 'BANK', 0, 410.25],
          [2, '1', 'DR', 'BANK', 'CASH', 410.25, 0],
        ],
      );
      assert.deepEqual(await legs(ctx, vchNo), [], 'no AC_DATA leg on an inward book');
      const dayBook = await ctx.rows(
        `SELECT "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
        vchNo,
      );
      assert.deepEqual(dayBook, [
        { ac: 'CASH', dr: 0, cr: 410.25 },
        { ac: 'BANK', dr: 410.25, cr: 0 },
      ]);
      // The ledger did not move, and the saved voucher is printed and reopened as on any other book.
      assert.equal(await balance(ctx, 'BANK'), bank0);
      assert.equal(await balance(ctx, 'CASH'), cash0);
      await printFromMenu(page);
      const frame = page.locator('iframe[title="Contra voucher print"]');
      await frame.waitFor();
      assert.ok((await frame.getAttribute('srcdoc')).includes('410.25'));
      await openContra(page);
      await fillVoucherNo(page, vchNo);
      await page.getByLabel('Voucher No', { exact: true }).press('Enter');
      await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      assert.equal(await page.getByLabel('Amount row 1', { exact: true }).inputValue(), '410.25');
      await ctx.shot(page, 'inward-reopened');
      return {
        observation: `voucher ${vchNo} on the inward CON book: ${rows.length} CONTRA_DATA rows, ${dayBook.length} day-book rows, no ledger leg; BANK and CASH balances unchanged`,
        expected: 'CONTRA_DATA and ROJ_MEL_DATA written, AC_DATA empty',
        database: { rows, legs: [], dayBook },
        downstream: { bank: await balance(ctx, 'BANK'), cash: await balance(ctx, 'CASH') },
      };
    },
    { inout: 'I' },
  ),
  C(
    'book.legs-follow-the-direction-at-save',
    'T09',
    'mutation',
    "TR_CONTRA.cs:2884-2886: every save deletes the voucher's AC_DATA rows and runs Contra_Ledr again, so the legs follow BOOK_INOUT at the time of the save (B108).",
    async (ctx) => {
      const { page } = await ctx.session();
      const [bank0, cash0] = [await balance(ctx, 'BANK'), await balance(ctx, 'CASH')];
      const vchNo = await enter(page, [
        { crdr: 'DR', account: 'BANK', amount: 77.5 },
        { crdr: 'CR', account: 'CASH', amount: 77.5 },
      ]);
      assert.deepEqual(await legs(ctx, vchNo), []);
      // The operator sets the book outward in Books, reopens the voucher and saves it again.
      await setDirection(ctx, 'O');
      await openContra(page);
      await loadFromList(page, vchNo);
      const outward = await save(page, `Update #${vchNo}`);
      assert.equal(outward.status(), 200, await outward.text());
      assert.deepEqual(
        (await legs(ctx, vchNo)).map((r) => [r.code, r.sr, r.ac, r.ld, r.dr, r.cr]),
        [
          ['01', '1', 'CASH', 'BANK', 0, 77.5],
          ['02', '2', 'BANK', 'CASH', 77.5, 0],
        ],
      );
      assert.equal(Math.round(((await balance(ctx, 'BANK')) - bank0) * 100) / 100, 77.5);
      assert.equal(Math.round((cash0 - (await balance(ctx, 'CASH'))) * 100) / 100, 77.5);
      // And back to inward: the next save removes the legs.
      await setDirection(ctx, 'I');
      await openContra(page);
      await loadFromList(page, vchNo);
      const inward = await save(page, `Update #${vchNo}`);
      assert.equal(inward.status(), 200, await inward.text());
      assert.deepEqual(await legs(ctx, vchNo), []);
      assert.equal(await balance(ctx, 'BANK'), bank0);
      assert.equal(await balance(ctx, 'CASH'), cash0);
      return {
        observation: `voucher ${vchNo}: no legs while inward, two legs after an outward save, none after an inward save`,
        expected: 'AC_DATA follows the direction of the book at each save',
        database: { rows: await contraRows(ctx, vchNo) },
        downstream: { bank: await balance(ctx, 'BANK'), cash: await balance(ctx, 'CASH') },
      };
    },
    { inout: 'I' },
  ),
  C(
    'typing.narration-upper-case-without-apostrophe',
    'T17',
    'mutation',
    'TR_CONTRA.cs:2621-2633 (TR_CONTRA_KeyPress): every typed key is upper-cased and key 39, the apostrophe, is swallowed; the narrations reach CONTRA_DATA, AC_DATA, ROJ_MEL_DATA and REMARK_DATA (U107). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openContra(page);
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 75 });
      await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount: 75 });
      await page.getByLabel('Narration row 1', { exact: true }).pressSequentially("k2 bank's side");
      await page
        .getByLabel('Narration row 2', { exact: true })
        .pressSequentially("k2 party's side");
      const name = page.getByLabel('Name row 2', { exact: true });
      await name.fill('');
      await name.pressSequentially("cash a/c's");
      assert.equal(
        await page.getByLabel('Narration row 1', { exact: true }).inputValue(),
        'K2 BANKS SIDE',
      );
      assert.equal(
        await page.getByLabel('Narration row 2', { exact: true }).inputValue(),
        'K2 PARTYS SIDE',
      );
      assert.equal(await name.inputValue(), 'CASH A/CS');
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const texts = await ctx.rows(
        `SELECT 'CONTRA_DATA' t,coalesce("IT_DESC",'') d FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'AC_DATA',coalesce("IT_DESC",'') FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'ROJ_MEL_DATA',coalesce("IT_DESC",'') FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'REMARK_DATA',coalesce("VCH_REMARK",'') FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           ORDER BY 1,2`,
        vchNo,
      );
      const byTable = {};
      for (const { t, d } of texts) (byTable[t] ??= []).push(d);
      // Each table holds both narrations (the mirror row carries row 1's), upper case, with no apostrophe.
      assert.deepEqual(byTable, {
        AC_DATA: ['K2 BANKS SIDE', 'K2 PARTYS SIDE'],
        CONTRA_DATA: ['K2 BANKS SIDE', 'K2 PARTYS SIDE'],
        REMARK_DATA: ['K2 BANKS SIDE', 'K2 PARTYS SIDE'],
        ROJ_MEL_DATA: ['K2 BANKS SIDE', 'K2 PARTYS SIDE'],
      });
      const [counter] = await ctx.rows(
        `SELECT coalesce("AC_NAME",'') name FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
        vchNo,
      );
      assert.equal(counter.name, 'CASH A/CS');
      return {
        observation: `voucher ${vchNo}: the narrations typed in lower case with apostrophes were held as K2 BANKS SIDE and K2 PARTYS SIDE in all four tables`,
        expected: 'upper case, no apostrophe',
        database: { byTable, name: counter.name },
        downstream: { ledgerNarrations: byTable.AC_DATA, remarks: byTable.REMARK_DATA },
      };
    },
  ),
];
