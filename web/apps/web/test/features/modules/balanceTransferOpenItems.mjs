import assert from 'node:assert/strict';
import {
  C,
  COMPLETE,
  button,
  exec,
  openScreen,
  runDataset,
  withNextYears,
} from './balanceTransferShared.mjs';

/**
 * Balance TrFr buttons of the open items a Lite company writes (Win(2) batch 13 C6-01): Bill Os Trfr (G207), Bill Orna
 * Isu (G208) and Item Lot Trfr (G209). In the one-database web the rows stay with their own year (a bill keeps its
 * ORNA_ISU flag) and a copy would count them twice, so each button runs the desktop selection for the closing year, writes
 * nothing and answers with the desktop's text (desktop-adaptations.md "Balance TrFr: open items in one database").
 * Expected counts come from the desktop queries written out here (BtmSchm.cs:4765, :4991, :5419), not from the web. The
 * database layer is api/test/balanceTransferOpenItems.db.test.ts.
 */
const BILL = { book: 'E2B', party: 'E2EBT1' };
const SALE = { book: 'E2O', no: 'BT0001' };
const LOT = { book: 'E2L', lot: 'E2ELOT1', item: 'E2EBI' };

/** BtmSchm.cs:4765 for the closing year's database: bills of the company and location with BILL_AMT − (ΣREC + ΣKASAR) > 0. */
const desktopOpenBills = async (ctx, current) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM (
         SELECT 1 FROM "BILL_OS_DATA" a
          WHERE a.tenant_id=$1 AND a."CO_CODE"='01' AND a."LC_CODE"='01' AND a."CO_YEAR" <= $2
          GROUP BY a."BILL_LC", a."BILL_YRCD", a."BILL_DBCD", a."BILL_NO", a."BILL_HD_VCH_NO", a."BILL_AMT"
         HAVING a."BILL_AMT" - (sum(a."REC_AMT") + sum(a."KASAR_AMT")) > 0) t`,
      current,
    )
  )[0].n;
/** Every BILL_OS_DATA row of the tenant, to show that a press writes nothing. */
const billRows = (ctx) =>
  ctx.rows(
    `SELECT md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) h, count(*)::int n
       FROM "BILL_OS_DATA" t WHERE t.tenant_id=$1`,
  );

async function seedBills(ctx, current, clDate) {
  // An unpaid 2,500.00 of a 4,000.00 bill, and a bill paid in full: one open bill.
  for (const [no, amt, rec] of [
    ['BT001', 4000, 1500],
    ['BT002', 900, 900],
  ])
    await exec(
      ctx,
      `INSERT INTO "BILL_OS_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
          "INOUT_TYPE","ENTRY_TYPE","BOOK_NAME","AC_CODE","BILL_AMT","REC_AMT","KASAR_AMT","BILL_LC","BILL_YRCD","BILL_DBCD",
          "BILL_NO","BILL_HD_VCH_NO","DATA_TRFR","DATA_TYPE")
       VALUES ($1,'01','01',$2,$3,$4,1,$5::date,'SL','O','O','SALES',$6,$7,$8,0,'01',$2,$3,$4,$4,'N','A')`,
      current,
      BILL.book,
      no,
      clDate,
      BILL.party,
      amt,
      rec,
    );
}
const dropBills = (ctx) =>
  exec(ctx, `DELETE FROM "BILL_OS_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, BILL.book);

/** BtmSchm.cs:4991 for the closing year's database: SL_DATA of the company and location with ORNA_ISU = 'N'. */
const desktopPendingOrnament = async (ctx, current) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "SL_DATA" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"='01' AND a."LC_CODE"='01' AND a."ORNA_ISU"='N' AND a."CO_YEAR" <= $2`,
      current,
    )
  )[0].n;
