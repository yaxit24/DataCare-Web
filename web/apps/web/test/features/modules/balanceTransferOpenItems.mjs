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
 * Balance TrFr buttons of the open items a Lite company writes (Win(2) batch 13 C6-01): Bill Os Trfr (G207). In the
 * one-database web the rows stay with their own year and the readers the desktop's copy feeds read every year, so the
 * button runs the desktop selection for the closing year, writes nothing and answers with the desktop text
 * (desktop-adaptations.md "Balance TrFr: Bill Os"). Expected counts come from the desktop query written out here
 * (BtmSchm.cs:4765), not from the web. The database layer is api/test/balanceTransferOpenItems.db.test.ts.
 */
const BILL = { book: 'E2B', party: 'E2EBT1' };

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
];
