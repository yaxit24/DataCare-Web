import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { tenantTables } from './support/tenantSnapshot.js';

/**
 * WP-T1: Purchase and Purchase Rtn writer items over HTTP (plan §5-§7: B06, B07, B15, B23, B24, B30, B101, G01, G05,
 * U13, U14, U25). Every expected value is read from the desktop source named on the case, never from the web's output.
 *
 * Books: PR (seeded, BOOK_TYPE 'T'), PF (a PURCHASE book of type 'F', like the desktop's 035/036), 043 (the desktop's
 * Gold URD purchase book with a blank MAIN_BOOK, as in the 2024-25 year), PRT (seeded PURC RETURN 'F' as the desktop's 048,
 * B247; made 'T' here, as the desktop's Debit Note 348) and RF (a PURC
 * RETURN book with a blank type). Line: 10 g net at 75% = 7.500 fine x 6,000 = 45,000.00, 3% tax = 1,350.00.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t1-purchase-db';
const PASSWORD = 'WpT1-Purchase-Items!2026';
const SECRET = 'wp-t1-purchase-items-route-test-signing-secret';
const LOGIN = 'buyert1';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-05-10`;
const LINE = { itCode: 'GT1', pcs: 1, grossWt: 10, netWt: 10, touch: 75, rate: 6000 };

(enabled ? describe : describe.skip)('WP-T1 purchase and purchase return items', () => {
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
       VALUES ($1,'01','T1','WPT1 GOLD','00003','00008')`, // the gold pair a new company's gold groups name (O7)
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','GT1','WPT1 GOLD ORNAMENT','G','T1')`,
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
    // Separate statements: the copy is two INSERTs. Book 043 is provisioned as the URD purchase book (G104, WP-T3);
    // the B23 case is a company whose 043 has a blank MAIN_BOOK and no BOOK_TYPE, so its copy replaces that row (one
    // BOOK_DATA row per book code, as on the desktop).
    for (const table of ['BOOK_DATA', 'BOOK_DETL'])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='043'`, tenantId);
    await exec(
      `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_BOOK"='PRT'`,
      tenantId,
    );
    for (const [from, to, main, type] of [
      ['PR', 'PF', 'PURCHASE', 'F'],
      ['PR', '043', '', null],
      ['PRT', 'RF', 'PURC RETURN', null],
    ] as const) {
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

  it('B07: a blank WthStk cell is saved Y (TR_PURC.cs:13152-13155); a loose N line moves no stock (Ac_Stock.cs:140)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [LINE, { ...LINE, grossWt: 2, netWt: 2, withStock: 'N' }]),
    );
    const detail = await rows('PR_DETL', 'PR', vchNo);
    expect(detail.map((r) => r.WITH_STOCK)).toEqual(['Y', 'N']);
    const stock = await rows('MAIN_STOCK', 'PR', vchNo, '"ISR_NO"');
    expect(stock.map((r) => [Number(r.ISR_NO), Number(r.ITM_GWT)])).toEqual([[1, 10]]);
    // U25: a loose stock row carries the line's ITM_LOT, '' when blank (Ac_Stock.cs:140).
    expect(stock.map((r) => r.ITM_LOT)).toEqual(['']);
  });

  it('U25: the line TaxPrc cell is 0 unless typed (TR_PURC.cs:13143); the header keeps the bill rate', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE, { ...LINE, lineTaxPct: 5 }]));
    const detail = await rows('PR_DETL', 'PR', vchNo);
    expect(detail.map((r) => Number(r.TAX_PRC))).toEqual([0, 5]);
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    expect(Number(head!.TAX_PRC)).toBe(3);
    expect(Number(head!.TAX_AMT)).toBe(2700);
  });

  it('B24: a T book writes TAX_DATA; an F book posts the same tax leg but no GST-register row (Ac_Tax.cs:111-132)', async () => {
    const onT = await create('/purchases', purchase('PR', [LINE]));
    const onF = await create('/purchases', purchase('PF', [LINE]));
    const taxT = await rows('TAX_DATA', 'PR', onT);
    expect(taxT.map((r) => Number(r.TAX_AMT)).sort()).toEqual([675, 675]);
    expect(await rows('TAX_DATA', 'PF', onF)).toEqual([]);
    // The ledger is not gated: Purc_Ledr posts PR_DATA.TAX_AMT on any book, so both vouchers post the same legs.
    const legs = async (book: string, vchNo: string) =>
      (
        await query<Array<{ ac: string; dr: number; cr: number }>>(
          `SELECT "AC_CODE" ac,coalesce("DR_AMT",0)::float8 dr,coalesce("CR_AMT",0)::float8 cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1,2,3`,
          tenantId,
          book,
          vchNo,
        )
      ).map((r) => [r.ac, r.dr, r.cr]);
    expect(await legs('PF', onF)).toEqual(await legs('PR', onT));
    for (const book of ['PR', 'PF'] as const) {
      const [head] = await rows('PR_DATA', book, book === 'PR' ? onT : onF, '"VCH_NO"');
      expect(Number(head!.TAX_AMT)).toBe(1350);
    }
  });

  it('B23: book 043 with a blank MAIN_BOOK is a PURCHASE book (TR_SALE.cs:19006-19017); no TAX_DATA without type T', async () => {
    const vchNo = await create('/purchases', purchase('043', [LINE], { taxRatePct: 0 }));
    const [head] = await rows('PR_DATA', '043', vchNo, '"VCH_NO"');
    expect(Number(head!.TOT_AMT)).toBe(45000);
    const detail = await rows('PR_DETL', '043', vchNo);
    expect(detail.map((r) => r.BOOK_NAME)).toEqual(['PURCHASE']);
    expect(await rows('TAX_DATA', '043', vchNo)).toEqual([]);
    const opened = await call('GET', `/purchases/${vchNo}?coBook=043`);
    expect(opened.statusCode, opened.body).toBe(200);
    // A blank family on any other code is still refused (WP-28 D7).
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='' WHERE tenant_id=$1 AND "CO_BOOK"='PF'`,
      tenantId,
    );
    const refused = await call('POST', '/purchases', purchase('PF', [LINE]));
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain('not a configured book family');
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='PURCHASE' WHERE tenant_id=$1 AND "CO_BOOK"='PF'`,
      tenantId,
    );
  });

  it('B240: a 043 with no account rows saves the purchase and posts no ledger, day book, GST or stock row (Ac_Ledr.cs:377-477)', async () => {
    // MS_BOOK.cs:2627-2688 with no transaction name and an empty grid: one BOOK_DETL row SR_NO 0, blank AC_CODE.
    const keep = await query(
      `SELECT * FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='043' ORDER BY row_id`,
      tenantId,
    );
    await exec(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='043'`, tenantId);
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES($1,'01','01','043',0,'','','I')`,
      tenantId,
    );
    try {
      const vchNo = await create('/purchases', purchase('043', [LINE], { cashAmt: 1000 }));
      const [head] = await rows('PR_DATA', '043', vchNo, '"VCH_NO"');
      // 7.500 fine x 6,000 = 45,000 + 3% tax 1,350 = 46,350; 1,000 paid in cash leaves 45,350 (TR_PURC.cs:12773-13688).
      expect([Number(head!.TOT_AMT), Number(head!.CASH_AMT), Number(head!.BILL_OS)]).toEqual([
        46350, 1000, 45350,
      ]);
      expect((await rows('PR_DETL', '043', vchNo)).length).toBe(1);
      for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA', 'MAIN_STOCK', 'LOT_DETL'])
        expect(await rows(table, '043', vchNo, '"VCH_NO"'), table).toEqual([]);
      const opened = await call('GET', `/purchases/${vchNo}?coBook=043`);
      expect(opened.statusCode, opened.body).toBe(200);
      // A configured family with the slot missing still refuses: that book is not the B240 shape.
      await exec(
        `UPDATE "BOOK_DETL" SET "MAIN_BOOK"='PURCHASE' WHERE tenant_id=$1 AND "CO_BOOK"='043'`,
        tenantId,
      );
      const refused = await call('POST', '/purchases', purchase('043', [LINE]));
      expect(refused.statusCode).toBe(400);
      expect(refused.body).toContain('book 043 account row 1 is missing');
    } finally {
      await exec(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='043'`, tenantId);
      for (const r of keep as Array<Record<string, unknown>>)
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
           VALUES($1,$2,$3,'043',$4,$5,$6,$7)`,
          tenantId,
          r.CO_CODE,
          r.LC_CODE,
          r.SR_NO,
          r.AC_CODE,
          r.MAIN_BOOK,
          r.BOOK_INOUT,
        );
    }
  });

  it('B06: a tagged purchase writes its BAR_DATA header (TR_PURC.cs:13297-13329); delete removes it (:13893)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [{ ...LINE, tagNo: 'WT1001' }], {
        empCode: 'E07',
        vchDesc: 'TAGGED BUY',
      }),
    );
    const bar = await rows('BAR_DATA', 'PR', vchNo, '"VCH_NO"');
    expect(bar).toHaveLength(1);
    expect(bar[0]).toMatchObject({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      STK_IT_CODE: '',
      EMP_CODE: 'E07',
      VCH_DESC: 'TAGGED BUY',
      DATA_TRFR: 'N',
      MAIN_USER: LOGIN,
    });
    // A loose purchase has no tag grid content and writes none.
    const loose = await create('/purchases', purchase('PR', [LINE]));
    expect(await rows('BAR_DATA', 'PR', loose, '"VCH_NO"')).toEqual([]);
    const opened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const removed = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${opened.version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await rows('BAR_DATA', 'PR', vchNo, '"VCH_NO"')).toEqual([]);
  });

  it('U13: deleting a purchase whose tag was sold gives the desktop text (TR_PURC.cs:13849)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [{ ...LINE, tagNo: 'WT2001' }]));
    const [tag] = await rows('BAR_DETL', 'PR', vchNo);
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE",
         "TAG_NO","VCH_SRNO","ITM_SIGN","TR_TYPE","VCH_DATE")
       VALUES ($1,'01','01',$2,'SL','00099',1,'GT1','WT2001',$3,'-','S',$4::date)`,
      tenantId,
      YEAR,
      tag!.VCH_SRNO,
      DAY,
    );
    const opened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    const refused = await call(
      'DELETE',
      `/purchases/${vchNo}?coBook=PR&expectedVersion=${opened.version}`,
    );
    expect(refused.statusCode).toBe(400);
    expect(refused.json().message ?? refused.body).toContain(
      'You Cant Delete This Voucher Because  Tag Use in Sales Transection....',
    );
  });

  it('B30: a blank stone row is not written (TR_PURC.cs:13209); stones are keyed by the line OLD_SRNO (:13222)', async () => {
    const stone = { itCode: 'DIA', dmName: 'Round', pcs: 2, grossWt: 0.1, netAmount: 400 };
    const vchNo = await create(
      '/purchases',
      purchase('PR', [
        LINE,
        { ...LINE, stones: [stone, { itCode: 'DIA', pcs: 0, grossWt: 0, netAmount: 0 }] },
      ]),
    );
    const idtl = await rows('PR_IDTL', 'PR', vchNo);
    // tAcCode.Text (TR_PURC.cs:13221): the supplier on every stone row.
    expect(idtl.map((r) => r.AC_CODE)).toEqual(['SUPT1']);
    expect(idtl.map((r) => [Number(r.SR_NO), Number(r.ISR_NO)])).toEqual([[2, 1]]);
    // Reopen: the line keeps its OLD_SRNO; removing line 1 renumbers SR_NO but not the stones' key.
    const view = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    expect(view.lines[1].stones).toHaveLength(1);
    const saved = await call('PUT', `/purchases/${vchNo}?coBook=PR`, {
      ...view,
      coBook: 'PR',
      lines: [view.lines[1]],
      expectedVersion: view.version,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const detail = await rows('PR_DETL', 'PR', vchNo);
    expect(detail.map((r) => [Number(r.SR_NO), Number(r.OLD_SRNO)])).toEqual([[1, 2]]);
    const after = await rows('PR_IDTL', 'PR', vchNo);
    expect(after.map((r) => Number(r.SR_NO))).toEqual([2]);
    const reopened = (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json();
    expect(reopened.lines[0].stones).toHaveLength(1);
  });

  it('G01: GET /purchases/entry-helps proposes the user employee only with EMP_AS_USER Y (MS_OPNCOMP.cs:1438)', async () => {
    const off = await call('GET', '/purchases/entry-helps');
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json().employee).toBeNull();
    await setFlag('CO_SET_NEW', 'EMP_AS_USER', 'Y');
    const on = await call('GET', '/purchase-returns/entry-helps');
    expect(on.json().employee).toEqual({ empCode: 'E07', empName: 'WPT1 CLERK' });
  });

  it('S5: GET /purchases/entry-helps offers the Rate UnFix box only for a UAE company (TR_PURC_HM.cs:3703, :6941-6944)', async () => {
    const offered = async () =>
      (await call('GET', '/purchases/entry-helps')).json().rateUnfixOffered;
    const [prior] = await query(
      `SELECT "CO_SNAME" s FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    const set = (value: string | null) =>
      exec(
        `UPDATE "CO_MAST" SET "CO_SNAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        value,
      );
    try {
      await set('IND');
      expect(await offered()).toBe(false);
      await set('uae');
      expect(await offered()).toBe(true);
    } finally {
      await set((prior?.s as string | null) ?? null);
    }
  });

  it('G05: Purchase Rtn refuses a blank employee when EMP_CODE_MANDATORY is Y (TR_KR_ISU.cs:4959) and stores it', async () => {
    await setFlag('CO_SET', 'EMP_CODE_MANDATORY', 'Y');
    const before = await query(
      `SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1`,
      tenantId,
    );
    const refused = await call('POST', '/purchase-returns', purchase('PRT', [LINE]));
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain('Please Select Employee Code and Try......');
    expect(
      await query(`SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1`, tenantId),
    ).toEqual(before);
    const vchNo = await create(
      '/purchase-returns',
      purchase('PRT', [LINE], { empCode: 'E07', vchDesc: 'RETURNED SHORT' }),
    );
    const [head] = await rows('PR_DATA', 'PRT', vchNo, '"VCH_NO"');
    expect(head).toMatchObject({ EMP_CODE: 'E07', VCH_DESC: 'RETURNED SHORT' });
    const [line] = await rows('PR_DETL', 'PRT', vchNo);
    expect(line!.WITH_STOCK).toBe('Y'); // TR_KR_ISU.cs:5212
  });

  it('B101: a return on a T book writes TAX_DATA; on a blank-type book none (Purc_Rtn_GST, Ac_Tax.cs:229-246)', async () => {
    await create('/purchases', purchase('PR', [LINE]));
    const onT = await create('/purchase-returns', purchase('PRT', [LINE]));
    const onBlank = await create('/purchase-returns', purchase('RF', [LINE], { taxRatePct: 0 }));
    expect((await rows('TAX_DATA', 'PRT', onT)).length).toBe(2);
    expect(await rows('TAX_DATA', 'RF', onBlank)).toEqual([]);
    const [head] = await rows('PR_DATA', 'RF', onBlank, '"VCH_NO"');
    expect(Number(head!.TAX_AMT)).toBe(0);
    expect(Number(head!.TOT_AMT)).toBe(45000);
  });

  it('B15: NEGATIVE_STK_SALE N refuses a new loose return above stock (TR_KR_ISU.cs:3917-3920)', async () => {
    await create('/purchases', purchase('PR', [{ ...LINE, grossWt: 4, netWt: 4 }]));
    await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'N');
    const refused = await call('POST', '/purchase-returns', purchase('PRT', [LINE]));
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain('Negative Stock is Not Allow Curent Stock = 4.000 ');
    expect(
      await query(
        `SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PRT'`,
        tenantId,
      ),
    ).toEqual([{ n: 0 }]);
    await create('/purchase-returns', purchase('PRT', [{ ...LINE, grossWt: 4, netWt: 4 }]));
    await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'Y');
    await create('/purchase-returns', purchase('PRT', [LINE]));
  });

  it('B320: a loose return of goods carried from the year before is saved (TR_KR_ISU.cs:7028-7043)', async () => {
    const last = `${startYear - 1}-${startYear}`;
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","TAG_NO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','90001',$3::date,'GT1','N','+',1,10,10)`,
      tenantId,
      last,
      `${startYear}-03-20`,
    );
    await exec(
      `INSERT INTO "ITM_OPBL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","DATA_TYPE","CARRIED_FROM")
       VALUES ($1,'01','01',$2,'000','G',1,'GT1',1,10,10,'A',$3)`,
      tenantId,
      YEAR,
      last,
    );
    await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'N');
    try {
      const refused = await call(
        'POST',
        '/purchase-returns',
        purchase('PRT', [{ ...LINE, grossWt: 10.001, netWt: 10.001 }]),
      );
      expect(refused.statusCode).toBe(400);
      expect(refused.body).toContain('Negative Stock is Not Allow Curent Stock = 10.000 ');
      await create('/purchase-returns', purchase('PRT', [LINE]));
    } finally {
      await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'Y');
      for (const table of ['MAIN_STOCK', 'ITM_OPBL'])
        await exec(
          `DELETE FROM "${table}" WHERE tenant_id=$1 AND "IT_CODE"='GT1' AND ("VCH_NO"='90001' OR "CO_BOOK"='000')`,
          tenantId,
        );
    }
  });

  it('B113: with two tax masters at 3% the purchase and the return save by code; GET entry-helps lists the parents (TR_PURC.cs:15211)', async () => {
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,'01','T3',0,'SECOND 3 PCT',3,'GSTINPUT')`,
      tenantId,
    );
    try {
      const byRate = await call('POST', '/purchases', purchase('PR', [LINE]));
      expect(byRate.statusCode).toBe(400);
      expect(byRate.body).toContain('tax rate maps to multiple configurations');
      const vchNo = await create('/purchases', purchase('PR', [LINE], { taxCode: '10' }));
      const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
      expect(head).toMatchObject({ TAX_CODE: '10' });
      const ret = await create('/purchase-returns', purchase('PRT', [LINE], { taxCode: '10' }));
      const [rhead] = await rows('PR_DATA', 'PRT', ret, '"VCH_NO"');
      expect(rhead).toMatchObject({ TAX_CODE: '10' });
      const listed = (await call('GET', '/purchase-returns/entry-helps')).json().taxes;
      expect(listed.filter((t: any) => t.pct === 3).map((t: any) => t.code)).toEqual(['10', 'T3']);
    } finally {
      await exec(`DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"='T3'`, tenantId);
    }
  });

  it('B23: GET /context/books?family=purchase lists the blank-family desktop book 043 as PURCHASE', async () => {
    const listed = await call('GET', '/context/books?family=purchase');
    expect(listed.statusCode, listed.body).toBe(200);
    const book = (listed.json() as Array<Record<string, unknown>>).find((b) => b.CO_BOOK === '043');
    expect(book).toMatchObject({ CO_BOOK: '043', MAIN_BOOK: 'PURCHASE' });
  });

  it('B06 + B07: a TAG PURCHASE line with a blank tag is numbered as NewTagNo does (TR_PURC_HM.cs:5824-5900), WITH_STOCK N (:8025)', async () => {
    // PR_CODE + TAG_TYPE from ITEM_MAST (:5287-5288); location 01 adds "1" (:5890-5892); 5 digits (:5868).
    await exec(
      `UPDATE "ITEM_MAST" SET "PR_CODE"='GT',"TAG_TYPE"='A' WHERE tenant_id=$1 AND "IT_CODE"='GT1'`,
      tenantId,
    );
    try {
      const first = await create('/purchases', purchase('TPR', [LINE, LINE]));
      const tags = await rows('BAR_DETL', 'TPR', first);
      expect(
        tags.map((r) => [String(r.TAG_NO).trim(), Number(r.TAG_SRNO), r.PR_CODE, r.TAG_TYPE]),
      ).toEqual([
        ['GTA100001', 1, 'GT', 'A'],
        ['GTA100002', 2, 'GT', 'A'],
      ]);
      const detail = await rows('PR_DETL', 'TPR', first);
      expect(detail.map((r) => [r.WITH_STOCK, String(r.TAG_NO).trim()])).toEqual([
        ['N', 'GTA100001'],
        ['N', 'GTA100002'],
      ]);
      const stock = await rows('MAIN_STOCK', 'TPR', first, '"ISR_NO"');
      expect(stock.map((r) => String(r.TAG_NO).trim())).toEqual(['GTA100001', 'GTA100002']);
      expect(await rows('BAR_DATA', 'TPR', first, '"VCH_NO"')).toHaveLength(1);
      // The next voucher continues from the highest stored TAG_SRNO of GT + A (:5848).
      const second = await create('/purchases', purchase('TPR', [LINE]));
      expect((await rows('BAR_DETL', 'TPR', second)).map((r) => String(r.TAG_NO).trim())).toEqual([
        'GTA100003',
      ]);
      // CO_SET.VB_IMPORT Y: a 4-digit serial (:5853-5864).
      await setFlag('CO_SET', 'VB_IMPORT', 'Y');
      const third = await create('/purchases', purchase('TPR', [LINE]));
      expect((await rows('BAR_DETL', 'TPR', third)).map((r) => String(r.TAG_NO).trim())).toEqual([
        'GTA10004',
      ]);
    } finally {
      await setFlag('CO_SET', 'VB_IMPORT', 'N');
      await exec(
        `UPDATE "ITEM_MAST" SET "PR_CODE"=NULL,"TAG_TYPE"=NULL WHERE tenant_id=$1 AND "IT_CODE"='GT1'`,
        tenantId,
      );
    }
  });

  it('B06: an item with no PR_CODE gets no tag on a TAG PURCHASE book (TR_PURC_HM.cs:5826-5829) and still moves stock (Ac_Stock.cs:142)', async () => {
    const vchNo = await create('/purchases', purchase('TPR', [LINE]));
    expect((await rows('PR_DETL', 'TPR', vchNo)).map((r) => String(r.TAG_NO ?? '').trim())).toEqual(
      [''],
    );
    expect(await rows('BAR_DETL', 'TPR', vchNo)).toEqual([]);
    const stock = await rows('MAIN_STOCK', 'TPR', vchNo, '"ISR_NO"');
    expect(stock.map((r) => [String(r.TAG_NO).trim(), Number(r.ITM_GWT)])).toEqual([['N', 10]]);
  });

  it('B206: with a bill discount TAX_DATA keeps the pre-discount NET_AMT beside DISC_AMT (Ac_Tax.cs:122)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE], { discountAmount: 1000 }));
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    expect([Number(head!.NET_AMT), Number(head!.DISC_AMT)]).toEqual([45000, 1000]);
    const tax = await rows('TAX_DATA', 'PR', vchNo);
    expect(tax.map((r) => [Number(r.NET_AMT), Number(r.DISC_AMT)])).toEqual([
      [45000, 1000],
      [45000, 1000],
    ]);
  });

  it('B217: the totals grid Tax Amt is saved as typed: a discount typed after the items keeps the tax on the full net (TR_PURC.cs:15477-15490)', async () => {
    // Net 45,000; tax 3% of 45,000 = 1,350 held when the discount 1,000 is typed; total 44,000 + 1,350 = 45,350.
    const vchNo = await create(
      '/purchases',
      purchase('PR', [LINE], { discountAmount: 1000, taxAmount: 1350 }),
    );
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    expect([head!.TAX_AMT, head!.CGST_TAX, head!.SGST_TAX, head!.TOT_AMT].map(Number)).toEqual([
      1350, 675, 675, 45350,
    ]);
    const tax = await rows('TAX_DATA', 'PR', vchNo);
    expect(tax.map((r) => Number(r.TAX_AMT))).toEqual([675, 675]);
    const ledger = await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"');
    const dr = ledger.reduce((n, r) => n + Number(r.DR_AMT), 0);
    const cr = ledger.reduce((n, r) => n + Number(r.CR_AMT), 0);
    expect(Math.round(dr * 100)).toBe(Math.round(cr * 100));
    // Without a typed amount the tax is derived from net - discount, as before.
    const derived = await create('/purchases', purchase('PR', [LINE], { discountAmount: 1000 }));
    const [d] = await rows('PR_DATA', 'PR', derived, '"VCH_NO"');
    expect(Number(d!.TAX_AMT)).toBe(1320);
  });

  it('B208: the voucher-level AC_DATA rows carry the bill number (Ac_Ledr.cs:377, :414, :426)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE], { billNo: 'X1' }));
    const ledger = await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"');
    expect(ledger.length).toBeGreaterThan(0);
    // The voucher-level legs (01 party, 12 tax) carry A.BILL_NO; the per-line purchase leg STR(SR_NO)+'08' carries ''
    // (Ac_Ledr.cs:410, B255: the line path keys every line).
    expect(
      ledger.map((r) => [
        String(r.LEDR_KEY).trimEnd().slice(-12).trim(),
        String(r.BILL_NO ?? '').trim(),
      ]),
    ).toEqual([
      ['108', ''],
      [String(ledger[1]!.LEDR_KEY).trimEnd().slice(-12).trim(), 'X1'],
      [String(ledger[2]!.LEDR_KEY).trimEnd().slice(-12).trim(), 'X1'],
    ]);
    expect(ledger.slice(1).map((r) => String(r.LEDR_KEY).trimEnd().slice(-2))).toEqual([
      '01',
      '12',
    ]);
  });

  it('B207: with a bill discount the party is credited TOT + DISC, Purchase debited NET_AMT, and the discount pair posts (Ac_Ledr.cs:377, :414, :462-464)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [LINE], { discountAmount: 1000, billNo: 'D1' }),
    );
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    const tot = Number(head!.TOT_AMT);
    const tax = Number(head!.TAX_AMT);
    expect([Number(head!.NET_AMT), Number(head!.DISC_AMT)]).toEqual([45000, 1000]);
    const ledger = await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"');
    const leg = (suffix: string) => {
      const row = ledger.find((r) =>
        String(r.LEDR_KEY)
          .trim()
          .endsWith(vchNo + suffix),
      );
      expect(row, `leg ${suffix}`).toBeTruthy();
      return [
        String(row!.AC_CODE).trim(),
        String(row!.LD_CODE).trim(),
        Number(row!.DR_AMT),
        Number(row!.CR_AMT),
      ];
    };
    // Ac_Ledr.cs:377 key 01: party Cr TOT_AMT + DISC_AMT, LD_CODE the book slot 1.
    expect(leg('01')).toEqual(['SUPT1', '00008', 0, tot + 1000]);
    // Ac_Ledr.cs:462 key 27: party Dr DISC_AMT against slot 5; :464 key 28: slot 5 Cr DISC_AMT.
    expect(leg('27')).toEqual(['SUPT1', 'DISCOUNT', 1000, 0]);
    expect(leg('28')).toEqual(['DISCOUNT', 'SUPT1', 0, 1000]);
    const purchaseDr = ledger
      .filter((r) => String(r.AC_CODE).trim() === '00008')
      .reduce((n, r) => n + Number(r.DR_AMT), 0);
    expect(purchaseDr).toBe(45000);
    const dr = ledger.reduce((n, r) => n + Number(r.DR_AMT), 0);
    const cr = ledger.reduce((n, r) => n + Number(r.CR_AMT), 0);
    expect(Math.round(dr * 100)).toBe(Math.round(cr * 100));
    expect(Math.round(dr * 100)).toBe(Math.round((45000 + tax + 1000) * 100));
    // The day book of the same voucher (Purc_Rojmel) shows the same purchase and discount amounts.
    const rojmel = await rows('ROJ_MEL_DATA', 'PR', vchNo, '"LEDR_KEY"');
    const book = (ac: string, side: 'DR_AMT' | 'CR_AMT') =>
      rojmel
        .filter((r) => String(r.AC_CODE).trim() === ac)
        .reduce((n, r) => n + Number(r[side]), 0);
    expect(book('DISCOUNT', 'CR_AMT')).toBe(1000);
  });

  it('B205: a labour rate with no L Type takes CO_SET.LBR_TYPE, blank -> G, and charges on gross (TR_PURC.cs:6506, :7449-7463)', async () => {
    await setFlag('CO_SET', 'LBR_TYPE', '');
    // The Win(2) C2-01 line: Gr 12.345, Oth 0.345, Net 12, touch 91.6 (fine 10.992), rate 6,012.5, LRate 123.45.
    const line = {
      itCode: 'GT1',
      pcs: 1,
      grossWt: 12.345,
      lessWt: 0.345,
      netWt: 12,
      touch: 91.6,
      rate: 6012.5,
      labourRate: 123.45,
    };
    const vchNo = await create('/purchases', purchase('PR', [line]));
    const [d] = await rows('PR_DETL', 'PR', vchNo);
    expect([d!.LBR_TYPE, Number(d!.LBR_AMT), Number(d!.TOT_AMT), Number(d!.ITM_OTH_WT)]).toEqual([
      'G',
      1524,
      67613,
      0.345,
    ]);
    // An explicit desktop code is kept: N charges on net + ghat (12 x 123.45 = 1,481.4 -> 1,481).
    const vchN = await create('/purchases', purchase('PR', [{ ...line, labourType: 'N' }]));
    const [n] = await rows('PR_DETL', 'PR', vchN);
    expect([n!.LBR_TYPE, Number(n!.LBR_AMT)]).toEqual(['N', 1481]);
    // CO_SET.LBR_TYPE N is the default when set.
    await setFlag('CO_SET', 'LBR_TYPE', 'N');
    try {
      const vchC = await create('/purchases', purchase('PR', [line]));
      const [c] = await rows('PR_DETL', 'PR', vchC);
      expect([c!.LBR_TYPE, Number(c!.LBR_AMT)]).toEqual(['N', 1481]);
    } finally {
      await setFlag('CO_SET', 'LBR_TYPE', '');
    }
  });

  it('B230: an untagged return line is ENTRY_TYPE P with the item name/type/rate type; its stock row carries ISR_NO and KR_* (TR_KR_ISU.cs:5160-5212, Ac_Stock.cs:331)', async () => {
    await exec(
      `UPDATE "ITEM_MAST" SET "RATE_TYPE"='G' WHERE tenant_id=$1 AND "IT_CODE"='GT1'`,
      tenantId,
    );
    await exec(
      `UPDATE "AC_MAST" SET "AC_MOBILE"='9876500001' WHERE tenant_id=$1 AND "AC_CODE"='SUPT1'`,
      tenantId,
    );
    try {
      await create('/purchases', purchase('PR', [LINE]));
      const vchNo = await create('/purchase-returns', purchase('PRT', [LINE]));
      const [d] = await rows('PR_DETL', 'PRT', vchNo);
      expect([d!.ENTRY_TYPE, d!.IT_DESC, d!.IT_TYPE, d!.RATE_TYPE, d!.WITH_STOCK]).toEqual([
        'P',
        'WPT1 GOLD ORNAMENT',
        'G',
        'G',
        'Y',
      ]);
      const [m] = await rows('MAIN_STOCK', 'PRT', vchNo);
      expect([
        Number(m!.SR_NO),
        Number(m!.ISR_NO),
        Number(m!.KR_NWT),
        Number(m!.KR_TOUCH),
        Number(m!.KR_FINE),
      ]).toEqual([1, 1, 10, 75, 7.5]);
      // The rest of the Purc_Rtn_Stk row (Ac_Stock.cs:331): stock date = VCH_DATE, wastage, pieces as typed, blanks.
      const [d2] = await query(
        `SELECT "VCH_DATE"::text d FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='PRT' AND "VCH_NO"=$2`,
        tenantId,
        vchNo,
      );
      expect([
        m!.STK_DATE,
        Number(m!.KR_WEST),
        Number(m!.ITM_PCS),
        m!.EMP_CODE,
        m!.ITM_LOT,
        String(m!.ITM_DISC),
      ]).toEqual([String(d2!.d).slice(0, 10), 0, 1, '', '', '0']);
      const [h] = await rows('PR_DATA', 'PRT', vchNo, '"VCH_NO"');
      expect(String(h!.MOBILE ?? '').trim()).toBe('9876500001');
    } finally {
      await exec(
        `UPDATE "ITEM_MAST" SET "RATE_TYPE"=NULL WHERE tenant_id=$1 AND "IT_CODE"='GT1'`,
        tenantId,
      );
    }
  });

  it('B218: a tagged return needs no original purchase; it carries the tag counter, WITH_STOCK Y and the Ref No (TR_KR_ISU.cs:3408, :5174, :5212)', async () => {
    await create('/purchases', purchase('PR', [{ ...LINE, tagNo: 'WT2001' }]));
    // The tag's counter, as a desktop tag carries it (BAR_DETL.TBL_CODE).
    await exec(
      `UPDATE "BAR_DETL" SET "TBL_CODE"='002' WHERE tenant_id=$1 AND "TAG_NO"='WT2001'`,
      tenantId,
    );
    const vchNo = await create(
      '/purchase-returns',
      purchase('PRT', [{ ...LINE, tagNo: 'WT2001', labourRate: 100, labourType: 'N' }], {
        billNo: 'C2RT1',
      }),
    );
    const [d] = await rows('PR_DETL', 'PRT', vchNo);
    expect([d!.TAG_NO, String(d!.TBL_CODE).trim(), d!.WITH_STOCK, Number(d!.LBR_AMT)]).toEqual([
      'WT2001',
      '002',
      'Y',
      1000,
    ]);
    // Purc_Rtn_Stk copies the counter onto the stock-out row (Ac_Stock.cs:331): the tag leaves counter 002.
    const [out] = await rows('MAIN_STOCK', 'PRT', vchNo);
    expect(String(out!.TBL_CODE).trim()).toBe('002');
    const [h] = await rows('PR_DATA', 'PRT', vchNo, '"VCH_NO"');
    expect(String(h!.BILL_NO).trim()).toBe('C2RT1');
    const stock = await query(
      `SELECT "ITM_SIGN" FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='WT2001' ORDER BY row_id`,
      tenantId,
    );
    expect(stock.map((r) => r.ITM_SIGN)).toEqual(['+', '-']);
    // The tag is out of stock now: a second return of it is refused.
    const again = await call(
      'POST',
      '/purchase-returns',
      purchase('PRT', [{ ...LINE, tagNo: 'WT2001' }]),
    );
    expect(again.statusCode, again.body).not.toBe(201);
  });

  it('B101: a non-tax return with a typed rate still writes no TAX_DATA; the tax leg follows PR_DATA (Ac_Tax.cs:229-246)', async () => {
    await create('/purchases', purchase('PR', [LINE]));
    const vchNo = await create('/purchase-returns', purchase('RF', [LINE], { taxCode: '10' }));
    const [head] = await rows('PR_DATA', 'RF', vchNo, '"VCH_NO"');
    expect(Number(head!.TAX_AMT)).toBe(1350);
    expect(await rows('TAX_DATA', 'RF', vchNo)).toEqual([]);
    const supplier = await rows('AC_DATA', 'RF', vchNo, '"LEDR_KEY"');
    expect(
      supplier.filter((r) => r.AC_CODE === 'SUPT1').reduce((s, r) => s + Number(r.DR_AMT), 0),
    ).toBe(46350);
  });

  it('U14: the narration F1 lists earlier narrations shorter than the help length (TR_PURC.cs:14859)', async () => {
    await create('/purchases', purchase('PR', [LINE], { vchDesc: 'CASH BUY' }));
    await create('/purchases', purchase('PR', [LINE], { vchDesc: 'X'.repeat(40) }));
    const answer = await call('GET', '/purchases/entry-helps');
    expect(answer.statusCode, answer.body).toBe(200);
    expect(answer.json().narrations).toEqual(['CASH BUY']);
  });
});