/** Every SL_DATA and SL_DETL row of the tenant, to show that a press writes nothing. */
const saleRows = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT md5(coalesce(string_agg(t::text, E'\n' ORDER BY t::text), '')) FROM "SL_DATA" t WHERE t.tenant_id=$1)
           || (SELECT md5(coalesce(string_agg(t::text, E'\n' ORDER BY t::text), '')) FROM "SL_DETL" t WHERE t.tenant_id=$1) h`,
    )
  )[0].h;
/** A sale bill of the session year whose ornament is not issued (ORNA_ISU 'N', TR_SALE.cs:15316-15324), with one line. */
async function seedPendingSale(ctx, current, clDate) {
  await exec(
    ctx,
    `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","ORNA_ISU","TOT_AMT")
     VALUES ($1,'01','01',$2,$3,$4,$5::date,$6,'N',1000)`,
    current,
    SALE.book,
    SALE.no,
    clDate,
    BILL.party,
  );
  await exec(
    ctx,
    `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","BOOK_NAME","VCH_DATE")
     VALUES ($1,'01','01',$2,$3,$4,1,'E2EBI','SALES',$5::date)`,
    current,
    SALE.book,
    SALE.no,
    clDate,
  );
}
async function dropPendingSale(ctx) {
  for (const table of ['SL_DETL', 'SL_DATA'])
    await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, SALE.book);
}
/**
 * BtmSchm.cs:5419 for the closing year's database: lots of the company and location with Σ ±IT_PCS > 0 up to the closing
 * date, of the session's data type unless it is C (a blank type read as A, the web's recorded reading).
 */
const desktopOpenLots = async (ctx, current, clDate, dataType) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM (
         SELECT 1 FROM "LOT_DETL" a
          WHERE a.tenant_id=$1 AND a."CO_CODE"='01' AND a."LC_CODE"='01' AND a."CO_YEAR" <= $2 AND a."VCH_DATE" <= $3::date
            ${dataType === 'A' || dataType === 'B' ? `AND coalesce(nullif(btrim(a."DATA_TYPE"),''),'A')='${dataType}'` : ''}
          GROUP BY a."LOT_NO", a."IT_CODE", a."IT_TYPE"
         HAVING sum(CASE WHEN a."IT_SIGN"='+' THEN a."IT_PCS" ELSE -a."IT_PCS" END) > 0) t`,
      current,
      clDate,
    )
  )[0].n;
const lotRows = async (ctx) =>
  (
    await ctx.rows(
      `SELECT md5(coalesce(string_agg(t::text, E'\n' ORDER BY t::text), '')) h FROM "LOT_DETL" t WHERE t.tenant_id=$1`,
    )
  )[0].h;
/** A lot of the session year: 5 pieces in, 2 made into tags, 3 left (Ac_Stock PrKr_Lot / StkAdj_Lot rows). */
async function seedLot(ctx, current, clDate) {
  for (const [no, sign, pcs, gwt] of [
    ['BTL01', '+', 5, 25],
    ['BTL02', '-', 2, 10],
  ])
    await exec(
      ctx,
      `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
          "INOUT_TYPE","ENTRY_TYPE","BOOK_NAME","LOT_NO","IT_CODE","IT_TYPE","IT_PCS","IT_GWT","IT_NWT","IT_SIGN","DATA_TYPE")
       VALUES ($1,'01','01',$2,$3,$4,1,$5::date,'PUR','I','L','PURCHASE',$6,$7,'G',$8,$9,$9,$10,'A')`,
      current,
      LOT.book,
      no,
      clDate,
      LOT.lot,
      LOT.item,
      pcs,
      gwt,
      sign,
    );
}
const dropLot = (ctx) =>
  exec(ctx, `DELETE FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, LOT.book);
const ornaSetting = async (ctx) =>
  (
    await ctx.rows(
      `SELECT "OS_BILL_ORNA_ISU" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    )
  )[0]?.v ?? null;
