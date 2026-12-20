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
    // :13348-13390. Fine = NetWt (Touch hidden, :9764); KR_NET_WT = GrWt - KrOthWt (:9710); LbrAmt = Round(GrWt x 100).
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
      [5.5, 0.5, 5, 5.5, 5, 500, 'N'],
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
    // Delete: :13462 removes each tag of the voucher by VCH_SRNO + TAG_NO; the counter stays.
    const version = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;
    const removed = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${encodeURIComponent(version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await tagSerials()).toEqual([expected[1]]);
    expect(await counters()).toEqual([{ t: start!.t + 2 }]);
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
});
