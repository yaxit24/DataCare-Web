import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B144 (2) and (3): what the Wh Sales approval and quotation imports bring into the bill besides the line, through
 * HTTP on a web-provisioned company. The expected rows are the desktop's statements, derived by hand:
 *
 * Approval import (tIsuNo_KeyDown, TR_WH_SALE.cs; the same code in the Lite build, NextDm TR_WH_SALE.cs:16191-16840):
 * - each open APR_DETL line (ISU_REC 'N') fills a grid row; col 62 = its OLD_SRNO (:16702), cols 19 and 73 = its
 *   ITM_GHT_WT (:16785, :16789, the ghat % col 18 stays blank);
 * - its APR_IDTL rows of SR_NO = OLD_SRNO (:16904) go into DtIdtl as stored (:16943-17055): item, stone fields,
 *   pieces, weight, KR_WT, Con%, rate type, rate, amounts, KrCon%, ConWt, item type; PcsWt (col 11) and KrLs% (col 13)
 *   are not copied;
 * - the save (:13162-13250) writes DtIdtl to SL_IDTL with SR_NO = col 62 of the row (OLD_SRNO), TAG_NO and VCH_SRNO of
 *   the row, ISR_NO 1.. per line, skipping a row whose pieces + weight + KR_WT + net amount is 0 (:13175), PcsWt and
 *   KrLs% through Fnv (blank = 0), no KR_CON_WT; RATE_CUT_ISU.OLD_SRNO = col 62 (:13079), ITM_GHT_WT = col 19;
 *   Dm_Wh_Tour_Sale_Detl projects the OTH_DETL_POSTING items into DM_DATA joined on OLD_SRNO = SR_NO
 *   (Ac_Stock.cs:859).
 * - the fine is (net + ghat) x (touch + West %) / 100: 10.250 x 91.6 % = 9.389 and 5.100 x 91.6 % = 4.672 (4.6716),
 *   14.061 in all, the approval's own ITM_FINE.
 *
 * Quotation import (BtnQtion_Click; NextDm :17368-17817): the quotation's RATE_CUT_ISU lines with col 62 = OLD_SRNO
 * (:17709), every SL_IDTL row of the quotation into DtIdtl (:17832-17875, a tagged line's too), and its RATE_CUT_REC
 * lines into the receive grid (:17881-17950). The bill writes them back as above, so the tag's stones are the ones
 * quoted even when the tag's BAR_IDTL changed since.
 *
 * A reopened bill (DISPLAY_DATA) puts the stored rows back under col 62 (:12448), and an unchanged save writes the
 * same rows; the delete removes them (:13571-13577 then the table deletes).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-import-children-db';
const PASSWORD = 'Import-Children!2026';
const SECRET = 'wholesale-import-children-signing-secret-thirty-two';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

type Row = Record<string, any>;

(enabled ? describe : describe.skip)('Wh Sales import children (B144)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = async (sql: string, ...params: unknown[]): Promise<Row[]> =>
    (await owner.$queryRawUnsafe(sql, tenantId, ...params)) as Row[];
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const t of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie },
      ...(payload ? { payload: payload as any } : {}),
    });
  const ok = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    const response = await call(method, url, payload);
    expect(response.statusCode, response.body).toBeLessThan(300);
    return response.json();
  };
  const tag = async (tagNo: string, srno: number, extra: Record<string, unknown> = {}) => {
    const cols = Object.keys(extra);
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
         "ITM_FINE","TBL_CODE","EMP_ISU"${cols.map((c) => `,"${c}"`).join('')})
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I',$4,$5,'LR916',1,10,10,91.6,9.16,'001','N'
         ${cols.map((_, i) => `,$${i + 6}`).join('')})`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
      ...cols.map((c) => extra[c]),
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916',$4,$5,'P','+',1,1,10,10)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
    );
  };
  /** One stone row (APR_IDTL or BAR_IDTL), the columns the imports read. */
  const stone = async (table: string, key: Record<string, unknown>, s: Record<string, unknown>) => {
    const all = { ...key, ...s };
    const cols = Object.keys(all);
    await exec(
      `INSERT INTO "${table}"(tenant_id,${cols.map((c) => `"${c}"`).join(',')})
       VALUES ($1,${cols.map((_, i) => `$${i + 2}`).join(',')})`,
      tenantId,
      ...cols.map((c) => all[c]),
    );
  };
  const DIAMOND = {
    IT_CODE: 'DIA01',
    DM_CODE: 'RD',
    DM_NAME: 'Round',
    DM_COLOR: 'W',
    DM_SIZE: '2MM',
    DM_ORIGIN: 'IN',
    DM_REMARK: 'VS',
    DM_SFNO: 'S1',
    IT_PCS: 4,
    IT_PCS_WT: 0.05,
    KR_LESS_PRC: 10,
    IT_GWT: 0.2,
    KR_WT: 0.21,
    IT_CON_PRC: 0.2,
    IT_CON_WT: 0.04,
    IT_RATE_TYPE: '',
    IT_RATE: 25000,
    // Not 25000 x 0.2: the import copies the stored amount, it does not recompute it.
    IT_AMT: 4999,
    IT_DISC_PRC: 0,
    IT_DISC_AMT: 0,
    IT_LBR_RATE: 0,
    IT_LBR_AMT: 0,
    IT_NET_AMT: 4999,
    KR_CON_PRC: 0.25,
    KR_CON_WT: 0.0525,
    IT_TYPE: 'D',
  };
  const BEAD = (pcs: number, gwt: number) => ({
    IT_CODE: 'STN01',
    DM_CODE: 'BD',
    DM_NAME: 'Bead',
    IT_PCS: pcs,
    IT_GWT: gwt,
    KR_WT: gwt,
    IT_RATE_TYPE: 'P',
    IT_RATE: 150,
    IT_AMT: 150 * pcs,
    IT_NET_AMT: 150 * pcs,
    IT_TYPE: 'O',
  });
  const EMPTY_ROW = {
    IT_CODE: 'STN01',
    DM_CODE: 'ZZ',
    IT_PCS: 0,
    IT_GWT: 0,
    KR_WT: 0,
    IT_NET_AMT: 0,
  };
  /** The SL_IDTL rows of a voucher, the columns the save writes, in row order. */
  const idtl = (coBook: string, vchNo: string) =>
    rows(
      `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"VCH_SRNO"::float8 inst,"ENTRY_TYPE" et,"IT_CODE" it,
              "DM_CODE" dm,"DM_NAME" dmn,"DM_COLOR" dmc,"DM_SIZE" dms,"DM_ORIGIN" dmo,"DM_REMARK" dmr,"DM_SFNO" dmf,
              "IT_PCS"::float8 pcs,"IT_PCS_WT"::float8 pcswt,"KR_LESS_PRC"::float8 krls,"IT_GWT"::float8 gwt,
              "KR_WT"::float8 krwt,"IT_CON_PRC"::float8 conp,"IT_CON_WT"::float8 conwt,"IT_RATE_TYPE" rt,
              "IT_RATE"::float8 rate,"IT_AMT"::float8 amt,"IT_DISC_PRC"::float8 dp,"IT_DISC_AMT"::float8 da,
              "IT_LBR_RATE"::float8 lr,"IT_LBR_AMT"::float8 la,"IT_NET_AMT"::float8 net,
              "KR_CON_PRC"::float8 krcp,coalesce("KR_CON_WT",0)::float8 krcw,"IT_TYPE" ty
         FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO","ISR_NO"`,
      coBook,
      vchNo,
    );
  const lineRows = (vchNo: string) =>
    rows(
      `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old,"TAG_NO" tag,"ITM_NWT"::float8 nwt,"ITM_OTH_WT"::float8 oth,
              "ITM_GHT_WT"::float8 ght,"ITM_FINE"::float8 fine,"OTH_AMT"::float8 oth_amt
         FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
  const writeSet = async (vchNo: string) => ({
    idtl: await idtl('WHS', vchNo),
    lines: await lineRows(vchNo),
    dm: await rows(
      `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"IT_CODE" it,"DM_PCS"::float8 pcs,"DM_WT"::float8 wt,
              "DM_AMT"::float8 amt,"MAIN_IT_CODE" main
         FROM "DM_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO","ISR_NO"`,
      vchNo,
    ),
    header: (
      await rows(
        `SELECT "SL_FINE"::float8 fine FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        vchNo,
      )
    )[0],
    stock: await rows(
      `SELECT "SR_NO"::int sr,"TAG_NO" tag,"ITM_SIGN" sign,"ITM_NWT"::float8 nwt,"ITM_FINE"::float8 fine
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO","TAG_NO","ITM_SIGN"`,
      vchNo,
    ),
    ledger: await rows(
      `SELECT "AC_CODE" ac,"SIGN" sign,coalesce("FINE_WT",0)::float8 fine FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 AND coalesce("FINE_WT",0)<>0 ORDER BY "LEDR_KEY"`,
      vchNo,
    ),
    rojmel: await rows(
      `SELECT count(*)::int n FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
      vchNo,
    ),
  });
  /** A stored row in the SL_IDTL projection above, from the hand-derived figures. */
  const expectedRow = (
    sr: number,
    isr: number,
    tagNo: string,
    instance: number,
    s: Record<string, any>,
  ) => ({
    sr,
    isr,
    tag: tagNo,
    inst: instance,
    et: 'W',
    it: s.IT_CODE,
    dm: s.DM_CODE ?? '',
    dmn: s.DM_NAME ?? '',
    dmc: s.DM_COLOR ?? '',
    dms: s.DM_SIZE ?? '',
    dmo: s.DM_ORIGIN ?? '',
    dmr: s.DM_REMARK ?? '',
    dmf: s.DM_SFNO ?? '',
    pcs: s.IT_PCS ?? 0,
    // Cols 11 and 13 are not copied by the approval import: Fnv of a blank cell is 0.
    pcswt: 0,
    krls: 0,
    gwt: s.IT_GWT ?? 0,
    krwt: s.KR_WT ?? 0,
    conp: s.IT_CON_PRC ?? 0,
    conwt: s.IT_CON_WT ?? 0,
    rt: s.IT_RATE_TYPE ?? '',
    rate: s.IT_RATE ?? 0,
    amt: s.IT_AMT ?? 0,
    dp: s.IT_DISC_PRC ?? 0,
    da: s.IT_DISC_AMT ?? 0,
    lr: s.IT_LBR_RATE ?? 0,
    la: s.IT_LBR_AMT ?? 0,
    net: s.IT_NET_AMT ?? 0,
    krcp: s.KR_CON_PRC ?? 0,
    // The save never writes KR_CON_WT.
    krcw: 0,
    ty: s.IT_TYPE ?? '',
  });
  /** A reopened or imported line as the screen sends it back (lib/wholesaleVoucher.ts linePayload, explicit row). */
  const resend = (line: Row) => {
    const { srNo: _sr, itemName: _name, details, oldSrNo, ...rest } = line;
    return { ...rest, details, detailsCopied: true, ...(oldSrNo ? { oldSrNo } : {}) };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','WHCUST','Wholesale Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","OTH_DETL_POSTING")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G',NULL),($1,'01','DIA01','DIAMOND','D','DM','',  'Y'),
              ($1,'01','STN01','BEAD','O','ST','P',NULL)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','importer',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'importer',
        password: PASSWORD,
      },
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

  it('(2) the approval import carries the ghat weight, col 62 and the APR_IDTL rows into the bill; reopen, edit and delete keep them', async () => {
    await tag('APRB0001', 4002, { APR_ISU: 'Y' });
    // The tag's own stones differ from the approval's: the import must take the approval's.
    await stone(
      'BAR_IDTL',
      { CO_CODE: '01', LC_CODE: '01', TAG_NO: 'APRB0001', VCH_SRNO: 4002, SR_NO: 1, ISR_NO: 1 },
      { ...DIAMOND, IT_PCS: 9, IT_GWT: 0.9 },
    );
    const apr = (sr: number, extra: Record<string, unknown>) =>
      exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","AC_CODE","IT_CODE","IT_TYPE","TBL_CODE","ITM_PCS","ITM_TOUCH","OTH_AMT",
           "TAG_NO","VCH_SRNO","ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_GHT_WT","ITM_FINE","ISU_REC")
         VALUES ($1,'01','01',$2,'TUR','00008',$3,$3,$4::date,'WHCUST','LR916','G','001',1,91.6,0,
                 $5,$6,$7,$8,$9,$10,$11,$12)`,
        tenantId,
        YEAR,
        sr,
        DAY,
        extra.TAG_NO,
        extra.VCH_SRNO,
        extra.ITM_GWT,
        extra.ITM_OTH_WT,
        extra.ITM_NWT,
        extra.ITM_GHT_WT,
        extra.ITM_FINE,
        extra.ISU_REC,
      );
    // Line 1 was billed before (ISU_REC 'Y'): the import starts at OLD_SRNO 2, so the bill's line 1 is col 62 = 2.
    await apr(1, {
      TAG_NO: 'APRA0001',
      VCH_SRNO: 4001,
      ITM_GWT: 10,
      ITM_OTH_WT: 0,
      ITM_NWT: 10,
      ITM_GHT_WT: 0,
      ITM_FINE: 9.16,
      ISU_REC: 'Y',
    });
    await apr(2, {
      TAG_NO: 'APRB0001',
      VCH_SRNO: 4002,
      ITM_GWT: 10,
      ITM_OTH_WT: 0,
      ITM_NWT: 10,
      ITM_GHT_WT: 0.25,
      ITM_FINE: 9.389,
      ISU_REC: 'N',
    });
    await apr(3, {
      TAG_NO: 'N',
      VCH_SRNO: 0,
      ITM_GWT: 5.5,
      ITM_OTH_WT: 0.5,
      ITM_NWT: 5,
      ITM_GHT_WT: 0.1,
      ITM_FINE: 4.672,
      ISU_REC: 'N',
    });
    const aprKey = (sr: number, isr: number) => ({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: 'TUR',
      VCH_NO: '00008',
      SR_NO: sr,
      ISR_NO: isr,
    });
    await stone('APR_IDTL', aprKey(1, 1), BEAD(1, 0.05));
    await stone('APR_IDTL', aprKey(2, 1), { ...DIAMOND, TAG_NO: 'APRB0001', VCH_SRNO: 4002 });
    await stone('APR_IDTL', aprKey(2, 2), EMPTY_ROW);
    await stone('APR_IDTL', aprKey(2, 3), BEAD(2, 0.1));
    await stone('APR_IDTL', aprKey(3, 1), BEAD(3, 0.15));

    const imported = await ok(
      'GET',
      `/wholesale-sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=8`,
    );
    expect(imported.lines.map((l: Row) => [l.TAG_NO, l.ITM_GHT_WT, l.oldSrNo, l.isuSrNo])).toEqual([
      ['APRB0001', 0.25, 2, 2],
      ['', 0.1, 3, 3],
    ]);
    // The detail rows as DtIdtl holds them: the approval's, PcsWt and KrLs% left blank (0), the empty row included.
    expect(imported.lines[0].details).toEqual([
      expect.objectContaining({
        isrNo: 1,
        itCode: 'DIA01',
        pcs: 4,
        pcsWt: 0,
        krLessPrc: 0,
        grossWt: 0.2,
        tagWt: 0.21,
        conPct: 0.2,
        conWt: 0.04,
        krConPct: 0.25,
        rate: 25000,
        itAmt: 4999,
        netAmt: 4999,
        itType: 'D',
        dmSfNo: 'S1',
      }),
      expect.objectContaining({ isrNo: 2, dmCode: 'ZZ', pcs: 0, grossWt: 0, tagWt: 0, netAmt: 0 }),
      expect.objectContaining({
        isrNo: 3,
        itCode: 'STN01',
        pcs: 2,
        grossWt: 0.1,
        rateType: 'P',
        itAmt: 300,
      }),
    ]);
    expect(imported.lines[1].details).toEqual([
      expect.objectContaining({
        isrNo: 1,
        itCode: 'STN01',
        pcs: 3,
        grossWt: 0.15,
        itAmt: 450,
        netAmt: 450,
      }),
    ]);

    // The lines as the screen sends them after "Yes" (lib/wholesaleLinks.ts lineFromApprovalImport + linePayload).
    const fromImport = (l: Row) => ({
      ...(l.TAG_NO ? { tagNo: l.TAG_NO, vchSrno: l.VCH_SRNO } : {}),
      itCode: l.IT_CODE,
      tblCode: l.TBL_CODE,
      pcs: l.ITM_PCS,
      grossWt: l.ITM_GWT,
      othWt: l.ITM_OTH_WT,
      netWt: l.ITM_NWT,
      ghtWt: l.ITM_GHT_WT,
      krNetWt: l.KR_NET_WT,
      touch: l.ITM_TOUCH,
      westPct: l.ITM_WEST_PRC,
      fine: l.ITM_FINE,
      rate: 0,
      lbrRate: 0,
      lbrAmt: 0,
      othAmt: l.OTH_AMT,
      mrp: 0,
      details: l.details,
      detailsCopied: true,
      oldSrNo: l.oldSrNo,
      isuRef: { yrcd: l.isuYear, dbcd: l.isuBook, no: l.isuNo, srno: l.isuSrNo },
    });
    const bill = {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      fineRate: 6500,
      settleCrFine: 14.061,
      pay: { cash: 91396.5 },
    };
    const saved = await ok('POST', '/wholesale-sales', {
      ...bill,
      lines: imported.lines.map(fromImport),
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');

    const DIA = expectedRow(2, 1, 'APRB0001', 4002, DIAMOND);
    const BEAD2 = expectedRow(2, 2, 'APRB0001', 4002, BEAD(2, 0.1));
    // A loose row's tag cell is empty (TR_WH_SALE.cs:16666-16673) and SL_IDTL stores the cell (:13187).
    const BEAD3 = expectedRow(3, 1, '', 0, BEAD(3, 0.15));
    const created = await writeSet(vchNo);
    expect(created.idtl).toEqual([DIA, BEAD2, BEAD3]);
    // OLD_SRNO is col 62; the ghat weight and the approval's fine stay; OTH_AMT is the approval line's (no roll-up).
    expect(created.lines).toEqual([
      { sr: 1, old: 2, tag: 'APRB0001', nwt: 10, oth: 0, ght: 0.25, fine: 9.389, oth_amt: 0 },
      {
        sr: 2,
        old: 3,
        tag: expect.anything(),
        nwt: 5,
        oth: 0.5,
        ght: 0.1,
        fine: 4.672,
        oth_amt: 0,
      },
    ]);
    // Dm_Wh_Tour_Sale_Detl: the diamond (OTH_DETL_POSTING 'Y') of the line whose OLD_SRNO is 2.
    expect(created.dm).toEqual([
      { sr: 2, isr: 1, tag: 'APRB0001', it: 'DIA01', pcs: 4, wt: 0.2, amt: 4999, main: 'LR916' },
    ]);
    expect(created.header).toEqual({ fine: 14.061 });
    expect(created.stock.filter((s) => s.sr === 1).map((s) => s.fine)).toEqual(
      expect.arrayContaining([9.389, 4.672]),
    );
    expect(created.ledger.map((l) => l.fine)).toContain(14.061);
    expect(created.rojmel[0]!.n).toBeGreaterThan(0);
    expect(
      (
        await rows(`SELECT "OLD_SRNO"::int o,"ISU_REC" r FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00008'
                    ORDER BY "SR_NO"`)
      ).map((r) => r.r),
    ).toEqual(['Y', 'Y', 'Y']);

    // Reopen: every stored row comes back under its line's col 62, the tagged line's included.
    const view = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
    expect(view.lines.map((l: Row) => [l.oldSrNo, l.details.length, l.ghtWt])).toEqual([
      [2, 2, 0.25],
      [3, 1, 0.1],
    ]);
    // An unchanged save writes the same rows.
    await ok('PUT', `/wholesale-sales/${Number(vchNo)}`, {
      ...bill,
      lines: view.lines.map(resend),
      expectedVersion: view.version,
    });
    expect(await writeSet(vchNo)).toEqual(created);

    // An edit that adds a loose row: Edit mode gives it the row above's col 62 + 1 (CommPassAdd :8369), i.e. 4.
    const again = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
    await ok('PUT', `/wholesale-sales/${Number(vchNo)}`, {
      ...bill,
      settleCrFine: 14.061 + 0.916,
      pay: { cash: 91396.5 + 5954 },
      lines: [
        ...again.lines.map(resend),
        {
          itCode: 'LR916',
          grossWt: 1,
          touch: 91.6,
          details: [{ itCode: 'STN01', pcs: 1, grossWt: 0.01 }],
        },
      ],
      expectedVersion: again.version,
    });
    const edited = await writeSet(vchNo);
    expect(edited.lines.map((l) => [l.sr, l.old])).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(edited.idtl.slice(0, 3)).toEqual([DIA, BEAD2, BEAD3]);
    expect(edited.idtl[3]).toMatchObject({
      sr: 4,
      isr: 1,
      tag: '', // TR_WH_SALE.cs:13187
      it: 'STN01',
      pcs: 1,
      gwt: 0.01,
    });

    // Delete: the rows go and the approval lines are open again.
    const last = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
    await ok('DELETE', `/wholesale-sales/${Number(vchNo)}?expectedVersion=${last.version}`, {
      book: 'WHS',
    });
    const gone = await writeSet(vchNo);
    expect([gone.idtl, gone.lines, gone.dm, gone.stock, gone.ledger]).toEqual([[], [], [], [], []]);
    expect(
      (
        await rows(
          `SELECT "ISU_REC" r FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00008' ORDER BY "SR_NO"`,
        )
      ).map((r) => r.r),
    ).toEqual(['Y', 'N', 'N']);
  });

  it('(3) the quotation import copies its SL_IDTL rows (a tagged line’s too), col 62 and its RATE_CUT_REC lines', async () => {
    await tag('QUOB0001', 5001);
    await stone(
      'BAR_IDTL',
      { CO_CODE: '01', LC_CODE: '01', TAG_NO: 'QUOB0001', VCH_SRNO: 5001, SR_NO: 1, ISR_NO: 1 },
      { ...DIAMOND, IT_PCS_WT: 0, KR_LESS_PRC: 0 },
    );
    const quote = await ok('POST', '/wholesale-quotations', {
      coBook: 'WHQ',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      vchDesc: 'B144 quotation',
      lines: [
        { tagNo: 'QUOB0001', vchSrno: 5001, itCode: 'LR916', grossWt: 10, ghtWt: 0.2, touch: 91.6 },
        {
          itCode: 'LR916',
          grossWt: 4,
          touch: 91.6,
          details: [{ itCode: 'STN01', pcs: 2, grossWt: 0.1, rateType: 'P', rate: 150 }],
        },
      ],
      receivedLines: [{ itCode: 'LR916', pcs: 1, grossWt: 3, touch: 90, westPct: 1 }],
      fineRate: 6500,
    });
    const qtNo = String(quote.vchNo).padStart(5, '0');
    // A quotation whose first line was removed in an edit keeps its other lines' OLD_SRNO, and SL_IDTL hangs off it.
    await exec(
      `UPDATE "RATE_CUT_ISU" SET "OLD_SRNO"="SR_NO"+1 WHERE tenant_id=$1 AND "CO_BOOK"='WHQ' AND "VCH_NO"=$2`,
      tenantId,
      qtNo,
    );
    await exec(
      `UPDATE "SL_IDTL" SET "SR_NO"="SR_NO"+1 WHERE tenant_id=$1 AND "CO_BOOK"='WHQ' AND "VCH_NO"=$2`,
      tenantId,
      qtNo,
    );
    const quoted = await idtl('WHQ', qtNo);
    expect(quoted.map((r) => [r.sr, r.tag, r.it, r.pcs])).toEqual([
      [2, 'QUOB0001', 'DIA01', 4],
      [3, '', 'STN01', 2], // the loose row's empty tag cell (TR_WH_SALE.cs:13187)
    ]);
    const receiveCols = `"IT_CODE","ITM_PCS"::float8 pcs,"ITM_GWT"::float8 gwt,"ITM_OTH_WT"::float8 oth,
      "ITM_NWT"::float8 nwt,"ITM_GHT_WT"::float8 ght,"ITM_TOUCH"::float8 touch,"LESS_TOUCH"::float8 lt,
      "ITM_WEST_PRC"::float8 west,"ITM_FINE"::float8 fine,"LBR_TYPE" lt2,"LBR_RATE"::float8 lr,"LBR_AMT"::float8 la,
      "OTH_AMT"::float8 oa,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"ITM_MRP"::float8 mrp,"NET_AMT"::float8 net`;
    const received = (coBook: string, vchNo: string) =>
      rows(
        `SELECT ${receiveCols} FROM "RATE_CUT_REC" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        coBook,
        vchNo,
      );
    const quotedReceive = await received('WHQ', qtNo);
    expect(quotedReceive).toHaveLength(1);
    // The tag's stones changed after the quotation: the bill still takes the quoted ones.
    await exec(
      `UPDATE "BAR_IDTL" SET "IT_PCS"=9,"IT_GWT"=0.9 WHERE tenant_id=$1 AND "TAG_NO"='QUOB0001'`,
      tenantId,
    );

    const view = await ok('GET', `/wholesale-sales/quotation-import?qtBook=WHQ&qtNo=${qtNo}`);
    expect(view.lines.map((l: Row) => [l.oldSrNo, l.details.length])).toEqual([
      [2, 1],
      [3, 1],
    ]);
    const lines = view.lines.map(resend);
    const receivedLines = view.receivedLines.map(
      ({ srNo: _sr, details: _d, ...rest }: Row) => rest,
    );
    const bill = {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      fineRate: 6500,
      quotation: { coBook: 'WHQ', vchNo: qtNo },
    };
    const saved = await ok('POST', '/wholesale-sales', { ...bill, lines, receivedLines });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    // SL_IDTL: the quotation's rows as they were stored, under the same col 62, the tag's and the loose line's.
    const copied = (list: Row[]) => list;
    expect(copied(await idtl('WHS', vchNo))).toEqual(quoted);
    expect((await lineRows(vchNo)).map((l) => [l.sr, l.old])).toEqual([
      [1, 2],
      [2, 3],
    ]);
    // RATE_CUT_REC: the quotation's receive line, figure for figure (:17881-17950).
    expect(await received('WHS', vchNo)).toEqual(quotedReceive);
    // The quotation is consumed (:13360-13365).
    expect(await idtl('WHQ', qtNo)).toEqual([]);

    // Reopen and an unchanged save keep them; the delete removes them.
    const reopened = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
    await ok('PUT', `/wholesale-sales/${Number(vchNo)}`, {
      ...bill,
      quotation: undefined,
      lines: reopened.lines.map(resend),
      receivedLines: reopened.receivedLines.map(({ srNo: _sr, details: _d, ...rest }: Row) => rest),
      expectedVersion: reopened.version,
    });
    expect(await idtl('WHS', vchNo)).toEqual(quoted);
    expect(await received('WHS', vchNo)).toEqual(quotedReceive);
    const last = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
    await ok('DELETE', `/wholesale-sales/${Number(vchNo)}?expectedVersion=${last.version}`, {
      book: 'WHS',
    });
    expect(await idtl('WHS', vchNo)).toEqual([]);
    expect(await received('WHS', vchNo)).toEqual([]);
  });
});
