import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { DAY, YEAR } from './approvalHelpers.mjs';
import { deleteSale } from './inventoryFlows.mjs';

/**
 * G505 (WEB-CHANGE, decided by the Mac, 2 Jan 2027): a gold or silver row whose group has no rate on the bill's day asks
 * one question at Save. The desktop leaves the Rate blank for such a group (TR_SALE.cs:12719-12756) and saves the making
 * alone without a word; the web asks "Row 1, BNG, 10.000 g: there is no rate for DJB on <day>, so only the making is
 * charged. Save the bill like this?", the cursor on No. No puts the cursor in the row's Rate; Yes saves as today. No
 * question when the day has a rate and the box was emptied on purpose. Keys alone, at 1366x768.
 *
 * Fixture: group DJB and its gold item BNG (named to sort after the fixture items, so no item help of a later module
 * lists it first), made after the day's Daily Rate (no RATE_MAST row for DJB), and one tag of it:
 * 10 g net, labour G 100 a gram = 1,000. Each case deletes its bills and puts the rates back.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesNoRateCases(h) {
  const { C, BOOK } = h;
  const GROUP = 'DJB';
  const ITEM = 'BNG';
  const TODAY = businessToday();
  const shown = (iso) => iso.split('-').reverse().join('/');
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const box = (page, name) => page.getByLabel(name, { exact: true });
  const question = (page) =>
    page.getByRole('alertdialog').filter({ hasText: 'so only the making is charged' });
  const focused = (page) =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent,
    );
  const becomes = async (page, read, want, what) => {
    let got = await read();
    for (let i = 0; i < 80 && got !== want; i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    assert.equal(got, want, what);
  };
  let serial = 995050000;

  async function seed(ctx) {
    await exec(
      ctx,
      `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"=$2`,
      GROUP,
    );
    await exec(
      ctx,
      // A copy of the fixture gold group's accounts (the sale posts to GROUP_MAST.SALE_AC), under its own code.
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","HSN_CODE","SALE_AC","PURC_AC")
       SELECT $1::text,'01',$2::text,'G505 NEW GROUP',g."GR_TYPE",g."TRAD_TYPE",g."HSN_CODE",g."SALE_AC",g."PURC_AC"
         FROM "GROUP_MAST" g
        WHERE g.tenant_id=$1::text AND g."CO_CODE"='01' AND g."GR_CODE"=$3::text
          AND NOT EXISTS (SELECT 1 FROM "GROUP_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "GR_CODE"=$2::text)`,
      GROUP,
      ITEMS.gold.group,
    );
    await exec(
      ctx,
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE","PR_CODE",
         "OTH_DETL_POSTING")
       SELECT $1::text,'01',$2::text,'ZZ G505 BANGLE','G',$3::text,'G',$4::text,'N'
        WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "IT_CODE"=$2::text)`,
      ITEM,
      GROUP,
      (
        await ctx.rows(
          `SELECT "PR_CODE" p FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        )
      )[0]?.p ?? null,
    );
    serial += 1;
    const tag = `NR${String(serial).slice(-6)}`;
    const sr = serial - 995000000;
    await exec(
      ctx,
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
         "ITM_TOUCH","ITM_FINE","TBL_CODE","IT_TYPE","APR_ISU","APP_TRFR","LBR_TYPE","LBR_RATE","ITM_MRP")
       VALUES ($1,'01','01',$2,'TOP','09505',$3,$3,$4::date,'TAG OPENING','I',$5,$6,$7,1,10,10,91.6,9.16,'001','G',
               'N','N','G',100,0)`,
      YEAR,
      sr,
      DAY,
      tag,
      serial,
      ITEM,
    );
    await exec(
      ctx,
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09505',$3,1,$4::date,$5,$6,$7,'P','+',1,1,10,10)`,
      YEAR,
      sr,
      DAY,
      ITEM,
      tag,
      serial,
    );
    // The day has a rate for the fixture's gold group, none for DJB.
    await exec(
      ctx,
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,9505,$3,70000)`,
      TODAY,
      ITEMS.gold.group,
    );
    return tag;
  }
  /** The day's rate, and the fixture item, group and tags: later modules list every item and tag. */
  const unseedRate = async (ctx) => {
    await exec(ctx, `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO"=9505`);
    for (const table of ['MAIN_STOCK', 'BAR_DETL'])
      await exec(
        ctx,
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
        ITEM,
      );
    await exec(
      ctx,
      `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      ITEM,
    );
    await exec(
      ctx,
      `DELETE FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"=$2`,
      GROUP,
    );
  };

  const open = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    await h.pickParty(page, PARTIES.local.code);
    return page;
  };
  /** Type the tag in row 1 and Enter, as the scanner does; the row fills from GET /sales/tag-scan. */
  const scan = async (page, tag) => {
    await box(page, 'Tag line 1').fill(tag);
    await box(page, 'Tag line 1').press('Enter');
    await becomes(page, () => box(page, 'Item line 1').inputValue(), ITEM, 'the tag filled row 1');
  };
  /** Alt+S; resolves with the save's response, or null when nothing was sent within `wait` ms. */
  const saveByKeys = async (page, wait = 1500) => {
    const sent = page
      .waitForResponse(
        (r) =>
          /\/api\/sales(\/|$)/.test(new URL(r.url()).pathname) &&
          ['POST', 'PUT'].includes(r.request().method()),
        { timeout: wait },
      )
      .catch(() => null);
    await page.keyboard.press('Alt+s');
    return sent;
  };
  const savedNo = async (page, response) => {
    assert.ok(response, 'the bill was sent');
    assert.ok([200, 201].includes(response.status()), await response.text());
    const vchNo = String((await response.json()).vchNo).padStart(5, '0');
    const menu = page.getByRole('dialog', { name: 'Print Menu' });
    if (await menu.isVisible().catch(() => false)) await page.keyboard.press('Escape');
    return vchNo;
  };
  const detail = (ctx, vchNo) =>
    ctx.rows(
      `SELECT btrim("IT_CODE") it,coalesce("ITM_RATE",0)::float rate,coalesce("ITM_AMT",0)::float amt,
              coalesce("LBR_AMT",0)::float lbr FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      BOOK,
      vchNo,
    );
  const text1 = `Row 1, ${ITEM}, 10.000 g: there is no rate for ${GROUP} on ${shown(TODAY)}, so only the making is charged. Save the bill like this?`;

  return [
    C(
      'g505.new-group-no-then-rate-then-yes',
      'T05',
      'mutation',
      "G505, decided by the Mac 2 Jan 2027 (WEB-CHANGE with TR_SALE.cs:12719-12756): a tag of a group made after the day's Daily Rate comes in with Rate blank; Save asks once, cursor on No; No keeps the row and puts the cursor in its Rate; the rate typed saves the full amount. A second bill answered Yes saves the making alone, as the desktop does.",
      async (ctx) => {
        const tag = await seed(ctx);
        const page = await open(ctx);
        try {
          await scan(page, tag);
          assert.equal(await box(page, 'Rate line 1').inputValue(), '', 'no rate for DJB');
          assert.equal(await saveByKeys(page), null, 'nothing is sent before the answer');
          await question(page).waitFor();
          const asked = (await question(page).locator('p').innerText()).trim();
          assert.equal(asked, text1);
          assert.equal(await focused(page), 'No', 'the cursor starts on No');
          await page.keyboard.press('Enter');
          await question(page).waitFor({ state: 'detached' });
          await becomes(
            page,
            () => focused(page),
            'Rate line 1',
            "No: the cursor in the row's Rate",
          );
          assert.equal(await box(page, 'Tag line 1').inputValue(), tag, 'the row stays as typed');
          await page.keyboard.type('6000');
          // 10 g x 6,000 = 60,000 metal; 10 g x 100 = 1,000 making.
          const full = await savedNo(page, await saveByKeys(page, 15000));
          assert.equal(await question(page).count(), 0, 'a row with a rate does not ask');
          const withRate = await detail(ctx, full);
          assert.deepEqual(withRate, [{ it: ITEM, rate: 6000, amt: 60000, lbr: 1000 }]);
          await deleteSale(page, full);

          // Yes: the bill as the desktop saves it, the making alone.
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          await scan(page, tag);
          assert.equal(await saveByKeys(page), null);
          await question(page).waitFor();
          const answered = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
          );
          await page.keyboard.press('y');
          const makingOnly = await savedNo(page, await answered);
          const yes = await detail(ctx, makingOnly);
          assert.deepEqual(yes, [{ it: ITEM, rate: 0, amt: 0, lbr: 1000 }]);
          await deleteSale(page, makingOnly);
          await ctx.shot(page, 'sales-g505-no-rate');
          return {
            observation: `asked "${asked}"; No -> Rate line 1; rate 6000 saved ${JSON.stringify(withRate)}; Yes saved ${JSON.stringify(yes)}`,
            expected: { question: text1, withRate: 60000, yes: 0, labour: 1000 },
            database: { withRate, yes },
            downstream: { deleted: [full, makingOnly] },
          };
        } finally {
          await unseedRate(ctx);
        }
      },
    ),
    C(
      'g505.day-without-any-rate',
      'T05',
      'refusal',
      "G505: on a day without any rate (no RATE_MAST row on the bill date nor today) a gold row typed by hand with no rate asks, naming the fixture's gold group; No sends nothing.",
      async (ctx) => {
        // The day's rows are moved aside for the case and put back after it.
        const ASIDE = '1901-01-01';
        await exec(
          ctx,
          `UPDATE "RATE_MAST" SET "VCH_DATE"=$2::date WHERE tenant_id=$1 AND "VCH_DATE"::date=$3::date`,
          ASIDE,
          TODAY,
        );
        try {
          const page = await open(ctx);
          await h.fillLine(page, 0, {
            item: ITEMS.gold.code,
            pcs: '1',
            gross: '5',
            net: '5',
            making: '100',
          });
          assert.equal(await saveByKeys(page), null, 'nothing is sent before the answer');
          await question(page).waitFor();
          const asked = (await question(page).locator('p').innerText()).trim();
          const want = `Row 1, ${ITEMS.gold.code}, 5.000 g: there is no rate for ${ITEMS.gold.group} on ${shown(TODAY)}, so only the making is charged. Save the bill like this?`;
          assert.equal(asked, want);
          await page.keyboard.press('Escape');
          await question(page).waitFor({ state: 'detached' });
          await becomes(page, () => focused(page), 'Rate line 1', 'Esc is No');
          const bills = await ctx.rows(
            `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_DATE"::date=$3::date
               AND "AC_CODE"=$4`,
            BOOK,
            TODAY,
            PARTIES.local.code,
          );
          return {
            observation: `asked "${asked}"`,
            expected: want,
            database: { billsToday: bills[0]?.n },
          };
        } finally {
          await exec(
            ctx,
            `UPDATE "RATE_MAST" SET "VCH_DATE"=$2::date WHERE tenant_id=$1 AND "VCH_DATE"::date=$3::date`,
            TODAY,
            ASIDE,
          );
        }
      },
    ),
    C(
      'g505.emptied-on-purpose-no-question',
      'T05',
      'mutation',
      'G505: when the day has a rate for the group and the operator leaves the Rate empty (a making-only bill on purpose), Save asks nothing and the bill saves the making alone.',
      async (ctx) => {
        await seed(ctx); // the day's rate for the fixture's gold group
        try {
          const page = await open(ctx);
          await h.fillLine(page, 0, {
            item: ITEMS.gold.code,
            pcs: '1',
            gross: '5',
            net: '5',
            making: '100',
          });
          await box(page, 'Rate line 1').fill(''); // emptied on purpose, if the item brought the day's rate
          const vchNo = await savedNo(page, await saveByKeys(page, 15000));
          assert.equal(await question(page).count(), 0, 'no question');
          const rows = await detail(ctx, vchNo);
          // 5 g x 100 = 500 making; no metal.
          assert.deepEqual(rows, [{ it: ITEMS.gold.code, rate: 0, amt: 0, lbr: 500 }]);
          await deleteSale(page, vchNo);
          return {
            observation: `saved without a question: ${JSON.stringify(rows)}`,
            expected: { rate: 0, amt: 0, lbr: 500 },
            database: rows,
            downstream: { deleted: vchNo },
          };
        } finally {
          await unseedRate(ctx);
        }
      },
    ),
  ];
}
