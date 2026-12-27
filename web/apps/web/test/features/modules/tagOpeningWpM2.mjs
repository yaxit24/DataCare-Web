import { removeRow, showColumns } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { addDays, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { isoOfBox } from './dateBox.mjs';
import { TENANT } from '../harness.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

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
 * - B250: a hidden Lbr% column (COL_MAST TAG_DETL) takes no item Labour %, so the tag saves LBR_PRC 0 (NextDm :8089).
 */
export function tagOpeningWpM2Cases(h) {
  const { C, openScreen, pick, grid, fillTag, save, reopen, removeVoucher, pad, OPEN_BOOK, GOLD } =
    h;
  const at1366 = async (page) => page.setViewportSize({ width: 1366, height: 768 });
  const saveNew = async (page) => {
    const response = await save(page);
    const body = await response.json();
    assert.equal(response.status(), 201, JSON.stringify(body));
    // U265: the save clears the form (TR_TAG_OPBL.cs:11133-11138) and names the saved voucher under it.
    await page.getByText(`Saved — voucher #${body.vchNo}`, { exact: false }).first().waitFor();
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
          // U265: the save clears the form; reopened, the grid carries the generated number (B34).
          await reopen(page, saved.vchNo);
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
      'wpm2.stone-typed-weight',
      'T05',
      'mutation',
      'NextDm TR_TAG_OPBL.cs:4673-4677: a stone entered by its Weight and Rate keeps the Weight, KrWt takes it, and the stone is saved with its amount; KrAWt hidden as the installer leaves it (B340)',
      (ctx) =>
        showColumns(
          ctx,
          'TAG_IDTL',
          ['KrAWt'],
          async () => {
            const { page } = await ctx.session();
            await at1366(page);
            await openScreen(page);
            await fillTag(page, 1, { gross: '10.5', touch: '91.6' });
            const stone = (field) => page.getByTestId(`tag-opening-stone-${field}-0`);
            assert.equal(await stone('karigarActWt').count(), 0);
            for (const [field, value] of [
              ['grossWt', '0.300'],
              ['rate', '3000'],
            ]) {
              await stone(field).fill(value);
              await stone(field).blur();
            }
            assert.equal(await stone('grossWt').inputValue(), '0.300');
            assert.equal(await stone('amount').inputValue(), '900.00');
            assert.equal(await grid(page, 'othAmt', 1).inputValue(), '900.00');
            const saved = await saveNew(page);
            try {
              const stored = await ctx.rows(
                `SELECT s."IT_GWT"::float gwt, s."KR_WT"::float kr, s."IT_AMT"::float amt, t."OTH_AMT"::float oth
                   FROM "BAR_DETL" t LEFT JOIN "BAR_IDTL" s ON s.tenant_id=t.tenant_id AND s."CO_BOOK"=t."CO_BOOK"
                        AND s."VCH_NO"=t."VCH_NO" AND s."TAG_NO"=t."TAG_NO"
                  WHERE t.tenant_id=$1 AND t."CO_BOOK"=$2 AND t."VCH_NO"=$3`,
                OPEN_BOOK,
                saved.vchNo,
              );
              assert.deepEqual(stored, [{ gwt: 0.3, kr: 0.3, amt: 900, oth: 900 }]);
              return {
                observation: `stored ${JSON.stringify(stored)}`,
                expected: 'Weight 0.300 x 3000 = 900.00 on the stone and on the tag',
                database: { stored },
                downstream: { voucher: saved.vchNo },
              };
            } finally {
              await removeVoucher(page, saved.vchNo);
            }
          },
          'N',
        ),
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
        const date = isoOfBox(await page.getByLabel('Date', { exact: true }).inputValue());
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
        // Four boxes that take no typing: tItName, nPcs, nitGwt and nItNwt (TR_TAG_OPBL.cs:10124-10132; OTE-002).
        const boxes = shown.locator('input[readonly]');
        const text = await boxes.evaluateAll((all) => all.map((box) => box.value));
        const want = [sum.name, String(sum.pcs), sum.gwt.toFixed(3), sum.nwt.toFixed(3)];
        assert.deepEqual(text, want);
        return { observation: text.join(' | '), expected: want };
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
      'wpm2.row-remove-sold-and-unsold',
      'T10',
      'refusal',
      'TR_TAG_OPBL.cs:7671-7730: removing a row asks "This Row Record will Removed permantley ?"; a tag another voucher issued is refused with the desktop text and the row stays; an unissued row goes with "Please Save This Voucher Then Effect...."',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '4', net: '4', touch: '91.6' });
        await fillTag(page, 2, { gross: '3', net: '3', touch: '91.6' });
        const saved = await saveNew(page);
        const [sold] = await ctx.rows(
          `SELECT "TAG_NO" tag, "VCH_SRNO" srno, "IT_CODE" it FROM "BAR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=1`,
          OPEN_BOOK,
          saved.vchNo,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
           SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR",'W2S','09901',1,"VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO",'S','-',1,4,4
             FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=1`,
          TENANT,
          OPEN_BOOK,
          saved.vchNo,
        );
        // U265: the save cleared the form; the voucher is opened again to remove its rows.
        await reopen(page, saved.vchNo);
        const asked = [];
        const onDialog = (dialog) => asked.push(dialog.message());
        page.on('dialog', onDialog);
        try {
          await removeRow(page, 1);
          const refusal = `You Cant Delete This Tag Because Tag Use in Book = W2S And VchNo = 09901 Transection....`;
          await page.getByText(refusal, { exact: true }).waitFor();
          assert.equal(
            await page.getByLabel('Tag no row 1', { exact: true }).inputValue(),
            sold.tag,
          );
          await removeRow(page, 2);
          await page
            .getByText('Please Save This Voucher Then Effect....', { exact: true })
            .waitFor();
          assert.equal(await page.getByLabel('Tag no row 2', { exact: true }).count(), 0);
          assert.deepEqual(asked, [
            'This Row Record will Removed permantley ?',
            'This Row Record will Removed permantley ?',
          ]);
          return {
            observation: `asked ${asked.length} times; sold row kept, unsold row removed`,
            expected: 'the desktop question, refusal and notice',
            database: { sold },
          };
        } finally {
          page.off('dialog', onDialog);
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='W2S'`,
            TENANT,
          );
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.book-enter-moves-on',
      'T15',
      'read-only',
      'B123, TR_TAG_OPBL.cs:11928-11935: Enter on a header box moves on; it never saves',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        let posted = 0;
        const onRequest = (r) => {
          if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/stock/tag-opening')
            posted++;
        };
        page.on('request', onRequest);
        try {
          await page.getByRole('combobox', { name: 'Configured book', exact: true }).press('Enter');
          await page.waitForTimeout(300);
          const focused = await page.evaluate(() =>
            document.activeElement?.getAttribute('aria-label'),
          );
          assert.equal(focused, 'Lot Touch');
          assert.equal(posted, 0);
          return {
            observation: `focus ${focused}, ${posted} saves`,
            expected: 'Lot Touch, no save',
          };
        } finally {
          page.off('request', onRequest);
        }
      },
    ),
    C(
      'wpm2.vch-no-and-pre-opening-date',
      'T06',
      'refusal',
      'G35, TR_TAG_OPBL.cs:10748-10753 and :10767-10778: a Vch No under two characters is refused; a date before the year opening is allowed',
      async (ctx) => {
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillVoucherNo(page, '7');
        await fillTag(page, 1, { gross: '1', net: '1', touch: '91.6' });
        const refused = await save(page);
        assert.equal(refused.status(), 400);
        await page.getByText('Please Change VchNo its Not Valid......', { exact: true }).waitFor();
        // The day before the opening of the year the shop is in (the business clock, fixtures/businessClock.mjs).
        const day = addDays(fiscalYearStart(), -1);
        await page.getByLabel('Voucher No', { exact: true }).fill('');
        await page.getByLabel('Date', { exact: true }).fill(day);
        const saved = await saveNew(page);
        try {
          const [header] = await ctx.rows(
            `SELECT "VCH_DATE"::text d FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.equal(header.d, day);
          return {
            observation: `refused '7'; saved ${saved.vchNo} on ${header.d}`,
            expected: `the desktop refusal; ${day} allowed`,
            database: { header },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.generated-tag-number',
      'T02',
      'mutation',
      'B124, TR_TAG_OPBL.cs:9696-9785, :11066-11070: a blank tag number is PR_CODE + TAG_TYPE + location + the product/type serial; TAG_SRNO, PR_CODE, TAG_TYPE, RATE_TYPE are saved',
      async (ctx) => {
        const [item] = await ctx.rows(
          `SELECT coalesce("PR_CODE",'') pr, coalesce("TAG_TYPE",'') ty, coalesce("RATE_TYPE",'') rt
             FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          GOLD,
        );
        const [last] = await ctx.rows(
          `SELECT coalesce(max("TAG_SRNO"),0)::int s FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01'
             AND "LC_CODE"='01' AND coalesce("PR_CODE",'')=$2 AND coalesce("TAG_TYPE",'')=$3`,
          item.pr,
          item.ty,
        );
        const { page } = await ctx.session();
        await at1366(page);
        await openScreen(page);
        await fillTag(page, 1, { gross: '2', net: '2', touch: '91.6' });
        const saved = await saveNew(page);
        try {
          const [row] = await ctx.rows(
            `SELECT "TAG_NO" tag, "TAG_SRNO" s, coalesce("PR_CODE",'') pr, coalesce("TAG_TYPE",'') ty,
                    coalesce("RATE_TYPE",'') rt
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.ok(row.s > last.s, `serial ${row.s} follows ${last.s}`);
          assert.equal(row.tag, `${item.pr}${item.ty}1${String(row.s).padStart(5, '0')}`);
          assert.deepEqual([row.pr, row.ty, row.rt], [item.pr, item.ty, item.rt]);
          // U265: the save cleared the form; reopened, the grid shows the generated number.
          await reopen(page, saved.vchNo);
          assert.equal(
            await page.getByLabel('Tag no row 1', { exact: true }).inputValue(),
            row.tag,
          );
          return {
            observation: JSON.stringify(row),
            expected: `${item.pr}${item.ty}1 + serial after ${last.s}`,
            database: { row },
            downstream: { shown: row.tag },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'wpm2.row-print-without-auto-save',
      'T15',
      'output',
      'TR_TAG_OPBL.cs:9112-9114, :9189-9190: with TAG_AUTO_PRINT on and auto save off, Enter on the last cell prints the saved row of an opened voucher, and nothing for an unsaved one',
      async (ctx) => {
        const before = await ctx.rows(
          `SELECT "TAG_AUTO_PRINT" p, "TAG_VCH_AUTO_SAVE" s FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "TAG_AUTO_PRINT"='Y',"TAG_VCH_AUTO_SAVE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
        );
        const { page } = await ctx.session();
        let saved;
        const prints = [];
        const onRequest = (r) => {
          if (
            r.method() === 'POST' &&
            /\/api\/stock\/tag-opening\/\d+\/print$/.test(new URL(r.url()).pathname)
          )
            prints.push(r.postDataJSON());
        };
        page.on('request', onRequest);
        try {
          await at1366(page);
          await openScreen(page);
          await fillTag(page, 1, { gross: '1.5', net: '1.5', touch: '91.6' });
          await grid(page, 'karigarName', 1).press('Enter');
          await page.waitForTimeout(500);
          assert.equal(prints.length, 0, 'an unsaved row prints nothing');
          saved = await saveNew(page);
          await reopen(page, saved.vchNo);
          const [response] = await Promise.all([
            page.waitForResponse((r) =>
              /\/api\/stock\/tag-opening\/\d+\/print$/.test(new URL(r.url()).pathname),
            ),
            grid(page, 'karigarName', 1).press('Enter'),
          ]);
          assert.equal(response.status(), 200, await response.text());
          assert.equal(prints.length, 1);
          assert.equal(prints[0].srNo, 1);
          return {
            observation: `prints ${JSON.stringify(prints)}`,
            output: { status: response.status() },
            expected: 'no print for the unsaved row, then the saved row 1',
          };
        } finally {
          page.off('request', onRequest);
          if (saved) await removeVoucher(page, saved.vchNo);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "TAG_AUTO_PRINT"=$2,"TAG_VCH_AUTO_SAVE"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
            before[0].p,
            before[0].s,
          );
        }
      },
    ),
    C(
      'wpm2.b250-hidden-lbr-pct-saves-zero',
      'T03',
      'mutation',
      "B250, final QA Q4-03: the item's Labour % fills the Lbr% cell only while that column is shown (NextDm TR_TAG_OPBL.cs:8089-8101, mSG.ColWidth(30) <> 0); COL_MAST TAG_DETL Lbr% N hides it (:5293-5306), so a gram-labour tag saves BAR_DETL LBR_PRC 0, LBR_TYPE G, LBR_RATE 450, LBR_AMT 4500 (:9207)",
      async (ctx) => {
        const exec = (sql, ...p) => ctx.owner.$executeRawUnsafe(sql, TENANT, ...p);
        const [item] = await ctx.rows(
          `SELECT coalesce("IT_LBR_RATE",0)::float rate, coalesce("LBR_PRC",0)::float prc, coalesce("RATE_TYPE",'') rt
             FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          GOLD,
        );
        assert.ok(item, 'the gold item exists');
        assert.notEqual(item.rt.toUpperCase(), 'P', 'the item is not piece-rated');
        const coSet = await ctx.rows(
          `SELECT row_id::text id, "LBR_TYPE" lt FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const columns = await ctx.rows(
          `SELECT row_id::text id, "YES_NO" yn FROM "COL_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL' AND "COL_NAME"='Lbr%'`,
        );
        await exec(
          `UPDATE "ITEM_MAST" SET "IT_LBR_RATE"=450,"LBR_PRC"=8 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          GOLD,
        );
        await exec(`UPDATE "CO_SET" SET "LBR_TYPE"='G' WHERE tenant_id=$1 AND "CO_CODE"='01'`);
        if (columns.length)
          await exec(
            `UPDATE "COL_MAST" SET "YES_NO"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL' AND "COL_NAME"='Lbr%'`,
          );
        else
          await exec(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO")
             VALUES ($1,'01','TAG_DETL','Lbr%','Lbr%','N','N')`,
          );
        const { page } = await ctx.session();
        let saved;
        try {
          await at1366(page);
          await openScreen(page);
          await fillTag(page, 1, { gross: '10', net: '10', touch: '100' });
          // The item proposal fills LbrRate 450.00 (TR_TAG_OPBL.cs:8183-8195) and the G labour follows the weight.
          const rate = grid(page, 'lbrRate', 1);
          for (let i = 0; i < 50 && (await rate.inputValue()) !== '450.00'; i++)
            await page.waitForTimeout(100);
          assert.equal(await rate.inputValue(), '450.00');
          saved = await saveNew(page);
          const [row] = await ctx.rows(
            `SELECT coalesce("LBR_PRC",0)::float prc, coalesce("LBR_TYPE",'') lt, coalesce("LBR_RATE",0)::float rate,
                    coalesce("LBR_AMT",0)::float amt, coalesce("ITM_NWT",0)::float nwt
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          // Hand-derived from the desktop row of Q4-03: LBR_PRC 0, type G, rate 450, amount 450 x 10 = 4500.
          assert.deepEqual(row, { prc: 0, lt: 'G', rate: 450, amt: 4500, nwt: 10 });
          return {
            observation: `LBR_PRC ${row.prc}, LBR_TYPE ${row.lt}, LBR_RATE ${row.rate}, LBR_AMT ${row.amt}`,
            expected: 'LBR_PRC 0, LBR_TYPE G, LBR_RATE 450, LBR_AMT 4500 (desktop Q4G00001)',
            database: { row },
            downstream: { voucher: saved.vchNo },
          };
        } finally {
          if (saved) await removeVoucher(page, saved.vchNo);
          await exec(
            `UPDATE "ITEM_MAST" SET "IT_LBR_RATE"=$3,"LBR_PRC"=$4 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            GOLD,
            item.rate,
            item.prc,
          );
          for (const r of coSet)
            await exec(
              `UPDATE "CO_SET" SET "LBR_TYPE"=$3 WHERE tenant_id=$1 AND row_id=$2::bigint`,
              r.id,
              r.lt,
            );
          if (columns.length)
            for (const r of columns)
              await exec(
                `UPDATE "COL_MAST" SET "YES_NO"=$3 WHERE tenant_id=$1 AND row_id=$2::bigint`,
                r.id,
                r.yn,
              );
          else
            await exec(
              `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='TAG_DETL' AND "COL_NAME"='Lbr%'`,
            );
        }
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
            grid(page, 'karigarName', 1).press('Enter'),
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
            observation: `Enter on KrCod, the last cell, saved ${saved.vchNo}`,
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
