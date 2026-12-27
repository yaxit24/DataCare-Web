import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json, Shop } from './support/wholeDay.js';
import { NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E4, masters in use: a master changed or deleted while vouchers use it. After every change the rows of
 * all vouchers must be as they were, and every report must be the same but for what it reads from the master today, as the
 * desktop's queries join it (names, group and product of an item, Hsn, tax rate, city).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';
const PARTY = '100201';
const RANGE = `fromDate=2025-04-01&toDate=${DAY2}`;
const report = (name: string, modes: string[], key = 'mode') =>
  modes.map((m) => `/reports/${name}?${key}=${m}&${RANGE}`);
const SALES = report('sales-report', [
  ...['report', 'register', 'item', 'group', 'employee', 'with-order', 'wh-sales', 'wh-summ'],
  ...['emp-wh-sales', 'counter'],
]);
const PURCHASE = report('purchase-report', ['report', 'register', 'item', 'group']);
const ORDER = report('order-report', [
  ...['report', 'advance', 'adjust', 'with-bill', 'pending', 'summary'],
]);
const APPROVAL = report('approval-report', ['issue', 'return', 'pending', 'inout', 'summary']);
const GSTR1 = report('gst-report', ['B2CS', 'CDNUR', 'HSN', 'DOCS'], 'view=gstr1&section');
const GSTR3B = `/reports/gst-report?view=gstr3b&${RANGE}`;
const [B2CS, CDNUR, HSN] = GSTR1 as [string, string, string];
const OPEN_B2CS =
  '/reports/gst-report?view=gstr1&section=B2CS&fromDate=2026-04-01&toDate=2027-03-31';
const TAG = report('tag-stock', ['stock', 'in', 'out'], 'tab');
const STOCK = `/reports/stock-report?${RANGE}`;
const LEDGER = `/reports/account-ledger?${RANGE}`;
const PARTY_LEDGER = `/reports/account-ledger?view=detail&acCode=${PARTY}&${RANGE}`;
const CASH = `/reports/cash-book?partyCode=CASH&${RANGE}`;
const BILL = '/sales/00004?coBook=SL';
const REPORTS = [
  ...[...SALES, ...PURCHASE, ...ORDER, ...APPROVAL, ...GSTR1, ...TAG],
  ...[GSTR3B, STOCK, LEDGER, PARTY_LEDGER, CASH, BILL],
];

/** A bill's line keeps the text written on it, which a wholesale report prints (RP_ALL.cs:8857): a new name does not reach it. */
const KEPT = (url: string, from: string | RegExp) =>
  from === 'GOLD ORNAMETNS' && (url === BILL || /mode=wh-/.test(url));

(enabled ? describe : describe.skip)('Masters in use', () => {
  let shop: Shop;
  let tables: string[] = [];
  const get = async (url: string): Promise<string> => {
    const r = await shop.call('GET', url);
    expect(r.status, `${url}: ${r.body.slice(0, 200)}`).toBe(200);
    return r.body;
  };
  const read = async (urls: string[]): Promise<Record<string, string>> => {
    const out: Record<string, string> = {};
    for (const url of urls) out[url] = await get(url);
    return out;
  };
  /** Every row of every table that is no master. */
  const vouchers = async () => {
    const out: Record<string, string[]> = {};
    for (const table of tables)
      out[table] = (
        await shop.rows<{ j: string }>(
          `SELECT (to_jsonb(x) - 'row_id')::text j FROM "${table}" x WHERE tenant_id=$1`,
        )
      )
        .map((r) => r.j)
        .sort();
    return out;
  };
  const change = async (master: string, code: string, patch: Json) => {
    const url = `/masters/${master}-master/${code}`;
    const { version, values, ...now } = await shop.ok('GET', url);
    return shop.ok('PUT', url, { ...now, ...values, ...patch, expectedVersion: version });
  };
  const drop = async (master: string, code: string) => {
    const url = `/masters/${master}-master/${code}`;
    const { version } = await shop.ok('GET', url);
    const r = await shop.call('DELETE', `${url}?expectedVersion=${version}`);
    return [r.status, JSON.parse(r.body).message];
  };
  /** Runs a change and gives the reports that read otherwise afterwards; the vouchers must not have moved. */
  const differs = async (work: () => Promise<unknown>, from?: string | RegExp, to = '') => {
    const [rows, before] = [await vouchers(), await read(REPORTS)];
    await work();
    expect(await vouchers()).toEqual(rows);
    const after = await read(REPORTS);
    const plain = (text: string) => JSON.stringify(JSON.parse(text), null, 1).split('\n').sort();
    if (from)
      for (const url of REPORTS)
        expect(plain(after[url]!), url).toEqual(
          plain(KEPT(url, from) ? before[url]! : before[url]!.replaceAll(from, to)),
        );
    return REPORTS.filter((url) => after[url] !== before[url]);
  };
  const bill = (extra: Json = {}) => ({
    ...{ coBook: 'SL', acCode: PARTY, acName: 'Meena', empCode: '002', vchDate: DAY2 },
    ...{ taxRatePct: 3, taxCode: '10', interState: false, cashAmt: 1000 },
    lines: [{ itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, rate: 6600 }],
    ...extra,
  });
  /** The bill opened and saved again as it is, like the screen does it. */
  const saveAgain = async (extra: Json = {}) => {
    const { version, interState } = await shop.ok('GET', BILL);
    const r = await shop.call(
      'PUT',
      BILL,
      bill({ interState, expectedVersion: version, ...extra }),
    );
    return { ...(JSON.parse(r.body) as Json), status: r.status } as Json;
  };

  beforeAll(async () => {
    shop = await openEveryWayShop('masters-in-use');
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    const all = await shop.rows<{ t: string }>(
      `SELECT DISTINCT table_name t FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id' AND $1::text IS NOT NULL`,
    );
    tables = all
      .map((r) => r.t)
      .filter((t) => !/_MAST(_SRNO)?$|LOG|AUDIT|SESSION|OUTBOX|IDEMP|RATE_/i.test(t));
    expect(tables).toEqual(
      expect.arrayContaining(['SL_DATA', 'SL_DETL', 'AC_DATA', 'MAIN_STOCK', 'TAX_DATA']),
    );
    await shop.ok('POST', '/masters/employee-master', { code: '002', name: 'RAVI' });
    await shop.ok('POST', '/masters/party-master', {
      ...{ code: PARTY, name: 'MEENA', group: '20', acType: 'A', gstType: 'L', city: 'SURAT' },
    });
    await shop.ok('POST', '/sales', bill());
  }, 240_000);
  afterAll(async () => shop?.close());

  it('an item renamed: old bills keep their rows, every list of goods shows the new name', async () => {
    const seen = await differs(
      () => change('item', 'ORG', { name: 'BANGLES' }),
      'GOLD ORNAMETNS',
      'BANGLES',
    );
    expect(seen).toEqual(expect.arrayContaining([SALES[0], PURCHASE[0], ORDER[0], STOCK, TAG[0]]));
    expect(seen).not.toEqual(expect.arrayContaining([LEDGER]));
  }, 120_000);

  it('a product, a group and an employee renamed: only their bands change', async () => {
    const band = (list: string[], key: string) => list.find((u) => u.includes(`=${key}&`));
    expect(
      await differs(
        () => change('product', 'OR', { name: 'JEWELS' }),
        /(:"(?:OR )?)ORNAMENTS"/g,
        '$1JEWELS"',
      ),
    ).toEqual(expect.arrayContaining([band(SALES, 'item'), ...TAG]));
    expect(await differs(() => change('group', 'GO', { name: 'YELLOW' }))).toEqual([
      band(SALES, 'group'),
      band(PURCHASE, 'group'),
    ]);
    expect(
      await differs(
        () => change('employee', '002', { name: 'RAVI TWO', user: '' }),
        'RAVI',
        'RAVI TWO',
      ),
    ).toEqual([band(SALES, 'employee')]);
  }, 120_000);

  it('a party renamed: the ledger shows the new name, the bill the name written on it', async () => {
    const seen = await differs(() => change('party', PARTY, { name: 'SITA' }), 'MEENA', 'SITA');
    expect(seen).toEqual(expect.arrayContaining([LEDGER, PARTY_LEDGER]));
    expect(await get(BILL)).toContain('"acName":"Meena"');
    expect(await get(SALES[0]!)).toContain('"Meena"');
  }, 120_000);

  it('the Hsn of a group goes to its items and to the Hsn list of old bills', async () => {
    expect(await differs(() => change('group', 'GO', { hsn: '7113' }))).toEqual([HSN]);
    expect((await shop.ok('GET', '/masters/item-master/ORG')).hsn).toBe('7113');
    expect(await get(HSN)).toContain('"hsn":"7113"');
  }, 120_000);

  it('the rate of an old day changed: no bill and no report moves', async () => {
    const rate = {
      ...{ date: DAY1, goldRate: 80000, silverRate: 999, rows: [{ grCode: 'GO', rate: 70000 }] },
    };
    expect(await differs(() => shop.ok('POST', '/daily-rate', rate))).toEqual([]);
  }, 120_000);

  it('an address changed and deleted: no voucher and no report moves', async () => {
    const card = { code: '010001', name: 'MEENA', city: 'SURAT', mobile: '9000000011' };
    await shop.ok('POST', '/masters/address-master', card);
    expect(await differs(() => change('address', '010001', { city: 'BHUJ' }))).toEqual([]);
    expect(
      await differs(async () => expect((await drop('address', '010001'))[0]).toBe(200)),
    ).toEqual([]);
  }, 120_000);

  it('the F1 lists show the new names', async () => {
    const list = async (kind: string, code: string) =>
      (JSON.parse(await get(`/lookup/${kind}?q=&help=Y`)) as Json[]).find((r) => r.code === code)
        ?.name;
    expect(await list('items', 'ORG')).toBe('BANGLES');
    expect(await list('accounts', PARTY)).toBe('SITA');
    expect(await list('employees', '002')).toBe('RAVI TWO');
  });

  it('what vouchers use is not deleted, with the texts of the desktop', async () => {
    const refusals = async () => [
      await drop('item', 'ORG'),
      await drop('group', 'GO'),
      await drop('product', 'OR'),
      await drop('party', PARTY),
      await drop('employee', '001'),
    ];
    let got: unknown;
    expect(await differs(async () => (got = await refusals()))).toEqual([]);
    expect(got).toEqual([
      [400, "You Can't Delete Record This Item Use in Transaction...."],
      [400, 'You Cant Delete Record This Group Code Use in Item Master....'],
      [400, 'You Cant Delete Record This Product Use in Itme Master....'],
      [400, "You Can't Delete Record This Party Code Use in Transection...."],
      [400, 'You Cant Delete Record, This Empoyee Is Default Empoyee....'],
    ]);
  }, 120_000);

  it('an employee with bills is deleted without a word; the bills keep the code and can be saved', async () => {
    const seen = await differs(async () => expect((await drop('employee', '002'))[0]).toBe(200));
    expect(seen).toEqual([SALES.find((u) => u.includes('=employee&'))]);
    expect((await saveAgain()).status).toBe(200);
    expect(JSON.parse(await get(BILL)).empCode).toBe('002');
  }, 120_000);

  it('the Gst Type of a party changed: its old bill asks for the party again, then takes the new type (U354)', async () => {
    await change('party', PARTY, { gstType: 'I' });
    const again = await saveAgain();
    expect([again.status, again.message]).toEqual([
      400,
      'The Gst Type of this party is not the one of this voucher. Enter the party again, then save.',
    ]);
    expect(await saveAgain({ interState: true })).toMatchObject({
      status: 200,
      totals: { igst: 198, cgst: 0, sgst: 0, total: 6798 },
    });
    await change('party', PARTY, { gstType: 'L' });
    expect((await saveAgain({ interState: false })).status).toBe(200);
  }, 120_000);

  it('a closed year keeps the tax rate and the Gst Type of its bills, the open year reads the masters (B334)', async () => {
    const closed = async () => {
      const out = await read([...GSTR1, GSTR3B]);
      for (const doc of ['gstr1', 'gstr2', 'gstr3'])
        out[doc] = await get(`/reports/gst-report/print?doc=${doc}&${RANGE}&format=html`);
      return out;
    };
    const rates = async (url: string) =>
      [...(await get(url)).matchAll(/"rate":"([\d.]+)"/g)].map((m) => m[1]);
    const before = await closed();
    await change('tax', '10', { pct: 5 });
    await change('party', PARTY, { gstType: 'I' });
    expect(await closed()).toEqual(before);
    await shop.openYear(NEXT);
    expect(await rates(OPEN_B2CS)).toEqual(['5.00']);
    await shop.openYear(YEAR);
    await change('party', PARTY, { gstType: 'L' });
    await change('tax', '10', { pct: 3 });
    expect(await closed()).toEqual(before);
  }, 120_000);

  it('a tax with bills deleted: the Gst return keeps the bills at their rate (B332)', async () => {
    const rates = async (url: string) =>
      [...(await get(url)).matchAll(/"rate":"([\d.]+)"/g)].map((m) => m[1]);
    const before = [await rates(B2CS), await rates(CDNUR)];
    expect(before.map((r) => [...new Set(r)])).toEqual([['3.00'], ['3.00']]);
    // Only the name of the tax goes from the opened bill.
    expect(await differs(async () => expect((await drop('tax', '10'))[0]).toBe(200))).toEqual([
      BILL,
    ]);
    expect([await rates(B2CS), await rates(CDNUR)]).toEqual(before);
    // The open year has no other source than the bill's own rows once the tax is gone.
    await shop.openYear(NEXT);
    expect(await rates(OPEN_B2CS)).toEqual(['3.00']);
    await shop.openYear(YEAR);
    expect(await saveAgain()).toMatchObject({
      ...{ status: 400, message: 'tax code is not configured: 10' },
    });
  }, 120_000);

  it('the print of a voucher someone else deleted is answered in words (B333)', async () => {
    for (const url of [
      ...['/sales/00099/print?coBook=SL', '/purchases/00099/print?coBook=PR'],
      ...['/sales-returns/00099/print?coBook=346', '/purchase-returns/00099/print?coBook=PRT'],
      ...['/wholesale-sales/00099/print?coBook=WHS', '/contra/00099/print?coBook=CON'],
      ...['/order-cancel/00099/print?coBook=ORC', '/fine-jv/00099/print?coBook=FJV'],
      ...['/tour/00099/print?coBook=TUR', '/tour/return/00099/print?coBook=TRR'],
      ...['/stock/stock-adjust/00099/print?coBook=SAJ', '/stock/tag-cancel/00099/print?coBook=TGC'],
    ]) {
      const r = await shop.call('GET', url);
      expect([400, 404], `${url}: ${r.status} ${r.body.slice(0, 200)}`).toContain(r.status);
    }
  });
});