const setOrnaSetting = (ctx, value) =>
  exec(
    ctx,
    `UPDATE "CO_SET_NEW" SET "OS_BILL_ORNA_ISU"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    value,
  );

export const openItemCases = [
  C(
    'bill-os.count-and-write-nothing',
    'T07',
    'mutation',
    'BtmSchm.cs:4651-4671 btnBillOs_Click runs without a question; :4765 the bills still owed; :4849 "Process Are Complete...."; G207: the open bills keep their year in the one database and listOpenBills reads every year, so nothing is copied',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedBills(ctx, current, clDate);
        try {
          const expected = await desktopOpenBills(ctx, current);
          assert.ok(expected >= 1, 'the seeded unpaid bill is open');
          const [before] = await billRows(ctx);
          await openScreen(page);
          const box = await button(page, 'Bill Os Trfr').boundingBox();
          assert.ok(box && box.x + box.width <= 1366, `within 1366 px: ${JSON.stringify(box)}`);
          const { dialogs, response } = await runDataset(page, 'Bill Os Trfr');
          assert.deepEqual(dialogs, [], 'Bill Os Trfr asks nothing');
          assert.equal(response.status(), 200, await response.text());
          const body = await response.json();
          assert.equal(body.rows, 0);
          assert.equal(body.open, expected);
          assert.equal(body.toYear, next[0].year);
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          const [after] = await billRows(ctx);
          assert.deepEqual(after, before, 'no BILL_OS_DATA row is written or removed');
          await ctx.shot(page, 'balance-transfer-bill-os');
          return {
            observation: `no question; ${body.open} open bill(s) counted; "${COMPLETE}"; BILL_OS_DATA unchanged (${after.n} rows)`,
            expected: { open: expected, rowsWritten: 0 },
            database: { billOsRows: after.n },
            downstream: { open: body.open },
          };
        } finally {
          await dropBills(ctx);
        }
      });
    },
  ),
  C(
    'bill-orna-isu.count-and-write-nothing',
    'T07',
    'mutation',
    "BtmSchm.cs:1664-1672, :1903 the button is never hidden (Load only shows it for OS_BILL_ORNA_ISU 'N', :2081-2084); :4987-4991 no question, the bills with ORNA_ISU 'N'; :4995 the caption, no message box; G208: the bills keep their year and flag in the one database, so nothing is copied",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const setting = await ornaSetting(ctx);
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedPendingSale(ctx, current, clDate);
        try {
          // A company that tracks no ornament issue (Y) sees the button as well.
          await setOrnaSetting(ctx, 'Y');
          const expected = await desktopPendingOrnament(ctx, current);
          assert.ok(expected >= 1, 'the seeded bill is pending');
          const before = await saleRows(ctx);
          await openScreen(page);
          const box = await button(page, 'Bill Orna Isu').boundingBox();
          assert.ok(box && box.x + box.width <= 1366, `within 1366 px: ${JSON.stringify(box)}`);
          const { dialogs, response } = await runDataset(page, 'Bill Orna Isu');
          assert.deepEqual(dialogs, [], 'Bill Orna Isu asks nothing');
          assert.equal(response.status(), 200, await response.text());
          const body = await response.json();
          assert.equal(body.rows, 0);
          assert.equal(body.open, expected);
          assert.equal(body.toYear, next[0].year);
          await page.getByText('Orna Isu Panding', { exact: true }).waitFor();
          assert.equal(await page.getByText(COMPLETE, { exact: true }).count(), 0);
          assert.equal(
            await saleRows(ctx),
            before,
            'no SL_DATA or SL_DETL row is written or removed',
          );
          await ctx.shot(page, 'balance-transfer-bill-orna-isu');
          return {
            observation: `shown with OS_BILL_ORNA_ISU 'Y'; no question; ${body.open} pending bill(s) counted; caption "Orna Isu Panding", no completion box; SL_DATA and SL_DETL unchanged`,
            expected: { open: expected, rowsWritten: 0 },
            database: { pending: expected },
            downstream: { open: body.open },
          };
        } finally {
          await setOrnaSetting(ctx, setting);
          await dropPendingSale(ctx);
        }
      });
    },
  ),
  C(
    'item-lot.count-and-write-nothing',
    'T07',
    'mutation',
    'BtmSchm.cs:5415-5419 btnLotTrfr_Click runs without a question and reads the lots with pieces left; :5443 "Process Are Complete...."; G209: the lot helps read LOT_DETL of every year (stockAdjustLots), so no LOTOP opening is copied',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      return withNextYears(ctx, page, 1, async ({ current, clDate, next }) => {
        await seedLot(ctx, current, clDate);
        try {
          const { dataType } = await (await page.request.get('/api/me')).json();
          const expected = await desktopOpenLots(ctx, current, clDate, dataType);
          assert.ok(expected >= 1, 'the seeded lot has pieces left');
          const before = await lotRows(ctx);
          await openScreen(page);
          const box = await button(page, 'Item Lot Trfr').boundingBox();
          assert.ok(box && box.x + box.width <= 1366, `within 1366 px: ${JSON.stringify(box)}`);
          const { dialogs, response } = await runDataset(page, 'Item Lot Trfr');
          assert.deepEqual(dialogs, [], 'Item Lot Trfr asks nothing');
          assert.equal(response.status(), 200, await response.text());
          const body = await response.json();
          assert.equal(body.rows, 0);
          assert.equal(body.open, expected);
          assert.equal(body.toYear, next[0].year);
          await page.getByText(COMPLETE, { exact: true }).waitFor();
          assert.equal(await lotRows(ctx), before, 'no LOT_DETL row is written or removed');
          await ctx.shot(page, 'balance-transfer-item-lot');
          return {
            observation: `no question; ${body.open} open lot(s) counted (session data type ${dataType}); "${COMPLETE}"; LOT_DETL unchanged`,
            expected: { open: expected, rowsWritten: 0 },
            database: { openLots: expected },
            downstream: { open: body.open },
          };
        } finally {
          await dropLot(ctx);
        }
      });
    },
  ),
];
