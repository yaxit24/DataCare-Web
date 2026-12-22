import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The Summ print of Report -> Tag Stock over HTTP (desktop RP_TAG `BtnSumm_Click` :8755-8850, G206). `Stk_Insert()`
 * copies the tag rows of the grid on screen (:8523), so the print follows the last mode button, not always the stock;
 * "Product Wise Group Report" Yes prints TagStkSummRpt (product > group > item), No TagStkItemSumRpt (item type >
 * item). Figures are summed by hand from the seven tags seeded below; the Stock Tag footer is the independent check
 * the plan asks for ("totals equal the Stock Tag footer").
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'tag-stock-summ-routes';
const PASSWORD = 'Tag-Stock-Summ!2026';
const SECRET = 'tag-stock-summ-routes-test-signing-secret-32chars';
const YEAR = '2026-2027';

/** [tag, item, pcs, gross, net, stock date]: the stock the desktop's seed B would show for these items. */
const TAGS: Array<[string, string, number, number, number, string]> = [
  ['T1', 'GR', 2, 5, 4.8, '2026-04-05'],
  ['T2', 'GR', 1, 3, 2.9, '2026-04-06'],
  ['T3', 'GR', 1, 2, 1.9, '2026-05-10'],
  ['T4', 'GC', 1, 6, 5.8, '2026-04-05'],
  ['T5', 'CN', 1, 10, 9.99, '2026-04-07'],
  ['T6', 'SB', 3, 30, 29, '2026-04-05'],
  ['T7', 'SB', 1, 10, 9.5, '2026-05-12'],
];

