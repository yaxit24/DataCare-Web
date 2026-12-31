import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B157: on a Lite company a Sales row picked from an MRP tag saves the MRP as labour, as the desktop's Enter walk leaves
 * it (core saleLiteMrp.ts, TR_SALE.cs of the NextDm Lite build):
 * - COL_MAST 'SALES' Mrp `YES_NO = 'N'` (installer company 01, copied by seedCompany) gives the Mrp cell width 0
 *   (MSG_CLEAR :8963-8979); Lbr%, LDisc% and LDiscAmt are hidden too.
 * - The tag pick fills Mrp (:12481); the MRP branch of CommPassTotal makes TotAmt the MRP and blanks ItRate, ItAmt,
 *   LbrAmt, LbrRate and OthAmt (:11109-11165); MSG_EnterCell blanks the hidden Mrp (:9148-9154); the TotAmt leave
 *   with Mrp blank and Tax% 0 makes LbrAmt = TotAmt - OthAmt - ItAmt (:11245-11252); the save writes the cells
 *   (:15257-15271).
 * - Win(2)'s live Lite test (issue #480 D1 item 2): tag Mrp 25000, 5.000 g, saved SL_DETL ITM_RATE 0, ITM_AMT 0,
 *   LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT 25000; Net 25000, GST 3% 750, Total 25750.
 *
 * Hand-derived rows: line TOT_AMT = NET_AMT = LBR_AMT = 25000; bill tax 25000 x 3% = 750 (CGST 375 + SGST 375), total
 * 25750; ledger: sales income Cr 25000, tax Cr 750, party Dr 25750. A second tag with Lbr% 5, OthAmt 300 and the day's
 * rate 6000 on its row: Lbr% hidden is blanked by the walk (LBR_PRC 0), OthAmt and ItRate by the MRP branch, so it saves
 * LBR_AMT 12000 only.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'sale-lite-mrp-db';
