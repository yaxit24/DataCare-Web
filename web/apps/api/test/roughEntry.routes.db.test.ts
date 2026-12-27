import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { no5, openShop, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import { addParties, DAY1, retailDay, YEAR } from './support/wholeDayRetail.js';

/**
 * Rough handling (PRACTICAL-TEST.md, lane E8): names as shops really type them and a bill as long as a wedding order.
 * The desktop's name columns are VARCHAR (MS_OPNCOMP.cs), which turn Gujarati into question marks; the web keeps it, so it
 * must come back the same from the voucher, the print, the ledger and its CSV.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PARTY = `પટેલ "રમેશ" & Son's <b>`;
const DESCRIPTION = `દીકરીના લગ્ન; 50% now, "rest" by Dad's <i>UPI</i> \\ 100_%`;
const html = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINES = 60;
/** 1.001 g, 1.002 g ... at 6600: the item amount is rounded to the rupee (TR_SALE.cs:10788-10799). */
const lines = Array.from({ length: LINES }, (_, i) => {
  const wt = Number((1 + (i + 1) / 1000).toFixed(3));
  return { itCode: 'ORG', pcs: 1, grossWt: wt, netWt: wt, rate: 6600 };
});
const NET = lines.reduce((sum, l) => sum + Math.round(l.netWt * 6600), 0);

(enabled ? describe : describe.skip)('rough handling of a bill', () => {
  let shop: Shop;
  let vchNo = '';
  const scope = `coBook=SL&coYear=${YEAR}`;

  beforeAll(async () => {
    shop = await openShop('rough-entry', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    const books = new DayBooks(shop, { from: '2025-04-01', to: DAY1 });
    for (const step of retailDay(shop, books).slice(0, 5)) await step.run();
    await shop.exec(
      `UPDATE "AC_MAST" SET "AC_NAME"=$2,"AC_PANNO"='ABCDE1234F' WHERE tenant_id=$1 AND "AC_CODE"='CUST2'`,
      PARTY,
    );
    const saved = await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST2', vchDate: DAY1, description: DESCRIPTION },
      ...{ taxRatePct: 3, taxCode: '10', interState: false, lines },
    });
    vchNo = no5(saved.vchNo);
  }, 90_000);
  afterAll(async () => shop?.close());

  it('keeps all 60 lines in their order and posts each, the party with the whole bill', async () => {
    const stored = await shop.rows<Json>(
      `SELECT "SR_NO"::int AS sr,"ITM_NWT"::float AS wt FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    expect(stored.map((r) => r.wt)).toEqual(lines.map((l) => l.netWt));
    const legs = await shop.rows<Json>(
      `SELECT "AC_CODE" AS ac,(COALESCE("DR_AMT",0)-COALESCE("CR_AMT",0))::float AS amt FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      vchNo,
    );
    const sales = legs.filter((l) => l.ac === 'SALES').map((l) => l.amt);
    expect({ legs: sales.length, sum: sales.reduce((a, b) => a + b, 0) }).toEqual({
      legs: LINES,
      sum: -NET,
    });
    // One leg for every bill line (LEDR_KEY has SR_NO, Ac_Ledr.cs:90). GST 12242.34 makes 420320.34; the party owes whole
    // rupees and the 34 paise get no leg of their own, as on the desktop.
    expect(legs.find((l) => l.ac === 'CUST2')?.amt).toBe(420320);
    expect(legs.find((l) => l.ac === 'GST')?.amt).toBe(-12242.34);
    expect(legs).toHaveLength(LINES + 2);
  });

  it('prints every line and the names as text, never as markup', async () => {
    const r = await shop.call('GET', `/sales/${vchNo}/print?${scope}&format=html`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    expect(r.body).toContain(html(PARTY).split('&quot;')[0]);
    expect(r.body).not.toContain("Son's <b>");
    for (const l of lines) expect(r.body).toContain(l.netWt.toFixed(3));
  });

  it('gives the names back in the voucher, the ledger and its CSV', async () => {
    const view = await shop.ok('GET', `/sales/${vchNo}?${scope}`);
    expect(JSON.stringify(view)).toContain(JSON.stringify(DESCRIPTION).slice(1, -1));
    const query = `acCode=CUST2&fromDate=2025-04-01&toDate=${DAY1}&view=detail`;
    const ledger = await shop.ok('GET', `/reports/account-ledger?${query}`);
    expect(JSON.stringify(ledger)).toContain(JSON.stringify(PARTY).slice(1, -1));
    const csv = await shop.call('GET', `/reports/account-ledger/export.csv?${query}`);
    expect(csv.status).toBe(200);
    const summary = await shop.call(
      'GET',
      `/reports/account-ledger/export.csv?fromDate=2025-04-01&toDate=${DAY1}&view=summary`,
    );
    expect(summary.body).toContain(`"${PARTY.replace(/"/g, '""')}"`);
  });

  const bill = (rows: Json[], extra: Json = {}) => ({
    ...{ coBook: 'SL', acCode: 'CUST2', vchDate: DAY1, taxRatePct: 3, taxCode: '10' },
    ...{ interState: false, lines: rows, ...extra },
  });
  const line = (extra: Json = {}) => ({
    ...{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, rate: 6600 },
    ...extra,
  });
  const written = async () =>
    (
      await shop.rows<Json>(
        `SELECT (SELECT count(*)::int FROM "SL_DATA" WHERE tenant_id=$1) bills,
                (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1) legs,
                (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1) stock`,
      )
    )[0];

  it.each([
    ['a rate of 0', [line({ rate: 0 })], {}],
    ['words for a weight', [line({ netWt: 'two' })], {}],
    ['words for a rate', [line({ rate: 'abc' })], {}],
    ['words for the cash', [line()], { cashAmt: 'all' }],
    ['a weight no column holds', [line({ netWt: 1e15, grossWt: 1e15 })], {}],
    ['no lines', [], {}],
  ])('refuses %s with a reason and writes nothing', async (_name, rows, extra) => {
    const before = await written();
    const r = await shop.call('POST', '/sales', bill(rows, extra));
    expect({ status: r.status, body: r.body }).toMatchObject({ status: 400 });
    expect(JSON.parse(r.body).message ?? JSON.parse(r.body).error).toBeTruthy();
    expect(await written()).toEqual(before);
  });

  it('takes a minus line as the desktop does: it lowers the bill', async () => {
    const r = await shop.ok('POST', '/sales', bill([line(), line({ grossWt: -1, netWt: -1 })]));
    const [row] = await shop.rows<Json>(
      `SELECT "NET_AMT"::float net,"TOT_AMT"::float tot FROM "SL_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      no5(r.vchNo),
    );
    expect(row).toEqual({ net: 6600, tot: 6798 });
  });
});
