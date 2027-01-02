import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { seedDemo } from '../src/modules/ops/demoSeed.js';
import { REPORT_SLUGS } from '../src/modules/reports/reportAuthorization.js';
import { businessToday } from '../src/modules/shared/businessClock.js';

/**
 * B438: a list of one year shows that year, also in a shop with an older year under the same voucher numbers.
 *
 * One small shop is entered through the API in one year. A second company gets the same rows, and once more every row of
 * the year moved one year back. Each list of the family must then answer the same in both, but for the lists that read
 * every year on purpose, named below with the reason.
 */
const run = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
const ONE = 'reports-one-year';
const TWO = 'reports-two-years';
const PASSWORD = `Mock-${randomUUID()}`;

/** Lists that read every year on purpose. */
const ALL_YEARS: Record<string, string> = {
  'cash-book': 'opens with the balance brought forward from the earlier entries',
  'party-statement': 'the balance runs from the first entry; a period shows its own entries',
  'karigar-balances': 'metal still with the karigar, which no year end carries over',
  'karigar-statement': 'the same metal, with the pieces',
  'item-group-stock': 'tags on hand: a tag has one row, whatever its year',
  'stock-by-location': 'tags on hand',
  'stock-valuation': 'tags on hand',
  'physical-stock-verify': 'tags on hand',
  'size-movement': 'tags still in stock by size (RP_STK_MOVE)',
  'old-stock': 'the age of the tags on hand, by year and month (RP_SLPR_ZOOM, Old Stock)',
};
/** Lists this shop leaves empty, or that need a question of their own: nothing here proves them. */
const EMPTY: string[] = [
  'approval-report',
  'bill-profit',
  'branch-inout',
  'bullion-report',
  'consi-report',
  'delete-data',
  'dhiran-report',
  'dhrn-outstanding',
  'entry-check',
  'graph-report',
  'gst-report',
  'huid',
  'item-weight-levels',
  'karigar-report',
  'loan-report',
  'mfg-inout',
  'mfg-ledger',
  'mfg-lot-isurec',
  'old-gold-register',
  'order-lot-zoom',
  'order-track',
  'other-item-report',
  'point-report',
  'rate-list',
  'repair-report',
  'scheme-monthly',
  'tour-report',
  'tour-tag',
  'vp-report',
];

const today = businessToday();
const startYear = Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0);
const coYear = `${startYear}-${startYear + 1}`;
const PERIOD = `fromDate=${startYear}-04-01&toDate=${startYear + 1}-03-31`;
/** A row moved one year back; its tags get names of their own, as no shop has one tag twice. */
const back = (text: string): string =>
  text
    .replace(/"(?:MOCK|S0000)(\d)"/g, '"PAST$1"')
    .replace(/(\d{4})-(\d{4})/g, (_, a, b) => `${Number(a) - 1}-${Number(b) - 1}`)
    .replace(
      /(?<!\d)(\d{4})-(\d\d)-(\d\d)(?!\d)/g,
      (_, y, m, d) => `${Number(y) - 1}-${m}-${m === '02' && d === '29' ? '28' : d}`,
    );