const PASSWORD = 'Sale-Lite-Mrp!2026';
const SECRET = 'sale-lite-mrp-route-test-signing-secret-over-32-chars';
const LOGIN = 'counter';
const BOOK = 'SL';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Lite MRP tag prices into labour on Sales (B157)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = async (sql: string, ...params: unknown[]) =>
    (await owner.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
  const wipe = async () => {
    const found: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of found)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const inject = (method: 'POST' | 'GET' | 'PUT', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });

  /** A tag in stock; `cells` seeds the hidden cells a Lite company cannot type (the D2 tag with them non-zero). */
  const stockTag = async (
    tagNo: string,
    serial: number,
    mrp: number,
    cells: {
      touch?: number;
      west?: number;
      ghtPct?: number;
      ghtWt?: number;
      bag?: number;
      style?: string;
    } = {},
  ) => {
    const vchSrno = 100315700000 + serial;
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
         "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","TBL_CODE","EMP_ISU","LBR_TYPE","ITM_MRP",
         "ITM_TOUCH","ITM_WEST_PRC","ITM_GHT_PRC","ITM_GHT_WT","BAG_WT","ITM_STYLE")
       VALUES ($1,'01','01',$2,'TO','00006',$5,$3::date,'TAG OPENING','I',$4,$6,'ORGM',1,5,5,'001','N','G',$7,
               $8,$9,$10,$11,$12,$13)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      vchSrno,
      mrp,
      cells.touch ?? 0,
      cells.west ?? 0,
      cells.ghtPct ?? 0,
      cells.ghtWt ?? 0,
      cells.bag ?? 0,
      cells.style ?? '',
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TO','00006',$5,1,$3::date,'ORGM',$4,$6,'P','+',1,1,5,5)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      vchSrno,
    );
    return vchSrno;
  };
  /** The row the tag scan fills (GET /sales/tag-scan) as the page would send it without its own walk. */
  const tagLine = (tagNo: string, vchSrno: number, mrp: number, extra = {}) => ({
    itCode: 'ORGM',
    tagNo,
    vchSrno,
    pcs: 1,
    grossWt: 5,
    netWt: 5,
    labourBasis: 'G',
    mrp,
    ...extra,
  });
  const sell = async (lines: unknown[]) => {
    const saved = await inject('POST', '/sales', {
      coBook: BOOK,
      acCode: 'CUST01',
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines,
    });
    expect(saved.statusCode, saved.body).toBe(201);
    return String((saved.json() as { vchNo: number }).vchNo).padStart(5, '0');
  };
  const detail = (vchNo: string) =>
    rows(
      `SELECT btrim("TAG_NO"::text) tag,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"LBR_PRC"::float8 pct,
              "LBR_RATE"::float8 lrate,btrim("LBR_TYPE"::text) ltype,"LBR_AMT"::float8 lamt,"OTH_AMT"::float8 oth,
              "ITM_MRP"::float8 mrp,"TOT_AMT"::float8 tot,"NET_AMT"::float8 net
         FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const header = async (vchNo: string) =>
    (
      await rows(
        `SELECT "NET_AMT"::float8 net,"TAX_AMT"::float8 tax,"CGST_TAX"::float8 cgst,"SGST_TAX"::float8 sgst,
                "TOT_AMT"::float8 tot
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      )
    )[0];
  /** The voucher's ledger, summed by account. */
  const ledger = async (vchNo: string) => {
    const legs = (await rows(
      `SELECT btrim("AC_CODE"::text) ac, sum("DR_AMT")::float8 dr, sum("CR_AMT")::float8 cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 GROUP BY 1 ORDER BY 1`,
      tenantId,
      BOOK,
      vchNo,
    )) as Array<{ ac: string; dr: number; cr: number }>;
    return Object.fromEntries(legs.map((l) => [l.ac, { dr: l.dr, cr: l.cr }]));
  };
  const showMrp = (yes: 'Y' | 'N') =>
    exec(
      `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALES' AND "COL_NAME"='Mrp'`,
      tenantId,
      yes,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','01','GOLD JEWELLERY','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE") VALUES ($1,'01','ORGM','GOLD ORNAMENTS MRP','G','01','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,'01','01','CUST01','D1 PARTY','L','30')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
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
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('a new company shows Lbr% on Sales (owner decision, 31 Dec)', async () => {
    const answer = await inject('GET', '/sales/entry-helps');
    expect((answer.json() as { hiddenColumns: string[] }).hiddenColumns).not.toContain('LBR%');
    // The cases below follow a company with the installer's own setup.
    await owner.$executeRawUnsafe(
      `UPDATE "COL_MAST" SET "YES_NO"='N' WHERE tenant_id=$1 AND "BOOK_NAME"='SALES' AND "COL_NAME"='Lbr%'`,
      tenantId,
    );
  });

  it('the installer setup hides the Sales Mrp, Lbr% and line discount cells (TR_SALE.cs:8963-8979)', async () => {
    const answer = await inject('GET', '/sales/entry-helps');
    expect(answer.statusCode, answer.body).toBe(200);
    const hidden = (answer.json() as { hiddenColumns: string[] }).hiddenColumns;
    expect(hidden).toEqual(expect.arrayContaining(['MRP', 'LBR%', 'LDISC%', 'LDISCAMT']));
    expect(hidden).not.toContain('LBRAMT');
  });

  it('an MRP tag saves LBR_AMT 25000, ITM_AMT 0, ITM_MRP 0; tax and ledger follow (Win(2) D1 item 2)', async () => {
    const serial = await stockTag('ORG00011', 1, 25000);
    const vchNo = await sell([tagLine('ORG00011', serial, 25000)]);
    expect(await detail(vchNo)).toEqual([
      {
        tag: 'ORG00011',
        rate: 0,
        amt: 0,
        pct: 0,
        lrate: 0,
        ltype: 'G',
        lamt: 25000,
        oth: 0,
        mrp: 0,
        tot: 25000,
        net: 25000,
      },
    ]);
    expect(await header(vchNo)).toEqual({
      net: 25000,
      tax: 750,
      cgst: 375,
      sgst: 375,
      tot: 25750,
    });
    const legs = await ledger(vchNo);
    expect(legs.SALES).toEqual({ dr: 0, cr: 25000 });
    expect(legs.CUST01).toEqual({ dr: 25750, cr: 0 });
    const taxCr = Object.entries(legs)
      .filter(([ac]) => ac !== 'SALES' && ac !== 'CUST01')
      .reduce((s, [, l]) => s + l.cr - l.dr, 0);
    expect(taxCr).toBeCloseTo(750, 2);
  });

  it('the MRP branch blanks the tag row rate and other amount, the walk its hidden Lbr%', async () => {
    const serial = await stockTag('ORG00012', 2, 12000);
    const vchNo = await sell([
      tagLine('ORG00012', serial, 12000, { rate: 6000, labourPct: 5, otherAmount: 300 }),
    ]);
    expect(await detail(vchNo)).toEqual([
      expect.objectContaining({ rate: 0, amt: 0, pct: 0, lrate: 0, lamt: 12000, oth: 0, mrp: 0 }),
    ]);
    expect(await detail(vchNo)).toEqual([expect.objectContaining({ tot: 12000, net: 12000 })]);
    expect(await header(vchNo)).toMatchObject({ net: 12000, tax: 360, tot: 12360 });
  });

  it('a company that shows the Mrp cell bills the row at its Mrp, the rate and amounts blank (TR_SALE.cs:11109-11165)', async () => {
    await showMrp('Y');
    try {
      const answer = await inject('GET', '/sales/entry-helps');
      expect((answer.json() as { hiddenColumns: string[] }).hiddenColumns).not.toContain('MRP');
      const serial = await stockTag('ORG00013', 3, 25000);
      const vchNo = await sell([
        tagLine('ORG00013', serial, 25000, { rate: 6000, labourType: 'fixed', labourFixed: 500 }),
      ]);
      // Not 5 g x 6000 + 500 labour = 30500: CommPassTotal sets Tot Amt to the Mrp and blanks cells 22, 23, 26, 27, 29.
      expect(await detail(vchNo)).toEqual([
        expect.objectContaining({ rate: 0, amt: 0, lamt: 0, oth: 0, mrp: 25000, net: 25000 }),
      ]);
      expect(await header(vchNo)).toMatchObject({ net: 25000, tax: 750, tot: 25750 });
      // A typed Mrp on a row without a tag, LDisc% 10: 25000 - 2500 = 22500.
      const loose = await sell([
        { itCode: 'ORGM', grossWt: 5, netWt: 5, rate: 6000, mrp: 25000, discountPct: 10 },
      ]);
      expect(await detail(loose)).toEqual([
        expect.objectContaining({ rate: 0, amt: 0, lamt: 0, mrp: 25000, tot: 22500, net: 22500 }),
      ]);
    } finally {
      await showMrp('N');
    }
  });

  it('a tag row without an MRP is priced as before: only a non-zero hidden Mrp starts the walk', async () => {
    const serial = await stockTag('ORG00014', 4, 0);
    const vchNo = await sell([tagLine('ORG00014', serial, 0, { rate: 6000 })]);
    expect(await detail(vchNo)).toEqual([
      expect.objectContaining({ rate: 6000, amt: 30000, lamt: 0, mrp: 0, net: 30000 }),
    ]);
  });

  /** SL_DETL's hidden cells (issue #480 D2) and the amounts that follow from them. */
  const hiddenCells = (vchNo: string) =>
    rows(
      `SELECT btrim("TAG_NO"::text) tag,btrim(coalesce("TBL_CODE",'')) tbl,coalesce("ITM_STYLE",'') style,
              "BAG_WT"::float8 bag,"ITM_GHT_PRC"::float8 ghtpct,"ITM_GHT_WT"::float8 ghtwt,"ITM_TOUCH"::float8 touch,
              "ITM_WEST_PRC"::float8 west,"ITM_FINE"::float8 fine,btrim(coalesce("RATE_WITH",'')) rw,
              "ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"LBR_AMT"::float8 lamt,"NET_AMT"::float8 net
         FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  /** The tag row as GET /sales/tag-scan fills it (D2 tag: Touch 91.6, West% 2, Ght% 1, GhtWt 0.05, Bag 0.2, Style). */
  const d2Cells = { touch: 91.6, west: 2, ghtPct: 1, ghtWt: 0.05, bag: 0.2, style: 'RING' };
  const d2Line = (tagNo: string, vchSrno: number) =>
    tagLine(tagNo, vchSrno, 0, {
      tblCode: '001',
      style: 'RING',
      bagWt: 0.2,
      ghtPct: 1,
      ghtWt: 0.05,
      touch: 91.6,
      westPct: 2,
      // A Fine the line sends (as figured from the tag's touch): the walk blanks the hidden Fine and works it out again.
      fineWt: 4.727,
      rate: 6000,
      rateWith: 'F',
      labourType: 'fixed',
      labourFixed: 500,
    });

  it('D2: the Lite walk blanks every hidden cell of a tag row, keeps Counter and RtWith, Fine = NetWt', async () => {
    const serial = await stockTag('ORG00015', 5, 0, d2Cells);
    const vchNo = await sell([d2Line('ORG00015', serial)]);
    // Hand-derived: Style '', Bag / Ght% / GhtWt / Touch / West% 0 (TR_SALE.cs:9214-9240), TBL_CODE 001 (col 4
    // exempt), RATE_WITH F as sent; Fine = NetWt + GhtWt = 5 + 0 (:10753-10760); ItAmt = 5 x 6000 = 30000 on the fine
    // basis; labour 500; NET 30500.
    expect(await hiddenCells(vchNo)).toEqual([
      {
        tag: 'ORG00015',
        tbl: '001',
        style: '',
        bag: 0,
        ghtpct: 0,
        ghtwt: 0,
        touch: 0,
        west: 0,
        fine: 5,
        rw: 'F',
        rate: 6000,
        amt: 30000,
        lamt: 500,
        net: 30500,
      },
    ]);
    // Bill: 30500 x 3% = 915 (CGST 457.50 + SGST 457.50), total 31415; ledger from the same amounts.
    expect(await header(vchNo)).toEqual({
      net: 30500,
      tax: 915,
      cgst: 457.5,
      sgst: 457.5,
      tot: 31415,
    });
    const legs = await ledger(vchNo);
    expect(legs.SALES).toEqual({ dr: 0, cr: 30500 });
    expect(legs.CUST01).toEqual({ dr: 31415, cr: 0 });
  });

  it('C10: a row of the reopened bill keeps its hidden cells, a hidden Mrp included (TR_SALE.cs:14375-14430, :11109-11165)', async () => {
    const serial = await stockTag('ORG00090', 90, 0, d2Cells);
    const line = d2Line('ORG00090', serial);
    const vchNo = await sell([line]);
    const edit = async (cells: object) => {
      const { version } = (await inject('GET', `/sales/${vchNo}?coBook=${BOOK}`)).json();
      const saved = await inject('PUT', `/sales/${vchNo}`, {
        ...{ coBook: BOOK, vchDate: DAY, acCode: 'CUST01', expectedVersion: version },
        ...{ taxRatePct: 3, interState: false },
        lines: [{ ...line, ...cells }],
      });
      expect(saved.statusCode, saved.body).toBe(200);
      return (await hiddenCells(vchNo))[0];
    };
    // As a company that shows the columns stored the row, before it hid them.
    expect(await edit({ storedRow: true, metalAmount: 28362 })).toMatchObject({
      ...{ style: 'RING', bag: 0.2, ghtpct: 1, ghtwt: 0.05, touch: 91.6, west: 2, fine: 4.727 },
      ...{ amt: 28362, net: 28862 },
    });
    // A row the operator picked again is walked as a new one (D2).
    expect(await edit({})).toMatchObject({ style: '', bag: 0, ghtpct: 0, touch: 0, west: 0 });
    // The Mrp in cell 30 prices the row: Tot Amt 1200, no rate, amount or labour.
    await edit({ storedRow: true, mrp: 1200 });
    expect((await detail(vchNo))[0]).toMatchObject({ mrp: 1200, lamt: 0, tot: 1200, net: 1200 });
  });

  it('D2: a no-tag line saves Fine = NetWt and the 001 Counter of a blank tag cell (TR_SALE.cs:15388-15400)', async () => {
    const vchNo = await sell([
      {
        itCode: 'ORGM',
        pcs: 1,
        grossWt: 4,
        netWt: 4,
        touch: 91.6,
        westPct: 2,
        rate: 6000,
        rateWith: 'F',
      },
    ]);
    expect(await hiddenCells(vchNo)).toEqual([
      expect.objectContaining({
        tag: 'N',
        tbl: '001',
        touch: 0,
        west: 0,
        fine: 4,
        amt: 24000,
        net: 24000,
      }),
    ]);
  });

  it('D2: a cell the company shows is not blanked by the walk (only crossed hidden cells are); Style has no width on Lite', async () => {
    const shown = ['BagWt', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine'];
    const show = (yes: 'Y' | 'N') =>
      exec(
        `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALES'
            AND "COL_NAME" = ANY($3::text[])`,
        tenantId,
        yes,
        shown,
      );
    await show('Y');
    try {
      const serial = await stockTag('ORG00016', 6, 0, d2Cells);
      const vchNo = await sell([d2Line('ORG00016', serial)]);
      expect(await hiddenCells(vchNo)).toEqual([
        expect.objectContaining({
          tbl: '001',
          style: '',
          bag: 0.2,
          ghtpct: 1,
          ghtwt: 0.05,
          touch: 91.6,
          west: 2,
          fine: 4.727,
          amt: 28362,
        }),
      ]);
    } finally {
      await show('N');
    }
  });

  /** B265: CO_SET.SL_ROW_CHANGE as stored (null: the column blank). */
  const setRowChange = (value: string | null) =>
    exec(
      `UPDATE "CO_SET" SET "SL_ROW_CHANGE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      value,
    );
  const rowChange = async () =>
    ((await inject('GET', '/sales/entry-helps')).json() as { rowChange?: boolean }).rowChange;
  const stockOut = (vchNo: string) =>
    rows(
      `SELECT btrim("TAG_NO"::text) tag,"ITM_SIGN" sign,"ITM_PCS"::float8 pcs,"ITM_GWT"::float8 gwt,"ITM_NWT"::float8 nwt
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );

  /**
   * B265: with CO_SET.SL_ROW_CHANGE 'Y' a tag picked on the last row ends in a new row (TR_SALE.cs:12716-12733): the
   * picked row is never walked and saves the tag's own values.
   */
  it('B265: a new company has SL_ROW_CHANGE N; only an exact Y skips the walk (MS_OPNCOMP.cs:673, :749-751)', async () => {
    const [seeded] = await rows(
      `SELECT "SL_ROW_CHANGE" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    expect(seeded).toEqual({ v: 'N' });
    try {
      for (const [stored, skips] of [
        ['N', false],
        [null, false],
        ['', false],
        ['y', false],
        ['Y', true],
      ] as const) {
        await setRowChange(stored);
        expect(await rowChange(), `stored ${stored}`).toBe(skips);
      }
    } finally {
      await setRowChange('N');
    }
  });

  it('B265: with SL_ROW_CHANGE Y a tag row keeps its hidden cells; amounts, stock and ledger follow them', async () => {
    await setRowChange('Y');
    try {
      const serial = await stockTag('ORG00017', 7, 0, d2Cells);
      const vchNo = await sell([d2Line('ORG00017', serial)]);
      // Fine (5 + 0.05) x (91.6 + 2) / 100 = 4.727; ItAmt 4.727 x 6000 = 28,362; labour 500; NET 28,862.
      expect(await hiddenCells(vchNo)).toEqual([
        {
          tag: 'ORG00017',
          tbl: '001',
          style: 'RING',
          bag: 0.2,
          ghtpct: 1,
          ghtwt: 0.05,
          touch: 91.6,
          west: 2,
          fine: 4.727,
          rw: 'F',
          rate: 6000,
          amt: 28362,
          lamt: 500,
          net: 28862,
        },
      ]);
      expect(await stockOut(vchNo)).toEqual([
        { tag: 'ORG00017', sign: '-', pcs: 1, gwt: 5, nwt: 5 },
      ]);
      const head = (await header(vchNo)) as { net: number; tax: number };
      expect(head).toMatchObject({ net: 28862, tax: 865.86 });
      expect((await ledger(vchNo)).SALES).toEqual({ dr: 0, cr: 28862 });
    } finally {
      await setRowChange('N');
    }
  });

  it('B265: with Y a hidden Mrp stays and prices the row (TR_SALE.cs:11109-11165): ITM_MRP 25000, no rate, labour or other', async () => {
    await setRowChange('Y');
    try {
      const serial = await stockTag('ORG00018', 8, 25000);
      const vchNo = await sell([
        tagLine('ORG00018', serial, 25000, { labourPct: 5, otherAmount: 300, rate: 6000 }),
      ]);
      expect(await detail(vchNo)).toEqual([
        {
          tag: 'ORG00018',
          rate: 0,
          amt: 0,
          pct: 5,
          lrate: 0,
          ltype: 'G',
          lamt: 0,
          oth: 0,
          mrp: 25000,
          tot: 25000,
          net: 25000,
        },
      ]);
      expect(await header(vchNo)).toEqual({
        net: 25000,
        tax: 750,
        cgst: 375,
        sgst: 375,
        tot: 25750,
      });
      const legs = await ledger(vchNo);
      expect(legs.SALES).toEqual({ dr: 0, cr: 25000 });
      expect(legs.CUST01).toEqual({ dr: 25750, cr: 0 });
    } finally {
      await setRowChange('N');
    }
  });

  it('B265: with Y a line without a tag is still walked (the skip is in the tag cell only, TR_SALE.cs:12716-12733)', async () => {
    await setRowChange('Y');
    try {
      const vchNo = await sell([
        {
          itCode: 'ORGM',
          pcs: 1,
          grossWt: 4,
          netWt: 4,
          touch: 91.6,
          westPct: 2,
          rate: 6000,
          rateWith: 'F',
        },
      ]);
      expect(await hiddenCells(vchNo)).toEqual([
        expect.objectContaining({ tag: 'N', touch: 0, west: 0, fine: 4, amt: 24000 }),
      ]);
    } finally {
      await setRowChange('N');
    }
  });
});