(enabled ? describe : describe.skip)('Tag Stock Summ print over HTTP (G206)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies = new Map<string, string>();
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string): Promise<string> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const setCookie = response.headers['set-cookie'];
    return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const get = (user: string, url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: cookies.get(user) ?? '' } });
  const rowsOf = (html: string, kind: string): string[][] =>
    [...html.matchAll(new RegExp(`<tr data-row="${kind}"[^>]*>(.*?)</tr>`, 'gs'))].map((m) =>
      [...m[1]!.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((c) => c[1]!),
    );
  const kindsOf = (html: string): string[] =>
    [...html.matchAll(/<tr data-row="([a-z-]+)"/g)].map((m) => m[1]!);

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    const hash = await hashPassword(PASSWORD);
    for (const [user, print] of [
      ['summprint', 'Y'],
      ['summlist', 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES ($1,'01',$2,$3,'USER','N','N',$4,'N')`,
        tenantId,
        user,
        hash,
        print,
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Desktop','Tag Stock','Y','N','N',$3)`,
        tenantId,
        user,
        print,
      );
    }
    for (const [code, name] of [
      ['P1', 'JEWELLERY'],
      ['P2', 'UTENSIL'],
    ])
      await exec(
        `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES ($1,'01',$2,$3)`,
        tenantId,
        code,
        name,
      );
    for (const [code, name, type] of [
      ['G1', 'GOLD ORNAMENTS', 'G'],
      ['G2', 'GOLD COINS', 'G'],
      ['G3', 'SILVER WARE', 'S'],
    ])
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","SALE_AC","PURC_AC","HSN_CODE")
         VALUES ($1,'01',$2,$3,$4,'GO','SALES','PURCHASE','7113')`,
        tenantId,
        code,
        name,
        type,
      );
    for (const [code, name, type, pr, gr] of [
      ['GR', 'Gold Ring', 'G', 'P1', 'G1'],
      ['GC', 'Gold Chain', 'G', 'P1', 'G1'],
      ['CN', 'Gold Coin', 'G', 'P1', 'G2'],
      ['SB', 'Silver Bowl', 'S', 'P2', 'G3'],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","GR_CODE") VALUES ($1,'01',$2,$3,$4,$5,$6)`,
        tenantId,
        code,
        name,
        type,
        pr,
        gr,
      );
    let id = 0;
    for (const [tagNo, item, pcs, gross, net, date] of TAGS) {
      id += 1;
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE","BOOK_NAME",
           "IT_CODE","TAG_NO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
         VALUES ($1,'01','01',$2,'TOP',$3,$4::date,$11::text,'TO','TAG OPENING',$5,$6,'C1',$7,$8,$9,$10::float8,'A')`,
        tenantId,
        YEAR,
        `0${id}000`,
        date,
        item,
        tagNo,
        pcs,
        gross,
        net,
        900000000 + id,
        date,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TYPE","BOOK_NAME",
           "IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
         VALUES ($1,'01','01',$2,'TOP',$3,$4::date,'TO','TAG OPENING',$5,$6,'C1','+',$7,$8,$9,$10::float8,'A')`,
        tenantId,
        YEAR,
        `0${id}000`,
        date,
        item,
        tagNo,
        pcs,
        gross,
        net,
        900000000 + id,
      );
    }
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of ['summprint', 'summlist']) cookies.set(user, await login(user));
  }, 120_000);

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const stock = 'tab=stock&view=tag&fromDate=2026-04-01&toDate=2026-05-31';

  it('Yes prints TagStkSummRpt: product > group > item with the sums of every level', async () => {
    const res = await get('summprint', `/reports/tag-stock/print?${stock}&kind=summ-product`);
    expect(res.statusCode, res.body).toBe(200);
    const html = res.body;
    expect(html).toContain('data-template="TagStkSummRpt"');
    expect(html).toContain('Tag Wise Stock Summary As on Date 31/05/2026');
    expect(kindsOf(html)).toEqual([
      'product', // JEWELLERY
      'group', // GOLD ORNAMENTS
      'item', // GC
      'item', // GR
      'group-total',
      'group', // GOLD COINS
      'item', // CN
      'group-total',
      'product-total',
      'product', // UTENSIL
      'group', // SILVER WARE
      'item', // SB
      'group-total',
      'product-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'product')).toEqual([['JEWELLERY'], ['UTENSIL']]);
    expect(rowsOf(html, 'group')).toEqual([['GOLD ORNAMENTS'], ['GOLD COINS'], ['SILVER WARE']]);
    // Ring: T1 (2 pcs, 5.000, 4.800) + T2 (1, 3.000, 2.900) + T3 (1, 2.000, 1.900); Bowl: T6 (3, 30, 29) + T7 (1, 10, 9.5).
    expect(rowsOf(html, 'item')).toEqual([
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['GR', 'Gold Ring', '3', '4', '10.000', '9.600'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['SB', 'Silver Bowl', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'group-total')).toEqual([
      ['', '4', '5', '16.000', '15.400'],
      ['', '1', '1', '10.000', '9.990'],
      ['', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'product-total')).toEqual([
      ['JEWELLERY TOTAL :', '5', '6', '26.000', '25.390'],
      ['UTENSIL TOTAL :', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'grand-total')).toEqual([['TOTAL :', '7', '10', '66.000', '63.890']]);
  });

  it('the totals equal the Stock Tag footer of the same query (the plan Verify line)', async () => {
    const footer = (await get('summprint', `/reports/tag-stock?${stock}`)).json().totals;
    expect(footer).toMatchObject({ qty: 7, pcs: 10, grossWt: 66, netWt: 63.89 });
    for (const kind of ['summ-product', 'summ-item']) {
      const html = (await get('summprint', `/reports/tag-stock/print?${stock}&kind=${kind}`)).body;
      expect(rowsOf(html, 'grand-total'), kind).toEqual([
        [
          'TOTAL :',
          String(footer.qty),
          String(footer.pcs),
          footer.grossWt.toFixed(3),
          footer.netWt.toFixed(3),
        ],
      ]);
    }
  });

  it('No prints TagStkItemSumRpt: item type > item, "Gold TOTAL :" and "TOTAL :"', async () => {
    const res = await get('summprint', `/reports/tag-stock/print?${stock}&kind=summ-item`);
    expect(res.statusCode, res.body).toBe(200);
    const html = res.body;
    expect(html).toContain('data-template="TagStkItemSumRpt"');
    expect(kindsOf(html)).toEqual([
      'item-type',
      'item',
      'item',
      'item',
      'item-type-total',
      'item-type',
      'item',
      'item-type-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'item-type')).toEqual([['Gold'], ['Silver']]);
    // Inside Gold the items run by name: Gold Chain, Gold Coin, Gold Ring.
    expect(rowsOf(html, 'item')).toEqual([
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['GR', 'Gold Ring', '3', '4', '10.000', '9.600'],
      ['SB', 'Silver Bowl', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'item-type-total')).toEqual([
      ['Gold TOTAL :', '5', '6', '26.000', '25.390'],
      ['Silver TOTAL :', '2', '4', '40.000', '38.500'],
    ]);
  });

  it('follows the last mode button, not always the stock (Stk_Insert copies the grid on screen, RP_TAG.cs:8523)', async () => {
    // In Tag for May: the creation rows dated 01/05 to 31/05 are T3 (Ring) and T7 (Bowl). A stale view=item in the
    // query is ignored: the print is built from the tag rows.
    const html = (
      await get(
        'summprint',
        `/reports/tag-stock/print?tab=in&view=item&fromDate=2026-05-01&toDate=2026-05-31&kind=summ-product`,
      )
    ).body;
    expect(rowsOf(html, 'item')).toEqual([
      ['GR', 'Gold Ring', '1', '1', '2.000', '1.900'],
      ['SB', 'Silver Bowl', '1', '1', '10.000', '9.500'],
    ]);
    expect(rowsOf(html, 'grand-total')).toEqual([['TOTAL :', '2', '2', '12.000', '11.400']]);
    // Stock as on 30/04: T3 and T7 are not in yet.
    const april = (
      await get(
        'summprint',
        `/reports/tag-stock/print?tab=stock&view=tag&fromDate=2026-04-01&toDate=2026-04-30&kind=summ-item`,
      )
    ).body;
    expect(rowsOf(april, 'item')).toEqual([
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['GR', 'Gold Ring', '2', '3', '8.000', '7.700'],
      ['SB', 'Silver Bowl', '1', '3', '30.000', '29.000'],
    ]);
  });

  it('keeps the grid filters: an It Type narrows the print (Gold only)', async () => {
    const html = (
      await get('summprint', `/reports/tag-stock/print?${stock}&itType=G&kind=summ-item`)
    ).body;
    expect(rowsOf(html, 'item-type')).toEqual([['Gold']]);
    expect(rowsOf(html, 'grand-total')).toEqual([['TOTAL :', '5', '6', '26.000', '25.390']]);
  });

  it('needs the Print right like the other prints (the List right alone is refused)', async () => {
    for (const kind of ['summ-product', 'summ-item'])
      expect(
        (await get('summlist', `/reports/tag-stock/print?${stock}&kind=${kind}`)).statusCode,
        kind,
      ).toBe(403);
  });

  it('Print, Tag Wise, is TagStkRpt: product > group headers, one line per tag, unlabelled group sums, TOTAL (G121)', async () => {
    const res = await get('summprint', `/reports/tag-stock/print?${stock}`);
    expect(res.statusCode, res.body).toBe(200);
    const html = res.body;
    expect(html).toContain('data-template="TagStkRpt"');
    expect(html).toContain('Tag Wise Stock As on Date 31/05/2026');
    expect([...html.matchAll(/<th(?: [^>]*)?>(.*?)<\/th>/g)].map((m) => m[1])).toEqual([
      'TagNo',
      'Design',
      'Size',
      'Item Name',
      'Tag Pcs',
      'Item Pcs',
      'Gross  Wt',
      'Net  Wt',
    ]);
    expect(kindsOf(html)).toEqual([
      'product', // JEWELLERY
      'group', // GOLD ORNAMENTS: GC then GR (item code order), tags ascending
      'tag',
      'tag',
      'tag',
      'tag',
      'group-total',
      'group', // GOLD COINS
      'tag',
      'group-total',
      'product-total',
      'product', // UTENSIL
      'group', // SILVER WARE
      'tag',
      'tag',
      'group-total',
      'product-total',
      'grand-total',
    ]);
    expect(rowsOf(html, 'tag').map((r) => [r[0], r[3], r[4], r[5], r[6], r[7]])).toEqual([
      ['T4', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['T1', 'Gold Ring', '1', '2', '5.000', '4.800'],
      ['T2', 'Gold Ring', '1', '1', '3.000', '2.900'],
      ['T3', 'Gold Ring', '1', '1', '2.000', '1.900'],
      ['T5', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['T6', 'Silver Bowl', '1', '3', '30.000', '29.000'],
      ['T7', 'Silver Bowl', '1', '1', '10.000', '9.500'],
    ]);
    // G1: 1+2+1+1 = 5 pcs, 6+5+3+2 = 16, 5.8+4.8+2.9+1.9 = 15.4; G2 1 / 10 / 9.99; G3 4 / 40 / 38.5
    expect(rowsOf(html, 'group-total').map((r) => r.slice(1))).toEqual([
      ['5', '16.000', '15.400'],
      ['1', '10.000', '9.990'],
      ['4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'product-total')).toEqual([
      ['JEWELLERY TOTAL :', '6', '26.000', '25.390'],
      ['UTENSIL TOTAL :', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'grand-total')).toEqual([['TOTAL :', '10', '66.000', '63.890']]);
  });

  it('Print in Tag Summ is TagItmSumm: item-type groups with their sums, the grid rows and TOTAL (G122)', async () => {
    const res = await get(
      'summprint',
      `/reports/tag-stock/print?${stock.replace('view=tag', 'view=item')}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const html = res.body;
    expect(html).toContain('data-template="TagItmSumm"');
    expect(html).toContain('Tag Wise Stock Summary As on Date 31/05/2026');
    expect(kindsOf(html)).toEqual([
      'item-type',
      'item',
      'item',
      'item',
      'item-type',
      'item',
      'grand-total',
    ]);
    // Gold: 1 + 1 + 3 tags = 5, pcs 1 + 1 + 4 = 6, gross 6 + 10 + 10 = 26, net 5.8 + 9.99 + 9.6 = 25.39
    expect(rowsOf(html, 'item-type')).toEqual([
      ['Gold', '5', '6', '26.000', '25.390'],
      ['Silver', '2', '4', '40.000', '38.500'],
    ]);
    // the grid's order (by item name): Gold Chain, Gold Coin, Gold Ring
    expect(rowsOf(html, 'item')).toEqual([
      ['GC', 'Gold Chain', '1', '1', '6.000', '5.800'],
      ['CN', 'Gold Coin', '1', '1', '10.000', '9.990'],
      ['GR', 'Gold Ring', '3', '4', '10.000', '9.600'],
      ['SB', 'Silver Bowl', '2', '4', '40.000', '38.500'],
    ]);
    expect(rowsOf(html, 'grand-total')).toEqual([['TOTAL :', '7', '10', '66.000', '63.890']]);
    expect((await get('summlist', `/reports/tag-stock/print?${stock}`)).statusCode).toBe(403);
  });

  it('tag Wt Change is the TagWtChangSplit page with no line, for the dates alone (RP_TAG.cs:10188-10241, U153)', async () => {
    const url = '/reports/tag-stock/print?kind=wt-change&fromDate=2026-04-01&toDate=2026-05-31';
    const res = await get('summprint', url);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).toContain('data-template="TagWtChangSplit"');
    expect(res.body).toContain('Tag Weight Change Report From 01/04/2026 To 31/05/2026');
    expect(kindsOf(res.body)).toEqual(['grand-total']);
    expect(rowsOf(res.body, 'grand-total')).toEqual([['GRAND TOTAL :', '', '', '', '', '']]);
    expect((await get('summlist', url)).statusCode).toBe(403);
    expect((await get('summprint', url.replace('2026-04-01', 'x'))).statusCode).toBe(400);
  });
});