run('B438: the lists of one year in a shop with two', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];
  const cookies: Record<string, string> = {};

  const tables = async (column: string): Promise<string[]> =>
    (
      await owner.$queryRawUnsafe<Array<{ table_name: string }>>(
        `SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t
            ON t.table_name=c.table_name AND t.table_schema='public' AND t.table_type='BASE TABLE'
          WHERE c.column_name=$1 AND c.table_schema='public' ORDER BY 1`,
        column,
      )
    ).map((t) => t.table_name);
  const wipe = async () => {
    for (const t of await tables('tenant_id'))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id IN ($1,$2)`, ONE, TWO);
  };
  /** The rows of ONE, changed by `change`, put into TWO. */
  const copy = async (table: string, change: (json: string) => string) => {
    const rows = await owner.$queryRawUnsafe<Array<{ j: string }>>(
      `SELECT (to_jsonb(x) || jsonb_build_object('tenant_id',$2::text))::text AS j FROM "${table}" x WHERE tenant_id=$1`,
      ONE,
      TWO,
    );
    if (!rows.length) return;
    const columns = (
      await owner.$queryRawUnsafe<Array<{ c: string }>>(
        `SELECT column_name AS c FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 AND column_name NOT IN ('row_id','id') AND is_generated='NEVER'`,
        table,
      )
    )
      .map((c) => `"${c.c}"`)
      .join(',');
    await owner.$executeRawUnsafe(
      `INSERT INTO "${table}"(${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::"${table}",$1::jsonb)`,
      `[${rows.map((r) => change(r.j)).join(',')}]`,
    );
  };
  const signIn = async (tenantId: string) => {
    process.env.APP_TENANT_ID = tenantId;
    const app = await buildApp({
      prisma: runtime,
      secret: 'mock-test-secret-not-a-real-key-000000',
    });
    apps.push(app);
    const r = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear, loginName: 'admin', password: PASSWORD },
    });
    expect(r.statusCode, r.body).toBe(200);
    cookies[tenantId] = [r.headers['set-cookie'] ?? []]
      .flat()
      .map((c) => c.split(';', 1)[0])
      .join('; ');
    return app;
  };
  const answers = async (app: (typeof apps)[number], tenantId: string, url: string) =>
    app.inject({ url, headers: { 'x-tenant-id': tenantId, cookie: cookies[tenantId]! } });

  beforeAll(async () => {
    owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
    await wipe();
    await seedDemo(owner, { seedDemo: true, demoPassword: PASSWORD, demoTenant: ONE });
    const app = await signIn(ONE);
    const post = async (url: string, payload: Record<string, unknown>) => {
      const r = await app.inject({
        method: 'POST',
        url,
        headers: {
          'x-tenant-id': ONE,
          cookie: cookies[ONE]!,
          'idempotency-key': randomUUID(),
        },
        payload,
      });
      expect(r.statusCode, `${url} ${r.body}`).toBeLessThan(300);
      return r.json();
    };
    for (const [code, name] of [
      ['SUPP01', 'MOCK SUPPLIER'],
      ['CUST02', 'MOCK CUSTOMER TWO'],
    ])
      await post('/masters/party-master', {
        code,
        name,
        group: '20',
        acType: 'A',
        gstType: 'L',
        city: 'SURAT',
        mobile: '9000000001',
      });
    const gold = { itCode: 'GOLD', pcs: 1, touch: 92 };
    const bill = (acCode: string) => ({ vchDate: today, acCode, taxRatePct: 3, interState: false });
    await post('/purchases', {
      coBook: 'PR',
      ...bill('SUPP01'),
      cashAmt: 1000,
      lines: [{ ...gold, grossWt: 120, netWt: 120, metalAmount: 700000.5 }],
    });
    await post('/purchase-returns', {
      coBook: 'PRT',
      ...bill('SUPP01'),
      lines: [{ ...gold, grossWt: 5, netWt: 5, metalAmount: 29000 }],
    });
    for (const n of [1, 2])
      await post('/stock/tag-opening', {
        coBook: 'TOP',
        vchDate: today,
        lines: [{ ...gold, tagNo: `MOCK${n}`, grossWt: 5 + n, lessWt: 0, netWt: 5 + n }],
      });
    await post('/sales', {
      coBook: 'SL',
      ...bill('CUST02'),
      cashAmt: 20000,
      lines: [
        { ...gold, grossWt: 2, netWt: 2, touch: 100, rate: 7100 },
        { itCode: 'SILVR', pcs: 2, grossWt: 50, netWt: 50, touch: 100, rate: 95 },
      ],
    });
    await post('/sales-returns', {
      coBook: 'SRT',
      coYear,
      ...bill('CUST02'),
      lines: [{ itCode: 'SILVR', pcs: 1, grossWt: 10, netWt: 10, touch: 100, rate: 95 }],
    });
    await post('/receipts', {
      coBook: 'RCT',
      vchDate: today,
      partyAc: 'CUST02',
      partyName: 'MOCK',
      amount: 5000.25,
      mode: 'cash',
    });
    await post('/contra', {
      coBook: 'CON',
      vchDate: today,
      lines: [
        { crdr: 'DR', acCode: 'BANK', amount: 300 },
        { crdr: 'CR', acCode: 'CASH', amount: 300 },
      ],
    });
    // Two lists no Lite entry fills: one row each by hand.
    await owner.$executeRawUnsafe(
      `INSERT INTO "AD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","SCHM_CODE","MEMB_CODE","MEMB_AMT","ADJ_AMT")
       VALUES ($1,'01','01',$2,'SL','00001',1,$3::date,'S1','M1',500,500)`,
      ONE,
      coYear,
      today,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "KR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","SR_NO","AC_CODE","INOUT_TYPE","ITM_FINE","ITM_PCS")
       VALUES ($1,'01','01',$2,'KRI','00001',$3::date,1,'SUPP01','O',2.5,1)`,
      ONE,
      coYear,
      today,
    );
    const yearly = new Set(await tables('CO_YEAR'));
    for (const t of await tables('tenant_id')) {
      await copy(t, (json) => json);
      if (yearly.has(t)) await copy(t, back);
    }
    await signIn(TWO);
  }, 300_000);

  afterAll(async () => {
    for (const app of apps) await app.close();
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('answers the same as the shop with that one year, for the year and for a typed period', async () => {
    const differ: string[] = [];
    const empty: string[] = [];
    for (const slug of REPORT_SLUGS)
      for (const query of ['', `?${PERIOD}`]) {
        const url = `/reports/${slug}/export.csv${query}`;
        const [one, two] = [await answers(apps[0]!, ONE, url), await answers(apps[1]!, TWO, url)];
        expect(two.statusCode, `${url} ${two.body}`).toBe(one.statusCode);
        if (
          one.statusCode !== 200 ||
          !one.body
            .split('\n')
            .slice(1)
            .some((l) => l.trim() && !l.startsWith('TOTAL'))
        )
          empty.push(slug);
        if (one.body !== two.body) differ.push(slug);
      }
    expect({ differ: [...new Set(differ)].sort(), empty: [...new Set(empty)].sort() }).toEqual({
      differ: Object.keys(ALL_YEARS).sort(),
      empty: [...EMPTY].sort(),
    });
  }, 300_000);

  it('counts a bill once and a return as a return, and asks for a tag before its image', async () => {
    const ask = async (url: string) => (await answers(apps[1]!, TWO, url)).json();
    const totals = async (slug: string) => (await ask(`/reports/${slug}`)).totals;
    const sales = await totals('sales-register');
    expect(sales.netAmt).toBe(18950);
    for (const slug of ['sales-by-item', 'sales-by-group', 'top-items'])
      expect((await totals(slug)).amount, slug).toBe(sales.netAmt);
    const hsn = await totals('hsn-summary');
    expect([hsn.taxable, hsn.tax]).toEqual([sales.netAmt, sales.taxAmt]);

    // 700,000.50 bought and 29,000 sent back; a list of purchases does not count what went back.
    const bought = await totals('purchase-register');
    expect((await totals('purchase-by-item')).amount).toBe(700000.5);
    for (const slug of ['purchase-by-party', 'monthly-purchase'])
      expect((await totals(slug)).total, slug).toBe(bought.totAmt);
    const gstr2 = await totals('gstr2');
    const sentBack = (await totals('purchase-return-register')).total;
    expect(gstr2.taxable).toBe(bought.netAmt - 29000);
    expect(gstr2.taxable + gstr2.tax).toBeCloseTo(bought.netAmt + bought.taxAmt - sentBack, 2);

    // A month without a bill shows nothing.
    const may = `fromDate=${startYear}-05-01&toDate=${startYear}-05-31`;
    for (const slug of [
      'sales-by-item',
      'sales-by-group',
      'top-items',
      'hsn-summary',
      'purchase-by-item',
      'cash-day-summary',
      'item-stock-ledger',
      'scheme-adjustments',
      'party-statement',
    ])
      expect((await ask(`/reports/${slug}?${may}`)).rows, slug).toEqual([]);
    expect(await ask(`/gst/gstr1?${may}`)).toMatchObject({ b2cs: [], hsn: [] });

    const image = await answers(apps[1]!, TWO, '/stock/tag-image');
    expect([image.statusCode, image.json().error]).toEqual([400, 'missing-tag']);
  });
});
