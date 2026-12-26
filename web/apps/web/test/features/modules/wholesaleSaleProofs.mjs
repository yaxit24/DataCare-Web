import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { pick, value } from '../fixtures/pickers.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * Rows of docs/parity/functions/wh-sales.md that had no case of their own (TR_WH_SALE), at 1366x768. Each expected figure
 * is worked out from the cited desktop lines. `h` carries the screen helpers of wholesaleSale.mjs.
 */
export function wholesaleProofCases(h) {
  const { C, seedTag, save, voucherOf, load, legs, day } = h;
  const HELP = '[role="dialog"][data-lookup-open]';
  const box = (page, name) => page.getByLabel(name, { exact: true });
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const becomes = async (page, read, want, what) => {
    let got = await read();
    for (let i = 0; i < 80 && got !== want; i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    assert.equal(got, want, what);
  };
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  const focusIs = (page, name) => becomes(page, () => focused(page), name, `cursor on ${name}`);
  const open = async (ctx, party = '') => {
    const { page } = await h.open(ctx);
    await page.setViewportSize({ width: 1366, height: 768 });
    if (party) await pick(page, 'Party', party);
    return page;
  };
  const readHelp = async (page) => {
    const help = page.locator(HELP);
    await help.waitFor();
    await help.locator('tbody tr[data-row]').first().waitFor();
    const heads = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
    const codes = await help
      .locator('tbody tr[data-row]')
      .evaluateAll((trs) => trs.map((tr) => tr.children[1].textContent.trim()));
    return { heads, codes };
  };
  const closeHelp = async (page) => {
    await page.keyboard.press('Escape');
    await page.locator(HELP).waitFor({ state: 'detached' });
  };
  const saved = async (page) => {
    const response = await save(page);
    assert.ok([200, 201].includes(response.status()), await response.text());
    return voucherOf(response);
  };
  const row = async (ctx, table, columns, vchNo) =>
    (
      await ctx.rows(
        `SELECT ${columns} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      )
    )[0];
  /** Items of this case only: [code, name, type, columns]. */
  const withItems = async (ctx, items, run) => {
    for (const [code, name, type, extra = {}] of items) {
      const names = Object.keys(extra);
      await exec(
        ctx,
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE"${names.map((n) => `,"${n}"`).join('')})
         VALUES ($1,'01',$2,$3,$4,$5${names.map((_, i) => `,$${i + 6}`).join('')})`,
        ...[code, name, type, ITEMS.gold.group, ...Object.values(extra)],
      );
    }
    try {
      return await run();
    } finally {
      for (const [code] of items)
        await exec(ctx, `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`, code);
    }
  };
  const clearTouch = (ctx) =>
    exec(ctx, `DELETE FROM "TOUCH_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, PARTIES.local.code);

  return [
    C(
      'proof.item-type-and-employee-help',
      'T01',
      'read-only',
      'WHS-013: TR_WH_SALE.cs:11846-11869 Item Type lists Gold and Silver; WHS-033, :14709-14742: Enter on a blank or unknown employee lists EmpName and Emp by name, the pick fills code and name and keeps the cursor',
      async (ctx) => {
        const page = await open(ctx);
        const types = await box(page, 'Item Type').locator('option').allInnerTexts();
        assert.deepEqual(types, ['Gold', 'Silver']);
        await exec(
          ctx,
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E91','WHS ZED'),($1,'01','E92','WHS ALPHA')`,
        );
        try {
          const employee = box(page, 'Employee');
          for (const typed of ['', 'ZZ9']) {
            await employee.fill(typed);
            await employee.press('Enter');
            const help = await readHelp(page);
            assert.deepEqual(help.heads, ['EmpName', 'Emp']);
            const own = help.codes.filter((code) => ['E91', 'E92'].includes(code));
            assert.deepEqual(own, ['E92', 'E91'], 'ORDER BY EMP_NAME');
            if (!typed) await closeHelp(page);
          }
          await page.keyboard.type('WHS ZED');
          await page.keyboard.press('Enter');
          await page.locator(HELP).waitFor({ state: 'detached' });
          await value(page, 'Employee', 'E91');
          const name = () => page.getByTestId('employee-name').innerText();
          await becomes(page, name, 'WHS ZED');
          await focusIs(page, 'Employee');
        } finally {
          await exec(
            ctx,
            `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE" IN ('E91','E92')`,
          );
        }
        return {
          observation: `Item Type ${types.join(', ')}; employee help on '' and 'ZZ9', E91 picked`,
          expected: { types: ['Gold', 'Silver'], heads: ['EmpName', 'Emp'] },
        };
      },
    ),

    C(
      'proof.item-help-both-grids',
      'T02',
      'read-only',
      'WHS-075, WHS-161: TR_WH_SALE.cs:11058-11087, :6491-6540 a blank or unknown ItCode opens ItemName, ItCode, Group; the issue list leaves out items kept from bulk sale (BULK_SALE N), the receive list has them; the pick fills code and name and keeps the cursor',
      async (ctx) =>
        withItems(ctx, [['WHNB', 'WHS TAG ONLY', 'G', { BULK_SALE: 'N' }]], async () => {
          const page = await open(ctx);
          const seen = {};
          for (const side of ['Issue', 'Receive']) {
            const cell = box(page, `ItCode ${side} line 1`);
            for (const typed of ['', 'ZZZZ9']) {
              await cell.fill(typed);
              await cell.press('Enter');
              const help = await readHelp(page);
              assert.deepEqual(help.heads, ['ItemName', 'ItCode', 'Group']);
              assert(help.codes.includes(ITEMS.gold.code));
              assert.equal(help.codes.includes(ITEMS.silver.code), false, 'gold voucher');
              assert.equal(help.codes.includes('WHNB'), side === 'Receive', `${side} BULK_SALE N`);
              seen[`${side} ${typed || 'blank'}`] = help.codes.length;
              if (!typed) await closeHelp(page);
            }
            await ctx.shot(page, `whs-item-help-${side}`);
            await page.keyboard.type(ITEMS.gold.name);
            await page.keyboard.press('Enter');
            await page.locator(HELP).waitFor({ state: 'detached' });
            await value(page, `ItCode ${side} line 1`, ITEMS.gold.code);
            await focusIs(page, `ItCode ${side} line 1`);
            await value(page, `ItName ${side} line 1`, ITEMS.gold.name);
          }
          return {
            observation: JSON.stringify(seen),
            expected: { heads: ['ItemName', 'ItCode', 'Group'], bulkSaleN: 'receive only' },
          };
        }),
    ),

    C(
      'proof.issue-cells',
      'T02',
      'mutation',
      'WHS-057, 083, 085, 086, 087, 088, 091, 109, 115, 134: TR_WH_SALE.cs:7979-8111 Sr, ItName, Design, Color, Size, HuId, BagTot, SlvrFine and Lbr% are kept and come back; :8455-8600 their lengths; :9175 NetWt = GrWt - (OthWt + BagTot) = 10 - (0.5 + 0.25) = 9.25',
      async (ctx) => {
        const page = await open(ctx, PARTIES.local.code);
        await box(page, 'Date').fill(day);
        const heads = async (side) =>
          (
            await page
              .getByRole('table', { name: `${side} lines` })
              .getByRole('columnheader')
              .allTextContents()
          ).map((text) => text.trim());
        // Every column with a width, in the desktop's order: this company's setup hides none (:7987-8182, :6138-6253).
        assert.deepEqual(await heads('Issue'), [
          ...['Sr', 'TagNo', 'ItCode', 'ItName', 'Counter', 'Design', 'Color', 'Size', 'HuId'],
          ...['BagWt', 'Pcs', 'BagTot', 'PsWt', 'GrWt', 'OthWt', 'NetWt', 'Ght%', 'GhtWt', 'Touch'],
          ...['West%', 'FixWst%', 'LTouch', 'LessWt', 'HmFine', 'Fine', 'SlvrFine', 'ConRate'],
          ...['Con%', 'ItRate', 'ItAmt', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'ORate'],
          ...['OFine', 'Mrp', 'NetAmt', 'Detail'],
        ]);
        assert.deepEqual(await heads('Receive'), [
          ...['Sr', 'ItCode', 'ItName', 'Counter', 'Design', 'BagWt', 'Pcs', 'PsWt', 'GrWt'],
          ...['OthWt', 'NetWt', 'GhtWt', 'Touch', 'West%', 'LTouch', 'Fine', 'SlvFine', 'ConRate'],
          ...['Con%', 'Rate', 'ItAmt', 'Lbr%', 'Ltype', 'LRate', 'LAmt', 'OthAmt', 'ORate'],
          ...['OFine', 'Mrp', 'NetAmt'],
        ]);
        await ctx.shot(page, 'whs-main-columns');
        const cell = (name) => box(page, `${name} Issue line 1`);
        const lengths = {};
        for (const name of ['TagNo', 'ItCode', 'ItName', 'Design', 'Color', 'Size', 'HuId', 'Pcs'])
          lengths[name] = await cell(name).evaluate((el) => el.maxLength);
        for (const name of ['GrWt', 'Touch', 'LbrRate', 'SlvrFine'])
          lengths[name] = await cell(name).evaluate((el) => el.maxLength);
        assert.deepEqual(lengths, {
          ...{ TagNo: 15, ItCode: 5, ItName: 150, Design: 20, Color: 15, Size: 20, HuId: 10 },
          ...{ Pcs: 8, GrWt: 10, Touch: 10, LbrRate: 10, SlvrFine: 10 },
        });
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await value(page, 'ItName Issue line 1', ITEMS.gold.name);
        const typed = {
          ...{ BagTot: '0.25', GrWt: '10', OthWt: '0.5', Touch: '92', ItRate: '6000' },
          ...{ ItName: 'BANGLE FOR SHOW', Design: 'D-77', Color: 'ROSE', Size: '2.6' },
          ...{ HuId: 'AB12CD', SlvrFine: '1.25', 'Lbr%': '3.5' },
        };
        for (const [name, text] of Object.entries(typed)) await cell(name).fill(text);
        await value(page, 'NetWt Issue line 1', '9.25');
        const grid = page.getByRole('table', { name: 'Issue lines' });
        assert.equal(await grid.locator('tbody tr').first().locator('td').first().innerText(), '1');
        await ctx.shot(page, 'whs-issue-cells');
        const vchNo = await saved(page);
        const line = await row(
          ctx,
          'RATE_CUT_ISU',
          `"SR_NO"::int sr,"ITM_REMARK" name,"DESIGN_NO" design,"ITM_COLOR" color,"ITM_SIZE" size,"HM_ID" huid,"ITM_NWT"::float8 net,
           "SILVER_FINE"::float8 silver,"LBR_PRC"::float8 lbr`,
          vchNo,
        );
        const want = {
          ...{ sr: 1, name: 'BANGLE FOR SHOW', design: 'D-77', color: 'ROSE', size: '2.6' },
          ...{ huid: 'AB12CD', net: 9.25, silver: 1.25, lbr: 3.5 },
        };
        assert.deepEqual(line, want);
        await load(page, vchNo);
        for (const name of ['ItName', 'Design', 'Color', 'Size', 'HuId'])
          await value(page, `${name} Issue line 1`, typed[name]);
        assert.equal(Number(await cell('SlvrFine').inputValue()), 1.25);
        assert.equal(Number(await cell('Lbr%').inputValue()), 3.5);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(line)}, the same on reopen`,
          expected: want,
          database: { line },
          downstream: { ledger: await legs(ctx, vchNo) },
        };
      },
    ),

    C(
      'proof.tagged-row-item-locked',
      'T02',
      'read-only',
      'WHS-078: TR_WH_SALE.cs:8455-8466 ItCode is read only while the row has a TagNo and an item',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        const item = box(page, 'ItCode Issue line 1');
        assert.equal(await item.evaluate((el) => el.readOnly), false);
        await pick(page, 'TagNo Issue line 1', t.tag);
        await value(page, 'ItCode Issue line 1', ITEMS.gold.code);
        assert.equal(await item.evaluate((el) => el.readOnly), true);
        await item.focus();
        await page.keyboard.type('ABC');
        assert.equal(await item.inputValue(), ITEMS.gold.code);
        return {
          observation: `${t.tag}: ItCode ${ITEMS.gold.code} read only`,
          expected: { readOnly: true },
        };
      },
    ),

    C(
      'proof.rate-per-of-the-item',
      'T03',
      'mutation',
      'WHS-114: TR_WH_SALE.cs:11099 the row takes the item RATE_TYPE; :9648-9680 ItAmt = Fine x rate, / 10 for 1, / 1000 for K, Pcs x rate for P: 9.2 x 6,500,000 / 1000 = 59,800; 9.2 x 65,000 / 10 = 59,800; 2 x 700 = 1,400',
      async (ctx) =>
        withItems(
          ctx,
          [
            ['WHKG', 'WHS PER KILO', 'G', { RATE_TYPE: 'K' }],
            ['WHTN', 'WHS PER TEN', 'G', { RATE_TYPE: '1' }],
            ['WHPC', 'WHS PER PIECE', 'G', { RATE_TYPE: 'P' }],
          ],
          async () => {
            const page = await open(ctx, PARTIES.local.code);
            await box(page, 'Date').fill(day);
            const rows = [
              ['WHKG', '6500000', 59800],
              ['WHTN', '65000', 59800],
              ['WHPC', '700', 1400],
            ];
            for (const [i, [code, rate, amount]] of rows.entries()) {
              const cell = (name) => box(page, `${name} Issue line ${i + 1}`);
              await pick(page, `ItCode Issue line ${i + 1}`, code);
              await cell('Pcs').fill('2');
              await cell('GrWt').fill('10');
              await cell('Touch').fill('92');
              await cell('ItRate').fill(rate);
              await value(page, `ItAmt Issue line ${i + 1}`, amount.toFixed(2));
            }
            // The desktop has no column for the unit: it goes with the row.
            assert.equal(await page.getByLabel(/^Rate per/).count(), 0);
            const vchNo = await saved(page);
            const read = () =>
              ctx.rows(
                `SELECT btrim("RATE_TYPE") per,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt FROM "RATE_CUT_ISU"
                  WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
                vchNo,
              );
            const want = [
              { per: 'K', rate: 6500000, amt: 59800 },
              { per: '1', rate: 65000, amt: 59800 },
              { per: 'P', rate: 700, amt: 1400 },
            ];
            assert.deepEqual(await read(), want);
            // Opened and saved again, the row still has its unit.
            await load(page, vchNo);
            await box(page, 'Vch Desc').fill('AGAIN');
            await saved(page);
            const lines = await read();
            assert.deepEqual(lines, want);
            return {
              observation: `voucher ${vchNo}: ${JSON.stringify(lines)}, the same after an edit`,
              expected: want,
              database: { lines },
              downstream: { ledger: await legs(ctx, vchNo) },
            };
          },
        ),
    ),

    C(
      'proof.row-keys-and-delete',
      'T17',
      'read-only',
      'WHS-135: TR_WH_SALE.cs:10365-10461 the arrows go to the row above and below and, at the ends of the text, to the cells beside; WHS-136, :11301-11354: Enter on the last cell of the last row opens a row with the cursor in its TagNo; WHS-133, :10240-10256: the only row deleted with Ctrl+D is blank, its West% too',
      async (ctx) => {
        const page = await open(ctx);
        await box(page, 'West %').fill('4');
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await box(page, 'GrWt Issue line 1').fill('10');
        await box(page, 'West% Issue line 1').fill('4');
        await box(page, 'GrWt Issue line 1').focus();
        const walked = [];
        for (const key of ['ArrowDown', 'ArrowUp']) {
          await page.keyboard.press(key);
          walked.push(await focused(page));
        }
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowRight');
        walked.push(await focused(page));
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowLeft');
        walked.push(await focused(page));
        assert.deepEqual(walked, [
          ...['GrWt Issue line 2', 'GrWt Issue line 1'],
          ...['OthWt Issue line 1', 'GrWt Issue line 1'],
        ]);
        const rows = page.getByRole('table', { name: 'Issue lines' }).locator('tbody tr');
        const before = await rows.count();
        await box(page, `Mrp Issue line ${before}`).press('Enter'); // column 41 (:11301)
        await focusIs(page, `TagNo Issue line ${before + 1}`);
        assert.equal(await rows.count(), before + 1);
        await box(page, 'GrWt Issue line 1').press('Control+d');
        await value(page, 'ItCode Issue line 1', '');
        const left = await rows
          .first()
          .locator('input')
          .evaluateAll((inputs) => inputs.map((el) => el.value).filter((text) => Number(text)));
        assert.deepEqual(left, [], 'the row is blank, West% too');
        return {
          observation: `${walked.join(' > ')}; Enter opened row ${before + 1}; Ctrl+D left a blank row`,
          expected: { arrows: 4, opened: 'TagNo of the next row', blank: true },
        };
      },
    ),

    C(
      'proof.detail-item-defaults',
      'T05',
      'mutation',
      "WHS-148 to 151, 153: TR_WH_SALE.cs:7429-7458 an item picked in the detail shows its name; an empty Rate takes the party's AC_RATE, else the item's OTH_RATE; an empty Con% the item's CON_PRC; :7169-7171 DmSfNo is typed and kept",
      async (ctx) => {
        const items = [
          ['WHD1', 'WHS STONE ONE', 'D', { OTH_RATE: 500, CON_PRC: 2 }],
          ['WHD2', 'WHS STONE TWO', 'D', { OTH_RATE: 800, CON_PRC: 1.5 }],
        ];
        await clearTouch(ctx);
        await exec(
          ctx,
          `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_RATE") VALUES ($1,'01','01',$2,'WHD1',650)`,
          PARTIES.local.code,
        );
        try {
          return await withItems(ctx, items, async () => {
            const page = await open(ctx, PARTIES.local.code);
            await box(page, 'Date').fill(day);
            await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
            await box(page, 'GrWt Issue line 1').fill('10');
            await box(page, 'Touch Issue line 1').fill('92');
            await Promise.all([
              page.waitForResponse((r) => r.url().includes('entry-helps?acCode=')),
              box(page, 'GrWt Issue line 1').press('Enter'),
            ]);
            await focusIs(page, 'ItCode detail 1');
            await pick(page, 'ItCode detail 1', 'WHD1');
            const name = (i) => page.getByTestId(`detail-item-name-${i}`).innerText();
            await becomes(page, () => name(0), 'WHS STONE ONE');
            await value(page, 'Rate detail 1', '650.00');
            await value(page, 'Con% detail 1', '2.00');
            await box(page, 'Weight detail 1').fill('0.5');
            await box(page, 'DmSfNo detail 1').fill('SF-901');
            await box(page, 'NetAmt detail 1').press('Enter');
            await focusIs(page, 'ItCode detail 2');
            await pick(page, 'ItCode detail 2', 'WHD2');
            await becomes(page, () => name(1), 'WHS STONE TWO');
            await value(page, 'Rate detail 2', '800.00');
            await value(page, 'Con% detail 2', '1.50');
            await box(page, 'Weight detail 2').fill('0.25');
            await box(page, 'NetAmt detail 2').press('Enter');
            await ctx.shot(page, 'whs-detail-defaults');
            await focusIs(page, 'ItCode detail 3');
            await page.keyboard.press('Escape');
            const vchNo = await saved(page);
            const stones = await ctx.rows(
              `SELECT btrim("IT_CODE") it,"IT_RATE"::float8 rate,"IT_CON_PRC"::float8 con,coalesce("DM_SFNO",'') sf FROM "SL_IDTL"
                WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
              vchNo,
            );
            const want = [
              { it: 'WHD1', rate: 650, con: 2, sf: 'SF-901' },
              { it: 'WHD2', rate: 800, con: 1.5, sf: '' },
            ];
            assert.deepEqual(stones, want);
            await load(page, vchNo);
            await page
              .getByRole('button', { name: 'Item detail Issue line 1', exact: true })
              .click();
            await value(page, 'DmSfNo detail 1', 'SF-901');
            await becomes(page, () => name(0), 'WHS STONE ONE', 'the name on reopen');
            return {
              observation: `voucher ${vchNo}: ${JSON.stringify(stones)}, the same on reopen`,
              expected: { stones: want },
              database: { stones },
              downstream: { ledger: await legs(ctx, vchNo) },
            };
          });
        } finally {
          await clearTouch(ctx);
        }
      },
    ),

    C(
      'proof.receive-cells',
      'T02',
      'mutation',
      'WHS-161, 162, 164, 167, 174, 181: TR_WH_SALE.cs:6133-6253 Sr, ItName, Design, PsWt, SlvFine and Mrp of the receive grid are kept and come back; :6854-6856 GrWt = Pcs x PsWt = 4 x 2.5 = 10; Mrp prices nothing here (:6851-7055): 9.2 x 6,000 = 55,200',
      async (ctx) => {
        const page = await open(ctx, PARTIES.local.code);
        await box(page, 'Date').fill(day);
        const cell = (name) => box(page, `${name} Receive line 1`);
        await pick(page, 'ItCode Receive line 1', ITEMS.gold.code);
        await value(page, 'ItName Receive line 1', ITEMS.gold.name);
        const typed = {
          ...{ Pcs: '4', PsWt: '2.5', Touch: '92', Rate: '6000', ItName: 'OLD CHAIN' },
          ...{ Design: 'R-5', SlvFine: '0.75', Mrp: '999' },
        };
        for (const [name, text] of Object.entries(typed)) await cell(name).fill(text);
        await becomes(page, async () => Number(await cell('GrWt').inputValue()), 10);
        await value(page, 'ItAmt Receive line 1', '55200.00');
        const grid = page.getByRole('table', { name: 'Receive lines' });
        assert.equal(await grid.locator('tbody tr').first().locator('td').first().innerText(), '1');
        const vchNo = await saved(page);
        const line = await row(
          ctx,
          'RATE_CUT_REC',
          `"SR_NO"::int sr,"ITM_REMARK" name,"DESIGN_NO" design,"ITM_PCS"::float8 pcs,"ITM_GWT"::float8 gross,"SILVER_FINE"::float8 silver,
           "ITM_MRP"::float8 mrp,"ITM_AMT"::float8 amt`,
          vchNo,
        );
        const want = {
          ...{ sr: 1, name: 'OLD CHAIN', design: 'R-5', pcs: 4, gross: 10 },
          ...{ silver: 0.75, mrp: 999, amt: 55200 },
        };
        assert.deepEqual(line, want);
        await load(page, vchNo);
        await value(page, 'ItName Receive line 1', 'OLD CHAIN');
        await value(page, 'Design Receive line 1', 'R-5');
        assert.equal(Number(await cell('SlvFine').inputValue()), 0.75);
        assert.equal(Number(await cell('Mrp').inputValue()), 999);
        await value(page, 'ItAmt Receive line 1', '55200.00');
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(line)}, the same on reopen`,
          expected: want,
          database: { line },
          downstream: { ledger: await legs(ctx, vchNo) },
        };
      },
    ),

    C(
      'proof.receive-f1-party-default',
      'T17',
      'mutation',
      'WHS-184: TR_WH_SALE.cs:6404-6443 F1 on the receive Touch inserts the party default, on West% and LRate it changes only that figure, each with "Touch Update..."',
      async (ctx) => {
        await clearTouch(ctx);
        try {
          const page = await open(ctx, PARTIES.local.code);
          await pick(page, 'ItCode Receive line 1', ITEMS.gold.code);
          const status = page.getByTestId('wholesale-sale-status');
          const steps = [];
          for (const [name, text] of [
            ['Touch', '90.5'],
            ['West%', '1.75'],
            ['LRate', '12.5'],
          ]) {
            const cell = box(page, `${name} Receive line 1`);
            await cell.fill(text);
            const [answer] = await Promise.all([
              page.waitForResponse((r) => r.url().endsWith('/wholesale-sales/touch')),
              cell.press('F1'),
            ]);
            assert.ok(answer.ok(), await answer.text());
            await status.filter({ hasText: 'Touch Update...' }).waitFor();
            const [now] = await ctx.rows(
              `SELECT "AC_TOUCH"::float8 touch,"AC_WEST"::float8 west,"AC_LBR_RATE"::float8 lbr FROM "TOUCH_MAST"
                WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "AC_IT_CODE"=$3`,
              PARTIES.local.code,
              ITEMS.gold.code,
            );
            steps.push(now);
          }
          const want = [
            { touch: 90.5, west: 0, lbr: 0 },
            { touch: 90.5, west: 1.75, lbr: 0 },
            { touch: 90.5, west: 1.75, lbr: 12.5 },
          ];
          assert.deepEqual(steps, want);
          return {
            observation: JSON.stringify(steps),
            expected: { steps: want },
            database: { steps },
            downstream: { message: 'Touch Update...' },
          };
        } finally {
          await clearTouch(ctx);
        }
      },
    ),

    C(
      'proof.ac-amt-cr-and-ac-fine-dr',
      'T03',
      'mutation',
      'WHS-220, 221: TR_WH_SALE.cs:15919-15983 Enter writes Ac Amt Cr as 0.00 and Ac Fine Dr as 0.000; the pair gives the rate 65,000 / 10 = 6,500, and a changed amount clears it: 60,000 / 10 = 6,000',
      async (ctx) => {
        const page = await open(ctx, PARTIES.local.code);
        await box(page, 'Date').fill(day);
        const amount = box(page, 'Ac Amt Cr');
        const fine = box(page, 'Ac Fine Dr');
        await amount.fill('65000');
        await amount.press('Enter');
        await value(page, 'Ac Amt Cr', '65000.00');
        await fine.fill('10');
        await fine.press('Enter');
        await value(page, 'Ac Fine Dr', '10.000');
        // A worked-out figure stands in its empty box as a hint until it is typed.
        const rate = () => box(page, '1gm Rate').evaluate((el) => el.value || el.placeholder);
        await becomes(page, rate, '6500.00');
        await amount.fill('60000');
        await amount.press('Enter');
        await becomes(page, rate, '6000.00');
        await value(page, 'Ac Fine Dr', '10.000');
        await ctx.shot(page, 'whs-ac-amt-cr');
        const vchNo = await saved(page);
        const [head] = await ctx.rows(
          `SELECT "CR_AMT"::float8 amt,"DR_FINE"::float8 fine,"FINE_RATE"::float8 rate FROM "RATE_CUT_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(head, { amt: 60000, fine: 10, rate: 6000 });
        const ledger = await legs(ctx, vchNo);
        const party = ledger.find(([, ac]) => ac === PARTIES.local.code);
        assert.deepEqual([party[3], party[5], party[6]], [60000, 10, 6000], 'the party leg');
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(head)}`,
          expected: { amt: 60000, fine: 10, rate: 6000 },
          database: { head },
          downstream: { ledger },
        };
      },
    ),

    C(
      'proof.cancel-delete-exit-and-unused-number',
      'T17',
      'read-only',
      'WHS-382, 384, 383: TR_WH_SALE.cs:13824-13838 Cancel clears the form to a new voucher, :13508-13520 Delete is for an opened voucher, :12695-12706 Exit closes the form; :12688-12693 Enter on a number no voucher has goes to the date without a message and keeps what was typed',
      async (ctx) => {
        const t = await seedTag(ctx);
        const page = await open(ctx);
        const press = (name) => page.getByRole('button', { name, exact: true });
        await box(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        await pick(page, 'TagNo Issue line 1', t.tag);
        assert.equal(await press('Delete').isDisabled(), true, 'a new voucher');
        const vchNo = await saved(page);
        const next = String(Number(vchNo) + 1).padStart(5, '0');
        const number = () => box(page, 'Voucher No').inputValue();
        await load(page, vchNo);
        assert.equal(await press('Delete').isDisabled(), false, 'an opened voucher');
        await press('Cancel').click();
        await becomes(page, number, next);
        const left = {
          party: await box(page, 'Party').inputValue(),
          tag: await box(page, 'TagNo Issue line 1').inputValue(),
          save: await page.locator('button[data-save-mnemonic]').innerText(),
        };
        assert.deepEqual(left, { party: '', tag: '', save: 'Save' });
        assert.equal(await press('Delete').isDisabled(), true, 'cleared');
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await fillVoucherNo(page, '09876');
        await box(page, 'Voucher No').press('Enter');
        await focusIs(page, 'Date');
        await becomes(page, number, next);
        assert.equal(await page.getByText(/not found/i).count(), 0, 'no message');
        assert.equal(await box(page, 'ItCode Issue line 1').inputValue(), ITEMS.gold.code);
        await page.goto('/dashboard');
        await page.waitForLoadState('networkidle');
        await page.goto('/txn/wholesale-sale');
        await press('Exit').click();
        await page.waitForURL(/\/dashboard/);
        return {
          observation: `Cancel left ${JSON.stringify(left)} under ${next}; Exit went back`,
          expected: { party: '', tag: '', next },
        };
      },
    ),
  ];
}
