import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/**
 * The Sales money and row rules of docs/parity/functions/sales.md closed by WP-FX4: Discount % (SAL-490), the cash
 * party's Cash (SAL-507, 509, 578), a typed LbrAmt beside its rate (SAL-210, 211), the item pick (SAL-091 to 093), KrWt
 * (SAL-116) and a dropped line (SAL-044, 690). Figures by hand from NextDm TR_SALE.cs. Line A: metal 61,234 + labour
 * 2,375 = 63,609.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceFx4Cases(h) {
  const { C, BOOK, LINE_A } = h;
  const ok = async (response, status) => {
    assert.equal(response.status(), status, await response.text());
    return String((await response.json()).vchNo ?? '').padStart(5, '0');
  };
  const head = async (ctx, vchNo) =>
    (
      await ctx.rows(
        `SELECT "NET_AMT"::float net,"DISC_PRC"::float pct,"DISC_AMT"::float disc,"TAX_AMT"::float tax,
                "TOT_AMT"::float tot,"BILL_OS"::float os,"CASH_AMT"::float cash,"CARD_AMT"::float card
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      )
    )[0];
  const rows = (ctx, vchNo) =>
    ctx.rows(
      `SELECT "SR_NO"::int sr,btrim("IT_CODE") it,"ITM_RATE"::float rate,"LBR_RATE"::float lrate,"LBR_AMT"::float lamt,
              "NET_AMT"::float net FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
  const becomes = async (page, box, value) => {
    for (let i = 0; i < 50 && (await box.inputValue()) !== value; i++)
      await page.waitForTimeout(100);
    assert.equal(await box.inputValue(), value);
  };
  const billFor = async (ctx, party) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    if (party) await h.pickParty(page, party);
    await h.fillLine(page, 0, LINE_A);
    return page;
  };
  const reopen = async (page, vchNo) => {
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await h.loadVoucher(page, vchNo);
  };

  return [
    C(
      'fx4.discount-pct',
      'T02',
      'mutation',
      'SAL-490, TR_SALE.cs:18958-18960: while Disc% is not 0 every total writes labour total x Disc% / 100 over Disc Amt, a typed one included: 2,375 x 8% = 190.00; (63,609 - 190) x 3% = 1,902.57; total 65,321.57. A reopened bill keeps its stored amount',
      async (ctx) => {
        const page = await billFor(ctx, PARTIES.local.code);
        const amount = h.field(page, 'Discount ₹');
        await page.getByText('Settlement and invoice fields', { exact: true }).click();
        await h.field(page, 'Discount %').fill('8');
        await becomes(page, amount, '190');
        await amount.fill('100');
        await becomes(page, amount, '190');
        const vchNo = await ok(await h.save(page), 201);
        const stored = await head(ctx, vchNo);
        assert.deepEqual(
          [stored.net, stored.pct, stored.disc, stored.tax, stored.tot],
          [63609, 8, 190, 1902.57, 65321.57],
        );
        // An amount stored beside a % that does not give it (a migrated bill) stays until something changes.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_DATA" SET "DISC_AMT"=150 WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        await reopen(page, vchNo);
        await becomes(page, amount, '150');
        await h.cell(page, 0, 7).fill('200'); // labour 2,000 x 8% = 160
        await becomes(page, amount, '160');
        await ctx.shot(page, 'sales-discount-pct');
        return {
          observation: `Disc% 8 gave 190.00, saved ${JSON.stringify(stored)}; reopened 150 kept, labour 2,000 gave 160`,
          expected: { disc: 190, tax: 1902.57, tot: 65321.57, reopened: 150, repriced: 160 },
          database: { stored },
          downstream: { reopened: true },
        };
      },
    ),

    C(
      'fx4.cash-party-paid-in-full',
      'T02',
      'mutation',
      'SAL-507, 509, 578, TR_SALE.cs:19125-19148: the cash party pays by Cash = Round(total, 0), written over a typed one; the web takes a card amount off it (desktop-adaptations.md). 65,517.27 -> 65,517; card 5,000 -> 60,517. No BILL_OS_DATA row for the party (AcBill_Os)',
      async (ctx) => {
        const page = await billFor(ctx, '');
        const cash = h.field(page, 'Cash ₹');
        await becomes(page, cash, '65517');
        await cash.fill('100');
        await becomes(page, cash, '65517');
        await page.getByText('Settlement and invoice fields', { exact: true }).click();
        await h.field(page, 'Card ₹').fill('5000');
        await becomes(page, cash, '60517');
        await h.field(page, 'Card ₹').fill('');
        await becomes(page, cash, '65517');
        const vchNo = await ok(await h.save(page), 201);
        const stored = await head(ctx, vchNo);
        assert.deepEqual([stored.tot, stored.cash, stored.card], [65517.27, 65517, 0]);
        const open = await ctx.rows(
          `SELECT 1 FROM "BILL_OS_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(open.length, 0, 'the cash party has no open bill');
        await ctx.shot(page, 'sales-cash-party');
        return {
          observation: `cash 65,517 filled and kept; with card 5,000 it was 60,517; saved ${JSON.stringify(stored)}`,
          expected: { cash: 65517, billOsRows: 0 },
          database: { stored, open },
          downstream: { openBills: 0 },
        };
      },
    ),

    C(
      'fx4.labour-amount-kept',
      'T03',
      'mutation',
      'SAL-210, 211, TR_SALE.cs:14394-14400, :9421-9424, :10437-10552: LbrAmt typed beside a rate stands; the reopened bill keeps both through an unchanged save; a weight change prices it from the rate again',
      async (ctx) => {
        const page = await billFor(ctx, PARTIES.local.code);
        const labour = page.getByLabel('LbrAmt line 1', { exact: true });
        // An amount priced from the rate shows as the cell's placeholder, a typed one as its value.
        assert.equal(await labour.getAttribute('placeholder'), '2375');
        await labour.fill('2000');
        const vchNo = await ok(await h.save(page), 201);
        const first = await rows(ctx, vchNo);
        assert.deepEqual(first, [
          { sr: 1, it: LINE_A.item, rate: 6123.45, lrate: 237.5, lamt: 2000, net: 63234 },
        ]);
        await reopen(page, vchNo);
        await becomes(page, labour, '2000');
        await ok(await h.save(page, 'Save'), 200);
        assert.deepEqual(await rows(ctx, vchNo), first, 'an unchanged save keeps the amount');
        await reopen(page, vchNo);
        await h.cell(page, 0, 4).fill('8');
        await becomes(page, labour, '');
        assert.equal(await labour.getAttribute('placeholder'), '1900'); // 8 x 237.5
        return {
          observation: `LbrAmt 2,000 beside 237.5 a gram kept through save, reopen and save; net 8 g gave 1,900`,
          expected: { lamt: 2000, lrate: 237.5, repriced: 1900 },
          database: { first },
          downstream: { reopened: true },
        };
      },
    ),

    C(
      'fx4.item-pick-fills-row',
      'T02',
      'mutation',
      'SAL-091 to 093, TR_SALE.cs:12700-12790: a chosen item fills ItRate with the day rate of its group and LbrRate with IT_LBR_RATE, only while they are 0; SAL-690 (:15206): a line of labour alone is saved',
      async (ctx) => {
        const exec = (sql, ...p) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...p);
        const [before] = await ctx.rows(
          `SELECT "IT_LBR_RATE"::float r,"RATE_TYPE" t,"GR_CODE" g FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
          LINE_A.item,
        );
        const setRate = (rate, type) =>
          exec(
            `UPDATE "ITEM_MAST" SET "IT_LBR_RATE"=$3::numeric,"RATE_TYPE"=$4 WHERE tenant_id=$1 AND "IT_CODE"=$2`,
            LINE_A.item,
            rate,
            type,
          );
        await setRate(275, 'G');
        await exec(
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,901,$3,65430)`,
          businessToday(),
          before.g,
        );
        try {
          const { page } = await ctx.session();
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          const pickItem = async (row) => {
            const box = h.cell(page, row, 0);
            await box.fill(LINE_A.item);
            await box.locator('xpath=..').getByText(LINE_A.item, { exact: true }).first().waitFor();
            const answer = page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/sales/item-pick',
            );
            await box.press('Enter');
            return (await answer).json();
          };
          const cells = await pickItem(0);
          assert.equal(cells.labourRate, 275);
          await becomes(page, h.cell(page, 0, 7), '275.00');
          await becomes(page, h.cell(page, 0, 6), '6543.00'); // 65,430 per 10 g
          await h.cell(page, 0, 3).fill('10');
          await h.cell(page, 0, 4).fill('10');
          await page.getByRole('button', { name: '+ Add line', exact: true }).click();
          await pickItem(1);
          await becomes(page, h.cell(page, 1, 7), '275.00');
          await h.cell(page, 1, 6).fill('');
          await h.cell(page, 1, 7).fill('');
          await page.getByLabel('LbrAmt line 2', { exact: true }).fill('450');
          const vchNo = await ok(await h.save(page), 201);
          const saved = await rows(ctx, vchNo);
          assert.deepEqual(
            saved.map((r) => [r.sr, r.lrate, r.lamt]),
            [
              [1, 275, 2750],
              [2, 0, 450],
            ],
          );
          return {
            observation: `item pick ${JSON.stringify(cells)}; saved ${JSON.stringify(saved)}`,
            expected: { labourRate: 275, lines: 2 },
            database: { saved },
            downstream: { secondLineKept: true },
          };
        } finally {
          await setRate(before.r, before.t);
          await exec(`DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=901`);
        }
      },
    ),

    C(
      'fx4.stone-kr-wt',
      'T02',
      'mutation',
      'SAL-116, TR_SALE.cs:8559-8562, :15546-15600: KrWt (SL_IDTL.KR_WT, no cell of its own) takes the whole typed weight while it is 0, not its first digit, and stays when the weight changes later',
      async (ctx) => {
        const page = await billFor(ctx, PARTIES.local.code);
        const code = page.getByLabel('Stone ItCode 1', { exact: true });
        await code.fill(ITEMS.silver.code);
        await code
          .locator('xpath=..')
          .getByText(ITEMS.silver.code, { exact: true })
          .first()
          .waitFor();
        await code.press('Enter');
        const weight = page.getByLabel('Stone Weight 1', { exact: true });
        await weight.click();
        await weight.pressSequentially('1.25');
        const stone = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT "IT_GWT"::float wt,"KR_WT"::float kr FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          )[0];
        const vchNo = await ok(await h.save(page), 201);
        const first = await stone(vchNo);
        assert.deepEqual(first, { wt: 1.25, kr: 1.25 });
        await reopen(page, vchNo);
        await h.cell(page, 0, 3).click();
        await weight.fill('1.5');
        await ok(await h.save(page, 'Save'), 200);
        const second = await stone(vchNo);
        assert.deepEqual(second, { wt: 1.5, kr: 1.25 });
        // SAL-193 (:10334): a later GrWt change works KrNwt out again, gross less the stones' karigar weight.
        const karigarNet = async () =>
          (
            await ctx.rows(
              `SELECT d."ITM_GWT"::float gross,d."KR_NET_WT"::float net,
                      (SELECT sum(i."KR_CON_WT")::float FROM "SL_IDTL" i WHERE i.tenant_id=$1 AND i."CO_BOOK"=d."CO_BOOK" AND i."VCH_NO"=d."VCH_NO") stones
                 FROM "SL_DETL" d WHERE d.tenant_id=$1 AND d."CO_BOOK"='${BOOK}' AND d."VCH_NO"=$2`,
              vchNo,
            )
          )[0];
        await reopen(page, vchNo);
        await h.cell(page, 0, 3).click();
        await weight.fill('2');
        await page.getByLabel('Gross line 1', { exact: true }).fill('12.5');
        await ok(await h.save(page, 'Save'), 200);
        const net = await karigarNet();
        assert.equal(net.gross, 12.5);
        assert.equal(net.net, Math.round((12.5 - net.stones) * 1000) / 1000);
        return {
          observation: `1.25 typed digit by digit: ${JSON.stringify(first)}; weight 1.5 later: ${JSON.stringify(second)}`,
          expected: { first: { wt: 1.25, kr: 1.25 }, second: { wt: 1.5, kr: 1.25 } },
          database: { first, second },
          downstream: { reopened: true },
        };
      },
    ),

    C(
      'fx4.remove-row-of-old-bill',
      'T05',
      'mutation',
      'SAL-044, TR_SALE.cs:11827-11870: a row of a saved bill goes after the desktop question, with "Please Save This Voucher Then Effect....", and leaves the bill when it is saved',
      async (ctx) => {
        const page = await billFor(ctx, PARTIES.local.code);
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        await h.fillLine(page, 1, { ...LINE_A, gross: '5', net: '5' });
        const vchNo = await ok(await h.save(page), 201);
        await reopen(page, vchNo);
        const seen = [];
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => {
          seen.push(dialog.message());
          void dialog.accept();
        });
        await h.cell(page, 1, 4).press('Control+d');
        await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
        assert.deepEqual(seen, ['This Row Record will Removed permantley ?']);
        assert.equal((await rows(ctx, vchNo)).length, 2, 'not written before Save');
        await ok(await h.save(page, 'Save'), 200);
        const left = await rows(ctx, vchNo);
        assert.deepEqual(
          left.map((r) => [r.sr, r.net]),
          [[1, 63609]],
        );
        return {
          observation: `two rows until Save, then ${left.length}`,
          expected: { rows: 1 },
          database: { left },
          downstream: { message: true },
        };
      },
    ),
  ];
}
