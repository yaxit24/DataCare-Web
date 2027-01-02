import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { approvalSaleBill } from '../src/modules/sales/approvalImport.js';
import { businessToday } from '../src/modules/shared/businessClock.js';
import { createSale, deleteSale } from '../src/modules/sales/sales.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import { printRowsOf } from './printRows.js';

/**
 * N229 / G242: Approval Isu and Approval Rtn through the real HTTP routes and forced-RLS database.
 * Expected values are derived from the desktop source, never from the existing web writer:
 *
 * - MDI_FORM.cs:8300-8317 opens TR_APR_ISU only after CurBookHelp('APR ISU'/'APR RTN').
 * - MS_UPDATE.cs:7833 maps both families to APR_DATA/APR_DETL.
 * - TR_APR_ISU.cs:6015-6064 refuses, in order, a new type-B company, an out-of-year date, the
 *   lock date, a missing mandatory employee, missing edit rights, a missing party and missing VchNo.
 * - TR_APR_ISU.cs:6123-6240 writes APR_DATA and APR_DETL with FormBookSname, FormBookInOut and
 *   FormMainBook; :6324-6377 writes APR_IDTL; :6412-6431 marks the issue/return and BAR_DETL flags.
 * - Ac_Stock.cs:60-85 writes issue O/- and return I/+ MAIN_STOCK rows using BOOK_DATA.BOOK_SNAME
 *   and MAIN_BOOK; :887-892 projects APR_IDTL to signed DM_DATA.
 * - TR_APR_ISU.cs:6618-6642 refuses deletion of an outward issue after Approval Return or Wh Sales;
 *   :6648 audits each detail row; :6650-6704 reverses flags and removes the complete write set.
 * - TR_APR_ISU.cs:6712-6772 requires UserPrint and selects AprBill/AprBillImg. AprBill.spec.json
 *   fixes the header, item columns, totals, Vch Desc and signature footer asserted below.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'n229-approval-routes';
const sentinelTenant = 'n229-approval-sentinel';
const PASSWORD = 'N229-Approval-Test!2026';
const SECRET = 'n229-approval-route-signing-secret-over-thirty-two';
const ADMIN = 'apadmin';
const VIEWER = 'apviewer';
const RETURN_ONLY = 'aprreturn';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const OUT_OF_YEAR = `${startYear - 1}-12-31`;
const ISSUE_BOOK = 'TUR';
const RETURN_BOOK = 'TRR';
const PARTY = 'APRPARTY';
const PARTY_NAME = 'Approval Customer';
const EMP = 'E01';
const ITEM = 'APR01';
const STONE = 'DIA01';
const TAG = 'APR00001';
const TAG2 = 'APR00002';
const TAG_SRNO = 991100001;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const BUSINESS_TABLES = [
  'APR_DATA',
  'APR_DETL',
  'APR_IDTL',
  'MAIN_STOCK',
  'DM_DATA',
  'BAR_DETL',
  'TEMP_BOOK_DATA',
  'REMARK_DATA',
  'DELETE_DATA',
] as const;
const APPROVAL_SALE_TABLES = [
  ...BUSINESS_TABLES,
  'SL_DATA',
  'SL_DETL',
  'SL_IDTL',
  'SL_PR_DETL',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'TAX_DATA',
  'BILL_OS_DATA',
  'SL_ORD_ADJ',
] as const;

const APPROVAL_MIGRATION_SQL = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261109090000_approval_book_identity/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const APPROVAL_MIGRATION_DML = APPROVAL_MIGRATION_SQL.split(/;\s*(?:\n|$)/)
  .map((statement) => statement.replace(/^\s*--.*$/gm, '').trim())
  .filter((statement) => /^(UPDATE|INSERT)/.test(statement));

function expectEveryStoredColumn(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
): void {
  for (const key of Object.keys(expected))
    expect(actual, `unknown expected column ${key}`).toHaveProperty(key);
  for (const [key, value] of Object.entries(actual))
    expect(value, `stored column ${key}`).toEqual(
      Object.prototype.hasOwnProperty.call(expected, key)
        ? expected[key]
        : key === 'custom' // S9a: no own field of the shop
          ? {}
          : null,
    );
}

type Cookie = string;

(enabled ? describe : describe.skip)('N229 desktop Approval Isu / Approval Rtn lifecycle', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let adminCookie: Cookie;
  let viewerCookie: Cookie;
  let returnOnlyCookie: Cookie;

  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const request = (cookie: Cookie, method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const admin = (method: string, url: string, payload?: unknown) =>
    request(adminCookie, method, url, payload);

  const wipeTenant = async (tenant: string) => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
  };

  const login = async (name: string): Promise<Cookie> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    return (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };

  const seedTag = async (tagNo: string, serial: number) => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
         "ITM_TOUCH","ITM_WEST_PRC","ITM_FINE","TBL_CODE","DESIGN_NO","ITM_SIZE","ITM_RATE","ITM_AMT",
         "LBR_RATE","LBR_AMT","OTH_AMT","ITM_MRP","KR_NET_WT","KR_TOUCH","KR_WEST_PRC","KR_FINE",
         "KR_NAME","PR_CODE","IT_TYPE","APR_ISU","APP_TRFR")
       VALUES ($1,'01','01',$2,'TOP','09001',$3,$3,$4::date,'TAG OPENING','I',$5,$6,$7,1,10.5,10,
               91.6,2,9.36,'001','APR-DES','M',6123.45,61234,237.5,2375,125,63734,10,91,1,9.2,
               'KAR1','AP','G','N','N')`,
      tenantId,
      YEAR,
      serial - TAG_SRNO + 1,
      DAY,
      tagNo,
      serial,
      ITEM,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09001',$3,1,$4::date,$5,$6,$7,'P','+',1,1,10.5,10)`,
      tenantId,
      YEAR,
      serial - TAG_SRNO + 1,
      DAY,
      ITEM,
      tagNo,
      serial,
    );
  };

  const issueBody = (overrides: Record<string, unknown> = {}) => ({
    coBook: ISSUE_BOOK,
    vchDate: DAY,
    partyAc: PARTY,
    empCode: EMP,
    vchDesc: 'TAKE FOR APPROVAL',
    lines: [
      {
        itCode: ITEM,
        tagNo: TAG,
        vchSrno: TAG_SRNO,
        pcs: 1,
        grossWt: 10.5,
        netWt: 10,
        touch: 91.6,
        westPct: 2,
        fineWt: 9.36,
        lotNo: 'LOT-APR',
        itmColor: 'ROSE',
        tagCost: 501.25,
        hallmarkId2: 'HUID2',
        hallmarkId3: 'HUID3',
        hallmarkId4: 'HUID4',
        hallmarkIdWt: 0.101,
        hallmarkId2Wt: 0.102,
        hallmarkId3Wt: 0.103,
        hallmarkId4Wt: 0.104,
        adjustGrossWt: 0.11,
        adjustNetWt: 0.12,
        lessTouch: 0.13,
        lossWt: 0.14,
        remark: 'AUDITED LINE',
        isuAcName: 'Approval counter',
        metalColor: 'YELLOW',
        isuAcCode: 'APCTR',
        tblCode: '001',
        designNo: 'APR-DES',
        itmSize: 'M',
        huid: 'HUID1',
        bagWt: 0.15,
        lessWt: 0.5,
        ghtWt: 0.25,
        rate: 6123.45,
        amount: 61234,
        labourPct: 1.25,
        labourType: 'W',
        labourRate: 237.5,
        labourAmount: 2375,
        otherAmount: 125,
        mrp: 63734,
        discountPct: 2.5,
        discountAmount: 1593.35,
        netAmount: 62140.65,
        itType: 'G',
        karigarNetWt: 10,
        karigarTouch: 91,
        karigarWestPct: 1,
        karigarFine: 9.2,
        karigarName: 'KAR1',
        rateType: 'W',
        prCode: 'AP',
        designImageId: 'IMG-APR',
        stones: [
          {
            itCode: STONE,
            dmCode: 'RD',
            dmName: 'Round',
            dmSize: '1.2MM',
            dmSfNo: 'CERT-1',
            dmLeb: 'GIA',
            dmColor: 'EF',
            dmOrigin: 'LAB',
            dmRemark: 'VS',
            pcs: 2,
            pcsWt: 0.02,
            grossWt: 0.25,
            karigarWt: 0.24,
            conPct: 5,
            karigarLessPct: 1,
            karigarConPct: 4,
            karigarConWt: 0.01,
            rateType: 'W',
            rate: 5000,
            amount: 1250,
            lbrRate: 100,
            lbrAmount: 25,
            netAmount: 1275,
            conWt: 0.013,
            karigarRate: 4500,
            karigarAmount: 1080,
            karigarLabourRate: 90,
            karigarLabourAmount: 21.6,
            karigarNetAmount: 1101.6,
            itType: 'D',
          },
        ],
      },
    ],
    ...overrides,
  });

  const createIssue = async (body = issueBody()) => {
    const response = await admin('POST', '/tour/issue', body);
    expect(response.statusCode, response.body).toBe(201);
    return response.json() as { vchNo: number; voucherNo: string; version: string; fine: number };
  };

  const returnBody = (issueNo: string, overrides: Record<string, unknown> = {}) => ({
    coBook: RETURN_BOOK,
    origBook: ISSUE_BOOK,
    origYear: YEAR,
    origVchNo: issueNo,
    vchDate: DAY,
    partyAc: PARTY,
    empCode: EMP,
    vchDesc: 'UNSOLD RETURN',
    lines: [{ origSrNo: 1, itCode: ITEM, tagNo: TAG, vchSrno: TAG_SRNO }],
    ...overrides,
  });

  const twoLineIssueBody = () => {
    const first = issueBody().lines[0]!;
    return issueBody({
      lines: [
        first,
        {
          ...first,
          tagNo: TAG2,
          vchSrno: TAG_SRNO + 1,
          remark: 'SECOND STABLE LINE',
          stones: [{ ...first.stones[0]!, isrNo: 7, dmCode: 'OV' }],
        },
      ],
    });
  };

  const stockBalance = async (tagNo: string) => {
    const [row] = await query<Array<{ balance: number }>>(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END),0)::int balance
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      tenantId,
      tagNo,
    );
    return Number(row?.balance ?? 0);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant(tenantId);
    await wipeTenant(sentinelTenant);
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,$3,'10')`,
      tenantId,
      PARTY,
      PARTY_NAME,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,'Approval Employee')`,
      tenantId,
      EMP,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","OTH_DETL_POSTING")
       VALUES ($1,'01',$2,'Approval Ring','G','AP','Y'),($1,'01',$3,'Round Diamond','D','DI','Y')`,
      tenantId,
      ITEM,
      STONE,
    );
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N'),
              ($1,'01',$4,$3,'USER','Y','N','N','N'),
              ($1,'01',$5,$3,'USER','N','N','N','N')`,
      tenantId,
      ADMIN,
      hash,
      VIEWER,
      RETURN_ONLY,
    );
    for (const subMenu of ['Approval Isu', 'Approval Rtn'])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Sales',$3,'Y','N','N','N')`,
        tenantId,
        VIEWER,
        subMenu,
      );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,'01','01',$2,'Sales','Approval Rtn','Y','N','N','N')`,
      tenantId,
      RETURN_ONLY,
    );
    await exec(
      `INSERT INTO "APR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE")
       VALUES ($1,'01','01',$2,'TUR','00001',$3::date,'SENTINEL')`,
      sentinelTenant,
      YEAR,
      DAY,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    adminCookie = await login(ADMIN);
    viewerCookie = await login(VIEWER);
    returnOnlyCookie = await login(RETURN_ONLY);
  });

  beforeEach(async () => {
    for (const table of [
      'APR_IDTL',
      'DM_DATA',
      'REMARK_DATA',
      'TEMP_BOOK_DATA',
      'DELETE_DATA',
      'RATE_CUT_ISU',
      'APR_DETL',
      'APR_DATA',
    ])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    await exec(
      `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK" IN ('TOP','TUR','TRR')`,
      tenantId,
    );
    await exec(`DELETE FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TOP'`, tenantId);
    await exec(`DELETE FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='TOP'`, tenantId);
    await exec(
      `UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    await exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"=NULL,"EMP_CODE_MANDATORY"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    await seedTag(TAG, TAG_SRNO);
    await seedTag(TAG2, TAG_SRNO + 1);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipeTenant(tenantId);
    if (owner) await wipeTenant(sentinelTenant);
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('provisions only the desktop APR ISU/APR RTN families over APR_DATA/APR_DETL', async () => {
    const books = await query<Array<Record<string, unknown>>>(
      `SELECT "CO_BOOK" book,"MAIN_BOOK" main,"BOOK_INOUT" inout,"BOOK_TBL_NAME" header,
              "BOOK_TBL_DETL" detail,"BOOK_SNAME" short
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK" IN ('TUR','TRR') ORDER BY "CO_BOOK"`,
      tenantId,
    );
    expect(books).toEqual([
      {
        book: 'TRR',
        main: 'APR RTN',
        inout: 'I',
        header: 'APR_DATA',
        detail: 'APR_DETL',
        short: 'TRR',
      },
      {
        book: 'TUR',
        main: 'APR ISU',
        inout: 'O',
        header: 'APR_DATA',
        detail: 'APR_DETL',
        short: 'TUR',
      },
    ]);
  });

  it('refuses another book family before writing and rejects unsupported request fields', async () => {
    const wrong = await admin('POST', '/tour/issue', issueBody({ coBook: RETURN_BOOK }));
    expect(wrong.statusCode, wrong.body).toBe(400);
    expect(wrong.body).toContain("MAIN_BOOK='APR ISU'");
    const extra = await admin(
      'POST',
      '/tour/issue',
      issueBody({ invented: 'must not be stripped' }),
    );
    expect(extra.statusCode, extra.body).toBe(400);
    expect(extra.body).toContain('unsupported field');
    expect(await query(`SELECT 1 FROM "APR_DATA" WHERE tenant_id=$1`, tenantId)).toEqual([]);
  });

  it('hydrates a selected tag from BAR_DETL and its BAR_IDTL components', async () => {
    // TR_APR_ISU.cs:5044-5137 copies the BAR_DETL cells and :5153-5202 loads BAR_IDTL stones.
    await exec(
      `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE","DM_CODE","DM_NAME","DM_SIZE","IT_PCS","IT_GWT",
         "IT_RATE_TYPE","IT_RATE","IT_AMT","IT_LBR_RATE","IT_LBR_AMT","IT_NET_AMT")
       VALUES ($1,'01','01',$2,'TOP','09001',1,1,$3::date,$4,$5,$6,'D','RD','Round','1.2MM',2,0.25,
               'W',5000,1250,100,25,1275)`,
      tenantId,
      YEAR,
      DAY,
      TAG,
      TAG_SRNO,
      STONE,
    );
    const response = await admin('GET', `/lookup/available-tags?q=${TAG}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject([
      {
        code: TAG,
        IT_CODE: ITEM,
        VCH_SRNO: TAG_SRNO,
        LOT_NO: null,
        TAG_COST: 0,
        HM_ID_WT: 0,
        KR_NET_WT: 10,
        IT_TYPE: 'G',
        stones: [
          {
            itCode: STONE,
            dmCode: 'RD',
            dmName: 'Round',
            dmSize: '1.2MM',
            pcs: 2,
            grossWt: 0.25,
            netAmount: 1275,
            itType: 'D',
          },
        ],
      },
    ]);
  });

  it('rejects invalid approval fields at the HTTP write boundary without a partial write', async () => {
    // TR_APR_ISU.cs:6155-6157 omits pcs-only zero-value rows; :6324-6331 requires a coded,
    // valued stone; APR_DETL DECIMAL(14,3)/(18,2) must be checked after deriving fine and NET_AMT.
    const cases = [
      issueBody({ lines: [{ itCode: ITEM, grossWt: 1, lotNo: 'X'.repeat(16) }] }),
      issueBody({ lines: [{ itCode: ITEM, grossWt: 1, amount: -1 }] }),
      issueBody({ lines: [{ itCode: ITEM, pcs: 1 }] }),
      issueBody({ lines: [{ itCode: 'MISS', grossWt: 1 }] }),
      issueBody({ lines: [{ itCode: ITEM, grossWt: 1, stones: [{}] }] }),
      issueBody({ lines: [{ itCode: ITEM, grossWt: 1, stones: [{ pcs: 1 }] }] }),
      issueBody({
        lines: [
          {
            itCode: ITEM,
            grossWt: 1,
            netWt: 99_999_999_999.999,
            ghtWt: 99_999_999_999.999,
            touch: 99_999.9999,
            westPct: 99_999.9999,
          },
        ],
      }),
      issueBody({
        lines: [
          {
            itCode: ITEM,
            grossWt: 1,
            amount: 3_000_000_000_000_000,
            labourAmount: 3_000_000_000_000_000,
            otherAmount: 3_000_000_000_000_000,
            mrp: 3_000_000_000_000_000,
          },
        ],
      }),
    ];
    for (const payload of cases) {
      const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
      const response = await admin('POST', '/tour/issue', payload);
      expect(response.statusCode, response.body).toBe(400);
      expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
        added: {},
        removed: {},
      });
    }
  });

  it('B353: a changed voucher does not keep a party or tag that was emptied, nor refuse a net below 0', async () => {
    const issue = await createIssue();
    const url = `/tour/${Number(issue.voucherNo)}?coBook=${ISSUE_BOOK}`;
    const view = (await admin('GET', url)).json();
    const { stones: _stones, ...line } = view.lines[0];
    const change = (body: object) =>
      admin('PUT', `/tour/${Number(issue.voucherNo)}`, {
        ...issueBody(),
        expectedVersion: view.version,
        lines: [{ oldSrNo: line.oldSrNo, itCode: line.itCode, grossWt: line.grossWt }],
        ...body,
      });
    // TR_APR_ISU.cs:6055-6061: no party, no save; an edit is no exception.
    const refused = await change({ partyAc: '' });
    expect([refused.statusCode, refused.json().message]).toEqual([
      400,
      'Please Insert Party and try',
    ]);
    // :6192-6200: an empty TagNo is saved as N, and the discount comes off a row without an amount (:3942).
    const saved = await change({
      lines: [
        {
          ...{ oldSrNo: line.oldSrNo, itCode: line.itCode, grossWt: line.grossWt, tagNo: '' },
          ...{ rate: 0, amount: 0, labourAmount: 0, otherAmount: 0, mrp: 0 },
          ...{ discountPct: 0, discountAmount: 1, netAmount: -1 },
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(
      await query(
        `SELECT btrim("TAG_NO") tag,"NET_AMT"::float8 net FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        ISSUE_BOOK,
      ),
    ).toEqual([{ tag: 'N', net: -1 }]);
  });

  it.each([
    ['whitespace-only', '   '],
    ['unknown', 'ZZZ99'],
  ])('rejects a %s approval stone item code without writing', async (_label, itCode) => {
    // TR_APR_ISU.cs:6324-6331 saves only coded stone rows selected from ITEM_MAST.
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const response = await admin(
      'POST',
      '/tour/issue',
      issueBody({
        lines: [
          {
            itCode: ITEM,
            grossWt: 1,
            stones: [{ itCode, dmCode: 'BAD', netAmount: 1 }],
          },
        ],
      }),
    );
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().message).toMatch(/stone item/i);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('writes APR_IDTL only for coded stones with a nonzero desktop value basis', async () => {
    // TR_APR_ISU.cs:6324-6331 inserts a stone only when pcs + gross + karigar weight + net amount != 0.
    const response = await admin(
      'POST',
      '/tour/issue',
      issueBody({
        lines: [
          {
            itCode: ITEM,
            grossWt: 1,
            stones: [
              { isrNo: 8, itCode: STONE, dmCode: 'ZERO' },
              { isrNo: 9, itCode: STONE, dmCode: 'KEPT', netAmount: 1 },
            ],
          },
        ],
      }),
    );
    expect(response.statusCode, response.body).toBe(201);
    expect(
      await query(
        `SELECT "ISR_NO"::int stone,"DM_CODE" diamond,"IT_NET_AMT"::float8 net
           FROM "APR_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' ORDER BY "ISR_NO"`,
        tenantId,
      ),
    ).toEqual([{ stone: 9, diamond: 'KEPT', net: 1 }]);
  });

  it('derives fine from net plus ghat and touch plus wastage, with the desktop fallback', async () => {
    // TR_APR_ISU.cs:4000-4067: (net+ght)*(touch+west)/100, or net+ght when purity is zero.
    const computed = await admin(
      'POST',
      '/tour/issue',
      issueBody({
        lines: [
          { itCode: ITEM, grossWt: 10.5, netWt: 10, ghtWt: 0.25, touch: 91.6, westPct: 2 },
          { itCode: ITEM, grossWt: 10.5, netWt: 10, ghtWt: 0.25, touch: 0, westPct: 0 },
        ],
      }),
    );
    expect(computed.statusCode, computed.body).toBe(201);
    expect(
      await query(
        `SELECT "ITM_FINE"::float8 fine FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' ORDER BY "SR_NO"`,
        tenantId,
      ),
    ).toEqual([{ fine: 9.594 }, { fine: 10.25 }]);
    const printed = await admin('GET', '/tour/00001/print?coBook=TUR&format=html');
    expect(printed.statusCode, printed.body).toBe(200);
    expect(printed.body).toContain('N - Approval Ring');
    // AprBill.xml:438-440: ' , ' stands between two address lines of the party also where they are empty (U408).
    const addresses = async (a1: string, a2: string, a3: string, city: string) => {
      await query(
        `UPDATE "AC_MAST" SET "AC_ADD1"=$2,"AC_ADD2"=$3,"AC_ADD3"=$4,"AC_CITY"=$5 WHERE tenant_id=$1
          AND "AC_CODE"=(SELECT "AC_CODE" FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' LIMIT 1)`,
        tenantId,
        a1,
        a2,
        a3,
        city,
      );
      const page = await admin('GET', '/tour/00001/print?coBook=TUR&format=html');
      return ['add1', 'add2'].map(
        (name) => page.body.match(new RegExp(`data-col="${name}">([^<]*)<`))?.[1],
      );
    };
    expect(await addresses('', '', '', '')).toEqual([' , ', ' , ']);
    expect(await addresses('12 ROAD', '', '', 'SURAT')).toEqual(['12 ROAD , ', ' , SURAT']);
  });

  it('derives line discount and persists NET_AMT at the desktop one-decimal stage', async () => {
    // TR_APR_ISU.cs:3936-3942 derives DISC_AMT from LBR_AMT × LDisc% (Mrp is 0 here), then formats NET_AMT
    // as 0.0; :6218-6225 persists those displayed values.
    const response = await admin(
      'POST',
      '/tour/issue',
      issueBody({
        lines: [
          {
            itCode: ITEM,
            grossWt: 1,
            amount: 100.04,
            labourAmount: 20.05,
            otherAmount: 0.02,
            discountPct: 10,
            discountAmount: 999,
            netAmount: 999,
          },
        ],
      }),
    );
    expect(response.statusCode, response.body).toBe(201);
    expect(
      await query(
        `SELECT "DISC_AMT"::float8 discount,"NET_AMT"::float8 net FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        ISSUE_BOOK,
        response.json().voucherNo,
      ),
    ).toEqual([{ discount: 2.01, net: 118.1 }]);
    // U389: the line has no rate, which prints `-`; so does a zero Item Amt, while the totals print 0.00.
    const cellsOf = async (kind: string) => {
      const page = await admin('GET', '/tour/00001/print?coBook=TUR&format=html');
      return printRowsOf(page.body, kind)[0]!;
    };
    expect((await cellsOf('line')).slice(5, 8)).toEqual(['-', '100.04', '0.02']);
    await query(
      `UPDATE "APR_DETL" SET "ITM_AMT"=0,"OTH_AMT"=0 WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expect((await cellsOf('line')).slice(5, 8)).toEqual(['-', '-', '0.00']);
    expect(await cellsOf('total')).toContain('0.00');
  });

  it('AIS-059: an employee code that EMP_MAST does not have is saved as typed (TR_APR_ISU.cs:6131)', async () => {
    const issue = await createIssue(issueBody({ empCode: 'ZZ9' }));
    expect(
      await query(
        `SELECT btrim("EMP_CODE") emp FROM "APR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ emp: 'ZZ9' }]);
  });

  const NO_VALUE = { mrp: 0, labourAmount: 0, otherAmount: 0, discountPct: 0, discountAmount: 0 };
  it.each([
    [
      'untouched since the import: the Mrp (:7750-7753)',
      { mrp: 250.75, netAsImported: true },
      250.75,
    ],
    ['untouched and without an Mrp: 0', { ...NO_VALUE, netAsImported: true }, 0],
    ['worked: the cell is "0.0" (:3942)', { ...NO_VALUE, amount: 100.25 }, 100.3],
  ])('ART-010: Net of a return row %s (TR_APR_ISU.cs)', async (_name, line, expected) => {
    const issue = await createIssue(twoLineIssueBody());
    const returned = await admin(
      'POST',
      '/tour/return',
      returnBody(issue.voucherNo, {
        lines: [
          { origSrNo: 2, itCode: ITEM, tagNo: TAG2, vchSrno: TAG_SRNO + 1, amount: 100, ...line },
        ],
      }),
    );
    expect(returned.statusCode, returned.body).toBe(201);
    const [row] = await query<Array<{ net: number }>>(
      `SELECT "NET_AMT"::float8 net FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TRR' AND "VCH_NO"=$2`,
      tenantId,
      returned.json().voucherNo,
    );
    expect(row!.net).toBe(expected);
  });

  it('uses the desktop save-refusal order and exact texts without a partial write', async () => {
    const message = async (payload: Record<string, unknown>) => {
      const response = await admin('POST', '/tour/issue', issueBody(payload));
      expect(response.statusCode, response.body).toBe(400);
      return String(response.json().message);
    };
    await exec(`UPDATE "CO_MAST" SET "CO_TYPE"='B' WHERE tenant_id=$1`, tenantId);
    await exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"=$2,"EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`,
      tenantId,
      DAY,
    );
    expect(await message({ vchDate: OUT_OF_YEAR, empCode: '', partyAc: '' })).toBe(
      'You Cant Save This Voucher Becouse This Company Type is B......',
    );
    await exec(`UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1`, tenantId);
    expect(await message({ vchDate: OUT_OF_YEAR, empCode: '', partyAc: '' })).toBe(
      'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...',
    );
    const [y, m, d] = DAY.split('-');
    expect(await message({ empCode: '', partyAc: '' })).toBe(
      `You Cant Save and Delete This Voucher Becouse Lock Date is = ${d}/${m}/${y} ....`,
    );
    await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`, tenantId);
    expect(await message({ empCode: '', partyAc: '' })).toBe(
      'Please Select Employee Code and Try......',
    );
    expect(await message({ partyAc: '' })).toBe('Please Insert Party and try');
    expect(await query(`SELECT 1 FROM "APR_DATA" WHERE tenant_id=$1`, tenantId)).toEqual([]);
    expect(await stockBalance(TAG)).toBe(1);
  });

  it('creates the desktop issue write set, reopens every field, no-ops unchanged, edits with a version, and prints AprBill', async () => {
    const sentinelBefore = await query(
      `SELECT * FROM "APR_DATA" WHERE tenant_id=$1`,
      sentinelTenant,
    );
    const created = await createIssue();
    expect(created).toMatchObject({ vchNo: 1, voucherNo: '00001', fine: 9.36 });
    expect(created.version).toMatch(/^[0-9a-f]{64}$/);

    const [header] = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_NO" no,"AC_CODE" party,"EMP_CODE" emp,"VCH_DESC" description,"ISU_NO" issue,
              "ISU_LC_CODE" location,"HD_VCH_NO" hidden,"MAIN_USER" "user","USER_UPDATE" updated,
              "USER_DELETE" deleted
         FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expect(header).toEqual({
      no: '00001',
      party: PARTY,
      emp: EMP,
      description: 'TAKE FOR APPROVAL',
      issue: null,
      location: '01',
      hidden: '00001',
      user: ADMIN,
      updated: 'N',
      deleted: 'N',
    });
    const [line] = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"INOUT_TYPE" inout,"ENTRY_TYPE" entry,
              "TAG_NO" tag,"VCH_SRNO"::float8 serial,"IT_CODE" item,"ITM_PCS"::float8 pcs,
              "ITM_GWT"::float8 gross,"ITM_NWT"::float8 net,"ITM_TOUCH"::float8 touch,
              "ITM_FINE"::float8 fine,"TBL_CODE" counter,"ISU_REC" received
         FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expect(line).toEqual({
      vtype: 'TUR',
      book: 'APR ISU',
      inout: 'O',
      entry: 'A',
      tag: TAG,
      serial: TAG_SRNO,
      item: ITEM,
      pcs: 1,
      gross: 10.5,
      net: 10,
      touch: 91.6,
      fine: 9.36,
      counter: '001',
      received: 'N',
    });
    const [fullDetail] = await query<Array<{ row: Record<string, unknown> }>>(
      `SELECT to_jsonb(d)-ARRAY['tenant_id','row_id','VCH_TIME'] row
         FROM "APR_DETL" d WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expectEveryStoredColumn(fullDetail!.row, {
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: 'TUR',
      VCH_NO: '00001',
      SR_NO: 1,
      OLD_SRNO: 1,
      VCH_DATE: DAY,
      HD_VCH_NO: '00001',
      AC_CODE: PARTY,
      EMP_CODE: EMP,
      VCH_TYPE: 'TUR',
      INOUT_TYPE: 'O',
      ENTRY_TYPE: 'A',
      BOOK_NAME: 'APR ISU',
      VCH_SRNO: TAG_SRNO,
      IT_CODE: ITEM,
      TAG_NO: TAG,
      ISU_REC: 'N',
      EMP_SALE: 'N',
      CON_ISU_REC: 'N',
      ITM_PCS: 1,
      ITM_GWT: 10.5,
      ITM_NWT: 10,
      ITM_TOUCH: 91.6,
      ITM_FINE: 9.36,
      ITM_REMARK: 'AUDITED LINE',
      ORNA_REC_DATE: DAY,
      LOT_NO: 'LOT-APR',
      ITM_COLOR: 'ROSE',
      TAG_COST: 501.25,
      HM_ID: 'HUID1',
      HM_ID2: 'HUID2',
      HM_ID3: 'HUID3',
      HM_ID4: 'HUID4',
      HM_ID_WT: 0.101,
      HM_ID2_WT: 0.102,
      HM_ID3_WT: 0.103,
      HM_ID4_WT: 0.104,
      ADJ_GWT: 0.11,
      ADJ_NWT: 0.12,
      ITM_LESS_TCH: 0.13,
      ITM_LOSS_WT: 0.14,
      ISU_AC_NAME: 'Approval counter',
      MTL_COLOR: 'YELLOW',
      ISU_AC_CODE: 'APCTR',
      TBL_CODE: '001',
      DESIGN_NO: 'APR-DES',
      ITM_SIZE: 'M',
      BAG_WT: 0.15,
      ITM_OTH_WT: 0.5,
      ITM_GHT_WT: 0.25,
      ITM_WEST_PRC: 2,
      LBR_PRC: 1.25,
      LBR_TYPE: 'W',
      LBR_RATE: 237.5,
      LBR_AMT: 2375,
      OTH_AMT: 125,
      ITM_RATE: 6123.45,
      ITM_AMT: 61234,
      ITM_MRP: 63734,
      DISC_PRC: 2.5,
      // TR_APR_ISU.cs:4290-4297: Mrp is set, so LDiscAmt = Mrp × LDisc% = 63734 × 2.5% = 1593.35 (the
      // LbrAmt basis, 2375 × 2.5% = 59.38, applies only when Mrp is 0, :3936-3941); NetAmt (:3942) =
      // 61234 + 2375 + 125 + 63734 - 1593.35 = 125874.65, formatted to one decimal = 125874.7.
      DISC_AMT: 1593.35,
      NET_AMT: 125874.7,
      IT_TYPE: 'G',
      KR_NET_WT: 10,
      KR_TOUCH: 91,
      KR_WEST_PRC: 1,
      KR_FINE: 9.2,
      KR_NAME: 'KAR1',
      RATE_TYPE: 'W',
      PR_CODE: 'AP',
      ISU_LC_CODE: '01',
      DESIGN_IMG_ID: 'IMG-APR',
      MAIN_USER: ADMIN,
    });
    const [stock] = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"TR_TYPE" tr,"ITM_SIGN" sign,"DATA_TYPE" dtype,
              "AC_CODE" party,"TAG_NO" tag,"VCH_SRNO"::float8 serial,"ITM_FINE"::float8 fine,
              "EMP_CODE" employee,"ITM_LOT" lot,"ITM_DISC" discount
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expect(stock).toEqual({
      vtype: 'TUR',
      book: 'APR ISU',
      tr: 'O',
      sign: '-',
      dtype: 'A',
      party: PARTY,
      tag: TAG,
      serial: TAG_SRNO,
      fine: 9.36,
      employee: '',
      lot: '',
      discount: '0',
    });
    const [fullStone] = await query<Array<{ row: Record<string, unknown> }>>(
      `SELECT to_jsonb(d)-ARRAY['tenant_id','row_id'] row
         FROM "APR_IDTL" d WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expectEveryStoredColumn(fullStone!.row, {
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: 'TUR',
      VCH_NO: '00001',
      SR_NO: 1,
      ISR_NO: 1,
      VCH_DATE: DAY,
      HD_VCH_NO: '00001',
      VCH_TYPE: 'TUR',
      INOUT_TYPE: 'O',
      ENTRY_TYPE: 'A',
      BOOK_NAME: 'APR ISU',
      AC_CODE: PARTY,
      TAG_NO: TAG,
      VCH_SRNO: TAG_SRNO,
      IT_CODE: STONE,
      IT_TYPE: 'D',
      DM_CODE: 'RD',
      DM_NAME: 'Round',
      DM_SIZE: '1.2MM',
      DM_SFNO: 'CERT-1',
      DM_LEB: 'GIA',
      DM_COLOR: 'EF',
      DM_ORIGIN: 'LAB',
      DM_REMARK: 'VS',
      IT_PCS: 2,
      IT_PCS_WT: 0.02,
      IT_GWT: 0.25,
      KR_WT: 0.24,
      IT_CON_PRC: 5,
      IT_CON_WT: 0.013,
      IT_RATE_TYPE: 'W',
      IT_RATE: 5000,
      IT_AMT: 1250,
      IT_LBR_RATE: 100,
      IT_LBR_AMT: 25,
      IT_NET_AMT: 1275,
      KR_LESS_PRC: 1,
      KR_CON_PRC: 4,
      KR_CON_WT: 0.01,
      KR_RATE: 4500,
      KR_AMT: 1080,
      KR_LBR_RATE: 90,
      KR_LBR_AMT: 21.6,
      KR_NET_AMT: 1101.6,
      MAIN_USER: ADMIN,
    });
    const [bar] = await query<Array<{ APR_ISU: string }>>(
      `SELECT "APR_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      tenantId,
      TAG,
    );
    expect(bar?.APR_ISU).toBe('Y');
    expect(await stockBalance(TAG)).toBe(0);
    expect(
      await query<Array<Record<string, unknown>>>(
        `SELECT "BOOK_NAME" book,"DM_SIGN" sign,"INOUT_TYPE" inout,"MAIN_SRNO"::int main
           FROM "DM_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
        tenantId,
      ),
    ).toEqual([{ book: 'TUR', sign: '-', inout: 'O', main: 1 }]);
    expect(
      await query(`SELECT 1 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`, tenantId),
    ).toEqual([]);
    expect(await query(`SELECT * FROM "APR_DATA" WHERE tenant_id=$1`, sentinelTenant)).toEqual(
      sentinelBefore,
    );

    const reopened = await admin('GET', '/tour/00001?coBook=TUR');
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json()).toMatchObject({
      voucherNo: '00001',
      vchDate: DAY,
      partyAc: PARTY,
      partyName: PARTY_NAME,
      empCode: EMP,
      empName: 'Approval Employee',
      vchDesc: 'TAKE FOR APPROVAL',
      version: created.version,
      lines: [
        {
          oldSrNo: 1,
          itCode: ITEM,
          tagNo: TAG,
          vchSrno: TAG_SRNO,
          grossWt: 10.5,
          netWt: 10,
          touch: 91.6,
          discountPct: 2.5,
          discountAmount: 1593.35,
          netAmount: 125874.7,
          itType: 'G',
          stones: [
            {
              itCode: STONE,
              dmCode: 'RD',
              dmSize: '1.2MM',
              pcs: 2,
              grossWt: 0.25,
              karigarNetAmount: 1101.6,
            },
          ],
        },
      ],
    });
    expect(reopened.json().vchTime).toMatch(/^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/);

    const unchangedBody = {
      coBook: ISSUE_BOOK,
      expectedVersion: reopened.json().version,
      vchDate: reopened.json().vchDate,
      partyAc: reopened.json().partyAc,
      empCode: reopened.json().empCode,
      vchDesc: reopened.json().vchDesc,
      lines: reopened.json().lines,
    };
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const unchanged = await admin('PUT', '/tour/00001', unchangedBody);
    expect(unchanged.statusCode, unchanged.body).toBe(200);
    const after = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    expect(diffTenant(before, after)).toEqual({ added: {}, removed: {} });
    expect(unchanged.json().version).toBe(created.version);

    const edited = await admin('PUT', '/tour/00001', {
      ...unchangedBody,
      vchDesc: 'edited approval note',
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json().version).not.toBe(created.version);
    const stale = await admin('PUT', '/tour/00001', {
      ...unchangedBody,
      vchDesc: 'stale overwrite',
    });
    expect(stale.statusCode, stale.body).toBe(409);
    expect(stale.json().error).toBe('voucher-version-conflict');

    const printed = await admin('GET', '/tour/00001/print?coBook=TUR&format=html');
    expect(printed.statusCode, printed.body).toBe(200);
    const [y, m, d] = DAY.split('-');
    for (const text of [
      '<title>Approval Issue</title>',
      'ORIGINAL',
      `${d}/${m}/${y}`,
      'Vch No :',
      '00001',
      PARTY_NAME,
      'SNO',
      'Item Name',
      'Pcs.',
      'Gr Wt.',
      'Net Wt',
      'Item Amt',
      'Oth Amt',
      'Net Amount',
      `${TAG} - Approval Ring`,
      'Total :',
      'Vch Desc :',
      'EDITED APPROVAL NOTE',
      'Party signature.',
      '>signature.<',
    ])
      expect(printed.body, text).toContain(text);
    // U399b: AprBill.rpt suppresses Section5 (APR_IDTL), so the stones of a line print no row of their own.
    expect(printed.body).not.toContain('Round Diamond');
  });

  it('migrates a legacy web return pair so issue/delete dependency and return reversal stay lifecycle-safe', async () => {
    // Legacy writer 8ece8aa8~1 tour.ts:464-525 omitted ISU_YRCD/ISU_DBCD/ISU_LC_CODE and used
    // line ordinals as VCH_SRNO. Desktop TR_APR_ISU.cs:6412-6421 closes the linked source, while
    // :6618-6630 blocks issue deletion and :6679-6694 reopens it and restores BAR_DETL.APR_ISU.
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"=CASE "CO_BOOK" WHEN 'TUR' THEN 'APPROVAL ISSUE' ELSE 'APPROVAL RETURN' END
        WHERE tenant_id=$1 AND "CO_BOOK" IN ('TUR','TRR')`,
      tenantId,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "MAIN_BOOK"=CASE "CO_BOOK" WHEN 'TUR' THEN 'APPROVAL ISSUE' ELSE 'APPROVAL RETURN' END
        WHERE tenant_id=$1 AND "CO_BOOK" IN ('TUR','TRR')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "APR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE",
         "VCH_TIME","HD_VCH_NO","AC_CODE","EMP_CODE","ISU_NO","MAIN_USER","USER_UPDATE","USER_DELETE") VALUES
       ($1,'01','01',$2,'TUR','00041',$3::date,$3::date,'00041',$4,$5,NULL,$6,'N','N'),
       ($1,'01','01',$2,'TRR','00042',$3::date,$3::date,'00042',$4,$5,'00041',$6,'N','N')`,
      tenantId,
      YEAR,
      DAY,
      PARTY,
      EMP,
      ADMIN,
    );
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","VCH_TIME","HD_VCH_NO","AC_CODE","EMP_CODE","VCH_TYPE","INOUT_TYPE","ENTRY_TYPE",
         "BOOK_NAME","VCH_SRNO","IT_CODE","TAG_NO","ISU_REC","EMP_SALE","ISU_NO","ISU_SRNO","ITM_PCS",
         "ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","MAIN_USER") VALUES
       ($1,'01','01',$2,'TUR','00041',1,1,$3::date,$3::date,'00041',$4,$5,'TOUR','O','A','EMP ISU',1,$6,$7,'R','N',NULL,NULL,1,10.5,10,91.6,9.36,$8),
       ($1,'01','01',$2,'TRR','00042',1,1,$3::date,$3::date,'00042',$4,$5,'TOURR','R','A','EMP REC',1,$6,$7,'R','N','00041',1,1,10.5,10,91.6,9.36,$8)`,
      tenantId,
      YEAR,
      DAY,
      PARTY,
      EMP,
      ITEM,
      TAG,
      ADMIN,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","VCH_TYPE","BOOK_NAME","AC_CODE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_QTY",
         "ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE") VALUES
       ($1,'01','01',$2,'TUR','00041',1,1,$3::date,'TOUR','EMP ISU',$4,$5,$6,'O','-',1,1,10.5,10,91.6,9.36),
       ($1,'01','01',$2,'TRR','00042',1,1,$3::date,'TOURR','EMP REC',$4,$5,$6,'R','+',1,1,10.5,10,91.6,9.36)`,
      tenantId,
      YEAR,
      DAY,
      PARTY,
      ITEM,
      TAG,
    );
    await exec(
      `UPDATE "BAR_DETL" SET "APR_ISU"='N',"APP_TRFR"='N' WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      tenantId,
      TAG,
    );

    await withTenant(runtime, tenantId, async (tx: any) => {
      for (const statement of APPROVAL_MIGRATION_DML) await tx.$executeRawUnsafe(statement);
    });

    const issueView = await admin('GET', '/tour/00041?coBook=TUR');
    expect(issueView.statusCode, issueView.body).toBe(200);
    const blocked = await admin(
      'DELETE',
      `/tour/00041?coBook=TUR&expectedVersion=${issueView.json().version}`,
    );
    expect(blocked.statusCode, blocked.body).toBe(400);
    expect(blocked.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Is Approval Returne....',
    );

    const returnView = await admin('GET', '/tour/return/00042?coBook=TRR');
    expect(returnView.statusCode, returnView.body).toBe(200);
    const removed = await admin(
      'DELETE',
      `/tour/return/00042?coBook=TRR&expectedVersion=${returnView.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(
      await query(
        `SELECT "ISU_REC" received,"VCH_SRNO"::float8 serial FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"='00041'`,
        tenantId,
      ),
    ).toEqual([{ received: 'N', serial: TAG_SRNO }]);
    expect(
      await query(
        `SELECT "APR_ISU" apr,"APP_TRFR" transfer FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tenantId,
        TAG,
      ),
    ).toEqual([{ apr: 'Y', transfer: 'N' }]);
  });

  it('fails closed for an unlinked legacy return that cannot be repaired deterministically', async () => {
    const issue = await createIssue();
    await exec(
      `INSERT INTO "APR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME",
         "HD_VCH_NO","AC_CODE","EMP_CODE","ISU_NO","MAIN_USER")
       VALUES ($1,'01','01',$2,'TRR','00091',$3::date,$3::date,'00091',$4,$5,$6,$7)`,
      tenantId,
      YEAR,
      DAY,
      PARTY,
      EMP,
      issue.voucherNo,
      ADMIN,
    );
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","VCH_TIME","HD_VCH_NO","AC_CODE","EMP_CODE","VCH_TYPE","INOUT_TYPE","ENTRY_TYPE","BOOK_NAME",
         "VCH_SRNO","IT_CODE","IT_TYPE","TAG_NO","ISU_REC","EMP_SALE","ISU_NO","ISU_SRNO","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TRR','00091',1,1,$3::date,$3::date,'00091',$4,$5,'TRR','I','A','APR RTN',
               1,$6,'G',$7,'N','N',$8,1,10.5,10)`,
      tenantId,
      YEAR,
      DAY,
      PARTY,
      EMP,
      ITEM,
      TAG,
      issue.voucherNo,
    );
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const issueDelete = await admin(
      'DELETE',
      `/tour/${issue.voucherNo}?coBook=TUR&expectedVersion=${issue.version}`,
    );
    expect(issueDelete.statusCode, issueDelete.body).toBe(400);
    expect(issueDelete.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Is Approval Returne....',
    );
    const returnView = await admin('GET', '/tour/return/00091?coBook=TRR');
    expect(returnView.statusCode, returnView.body).toBe(200);
    const returnDelete = await admin(
      'DELETE',
      `/tour/return/00091?coBook=TRR&expectedVersion=${returnView.json().version}`,
    );
    expect(returnDelete.statusCode, returnDelete.body).toBe(400);
    expect(returnDelete.json().message).toContain('source or tag link is missing');
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
  });

  it.each([
    [
      'missing',
      async () => exec(`DELETE FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`, tenantId, TAG),
    ],
    ['ambiguous', async () => seedTag(TAG, TAG_SRNO)],
  ])(
    'ART-042: a return with a %s BAR instance is deleted and its piece comes back again',
    async (_case, corruptBar) => {
      // TR_APR_ISU.cs:6664-6670: the updates touch whatever rows there are and the voucher goes (:6101-6103).
      const issue = await createIssue();
      const returned = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
      expect(returned.statusCode, returned.body).toBe(201);
      await corruptBar();
      const balance = await stockBalance(TAG);

      const removed = await admin(
        'DELETE',
        `/tour/return/${returned.json().voucherNo}?coBook=TRR&expectedVersion=${returned.json().version}`,
      );

      expect(removed.statusCode, removed.body).toBe(200);
      // The piece is on approval again, on an open issue line, so it can be returned.
      expect(await stockBalance(TAG)).toBe(balance - 1);
      const again = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
      expect(again.statusCode, again.body).toBe(201);
      expect(await stockBalance(TAG)).toBe(balance);
    },
  );

  describe('ART-042: a return whose issue line is gone (TR_APR_ISU.cs:6101-6103, :6412-6417, :6664-6670)', () => {
    const returnedThen = async (change: (issueNo: string) => Promise<unknown>) => {
      const issue = await createIssue();
      const returned = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
      expect(returned.statusCode, returned.body).toBe(201);
      await change(issue.voucherNo);
      const no = returned.json().voucherNo as string;
      const view = (await admin('GET', `/tour/return/${no}?coBook=${RETURN_BOOK}`)).json();
      return { no, view };
    };
    const issueGone = (issueNo: string) =>
      Promise.all(
        ['APR_DATA', 'APR_DETL', 'APR_IDTL', 'MAIN_STOCK'].map((table) =>
          exec(
            `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            tenantId,
            ISSUE_BOOK,
            issueNo,
          ),
        ),
      );
    const stored = (no: string) =>
      query(
        `SELECT "TAG_NO" tag,"ISU_NO" isu,"ISU_YRCD" yr,"ISU_DBCD" book,"ISU_SRNO"::int sr,"ITM_NWT"::float nwt
           FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        RETURN_BOOK,
        no,
      );

    it('is changed, keeping its rows and their link, and deleted', async () => {
      const { no, view } = await returnedThen(issueGone);
      const before = await stored(no);
      const saved = await admin('PUT', `/tour/return/${no}`, {
        coBook: RETURN_BOOK,
        expectedVersion: view.version,
        origBook: view.origBook,
        origYear: view.origYear,
        origVchNo: view.origVchNo,
        vchDate: view.vchDate,
        partyAc: view.partyAc,
        empCode: view.empCode,
        vchDesc: 'ANOTHER TEXT',
        lines: view.lines,
      });
      expect(saved.statusCode, saved.body).toBe(200);
      expect(await stored(no)).toEqual(before);
      expect(await stockBalance(TAG)).toBe(2);

      const removed = await admin(
        'DELETE',
        `/tour/return/${no}?coBook=TRR&expectedVersion=${saved.json().version}`,
      );
      expect(removed.statusCode, removed.body).toBe(200);
      expect(await stored(no)).toEqual([]);
      // The piece is in stock by its opening row, once.
      expect(await stockBalance(TAG)).toBe(1);
    });

    it('stays when the piece would then be neither in stock nor on an open issue line', async () => {
      // The closed issue line has another number now, so the delete cannot open it.
      const { no, view } = await returnedThen((issueNo) =>
        exec(
          `UPDATE "APR_DETL" SET "OLD_SRNO"=9 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          tenantId,
          ISSUE_BOOK,
          issueNo,
        ),
      );
      const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
      const removed = await admin(
        'DELETE',
        `/tour/return/${no}?coBook=TRR&expectedVersion=${view.version}`,
      );
      expect(removed.statusCode, removed.body).toBe(400);
      expect(removed.json().message).toContain('source or tag link is missing');
      expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
        added: {},
        removed: {},
      });
    });
  });

  it('refuses return creation when the exact source tag instance belongs to another BAR item', async () => {
    // TR_APR_ISU.cs:5044-5061 reloads the selected TAG_NO + VCH_SRNO BAR_DETL instance and takes
    // IT_CODE from that row before save. A legacy mismatch must be refused before APR RTN writes.
    const issue = await createIssue();
    await exec(
      `UPDATE "BAR_DETL" SET "IT_CODE"=$3
        WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "VCH_SRNO"=$4`,
      tenantId,
      TAG,
      STONE,
      TAG_SRNO,
    );
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);

    const response = await admin('POST', '/tour/return', returnBody(issue.voucherNo));

    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().message).toBe(
      'Approval Return source or tag link is missing, ambiguous, or inconsistent; repair this legacy voucher before edit or delete.',
    );
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('ART-042: an unchanged return PUT is taken after its BAR item link becomes invalid', async () => {
    // The desktop saves such a return again (TR_APR_ISU.cs:6101-6103, :6412-6417); nothing changed, nothing is written.
    const issue = await createIssue();
    const returned = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
    expect(returned.statusCode, returned.body).toBe(201);
    const reopened = await admin(
      'GET',
      `/tour/return/${returned.json().voucherNo}?coBook=${RETURN_BOOK}`,
    );
    expect(reopened.statusCode, reopened.body).toBe(200);
    await exec(
      `UPDATE "BAR_DETL" SET "IT_CODE"=$3
        WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "VCH_SRNO"=$4`,
      tenantId,
      TAG,
      STONE,
      TAG_SRNO,
    );
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const view = reopened.json();

    const response = await admin('PUT', `/tour/return/${returned.json().voucherNo}`, {
      coBook: RETURN_BOOK,
      expectedVersion: view.version,
      origBook: view.origBook,
      origYear: view.origYear,
      origVchNo: view.origVchNo,
      vchDate: view.vchDate,
      partyAc: view.partyAc,
      empCode: view.empCode,
      vchDesc: view.vchDesc,
      lines: view.lines,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('preserves a returned issue line and BAR marker when a sparse issue edit changes only the description', async () => {
    // Desktop DISPLAY_DATA restores OLD_SRNO, discounts, ISU_REC, EMP_SALE, linkage and CON_ISU_REC
    // (TR_APR_ISU.cs:5841-5913), and Save writes them back (:6170-6178,6223-6251).
    const issue = await createIssue();
    const returned = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
    expect(returned.statusCode, returned.body).toBe(201);
    const reopened = await admin('GET', `/tour/${issue.voucherNo}?coBook=TUR`);
    expect(reopened.statusCode, reopened.body).toBe(200);

    const sparseLines = [
      {
        oldSrNo: 1,
        itCode: ITEM,
        tagNo: TAG,
        vchSrno: TAG_SRNO,
        pcs: 1,
        grossWt: 10.5,
        netWt: 10,
        touch: 91.6,
        fineWt: 9.36,
      },
    ];
    const unchangedBody = {
      coBook: ISSUE_BOOK,
      expectedVersion: reopened.json().version,
      vchDate: reopened.json().vchDate,
      partyAc: reopened.json().partyAc,
      empCode: reopened.json().empCode,
      vchDesc: reopened.json().vchDesc,
      // ApprovalGrid.tsx intentionally sends a sparse row and omits blank/default/internal columns.
      lines: sparseLines,
    };
    const beforeNoop = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const unchanged = await admin('PUT', `/tour/${issue.voucherNo}`, unchangedBody);
    expect(unchanged.statusCode, unchanged.body).toBe(200);
    expect(unchanged.json().version).toBe(reopened.json().version);
    expect(diffTenant(beforeNoop, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });

    const edited = await admin('PUT', `/tour/${issue.voucherNo}`, {
      ...unchangedBody,
      vchDesc: 'description only after partial return',
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(
      await query(
        `SELECT "OLD_SRNO"::int old_sr,"ISU_REC" received,"EMP_SALE" sale,
                "CON_ISU_REC" consignment
           FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ old_sr: 1, received: 'Y', sale: 'N', consignment: 'N' }]);
    expect(
      await query(
        `SELECT "APR_ISU" apr,"APP_TRFR" transfer FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tenantId,
        TAG,
      ),
    ).toEqual([{ apr: 'N', transfer: 'N' }]);
  });

  it('refuses issue deletion after a return and after Wh Sales, with the exact desktop texts', async () => {
    const created = await createIssue();
    const returned = await admin('POST', '/tour/return', returnBody(created.voucherNo));
    expect(returned.statusCode, returned.body).toBe(201);
    const blockedReturn = await admin(
      'DELETE',
      `/tour/${created.voucherNo}?coBook=TUR&expectedVersion=${created.version}`,
    );
    expect(blockedReturn.statusCode, blockedReturn.body).toBe(400);
    expect(blockedReturn.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Is Approval Returne....',
    );

    await admin(
      'DELETE',
      `/tour/return/${returned.json().voucherNo}?coBook=TRR&expectedVersion=${returned.json().version}`,
    );
    const fresh = (await admin('GET', '/tour/00001?coBook=TUR')).json();
    await exec(
      `INSERT INTO "RATE_CUT_ISU"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO",
         "ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO","BOOK_NAME")
       VALUES ($1,'01','01',$2::text,'WHS','00009',1,$2::text,'TUR','00001',1,'WH SALES')`,
      tenantId,
      YEAR,
    );
    const blockedSale = await admin(
      'DELETE',
      `/tour/00001?coBook=TUR&expectedVersion=${fresh.version}`,
    );
    expect(blockedSale.statusCode, blockedSale.body).toBe(400);
    expect(blockedSale.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Use In Wh Sales....',
    );
  });

  it('validates and atomically consumes approval references supplied to POST /sales', async () => {
    // TR_SALE.cs:20008 loads only open APR_DETL rows, :20042-20045 adopts the approval party, and
    // :16112 closes the exact ISU_YRCD/ISU_DBCD/ISU_NO/ISU_SRNO source inside the sale save.
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC")
       VALUES ($1,'01','AP2','Approval sale items','SALES')`,
      tenantId,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"='AP2' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      tenantId,
      ITEM,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','OTHERAPR','Other Approval Party','10')`,
      tenantId,
    );
    const issueResponse = await admin(
      'POST',
      '/tour/issue',
      issueBody({
        lines: [{ itCode: ITEM, pcs: 1, grossWt: 1, netWt: 1, touch: 91.6, amount: 1000 }],
      }),
    );
    expect(issueResponse.statusCode, issueResponse.body).toBe(201);
    const issue = issueResponse.json();
    const saleLine = {
      itCode: ITEM,
      pcs: 1,
      grossWt: 1,
      netWt: 1,
      touch: 91.6,
      rate: 1000,
      isuNo: issue.voucherNo,
      isuYrcd: YEAR,
      isuDbcd: ISSUE_BOOK,
      isuSrno: 1,
    };
    const saleBody = (overrides: Record<string, unknown> = {}) => ({
      coBook: 'SL',
      acCode: PARTY,
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
      lines: [saleLine],
      ...overrides,
    });
    const footprint = () =>
      query<Array<{ headers: number; details: number }>>(
        `SELECT
          (SELECT count(*)::int FROM "SL_DATA" WHERE tenant_id=$1) headers,
          (SELECT count(*)::int FROM "SL_DETL" WHERE tenant_id=$1) details`,
        tenantId,
      );
    for (const payload of [
      saleBody({ lines: [{ ...saleLine, isuYrcd: undefined }] }),
      saleBody({ lines: [{ ...saleLine, isuNo: '99999' }] }),
      saleBody({ acCode: 'OTHERAPR' }),
      saleBody({ lines: [saleLine, { ...saleLine }] }),
    ]) {
      const before = await footprint();
      const refused = await admin('POST', '/sales', payload);
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().message).toMatch(/approval reference/i);
      expect(await footprint()).toEqual(before);
      expect(
        await query(
          `SELECT "ISU_REC" received FROM "APR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          tenantId,
          issue.voucherNo,
        ),
      ).toEqual([{ received: 'N' }]);
    }

    const sold = await admin('POST', '/sales', saleBody());
    expect(sold.statusCode, sold.body).toBe(201);
    expect(
      await query(
        `SELECT "ISU_REC" received FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ received: 'Y' }]);
    const blocked = await admin(
      'DELETE',
      `/tour/${issue.voucherNo}?coBook=TUR&expectedVersion=${issue.version}`,
    );
    expect(blocked.statusCode, blocked.body).toBe(400);
    expect(blocked.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Use In Sales....',
    );

    const saleDelete = await admin(
      'DELETE',
      `/sales/${sold.json().vchNo}?coBook=SL&expectedVersion=${sold.json().version}`,
    );
    expect(saleDelete.statusCode, saleDelete.body).toBe(200);
    expect(
      await query(
        `SELECT "ISU_REC" received FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ received: 'N' }]);
  });

  it('refuses approval sale tag, BAR instance, or quantity mismatches without writing', async () => {
    // TR_SALE.cs:20130-20169 imports the approval row's tag, BAR VCH_SRNO, item and quantities as
    // one source line. The request may not combine that source reference with another tag instance.
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC")
       VALUES ($1,'01','AP3','Exact approval sale items','SALES')`,
      tenantId,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"='AP3' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      tenantId,
      ITEM,
    );
    const issue = await createIssue();
    const source = {
      itCode: ITEM,
      tagNo: TAG,
      vchSrno: TAG_SRNO,
      pcs: 1,
      grossWt: 10.5,
      netWt: 10,
      touch: 91.6,
      rate: 6123.45,
      isuNo: issue.voucherNo,
      isuYrcd: YEAR,
      isuDbcd: ISSUE_BOOK,
      isuSrno: 1,
    };
    const mismatches = [
      { ...source, tagNo: TAG2, vchSrno: TAG_SRNO + 1 },
      { ...source, vchSrno: TAG_SRNO + 99 },
      { ...source, pcs: 2 },
    ];
    for (const line of mismatches) {
      const before = await snapshotTenant(owner, tenantId, APPROVAL_SALE_TABLES);
      const response = await admin('POST', '/sales', {
        coBook: 'SL',
        acCode: PARTY,
        vchDate: DAY,
        taxRatePct: 0,
        interState: false,
        lines: [line],
      });
      expect(response.statusCode, response.body).toBe(400);
      expect(response.json().message).toMatch(/approval reference .*does not match/i);
      expect(
        diffTenant(before, await snapshotTenant(owner, tenantId, APPROVAL_SALE_TABLES)),
      ).toEqual({
        added: {},
        removed: {},
      });
    }

    const sold = await admin('POST', '/sales', {
      coBook: 'SL',
      acCode: PARTY,
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
      lines: [source],
    });
    expect(sold.statusCode, sold.body).toBe(201);
    expect(
      await query(
        `SELECT a."ISU_REC" received,b."APR_ISU" apr,b."APP_TRFR" transfer
           FROM "APR_DETL" a JOIN "BAR_DETL" b ON b.tenant_id=a.tenant_id
            AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
            AND b."TAG_NO"=a."TAG_NO" AND b."VCH_SRNO"=a."VCH_SRNO" AND b."IT_CODE"=a."IT_CODE"
          WHERE a.tenant_id=$1 AND a."CO_BOOK"=$2 AND a."VCH_NO"=$3`,
        tenantId,
        ISSUE_BOOK,
        issue.voucherNo,
      ),
    ).toEqual([{ received: 'Y', apr: 'N', transfer: 'N' }]); // TR_SALE.cs:16114: APR_ISU only
    const saleDelete = await admin(
      'DELETE',
      `/sales/${sold.json().vchNo}?coBook=SL&expectedVersion=${sold.json().version}`,
    );
    expect(saleDelete.statusCode, saleDelete.body).toBe(200);
  });

  it('consumes the stable OLD_SRNO after an approval issue line gap', async () => {
    // TR_APR_ISU.cs:3414-3421 keeps OLD_SRNO stable while visible SR_NO compacts; TR_SALE.cs:
    // 20130-20169 copies that OLD_SRNO as ISU_SRNO, so source lookup must not use current SR_NO.
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC")
       VALUES ($1,'01','AP4','Gapped approval sale items','SALES')`,
      tenantId,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"='AP4' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      tenantId,
      ITEM,
    );
    const issue = await createIssue(
      issueBody({
        lines: [
          { itCode: ITEM, pcs: 1, grossWt: 1, netWt: 1, touch: 91.6, amount: 1000 },
          { itCode: ITEM, pcs: 2, grossWt: 2, netWt: 2, touch: 91.6, amount: 2000 },
        ],
      }),
    );
    const opened = await admin('GET', `/tour/${issue.voucherNo}?coBook=${ISSUE_BOOK}`);
    expect(opened.statusCode, opened.body).toBe(200);
    const compacted = await admin('PUT', `/tour/${issue.voucherNo}`, {
      coBook: ISSUE_BOOK,
      expectedVersion: opened.json().version,
      vchDate: opened.json().vchDate,
      partyAc: opened.json().partyAc,
      empCode: opened.json().empCode,
      vchDesc: opened.json().vchDesc,
      lines: [opened.json().lines[1]],
    });
    expect(compacted.statusCode, compacted.body).toBe(200);
    expect(
      await query(
        `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        ISSUE_BOOK,
        issue.voucherNo,
      ),
    ).toEqual([{ sr: 1, old: 2 }]);

    const sold = await admin('POST', '/sales', {
      coBook: 'SL',
      acCode: PARTY,
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
      lines: [
        {
          itCode: ITEM,
          pcs: 2,
          grossWt: 2,
          netWt: 2,
          touch: 91.6,
          rate: 1000,
          isuNo: issue.voucherNo,
          isuYrcd: YEAR,
          isuDbcd: ISSUE_BOOK,
          isuSrno: 2,
        },
      ],
    });

    expect(sold.statusCode, sold.body).toBe(201);
    const saleVoucherNo = String(sold.json().vchNo).padStart(5, '0');
    expect(
      await query(
        `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old,"ISU_REC" received FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        ISSUE_BOOK,
        issue.voucherNo,
      ),
    ).toEqual([{ sr: 1, old: 2, received: 'Y' }]);
    expect(
      await query(
        `SELECT "ISU_SRNO"::int source FROM "SL_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        tenantId,
        saleVoucherNo,
      ),
    ).toEqual([{ source: 2 }]);
    const saleDelete = await admin(
      'DELETE',
      `/sales/${sold.json().vchNo}?coBook=SL&expectedVersion=${sold.json().version}`,
    );
    expect(saleDelete.statusCode, saleDelete.body).toBe(200);
  });

  it('keeps a return row identity separate from its non-first source identity', async () => {
    // TR_APR_ISU.cs:3414-3426 assigns the return row's stable OLD_SRNO from grid column 57 while
    // :4832-4835 copies the source OLD_SRNO into column 39; Save writes that second value as ISU_SRNO
    // at :6170-6171 and :6235-6237.
    const issue = await createIssue(twoLineIssueBody());
    const returned = await admin(
      'POST',
      '/tour/return',
      returnBody(issue.voucherNo, {
        lines: [{ origSrNo: 2, itCode: ITEM, tagNo: TAG2, vchSrno: TAG_SRNO + 1 }],
      }),
    );
    expect(returned.statusCode, returned.body).toBe(201);
    expect(
      await query(
        `SELECT d."SR_NO"::int sr,d."OLD_SRNO"::int old,d."ISU_SRNO"::int source,
                s."SR_NO"::int stone_parent,s."ISR_NO"::int stone
           FROM "APR_DETL" d LEFT JOIN "APR_IDTL" s ON s.tenant_id=d.tenant_id
            AND s."CO_CODE"=d."CO_CODE" AND s."LC_CODE"=d."LC_CODE" AND s."CO_YEAR"=d."CO_YEAR"
            AND s."CO_BOOK"=d."CO_BOOK" AND s."VCH_NO"=d."VCH_NO"
          WHERE d.tenant_id=$1 AND d."CO_BOOK"='TRR' AND d."VCH_NO"=$2`,
        tenantId,
        returned.json().voucherNo,
      ),
    ).toEqual([{ sr: 1, old: 1, source: 2, stone_parent: 1, stone: 7 }]);
    const reopened = await admin('GET', `/tour/return/${returned.json().voucherNo}?coBook=TRR`);
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json().lines).toMatchObject([
      { oldSrNo: 1, origSrNo: 2, stones: [{ isrNo: 7, dmCode: 'OV' }] },
    ]);
  });

  it('keeps an issue line and its stones on the stable OLD_SRNO after removing an earlier row', async () => {
    // TR_APR_ISU.cs:6330-6357 stores APR_IDTL.SR_NO from the stable parent serial in grid column 57,
    // rather than the compacted visible row number.
    const issue = await createIssue(twoLineIssueBody());
    const reopened = await admin('GET', `/tour/${issue.voucherNo}?coBook=TUR`);
    expect(reopened.statusCode, reopened.body).toBe(200);
    const edited = await admin('PUT', `/tour/${issue.voucherNo}`, {
      coBook: ISSUE_BOOK,
      expectedVersion: reopened.json().version,
      vchDate: reopened.json().vchDate,
      partyAc: reopened.json().partyAc,
      empCode: reopened.json().empCode,
      vchDesc: reopened.json().vchDesc,
      lines: [reopened.json().lines[1]],
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(
      await query(
        `SELECT d."SR_NO"::int sr,d."OLD_SRNO"::int old,s."SR_NO"::int stone_parent,
                s."ISR_NO"::int stone,s."DM_CODE" diamond
           FROM "APR_DETL" d JOIN "APR_IDTL" s ON s.tenant_id=d.tenant_id
            AND s."CO_CODE"=d."CO_CODE" AND s."LC_CODE"=d."LC_CODE" AND s."CO_YEAR"=d."CO_YEAR"
            AND s."CO_BOOK"=d."CO_BOOK" AND s."VCH_NO"=d."VCH_NO"
            AND s."SR_NO"=d."OLD_SRNO"
          WHERE d.tenant_id=$1 AND d."CO_BOOK"='TUR' AND d."VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ sr: 1, old: 2, stone_parent: 2, stone: 7, diamond: 'OV' }]);
    const after = await admin('GET', `/tour/${issue.voucherNo}?coBook=TUR`);
    expect(after.json().lines).toMatchObject([
      { oldSrNo: 2, tagNo: TAG2, stones: [{ isrNo: 7, dmCode: 'OV' }] },
    ]);
  });

  it('allocates new line and stone IDs above retained maxima after gaps', async () => {
    // TR_APR_ISU.cs:3414-3421 assigns a new edit row from the prior durable grid serial, while
    // :6330-6357 stores stone ISR_NO under that stable parent. Removed IDs are not reused.
    const issue = await createIssue(
      issueBody({
        lines: [
          { itCode: ITEM, grossWt: 1, amount: 1000 },
          {
            itCode: ITEM,
            grossWt: 2,
            amount: 2000,
            stones: [
              { isrNo: 1, itCode: STONE, dmCode: 'ONE', netAmount: 1 },
              { isrNo: 2, itCode: STONE, dmCode: 'TWO', netAmount: 2 },
            ],
          },
        ],
      }),
    );
    const opened = await admin('GET', `/tour/${issue.voucherNo}?coBook=${ISSUE_BOOK}`);
    expect(opened.statusCode, opened.body).toBe(200);
    const kept = opened.json().lines[1];
    const edited = await admin('PUT', `/tour/${issue.voucherNo}`, {
      coBook: ISSUE_BOOK,
      expectedVersion: opened.json().version,
      vchDate: opened.json().vchDate,
      partyAc: opened.json().partyAc,
      empCode: opened.json().empCode,
      vchDesc: opened.json().vchDesc,
      lines: [
        {
          ...kept,
          stones: [kept.stones[1], { itCode: STONE, dmCode: 'THREE', netAmount: 3 }],
        },
        { itCode: ITEM, grossWt: 3, amount: 3000 },
      ],
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(
      await query(
        `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        tenantId,
        ISSUE_BOOK,
        issue.voucherNo,
      ),
    ).toEqual([
      { sr: 1, old: 2 },
      { sr: 2, old: 3 },
    ]);
    expect(
      await query(
        `SELECT "SR_NO"::int parent,"ISR_NO"::int stone,"DM_CODE" diamond FROM "APR_IDTL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "ISR_NO"`,
        tenantId,
        ISSUE_BOOK,
        issue.voucherNo,
      ),
    ).toEqual([
      { parent: 2, stone: 2, diamond: 'TWO' },
      { parent: 2, stone: 3, diamond: 'THREE' },
    ]);
  });

  it.each([
    [
      'duplicate OLD_SRNO',
      () =>
        issueBody({
          lines: [
            { oldSrNo: 1, itCode: ITEM, grossWt: 1 },
            { oldSrNo: 1, itCode: ITEM, grossWt: 2 },
          ],
        }),
      /oldSrNo/i,
    ],
    [
      'zero OLD_SRNO',
      () => issueBody({ lines: [{ oldSrNo: 0, itCode: ITEM, grossWt: 1 }] }),
      /oldSrNo/i,
    ],
    [
      'fractional OLD_SRNO',
      () => issueBody({ lines: [{ oldSrNo: 1.5, itCode: ITEM, grossWt: 1 }] }),
      /oldSrNo/i,
    ],
    [
      'duplicate ISR_NO',
      () =>
        issueBody({
          lines: [
            {
              itCode: ITEM,
              grossWt: 1,
              stones: [
                { isrNo: 1, itCode: STONE, netAmount: 1 },
                { isrNo: 1, itCode: STONE, netAmount: 2 },
              ],
            },
          ],
        }),
      /isrNo/i,
    ],
    [
      'zero ISR_NO',
      () =>
        issueBody({
          lines: [
            {
              itCode: ITEM,
              grossWt: 1,
              stones: [{ isrNo: 0, itCode: STONE, netAmount: 1 }],
            },
          ],
        }),
      /isrNo/i,
    ],
    [
      'fractional ISR_NO',
      () =>
        issueBody({
          lines: [
            {
              itCode: ITEM,
              grossWt: 1,
              stones: [{ isrNo: 1.5, itCode: STONE, netAmount: 1 }],
            },
          ],
        }),
      /isrNo/i,
    ],
  ])('refuses %s with no approval write', async (_label, payload, message) => {
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const response = await admin('POST', '/tour/issue', payload());
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().message).toMatch(message);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('refuses the same approval source line twice in one return request without writing', async () => {
    // TR_APR_ISU.cs:4817-4824 scans the grid and refuses a repeated selected tag with exactly this text.
    const issue = await createIssue();
    const duplicate = returnBody(issue.voucherNo, {
      lines: [
        { origSrNo: 1, itCode: ITEM, tagNo: TAG, vchSrno: TAG_SRNO },
        { origSrNo: 1, itCode: ITEM, tagNo: TAG, vchSrno: TAG_SRNO },
      ],
    });
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const response = await admin('POST', '/tour/return', duplicate);
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().message).toBe('Duplicate Tag No');
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });
    expect(await stockBalance(TAG)).toBe(0);
  });

  it('serializes an Approval Rtn against deletion of its source issue', async () => {
    // TR_APR_ISU.cs:6414-6417 closes the source row and :6618-6633 refuses issue deletion once
    // that return exists. The two operations must share the APR_DETL row lock so the delete re-checks
    // the committed return instead of deleting the source underneath it.
    const issue = await createIssue();
    const barrierKey = 'apf2-approval-return-source-barrier';
    await exec(`
      CREATE OR REPLACE FUNCTION apf2_approval_return_barrier() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.tenant_id='${tenantId}' AND coalesce(OLD."ISU_REC",'N')='N' AND NEW."ISU_REC"='Y' THEN
          PERFORM pg_advisory_xact_lock(hashtext('${barrierKey}'));
        END IF;
        RETURN NEW;
      END $$;
      DROP TRIGGER IF EXISTS apf2_approval_return_barrier ON "APR_DETL";
      CREATE TRIGGER apf2_approval_return_barrier BEFORE UPDATE OF "ISU_REC" ON "APR_DETL"
        FOR EACH ROW EXECUTE FUNCTION apf2_approval_return_barrier();
    `);
    let releaseBarrier!: () => void;
    const mayRelease = new Promise<void>((resolve) => (releaseBarrier = resolve));
    let blockerReady!: () => void;
    const ready = new Promise<void>((resolve) => (blockerReady = resolve));
    const blocker = owner.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', barrierKey);
        blockerReady();
        await mayRelease;
      },
      { timeout: 20_000 },
    );
    let returned: Awaited<ReturnType<typeof admin>> | undefined;
    let removed: Awaited<ReturnType<typeof admin>> | undefined;
    let deleteSettled = false;
    try {
      await ready;
      const returning = admin('POST', '/tour/return', returnBody(issue.voucherNo));
      const waiting = async () =>
        Number(
          (
            await query<Array<{ n: number }>>(
              `SELECT count(*)::int n FROM pg_locks
                WHERE locktype='advisory' AND NOT granted AND objsubid=1
                  AND objid::bigint=(hashtext($1)::bigint & 4294967295)`,
              barrierKey,
            )
          )[0]?.n ?? 0,
        );
      for (let i = 0; i < 200 && (await waiting()) === 0; i += 1) await sleep(25);
      expect(await waiting()).toBe(1);

      const deleting = admin(
        'DELETE',
        `/tour/${issue.voucherNo}?coBook=TUR&expectedVersion=${issue.version}`,
      ).then((response) => {
        deleteSettled = true;
        return response;
      });
      await sleep(300);
      expect(deleteSettled).toBe(false);
      releaseBarrier();
      [returned, removed] = await Promise.all([returning, deleting]);
    } finally {
      releaseBarrier();
      await blocker.catch(() => undefined);
      await exec('DROP TRIGGER IF EXISTS apf2_approval_return_barrier ON "APR_DETL"');
      await exec('DROP FUNCTION IF EXISTS apf2_approval_return_barrier()');
    }

    expect(returned?.statusCode, returned?.body).toBe(201);
    expect(removed?.statusCode, removed?.body).toBe(400);
    expect(removed?.json().message).toBe(
      'You Cant Delete this Voucher Because This Voucher Is Approval Returne....',
    );
    expect(
      await query(
        `SELECT "ISU_REC" received FROM "APR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        tenantId,
        issue.voucherNo,
      ),
    ).toEqual([{ received: 'Y' }]);
  });

  it('creates, reopens, no-ops, edits, prints and deletes Approval Rtn with source and BAR reversals', async () => {
    const issue = await createIssue();
    const returned = await admin('POST', '/tour/return', returnBody(issue.voucherNo));
    expect(returned.statusCode, returned.body).toBe(201);
    expect(returned.json()).toMatchObject({ voucherNo: '00001', closedLines: 1, fine: 9.36 });
    expect(returned.json().version).toMatch(/^[0-9a-f]{64}$/);

    const [line] = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"INOUT_TYPE" inout,"ENTRY_TYPE" entry,"ISU_REC" received,
              "ISU_YRCD" iy,"ISU_DBCD" ib,"ISU_NO" ino,"ISU_SRNO"::int isr,"VCH_SRNO"::float8 serial
         FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TRR'`,
      tenantId,
    );
    expect(line).toEqual({
      vtype: 'TRR',
      book: 'APR RTN',
      inout: 'I',
      entry: 'A',
      received: 'N',
      iy: YEAR,
      ib: ISSUE_BOOK,
      ino: issue.voucherNo,
      isr: 1,
      serial: TAG_SRNO,
    });
    const [stock] = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"TR_TYPE" tr,"ITM_SIGN" sign,"DATA_TYPE" dtype
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='TRR'`,
      tenantId,
    );
    expect(stock).toEqual({ vtype: 'TRR', book: 'APR RTN', tr: 'I', sign: '+', dtype: 'A' });
    const flags = async () =>
      (
        await query<Array<Record<string, unknown>>>(
          `SELECT
             (SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"='00001') issue,
             (SELECT "APR_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2) apr,
             (SELECT "APP_TRFR" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2) transfer`,
          tenantId,
          TAG,
        )
      )[0]!;
    expect(await flags()).toEqual({ issue: 'Y', apr: 'N', transfer: 'N' });
    expect(await stockBalance(TAG)).toBe(1);

    const reopened = await admin('GET', '/tour/return/00001?coBook=TRR');
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json()).toMatchObject({
      voucherNo: '00001',
      origVchNo: issue.voucherNo,
      origBook: ISSUE_BOOK,
      origYear: YEAR,
      partyAc: PARTY,
      empCode: EMP,
      vchDesc: 'UNSOLD RETURN',
      lines: [{ origSrNo: 1, tagNo: TAG, vchSrno: TAG_SRNO }],
    });
    const body = {
      coBook: RETURN_BOOK,
      expectedVersion: reopened.json().version,
      origBook: reopened.json().origBook,
      origYear: reopened.json().origYear,
      origVchNo: reopened.json().origVchNo,
      vchDate: reopened.json().vchDate,
      partyAc: reopened.json().partyAc,
      empCode: reopened.json().empCode,
      vchDesc: reopened.json().vchDesc,
      lines: reopened.json().lines,
    };
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const unchanged = await admin('PUT', '/tour/return/00001', body);
    expect(unchanged.statusCode, unchanged.body).toBe(200);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual({
      added: {},
      removed: {},
    });

    const edited = await admin('PUT', '/tour/return/00001', {
      ...body,
      vchDesc: 'edited return note',
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const stale = await admin('PUT', '/tour/return/00001', { ...body, vchDesc: 'stale' });
    expect(stale.statusCode, stale.body).toBe(409);

    const printed = await admin('GET', '/tour/return/00001/print?coBook=TRR&format=html');
    expect(printed.statusCode, printed.body).toBe(200);
    expect(printed.body).toContain('<title>Approval Return</title>');
    expect(printed.body).toContain('EDITED RETURN NOTE');

    const removed = await admin(
      'DELETE',
      `/tour/return/00001?coBook=TRR&expectedVersion=${edited.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await flags()).toEqual({ issue: 'N', apr: 'Y', transfer: 'N' });
    expect(await stockBalance(TAG)).toBe(0);
    expect(
      await query(`SELECT 1 FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TRR'`, tenantId),
    ).toEqual([]);
    const audits = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"DELETE_USER" "user","AC_NAME" account,
              "FINE_TYPE" fine_type,"VCH_FINE_CR"::float8 fine,
              "VCH_DESC" description FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TRR'`,
      tenantId,
    );
    expect(audits).toEqual([
      {
        vtype: 'TRR',
        book: 'Approval Return',
        user: ADMIN,
        account: PARTY_NAME,
        fine_type: 'G',
        fine: 10,
        description: `ItCode / ${ITEM}   TagNo / ${TAG}`,
      },
    ]);
  });

  it('deletes an unconsumed issue with the desktop audit and restores BAR availability', async () => {
    const created = await createIssue();
    // TR_APR_ISU.cs:6648 selects IT_TYPE verbatim into DELETE_DATA.FINE_TYPE, including blank.
    await exec(
      `UPDATE "APR_DETL" SET "IT_TYPE"='' WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
      tenantId,
      created.voucherNo,
    );
    const refreshed = await admin('GET', `/tour/${created.voucherNo}?coBook=TUR`);
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    const deleted = await admin(
      'DELETE',
      `/tour/${created.voucherNo}?coBook=TUR&expectedVersion=${refreshed.json().version}`,
    );
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(await stockBalance(TAG)).toBe(1);
    const [bar] = await query<Array<{ APR_ISU: string }>>(
      `SELECT "APR_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      tenantId,
      TAG,
    );
    expect(bar?.APR_ISU).toBe('N');
    const audits = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE" vtype,"BOOK_NAME" book,"DELETE_USER" "user","AC_NAME" account,
              "FINE_TYPE" fine_type,"VCH_FINE_CR"::float8 fine,
              "VCH_DESC" description FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    expect(audits).toEqual([
      {
        vtype: 'TUR',
        book: 'Approval Issue',
        user: ADMIN,
        account: PARTY_NAME,
        fine_type: '',
        fine: 10,
        description: `ItCode / ${ITEM}   TagNo / ${TAG}`,
      },
    ]);
  });

  it('lets a return-only user load Approval Isu source lines without granting issue-form access', async () => {
    const issue = await createIssue();
    const lines = await request(
      returnOnlyCookie,
      'GET',
      `/tour/${issue.voucherNo}/lines?coBook=TUR`,
    );
    expect(lines.statusCode, lines.body).toBe(200);
    expect(lines.json()).toMatchObject([{ srNo: 1, tagNo: TAG, open: true }]);
    const issueView = await request(returnOnlyCookie, 'GET', `/tour/${issue.voucherNo}?coBook=TUR`);
    expect(issueView.statusCode, issueView.body).toBe(403);
  });

  it('offers open approvals in Sales Invoice, imports their lines and bills them atomically', async () => {
    // TR_SALE.cs:20565 Approval Help; :20008 open lines; :20290-20330 rate from the day's RATE_MAST by group;
    // :20411 APR_IDTL of SR_NO = OLD_SRNO; :16112-16114 closure; :16326-16330 reversal; Ac_Stock.cs:118-121.
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC")
       VALUES ($1,'01','APR','Approval items','SALES') ON CONFLICT DO NOTHING`,
      tenantId,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"='APR' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      tenantId,
      ITEM,
    );
    await exec(
      `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"='APR'`,
      tenantId,
    );
    // The rate view is today's (MsSysDate, MS_OPNCOMP.cs:1366-1386), not the back-dated voucher's day.
    const today = businessToday();
    expect(today).not.toBe(DAY);
    await exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,1,'APR',59999.99),($1,'01','01',$3::date,1,'APR',61234.55)`,
      tenantId,
      DAY,
      today,
    );
    const first = issueBody().lines[0]!;
    // Line 1 is rate type G without MRP, so it is priced from today: round(61,234.55 / 10, 2) = 6,123.46.
    // Line 2 keeps its MRP, so its rate stays blank (TR_SALE.cs:20300).
    const issue = await createIssue(
      issueBody({
        lines: [
          { ...first, rateType: 'G', mrp: 0 },
          { ...first, tagNo: TAG2, vchSrno: TAG_SRNO + 1, stones: [] },
        ],
      }),
    );
    const help = await admin('GET', '/sales/approval-help?coBook=SL');
    expect(help.statusCode, help.body).toBe(200);
    expect(help.json()).toEqual([
      {
        vchNo: issue.voucherNo,
        vchDate: DAY,
        partyName: PARTY_NAME,
        tagQty: 2,
        year: YEAR,
        book: ISSUE_BOOK,
      },
    ]);
    const imported = await admin(
      'GET',
      `/sales/approval-import?coBook=SL&aprYear=${YEAR}&aprBook=${ISSUE_BOOK}&aprNo=${issue.voucherNo}&vchDate=${DAY}`,
    );
    expect(imported.statusCode, imported.body).toBe(200);
    const body = imported.json();
    expect(body).toMatchObject({ found: true, acCode: PARTY, acName: PARTY_NAME });
    expect(body.lines).toHaveLength(2);
    expect(body.lines[0]).toMatchObject({
      itCode: ITEM,
      tagNo: TAG,
      vchSrno: TAG_SRNO,
      pcs: 1,
      grossWt: 10.5,
      netWt: 10,
      touch: 91.6,
      rate: 6123.46,
      rateType: 'G',
      isuNo: issue.voucherNo,
      isuYrcd: YEAR,
      isuDbcd: ISSUE_BOOK,
      isuSrno: 1,
    });
    expect(body.lines[0].stones).toHaveLength(1);
    expect(body.lines[0].stones[0]).toMatchObject({ IT_CODE: STONE, DM_CODE: 'RD' });
    expect(body.lines[1]).toMatchObject({ tagNo: TAG2, isuSrno: 2, stones: [] });
    expect(body.lines[1].rate).toBeUndefined();
    const missing = await admin(
      'GET',
      `/sales/approval-import?coBook=SL&aprYear=${YEAR}&aprBook=${ISSUE_BOOK}&aprNo=99999`,
    );
    expect(missing.json()).toMatchObject({ found: false, lines: [] });

    const before = await snapshotTenant(owner, tenantId, APPROVAL_SALE_TABLES);
    // A line override may not change the source identity; a refusal writes nothing.
    const refused = await admin('POST', `/tour/${issue.voucherNo}/bill`, {
      coBook: 'SL',
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
      lines: [{}, {}, {}],
    });
    expect(refused.statusCode, refused.body).toBe(400);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, APPROVAL_SALE_TABLES))).toEqual(
      {
        added: {},
        removed: {},
      },
    );
    const billed = await admin('POST', `/tour/${issue.voucherNo}/bill`, {
      coBook: 'SL',
      acCode: 'IGNORED',
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
      lines: [{}, { rate: 6000, tagNo: 'OTHER' }],
    });
    expect(billed.statusCode, billed.body).toBe(201);
    const sale = billed.json();
    const saleNo = String(sale.vchNo).padStart(5, '0');
    expect(
      await query(
        `SELECT "AC_CODE" ac,"ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book FROM "SL_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        tenantId,
        saleNo,
      ),
    ).toEqual([{ ac: PARTY, no: issue.voucherNo, yr: YEAR, book: ISSUE_BOOK }]);
    expect(
      await query(
        `SELECT "TAG_NO" tag,"ITM_RATE"::float8 rate,"ISU_SRNO"::int sr FROM "SL_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        tenantId,
        saleNo,
      ),
    ).toEqual([
      // As imported: ITM_RATE_ROF (0 here) rounds only a rate worked back from an amount (B341).
      { tag: TAG, rate: 6123.46, sr: 1 },
      { tag: TAG2, rate: 6000, sr: 2 },
    ]);
    const received = () =>
      query(
        `SELECT "ISU_REC" received FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'
          AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        tenantId,
        issue.voucherNo,
      );
    expect(await received()).toEqual([{ received: 'Y' }, { received: 'Y' }]);
    // Ac_Stock.cs:114, :120: the sale's OUT row and the approval stock-back IN row (SR_NO 5) per line.
    expect(
      await query(
        `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TR_TYPE" tr,"ITM_SIGN" sign,"TAG_NO" tag
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2
          ORDER BY "SR_NO","ISR_NO"`,
        tenantId,
        saleNo,
      ),
    ).toEqual([
      { sr: 3, isr: 1, tr: 'S', sign: '-', tag: TAG },
      { sr: 3, isr: 2, tr: 'S', sign: '-', tag: TAG2 },
      { sr: 5, isr: 1, tr: 'I', sign: '+', tag: TAG },
      { sr: 5, isr: 2, tr: 'I', sign: '+', tag: TAG2 },
    ]);
    // Opening +1, approval -1, approval back +1, sale -1: sold.
    expect(await stockBalance(TAG)).toBe(0);
    expect(await stockBalance(TAG2)).toBe(0);
    expect((await admin('GET', '/sales/approval-help?coBook=SL')).json()).toEqual([]);
    const again = await admin('POST', `/tour/${issue.voucherNo}/bill`, {
      coBook: 'SL',
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
    });
    expect(again.statusCode, again.body).toBe(400);
    expect(again.json().message).toMatch(/no open line/);

    const removed = await admin(
      'DELETE',
      `/sales/${saleNo}?coBook=SL&expectedVersion=${encodeURIComponent(sale.version)}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await received()).toEqual([{ received: 'N' }, { received: 'N' }]);
    expect(
      await query(
        `SELECT "APR_ISU" apr,"APP_TRFR" trfr FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tenantId,
        TAG,
      ),
    ).toEqual([{ apr: 'Y', trfr: 'N' }]);
    // Back on approval: opening +1, approval -1.
    expect(await stockBalance(TAG)).toBe(0);
    expect((await admin('GET', '/sales/approval-help?coBook=SL')).json()).toHaveLength(1);

    const wrongRights = await request(viewerCookie, 'POST', `/tour/${issue.voucherNo}/bill`, {
      coBook: 'SL',
      vchDate: DAY,
      taxRatePct: 0,
      interState: false,
    });
    expect(wrongRights.statusCode, wrongRights.body).toBe(403);
    expect(await received()).toEqual([{ received: 'N' }, { received: 'N' }]);
  });

  it('bills a loose approval of the whole stock under NEGATIVE_STK_SALE=N and keeps the stock-back row type A', async () => {
    // The approval's O/- row (Ac_Stock.cs:60-71) already took the 10 g; the sale's back-in row (:118-121) returns it
    // before its own OUT row, so the desktop never refuses the import (TR_SALE.cs:10377 checks only typed rows).
    // Ac_Stock.cs:119 writes that row's DATA_TYPE as the literal 'A' whatever the sale book's type.
    const setting = await query<Array<{ v: string | null }>>(
      `SELECT "NEGATIVE_STK_SALE" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    const bookTypes = await query<Array<{ t: string; v: string | null }>>(
      `SELECT 'detl' t,min("DATA_TYPE") v FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SL'
        UNION ALL SELECT 'data',min("DATA_TYPE") FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
      tenantId,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC")
       VALUES ($1,'01','APL','Loose approval items','SALES') ON CONFLICT DO NOTHING`,
      tenantId,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"='APL' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      tenantId,
      ITEM,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09009',1,1,$3::date,$4,'N',0,'P','+',1,1,10,10)`,
      tenantId,
      YEAR,
      DAY,
      ITEM,
    );
    const loose = async () =>
      Number(
        (
          await query<Array<{ bal: number }>>(
            `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='-' THEN -"ITM_NWT" ELSE "ITM_NWT" END),0)::float8 bal
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2 AND coalesce("TAG_NO",'N')='N'`,
            tenantId,
            ITEM,
          )
        )[0]!.bal,
      );
    const issue = await createIssue(
      issueBody({
        lines: [{ itCode: ITEM, pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, amount: 1000 }],
      }),
    );
    const before = await loose();
    await exec(
      `UPDATE "CO_SET_NEW" SET "NEGATIVE_STK_SALE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "DATA_TYPE"='B' WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
      tenantId,
    );
    await exec(
      `UPDATE "BOOK_DATA" SET "DATA_TYPE"='B' WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
      tenantId,
    );
    const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'SL' };
    const header = { scope, vchDate: DAY, taxRatePct: 0, interState: false, mainUser: ADMIN };
    try {
      // An ordinary sale of more loose metal than is left is still refused.
      await expect(
        createSale(runtime, { ...header, acCode: PARTY }, [
          { itCode: ITEM, pcs: 1, grossWt: before + 1, netWt: before + 1, touch: 91.6, rate: 1000 },
        ]),
      ).rejects.toThrow(/Negative Stock is Not Allow/);
      const bill = await approvalSaleBill(runtime, { ...header, acCode: '' }, issue.voucherNo, {
        lines: [{ rate: 1000 }],
      });
      const sold = await createSale(runtime, bill.input, bill.lines);
      const saleNo = String(sold.vchNo).padStart(5, '0');
      expect(
        await query(
          `SELECT "SR_NO"::int sr,"ITM_SIGN" sign,"DATA_TYPE" dt FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          tenantId,
          saleNo,
        ),
      ).toEqual([
        { sr: 3, sign: '-', dt: 'B' },
        { sr: 5, sign: '+', dt: 'A' },
      ]);
      expect(await loose()).toBeCloseTo(before, 6);
      await deleteSale(runtime, {
        scope,
        vchNo: saleNo,
        expectedVersion: String((sold as { version?: string }).version),
      });
    } finally {
      await exec(
        `UPDATE "CO_SET_NEW" SET "NEGATIVE_STK_SALE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        setting[0]?.v ?? null,
      );
      await exec(
        `UPDATE "BOOK_DETL" SET "DATA_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
        tenantId,
        bookTypes.find((b) => b.t === 'detl')?.v ?? null,
      );
      await exec(
        `UPDATE "BOOK_DATA" SET "DATA_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
        tenantId,
        bookTypes.find((b) => b.t === 'data')?.v ?? null,
      );
    }
  });

  it('enforces the separate menu rights, including print rights, on both resources', async () => {
    const issue = await createIssue();
    const view = await request(viewerCookie, 'GET', '/tour/00001?coBook=TUR');
    expect(view.statusCode, view.body).toBe(200);
    const print = await request(viewerCookie, 'GET', '/tour/00001/print?coBook=TUR&format=html');
    expect(print.statusCode, print.body).toBe(403);
    expect(print.json()).toMatchObject({ error: 'forbidden', action: 'print' });
    const update = await request(viewerCookie, 'PUT', '/tour/00001', {
      ...issueBody(),
      expectedVersion: issue.version,
    });
    expect(update.statusCode, update.body).toBe(403);
    const remove = await request(
      viewerCookie,
      'DELETE',
      `/tour/00001?coBook=TUR&expectedVersion=${issue.version}`,
    );
    expect(remove.statusCode, remove.body).toBe(403);
    expect(await stockBalance(TAG)).toBe(0);
  });
});
