import { withTagColumns } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { ITEMS, USERS } from '../fixtures/catalogue.mjs';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { TENANT } from '../harness.mjs';

/**
 * The rows of docs/parity/functions/tag-opening.md and only-tag-entry.md that are seen on the screen (NextDm
 * TR_TAG_OPBL.cs), at 1366x768. Every case puts back the settings and masters it changes.
 */
export function tagOpeningDesktopCases(h) {
  const { C, as, openScreen, pick, grid, fillTag, save, reopen, removeVoucher, deleteButton } = h;
  const { pad, OPEN_BOOK, TAG_GEN_BOOK, GOLD } = h;
  const small = async (ctx, who) => {
    const session = await ctx.session(who);
    await session.page.setViewportSize({ width: 1366, height: 768 });
    return session;
  };
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
  const until = (page, label) =>
    page.waitForFunction(
      (want) => document.activeElement?.getAttribute('aria-label') === want,
      label,
    );
  const holds = (page, label, value) =>
    page.waitForFunction(
      ([name, want]) => document.querySelector(`[aria-label="${name}"]`)?.value === want,
      [label, value],
    );
  const saved = async (page) => {
    const response = await save(page);
    const body = await response.json();
    assert.ok(response.ok(), JSON.stringify(body));
    return { ...body, vchNo: pad(body.vchNo) };
  };
  const sql = (ctx, text, ...values) => ctx.owner.$executeRawUnsafe(text, TENANT, ...values);
  /** The company's column setup for one case: [name, YES_NO, COL_RPT]. */
  async function withColumns(ctx, columns, run) {
    const names = columns.map(([name]) => name);
    const clear = () =>
      sql(
        ctx,
        `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL' AND "COL_NAME"=ANY($2)`,
        names,
      );
    await clear();
    try {
      for (const [name, shown, repeat] of columns)
        await sql(
          ctx,
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01','TAG_DETL',$2::text,$2::text,$3,$4)`,
          name,
          repeat,
          shown,
        );
      return await run();
    } finally {
      await clear();
    }
  }
  const openWithSetup = async (page, options) => {
    const read = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/stock/tag-opening/setup',
    );
    await openScreen(page, options);
    await read;
    await page.waitForTimeout(150);
  };
  const detail = (ctx, book, vchNo) =>
    ctx.rows(
      `SELECT to_jsonb(b) row FROM "BAR_DETL" b WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      book,
      vchNo,
    );

  return [
    C(
      'desktop.edit-keeps-every-column',
      'T07',
      'mutation',
      'TR_TAG_OPBL.cs:10291-10347 reads and :10762-10867 writes back HM_ID, BAG_WT, ITM_GHT_PRC, ITM_AMT and ITM_REMARK: an edit of another cell leaves them as they were (TOP-072)',
      withTagColumns(['BagWt', 'Ght%', 'Remark'], async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        // The item's answer comes after the typing (C10): it leaves the typed BagWt.
        const items = /\/api\/stock\/tag-opening\/items\?/;
        const held = [];
        await page.route(items, (route) => {
          const later = new Promise((done) => setTimeout(done, 1500)).then(() => route.continue());
          held.push(later);
          return later;
        });
        const answered = page.waitForResponse((r) => items.test(r.url()));
        await fillTag(page, 1, {
          gross: '10.5',
          net: '10',
          touch: '91.6',
          extra: { bagWt: '0.35', ghtPct: '2.5', remark: 'TWO STONES' },
        });
        await answered;
        // Every held request goes on first: unroute answers an open one itself, and the test's own answer then fails.
        await Promise.all(held);
        await page.unroute(items);
        await grid(page, 'hallmarkId', 1).fill('AB12CD');
        const { vchNo } = await saved(page);
        try {
          // The amount, with the costs it makes, as a migrated voucher has them.
          await sql(
            ctx,
            `UPDATE "BAR_DETL" SET "ITM_AMT"=61005,"KR_COST"=61005,"TAG_COST"=61005 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            vchNo,
          );
          const [{ row: before }] = await detail(ctx, OPEN_BOOK, vchNo);
          assert.deepEqual(
            [before.HM_ID, before.BAG_WT, before.ITM_GHT_PRC, before.ITM_REMARK].map(String),
            ['AB12CD', '0.35', '2.5', 'TWO STONES'],
          );
          await reopen(page, vchNo);
          await grid(page, 'itmSize', 1).fill('18');
          await saved(page);
          const [{ row: after }] = await detail(ctx, OPEN_BOOK, vchNo);
          const changed = Object.keys(before).filter(
            (key) =>
              !['row_id', 'created_at', 'updated_at', 'ED_DATE', 'ED_TIME'].includes(key) &&
              JSON.stringify(before[key]) !== JSON.stringify(after[key]),
          );
          assert.deepEqual(changed, ['ITM_SIZE']);
          return {
            observation: `voucher ${vchNo}: only ${changed} changed of ${Object.keys(before).length} columns`,
            expected: ['ITM_SIZE'],
            database: { hallmark: after.HM_ID, amount: after.ITM_AMT, remark: after.ITM_REMARK },
            downstream: { size: after.ITM_SIZE },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      }),
    ),
    C(
      'desktop.hidden-touch-fine-is-net',
      'T06',
      'mutation',
      'TR_TAG_OPBL.cs:5567-5590 empties a hidden Touch and West% and :6409-6430 then takes the net weight as the fine: 10.000, not 9.160 (TOP-023)',
      async (ctx) => {
        const { page } = await small(ctx);
        return withColumns(
          ctx,
          [
            ['Touch', 'N', 'N'],
            ['West%', 'N', 'N'],
          ],
          async () => {
            await openWithSetup(page);
            await fillTag(page, 1, { gross: '10', net: '10' });
            await grid(page, 'netWt', 1).press('Tab');
            assert.equal(
              (await page.getByTestId('tag-opening-fine-row-1').innerText()).trim(),
              '10.000',
            );
            const { vchNo } = await saved(page);
            try {
              const [{ row }] = await detail(ctx, OPEN_BOOK, vchNo);
              const [stock] = await ctx.rows(
                `SELECT "ITM_FINE"::float fine FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
                OPEN_BOOK,
                vchNo,
              );
              assert.deepEqual([Number(row.ITM_TOUCH ?? 0), Number(row.ITM_FINE)], [0, 10]);
              assert.equal(stock.fine, 10);
              return {
                observation: `Touch and West% hidden: fine ${row.ITM_FINE} in BAR_DETL and ${stock.fine} in stock`,
                expected: 10,
                database: { fine: row.ITM_FINE },
                downstream: stock,
              };
            } finally {
              await removeVoucher(page, vchNo);
            }
          },
        );
      },
    ),
    C(
      'desktop.saved-tag-stays-in-its-group',
      'T10',
      'refusal',
      'TR_TAG_OPBL.cs:8024-8036: the item of a saved tag may change only to one of the same group; another is refused and the old item stands again (TOP-024)',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await fillTag(page, 1, { gross: '5', net: '5', touch: '91.6' });
        const { vchNo } = await saved(page);
        try {
          await reopen(page, vchNo);
          // All item types, so the silver item can be found.
          await page.getByLabel('Item Type', { exact: true }).selectOption('');
          await pick(page, 'Item code row 1', ITEMS.silver.code);
          await holds(page, 'Item code row 1', GOLD);
          const said = await page.locator('.msg.err').first().innerText();
          assert.match(said, /You Cant Change ItCode In Edit Mode/);
          await ctx.shot(page, 'group-change');
          const [{ row }] = await detail(ctx, OPEN_BOOK, vchNo);
          assert.equal(row.IT_CODE, GOLD);
          return {
            observation: `"${said}", item ${GOLD} again`,
            expected: 'refused',
            database: { item: row.IT_CODE },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      },
    ),
    C(
      'desktop.new-row-repeats-marked-cells',
      'T17',
      'read-only',
      'TR_TAG_OPBL.cs:5510-5530: a new row takes the cells whose column is marked to repeat (COL_RPT Y) from the row above, and Enter after the last cell also its item (:5504-5508); :5406-5448 the total line; :8155 the item name (TOP-012, 020, 052)',
      async (ctx) => {
        const { page } = await small(ctx);
        return withColumns(
          ctx,
          [
            ['Size', 'Y', 'Y'],
            ['LbrRate', 'Y', 'Y'],
          ],
          async () => {
            await openWithSetup(page);
            await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
            await grid(page, 'itmSize', 1).fill('16');
            await grid(page, 'designNo', 1).fill('D9');
            await grid(page, 'lbrRate', 1).fill('450');
            await grid(page, 'karigarName', 1).focus();
            await page.keyboard.press('Enter');
            await until(page, 'Item code row 2');
            assert.equal(
              await page.getByLabel('Item code row 2', { exact: true }).inputValue(),
              GOLD,
            );
            const cells = {};
            for (const key of ['itmSize', 'lbrRate', 'designNo', 'grossWt'])
              cells[key] = await grid(page, key, 2).inputValue();
            assert.deepEqual(cells, {
              itmSize: '16',
              lbrRate: '450',
              designNo: '',
              grossWt: '',
            });
            await grid(page, 'grossWt', 2).fill('5.25');
            const totals = (await page.getByTestId('tag-opening-totals').innerText()).split(/\s+/);
            assert.ok(totals.includes('15.750'), `the total line shows 15.750: ${totals}`);
            await page
              .getByTestId('tag-opening-item-name')
              .getByText(`${ITEMS.gold.name} : It Name`)
              .waitFor();
            // The arrows go from cell to cell (:7876-7984).
            await grid(page, 'itmSize', 2).focus();
            await page.keyboard.press('ArrowUp');
            assert.equal(await focused(page), 'Tag opening itmSize row 1');
            await ctx.shot(page, 'repeat-and-total');
            return { observation: `row 2 ${JSON.stringify(cells)}`, expected: 'Size and LbrRate' };
          },
        );
      },
    ),
    C(
      'desktop.cell-helps',
      'T04',
      'read-only',
      'TR_TAG_OPBL.cs:8748-8771 Enter on a blank Counter opens the counter help, :7651-7711 F1 in Design opens the designs and a pick fills Size, Style and Karigar (TOP-030, 032)',
      async (ctx) => {
        const { page } = await small(ctx);
        const had = await ctx.rows(
          `SELECT 1 FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "TABLE_CODE"='Z7Q'`,
        );
        assert.equal(had.length, 0);
        await sql(
          ctx,
          `INSERT INTO "TABLE_MAST"(tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME") VALUES ($1,'01','01','Z7Q','Z WINDOW COUNTER')`,
        );
        try {
          await openScreen(page);
          await page.waitForTimeout(300);
          await grid(page, 'tblCode', 1).focus();
          await page.keyboard.press('Enter');
          const help = page.getByRole('dialog', { name: 'Counter help' });
          await help.waitFor();
          const heads = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(heads, ['Counter', 'Code']);
          await page.keyboard.type('z window');
          await page.keyboard.press('Enter');
          await help.waitFor({ state: 'detached' });
          await holds(page, 'Tag opening tblCode row 1', 'Z7Q');
          await until(page, 'Tag opening tblCode row 1');
          await page.keyboard.press('Enter');
          await until(page, 'Tag opening designNo row 1');
          await page.keyboard.press('F1');
          await page.getByRole('dialog', { name: 'Design help' }).waitFor();
          await ctx.shot(page, 'design-help');
          await page.keyboard.press('Escape');
          await until(page, 'Tag opening designNo row 1');
          return { observation: `${heads.join(' | ')}; Z7Q picked`, expected: 'MS_HELP' };
        } finally {
          await sql(
            ctx,
            `DELETE FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "TABLE_CODE"='Z7Q'`,
          );
        }
      },
    ),
    C(
      'desktop.only-tag-entry-lot',
      'T03',
      'mutation',
      'TR_TAG_OPBL.cs:10133-10136 shows the lot box, :12983-13082 Enter in it, :11121-11123 with Ac_Stock.cs:623-628 the lot-out row, :10211-10225 the reopen (OTE-007, 008, 013, 014, TOP-010)',
      async (ctx) => {
        const { page } = await small(ctx);
        const [had] = await ctx.rows(
          `SELECT "PURC_LOT" was FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const set = (value) =>
          sql(
            ctx,
            `UPDATE "CO_SET_NEW" SET "PURC_LOT"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            value,
          );
        if (!had) await sql(ctx, `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
        const lotBox = page.getByLabel('Lot No', { exact: true });
        // The open financial year, as the top bar shows it.
        const start = fiscalYearStart();
        const year = { y: `${start}-${start + 1}`, d: `${start}-04-02` };
        await sql(
          ctx,
          `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","SR_NO","LOT_NO","IT_CODE","IT_SIGN","IT_PCS","IT_GWT","IT_NWT")
           VALUES ($1,'01','01',$2,'QLT','00001',$3::date,1,'QL32',$4,'+',10,100,98)`,
          year.y,
          year.d,
          GOLD,
        );
        let vchNo;
        try {
          await set('N');
          await openWithSetup(page, { tagGen: true });
          assert.equal(await lotBox.count(), 0, 'no lot box without purchase lots');
          await set('Y');
          await openWithSetup(page);
          assert.equal(await lotBox.count(), 0, 'Tag Opening has none');
          await openWithSetup(page, { tagGen: true });
          await lotBox.fill('QL32');
          await lotBox.press('Enter');
          await holds(page, 'Stock Item Code', GOLD);
          // The boxes of the stock item (TR_TAG_OPBL.cs:10124-10132).
          await holds(page, 'Stock Item Pcs', '10');
          await holds(page, 'Stock Item GrWt', '100.000');
          await holds(page, 'Stock Item NetWt', '98.000');
          await until(page, 'Item code row 1');
          await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
          ({ vchNo } = await saved(page));
          const lots = () =>
            ctx.rows(
              `SELECT "IT_SIGN" sg, "LOT_NO" lot, "IT_PCS"::float pcs, "IT_GWT"::float gwt, "IT_NWT"::float nwt
                 FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              TAG_GEN_BOOK,
              vchNo,
            );
          const out = await lots();
          assert.deepEqual(out, [{ sg: '-', lot: 'QL32', pcs: 1, gwt: 10.5, nwt: 10 }]);
          await reopen(page, vchNo, { tagGen: true });
          assert.equal(await lotBox.inputValue(), 'QL32');
          await holds(page, 'Stock Item Pcs', ''); // the name only after a reopen
          await lotBox.fill('NOSUCH');
          await lotBox.press('Enter');
          await page.getByRole('dialog', { name: 'Lot help' }).waitFor();
          await ctx.shot(page, 'lot-help');
          await page.keyboard.press('Escape');
          const removed = await removeVoucher(page, vchNo, { tagGen: true });
          assert.ok(removed.ok(), await removed.text());
          vchNo = undefined;
          return {
            observation: `lot QL32 filled the stock item; saved out ${JSON.stringify(out)}`,
            expected: '1 piece, 10.500, 10.000 out of the lot',
            database: { out },
            downstream: { reopened: 'QL32' },
          };
        } finally {
          if (vchNo) await removeVoucher(page, vchNo, { tagGen: true });
          if (had) await set(had.was);
          else await sql(ctx, `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`);
          await sql(ctx, `DELETE FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='QLT'`);
        }
      },
    ),
    C(
      'desktop.delete-checks-before-the-question',
      'T10',
      'refusal',
      'TR_TAG_OPBL.cs:11171-11194: Delete says the Lock Date, then the missing right, then a tag that was sold, and only then asks (TOP-083)',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await fillTag(page, 1, { gross: '5', net: '5', touch: '91.6' });
        const { vchNo } = await saved(page);
        const [{ row }] = await detail(ctx, OPEN_BOOK, vchNo);
        const day = String(row.VCH_DATE).slice(0, 10);
        const [{ was }] = await ctx.rows(
          `SELECT "LOCK_DATE" was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const lock = (value) =>
          sql(
            ctx,
            `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            value,
          );
        const refusedWith = async (who, text) => {
          const asked = [];
          const note = (dialog) => {
            asked.push(dialog.message());
            void dialog.dismiss().catch(() => {});
          };
          who.on('dialog', note);
          await reopen(who, vchNo);
          await deleteButton(who).click();
          // The form's own message box: the tag photo panel has another one, for the Tag Print right (B287).
          const box = who.locator('.msg.err[role="alert"]:not([data-testid])');
          await box.and(who.getByText(text, { exact: true })).waitFor();
          who.off('dialog', note);
          assert.deepEqual(asked, []);
        };
        const lockText = `You Cant Save and Delete This Voucher Becouse Lock Date is = ${day.split('-').reverse().join('/')} ....`;
        const sold = 'You Cant Delete This Voucher Because Tag Use in Sales Transection....';
        try {
          try {
            await lock(day);
            await refusedWith(page, lockText);
          } finally {
            await lock(was);
          }
          await sql(
            ctx,
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Inventory','Tag Opening','Y','N','N','N')`,
            USERS.clerk.user,
          );
          try {
            const viewer = await small(ctx, as(USERS.clerk.user));
            await refusedWith(viewer.page, 'You Have No Rights.....');
          } finally {
            await sql(
              ctx,
              `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Tag Opening'`,
              USERS.clerk.user,
            );
          }
          await sql(
            ctx,
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","SR_NO","ISR_NO","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
             SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR",'QSL','00001',"VCH_DATE",1,1,"IT_CODE","TAG_NO","VCH_SRNO",'-',1,5,5 FROM "BAR_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            vchNo,
          );
          await refusedWith(page, sold);
          assert.equal((await detail(ctx, OPEN_BOOK, vchNo)).length, 1);
          return {
            observation: `voucher ${vchNo}: three refusals, no question`,
            expected: [lockText, 'You Have No Rights.....', sold],
            database: { kept: 1 },
          };
        } finally {
          await sql(ctx, `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='QSL'`);
          await removeVoucher(page, vchNo);
        }
      },
    ),
    C(
      'desktop.exel-and-esc',
      'T16',
      'output',
      'TR_TAG_OPBL.cs:12633-12981 Exel writes the captions and rows of the grid to TagEntry.xlsx (TOP-087); :11240-11271 Esc in the grid of a changed form goes to the employee and closes an unchanged one (TOP-085)',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
        const [download, response] = await Promise.all([
          page.waitForEvent('download'),
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stock/tag-opening/excel'),
          page.getByRole('button', { name: 'Exel', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.equal(download.suggestedFilename(), 'TagEntry.xlsx');
        const sheet = JSON.parse(response.request().postData());
        const cell = (name) => sheet.rows[0][sheet.headers.indexOf(name)];
        assert.deepEqual(['SrNo', 'ItCode', 'GrWt', 'NetWt', 'Fine'].map(cell), [
          1,
          GOLD,
          10.5,
          10,
          9.16,
        ]);
        const bytes = Buffer.from((await response.json()).data, 'base64');
        assert.equal(bytes.subarray(0, 2).toString(), 'PK');
        await grid(page, 'itmSize', 1).focus();
        await page.keyboard.press('Escape');
        await until(page, 'Employee Code');
        await page.keyboard.press('Escape');
        assert.match(new URL(page.url()).pathname, /tag-opening/, 'a changed form stays open');
        await openScreen(page);
        await grid(page, 'itmSize', 1).focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => url.pathname === '/dashboard');
        return {
          observation: `TagEntry.xlsx, ${sheet.headers.length} columns, 1 row; Esc to the employee, then out`,
          expected: 'BtnExel_Click and TR_TAG_OPBL_KeyDown',
          output: bytes,
        };
      },
    ),
    C(
      'desktop.zoom-save-closes',
      'T09',
      'mutation',
      'TR_TAG_OPBL.cs:11129-11134: a save of a voucher that a report opened closes the form (TOP-078)',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await fillTag(page, 1, { gross: '5', net: '5', touch: '91.6' });
        const { vchNo } = await saved(page);
        try {
          await page.goto('/reports/tag-stock');
          await page.goto(`/txn/tag-opening?vchNo=${vchNo}&coBook=${OPEN_BOOK}`);
          await page.getByTestId('tag-opening-loaded').waitFor();
          await grid(page, 'itmSize', 1).fill('17');
          const response = await save(page);
          assert.ok(response.ok(), String(response.status()));
          await page.waitForURL((url) => url.pathname === '/reports/tag-stock');
          const [{ row }] = await detail(ctx, OPEN_BOOK, vchNo);
          assert.equal(row.ITM_SIZE, '17');
          return {
            observation: `voucher ${vchNo} saved from the zoom; back on the report`,
            expected: '/reports/tag-stock',
            database: { size: row.ITM_SIZE },
            downstream: { url: page.url() },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      },
    ),
  ];
}
