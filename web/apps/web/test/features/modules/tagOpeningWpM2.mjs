import assert from 'node:assert/strict';
import { TENANT } from '../harness.mjs';

/**
 * WP-M2 cases for Tag Opening / Only Tag Entry (TR_TAG_OPBL), at 1366x768 with the screen's own controls:
 * - B33 / U29: NetWt = GrWt - LsWt (TR_TAG_OPBL.cs:6527, :6539-6546); LbrAmt by labour type once there is a labour rate
 *   (:6918-6962; .NET Math.Round half to even); weights and fine show "0.000".
 * - B34: the generated tag numbers show in the grid after the save.
 * - G34: the employee box and narration go to BAR_DATA.EMP_CODE / VCH_DESC (:10893-10894) and come back on reopen.
 * - G103 / B112: the stone grid's rows go to BAR_IDTL (:11188-11287); a tag without stones writes none.
 * - U17: Only Tag Entry shows the stock item's name and balance (pcs, gross, net up to the date, :12418-12432).
 * - U21: Item Type (Gold / Silver / All, :10137-10146) narrows the item help to that metal (:8102).
 * - U18: with CO_SET_NEW.TAG_VCH_AUTO_SAVE = 'Y', Enter on the last cell of the last row saves (:9105-9111).
 */
export function tagOpeningWpM2Cases(h) {
  const { C, openScreen, pick, grid, fillTag, save, reopen, removeVoucher, pad, OPEN_BOOK, GOLD } =
    h;
  const at1366 = async (page) => page.setViewportSize({ width: 1366, height: 768 });
  const saveNew = async (page) => {
    const response = await save(page);
    const body = await response.json();
    assert.equal(response.status(), 201, JSON.stringify(body));
    await page.getByTestId('tag-opening-loaded').waitFor();
    return { vchNo: pad(body.vchNo), tagNos: body.tagNos };
  };
  return [
    C(
      'wpm2.grid-net-labour-format',
      'T03',
      'mutation',
      'TR_TAG_OPBL.cs:6527-6546 (NetWt = GrWt - LsWt), :6918-6962 (LbrAmt by labour type), "0.000" weights (U29)',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '5.250', less: '0.250', touch: '91.6' });
        assert.equal(await grid(page, 'netWt', 1).inputValue(), '5.000');
        await page.getByTestId('tag-opening-fine-row-1').filter({ hasText: '4.580' }).waitFor();
        await grid(page, 'lbrRate', 1).fill('450');
        const saved = await saveNew(page);
        try {
          const [row] = await ctx.rows(
            `SELECT coalesce("ITM_NWT",0)::float nwt, coalesce("LBR_AMT",0)::float lbr, coalesce("LBR_TYPE",'') lt,
                    coalesce("ITM_GWT",0)::float gwt, coalesce("ITM_PCS",0)::float pcs
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          // Independent of the web: the desktop's switch on col 31 with banker's rounding of the product.
          const bankers = (x) => {
            const f = Math.floor(x);
            const d = x - f;
            return d > 0.5 + 1e-9 || (Math.abs(d - 0.5) < 1e-9 && f % 2 === 1) ? f + 1 : f;
          };
          const base =
            { P: row.pcs, N: row.nwt, K: row.nwt / 1000 }[row.lt.toUpperCase()] ?? row.gwt;
          const expectedLbr = row.lt.toUpperCase() === 'N' ? null : bankers(base * 450);
          assert.equal(row.nwt, 5);
          if (expectedLbr !== null) assert.equal(row.lbr, expectedLbr);
          else assert.ok(row.lbr > 0, 'N-type labour is figured on the net');
          return {
            observation: `net ${row.nwt}, labour type ${row.lt || '(blank)'}, labour amount ${row.lbr}`,
            expected: `net 5.000, fine 4.580, labour ${expectedLbr ?? 'net-based'}`,
            database: { row },
            downstream: { voucher: saved.vchNo },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.tag-numbers-after-save',
      'T08',
      'mutation',
      'B34: the grid shows the tag numbers the save generated (the desktop shows them and prints the label)',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '3', net: '3', touch: '91.6' });
        const saved = await saveNew(page);
        try {
          // The grid is read back after the save; wait for the reopened row to carry the number.
          const box = page.getByLabel('Tag no row 1', { exact: true });
          for (let i = 0; i < 50 && !(await box.inputValue()); i++) await page.waitForTimeout(100);
          const shown = await box.inputValue();
          assert.equal(shown, saved.tagNos[0]);
          const [stored] = await ctx.rows(
            `SELECT "TAG_NO" tag FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.equal(stored.tag, shown);
          return {
            observation: `grid shows ${shown}`,
            expected: `the stored tag ${stored.tag}`,
            database: { stored },
            downstream: { voucher: saved.vchNo },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.employee-narration',
      'T02',
      'mutation',
      'TR_TAG_OPBL.cs:10893-10894, :10405-10412: BAR_DATA.EMP_CODE and VCH_DESC are saved and reopened',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','W2E','WPM2 EMPLOYEE')`,
          TENANT,
        );
        const { page } = await ctx.session();
        let saved;
        try {
          await at1366(page);
          await openScreen(page);
          await pick(page, 'Employee Code', 'W2E');
          await page.getByLabel('Narration', { exact: true }).fill('Ring counter opening');
          await fillTag(page, 1, { gross: '2', net: '2', touch: '91.6' });
          saved = await saveNew(page);
          const [header] = await ctx.rows(
            `SELECT "EMP_CODE" e, "VCH_DESC" d FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.deepEqual(header, { e: 'W2E', d: 'Ring counter opening' });
          await reopen(page, saved.vchNo);
          assert.equal(await page.getByLabel('Employee Code', { exact: true }).inputValue(), 'W2E');
          assert.equal(
            await page.getByLabel('Narration', { exact: true }).inputValue(),
            'Ring counter opening',
          );
          return {
            observation: JSON.stringify(header),
            expected: 'W2E and the narration, shown again on reopen',
            database: { header },
            downstream: { reopened: saved.vchNo },
          };
        } finally {
          if (saved) await removeVoucher(page, saved.vchNo);
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"='W2E'`,
            TENANT,
          );
        }
      },
    ),
    C(
      'wpm2.stone-rows',
      'T05',
      'mutation',
      'TR_TAG_OPBL.cs:4704-4957 (CommPassTotal_Idtl) and :11188-11287: the stone grid works out its cells and the tag totals, BAR_IDTL holds the stone rows only (B112)',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', touch: '91.6' });
        const stone = (field) => page.getByTestId(`tag-opening-stone-${field}-0`);
        const type = async (field, value) => {
          await stone(field).fill(value);
          await stone(field).blur();
        };
        // Typed: Pcs 4, PcsWt 0.05, Con% 5, Rate 50000, Disc% 2.5, LbrRate 10. Worked out by hand from the desktop:
        // KrAWt 4 x 0.05 = 0.200; KrWt = KrAWt; Weight = KrWt (first pass, :4741-4744); ConWt 0.2 x 5 = 1.000;
        // ItAmt 50000 x 0.2 = 10000.00; DiscAmt Math.Round(10000 x 2.5 / 100) = 250.00; LbrAmt 10 x 4 = 40.00;
        // NetAmt 10000 - 250 + 40 = 9790.00; the tag takes LsWt 1.000, NetWt 10.5 - 1 = 9.500, OthAmt 9790.00.
        await type('pcs', '4');
        await type('pcsWt', '0.05');
        await type('conPct', '5');
        await type('rate', '50000');
        await type('discPct', '2.5');
        await type('lbrRate', '10');
        const shown = {
          karigarActWt: await stone('karigarActWt').inputValue(),
          karigarWt: await stone('karigarWt').inputValue(),
          grossWt: await stone('grossWt').inputValue(),
          amount: await stone('amount').inputValue(),
          discAmt: await stone('discAmt').inputValue(),
          lbrAmount: await stone('lbrAmount').inputValue(),
          netAmount: await stone('netAmount').inputValue(),
          lessWt: await grid(page, 'lessWt', 1).inputValue(),
          netWt: await grid(page, 'netWt', 1).inputValue(),
          othAmt: await grid(page, 'othAmt', 1).inputValue(),
        };
        assert.deepEqual(shown, {
          karigarActWt: '0.200',
          karigarWt: '0.200',
          grossWt: '0.200',
          amount: '10000.00',
          discAmt: '250.00',
          lbrAmount: '40.00',
          netAmount: '9790.00',
          lessWt: '1.000',
          netWt: '9.500',
          othAmt: '9790.00',
        });
        await fillTag(page, 2, { gross: '2', net: '2', touch: '91.6' });
        const saved = await saveNew(page);
        try {
          const idtl = await ctx.rows(
            `SELECT "SR_NO"::int sr, "ISR_NO"::int isr, coalesce("IT_PCS",0)::float pcs,
                    coalesce("IT_GWT",0)::float gwt, coalesce("IT_AMT",0)::float amt,
                    coalesce("IT_DISC_AMT",0)::float disc, coalesce("IT_NET_AMT",0)::float net
               FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO","ISR_NO"`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.deepEqual(idtl, [
            { sr: 1, isr: 1, pcs: 4, gwt: 0.2, amt: 10000, disc: 250, net: 9790 },
          ]);
          const [tag] = await ctx.rows(
            `SELECT coalesce("ITM_OTH_WT",0)::float ls, coalesce("ITM_NWT",0)::float nwt,
                    coalesce("OTH_AMT",0)::float oth
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=1`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.deepEqual(tag, { ls: 1, nwt: 9.5, oth: 9790 });
          return {
            observation: `grid ${JSON.stringify(shown)}; stored ${JSON.stringify({ idtl, tag })}`,
            expected:
              'the desktop stone arithmetic and tag totals; one stone row under tag 1, none under tag 2',
            database: { idtl, tag },
            downstream: { voucher: saved.vchNo },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.stock-item-header',
      'T02',
      'read-only',
      'TR_TAG_OPBL.cs:12418-12432: Only Tag Entry shows the stock item name and its pcs / gross / net up to the date',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page, { tagGen: true });
        const date = await page.getByLabel('Date', { exact: true }).inputValue();
        await pick(page, 'Stock Item Code', GOLD);
        const shown = page.getByTestId('tag-opening-stock-item');
        await shown.waitFor();
        const [sum] = await ctx.rows(
          `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_PCS" ELSE -"ITM_PCS" END),0)::float pcs,
                  coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_GWT" ELSE -"ITM_GWT" END),0)::float gwt,
                  coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_NWT" ELSE -"ITM_NWT" END),0)::float nwt,
                  (SELECT "IT_NAME" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2) name
             FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "IT_CODE"=$2
              AND "VCH_DATE" <= $3::date
              AND "CO_YEAR"=(SELECT "CO_YEAR" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
                              AND $3::date BETWEEN "OP_DATE"::date AND "CL_DATE"::date LIMIT 1)`,
          GOLD,
          date,
        );
        const text = await shown.innerText();
        const want = `${sum.name} · Pcs ${sum.pcs} · Gross ${sum.gwt.toFixed(3)} · Net ${sum.nwt.toFixed(3)}`;
        assert.ok(text.includes(want), `${text} shows ${want}`);
        return { observation: text, expected: want };
      },
    ),
    C(
      'wpm2.item-type-help',
      'T01',
      'read-only',
      'TR_TAG_OPBL.cs:10137-10146 and :8102: Item Type Silver narrows the item help to IT_TYPE S',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        assert.equal(await page.getByLabel('Item Type', { exact: true }).inputValue(), 'G');
        await page.getByLabel('Item Type', { exact: true }).selectOption('S');
        const [lookup] = await Promise.all([
          page.waitForResponse((r) => {
            const url = new URL(r.url());
            return (
              url.pathname === '/api/stock/tag-opening/items' &&
              url.searchParams.get('itType') === 'S'
            );
          }),
          page.getByLabel('Item code row 1', { exact: true }).fill(GOLD.slice(0, 1)),
        ]);
        const url = new URL(lookup.url());
        assert.equal(url.searchParams.get('itType'), 'S');
        const rows = await lookup.json();
        assert.ok(rows.every((row) => row.IT_TYPE === 'S'));
        return { observation: `lookup ${url.search}, ${rows.length} rows`, expected: 'itType=S' };
      },
    ),
    C(
      'wpm2.auto-save-last-cell',
      'T15',
      'mutation',
      'TR_TAG_OPBL.cs:9105-9111: with TAG_VCH_AUTO_SAVE = Y, Enter on the last cell of the last row saves the voucher',
      async (ctx) => {
        const before = await ctx.rows(
          `SELECT "TAG_VCH_AUTO_SAVE" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        assert.equal(before.length, 1, 'the company has one CO_SET_NEW row');
        const changed = await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "TAG_VCH_AUTO_SAVE"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
        );
        assert.equal(changed, 1);
        const { page } = await ctx.session();
        let saved;
        try {
          await at1366(page);
          await openScreen(page);
          await fillTag(page, 1, { gross: '1.5', net: '1.5', touch: '91.6' });
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'POST' &&
                new URL(r.url()).pathname === '/api/stock/tag-opening',
            ),
            grid(page, 'mrp', 1).press('Enter'),
          ]);
          const body = await response.json();
          assert.equal(response.status(), 201, JSON.stringify(body));
          saved = { vchNo: pad(body.vchNo) };
          await page.getByTestId('tag-opening-loaded').waitFor();
          const rows = await ctx.rows(
            `SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.equal(rows.length, 1);
          return {
            observation: `Enter on MRP saved ${saved.vchNo}`,
            expected: 'the auto save',
            database: { rows: rows.length },
            downstream: { voucher: saved.vchNo },
          };
        } finally {
          if (saved) await removeVoucher(page, saved.vchNo);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "TAG_VCH_AUTO_SAVE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
            before[0].v,
          );
        }
      },
    ),
  ];
}
