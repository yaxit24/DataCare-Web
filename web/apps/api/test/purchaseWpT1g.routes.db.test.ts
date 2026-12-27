import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { accountCheck } from '../src/modules/utilities/accountRefresh.js';
import { stockCheck } from '../src/modules/utilities/stockRefresh.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { tenantTables } from './support/tenantSnapshot.js';

/**
 * WP-T1G (G200): several tags under one Purchase line, the TR_PURC tag grid. Every expected value is derived from the
 * desktop source on the case, never from the web's output.
 *
 * Example of the Win(2) lab (C2 spec, voucher 041/00006) at location 01: item ORG (PR_CODE OR, TAG_TYPE G), Pcs 2, GrWt
 * 15.5, Touch 91.6 -> Fine 14.198, Rate 6000 -> ItAmt 85,188, L Type G, LRate 100 -> LAmt 1,550, TotAmt 86,738; tag rows
 * GrWt 10 and 5.5, Counter 001, LbrRate 100. The store already holds ORG serial 3, so the tags are ORG + '1' (Val of
 * location 01, TR_PURC.cs:11296-11300) + 00004 / 00005.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t1g-purchase-db';
const PASSWORD = 'WpT1g-Purchase-Tags!2026';
const SECRET = 'wp-t1g-purchase-tag-grid-route-test-signing-secret';
const LOGIN = 'buyert1g';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-05-10`;
const TAG = { tblCode: '001', pcs: 1, labourType: 'G', labourRate: 100 };
const LINE = {
  itCode: 'ORG',
  pcs: 2,
  grossWt: 15.5,
  netWt: 15.5,
  touch: 91.6,
  rate: 6000,
  labourType: 'G',
  labourRate: 100,
};
const TAGGED = {
  ...LINE,
  tags: [
    { ...TAG, grossWt: 10 },
    { ...TAG, grossWt: 5.5 },
  ],
};

(enabled ? describe : describe.skip)('WP-T1G purchase tag grid (G200)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T = Array<Record<string, any>>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const wipe = async () => {
    for (const table of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const purchase = (book: string, lines: unknown[], extra: Record<string, unknown> = {}) => ({
    coBook: book,
    acCode: 'SUPT1',
    vchDate: DAY,
    taxRatePct: 3,
    interState: false,
    lines,
    ...extra,
  });
  const create = async (url: string, payload: unknown) => {
    const saved = await call('POST', url, payload);
    expect(saved.statusCode, saved.body).toBe(201);
    return String(saved.json().vchNo).padStart(5, '0');
  };
  const rows = (table: string, book: string, vchNo: string, order = '"SR_NO"') =>
    query(
      `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY ${order}`,
      tenantId,
      book,
      vchNo,
    );
  const setFlag = async (table: 'CO_SET' | 'CO_SET_NEW', column: string, value: string) => {
    const updated = await exec(
      `UPDATE "${table}" SET "${column}"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      value,
    );
    if (!updated)
      await exec(
        `INSERT INTO "${table}"(tenant_id,"CO_CODE","${column}") VALUES ($1,'01',$2)`,
        tenantId,
        value,
      );
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','T1','WPT1 GOLD','SALES','PURCHASE')`,
      tenantId,
    );
    // The template company has ORG and 999 (desktop-template ITEM_MAST); they are replaced with known product codes.
    await exec(
      `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE" IN ('ORG','999')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE","TAG_TYPE","RATE_TYPE")
       VALUES ($1,'01','ORG','WPT1G ORNAMENT','G','T1','OR','G','G'),($1,'01','999','WPT1G FINE','G','T1','FN','G','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPT1','WPT1 SUPPLIER','L','40')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
       VALUES ($1,'01','E07','WPT1 CLERK',$2)`,
      tenantId,
      LOGIN,
    );
    // TP: a TAG PURCHASE book (TR_PURC_HM, MDI_FORM.cs:8540-8541), which has no tag grid.
    for (const [from, to, main, type] of [['PR', 'TP', 'TAG PURCHASE', 'T']] as const) {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
           "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
         SELECT tenant_id,"CO_CODE","LC_CODE",$3::text,'WP-T1 '||$3::text,$3::text,$4::text,"BOOK_INOUT",'Y',"BOOK_TBL_NAME",$5::text
           FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        from,
        to,
        main,
        type,
      );
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
         SELECT tenant_id,"CO_CODE","LC_CODE",$3::text,"SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT"
           FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        from,
        to,
      );
    }
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Transaction','Purchase Invoice','Y','Y','Y','Y'),
             ($1,'01','01',$2,'Purchase','Purchase Return','Y','Y','Y','Y')`,
      tenantId,
      LOGIN,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  }, 60_000);

  beforeEach(async () => {
    for (const table of await tenantTables(owner)) {
      const cols = (await owner.$queryRawUnsafe(
        `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name='VCH_NO'`,
        table,
      )) as unknown[];
      if (cols.length && table !== 'BOOK_DATA' && table !== 'BOOK_DETL')
        await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    }
    // SRNO_MAST has no VCH_NO: the tags' own rows (B235) go here, the counter row (blank TAG_NO) stays.
    await exec(
      `DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND coalesce("TAG_NO",'')<>''`,
      tenantId,
    );
    await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'Y');
    await setFlag('CO_SET_NEW', 'EMP_AS_USER', 'N');
    await setFlag('CO_SET', 'EMP_CODE_MANDATORY', 'N');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const tagRows = (vchNo: string, book = 'PR') => rows('BAR_DETL', book, vchNo);
  const stockRows = (vchNo: string) => rows('MAIN_STOCK', 'PR', vchNo, '"SR_NO","ISR_NO"');
  /** A stored ORG tag of serial 3 from an earlier voucher, so NewTagNo continues at 4 (TR_PURC.cs:11225-11228). */
  const seedSerial = () =>
    exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO",
         "PR_CODE","TAG_TYPE","TAG_SRNO") VALUES ($1,'01','01',$2,'OLD','00001',1,'ORG','ORG100003','OR','G',3)`,
      tenantId,
      YEAR,
    );
  const pick = (r: Record<string, any>, cols: string[]) =>
    cols.map((c) => (typeof r[c] === 'object' && r[c] !== null ? Number(r[c]) : r[c]));
  const numCols = (r: Record<string, any>, cols: string[]) => cols.map((c) => Number(r[c]));

  it('G200: one PR_DETL row WITH_STOCK N, a BAR_DETL and a MAIN_STOCK row per tag (TR_PURC.cs:13149-13401, Ac_Stock.cs:140-142)', async () => {
    await seedSerial();
    const vchNo = await create('/purchases', purchase('PR', [TAGGED]));
    const detail = await rows('PR_DETL', 'PR', vchNo);
    expect(detail).toHaveLength(1);
    // :13176 TAG_NO '' on PR_DETL; :13161-13164 WITH_STOCK N; the line's own amounts are untouched by its tags.
    expect(pick(detail[0]!, ['TAG_NO', 'WITH_STOCK', 'LBR_TYPE'])).toEqual(['', 'N', 'G']);
    expect(numCols(detail[0]!, ['ITM_FINE', 'ITM_AMT', 'LBR_AMT', 'TOT_AMT'])).toEqual([
      14.198, 85188, 1550, 86738,
    ]);
    const tags = await tagRows(vchNo);
    // :13348-13390. Fine = NetWt (Touch hidden, :9764); KR_NET_WT = NetWt (:9545); LbrAmt = Round(GrWt x 100).
    expect(
      tags.map((t) => [
        Number(t.SR_NO),
        t.TAG_NO,
        Number(t.TAG_SRNO),
        t.PR_CODE,
        t.TAG_TYPE,
        t.TBL_CODE,
        t.IT_CODE,
        t.LBR_TYPE,
        ...numCols(t, ['ITM_PCS', 'ITM_GWT', 'ITM_NWT', 'ITM_FINE', 'KR_NET_WT', 'KR_FINE']),
        ...numCols(t, ['ITM_TOUCH', 'LBR_RATE', 'LBR_AMT', 'ITM_RATE', 'ITM_AMT']),
      ]),
    ).toEqual([
      [1, 'ORG100004', 4, 'OR', 'G', '001', 'ORG', 'G', 1, 10, 10, 10, 10, 10, 0, 100, 1000, 0, 0],
      [
        2,
        'ORG100005',
        5,
        'OR',
        'G',
        '001',
        'ORG',
        'G',
        1,
        5.5,
        5.5,
        5.5,
        5.5,
        5.5,
        0,
        100,
        550,
        0,
        0,
      ],
    ]);
    expect(tags.every((t) => String(t.STK_DATE).slice(0, 10) === DAY)).toBe(true);
    const ids = tags.map((t) => Number(t.VCH_SRNO));
    expect(new Set(ids).size).toBe(2);
    // Purc_Stk: no loose row for the WITH_STOCK N line (:140); one SR_NO 2 row per tag, ISR_NO = BAR_DETL.SR_NO (:142).
    const stock = await stockRows(vchNo);
    expect(
      stock.map((s) => [
        Number(s.SR_NO),
        Number(s.ISR_NO),
        s.TAG_NO,
        Number(s.VCH_SRNO),
        s.TBL_CODE,
        s.TR_TYPE,
        s.ITM_SIGN,
        ...numCols(s, [
          'ITM_QTY',
          'ITM_GWT',
          'ITM_NWT',
          'ITM_FINE',
          'KR_NWT',
          'KR_FINE',
          'LBR_AMT',
        ]),
      ]),
    ).toEqual([
      [2, 1, 'ORG100004', ids[0], '001', 'P', '+', 1, 10, 10, 10, 10, 10, 1000],
      [2, 2, 'ORG100005', ids[1], '001', 'P', '+', 1, 5.5, 5.5, 5.5, 5.5, 5.5, 550],
    ]);
    // :13304 the grid holds weight, so the tags' BAR_DATA header is written.
    expect(await rows('BAR_DATA', 'PR', vchNo, '"VCH_NO"')).toHaveLength(1);
    // The next voucher continues the series (ORG100006); another product starts its own (FNG100001).
    const next = await create(
      '/purchases',
      purchase('PR', [
        {
          ...TAGGED,
          tags: [
            { ...TAG, grossWt: 1 },
            { ...TAG, itCode: '999', grossWt: 2 },
          ],
        },
      ]),
    );
    expect((await tagRows(next)).map((t) => t.TAG_NO)).toEqual(['ORG100006', 'FNG100001']);
  });

  it('G200: the ledger and day book of a tagged line equal those of the same line without tags (Purc_Ledr reads PR_DETL only)', async () => {
    const plain = await create('/purchases', purchase('PR', [{ ...LINE, withStock: 'N' }]));
    const tagged = await create('/purchases', purchase('PR', [TAGGED]));
    const legs = async (vchNo: string) =>
      (await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"')).map((r) => [
        String(r.LEDR_KEY).slice(-2),
        r.AC_CODE,
        Number(r.DR_AMT ?? 0),
        Number(r.CR_AMT ?? 0),
      ]);
    expect(await legs(tagged)).toEqual(await legs(plain));
    const head = async (vchNo: string) =>
      numCols((await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"'))[0]!, [
        'NET_AMT',
        'TAX_AMT',
        'TOT_AMT',
      ]);
    expect(await head(tagged)).toEqual(await head(plain));
    expect(await head(tagged)).toEqual([86738, 2602.14, expect.any(Number)]);
  });

  it('G200: LsWt, the L Types and a typed LbrAmt follow CommPassTotal (TR_PURC.cs:9706-9722, :9960-10020)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [
        {
          ...LINE,
          tags: [
            { ...TAG, grossWt: 5.5, lessWt: 0.5, labourType: 'N' }, // net 5 x 100
            { ...TAG, pcs: 2, grossWt: 3, labourType: 'P' }, // 2 pcs x 100
            { ...TAG, grossWt: 2.345, labourType: 'G', labourRate: 50 }, // 117.25 -> 117 (banker's)
            {
              ...TAG,
              grossWt: 1,
              labourRate: 0,
              labourAmount: 75,
              cost: 900,
              mrp: 1500,
              krCode: 'K1',
            },
          ],
        },
      ]),
    );
    const tags = await tagRows(vchNo);
    expect(
      tags.map((t) => [
        ...numCols(t, ['ITM_GWT', 'ITM_OTH_WT', 'ITM_NWT', 'KR_NET_WT', 'ITM_FINE', 'LBR_AMT']),
        t.LBR_TYPE,
      ]),
    ).toEqual([
      [5.5, 0.5, 5, 5, 5, 500, 'N'], // KrNwt = NetWt with a typed LsWt too (B281)
      [3, 0, 3, 3, 3, 200, 'P'],
      [2.345, 0, 2.345, 2.345, 2.345, 117, 'G'],
      [1, 0, 1, 1, 1, 75, 'G'],
    ]);
    expect(
      pick(tags[3]!, ['KR_NAME']).concat(numCols(tags[3]!, ['KR_COST', 'ITM_MRP', 'TAG_COST'])),
    ).toEqual(['K1', 900, 1500, 0]);
    // Ac_Stock.cs:142 copies KR_COST and ITM_MRP onto the stock row.
    const stock = await stockRows(vchNo);
    expect(numCols(stock[3]!, ['KR_COST', 'ITM_MRP', 'NET_AMT'])).toEqual([900, 1500, 0]);
  });

  it('G200: reopen hands the tags back under their line; an unchanged save keeps every row and tag id; edit and delete', async () => {
    await seedSerial();
    const vchNo = await create(
      '/purchases',
      purchase('PR', [TAGGED, { ...LINE, itCode: '999', tags: [{ ...TAG, grossWt: 3 }] }]),
    );
    const before = (await tagRows(vchNo)).map((t) => [
      Number(t.SR_NO),
      t.TAG_NO,
      Number(t.VCH_SRNO),
    ]);
    const opened = await call('GET', `/purchases/${vchNo}?coBook=PR`);
    expect(opened.statusCode, opened.body).toBe(200);
    const view = opened.json();
    expect(view.lines.map((l: any) => (l.tags ?? []).map((t: any) => t.tagNo))).toEqual([
      ['ORG100004', 'ORG100005'],
      ['FNG100001'],
    ]);
    const saved = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('PR', view.lines),
      expectedVersion: view.version,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(
      (await tagRows(vchNo)).map((t) => [Number(t.SR_NO), t.TAG_NO, Number(t.VCH_SRNO)]),
    ).toEqual(before);
    expect((await stockRows(vchNo)).map((s) => [Number(s.ISR_NO), s.TAG_NO])).toEqual(
      before.map(([sr, tag]) => [sr, tag]),
    );
    // Edit: the second ORG tag removed; TR_PURC deletes and rewrites the voucher's BAR_DETL (:13298).
    const again = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const lines = again.lines.map((l: any, i: number) =>
      i === 0 ? { ...l, tags: l.tags.slice(0, 1) } : l,
    );
    const edited = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('PR', lines),
      expectedVersion: again.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await tagRows(vchNo)).map((t) => [Number(t.SR_NO), t.TAG_NO])).toEqual([
      [1, 'ORG100004'],
      [2, 'FNG100001'],
    ]);
    expect((await stockRows(vchNo)).map((s) => s.TAG_NO)).toEqual(['ORG100004', 'FNG100001']);
    // Delete refused while a tag is sold (TR_PURC.cs:13824-13849), then removes BAR_DETL, MAIN_STOCK and BAR_DATA.
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","IT_CODE",
         "TAG_NO","VCH_SRNO","ITM_SIGN") VALUES ($1,'01','01',$2,'SL','00009',1,1,'ORG','ORG100004',$3,'-')`,
      tenantId,
      YEAR,
      before[0]![2],
    );
    const version = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;
    const refused = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain(
      'You Cant Delete This Voucher Because  Tag Use in Sales Transection....',
    );
    await exec(`DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='SL'`, tenantId);
    const removed = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    for (const table of ['BAR_DETL', 'MAIN_STOCK', 'BAR_DATA', 'PR_DETL'])
      expect(await rows(table, 'PR', vchNo, '"VCH_NO"'), table).toHaveLength(0);
  });

  it('B235: each saved tag gets its SRNO_MAST row beside the counter; edit rewrites, delete removes (NextDm TR_PURC.cs:13052-13055, :13462)', async () => {
    await seedSerial();
    const tagSerials = () =>
      query(
        `SELECT "TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE" FROM "SRNO_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND coalesce("TAG_NO",'')<>''
          ORDER BY "TAG_NO"`,
        tenantId,
      );
    const counters = () =>
      query(
        `SELECT "TAG_SRNO"::int t FROM "SRNO_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND coalesce("TAG_NO",'')=''`,
        tenantId,
      );
    const [start] = await counters();
    const vchNo = await create('/purchases', purchase('PR', [TAGGED]));
    const ids = (await tagRows(vchNo)).map((t) => [t.TAG_NO, String(Number(t.VCH_SRNO))]);
    // The counter handed out the two tag ids (nextTagNoTx) and is still the one blank-TAG_NO row.
    expect(await counters()).toEqual([{ t: start!.t + 2 }]);
    expect(ids).toEqual([
      ['ORG100004', String(start!.t + 1)],
      ['ORG100005', String(start!.t + 2)],
    ]);
    // :13054: TAG_SRNO = Mid(VCH_SRNO, 7, 6), the six-digit serial of the desktop id (:8765-8772); VCH_SRNO [51];
    // TAG_NO [3]; IT_CODE [2].
    const expected = ids.map(([tagNo, id]) => ({
      TAG_SRNO: id!.padStart(6, '0'),
      VCH_SRNO: id,
      TAG_NO: tagNo,
      IT_CODE: 'ORG',
    }));
    expect(await tagSerials()).toEqual(expected);
    // An unchanged edit keeps the tag ids; :13052 deletes each row by TAG_SRNO + TAG_NO before inserting it, so none
    // is doubled.
    const view = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const same = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('PR', view.lines),
      expectedVersion: view.version,
    });
    expect(same.statusCode, same.body).toBe(200);
    expect(await tagSerials()).toEqual(expected);
    // The second tag removed from the grid: the save loop never reaches it, so its row stays, as on the desktop.
    const again = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const edited = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase(
        'PR',
        again.lines.map((l: any) => ({ ...l, tags: l.tags.slice(0, 1) })),
      ),
      expectedVersion: again.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await tagSerials()).toEqual(expected);
    expect(await counters()).toEqual([{ t: start!.t + 2 }]);
    // PUR-260: the photographs of the two tags. The delete removes the one of the tag still on the voucher.
    for (const [tagNo, id] of ids) {
      await exec(
        `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES")
         VALUES ($1,'01','01','TAG',$2,$3,'T','image/png',1,decode('00','hex'))`,
        tenantId,
        tagNo,
        Number(id),
      );
      await exec(
        `INSERT INTO "TAG_IMAGE_DATA"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IMAGE_TYPE")
         VALUES ($1,'01','01',$2,$3,'T')`,
        tenantId,
        tagNo,
        Number(id),
      );
    }
    // Delete: :13462 removes each tag of the voucher by VCH_SRNO + TAG_NO; the counter stays.
    const version = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;
    const removed = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await tagSerials()).toEqual([expected[1]]);
    expect(await counters()).toEqual([{ t: start!.t + 2 }]);
    expect(
      await query(`SELECT "ENTITY_KEY" t FROM "ENTITY_IMAGE" WHERE tenant_id=$1`, tenantId),
    ).toEqual([{ t: 'ORG100005' }]);
    expect(
      await query(`SELECT "TAG_NO" t FROM "TAG_IMAGE_DATA" WHERE tenant_id=$1`, tenantId),
    ).toEqual([{ t: 'ORG100005' }]);
  });

  it('B235 follow-up: a TAG PURCHASE line writes its SRNO_MAST row only when the line is rewritten; delete keeps it (NextDm TR_PURC_HM.cs:8195-8197, :8324-8327)', async () => {
    const tagSerials = () =>
      query(
        `SELECT "TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE" FROM "SRNO_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND coalesce("TAG_NO",'')<>''
          ORDER BY "TAG_NO"`,
        tenantId,
      );
    const counters = () =>
      query(
        `SELECT "TAG_SRNO" t FROM "SRNO_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND coalesce("TAG_NO",'')=''`,
        tenantId,
      );
    // TPR: the template's TAG PURCHASE book (seedCompany), with its account rows.
    const one = { ...LINE, pcs: 1, grossWt: 10, netWt: 10 };
    const vchNo = await create(
      '/purchases',
      purchase('TPR', [
        { ...one, tagNo: 'TPA0001' },
        { ...one, tagNo: 'TPA0002', grossWt: 5, netWt: 5 },
      ]),
    );
    const counterAfterSave = await counters();
    expect(counterAfterSave).toHaveLength(1);
    const ids = (await tagRows(vchNo, 'TPR')).map((t) => [t.TAG_NO, String(Number(t.VCH_SRNO))]);
    expect(ids.map(([tag]) => tag)).toEqual(['TPA0001', 'TPA0002']);
    // :8326: (CO_CODE, LC_CODE, Mid(col 67, 7, 6), col 67, col 3 TAG_NO, col 1 IT_CODE); col 67 is the tag id, which the
    // desktop pads to six digits (MsVchSrno), so Mid takes the serial.
    const expected = ids.map(([tagNo, id]) => ({
      TAG_SRNO: id!.padStart(6, '0'),
      VCH_SRNO: id,
      TAG_NO: tagNo,
      IT_CODE: 'ORG',
    }));
    expect(await tagSerials()).toEqual(expected);
    // An unchanged line is not rewritten (:8195-8197 compares the line's sum and text), so the save never reaches its
    // SRNO_MAST statements: a row removed meanwhile is not put back.
    await exec(`DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND "TAG_NO"='TPA0001'`, tenantId);
    await exec(
      `UPDATE "SRNO_MAST" SET "IT_CODE"='OLD' WHERE tenant_id=$1 AND "TAG_NO"='TPA0002'`,
      tenantId,
    );
    const view = (await call('GET', `/purchases/${vchNo}?coBook=TPR`)).json();
    const same = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('TPR', view.lines),
      expectedVersion: view.version,
    });
    expect(same.statusCode, same.body).toBe(200);
    expect(await tagSerials()).toEqual([{ ...expected[1], IT_CODE: 'OLD' }]);
    // The second line's weight changes: it is rewritten, so :8324 deletes its row by TAG_SRNO + TAG_NO and :8326
    // inserts it again with the line's item; the unchanged first line still gets none.
    const again = (await call('GET', `/purchases/${vchNo}?coBook=TPR`)).json();
    const edited = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('TPR', [again.lines[0], { ...again.lines[1], grossWt: 6, netWt: 6 }]),
      expectedVersion: again.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await tagSerials()).toEqual([expected[1]]);
    // TR_PURC_HM's delete has no SRNO_MAST statement: the row stays; the counter is never touched.
    const version = (await call('GET', `/purchases/${vchNo}?coBook=TPR`)).json().version;
    const removed = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=TPR&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await tagRows(vchNo, 'TPR')).toHaveLength(0);
    expect(await tagSerials()).toEqual([expected[1]]);
    expect(await counters()).toEqual(counterAfterSave);
  });

  it('G200: a row with no weight, Mrp or Oth Amt is not saved (TR_PURC.cs:13335); a TAG PURCHASE book has no grid', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [
        {
          ...LINE,
          tags: [
            { ...TAG, grossWt: 2 },
            { ...TAG, grossWt: 0 },
          ],
        },
      ]),
    );
    expect((await tagRows(vchNo)).map((t) => Number(t.SR_NO))).toEqual([1]);
    const refused = await call('POST', '/purchases', purchase('TP', [TAGGED]));
    expect(refused.statusCode).toBe(400);
  });

  it('G200: GET /purchases/next-tag-no shows the number NewTagNo fills, past the rows already in the grid (TR_PURC.cs:11280-11295)', async () => {
    await seedSerial();
    const first = await call('GET', '/purchases/next-tag-no?itCode=ORG');
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({
      tagNo: 'ORG100004',
      tagSrno: 4,
      prCode: 'OR',
      tagType: 'G',
    });
    const taken = encodeURIComponent(
      JSON.stringify([{ itCode: 'ORG', tagNo: 'ORG100004', tagSrno: 4 }]),
    );
    const second = await call('GET', `/purchases/next-tag-no?itCode=ORG&taken=${taken}`);
    expect(second.json()).toMatchObject({ tagNo: 'ORG100005', tagSrno: 5 });
    // A previewed number typed into the row is saved as typed, with its serial.
    const vchNo = await create(
      '/purchases',
      purchase('PR', [{ ...LINE, tags: [{ ...TAG, grossWt: 1, tagNo: 'ORG100004', tagSrno: 4 }] }]),
    );
    expect(
      pick((await tagRows(vchNo))[0]!, ['TAG_NO']).concat(
        numCols((await tagRows(vchNo))[0]!, ['TAG_SRNO']),
      ),
    ).toEqual(['ORG100004', 4]);
  });

  it('B364: two purchases that showed the same number get two numbers; an edit keeps its own', async () => {
    await seedSerial();
    // Both forms were open: each read ORG100004 before the other was saved.
    const shown = (await call('GET', '/purchases/next-tag-no?itCode=ORG')).json();
    const again = (await call('GET', '/purchases/next-tag-no?itCode=ORG')).json();
    expect([shown.tagNo, again.tagNo]).toEqual(['ORG100004', 'ORG100004']);
    const bought = (grossWt: number) =>
      purchase('PR', [
        {
          ...LINE,
          tags: [{ ...TAG, grossWt, tagNo: shown.tagNo, tagSrno: shown.tagSrno }],
        },
      ]);
    const numbers = async (vchNo: string) =>
      (await tagRows(vchNo)).map((r) => [String(r.TAG_NO).trim(), Number(r.TAG_SRNO)]);
    const [first, second] = await Promise.all([
      create('/purchases', bought(1)),
      create('/purchases', bought(2)),
    ]);
    const given = [...(await numbers(first)), ...(await numbers(second))].sort();
    expect(given).toEqual([
      ['ORG100004', 4],
      ['ORG100005', 5],
    ]);
    // Tag Opening gave the same number meanwhile: the purchase moves on too.
    const late = await call('GET', '/purchases/next-tag-no?itCode=ORG');
    expect(late.json().tagNo).toBe('ORG100006');
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","IT_CODE","PR_CODE","TAG_TYPE","TAG_SRNO")
       VALUES ($1,'01','01',$2,'000','00077',1,'ORG100006','ORG','OR','G',6)`,
      tenantId,
      YEAR,
    );
    const third = await create(
      '/purchases',
      purchase('PR', [{ ...LINE, tags: [{ ...TAG, grossWt: 3, tagNo: 'ORG100006', tagSrno: 6 }] }]),
    );
    expect(await numbers(third)).toEqual([['ORG100007', 7]]);
    // A save of the first voucher again keeps the number it has.
    const own = await numbers(first);
    const open = (await call('GET', `/purchases/${first}?coBook=PR`)).json();
    const saved = await call('PUT', `/purchases/${first}`, {
      ...bought(1),
      expectedVersion: open.version,
      lines: open.lines,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(await numbers(first)).toEqual(own);
  });

  it('B364: a company of another type counts on from the numbers in SRNO_MAST (TR_PURC.cs:10848-10851)', async () => {
    await seedSerial();
    const [company] = await query(
      `SELECT "CO_TYPE" t FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    const setType = (type: unknown) =>
      exec(
        `UPDATE "CO_MAST" SET "CO_TYPE"=$2::text WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        type,
      );
    // A tag that was taken off its voucher: only its SRNO_MAST row is left.
    await exec(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
       VALUES ($1,'01','01','000031','31','ORG100009','ORG')`,
      tenantId,
    );
    const next = async () =>
      (await call('GET', '/purchases/next-tag-no?itCode=ORG')).json().tagNo as string;
    try {
      for (const [type, tagNo] of [
        ['', 'ORG100004'],
        ['P', 'ORG100004'],
        ['R', 'ORG100010'],
      ] as const) {
        await setType(type);
        expect([type, await next()]).toEqual([type, tagNo]);
      }
    } finally {
      await setType(company!.t);
    }
  });

  it("G200: Data Refresh's purchase check and the Stock check find the tagged voucher as the desktop would rebuild it", async () => {
    await create('/purchases', purchase('PR', [TAGGED]));
    const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };
    const account = await accountCheck(runtime, 'purchase', scope, { limit: 100 });
    expect(account.summary, JSON.stringify(account.vouchers)).toMatchObject({ match: 1, total: 1 });
    // Purc_Stk (Ac_Stock.cs:140-142) rebuilt from PR_DETL and BAR_DETL gives the two stored tag rows.
    const statuses = await Promise.all(
      ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'].map((status) =>
        stockCheck(runtime, 'purchase', scope, { status, limit: 100 }),
      ),
    );
    const vouchers = statuses.flatMap((p) => p.vouchers);
    expect(
      vouchers.map((v: any) => [
        v.status,
        v.storedRows,
        v.changed.map((c: any) => `${c.col} ${c.kind}`),
      ]),
      JSON.stringify(vouchers),
    ).toEqual([['match', 2, []]]);
  });

  // PUR-113, PUR-208, PUR-212. Hand-worked: a DIA stone of 5 Pcs, 1.25 ct, Con% 0.2, Rate 4000 gives ConWt 0.250 and
  // ItAmt 5000.00, so the tag of GrWt 10 has LsWt 0.250, NetWt 9.750 and OthAmt 5000.00 (TR_PURC.cs:8188-8325).
  describe('the stones of a tag row', () => {
    const STONE = {
      ...{ itCode: 'DIA', pcs: 5, karigarWt: 1.25, grossWt: 1.25, conPct: 0.2, rateType: 'W' },
      ...{ rate: 4000, amount: 5000, netAmount: 5000, conWt: 0.25, karigarConWt: 0.25 },
    };
    const STONED = {
      ...LINE,
      tags: [
        { ...TAG, grossWt: 5.5 },
        { ...TAG, grossWt: 10, lessWt: 0.25, otherAmount: 5000, stones: [STONE, {}] },
      ],
    };
    const figuresOf = (row: Record<string, any>, cols: string[]) =>
      Object.fromEntries(cols.map((c) => [c, Number(row[c])]));
    const stoneRows = (vchNo: string) => rows('BAR_IDTL', 'PR', vchNo, '"SR_NO","ISR_NO"');
    beforeAll(async () => {
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE","TAG_TYPE",
           "RATE_TYPE","OTH_DETL_POSTING") VALUES ($1,'01','DIA','WPT1G DIAMOND','D','T1','DI','N','W','Y')`,
        tenantId,
      );
    });

    it('PUR-208: a tag stone is a BAR_IDTL row keyed by the tag, and a posting item adds its DM_DATA row (TR_PURC.cs:13059-13143, Ac_Stock.cs:757)', async () => {
      const vchNo = await create('/purchases', purchase('PR', [STONED]));
      const tag = (await tagRows(vchNo))[1]!;
      expect(figuresOf(tag, ['ITM_GWT', 'ITM_OTH_WT', 'ITM_NWT', 'OTH_AMT', 'KR_FINE'])).toEqual({
        ...{ ITM_GWT: 10, ITM_OTH_WT: 0.25, ITM_NWT: 9.75, OTH_AMT: 5000, KR_FINE: 9.75 },
      });
      // B281: the hidden KrOthWt is blank and KrNwt takes the NetWt (:8826-8851, :9538-9545), on the tag and its stock row.
      expect(figuresOf(tag, ['KR_OTH_WT', 'KR_NET_WT'])).toEqual({
        KR_OTH_WT: 0,
        KR_NET_WT: 9.75,
      });
      const plain = (await tagRows(vchNo))[0]!;
      expect(figuresOf(plain, ['KR_OTH_WT', 'KR_NET_WT'])).toEqual({
        KR_OTH_WT: 0,
        KR_NET_WT: 5.5,
      });
      expect((await stockRows(vchNo)).map((s) => Number(s.KR_NWT))).toEqual([5.5, 9.75]);
      const stored = await stoneRows(vchNo);
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({
        ...{ IT_CODE: 'DIA', IT_TYPE: 'D', TAG_NO: tag.TAG_NO, ENTRY_TYPE: 'P', IT_RATE_TYPE: 'W' },
      });
      expect(
        figuresOf(stored[0]!, [
          ...[
            'SR_NO',
            'ISR_NO',
            'VCH_SRNO',
            'IT_PCS',
            'KR_WT',
            'IT_GWT',
            'IT_CON_PRC',
            'IT_CON_WT',
          ],
          ...['KR_CON_WT', 'IT_RATE', 'IT_AMT', 'IT_NET_AMT'],
        ]),
      ).toEqual({
        ...{ SR_NO: 2, ISR_NO: 1, VCH_SRNO: Number(tag.VCH_SRNO), IT_PCS: 5, KR_WT: 1.25 },
        ...{ IT_GWT: 1.25, IT_CON_PRC: 0.2, IT_CON_WT: 0.25, KR_CON_WT: 0.25 },
        ...{ IT_RATE: 4000, IT_AMT: 5000, IT_NET_AMT: 5000 },
      });
      const diamonds = await rows('DM_DATA', 'PR', vchNo, '"MAIN_SRNO"');
      expect(diamonds).toHaveLength(1);
      expect(diamonds[0]).toMatchObject({
        ...{ IT_CODE: 'DIA', ENTRY_TYPE: 'S', DM_SIGN: '+', TAG_NO: tag.TAG_NO },
        ...{ MAIN_IT_CODE: 'ORG', INOUT_TYPE: 'P', TBL_CODE: '001' },
      });
      expect(
        figuresOf(diamonds[0]!, [
          'MAIN_SRNO',
          'SR_NO',
          'ISR_NO',
          'DM_PCS',
          'DM_WT',
          'DM_RATE',
          'DM_AMT',
        ]),
      ).toEqual({
        ...{ MAIN_SRNO: 2, SR_NO: 2, ISR_NO: 1, DM_PCS: 5, DM_WT: 1.25, DM_RATE: 4000 },
        DM_AMT: 5000,
      });
    });

    it('PUR-212: the voucher reopens with the stones of each tag, an unchanged save keeps them and a delete removes them', async () => {
      const vchNo = await create('/purchases', purchase('PR', [STONED]));
      const before = (await stoneRows(vchNo)).map(({ row_id, ...row }) => row);
      const view = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
      const tags = view.lines[0].tags;
      expect(tags[0].stones).toBeUndefined();
      expect(tags[1].stones).toHaveLength(1);
      expect(tags[1].stones[0]).toMatchObject(STONE);
      const saved = await call(
        'PUT',
        `/purchases/${vchNo}`,
        purchase('PR', [{ ...LINE, tags }], { expectedVersion: view.version }),
      );
      expect(saved.statusCode, saved.body).toBe(200);
      expect((await stoneRows(vchNo)).map(({ row_id, ...row }) => row)).toEqual(before);
      const now = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
      const gone = await call(
        'DELETE',
        `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(now.version)}`,
      );
      expect(gone.statusCode, gone.body).toBe(200);
      expect(await stoneRows(vchNo)).toEqual([]);
      expect(await rows('DM_DATA', 'PR', vchNo)).toEqual([]);
    });

    it('a stone of an item the company does not have is refused', async () => {
      const answer = await call(
        'POST',
        '/purchases',
        purchase('PR', [
          { ...LINE, tags: [{ ...TAG, grossWt: 10, stones: [{ ...STONE, itCode: 'NOPE' }] }] },
        ]),
      );
      expect(answer.statusCode, answer.body).toBe(400);
      expect(answer.body).toContain('item not found or invalid: NOPE');
    });
  });

  it('PUR-109, PUR-107: the Design help lists the designs of the item product by book and design, the KrCod help the accounts with a short code (TR_PURC.cs:9936-9983, :9996-10016)', async () => {
    await exec(
      `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","BOOK_NAME","PR_CODE","SR_NO","DESIGN_NO","ITM_SIZE","KR_NAME","LBR_RATE","DESIGN_IMG_ID")
       VALUES ($1,'01','B2','OR',1,'D1','7','KR1',120,'IMG1'),($1,'01','B1','OR',1,'D9','8','',0,'N'),($1,'01','B1','FN',2,'D5','','',0,'N')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR")
       VALUES ($1,'01','01','KRG1','ZED KARIGAR','ZK','20'),($1,'01','01','KRG2','ALPHA KARIGAR','AK','20'),
              ($1,'01','02','KRG3','OTHER PLACE','OP','20')`,
      tenantId,
    );
    const designs = await call('GET', '/lookup/item-designs?itCode=ORG&q=&help=Y');
    expect(designs.json().map((d: any) => [d.name, d.code])).toEqual([
      ['B1', 'D9'],
      ['B2', 'D1'],
    ]);
    expect(designs.json()[1]).toMatchObject({
      ...{ size: '7', krName: 'KR1', labourRate: 120, designImgId: 'IMG1' },
    });
    const karigars = await call('GET', '/lookup/karigar-codes?q=&help=Y');
    expect(karigars.json().map((k: any) => k.code)).toEqual(['AK', 'ZK']);
  });

  it('PUR-102: the entry helps carry the column setup of the tag grid and its stones; the template hides LCode (COL_MAST TAG_DETL, TR_PURC.cs:8618)', async () => {
    const helps = (await call('GET', '/purchases/entry-helps')).json();
    expect(helps.tagColumns.LCODE).toEqual({ caption: 'LCode', shown: false });
    expect(helps.tagColumns.LBRRATE).toEqual({ caption: 'LbrRate', shown: true });
    expect(helps.tagStoneColumns.KRWT.shown).toBe(true);
    expect(helps.tagStoneColumns.PCSWT.shown).toBe(false);
  });

  // SOR-252, PUR-265: MsVchHelp lists the book's vouchers in the columns of the form, in its own location and year.
  it('PUR-265: the F1 help of the number box lists every voucher of the book with its totals (GET /vouchers/recent?help=purchase)', async () => {
    const first = await create('/purchases', purchase('PR', [LINE], { vchDesc: 'FIRST' }));
    const second = await create('/purchases', purchase('PR', [LINE]));
    await create('/purchases', purchase('TP', [{ ...LINE, tagNo: 'TPX1' }])).catch(() => '');
    const answer = await call(
      'GET',
      `/vouchers/recent?table=PR_DATA&coBook=PR&book=PR&help=purchase`,
    );
    expect(answer.statusCode, answer.body).toBe(200);
    const list = answer.json().rows ?? answer.json();
    expect(list.map((r: any) => r.vchNo)).toEqual([first, second]);
    expect(list[0]).toMatchObject({ partyName: 'WPT1 SUPPLIER', vchDesc: 'FIRST' });
    // Fine 14.198 x 6000 = 85,188 + labour 1,550 = 86,738; + 3% = 89,340.14, rounded off to 89,340.
    expect(Number(list[0].totAmt)).toBe(89340);
  });

  // PUR-207, PUR-213, PUR-214: a tag made for an order keeps the order, and the order's two lists know it.
  const ORDER = {
    ordNo: '00012',
    ordSrno: 3,
    ordYrcd: YEAR,
    ordDbcd: 'SO',
    ordAc: 'CUST9',
    ordLcCode: '01',
  };
  /** Order SO/00012 line 3 issued to a karigar under book 051, and the same reference under another approval book. */
  const seedOrder = async () => {
    await exec(
      `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","IT_CODE","TAG_GEN","TAG_SALE","DESIGN_ISU")
       VALUES ($1,'01','01',$2::text,'SO','00012',1,3,'ORG','N','N','Y'),($1,'01','01',$2::text,'SO','00012',2,4,'ORG','N','N','Y')`,
      tenantId,
      YEAR,
    );
    for (const book of ['051', '052'])
      await exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","AC_CODE","IT_CODE","ISU_REC","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO","ISU_LC_CODE")
         VALUES ($1,'01','01',$2::text,$3,'00001',1,'KRG','ORG','N','00012',$2::text,'SO',3,'01')`,
        tenantId,
        YEAR,
        book,
      );
  };
  const flags = async () => ({
    order: (
      await query(
        `SELECT "TAG_GEN" f FROM "SL_ORD_DETL" WHERE tenant_id=$1 ORDER BY "OLD_SRNO"`,
        tenantId,
      )
    ).map((r) => r.f),
    approval: (
      await query(
        `SELECT "ISU_REC" f FROM "APR_DETL" WHERE tenant_id=$1 ORDER BY "CO_BOOK"`,
        tenantId,
      )
    ).map((r) => r.f),
  });
  const ordered = {
    ...LINE,
    tags: [
      { ...TAG, grossWt: 10, ...ORDER, empCode: 'E07' },
      { ...TAG, grossWt: 5.5 },
    ],
  };

  it('PUR-207: the tag row keeps its order and employee (TR_PURC.cs:13006, :13034-13039), and an unchanged save writes them back (:12218, :12238-12243)', async () => {
    await seedOrder();
    const vchNo = await create('/purchases', purchase('PR', [ordered]));
    const link = (r: Record<string, any>) => [
      ...pick(r, ['ORD_NO', 'ORD_SRNO', 'ORD_YRCD', 'ORD_DBCD', 'ORD_AC', 'ORD_LC_CODE']),
      r.EMP_CODE,
    ];
    const expected = [
      ['00012', 3, YEAR, 'SO', 'CUST9', '01', 'E07'],
      ['', 0, '', '', '', '', ''],
    ];
    expect((await tagRows(vchNo)).map(link)).toEqual(expected);
    const opened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    expect(opened.lines[0].tags[0]).toMatchObject({ ...ORDER, empCode: 'E07' });
    const again = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('PR', opened.lines),
      expectedVersion: opened.version,
    });
    expect(again.statusCode, again.body).toBe(200);
    expect((await tagRows(vchNo)).map(link)).toEqual(expected);
  });

  it('PUR-213, PUR-214: the save marks the issue received in book 051 and the order line tagged; taking the tag off or deleting the bill opens both again (TR_PURC.cs:13216-13219, :13467-13470)', async () => {
    await seedOrder();
    const vchNo = await create('/purchases', purchase('PR', [ordered]));
    expect(await flags()).toEqual({ order: ['Y', 'N'], approval: ['Y', 'N'] });

    // An edit that keeps the tag keeps the marks.
    const opened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const kept = await call('PUT', `/purchases/${vchNo}`, {
      ...purchase('PR', opened.lines),
      expectedVersion: opened.version,
    });
    expect(kept.statusCode, kept.body).toBe(200);
    expect(await flags()).toEqual({ order: ['Y', 'N'], approval: ['Y', 'N'] });

    // An edit that takes the order off the tag opens the order again; putting it back marks it again.
    for (const [ordNo, order] of [
      ['', 'N'],
      [ORDER.ordNo, 'Y'],
    ]) {
      const view = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
      view.lines[0].tags[0].ordNo = ordNo;
      const edited = await call('PUT', `/purchases/${vchNo}`, {
        ...purchase('PR', view.lines),
        expectedVersion: view.version,
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await flags()).toEqual({ order: [order, 'N'], approval: [order, 'N'] });
    }

    // The mark of another approval book is not this form's (AND APR_DETL.CO_BOOK = '051').
    await exec(
      `UPDATE "APR_DETL" SET "ISU_REC"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='052'`,
      tenantId,
    );
    const now = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const gone = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(now.version)}`,
    );
    expect(gone.statusCode, gone.body).toBeLessThan(300);
    expect(await flags()).toEqual({ order: ['N', 'N'], approval: ['N', 'Y'] });
  });

  it('PUR-111: F1 in OrdNo lists the open issues of book 051 with what a pick fills, and no longer once the tag is made (TR_PURC.cs:10018)', async () => {
    await seedOrder();
    await exec(
      `UPDATE "APR_DETL" SET "ISU_AC_NAME"='ASHA',"DESIGN_NO"='D7',"ITM_SIZE"='12',"ITM_REMARK"='RING',"ISU_AC_CODE"='CUST9' WHERE tenant_id=$1`,
      tenantId,
    );
    const list = async () => (await call('GET', '/purchases/order-issues')).json();
    expect(await list()).toEqual([
      {
        ...{
          code: '00012',
          name: 'ASHA',
          design: 'D7',
          itemName: 'WPT1G ORNAMENT',
          remark: 'RING',
        },
        ...{
          size: '12',
          srNo: 3,
          year: YEAR,
          book: 'SO',
          acCode: 'CUST9',
          karigar: '',
          krCode: '',
        },
        ...{ itCode: 'ORG', lcCode: '01' },
      },
    ]);
    await create('/purchases', purchase('PR', [ordered]));
    expect(await list()).toEqual([]);
  });

  const lotNo = async (query: Record<string, string>) => {
    const answer = await call('GET', `/purchases/next-lot-no?${new URLSearchParams(query)}`);
    expect(answer.statusCode, answer.body).toBe(200);
    return answer.json().lotNo as string;
  };

  it('PUR-075: F1 in LotNo is the product, the location and the next five-digit serial (TR_PURC.cs:10748-10778)', async () => {
    const shown = async () =>
      (await call('GET', '/purchases/entry-helps')).json().columns.LOTNO.shown;
    expect(await shown()).toBe(false);
    await exec(`DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1`, tenantId);
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PURC_LOT") VALUES ($1,'01','Y')`,
      tenantId,
    );
    expect(await shown()).toBe(true); // :6078-6090
    const ask = { kind: 'lot', itCode: 'ORG', date: DAY };
    expect(await lotNo(ask)).toBe('OR100001');
    await create('/purchases', purchase('PR', [{ ...LINE, lotNo: 'OR100007' }]));
    expect(await lotNo(ask)).toBe('OR100008');
    // A blank cell goes past the grid's other rows of the product; a filled one does not (:10760).
    const others = JSON.stringify([{ itCode: 'ORG', lot: 'OR100008' }]);
    expect(await lotNo({ ...ask, others })).toBe('OR100009');
    expect(await lotNo({ ...ask, others, own: 'OR100009' })).toBe('OR100008');
  });

  it('PUR-076: F1 in ItmLot adds the month and the year digit before a four-digit serial (TR_PURC.cs:10780-10811)', async () => {
    const ask = { kind: 'item', itCode: 'ORG', date: DAY };
    const digit = YEAR.slice(3, 4);
    expect(await lotNo(ask)).toBe(`OR05${digit}10001`);
    await create('/purchases', purchase('PR', [{ ...LINE, itmLot: `OR05${digit}10004` }]));
    expect(await lotNo(ask)).toBe(`OR05${digit}10005`);
  });

  it('PUR-078: only F1 saves the touch of the party, one cell at a time (TR_PURC.cs:6481-6518)', async () => {
    const saved = () =>
      query(
        `SELECT "AC_TOUCH"::float8 touch,"AC_WEST"::float8 west,"AC_LBR_RATE"::float8 labour FROM "TOUCH_MAST" WHERE tenant_id=$1`,
        tenantId,
      );
    await exec(`UPDATE "CO_SET" SET "TOUCH_AUTO_SAVE"='Y' WHERE tenant_id=$1`, tenantId);
    await create('/purchases', purchase('PR', [LINE]));
    expect(await saved()).toEqual([]); // TR_PURC never reads TOUCH_AUTO_SAVE
    const press = async (column: string, value: number, touch = 0) => {
      const cell = { acCode: 'SUPT1', itCode: 'ORG', column, value, touch };
      const answer = await call('POST', '/purchases/touch', cell);
      expect(answer.json(), answer.body).toEqual({ message: 'Touch Update...' });
    };
    await press('west', 2, 91.6);
    expect(await saved()).toEqual([{ touch: 91.6, west: 2, labour: 0 }]);
    await press('labour', 120);
    await press('touch', 92);
    expect(await saved()).toEqual([{ touch: 92, west: 2, labour: 120 }]);
  });

  it('PUR-171: a UPI amount is refused and writes nothing: neither TR_PURC nor PR_DATA has one', async () => {
    const paid = purchase('PR', [LINE], { upiAmt: 100, bankAc: 'BANK' });
    const refused = await call('POST', '/purchases', paid);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.body).toContain('a purchase has no UPI amount');
    expect(await query(`SELECT 1 FROM "PR_DATA" WHERE tenant_id=$1`, tenantId)).toEqual([]);
  });

  it('PUR-086: a stone comes back with the name of its item (TR_PURC.cs:12090-12099)', async () => {
    const stones = [{ itCode: 'ORG', pcs: 1, grossWt: 0.5 }];
    const vchNo = await create('/purchases', purchase('PR', [{ ...LINE, stones }]));
    const view = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    expect(view.lines[0].stones[0]).toMatchObject({ itCode: 'ORG', itName: 'WPT1G ORNAMENT' });
  });

  it('PUR-098: HuId 2 to 4 and the four weights are kept (TR_PURC.cs:13021-13027, :12231-12237)', async () => {
    const marks = { huid2: 'HU2', huid3: 'HU3', huid4: 'HU4' };
    const weights = { huidWt: 1.25, huid2Wt: 0.5, huid3Wt: 0.25, huid4Wt: 0.125 };
    const vchNo = await create(
      '/purchases',
      purchase('PR', [
        { ...LINE, tags: [{ ...TAG, grossWt: 10, huid: 'HU1', ...marks, ...weights }] },
      ]),
    );
    const [tag] = await tagRows(vchNo);
    expect(pick(tag!, ['HM_ID', 'HM_ID2', 'HM_ID3', 'HM_ID4'])).toEqual([
      'HU1',
      'HU2',
      'HU3',
      'HU4',
    ]);
    expect(numCols(tag!, ['HM_ID_WT', 'HM_ID2_WT', 'HM_ID3_WT', 'HM_ID4_WT'])).toEqual([
      1.25, 0.5, 0.25, 0.125,
    ]);
    const opened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    expect(opened.lines[0].tags[0]).toMatchObject({ huid: 'HU1', ...marks, ...weights });
  });
});
