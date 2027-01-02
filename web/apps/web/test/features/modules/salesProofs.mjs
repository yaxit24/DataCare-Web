import { printedFromMenu } from './printMenu.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { businessToday, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { deleteSale } from './inventoryFlows.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { hold } from './holdAnswers.mjs';
import { sameWithLateAnswers, voucherRows } from './lateAnswers.mjs';

/**
 * Rows of docs/parity/functions/sales.md that had no case of their own (TR_SALE), at 1366x768. Each expected figure is
 * worked out from the cited desktop lines. A case that changes a setting, book, item, party or rate puts it back, and its
 * bills are deleted, so the modules after this one find the stock they count on.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesProofCases(h) {
  const { C, BOOK, LINE_A } = h;
  const HELP = '[role="dialog"][data-lookup-open]';
  const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
  const weekday = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  const shownDate = (iso) => iso.split('-').reverse().join('/');
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const box = (page, name) => page.getByLabel(name, { exact: true });
  const value = (page, name) => box(page, name).inputValue();
  const partyBox = (page) => page.getByPlaceholder('search accounts… (F1)').first();
  const becomes = async (page, read, want, what = 'the box') => {
    let got = await read();
    for (let i = 0; i < 80 && got !== want; i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    assert.equal(got, want, `${what}: ${got}, not ${want}`);
  };
  /** The caption (or name) of the box the cursor is in. */
  const focused = (page) =>
    page.evaluate(() => {
      const at = document.activeElement;
      const caption = at?.closest('.field')?.querySelector('label')?.textContent;
      return at?.getAttribute('aria-label') ?? caption ?? at?.textContent?.trim() ?? '';
    });
  const selected = (page) =>
    page.evaluate(() => {
      const at = document.activeElement;
      return at?.value?.slice(at.selectionStart ?? 0, at.selectionEnd ?? 0) ?? '';
    });
  const open = async (ctx, party = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    if (party) await h.pickParty(page, party);
    return page;
  };
  const saved = async (page) => {
    const response = await h.save(page);
    assert.ok([200, 201].includes(response.status()), await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const dialogs = (page) => {
    const seen = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      seen.push(dialog.message());
      void dialog.accept();
    });
    return seen;
  };
  const remove = async (page, vchNo) => {
    dialogs(page);
    await deleteSale(page, vchNo);
  };
  const cancel = (page) => page.getByRole('button', { name: 'Cancel', exact: true }).click();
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
  const book = `"CO_BOOK"='${BOOK}'`;
  const party = (code) => `"AC_CODE"='${code}'`;
  /** Type the date with Enter; `rates` waits for the day's fine rates too. */
  const typeDate = async (page, iso, rates = false) => {
    await box(page, 'Date').fill(shownDate(iso));
    const read = (r) => r.url().includes('/rate?fine=Y') && r.url().includes(iso);
    await Promise.all([
      rates ? page.waitForResponse(read) : null,
      box(page, 'Date').press('Enter'),
    ]);
    if (rates) await page.waitForTimeout(200);
  };
  /** A stone item with a labour rate, for the stone grid. */
  const STONE = 'PFDIA';
  const withStone = async (ctx, run) => {
    await exec(
      ctx,
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01',$2,'PROOF DIAMOND','D',$3)`,
      STONE,
      ITEMS.gold.group,
    );
    try {
      return await run();
    } finally {
      await exec(ctx, `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`, STONE);
    }
  };
  /** The shop has typed the rate of the day: a tag without one would bring the question of G505 at Save. */
  const withDayRate = async (ctx, run) => {
    await exec(
      ctx,
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","GR_CODE","VCH_DATE","SR_NO","GR_RATE")
       VALUES ($1,'01','01',$2,$3::date,9601,61000)`,
      ITEMS.gold.group,
      businessToday(),
    );
    try {
      return await run();
    } finally {
      await exec(ctx, `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=9601`);
    }
  };
  const stone = async (page, row, cells) => {
    for (const [name, text] of Object.entries(cells)) {
      await box(page, `Stone ${name} ${row}`).fill(text);
      if (name === 'ItCode') await box(page, `Stone ItCode ${row}`).press('Escape');
    }
  };

  /** U498: the Sales bill for the machine of lateAnswers.mjs. */
  const lateSale = {
    open: (ctx) => open(ctx, ''),
    save: async (page) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/sales',
        ),
        page.getByRole('button', { name: 'Save', exact: true }).click(),
      ]);
      assert.equal(response.status(), 201, await response.text());
      return String((await response.json()).vchNo).padStart(5, '0');
    },
    read: (ctx, no) =>
      voucherRows(ctx, ['SL_DATA', 'SL_DETL', 'SL_IDTL', 'MAIN_STOCK', 'AC_DATA'], BOOK, no),
    remove: (ctx, page, no) => remove(page, no),
  };

  return [
    C(
      'proof.old-gold-touch-of-the-day',
      'T03',
      'mutation',
      'SAL-169, SAL-174, SAL-418: TR_SALE.cs:7911-7917 the amount of an OG row works its touch back with FINE_GL_RATE / 10, an OS row with FINE_SL_RATE / 1000 of the bill date (:16929-16932, read at Enter in the date); :7720-7785 the cells as "0", "0.000", "0.00"; :7403-7412 no Con% nor ConWt',
      async (ctx) => {
        const [first, second] = [`${fiscalYearStart()}-04-06`, `${fiscalYearStart()}-04-08`];
        const rate = (day, gold, silver) =>
          exec(
            ctx,
            `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","GR_CODE","VCH_DATE","SR_NO","FINE_GL_RATE","FINE_SL_RATE")
             VALUES ($1,'01','01','',$2::date,1,$3,$4)`,
            ...[day, gold, silver],
          );
        await rate(first, 62500, 80000);
        await rate(second, 75000, 100000);
        const cell = (i, title) => box(page, `Exchange ${i} ${title}`);
        let page;
        try {
          return await having(ctx, 'BOOK_DATA', book, { BOOK_TYPE: 'M' }, async () => {
            page = await open(ctx);
            await typeDate(page, first);
            await h.fillLine(page, 0, LINE_A);
            const add = page.getByRole('button', { name: '+ Add exchange', exact: true });
            await add.click();
            await cell(1, 'ItCode').fill('OG');
            await cell(1, 'Pcs').fill('2.5');
            await cell(1, 'NetWt').fill('10');
            await cell(1, 'RTyp').fill('N');
            await cell(1, 'NetAmt').fill('50000');
            await cell(1, 'NetAmt').blur();
            await becomes(page, () => cell(1, 'Touch').inputValue(), '80', 'the touch of the day');
            const og = {};
            for (const title of ['Pcs', 'NetWt', 'Touch', 'Rate', 'NetAmt'])
              og[title] = await cell(1, title).inputValue();
            // 62,500 / 10 = 6,250 a gram; 50,000 / 6,250 / 10 x 100 = 80; the rate is 50,000 / 10.
            assert.deepEqual(og, {
              ...{ Pcs: '3', NetWt: '10.000', Touch: '80', Rate: '5000', NetAmt: '50000.00' },
            });
            await cell(1, 'NetAmt').press('Enter');
            await cell(2, 'ItCode').fill('OS');
            await cell(2, 'NetWt').fill('250');
            await cell(2, 'RTyp').fill('N');
            await cell(2, 'NetAmt').fill('15000');
            await cell(2, 'NetAmt').blur();
            // 80,000 / 1,000 = 80 a gram; 15,000 / 80 / 250 x 100 = 75; the rate is 15,000 / 250.
            assert.deepEqual(
              [await cell(2, 'Touch').inputValue(), await cell(2, 'Rate').inputValue()],
              ['75', '60'],
            );
            const heads = await page
              .getByRole('table', { name: 'Old gold and silver' })
              .locator('thead th')
              .allInnerTexts();
            assert.deepEqual(heads.slice(0, 12), [
              ...['Sr', 'ItCode', 'ItName', 'Pcs', 'GrWt', 'LsWt', 'NetWt', 'Touch', 'Fine'],
              ...['Rate', 'RTyp', 'NetAmt'],
            ]);
            const lengths = [];
            for (const title of ['Pcs', 'GrWt', 'Touch', 'Rate'])
              lengths.push(await cell(1, title).evaluate((el) => el.maxLength));
            assert.deepEqual(lengths, [6, 10, 10, 10]);
            // Another date takes its own rates at Enter: 50,001 / 7,500 / 10 x 100 = 66.67.
            await typeDate(page, second, true);
            await cell(1, 'NetAmt').fill('50001');
            await cell(1, 'NetAmt').blur();
            await becomes(page, () => cell(1, 'Touch').inputValue(), '66.67', 'the other day');
            await ctx.shot(page, 'sales-old-gold-day-rate');
            await typeDate(page, first, true);
            await cell(1, 'NetAmt').fill('50000');
            await cell(1, 'NetAmt').blur();
            const touch = async () => Number(await cell(1, 'Touch').inputValue());
            await becomes(page, touch, 80, 'the first day again');
            const vchNo = await saved(page);
            const rows = await ctx.rows(
              `SELECT btrim("IT_CODE") it,"ITM_PCS"::float pcs,"ITM_NWT"::float nwt,"ITM_TOUCH"::float touch,"ITM_RATE"::float rate,"NET_AMT"::float net
                 FROM "SL_PR_DETL" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              vchNo,
            );
            const want = [
              { it: 'OG', pcs: 3, nwt: 10, touch: 80, rate: 5000, net: 50000 },
              { it: 'OS', pcs: 0, nwt: 250, touch: 75, rate: 60, net: 15000 },
            ];
            assert.deepEqual(rows, want);
            await remove(page, vchNo);
            return {
              observation: `OG ${JSON.stringify(og)}; saved ${JSON.stringify(rows)}`,
              expected: { rows: want, otherDay: 66.67 },
              database: { rows },
              downstream: { deleted: vchNo },
            };
          });
        } finally {
          await exec(
            ctx,
            `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "GR_CODE"='' AND "VCH_DATE" IN ($2::date,$3::date)`,
            ...[first, second],
          );
        }
      },
    ),

    C(
      'proof.blank-gst-type-is-local',
      'T02',
      'mutation',
      'Ac_Tax.cs:92-128, TR_SALE.cs:15109-15122: only AC_GST_TYPE I is inter-state, a blank one is local: "No (CGST+SGST)", saved half and half and reopened the same',
      async (ctx) =>
        having(ctx, 'AC_MAST', party(PARTIES.local.code), { AC_GST_TYPE: null }, async () => {
          const page = await open(ctx);
          const inter = () => h.field(page, 'Inter-state').inputValue();
          await becomes(page, inter, 'No (CGST+SGST)');
          await h.fillLine(page, 0, LINE_A);
          const vchNo = await saved(page);
          const [bill] = await ctx.rows(
            `SELECT "TAX_AMT"::float tax,"CGST_TAX"::float cgst,"SGST_TAX"::float sgst,"IGST_TAX"::float igst
               FROM "SL_DATA" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
            vchNo,
          );
          // 63,609 x 3% = 1,908.27, halved without rounding.
          const want = { tax: 1908.27, cgst: 954.135, sgst: 954.135, igst: 0 };
          assert.deepEqual(bill, want);
          await cancel(page);
          await h.pickParty(page, PARTIES.interState.code);
          await becomes(page, inter, 'Yes (IGST)', 'an I party is inter-state');
          await h.loadVoucher(page, vchNo);
          await becomes(page, inter, 'No (CGST+SGST)', 'reopened as saved');
          const again = await h.save(page);
          assert.equal(again.status(), 200, await again.text());
          await remove(page, vchNo);
          return {
            observation: `saved ${JSON.stringify(bill)}, reopened and saved again`,
            expected: want,
            database: { bill },
            downstream: { reopened: 'No (CGST+SGST)' },
          };
        }),
    ),

    C(
      'proof.rate-with-fine',
      'T03',
      'mutation',
      'SAL-020: TR_SALE.cs:10740-10800 ItAmt = ItRate x NetWt, or x Fine under RtWith F; :9090 a new row takes SL_AMT_TYPE; the installer hides the cell, the column setup shows it',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, {
          ...{ item: ITEMS.gold.code, pcs: '1', gross: '10', net: '10', touch: '91.6' },
          ...{ rate: '6000' },
        });
        await becomes(page, () => value(page, 'Amount line 1'), '60000', '6,000 x 10');
        await box(page, 'Rate With line 1').fill('F');
        // Fine 10 x 91.6% = 9.160; 6,000 x 9.16 = 54,960.
        await becomes(page, () => value(page, 'Amount line 1'), '54960', '6,000 x 9.16');
        const vchNo = await saved(page);
        const [line] = await ctx.rows(
          `SELECT "RATE_WITH" w,"ITM_FINE"::float fine,"ITM_AMT"::float amt FROM "SL_DETL"
            WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(line, { w: 'F', fine: 9.16, amt: 54960 });
        await remove(page, vchNo);
        return {
          observation: `N 60,000, F ${JSON.stringify(line)}`,
          expected: { amt: 54960 },
          database: { line },
          downstream: { perGram: 60000 },
        };
      },
    ),

    C(
      'proof.tag-brings-huids-cost-picture',
      'T05',
      'mutation',
      'SAL-021, SAL-080: TR_SALE.cs:12479, :12508-12510, :12526-12533 a scanned tag brings HM_ID2 to 4 with their weights, TAG_COST, PR_CODE and DESIGN_IMG_ID, and the bill keeps them; the label names Hu2 to Hu4 (:16575-16589)',
      async (ctx) => {
        const source = await seedApprovalTag(ctx, 'HU');
        const tag = {
          ...{ HM_ID: 'HUIDA1', HM_ID2: 'HUIDB2', HM_ID3: 'HUIDC3', HM_ID4: 'HUIDD4' },
          ...{ HM_ID_WT: 4, HM_ID2_WT: 3, HM_ID3_WT: 2, HM_ID4_WT: 1 },
          ...{ TAG_COST: 45678.9, PR_CODE: 'P7', DESIGN_IMG_ID: '3' },
        };
        const names = Object.keys(tag);
        await exec(
          ctx,
          `UPDATE "BAR_DETL" SET ${names.map((n, i) => `"${n}"=$${i + 3}`).join(',')} WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          source.tag,
          ...Object.values(tag),
        );
        const page = await open(ctx);
        await box(page, 'Tag line 1').fill(source.tag);
        await box(page, 'Tag line 1').press('Enter');
        await becomes(page, () => value(page, 'Item line 1'), ITEMS.gold.code);
        const label = page.getByTestId('sales-item-label');
        await becomes(
          page,
          () => label.innerText(),
          `Itm : ${ITEMS.gold.name} Hu2 : HUIDB2 Hu3 : HUIDC3 Hu4 : HUIDD4`,
        );
        assert.equal(await value(page, 'HuId line 1'), 'HUIDA1');
        await box(page, 'Rate line 1').fill('6000');
        await ctx.shot(page, 'sales-tag-huids');
        const vchNo = await saved(page);
        const [line] = await ctx.rows(
          `SELECT ${names.map((n) => `"${n}"`).join(',')} FROM "SL_DETL" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
          vchNo,
        );
        const stored = Object.fromEntries(
          names.map((n) => [n, typeof tag[n] === 'number' ? Number(line[n]) : line[n]?.trim()]),
        );
        assert.deepEqual(stored, tag);
        await remove(page, vchNo);
        return {
          observation: `the bill line keeps ${JSON.stringify(stored)}`,
          expected: tag,
          database: { stored },
          downstream: { label: 'Hu2 to Hu4' },
        };
      },
    ),

    C(
      'proof.grid-headings',
      'T01',
      'read-only',
      "SAL-022, SAL-023: TR_SALE.cs:8690-8958 the grid's captions, figures to the right and texts to the left; :8963-8979 COL_NEW_NAME renames a column",
      async (ctx) => {
        const page = await open(ctx, '');
        const heads = () =>
          page
            .locator('table:has([data-testid="sales-items-grid"]) thead th')
            .evaluateAll((ths) =>
              ths.map((th) => [th.textContent.trim(), th.classList.contains('num')]),
            );
        const got = await heads();
        const text = 'TagNo ItCode Counter Design Size HuId RtWith LType'.split(' ');
        const want = [
          ...['Sr', 'TagNo', 'ItCode', 'Counter', 'Design', 'Size', 'HuId', 'BagWt', 'Pcs', 'GrWt'],
          ...['LsWt', 'NetWt', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine', 'RtWith', 'ItRate'],
          ...['ItAmt', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'GhtAmt', 'OthAmt', 'Mrp', 'LDisc%'],
          ...['LDiscAmt', 'TotAmt', 'Tax%', 'NetAmt', 'PrCost'],
        ].map((name) => [name, !text.includes(name)]);
        assert.deepEqual(got, want); // and no column of a delete button
        const align = {};
        for (const name of ['Design line 1', 'Gross line 1', 'Net Amt line 1'])
          align[name] = await box(page, name).evaluate((el) => getComputedStyle(el).textAlign);
        assert.equal(align['Gross line 1'], 'right');
        assert.equal(align['Net Amt line 1'], 'right');
        assert.notEqual(align['Design line 1'], 'right');
        await ctx.shot(page, 'sales-grid-headings');
        await exec(
          ctx,
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
           VALUES ($1,'01','SALES','LbrRate','Y','Mk/Gm','Y'),($1,'01','SALES','Lbr%','N','Lbr%','N')`,
        );
        try {
          await h.openSales(page);
          await becomes(page, async () => (await heads()).some(([n]) => n === 'Mk/Gm'), true);
          const after = (await heads()).map(([name]) => name);
          assert.equal(after.includes('LbrRate'), false);
          assert.equal(after.includes('Lbr%'), false);
          return {
            observation: `${got.map(([name]) => name).join(', ')}; LbrRate renamed Mk/Gm`,
            expected: { headings: want.map(([name]) => name) },
          };
        } finally {
          await exec(ctx, `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME"='SALES'`);
        }
      },
    ),

    C(
      'proof.click-recalc-remove-row',
      'T03',
      'mutation',
      'SAL-043: TR_SALE.cs:9118-9141 a click on a cell opens it with its text selected; SAL-221, :16649: a changed row is worked out again; SAL-046, SAL-047, :11845-11880: Ctrl+D takes the row with its stones out of the bill; SAL-051, :12994-13001: a new row from the button, as from Enter',
      async (ctx) =>
        withStone(ctx, async () => {
          const page = await open(ctx);
          await h.fillLine(page, 0, LINE_A);
          await box(page, 'Gross line 1').press('Enter');
          await stone(page, 1, { ItCode: STONE, Pcs: '1', Weight: '0.5', Rate: '1000' });
          await newRow(page);
          assert.equal(await box(page, 'Tag line 2').count(), 1);
          // U316: the empty last row, whose Pcs is 1 already, is not in the total (MSG_TOT_FILL, TR_SALE.cs:9007-9057).
          assert.equal(await box(page, 'Pcs line 2').inputValue(), '1');
          const totals = page.getByTestId('sales-items-total').locator('td');
          const pieces = async () =>
            (await totals.allInnerTexts())
              .map((text) => text.trim())
              .find((text) => /^\d+$/.test(text));
          assert.equal(await pieces(), '1');
          await h.fillLine(page, 1, {
            ...{ item: ITEMS.gold.code, pcs: '1', gross: '5', net: '5', rate: '6000' },
          });
          assert.equal(await value(page, 'Net Amt line 2'), '30000');
          const cell = box(page, 'Rate line 2');
          await box(page, 'Item line 1').focus();
          await cell.click();
          assert.equal(await selected(page), '6000', 'the whole figure is selected');
          await page.keyboard.type('6100');
          assert.equal(await cell.inputValue(), '6100');
          // 5 x 6,100 = 30,500.
          await becomes(page, () => value(page, 'Net Amt line 2'), '30500');
          await cell.click();
          assert.equal(await selected(page), '', 'a click in the open cell sets the caret');
          const seen = dialogs(page);
          await box(page, 'Pcs line 1').press('Control+d');
          await becomes(page, () => value(page, 'Net Amt line 1'), '30500');
          assert.deepEqual(seen, ['This Row Record will Removed permantley ?']);
          assert.equal(await pieces(), '1', 'the row that is left');
          const vchNo = await saved(page);
          const lines = await ctx.rows(
            `SELECT btrim("IT_CODE") it,"ITM_RATE"::float rate,"NET_AMT"::float net FROM "SL_DETL" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
            vchNo,
          );
          const stones = await ctx.rows(
            `SELECT 1 FROM "SL_IDTL" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(lines, [{ it: ITEMS.gold.code, rate: 6100, net: 30500 }]);
          assert.deepEqual(stones, [], 'the stones went with their row');
          await remove(page, vchNo);
          return {
            observation: `row 1 and its stone removed; saved ${JSON.stringify(lines)}`,
            expected: { rate: 6100, net: 30500, stones: 0 },
            database: { lines, stones },
            downstream: { net: 30500 },
          };
        }),
    ),

    C(
      'proof.item-helps-and-row-panels',
      'T02',
      'read-only',
      'SAL-086, SAL-089: TR_SALE.cs:12659-12695 a blank or unknown ItCode opens ItemName, ItCode, Group by name without the BULK_SALE N items; SAL-110, :8208-8234: an unknown stone code opens the same over all items; SAL-096, SAL-106, :16591-16631: Print Name and the stones are those of the row the cursor is on; SAL-123, :8528-8536: stone LbrAmt = LbrRate x Pcs, else x Weight',
      async (ctx) =>
        withStone(ctx, async () =>
          having(ctx, 'ITEM_MAST', `"IT_CODE"='${STONE}'`, { BULK_SALE: 'N' }, async () => {
            const page = await open(ctx);
            const item = box(page, 'Item line 1');
            const seen = {};
            for (const typed of ['', 'ZZZZ9']) {
              await item.fill(typed);
              if (typed) await page.waitForTimeout(400);
              await item.press('Enter');
              const help = await readHelp(page);
              assert.deepEqual(help.heads, ['ItemName', 'ItCode', 'Group']);
              const names = help.rows.map((r) => r[0]);
              assert.deepEqual(
                names,
                [...names].sort((a, b) => (a < b ? -1 : 1)),
                'ORDER BY IT_NAME',
              );
              assert(help.codes.includes(ITEMS.gold.code));
              assert.equal(help.codes.includes(STONE), false, 'BULK_SALE N needs its tag');
              seen[typed || 'blank'] = help.codes.length;
              await ctx.shot(page, 'sales-item-help');
              await closeHelp(page);
            }
            assert.equal(seen.blank, seen.ZZZZ9);
            await h.fillLine(page, 0, LINE_A);
            await box(page, 'Print Name').fill('RING ONE');
            await box(page, 'Gross line 1').press('Enter');
            await box(page, 'Stone ItCode 1').fill('ZZZZ9');
            await page.waitForTimeout(400);
            await box(page, 'Stone ItCode 1').press('Enter');
            const stones = await readHelp(page);
            assert(stones.codes.includes(STONE), 'the stone help lists every item');
            await closeHelp(page);
            await stone(page, 1, { ItCode: STONE, Pcs: '3', Weight: '0.5', LbrRate: '40' });
            await becomes(page, async () => Number(await value(page, 'Stone LbrAmt 1')), 120);
            await stone(page, 1, { Pcs: '0' });
            await becomes(page, async () => Number(await value(page, 'Stone LbrAmt 1')), 20);
            assert.equal(Number(await value(page, 'Stone NetAmt 1')), 20);
            await newRow(page);
            await h.fillLine(page, 1, { ...LINE_A });
            await box(page, 'Gross line 2').focus();
            await becomes(page, () => value(page, 'Print Name'), ITEMS.gold.name, 'its own name');
            await box(page, 'Print Name').fill('RING TWO');
            assert.equal(await value(page, 'Stone ItCode 1'), '', 'row 2 has no stones');
            await box(page, 'Gross line 1').focus();
            await becomes(page, () => value(page, 'Print Name'), 'RING ONE');
            assert.equal(await value(page, 'Stone ItCode 1'), STONE);
            await box(page, 'Gross line 2').focus();
            await becomes(page, () => value(page, 'Print Name'), 'RING TWO');
            return {
              observation: `help of ${seen.blank} items twice; LbrAmt 3 x 40 = 120, then 0.5 x 40 = 20; the panels follow the row`,
              expected: { heads: ['ItemName', 'ItCode', 'Group'], labour: [120, 20] },
            };
          }),
        ),
    ),

    C(
      'proof.late-answer-for-a-stone-code',
      'T02',
      'read-only',
      'TR_SALE.cs:8243-8300: the desktop looks a stone code up before the cursor leaves it, so its name is always that of the row it was typed in. The web asks the server: an answer that comes after the operator went on fills that row, and neither moves the cursor nor touches the stones of another item row',
      async (ctx) =>
        withStone(ctx, async () => {
          const page = await open(ctx);
          const url = (u) =>
            u.pathname.endsWith('/lookup/items') && u.searchParams.get('q') === STONE;
          /** Types the code in stone row `row`, leaves it by a click on `to`, and only then lets the answer through. */
          const late = async (row, to) => {
            let release;
            const held = new Promise((done) => (release = done));
            let waiting = 0;
            await page.route(url, async (route) => {
              waiting += 1;
              await held;
              await route.continue();
            });
            await box(page, `Stone ItCode ${row}`).fill(STONE);
            await box(page, to).click();
            await becomes(page, () => focused(page), to);
            await becomes(page, async () => waiting > 0, true, 'the look-up is on its way');
            const answered = page.waitForResponse((r) => url(new URL(r.url())));
            release();
            await answered;
            await page.waitForTimeout(500);
            await page.unroute(url);
            return focused(page);
          };
          await h.fillLine(page, 0, LINE_A);
          await newRow(page);
          await h.fillLine(page, 1, { ...LINE_A });
          await box(page, 'Gross line 2').focus();
          await stone(page, 1, { ItCode: STONE, Pcs: '7' });
          await box(page, 'Gross line 1').focus();
          await becomes(page, () => value(page, 'Stone ItCode 1'), '', 'row 1 has no stones');

          // To the other item row: its stones stay its own.
          assert.equal(await late(1, 'Gross line 2'), 'Gross line 2', 'the cursor stays');
          assert.equal(await value(page, 'Stone Pcs 1'), '7');
          assert.equal(await value(page, 'Stone ItCode 2'), '', 'row 2 has its one stone');
          await box(page, 'Gross line 1').focus();
          await becomes(page, () => value(page, 'Stone ItName 1'), 'PROOF DIAMOND');
          const ofRowOne = [await value(page, 'Stone Pcs 1'), await value(page, 'Stone ItCode 2')];
          assert.notEqual(ofRowOne[0], '7', 'the stones of row 2 are not in row 1');
          assert.equal(ofRowOne[1], '');

          // Out of the stone grid in the same item row, and to the code of the next stone.
          const rate = 'Rate line 1';
          assert.equal(await late(2, rate), rate, 'the cursor stays in the item row');
          assert.equal(await value(page, 'Stone ItName 2'), 'PROOF DIAMOND');
          assert.equal(await late(3, 'Stone ItCode 1'), 'Stone ItCode 1', 'and in another code');
          assert.equal(await value(page, 'Stone ItName 3'), 'PROOF DIAMOND');
          return {
            observation:
              'three answers held back: each filled its own stone row, and the cursor stayed',
            expected: { name: 'PROOF DIAMOND', stonesOfRowTwo: 1 },
          };
        }),
    ),

    C(
      'late-answers.keys',
      'T03',
      'mutation',
      'U498. TR_SALE.cs:12300-12690, :17699-17768 look a tag, an item and a party up inside the key handler, so the keys typed meanwhile wait in the message queue. A bill by keys alone (party, a tag, an item with a stone, rate, making) is the same bill with every answer 60, 120 or 300 ms late, 2 s late, and in the reverse order',
      (ctx) =>
        withDayRate(ctx, () =>
          withStone(ctx, async () => {
            const { tag } = await seedApprovalTag(ctx, 'LAT');
            const held = await sameWithLateAnswers(ctx, {
              ...lateSale,
              parts: [
                { click: 'Party Code', text: PARTIES.local.code },
                { walk: { 'Tag line 1': tag }, until: 'Tag line 2' },
                {
                  walk: {
                    'Item line 2': ITEMS.gold.code,
                    'Pcs line 2': '2',
                    'Gross line 2': '10.25',
                    'Stone ItCode 1': STONE,
                    'Stone Pcs 1': '3',
                    'Stone Weight 1': '0.5',
                    'Stone LbrRate 1': '40',
                    'Rate line 2': '6123.45',
                    'Making/g line 2': '237.5',
                  },
                  until: 'Ght Amt line 2',
                },
              ],
            });
            return {
              observation: `saved each time alike: ${JSON.stringify(held.rows.SL_DATA)}`,
              expected: { same: held.delays },
              database: held.rows,
              downstream: { stock: held.rows.MAIN_STOCK, ledger: held.rows.AC_DATA },
            };
          }),
        ),
    ),

    C(
      'late-answers.mouse',
      'T03',
      'mutation',
      'U498. The same with the mouse: every box clicked, so the cursor leaves a code before its answer, goes to another item row and back, and types a rate and a making over what the answer would fill',
      (ctx) =>
        withDayRate(ctx, () =>
          withStone(ctx, async () => {
            const { tag } = await seedApprovalTag(ctx, 'LAM');
            const held = await sameWithLateAnswers(ctx, {
              ...lateSale,
              parts: [
                { click: 'Party Code', text: PARTIES.local.code, key: 'Tab' },
                { click: 'Item line 1', text: ITEMS.gold.code, key: 'Tab' },
                { click: 'Gross line 1', text: '10.25', key: 'Tab' },
                { click: 'Rate line 1', text: '6123.45', key: null },
                { click: 'Net Amt line 1' },
                { click: 'Item line 2', text: ITEMS.silver.code, key: null },
                { click: 'Gross line 2', text: '50.4', key: null },
                { click: 'Rate line 2', text: '85.5', key: null },
                { click: 'Gross line 1', key: null },
                { click: 'Stone ItCode 1', text: STONE, key: null },
                { click: 'Gross line 2', key: null },
                { click: 'Making/g line 1', text: '237.5', key: null },
                { click: 'Net Amt line 2' },
                { click: 'Tag line 3', text: tag, key: null },
                { click: 'Making/g line 2', text: '12', key: null },
              ],
            });
            return {
              observation: `saved each time alike: ${JSON.stringify(held.rows.SL_DATA)}`,
              expected: { same: held.delays },
              database: held.rows,
              downstream: { stock: held.rows.MAIN_STOCK, ledger: held.rows.AC_DATA },
            };
          }),
        ),
    ),

    C(
      'late-answers.lists-and-ticks',
      'T03',
      'mutation',
      'U498. The held keys do in a list and on a tick box what the browser does with them: LType of the rows by their letters (K, N), the tax by an arrow, Without Comm Bill by Space; the labour, the tax and the flag are saved alike at every delay (TR_SALE.cs:13089-13158, CHK_WHOUT_COMM)',
      async (ctx) => {
        const weights = (n) => ({ [`Item line ${n}`]: ITEMS.gold.code, [`Gross line ${n}`]: '10' });
        const held = await sameWithLateAnswers(ctx, {
          ...lateSale,
          parts: [
            { click: 'Party Code', text: PARTIES.local.code, key: 'Tab' },
            { click: 'Item line 1', text: ITEMS.gold.code },
            {
              walk: {
                'Gross line 1': '10',
                'Rate line 1': '6000',
                'Making/g line 1': '200',
                'LType line 1': 'K',
              },
              until: 'Tag line 2',
            },
            {
              walk: {
                ...weights(2),
                'Rate line 2': '6000',
                'Making/g line 2': '150',
                'LType line 2': 'N',
              },
              until: 'Ght Amt line 2',
            },
            { click: 'Item line 2', text: ITEMS.silver.code },
            { click: 'Memb Ac', key: 'Tab' },
            { keys: [' '], key: null },
            { click: 'Item line 1', text: ITEMS.silver.code },
            { click: 'Discount ₹', key: 'Tab' },
            { keys: ['ArrowDown'], key: null },
          ],
        });
        const lines = held.rows.SL_DETL.map((row) => JSON.parse(row));
        assert.deepEqual(lines.map((line) => line.LBR_TYPE).sort(), ['K', 'N']);
        const bill = JSON.parse(held.rows.SL_DATA[0]);
        assert.equal(bill.WHOUT_COMM_BILL, 'Y');
        assert.notEqual(bill.TAX_CODE, '10', `tax ${bill.TAX_CODE}`);
        return {
          observation: `LType ${lines.map((l) => `${l.LBR_TYPE} ${l.LBR_AMT}`).join(', ')}; tax ${bill.TAX_CODE}; Without Comm Bill Y, at every delay`,
          expected: { types: ['K', 'N'], same: held.delays },
          database: held.rows,
          downstream: { ledger: held.rows.AC_DATA },
        };
      },
    ),

    C(
      'late-answers.old-gold',
      'T03',
      'mutation',
      'U498. TR_SALE.cs:16929-16932 reads the fine rates of the day inside the Enter of the date, :7909-7917 works the touch of an OG row back with them: an amount typed before the rates of the new date have come takes that day, never the day before',
      async (ctx) => {
        const day = `${fiscalYearStart()}-04-12`;
        await exec(
          ctx,
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","GR_CODE","VCH_DATE","SR_NO","FINE_GL_RATE","FINE_SL_RATE")
           VALUES ($1,'01','01','',$2::date,1,62500,80000)`,
          day,
        );
        try {
          const held = await having(ctx, 'BOOK_DATA', book, { BOOK_TYPE: 'M' }, () =>
            sameWithLateAnswers(ctx, {
              ...lateSale,
              read: (ctx, no) => voucherRows(ctx, ['SL_DATA', 'SL_DETL', 'SL_PR_DETL'], BOOK, no),
              parts: [
                { click: 'Party Code', text: PARTIES.local.code, key: 'Tab' },
                { click: 'Item line 1', text: ITEMS.gold.code, key: 'Tab' },
                { click: 'Gross line 1', text: '10', key: null },
                { click: 'Rate line 1', text: '9000', key: null },
                { click: '+ Add exchange', key: null },
                { click: 'Exchange 1 ItCode', text: 'OG', key: 'Tab' },
                { click: 'Exchange 1 NetWt', text: '10', key: null },
                { click: 'Exchange 1 RTyp', text: 'N', key: null },
                { click: 'Date', text: shownDate(day) },
                { click: 'Exchange 1 NetAmt', text: '50000', key: 'Tab' },
              ],
            }),
          );
          const [og] = held.rows.SL_PR_DETL.map((row) => JSON.parse(row));
          // 62,500 / 10 = 6,250 a gram; 50,000 / 6,250 / 10 x 100 = 80.
          assert.equal(Number(og.ITM_TOUCH), 80);
          return {
            observation: `touch ${og.ITM_TOUCH} at every delay`,
            expected: { touch: 80, same: held.delays },
            database: held.rows,
            downstream: { old: og },
          };
        } finally {
          await exec(
            ctx,
            `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "GR_CODE"='' AND "VCH_DATE"=$2::date`,
            day,
          );
        }
      },
    ),

    C(
      'late-answers.end-of-the-wait',
      'T09',
      'read-only',
      'U498. The wait for a look-up is seen from 300 ms on and has an end: the answer, Esc, or 5 seconds without one. Keys are never lost without a word, the text put in by the queue can be undone, and a Save waits until the figures are there',
      async (ctx) => {
        const page = await open(ctx);
        const item = (url) =>
          url.pathname === '/api/lookup/items' && url.searchParams.get('q') === ITEMS.gold.code;
        const sign = page.getByTestId('wait-sign');
        let sent = 0;
        page.on('request', (r) => {
          if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/sales') sent += 1;
        });
        const type = (keys) => page.keyboard.type(keys, { delay: 30 });

        // No answer: said in words after 5 seconds; when it comes after all, the sign says that.
        const words = page.getByRole('alert').filter({ hasText: 'has not answered yet' });
        const first = await hold(page, item);
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await type('LOST');
        await words.waitFor({ timeout: 9000 });
        assert.equal(await value(page, 'Print Name'), '');
        await ctx.shot(page, 'sales-wait-no-answer');
        await first.stop();
        await page.getByRole('alert').filter({ hasText: 'The answer is here now' }).waitFor();
        await becomes(page, () => value(page, 'Print Name'), 'GOLD 22K ORNAMENT');
        await page.keyboard.press('Escape');
        assert.equal(await sign.count(), 0);
        await box(page, 'Item line 1').fill('');
        await box(page, 'Print Name').fill('');

        // "No bill has this number" is an answer, too: the date typed after it goes into the date (TR_SALE.cs:14681-14684).
        let held = await hold(page, (url) => url.pathname === '/api/sales/09876');
        await fillVoucherNo(page, '09876');
        await box(page, 'Voucher No').press('Enter');
        await type('0504');
        await page.keyboard.press('Enter');
        await held.stop();
        const typed = shownDate(`${fiscalYearStart()}-04-05`);
        await becomes(page, () => value(page, 'Date'), typed, 'the date typed after the number');

        // The keys wait for the answer, then go where the desktop would have them, and can be undone.
        held = await hold(page, item);
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await type('FOR A GIFT');
        await sign.waitFor();
        assert.match(await sign.innerText(), /^Reading/);
        await ctx.shot(page, 'sales-wait-sign');
        assert.equal(
          await value(page, 'Item line 1'),
          ITEMS.gold.code,
          'nothing went into the code',
        );
        await held.stop();
        await becomes(page, () => value(page, 'Print Name'), 'FOR A GIFT');
        assert.equal(await sign.count(), 0);
        await page.keyboard.press('ControlOrMeta+z');
        assert.notEqual(await value(page, 'Print Name'), 'FOR A GIFT', 'the browser undoes it');

        // A paste waits in its place among the keys: the code that is being read stays the code it was.
        await page.getByPlaceholder('reference').fill('PASTED ');
        await page.getByPlaceholder('reference').press('ControlOrMeta+a');
        await page.keyboard.press('ControlOrMeta+x');
        await box(page, 'Print Name').fill('');
        await box(page, 'Item line 1').fill('');
        held = await hold(page, item);
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await sign.waitFor();
        await page.keyboard.press('ControlOrMeta+v');
        await type('NAME');
        assert.equal(await value(page, 'Item line 1'), ITEMS.gold.code, 'the code being read');
        await held.stop();
        await becomes(page, () => value(page, 'Print Name'), 'PASTED NAME');

        // A key that does nothing in the box it comes to is not lost in silence, and the Save after it does not go.
        await box(page, 'Item line 1').fill('');
        held = await hold(page, item);
        await box(page, 'Memb Ac').focus();
        await page.keyboard.press('Tab');
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await sign.waitFor();
        await page.getByLabel('Without Comm Bill', { exact: true }).focus();
        await type('7');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await held.stop();
        await page.getByRole('alert').filter({ hasText: 'does nothing in this box' }).waitFor();
        await page.waitForTimeout(600);
        assert.equal(sent, 0, 'no bill without its keys');
        await page.keyboard.press('Escape');

        // Esc ends the wait: the keys after it are the operator's again.
        await box(page, 'Item line 1').fill('');
        held = await hold(page, item);
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await sign.waitFor();
        await page.keyboard.press('Escape');
        assert.equal(await sign.count(), 0);
        await box(page, 'Gross line 1').focus();
        await type('10.25');
        assert.equal(await value(page, 'Gross line 1'), '10.25');
        await held.stop();

        // No answer: said in words after 5 seconds, and Save stays shut until the figures are there.
        await box(page, 'Item line 1').fill('');
        held = await hold(page, item);
        await box(page, 'Item line 1').focus();
        await type(ITEMS.gold.code);
        await page.keyboard.press('Enter');
        await type('LOST');
        await words.waitFor({ timeout: 9000 });
        await box(page, 'Rate line 1').fill('6000');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await page.waitForTimeout(600);
        assert.equal(sent, 0, 'Save waits');
        assert.match(await sign.innerText(), /^Save waits/);
        await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/sales',
          ),
          held.stop(),
        ]);
        await page.waitForTimeout(500);
        assert.equal(sent, 1, 'and goes once');
        const [last] = await ctx.rows(
          `SELECT btrim("VCH_NO"::text) no FROM "SL_DATA" WHERE tenant_id=$1 AND ${book} ORDER BY row_id DESC LIMIT 1`,
        );
        const [line] = await ctx.rows(
          `SELECT "ITM_RATE"::float rate,"ITM_GWT"::float gross FROM "SL_DETL" WHERE tenant_id=$1 AND ${book} AND btrim("VCH_NO"::text)=$2`,
          last.no,
        );
        assert.deepEqual(line, { rate: 6000, gross: 10.25 });
        await remove(page, last.no.padStart(5, '0'));
        return {
          observation: `the held keys arrived once; no answer was said in words; the Save went once, with ${JSON.stringify(line)}`,
          expected: { rate: 6000, gross: 10.25, saves: 1 },
        };
      },
    ),

    C(
      'late-answers.key-after-the-last-held',
      'T03',
      'mutation',
      'U498, TR_SALE.cs:13104-13112. The Enter after the last held one comes before the screen has moved the cursor: it is the next box that gets it, not the box that is being left (one Enter was lost, and every box after it got the value of the one before)',
      async (ctx) => {
        const page = await open(ctx);
        const held = await hold(page, (url) => url.pathname === '/api/lookup/items');
        await box(page, 'Item line 1').focus();
        await page.keyboard.type(ITEMS.gold.code);
        // The next Enter, in the moment after the held Enter of Gross was played.
        await page.evaluate(() => {
          const next = (event) => {
            if (event.isTrusted || event.key !== 'Enter') return;
            if (event.target.getAttribute('aria-label') !== 'Gross line 1') return;
            window.removeEventListener('keyup', next, true);
            setTimeout(() =>
              document.activeElement.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
              ),
            );
          };
          window.addEventListener('keyup', next, true);
        });
        // Item, Print Name, Design, Size, HuId, Bag Wt and Pcs, then the weight.
        for (let i = 0; i < 7; i++) {
          await page.keyboard.press('Enter');
          await page.waitForTimeout(40);
        }
        await page.keyboard.type('10', { delay: 30 });
        await page.keyboard.press('Enter');
        await held.stop();
        const at = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
        await becomes(page, at, 'Net Wt line 1');
        assert.equal(await value(page, 'Gross line 1'), '10');
        return {
          observation: 'Enter in Gross, Enter in the stone row, the cursor in Net Wt',
          expected: 'Net Wt line 1',
          database: {},
          downstream: {},
        };
      },
    ),

    C(
      'late-answers.keys-without-a-pause',
      'T03',
      'mutation',
      'U498. Keys that follow the Enter of a code at once, as a scanner sends them, wait as well: five times the code, seven Enters and the weight without a pause, and each time the weight stands in GrWt',
      async (ctx) => {
        const went = [];
        for (let round = 0; round < 5; round++) {
          const page = await open(ctx);
          await box(page, 'Item line 1').focus();
          await page.keyboard.type(ITEMS.gold.code);
          for (let i = 0; i < 7; i++) await page.keyboard.press('Enter');
          await page.keyboard.type('10');
          await becomes(page, () => value(page, 'Print Name'), 'GOLD 22K ORNAMENT');
          await becomes(page, () => value(page, 'Gross line 1'), '10', `GrWt, round ${round + 1}`);
          went.push(await value(page, 'Gross line 1'));
          await page.close();
        }
        return {
          observation: `GrWt ${went.join(', ')}`,
          expected: '10 each time',
          database: {},
          downstream: {},
        };
      },
    ),

    C(
      'late-answers.number-not-read',
      'T09',
      'mutation',
      'U498, TR_SALE.cs:14197-14208. A bill saved past this screen took the number in the box, and the book is not read again in time: the Save does not wait for it, and the saved note and the print carry the number the server gave',
      async (ctx) => {
        const [mine, other] = [await open(ctx), await open(ctx)];
        for (const page of [mine, other]) await h.fillLine(page, 0, LINE_A);
        const shown = await value(mine, 'Voucher No');
        const taken = await saved(other);
        assert.equal(taken, shown, 'the other bill took the number this screen shows');
        const held = await hold(mine, (url) => url.pathname === '/api/vouchers/neighbour');
        const response = await h.save(mine, 'Save', { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const { vchNo } = await response.json();
        assert.equal(Number(vchNo), Number(shown) + 1);
        const note = await mine.getByTestId('sales-saved').innerText();
        assert.match(note, new RegExp(`Voucher #${Number(vchNo)}\\b`));
        const print = await printedFromMenu(mine);
        assert.equal(Number(new URL(print.url).pathname.split('/')[3]), Number(vchNo), print.url);
        await held.stop();
        const nos = [vchNo, taken].map((no) => String(no).padStart(5, '0'));
        await mine.reload();
        for (const no of nos) await remove(mine, no);
        return {
          observation: `the box showed ${shown}, taken meanwhile; saved, noted and printed as ${vchNo}`,
          expected: { saved: Number(shown) + 1 },
          database: { saved: nos },
          downstream: { printed: print.url },
        };
      },
    ),

    C(
      'proof.number-date-and-day',
      'T01',
      'read-only',
      'SAL-406: TR_SALE.cs:14681-14684 Enter on a number no bill has is a new bill with the cursor in the date, without a message; SAL-417, :16924-16929 and DC_Main.cs:1549-1683: the date is completed in the open year and an impossible one refused; SAL-420, :14088-14089: the day as "dddd"',
      async (ctx) => {
        const page = await open(ctx, '');
        const day = page.getByTestId('sales-day');
        await becomes(page, () => day.innerText(), weekday(businessToday()));
        assert.match(await page.getByTestId('sales-time').innerText(), /^\d\d:\d\d:\d\d$/);
        const next = await value(page, 'Voucher No');
        await fillVoucherNo(page, '09876');
        await box(page, 'Voucher No').press('Enter');
        await becomes(page, () => focused(page), 'Date', 'the cursor in the date');
        assert.equal(await page.getByTestId('sales-loaded').count(), 0);
        assert.equal(await page.getByText(/not found/i).count(), 0, 'no message');
        await becomes(
          page,
          () => value(page, 'Voucher No'),
          next,
          'the number the server will give',
        );
        // 5 April, day and month only: the year is the open one's.
        await box(page, 'Date').fill('0504');
        await box(page, 'Date').press('Enter');
        const typed = `${fiscalYearStart()}-04-05`;
        await becomes(page, () => value(page, 'Date'), shownDate(typed), 'the whole date');
        await becomes(page, () => day.innerText(), weekday(typed));
        await box(page, 'Date').fill('0513');
        await box(page, 'Date').press('Enter');
        const refusal = page.getByRole('alertdialog', { name: 'Month Not Valid...' });
        await refusal.waitFor();
        await refusal.getByRole('button', { name: 'OK' }).click();
        assert.equal(await focused(page), 'Date', 'the date keeps the cursor');
        return {
          observation: `09876 is a new bill under ${next}; 0504 became ${shownDate(typed)} (${weekday(typed)}); month 13 refused`,
          expected: { date: shownDate(typed), day: weekday(typed) },
        };
      },
    ),

    C(
      'proof.party-and-employee',
      'T02',
      'mutation',
      'SAL-428: TR_SALE.cs:17535-17556 a party brings its name, city, mobile and Cr Days, which the bill keeps; its address lines stay as typed; SAL-444, :17648-17689: Enter on a wrong or blank employee lists EmpName and Emp by name, the pick fills code and name and keeps the cursor; SAL-459, :20717-20777: the arrows select the text of the box they come to',
      async (ctx) => {
        const facts = {
          ...{ AC_ADD1: '12 PROOF STREET', AC_ADD2: 'NEAR LAKE', AC_ADD3: 'EAST' },
          ...{ AC_CITY: 'PROOFPUR', AC_MOBILE: '9000000001', AC_CR_DAYS: 21 },
        };
        const wipe = () =>
          exec(ctx, `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE" IN ('E81','E82')`);
        await wipe();
        for (const [code, name] of [
          ['E81', 'PROOF SELLER'],
          ['E82', 'PROOF ALPHA'],
        ])
          await exec(
            ctx,
            `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,$3)`,
            code,
            name,
          );
        try {
          return await having(ctx, 'AC_MAST', party(PARTIES.local.code), facts, async () => {
            const page = await open(ctx);
            await becomes(
              page,
              () => h.field(page, 'Customer Name').inputValue(),
              PARTIES.local.name,
            );
            await becomes(page, () => h.field(page, 'CrDay').inputValue(), '21');
            await h.fillLine(page, 0, LINE_A);
            const employee = box(page, 'Employee').first();
            for (const typed of ['', 'ZZ9']) {
              await employee.fill(typed);
              await employee.press('Enter');
              const help = await readHelp(page);
              assert.deepEqual(help.heads, ['EmpName', 'Emp']);
              assert.deepEqual(
                help.codes.filter((c) => ['E81', 'E82'].includes(c)),
                ['E82', 'E81'],
                'ORDER BY EMP_NAME',
              );
              if (!typed) await closeHelp(page);
            }
            await page.keyboard.type('PROOF SELLER');
            await page.keyboard.press('Enter');
            await page.locator(HELP).waitFor({ state: 'detached' });
            await becomes(page, () => employee.inputValue(), 'E81');
            await becomes(
              page,
              () => page.getByTestId('employee-name').innerText(),
              'PROOF SELLER',
            );
            assert.equal(await focused(page), 'Employee');
            await ctx.shot(page, 'sales-employee');
            await h.field(page, 'Cash ₹').fill('1000');
            await h.field(page, 'Cash Paid').fill('250');
            await h.field(page, 'Cash ₹').focus();
            await page.keyboard.press('ArrowDown');
            const down = [await focused(page), await selected(page)];
            await page.keyboard.press('ArrowUp');
            const up = [await focused(page), await selected(page)];
            assert.deepEqual(
              [down, up],
              [
                ['Cash Paid', '250'],
                ['Cash ₹', '1000'],
              ],
            );
            await h.field(page, 'Cash Paid').fill('');
            await h.field(page, 'Cash ₹').fill('');
            const vchNo = await saved(page);
            const [bill] = await ctx.rows(
              `SELECT "AC_NAME","ADD1" "AC_ADD1","ADD2" "AC_ADD2","ADD3" "AC_ADD3","CITY" "AC_CITY","MOBILE" "AC_MOBILE","CR_DAYS"::int days,btrim("EMP_CODE") emp
                 FROM "SL_DATA" WHERE tenant_id=$1 AND ${book} AND "VCH_NO"=$2`,
              vchNo,
            );
            const { AC_CR_DAYS: days, AC_CITY, AC_MOBILE } = facts;
            const address = { AC_ADD1: '', AC_ADD2: '', AC_ADD3: '', AC_CITY, AC_MOBILE };
            assert.deepEqual(bill, { AC_NAME: PARTIES.local.name, ...address, days, emp: 'E81' });
            await remove(page, vchNo);
            return {
              observation: `bill keeps ${JSON.stringify(bill)}; arrows ${JSON.stringify([down, up])}`,
              expected: { ...address, days, emp: 'E81' },
              database: { bill },
              downstream: { help: ['EmpName', 'Emp'] },
            };
          });
        } finally {
          await wipe();
        }
      },
    ),

    C(
      'proof.report-opens-in-its-book',
      'T17',
      'read-only',
      'SAL-661, SAL-662: TR_SALE.cs:13711-13740, :13829-13836, :14679 a bill opened from a report row comes up in its own book whatever book the user has, and the cursor is in the date',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        const vchNo = await saved(page);
        // With the Lite Estimate book in use the form has two books and picks none by itself.
        await having(ctx, 'BOOK_DATA', `"CO_BOOK"='032'`, { CUR_USE: 'Y' }, async () => {
          await page.goto('/reports/sales-report');
          await page.waitForLoadState('networkidle');
          await page.goto(`/txn/sales?coBook=${BOOK}&vchNo=${vchNo}`);
          await page.getByTestId('sales-loaded').filter({ hasText: vchNo }).waitFor();
          const chosen = page.getByRole('combobox', { name: 'Configured book', exact: true });
          assert((await chosen.locator('option').count()) > 1, 'more than one book');
          assert.equal(await chosen.inputValue(), BOOK);
          await becomes(page, () => focused(page), 'Date');
          assert.equal(await value(page, 'Net Amt line 1'), '63609');
        });
        await h.openSales(page);
        await remove(page, vchNo);
        return {
          observation: `${vchNo} opened in ${BOOK}, cursor in Date`,
          expected: { book: BOOK, focus: 'Date', net: 63609 },
        };
      },
    ),

    C(
      'proof.refusals-one-by-one',
      'T07',
      'refusal',
      'SAL-552: TR_SALE.cs:14811-14963 with every fault at once the refusals come one by one: cash limit, item code, employee, cheque account, card account, date outside the year, party',
      async (ctx) =>
        having(ctx, 'CO_SET', '', { CASH_LIMIT: 1000000, EMP_CODE_MANDATORY: 'Y' }, async () => {
          const before = await h.counts(ctx);
          const page = await open(ctx, '');
          dialogs(page);
          const message = async () => {
            const response = await h.save(page);
            assert.equal(response.status(), 400, await response.text());
            const text = (await response.json()).message;
            await page.waitForFunction(
              () => !document.querySelector('button[data-mnemonic="save"]')?.disabled,
            );
            return text;
          };
          await partyBox(page).fill('');
          await box(page, 'Date').fill(`05/04/${fiscalYearStart() - 1}`);
          await h.fillLine(page, 0, { item: '', pcs: '1', gross: '10', net: '10', rate: '6000' });
          await box(page, 'Employee').first().fill('');
          await box(page, 'Employee').first().press('Escape');
          await h.field(page, 'Cash ₹').fill('1500000');
          await h.field(page, 'Cheque ₹').fill('10');
          await h.field(page, 'Card ₹').fill('10');
          const said = [];
          const fault = async (pattern, repair) => {
            const text = await message();
            assert.match(text, pattern);
            said.push(text.split('\r\n')[0].trim());
            await repair();
          };
          await fault(/^Cash Recieved Limit Amount = 1000000/, () =>
            h.field(page, 'Cash ₹').fill(''),
          );
          await fault(/^Please Select Item Code In Row 1 and Try/, async () => {
            await h.cell(page, 0, 0).fill(ITEMS.gold.code);
            await h.cell(page, 0, 0).press('Escape');
          });
          await fault(/^Please Select Employee Code and Try/, async () => {
            await box(page, 'Employee').first().fill('001');
            await box(page, 'Employee').first().press('Escape');
          });
          await fault(/^Please Select Bank Account And Try Because Chq/, () =>
            h.field(page, 'Cheque ₹').fill(''),
          );
          await fault(/^Please Select Card Bank Account And Try/, () =>
            h.field(page, 'Card ₹').fill(''),
          );
          await fault(/^You Cant Save Entry Because Voucher Date Not In Current Year/, () =>
            box(page, 'Date').fill(shownDate(`${fiscalYearStart()}-04-05`)),
          );
          await fault(/^Please Insert Party and try/, () => h.pickParty(page, PARTIES.local.code));
          assert.deepEqual(await h.counts(ctx), before, 'nothing was written');
          await ctx.shot(page, 'sales-refusals');
          const vchNo = await saved(page);
          await remove(page, vchNo);
          return {
            observation: said.join(' | '),
            expected: { refusals: 7, then: 'saved' },
            database: { before },
          };
        }),
    ),
  ];
}
