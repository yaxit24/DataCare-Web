import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { deleteSale } from './inventoryFlows.mjs';

/**
 * The Sales rows of docs/parity/functions/sales.md closed by WP-FX12: the item row (SAL-012, 024 to 030, 040, 195, 202),
 * the UPI and order grids (SAL-133 to 163), the old gold grid (SAL-166 to 190), Os Amt (SAL-513), Cr Days and the GST
 * type of the party (SAL-430, 463). Figures by hand from NextDm TR_SALE.cs. Line A: gross 10.250, net 10.000 at
 * 6,123.45 = 61,234, labour 10 x 237.5 = 2,375, net 63,609.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceFx12Cases(h) {
  const { C, BOOK, LINE_A } = h;
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const box = (page, name) => page.getByLabel(name, { exact: true });
  const value = (page, name) => box(page, name).inputValue();
  const becomes = async (page, read, want) => {
    let got = await read();
    for (let i = 0; i < 50 && got !== want; i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    assert.equal(got, want);
  };
  const focused = (page) =>
    page.evaluate(() => {
      const at = document.activeElement;
      return at?.getAttribute('aria-label') ?? at?.getAttribute('data-testid') ?? '';
    });
  const enter = async (page, name, want) => {
    await box(page, name).press('Enter');
    await becomes(page, () => focused(page), want);
  };
  const open = async (ctx, party = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    await h.pickParty(page, party);
    return page;
  };
  const saved = async (page) => {
    const response = await h.save(page);
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  /** The bills of these cases go again, so the modules after this one find the loose gold stock they count on. */
  const remove = async (page, vchNo) => {
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());
    await deleteSale(page, vchNo);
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
  /** The in-bill old gold grid is on a book that is not T (TR_SALE.cs:18843-18847); the fixture book SL is T. */
  const onEstimate = async (ctx, run) => {
    const type = (t) =>
      exec(
        ctx,
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='${t}' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
      );
    await type('M');
    try {
      return await run();
    } finally {
      await type('T');
    }
  };

  return [
    C(
      'fx12.item-amount-lswt-totals',
      'T02',
      'mutation',
      'SAL-012, SAL-202, TR_SALE.cs:10819-10874: a typed ItAmt gives the rate, 60,000 / 10 = 6,000; SAL-195, :10541-10568: a typed NetWt gives LsWt = GrWt - NetWt, 10.25 - 9.5 = 0.75; SAL-024/025, :9007-9052: the live Total row',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        assert.equal(await value(page, 'Ls Wt line 1'), '0.25');
        await box(page, 'Amount line 1').fill('60000');
        await becomes(page, () => value(page, 'Rate line 1'), '6000');
        const total = (key) =>
          page.locator(`[data-testid="sales-items-total"] [data-total="${key}"]`).innerText();
        const row = {
          pcs: await total('pcs'),
          gross: await total('grossWt'),
          less: await total('lessWt'),
          net: await total('netWt'),
          metal: await total('metalAmount'),
          labour: await total('lbrAmt'),
          amount: await total('netAmt'),
        };
        assert.deepEqual(row, {
          ...{ pcs: '1', gross: '10.250', less: '0.250', net: '10.000' },
          ...{ metal: '60000.00', labour: '2375.00', amount: '62375.00' },
        });
        await box(page, 'Net Wt line 1').fill('9.5');
        await becomes(page, () => value(page, 'Ls Wt line 1'), '0.75');
        await box(page, 'Net Wt line 1').fill('10');
        await box(page, 'Amount line 1').fill('60000');
        await ctx.shot(page, 'sales-item-total-row');
        const vchNo = await saved(page);
        const [line] = await ctx.rows(
          `SELECT "ITM_RATE"::float rate,"ITM_AMT"::float amt,"ITM_NWT"::float nwt,"NET_AMT"::float net FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(line, { rate: 6000, amt: 60000, nwt: 10, net: 62375 });
        await remove(page, vchNo);
        return {
          observation: `Total row ${JSON.stringify(row)}; saved ${JSON.stringify(line)}`,
          expected: { rate: 6000, amt: 60000, net: 62375 },
          database: { line },
          downstream: { total: row },
        };
      },
    ),

    C(
      'fx12.tag-row-locks',
      'T17',
      'read-only',
      'SAL-028/029, TR_SALE.cs:9196-9198, :9244-9246: ItCode and Pcs of a tagged row are read-only; SAL-030, :11814-11822: Ctrl+I opens the cell; SAL-040, :12939-12961: Enter on its GrWt goes to the stone grid ItCode, Enter there to NetWt',
      async (ctx) => {
        const source = await seedApprovalTag(ctx, 'SFX');
        const page = await open(ctx);
        const tag = box(page, 'Tag line 1');
        await tag.fill(source.tag);
        await tag.press('Enter');
        await becomes(page, () => value(page, 'Item line 1'), ITEMS.gold.code);
        const locked = (name) => box(page, name).evaluate((el) => el.readOnly);
        assert.deepEqual([await locked('Item line 1'), await locked('Pcs line 1')], [true, true]);
        await box(page, 'Pcs line 1').press('Control+i');
        await becomes(page, () => locked('Pcs line 1'), false);
        await box(page, 'Gross line 1').focus();
        await enter(page, 'Gross line 1', 'Stone ItCode 1');
        await enter(page, 'Stone ItCode 1', 'Net Wt line 1');
        // SAL-041: an arrow at the edge of the text, or on the selected text, moves the cell.
        await page.keyboard.press('ArrowLeft');
        await becomes(page, () => focused(page), 'Ls Wt line 1');
        await page.keyboard.press('ArrowRight');
        await becomes(page, () => focused(page), 'Net Wt line 1');
        // SAL-026/027, :9193-9242.
        const limit = (name) => box(page, name).evaluate((el) => el.maxLength);
        assert.deepEqual([await limit('Tag line 1'), await limit('Item line 1')], [15, 5]);
        assert.deepEqual([await limit('Pcs line 1'), await limit('Gross line 1')], [8, 10]);
        // SAL-048/050: the button asks too, and a new bill also says to save (:11832, :11881).
        const seen = dialogs(page);
        await page
          .locator('table.grid')
          .first()
          .getByRole('button', { name: 'x', exact: true })
          .click();
        await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
        assert.deepEqual(seen, ['This Row Record will Removed permantley ?']);
        return {
          observation: 'ItCode and Pcs locked, Ctrl+I opened Pcs; GrWt > Stone ItCode > NetWt',
          expected: 'the same',
        };
      },
    ),

    C(
      'fx12.old-gold-grid',
      'T02',
      'mutation',
      'SAL-166 to 190, TR_SALE.cs:7336-7929: ItCode fills ItName, GrWt 10.500 - LsWt 0.500 = NetWt 10.000, touch 91.6 gives Fine 9.160, F1 on an empty Rate fills the group rate / 10 = 6,000, RTyp F gives 54,960; NetAmt typed as 55,000 gives rate 55,000 / 9.16 = 6,004.37; Enter walks the row, a blank ItCode goes back to Cash',
      async (ctx) =>
        onEstimate(ctx, async () => {
          const today = businessToday();
          await exec(
            ctx,
            `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","GR_CODE","VCH_DATE","SR_NO","GR_RATE")
             VALUES ($1,'01','01','E1',$2::date,77,60000)`,
            today,
          );
          try {
            const page = await open(ctx);
            await h.fillLine(page, 0, LINE_A);
            await page.getByRole('button', { name: '+ Add exchange', exact: true }).click();
            const cell = (title) => `Exchange 1 ${title}`;
            await box(page, cell('ItCode')).fill(ITEMS.gold.code);
            await box(page, cell('ItCode')).press('Enter');
            await becomes(page, () => value(page, cell('ItName')), ITEMS.gold.name);
            await box(page, cell('ItName')).focus();
            await enter(page, cell('ItName'), cell('Pcs'));
            await box(page, cell('Pcs')).fill('1');
            await enter(page, cell('Pcs'), cell('GrWt'));
            await box(page, cell('GrWt')).fill('10.5');
            await enter(page, cell('GrWt'), cell('LsWt'));
            await box(page, cell('LsWt')).fill('0.5');
            await enter(page, cell('LsWt'), cell('NetWt'));
            assert.equal(await value(page, cell('NetWt')), '10');
            await enter(page, cell('NetWt'), cell('Touch'));
            await box(page, cell('Touch')).fill('91.6');
            assert.equal(await page.getByTestId('old-gold-fine-0').innerText(), '9.160');
            await enter(page, cell('Touch'), cell('Rate'));
            await box(page, cell('Rate')).press('F1');
            await becomes(page, async () => Number(await value(page, cell('Rate'))), 6000);
            await enter(page, cell('Rate'), cell('RTyp'));
            assert.equal(await value(page, cell('RTyp')), 'F');
            await enter(page, cell('RTyp'), cell('NetAmt'));
            assert.equal(Number(await value(page, cell('NetAmt'))), 54960);
            await box(page, cell('NetAmt')).fill('55000');
            await enter(page, cell('NetAmt'), 'Exchange 2 ItCode');
            assert.equal(Number(await value(page, cell('Rate'))), 6004.37);
            await page.keyboard.press('ArrowUp'); // SAL-190
            await becomes(page, () => focused(page), cell('ItCode'));
            await enter(page, 'Exchange 2 ItCode', 'sales-cash');
            await ctx.shot(page, 'sales-old-gold-grid');
            const vchNo = await saved(page);
            const rows = await ctx.rows(
              `SELECT btrim("IT_CODE") it,"ITM_GWT"::float gwt,"ITM_OTH_WT"::float less,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,
                      "ITM_RATE"::float rate,btrim("ITM_RATE_TYPE") rt,"NET_AMT"::float net
                 FROM "SL_PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            );
            assert.deepEqual(rows, [
              {
                ...{ it: ITEMS.gold.code, gwt: 10.5, less: 0.5, nwt: 10, fine: 9.16 },
                ...{ rate: 6004.37, rt: 'F', net: 55000 },
              },
            ]);
            await page.getByRole('button', { name: 'Cancel', exact: true }).click();
            await h.loadVoucher(page, vchNo);
            assert.equal(Number(await value(page, cell('NetAmt'))), 55000);
            const seen = dialogs(page);
            await box(page, cell('Pcs')).press('Control+d');
            await becomes(page, () => box(page, cell('Pcs')).count(), 0);
            assert.deepEqual(seen, [
              'This Row Record will Removed permantley ?',
              'Record Is Deleted....',
            ]);
            await remove(page, vchNo);
            return {
              observation: `saved ${JSON.stringify(rows)}; Ctrl+D said ${JSON.stringify(seen)}`,
              expected: { rate: 6004.37, net: 55000 },
              database: { rows },
              downstream: { reopened: 55000 },
            };
          } finally {
            await exec(
              ctx,
              `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "GR_CODE"='E1' AND "SR_NO"=77`,
            );
          }
        }),
    ),

    C(
      'fx12.upi-grid',
      'T02',
      'mutation',
      'SAL-133, TR_SALE.cs:6914-6960: an AcCode that is no account opens the bank account help; SAL-135, :6965-6993: an unused UpiType opens the type help, F1 takes it once (:6829-6833); SAL-138/139, :7011-7029: Enter on amount 0 stays, on an amount opens the next row; SAL-140, :6902-6912: a blank AcCode goes back to the totals; the UPI figure is locked (:15086)',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        assert.equal(await h.field(page, 'UPI ₹').evaluate((el) => el.readOnly), true);
        await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
        const code = 'UPI AcCode line 1';
        await box(page, code).fill('NOSUCH');
        await box(page, code).press('Enter');
        const accounts = page.getByRole('dialog', { name: 'UPI account help' });
        await accounts.waitFor();
        await accounts.getByText(PARTIES.bank.code, { exact: true }).dblclick();
        await accounts.waitFor({ state: 'detached' });
        assert.equal(await value(page, code), PARTIES.bank.code);
        assert.equal(await box(page, 'UPI Amt line 1').evaluate((el) => el.maxLength), 10); // SAL-144
        await enter(page, code, 'UPI Name line 1');
        assert.equal(await value(page, 'UPI Name line 1'), PARTIES.bank.name);
        await enter(page, 'UPI Name line 1', 'UPI Type line 1');
        const type = box(page, 'UPI Type line 1');
        await type.fill('NEWTYPE12');
        await type.press('Enter');
        const types = page.getByRole('dialog', { name: 'UPI type help' });
        await types.waitFor();
        await page.keyboard.press('Escape');
        await types.waitFor({ state: 'detached' });
        await becomes(page, () => focused(page), 'UPI Type line 1');
        await type.press('F1');
        await enter(page, 'UPI Type line 1', 'UPI Id line 1');
        await box(page, 'UPI Id line 1').fill(`fx12-${Date.now().toString(36)}`);
        await enter(page, 'UPI Id line 1', 'UPI Amt line 1');
        await box(page, 'UPI Amt line 1').press('Enter');
        assert.equal(await focused(page), 'UPI Amt line 1', 'amount 0 stays');
        await box(page, 'UPI Amt line 1').fill('1500');
        await enter(page, 'UPI Amt line 1', 'UPI AcCode line 2');
        await page.keyboard.press('ArrowUp');
        await becomes(page, () => focused(page), code);
        await page.keyboard.press('ArrowDown');
        await becomes(page, () => focused(page), 'UPI AcCode line 2');
        await enter(page, 'UPI AcCode line 2', 'sales-cash');
        assert.equal(Number(await h.field(page, 'UPI ₹').inputValue()), 1500);
        await ctx.shot(page, 'sales-upi-grid');
        const vchNo = await saved(page);
        const rows = await ctx.rows(
          `SELECT btrim("UPI_AC_CODE") ac,btrim("UPI_TYPE") type,"UPI_AMT"::float amt FROM "UPI_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(rows, [{ ac: PARTIES.bank.code, type: 'NEWTYPE12', amt: 1500 }]);
        await remove(page, vchNo);
        return {
          observation: `UPI rows ${JSON.stringify(rows)}`,
          expected: { amt: 1500 },
          database: { rows },
          downstream: { total: 1500 },
        };
      },
    ),

    C(
      'fx12.order-rows',
      'T02',
      'mutation',
      'SAL-158, TR_SALE.cs:7225-7292: every order row, the second one too, takes its own book and open advance: 041 / 3,000 and 042 / 2,000; SAL-162, :7211-7219, :7311-7313: Enter opens the next row, a blank number goes back to the totals; ADV_AMT 5,000',
      async (ctx) => {
        const orders = [
          ['041', '09121', 3000],
          ['042', '09122', 2000],
        ];
        const clear = () =>
          exec(
            ctx,
            `DELETE FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "VCH_NO" IN ('09121','09122')`,
          );
        await clear();
        for (const [book, no, adv] of orders)
          await exec(
            ctx,
            `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT")
             VALUES ($1,'01','01','2024-2025',$2,$3,$3,$4::date,$5,$6,$7)`,
            ...[book, no, businessToday(), PARTIES.local.code, PARTIES.local.name, adv],
          );
        try {
          const page = await open(ctx);
          await h.fillLine(page, 0, LINE_A);
          await page.getByRole('button', { name: '+ Order', exact: true }).click();
          for (const [i, [book, no, adv]] of orders.entries()) {
            await box(page, `Order No line ${i + 1}`).fill(no);
            await enter(page, `Order No line ${i + 1}`, `Order Amt line ${i + 1}`);
            assert.equal(await value(page, `Order Book line ${i + 1}`), book);
            assert.equal(Number(await value(page, `Order Amt line ${i + 1}`)), adv);
            await enter(page, `Order Amt line ${i + 1}`, `Order No line ${i + 2}`);
          }
          await box(page, 'Order No line 3').press('ArrowRight'); // SAL-163
          await becomes(page, () => focused(page), 'Order Book line 3');
          await enter(page, 'Order No line 3', 'sales-cash');
          // SAL-151 to 153: the credit note grid has the same keys.
          await page.getByRole('button', { name: '+ Credit note', exact: true }).click();
          assert.equal(
            await box(page, 'Credit Note Amt line 1').evaluate((el) => el.maxLength),
            10,
          );
          await enter(page, 'Credit Note Amt line 1', 'Credit Note No line 2');
          await page.keyboard.press('ArrowUp');
          await becomes(page, () => focused(page), 'Credit Note No line 1');
          await enter(page, 'Credit Note No line 1', 'sales-cash');
          // The two credit notes without an amount are not written (TR_SALE.cs:15519); the grid has no Ctrl+D.
          const vchNo = await saved(page);
          const rows = await ctx.rows(
            `SELECT btrim("ORD_DBCD") book,btrim("ORD_NO") no,"ORD_AMT"::float amt FROM "SL_ORD_ADJ"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(
            rows.map((r) => [r.book, r.no, r.amt]),
            orders,
          );
          const notes = await ctx.rows(
            `SELECT count(*)::int n FROM "CRNT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(notes[0].n, 0);
          await remove(page, vchNo);
          return {
            observation: `SL_ORD_ADJ ${JSON.stringify(rows)}`,
            expected: { adv: 5000 },
            database: { rows },
            downstream: { rows: rows.length },
          };
        } finally {
          await clear();
        }
      },
    ),

    C(
      'fx12.os-party-tax',
      'T02',
      'mutation',
      'SAL-513, TR_SALE.cs:19155: Os Amt = 65,517.27 - 60,000 cash - 1,000 scheme + 250 cash paid = 4,767.27, on the screen as saved; SAL-430, :17553: the party brings Cr Days 15; SAL-463, :15109-15122: the split is the party type, not a choice; SAL-497, :18962-18967: a typed Tax 1,908 stays after a reopen until the net changes',
      async (ctx) => {
        const credit = (days) =>
          exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_CR_DAYS"=${days} WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='${PARTIES.local.code}'`,
          );
        await credit(15);
        try {
          const page = await open(ctx, PARTIES.interState.code);
          const split = h.field(page, 'Inter-state');
          await becomes(page, () => split.inputValue(), 'Yes (IGST)');
          assert.equal(await split.evaluate((el) => el.readOnly), true);
          await h.pickParty(page, PARTIES.local.code);
          await becomes(page, () => split.inputValue(), 'No (CGST+SGST)');
          await becomes(page, () => h.field(page, 'CR Days').inputValue(), '15');
          await h.fillLine(page, 0, LINE_A);
          await page.getByTestId('sales-cash').fill('60000');
          await page.getByText('Settlement and invoice fields', { exact: true }).click();
          await h.field(page, 'Scheme A/c').fill(PARTIES.bank.code);
          await h.field(page, 'Scheme Amount').fill('1000');
          await h.field(page, 'Cash Paid').fill('250');
          const totals = page.locator('.panel', {
            has: page.getByRole('heading', { name: 'Totals', exact: true }),
          });
          assert.match(await totals.innerText(), /Os Amt :\s*\n?\s*4767\.27/);
          const vchNo = await saved(page);
          const [stored] = await ctx.rows(
            `SELECT "BILL_OS"::float os,"CR_DAYS"::int days,"SCHM_AMT"::float scheme FROM "SL_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(stored, { os: 4767.27, days: 15, scheme: 1000 });
          // SAL-497: 1,908.27 typed over as 1,908 on a second bill.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, LINE_A);
          const tax = h.field(page, 'Tax ₹');
          await becomes(page, () => tax.inputValue(), '1908.27');
          await tax.fill('1908');
          const second = await saved(page);
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, second);
          await becomes(page, () => tax.inputValue(), '1908');
          const [kept] = await ctx.rows(
            `SELECT "TAX_AMT"::float tax,"TOT_AMT"::float tot FROM "SL_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            second,
          );
          assert.deepEqual(kept, { tax: 1908, tot: 65517 });
          // Rate 6,000: net 62,375 x 3% = 1,871.25.
          await box(page, 'Rate line 1').fill('6000');
          await becomes(page, () => tax.inputValue(), '1871.25');
          await remove(page, second);
          await remove(page, vchNo);
          return {
            observation: `Balance Due 4,767.27 on the screen; saved ${JSON.stringify(stored)}`,
            expected: { os: 4767.27, days: 15 },
            database: { stored },
            downstream: { os: stored.os },
          };
        } finally {
          await credit('NULL');
        }
      },
    ),
  ];
}
