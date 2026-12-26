import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Tag Stock, WP-R1 (G56), over HTTP on the isolated database with forced RLS:
 *
 *  - the Counter print (RP_TAG.cs BtnDelete_Click :3254-3330): kind=counter (CntrTagStkRpt) and kind=counter-summ
 *    (CntrTagSumRpt) over the rows of the last mode, grouped by counter, product and item;
 *  - the "Zero Tag Id" check (chkZeroId_Click :10169-10185): the year's MAIN_STOCK rows of a tag (TAG_NO <> 'N') whose
 *    VCH_SRNO is 0, plus (UNION ALL) every row whose tag number has six characters or fewer: a row that fits both
 *    arms is in the list twice and counted twice in its footer, as on the desktop;
 *  - the "Tag Less 2 Time" check (Dgv_Adj_Feel :3154-3262): a tag whose '-' movements appear more than once,
 *    books APR ISU and SALES ORDER not counted, listed row by row.
 * Expected figures are written by hand from the rows seeded below.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'tag-stock-checks';
const PASSWORD = 'Tag-Stock-Checks!2026';
const SECRET = 'tag-stock-checks-test-signing-secret-thirty-two';
const YEAR = '2026-2027';
/** seedCompany opens the fiscal year around today: pin the day so the seeded year is the literal YEAR (testing.md 8.5). */
const SEEDED_ON = new Date('2026-12-01T05:00:00.000Z');

(enabled ? describe : describe.skip)('Tag Stock counter print and checks (G56)', () => {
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

  /** One BAR_DETL tag and its '+' opening movement. */
  const seedTag = async (
    tagNo: string,
    id: number,
    itCode: string,
    counter: string,
    pcs: number,
    gross: number,
    net: number,
    design: string,
    size: string,
  ) => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE",
         "IT_CODE","TAG_NO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DESIGN_NO","ITM_SIZE","DATA_TYPE")
       VALUES ($1,'01','01',$2,'TOP',$12,'2026-04-05','2026-04-05','TO',$4,$5,$6,$7,$8,$9,$3,$10,$11,'A')`,
      tenantId,
      YEAR,
      id,
      itCode,
      tagNo,
      counter,
      pcs,
      gross,
      net,
      design,
      size,
      `T${id}`,
    );
    await seedMove(
      tagNo,
      id,
      itCode,
      counter,
      '+',
      'TOP',
      `T${id}`,
      '2026-04-05',
      'TAG OPENING',
      1,
      pcs,
      gross,
      net,
    );
  };
  /** One MAIN_STOCK movement. */
  const seedMove = (
    tagNo: string,
    id: number,
    itCode: string,
    counter: string,
    sign: '+' | '-',
    book: string,
    vchNo: string,
    date: string,
    bookName: string,
    srNo: number,
    pcs: number,
    gross: number,
    net: number,
    year = YEAR,
  ) =>
    exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
         "BOOK_NAME","IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
       VALUES ($1,'01','01',$2,$3,$4,$5,$6::date,'X',$7,$8,$9,$10,$11,$12,$13,$14,$15,'A')`,
      tenantId,
      year,
      book,
      vchNo,
      srNo,
      date,
      bookName,
      itCode,
      tagNo,
      counter,
      sign,
      pcs,
      gross,
      net,
      id,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SEEDED_ON);
    try {
      await seedCompany(runtime, tenantId, '01');
    } finally {
      vi.useRealTimers();
    }
    const hash = await hashPassword(PASSWORD);
    for (const [user, print] of [
      ['tcprint', 'Y'],
      ['tclist', 'N'],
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
    // Masters: two products, three items, two counters.
    await exec(
      `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES ($1,'01','P1','JEWELLERY'),($1,'01','P2','UTENSIL')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE") VALUES
        ($1,'01','GR','Gold Ring','G','P1'),($1,'01','GC','Gold Chain','G','P1'),($1,'01','SB','Silver Bowl','S','P2')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "TABLE_MAST"(tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME") VALUES
        ($1,'01','01','C1','COUNTER ONE'),($1,'01','01','C2','COUNTER TWO')`,
      tenantId,
    );
    // Four tags in stock: COUNTER ONE holds T1 (1 pc, 2.000/1.800), T2 (2 pcs, 3.000/2.700), T3 (1 pc, 5.000/4.500);
    // COUNTER TWO holds T4 (1 pc, 10.000/9.000).
    await seedTag('TAG00001', 1, 'GR', 'C1', 1, 2, 1.8, 'D1', '7');
    await seedTag('TAG00002', 2, 'GR', 'C1', 2, 3, 2.7, 'D2', '8');
    await seedTag('TAG00003', 3, 'GC', 'C1', 1, 5, 4.5, 'D3', '9');
    await seedTag('TAG00004', 4, 'SB', 'C2', 1, 10, 9, 'D4', '1');
    // Zero Tag Id: id 0 (listed); a six-character tag number with a real id (listed by the second arm);
    // the item sentinel 'N' and another year's id 0 (not listed).
    await seedMove(
      'ZERO0001',
      0,
      'GR',
      'C1',
      '+',
      'TOP',
      'Z0001',
      '2026-04-06',
      'TAG OPENING',
      1,
      1,
      1.5,
      1.2,
    );
    await seedMove(
      'S1',
      5,
      'GR',
      'C1',
      '+',
      'TOP',
      'Z0002',
      '2026-04-06',
      'TAG OPENING',
      1,
      1,
      0.5,
      0.4,
    );
    // A row that fits both arms: id 0 and a six-character tag number. UNION ALL lists it once per arm.
    await seedMove(
      'OVER01',
      0,
      'GR',
      'C1',
      '+',
      'TOP',
      'Z0005',
      '2026-04-06',
      'TAG OPENING',
      1,
      1,
      0.25,
      0.2,
    );
    await seedMove(
      'N',
      0,
      'GR',
      'C1',
      '+',
      'TOP',
      'Z0003',
      '2026-04-06',
      'TAG OPENING',
      1,
      1,
      9,
      9,
    );
    await seedMove(
      'OLDZERO1',
      0,
      'GR',
      'C1',
      '+',
      'TOP',
      'Z0004',
      '2025-04-06',
      'TAG OPENING',
      1,
      1,
      9,
      9,
      '2025-2026',
    );
    // Tag Less 2 Time: TWICE001 (id 7) leaves by two sales; ONCE0001 (id 8) by one; APRTAG01 (id 9) by two approvals
    // and MIXED001 (id 10) by one approval and one sale: the approval book is not counted, so only TWICE001 is listed.
    for (const [tag, id] of [
      ['TWICE001', 7],
      ['ONCE0001', 8],
      ['APRTAG01', 9],
      ['MIXED001', 10],
    ] as const)
      await seedMove(
        tag,
        id,
        'GR',
        'C1',
        '+',
        'TOP',
        `O${id}`,
        '2026-04-05',
        'TAG OPENING',
        1,
        1,
        2,
        1.8,
      );
    await seedMove(
      'TWICE001',
      7,
      'GR',
      'C1',
      '-',
      'SL',
      '00010',
      '2026-04-10',
      'SALES',
      1,
      1,
      2,
      1.8,
    );
    await seedMove(
      'TWICE001',
      7,
      'GR',
      'C1',
      '-',
      'SL',
      '00011',
      '2026-04-12',
      'SALES',
      2,
      1,
      2,
      1.8,
    );
    await seedMove(
      'ONCE0001',
      8,
      'GR',
      'C1',
      '-',
      'SL',
      '00012',
      '2026-04-13',
      'SALES',
      1,
      1,
      2,
      1.8,
    );
    await seedMove(
      'APRTAG01',
      9,
      'GR',
      'C1',
      '-',
      'TUR',
      '00001',
      '2026-04-14',
      'APR ISU',
      1,
      1,
      2,
      1.8,
    );
    await seedMove(
      'APRTAG01',
      9,
      'GR',
      'C1',
      '-',
      'TUR',
      '00002',
      '2026-04-15',
      'APR ISU',
      1,
      1,
      2,
      1.8,
    );
    await seedMove(
      'MIXED001',
      10,
      'GR',
      'C1',
      '-',
      'TUR',
      '00003',
      '2026-04-14',
      'APR ISU',
      1,
      1,
      2,
      1.8,
    );
    await seedMove(
      'MIXED001',
      10,
      'GR',
      'C1',
      '-',
      'SL',
      '00013',
      '2026-04-16',
      'SALES',
      1,
      1,
      2,
      1.8,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of ['tcprint', 'tclist']) cookies.set(user, await login(user));
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const query = 'tab=stock&view=tag&fromDate=2026-04-01&toDate=2026-04-30&search=TAG000';

  it('prints take the dates in the boxes: the new To in the title, no row dated after it (RP_TAG.cs:8618, RTG-041)', async () => {
    const boxes = 'printFrom=2026-01-01&printTo=2026-01-31';
    for (const kind of ['counter', 'counter-summ', 'print', 'summ-product', 'summ-item']) {
      const url = `/reports/tag-stock/print?${kind === 'print' ? '' : `kind=${kind}&`}${query}`;
      const now = await get('tcprint', `${url}&printFrom=2026-04-01&printTo=2026-04-30`);
      expect(now.body, kind).toBe((await get('tcprint', url)).body);
      const early = await get('tcprint', `${url}&${boxes}`);
      expect(early.statusCode, early.body).toBe(200);
      expect(early.body, kind).toContain('31/01/2026');
      expect(early.body, kind).not.toContain('TAG00001');
      expect(early.body, kind).not.toContain('30/04/2026');
    }
  });

  it('Counter, detail: CntrTagStkRpt lists the tags by counter and product with item, product, counter and report totals', async () => {
    const res = await get('tcprint', `/reports/tag-stock/print?kind=counter&${query}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(String(res.headers['content-type'])).toContain('text/html');
    const html = res.body;
    expect(html).toContain('data-template="CntrTagStkRpt"');
    expect(html).toContain('Counter Wise Tag Stock As on Date 30/04/2026');
    for (const text of [
      'COUNTER ONE',
      'COUNTER TWO',
      'JEWELLERY',
      'UTENSIL',
      'TAG00001',
      'TAG00004',
    ])
      expect(html).toContain(text);
    // COUNTER ONE / JEWELLERY: 3 tags, 4 pcs, 10.000 gross, 9.000 net.
    expect(html).toMatch(
      /JEWELLERY TOTAL :<\/td><td class="num">3<\/td><td class="num">4<\/td><td class="num">10\.000<\/td><td class="num">9\.000<\/td>/,
    );
    // Report total: 4 tags, 5 pcs, 20.000 gross, 18.000 net.
    expect(html).toMatch(
      /data-row="grand-total"[^>]*><td colspan="4">TOTAL :<\/td><td class="num">4<\/td><td class="num">5<\/td><td class="num">20\.000<\/td><td class="num">18\.000<\/td>/,
    );
  });

  it('Counter, summary: CntrTagSumRpt keeps the product lines and the totals, not the tags or the item sums (CntrTagSumRpt.xml Sections 4, 8, 10, 13)', async () => {
    const res = await get('tcprint', `/reports/tag-stock/print?kind=counter-summ&${query}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).toContain('data-template="CntrTagSumRpt"');
    expect(res.body).not.toContain('TAG00001');
    expect(res.body).toMatch(
      /data-row="product"[^>]*><td colspan="4">JEWELLERY<\/td><td class="num">3<\/td><td class="num">4<\/td><td class="num">10\.000<\/td><td class="num">9\.000<\/td>/,
    );
    // Section10 (the item footer) is hidden for drill-down (Area9, G204) and Section13 (the product footer) is suppressed.
    expect(res.body).not.toContain('data-row="item-total"');
    expect(res.body).not.toContain('data-row="product-total"');
  });

  it('the Counter print needs the Print right, as the Print and Summ prints of the same route do (route policy; RP_TAG.cs:3257 tests it for Excel only)', async () => {
    expect((await get('tclist', `/reports/tag-stock/print?kind=counter&${query}`)).statusCode).toBe(
      403,
    );
  });

  it('Zero Tag Id lists the year rows with tag id 0 and the short tag numbers, never N or another year (RP_TAG.cs:10180)', async () => {
    const res = await get('tclist', '/reports/tag-stock/checks?check=zero-tag-id');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.check).toBe('zero-tag-id');
    // ORDER BY VCH_DATE, TAG_NO. OVER01 fits both arms of the UNION ALL, so it is listed twice.
    expect(body.rows.map((r: any) => [r.tagNo, r.tagId])).toEqual([
      ['OVER01', 0],
      ['OVER01', 0],
      ['S1', 5],
      ['ZERO0001', 0],
    ]);
    // The grid of the form: its column set and a footer over the rows shown (RP_TAG.cs:4916-4976), duplicates included:
    // pcs 1+1+1+1, gross 0.25+0.25+0.5+1.5, net 0.2+0.2+0.4+1.2.
    expect(body.columns.map((c: any) => c.header)).toContain('Tag Id');
    expect(body.totals).toMatchObject({ qty: 4, pcs: 4, grossWt: 2.5, netWt: 2 });
  });

  it('a row that fits only one arm of the Zero Tag Id union is listed once (id 0 with a long tag, a short tag with an id)', async () => {
    const body = (await get('tclist', '/reports/tag-stock/checks?check=zero-tag-id')).json();
    const count = (tag: string) => body.rows.filter((r: any) => r.tagNo === tag).length;
    expect([count('ZERO0001'), count('S1'), count('OVER01')]).toEqual([1, 1, 2]);
  });

  it('Zero Tag Id follows the Product selector (RP_TAG.cs:10180 B.PR_CODE)', async () => {
    const none = await get('tclist', '/reports/tag-stock/checks?check=zero-tag-id&prCode=P2');
    expect(none.json().rows).toEqual([]);
    const some = await get('tclist', '/reports/tag-stock/checks?check=zero-tag-id&prCode=P1');
    expect(some.json().rows).toHaveLength(4);
  });

  it('the checks route has a strict query: check is required and one of two, a field outside the schema never reaches the handler', async () => {
    const status = async (url: string) => (await get('tclist', url)).statusCode;
    expect(await status('/reports/tag-stock/checks?check=zero-tag-id')).toBe(200);
    expect(await status('/reports/tag-stock/checks?check=tag-less-twice')).toBe(200);
    expect(await status('/reports/tag-stock/checks?check=zero-tag-id&prCode=P1')).toBe(200);
    expect(await status('/reports/tag-stock/checks?check=zero-tag-id&dataType=A')).toBe(200);
    // Missing, unknown and badly typed values are refused with the schema's 400.
    expect(await status('/reports/tag-stock/checks')).toBe(400);
    expect(await status('/reports/tag-stock/checks?check=other')).toBe(400);
    expect(await status('/reports/tag-stock/checks?check=zero-tag-id&dataType=Z')).toBe(400);
    expect(await status('/reports/tag-stock/checks?check=zero-tag-id&prCode=')).toBe(400);
    expect(
      await status(`/reports/tag-stock/checks?check=zero-tag-id&prCode=${'P'.repeat(41)}`),
    ).toBe(400);
    // The server's schema compiler removes a field the schema does not name (Fastify's default), so a stray location,
    // tab or date is ignored: the answer is the one the plain request gets, scoped by the session.
    const plain = (await get('tclist', '/reports/tag-stock/checks?check=zero-tag-id')).json();
    for (const stray of ['lcCode=02', 'tab=in', 'fromDate=2030-01-01', 'view=item'])
      expect(
        (await get('tclist', `/reports/tag-stock/checks?check=zero-tag-id&${stray}`)).json(),
        stray,
      ).toEqual(plain);
  });

  it('Tag Less 2 Time lists each "-" movement of a tag that left twice, approvals not counted (RP_TAG.cs:3218-3262)', async () => {
    const res = await get('tclist', '/reports/tag-stock/checks?check=tag-less-twice');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.check).toBe('tag-less-twice');
    expect(body.columns.map((c: any) => c.header)).toEqual([
      'Sr',
      'TagNo',
      'TagId',
      'Book',
      'BookName',
      'VchNo',
      'VchDate',
      'RowSr',
      'ItCode',
      'TblCode',
      'GrWt',
    ]);
    // BookName is the name of the book master (BOOK_DATA.BOOK_NAME of the row's CO_BOOK, RP_TAG.cs:3226).
    const [saleBook]: Array<{ name: string }> = await owner.$queryRawUnsafe(
      `SELECT "BOOK_NAME" AS name FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' LIMIT 1`,
      tenantId,
    );
    expect(saleBook?.name).toBeTruthy();
    expect(body.rows).toEqual([
      {
        srNo: 1,
        tagNo: 'TWICE001',
        tagId: 7,
        book: 'SL',
        bookName: saleBook!.name,
        vchNo: '00010',
        vchDate: '2026-04-10',
        rowSr: 1,
        itCode: 'GR',
        tblCode: 'C1',
        grossWt: 2,
      },
      {
        srNo: 2,
        tagNo: 'TWICE001',
        tagId: 7,
        book: 'SL',
        bookName: saleBook!.name,
        vchNo: '00011',
        vchDate: '2026-04-12',
        rowSr: 2,
        itCode: 'GR',
        tblCode: 'C1',
        grossWt: 2,
      },
    ]);
  });

  it('an unknown check is a 400', async () => {
    const res = await get('tclist', '/reports/tag-stock/checks?check=everything');
    expect(res.statusCode).toBe(400);
    // The route's schema refuses it before the handler (the check is an enum of two).
    expect(res.json().message).toContain('check');
  });
});
