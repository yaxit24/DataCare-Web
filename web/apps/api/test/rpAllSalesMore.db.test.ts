import { PrismaClient } from '@datacare/db';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { FakePdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-R2 through the real Fastify routes under forced RLS: the seven further Sales Report buttons (G53), the Sales and
 * Order Report PDF (G54) and the session data type (B10). Every expected figure is added up here from the rows this
 * file inserts, with the template's formula, never read back from the API.
 */

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'rpall-sales-more-db';
const PASSWORD = 'RpAll-More!2026';
const SECRET = 'rpall-sales-more-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = `${startYear}-04-01`;
const TO = `${startYear}-04-30`;
const DAY1 = `${startYear}-04-05`;
const DAY2 = `${startYear}-04-06`;
const OUTSIDE = `${startYear}-05-02`;

/**
 * June rows for the B10 runs: [book, vch, net, nwt, employee]. SB / PUR are type A, SBB / PUB type B and SBX / PUX
 * blank: the Crystal formula's exact `{BOOK_DATA.DATA_TYPE} = 'A'` lists a blank-type book only for All.
 */
const JUNE = `${startYear}-06-10`;
const JUNE_FROM = `${startYear}-06-01`;
const JUNE_TO = `${startYear}-06-30`;
const TYPED_SALES: [string, string, number, number, string][] = [
  ['SB', '00101', 60000, 10, 'E01'],
  ['SB', '00102', 30000, 5, 'E01'],
  ['SBB', '00001', 12000, 2, 'E02'],
  ['SBX', '00001', 5000, 1, 'E01'],
];
/** June orders [book, vch]: ORA type A, ORX type B, ORY blank. */
const TYPED_ORDERS: [string, string][] = [
  ['ORA', '00001'],
  ['ORX', '00002'],
  ['ORY', '00001'],
];
/** June Counter Sales stock rows [vch, MAIN_STOCK.DATA_TYPE, net]. */
const TYPED_STOCK: [string, string | null, number][] = [
  ['00201', 'A', 100],
  ['00202', 'B', 20],
  ['00203', '', 3],
  ['00204', null, 4],
];
const TYPED_PURCHASES: [string, string, number, number][] = [
  ['PUR', '00101', 50000, 8],
  ['PUB', '00001', 7000, 1],
  ['PUX', '00001', 3000, 1],
];
/** One wholesale / labour source row: [table, lc, book, vch, sr, date, party, item, nwt, fine, net, emp]. */
type Src = [
  string,
  string,
  string,
  string,
  number,
  string,
  string,
  string,
  number,
  number,
  number,
  string,
];
const SOURCES: Src[] = [
  ['RATE_CUT_ISU', '01', 'WS', '00001', 1, DAY1, 'P1', 'G22', 10, 9.16, 0, 'E01'],
  ['RATE_CUT_ISU', '01', 'WS', '00001', 2, DAY1, 'P1', 'G22', 5.5, 5.038, 0, 'E01'],
  ['RATE_CUT_ISU', '01', 'WS', '00002', 1, DAY2, 'P2', 'S1', 100, 92, 0, 'E02'],
  ['RATE_CUT_REC', '01', 'WS', '00001', 1, DAY1, 'P1', 'G22', 4, 3.664, 1200, 'E01'],
  // Sentinels: another location and a date outside the range (RP_ALL.cs:8924 stages MLc_code and the dates only).
  ['RATE_CUT_ISU', '02', 'WS', '00009', 1, DAY1, 'P1', 'G22', 77, 70, 0, 'E01'],
  ['RATE_CUT_ISU', '01', 'WS', '00010', 1, OUTSIDE, 'P1', 'G22', 66, 60, 0, 'E01'],
  ['LBR_ISU_DETL', '01', 'LB', '00001', 1, DAY1, 'P1', 'G22', 8, 7.328, 0, 'E01'],
  ['LBR_REC_DETL', '01', 'LB', '00001', 1, DAY2, 'P1', 'G22', 7.9, 7.236, 350, 'E01'],
];

(enabled ? describe : describe.skip)(
  'RP_ALL Sales Report further buttons, PDF and data type (WP-R2)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    const cookies: Record<string, string> = {};
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const wipe = async (tenant: string) => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
    };
    const cookieOf = (response: LightMyRequestResponse) => {
      const values = response.headers['set-cookie'];
      return (Array.isArray(values) ? values : [values ?? ''])
        .map((value) => value.split(';', 1)[0] ?? '')
        .filter(Boolean);
    };
    const login = async (name: string) => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': TENANT },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      return cookieOf(response).join('; ');
    };
    /** Ctrl+A/B/C of the desktop (MDI_FORM.cs:12720-12760): POST /auth/data-type swaps the access cookie. */
    const switchType = async (cookie: string, type: 'A' | 'B' | 'C') => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/data-type',
        headers: { cookie },
        payload: { type },
      });
      expect(response.statusCode, response.body).toBe(200);
      const fresh = cookieOf(response);
      const names = new Set(fresh.map((c) => c.split('=', 1)[0]));
      return [...cookie.split('; ').filter((c) => !names.has(c.split('=', 1)[0])), ...fresh].join(
        '; ',
      );
    };
    const get = (user: string, url: string) =>
      app.inject({ method: 'GET', url, headers: { cookie: cookies[user]! } });
    const report = async (query: string, user = 'printer') => {
      const response = await get(
        user,
        `/reports/sales-report?fromDate=${FROM}&toDate=${TO}&${query}`,
      );
      expect(response.statusCode, response.body).toBe(200);
      return response.json();
    };
    const round = (x: number, dp: number) => Number(x.toFixed(dp));

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe(TENANT);
      await seedCompany(runtime, TENANT, '01', { coName: 'RP ALL More', lcCode: '01' });
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_CITY","AC_AREA") VALUES
       ($1,'01','01','P1','Party One','SURAT','ADAJAN'),($1,'01','01','P2','Party Two','MUMBAI','FORT')`,
        TENANT,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","GR_CODE") VALUES
       ($1,'01','G22','Gold 22K','G','P1','GR1'),($1,'01','S1','Silver','S','P3','GR2')`,
        TENANT,
      );
      await exec(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E01','Ravi'),($1,'01','E02','Mina')`,
        TENANT,
      );
      await exec(
        `INSERT INTO "TABLE_MAST"(tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME") VALUES ($1,'01','01','C1','Counter One')`,
        TENANT,
      );
      await exec(
        `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK" IN ('WS','LB','SB','RCT','ORX')`,
        TENANT,
      );
      // WS is a type-B book, every other book blank (read as A): the B10 cases split on it.
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","DATA_TYPE","CUR_USE") VALUES
       ($1,'01','01','WS','Wh Sales','WH SALES','','B','Y'),($1,'01','02','WS','Wh Sales','WH SALES','','B','Y'),
       ($1,'01','01','LB','Labour','LABOUR','','A','Y'),($1,'01','01','SB','Sales','SALES','T','A','Y'),
       ($1,'01','01','RCT','Cash Receipt','CASH REC','','','Y'),($1,'01','01','ORX','Order','SALES ORDER','','B','Y')`,
        TENANT,
      );
      for (const [table, lc, book, vch, sr, date, ac, it, nwt, fine, net, emp] of SOURCES) {
        const labour = table.startsWith('LBR');
        await exec(
          `INSERT INTO "${table}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE",
           "ITM_REMARK","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_WEST_PRC","ITM_FINE","NET_AMT"${labour ? '' : ',"EMP_CODE"'})
         VALUES($1,'01',$2,$3,$4,$5,$6,$7::date,$8,$9,'',1,$10,$10,91.6,0,$11,$12${labour ? '' : ',$13'})`,
          TENANT,
          lc,
          YEAR,
          book,
          vch,
          sr,
          date,
          ac,
          it,
          nwt,
          fine,
          net,
          ...(labour ? [] : [emp]),
        );
      }
      // Counter Sales: two sale movements on counter C1 (one with a rate), one purchase sentinel (TR_TYPE P).
      for (const [vch, sign, tr, rate, amt, net, dataType] of [
        ['00001', '-', 'S', 6000, 57000, 61750, 'A'],
        ['00002', '-', 'S', 0, 900, 900, 'B'],
        ['00003', '+', 'P', 6000, 1, 1, 'A'],
      ] as const) {
        await exec(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","AC_CODE",
           "IT_CODE","TAG_NO","TBL_CODE","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","ITM_AMT","LBR_AMT","OTH_AMT","NET_AMT","DATA_TYPE")
         VALUES($1,'01','01',$2,'SB',$3,1,$4::date,'SL','P1','G22','T1','C1',$5,$6,1,10,9.5,$7,$8,0,0,$9,$10)`,
          TENANT,
          YEAR,
          vch,
          DAY1,
          tr,
          sign,
          rate,
          amt,
          net,
          dataType,
        );
      }
      // Sales Bill: two bills, one with a return line; the company's SALES/T print file set to SaleBillA4Gst.
      for (const [vch, tot, rtnTot] of [
        ['00001', 1030, 0],
        ['00002', 2060, 515],
      ] as const) {
        await exec(
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","NET_AMT","TOT_AMT","RTN_TOT_AMT","RTN_NET_AMT")
         VALUES($1,'01','01',$2,'SB',$3,$4::date,'P1','Party One',$5,$5,$6,$6)`,
          TENANT,
          YEAR,
          vch,
          DAY1,
          tot,
          rtnTot,
        );
      }
      await exec(
        `INSERT INTO "SL_DETL_RTN"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE") VALUES($1,'01','01',$2,'SB','00002',1,'G22')`,
        TENANT,
        YEAR,
      );
      await exec(`DELETE FROM "PRINT_MAST" WHERE tenant_id=$1`, TENANT);
      await exec(
        `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","BOOK_TYPE","PRINT_FILE","PRINT_SET_A") VALUES
       ($1,'01','SALES','T','SalesBillA4','N'),($1,'01','SALES','T','SaleBillA4Gst','Y')`,
        TENANT,
      );
      // Cash/Bank Bill: a two-line receipt in RCT. Wh Summ bills: one RATE_CUT_DATA voucher.
      for (const [sr, ac, amt] of [
        [1, 'P1', 500],
        [2, 'P2', 700],
      ] as const) {
        await exec(
          `INSERT INTO "CASH_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","AC_NAME","REC_AMT","INOUT_TYPE")
         VALUES($1,'01','01',$2,'RCT','00001',$3,$4::date,$5,$5,$6,'I')`,
          TENANT,
          YEAR,
          sr,
          DAY1,
          ac,
          amt,
        );
      }
      await exec(
        `INSERT INTO "RATE_CUT_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","DR_AMT")
       VALUES($1,'01','01',$2,'WS','00001',$3::date,'P1','Party One',4200)`,
        TENANT,
        YEAR,
        DAY1,
      );
      // Order Report: one order in a type-B book.
      await exec(
        `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","TOT_AMT","ADV_AMT")
       VALUES($1,'01','01',$2,'ORX','00001',$3::date,'P1','Party One',5000,1000)`,
        TENANT,
        YEAR,
        DAY1,
      );
      // B10 on real rows: in June, sales and purchases in A, B and blank-type books, orders in A, B and blank-type
      // books, and Counter Sales stock rows of each type.
      await exec(
        `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK" IN ('SBB','SBX','PUR','PUB','PUX','ORA','ORY')`,
        TENANT,
      );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE","CUR_USE") VALUES
         ($1,'01','01','SBB','Sales B','SALES','','B','Y'),($1,'01','01','SBX','Sales blank','SALES','',NULL,'Y'),
         ($1,'01','01','PUR','Purchase','PURCHASE','I','A','Y'),($1,'01','01','PUB','Purchase B','PURCHASE','I','B','Y'),
         ($1,'01','01','PUX','Purchase blank','PURCHASE','I','','Y'),($1,'01','01','ORA','Order A','SALES ORDER','','A','Y'),
         ($1,'01','01','ORY','Order blank','SALES ORDER','','','Y')`,
        TENANT,
      );
      for (const [book, vch, net, nwt, emp] of TYPED_SALES) {
        await exec(
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","EMP_CODE",
             "NET_AMT","TAX_AMT","TOT_AMT","CASH_AMT","BILL_OS")
           VALUES($1,'01','01',$2,$3,$4,$5::date,'P1','Party One',$6,$7,0,$7,$7,0)`,
          TENANT,
          YEAR,
          book,
          vch,
          JUNE,
          emp,
          net,
        );
        await exec(
          `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","AC_CODE","IT_CODE",
             "ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","LBR_AMT","OTH_AMT","ITM_AMT","TOT_AMT","NET_AMT","IT_TAX_AMT","IT_DISC_AMT","ORD_NO")
           VALUES($1,'01','01',$2,$3,$4,1,$5::date,'S','P1','G22',1,$6,$6,6000,0,0,$7,$7,$7,0,0,'O1')`,
          TENANT,
          YEAR,
          book,
          vch,
          JUNE,
          nwt,
          net,
        );
      }
      for (const [book, vch, net, nwt] of TYPED_PURCHASES) {
        await exec(
          `INSERT INTO "PR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","NET_AMT","TAX_AMT","TOT_AMT","CASH_AMT")
           VALUES($1,'01','01',$2,$3,$4,$5::date,'P1','Party One',$6,0,$6,0)`,
          TENANT,
          YEAR,
          book,
          vch,
          JUNE,
          net,
        );
        await exec(
          `INSERT INTO "PR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE",
             "ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","ITM_RATE","ITM_AMT","NET_AMT")
           VALUES($1,'01','01',$2,$3,$4,1,$5::date,'G22',1,$6,$6,$6,6000,$7,$7)`,
          TENANT,
          YEAR,
          book,
          vch,
          JUNE,
          nwt,
          net,
        );
      }
      for (const [book, vch] of TYPED_ORDERS)
        await exec(
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","TOT_AMT","ADV_AMT")
           VALUES($1,'01','01',$2,$3,$4,$5::date,'P1','Party One',1000,0)`,
          TENANT,
          YEAR,
          book,
          vch,
          JUNE,
        );
      for (const [vch, dataType, net] of TYPED_STOCK)
        await exec(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","AC_CODE",
             "IT_CODE","TAG_NO","TBL_CODE","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","ITM_AMT","LBR_AMT","OTH_AMT","NET_AMT","DATA_TYPE")
           VALUES($1,'01','01',$2,'SB',$3,1,$4::date,'SL','P1','G22','T9','C1','S','-',1,1,1,1,$5,0,0,$5,$6)`,
          TENANT,
          YEAR,
          vch,
          JUNE,
          net,
          dataType,
        );
      for (const [name, print] of [
        ['printer', 'Y'],
        ['viewer', 'N'],
      ] as const) {
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','N','N',$4,'N')`,
          TENANT,
          name,
          await hashPassword(PASSWORD),
          print,
        );
        for (const caption of ['Sales Report', 'Order Report', 'Purchase Rpt'])
          await exec(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES($1,'01','01',$2,'Report',$3,'Y','N','N',$4)`,
            TENANT,
            name,
            caption,
            print,
          );
        // A bill row prints through its voucher's own print route, under that form's Print right (the web keeps the
        // voucher prints' rights; desktop-adaptations.md): the printer may print sales bills and receipts.
        if (print === 'Y')
          for (const caption of ['Sales', 'Cash Received'])
            await exec(
              `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES($1,'01','01',$2,'Transaction',$3,'Y','N','N','Y')`,
              TENANT,
              name,
              caption,
            );
      }
      app = await buildApp({
        prisma: runtime,
        secret: SECRET,
        secureCookies: false,
        pdfRenderer: new FakePdfRenderer(),
      });
      cookies.printer = await login('printer');
      cookies.viewer = await login('viewer');
      cookies.typeA = await switchType(await login('printer'), 'A');
      cookies.typeB = await switchType(await login('printer'), 'B');
    });

    afterAll(async () => {
      if (app) await app.close();
      if (owner) {
        await wipe(TENANT);
        await owner.$disconnect();
      }
      if (runtime) await runtime.$disconnect();
    });

    it('Wh Sales: the session location and dates of RATE_CUT_ISU and RATE_CUT_REC, banded by the template', async () => {
      const body = await report('mode=wh-sales');
      expect(body.template).toBe('WhSalesIsuRec');
      // Four in-scope wholesale rows; the location-02 and May rows are never staged.
      expect(body.rows).toHaveLength(4);
      const issue = body.groups.find((g: any) => g.depth === 0 && g.label === 'Issue Item');
      expect(issue.totals.nwt).toBe(round(10 + 5.5 + 100, 3));
      expect(issue.totals.fine).toBe(round(9.16 + 5.038 + 92, 3));
      const received = body.groups.find((g: any) => g.depth === 0 && g.label === 'Received Item');
      expect(received.totals.netAmt).toBe(1200);
      const gold = body.groups.find((g: any) => g.depth === 2 && g.caption === 'Gold Total :');
      expect(gold.totals.nwt).toBe(15.5);
      // City SURAT keeps Party One's rows only (RP_ALL.cs:8950 {AC_MAST.AC_CITY}).
      const surat = await report('mode=wh-sales&city=SURAT');
      expect(surat.rows).toHaveLength(3);
    });

    it('Emp WhSales reads the issues only; Labour Work reads LBR_ISU_DETL and LBR_REC_DETL', async () => {
      const emp = await report('mode=emp-wh-sales');
      expect(emp.template).toBe('WhSalesEmp');
      const ravi = emp.groups.find((g: any) => g.depth === 1 && g.label === 'E01-Ravi');
      expect(ravi.totals.nwt).toBe(15.5);
      expect(emp.groups.some((g: any) => g.label === 'Received Item')).toBe(false);
      const labour = await report('mode=labour');
      expect(labour.template).toBe('LbrWorkRpt');
      expect(labour.rows).toHaveLength(2);
      expect(
        labour.groups.find((g: any) => g.depth === 0 && g.label === 'Received Item').totals.netAmt,
      ).toBe(350);
      // Labour rows stage a blank employee (RP_ALL.cs:12032 ''), so an employee filter leaves nothing.
      expect((await report('mode=labour&empCode=E01')).rows).toHaveLength(0);
    });

    it('Counter Sales: MAIN_STOCK sale rows by counter, @ItemAmt only with a rate, GRAND TOTAL', async () => {
      const body = await report('mode=counter');
      expect(body.template).toBe('CounterSale');
      expect(body.rows).toHaveLength(2);
      expect(body.groups.map((g: any) => g.label)).toEqual(['OUTWARD', 'Counter One']);
      expect(body.totals.itemAmt).toBe(57000);
      expect(body.totals.netAmt).toBe(61750 + 900);
    });

    /**
     * A sale line saved with no counter leaves MAIN_STOCK.TBL_CODE blank, as the desktop's save does; the desktop's Data
     * Refresh then writes '001' (MS_UPDATE.cs:2896, :3047), and Counter Sales lists the row under that counter. The web has
     * no Data Refresh (owner decision, 2 Jan 2027), so the report reads a blank counter as '001', as the Stock Report
     * already does (stockReport/sql.ts COUNTER).
     */
    it('Counter Sales lists a sale row with no counter under counter 001, as after the desktop refresh', async () => {
      const [main] = (await owner.$queryRawUnsafe(
        `SELECT "TABLE_NAME" AS name FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
          AND "TABLE_CODE"='001' ORDER BY row_id LIMIT 1`,
        TENANT,
      )) as Array<{ name: string }>;
      expect(main?.name).toBeTruthy();
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","AC_CODE",
         "IT_CODE","TAG_NO","TBL_CODE","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","ITM_AMT","LBR_AMT","OTH_AMT","NET_AMT","DATA_TYPE")
       VALUES($1,'01','01',$2,'SB','00009',1,$3::date,'SL','P1','G22','T9','','S','-',1,1,1,0,10,0,0,10,'A')`,
        TENANT,
        YEAR,
        DAY1,
      );
      try {
        const body = await report('mode=counter');
        expect(body.groups.map((g: any) => g.label)).toEqual(
          expect.arrayContaining(['Counter One', main!.name]),
        );
        expect(body.groups.map((g: any) => g.label)).not.toContain('');
      } finally {
        await exec(
          `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "VCH_NO"='00009' AND "CO_BOOK"='SB'`,
          TENANT,
        );
      }
    });

    it('Sales Bill: each bill with the PRINT_MAST file; Yes prints the credit notes of bills with returns', async () => {
      const sale = await report('mode=bill');
      expect(sale.template).toBe('SaleBillA4Gst');
      expect(sale.bills.map((b: any) => b.print)).toEqual([
        '/sales/00001/print?coBook=SB&file=SaleBillA4Gst&format=html&copy=D',
        '/sales/00002/print?coBook=SB&file=SaleBillA4Gst&format=html&copy=D',
      ]);
      const printed = await get('printer', `${sale.bills[0].print}`);
      expect(printed.statusCode, printed.body).toBe(200);
      const ret = await report('mode=bill&returns=yes');
      expect(ret.variant).toBe('return');
      expect(ret.bills.map((b: any) => b.print)).toEqual([
        '/sales-returns/00002/print?coBook=SB&format=html&copy=D',
      ]);
    });

    it('prints every bill of the list in one go (RP_ALL.cs:9049-9064, RSL-056)', async () => {
      const query = `fromDate=${FROM}&toDate=${TO}&mode=bill`;
      const all = await get('printer', `/reports/sales-report/bills.html?${query}`);
      expect(all.statusCode, all.body).toBe(200);
      expect(all.headers['content-type']).toContain('text/html');
      expect(all.body.match(/<div class="page">/g)).toHaveLength(2);
      expect(all.body.indexOf('00001')).toBeLessThan(all.body.lastIndexOf('00002'));
      expect(all.body).toContain('DUPLICATE FOR SUPPLIER');
      expect(all.body).not.toContain('ACCOUNT COPY');
      const cash = await get(
        'printer',
        `/reports/sales-report/bills.html?fromDate=${FROM}&toDate=${TO}&mode=cash-bank-bill&bookCode=RCT`,
      );
      expect(cash.statusCode, cash.body).toBe(200);
      expect(cash.body).toContain('DUPLICATE FOR SUPPLIER');
      // A report without bills has nothing to print.
      const none = await get(
        'printer',
        `/reports/sales-report/bills.html?fromDate=${FROM}&toDate=${TO}&mode=counter`,
      );
      expect(none.statusCode).toBe(404);
    });

    it('Cash/Bank Bill: refused without a book (desktop text), one print per CASH_DATA line with it', async () => {
      const refused = await get(
        'printer',
        `/reports/sales-report?fromDate=${FROM}&toDate=${TO}&mode=cash-bank-bill`,
      );
      expect(refused.statusCode).toBe(400);
      expect(refused.json()).toMatchObject({
        error: 'book-required',
        message: 'Please Select Book Code First And Try...',
      });
      const body = await report('mode=cash-bank-bill&bookCode=RCT');
      expect(body.template).toBe('CashBankBill');
      // A two-line receipt is one bill: one row with the summed amount and one print of the whole voucher.
      expect(body.rows.map((r: any) => r.cells.amount)).toEqual([1200]);
      expect(body.bills).toHaveLength(1);
      const printed = await get('printer', body.bills[0].print);
      expect(printed.statusCode, printed.body).toBe(200);
      expect(printed.body).toContain('DUPLICATE FOR SUPPLIER');
      // Both CASH_DATA lines are in that one document (financeVoucher.ts reads every line of the voucher).
      expect(printed.body).toContain('500.00');
      expect(printed.body).toContain('700.00');
    });

    it('Wh Summ: No prints the summary bands only; Yes lists the RATE_CUT_DATA bills (a B session)', async () => {
      const summary = await report('mode=wh-summ');
      expect(summary.template).toBe('WhSalesSumm');
      expect(summary.rows).toEqual([]);
      // WS is a type-B book: the A session sees no wholesale bill, the B session sees it.
      const a = await report('mode=wh-summ&billPrint=yes', 'typeA');
      expect(a.rows).toHaveLength(0);
      const b = await report('mode=wh-summ&billPrint=yes', 'typeB');
      expect(b.bills.map((x: any) => x.print)).toEqual([
        '/wholesale-sales/00001/print?coBook=WS&format=html&copy=S',
      ]);
    });

    it('B10: A/B sessions filter on BOOK_DATA.DATA_TYPE, Counter Sales on MAIN_STOCK.DATA_TYPE', async () => {
      expect((await report('mode=wh-sales', 'typeB')).rows).toHaveLength(4);
      expect((await report('mode=wh-sales', 'typeA')).rows).toHaveLength(0);
      expect((await report('mode=labour', 'typeA')).rows).toHaveLength(2);
      expect((await report('mode=labour', 'typeB')).rows).toHaveLength(0);
      expect((await report('mode=bill', 'typeA')).bills).toHaveLength(2);
      expect((await report('mode=bill', 'typeB')).bills).toHaveLength(0);
      expect((await report('mode=counter', 'typeA')).totals.netAmt).toBe(61750);
      expect((await report('mode=counter', 'typeB')).totals.netAmt).toBe(900);
      // A client cannot choose the type: an All session sending dataType=A still sees every book.
      expect((await report('mode=wh-sales&dataType=A')).rows).toHaveLength(4);
      const orderAt = (user: string) =>
        get(user, `/reports/order-report?fromDate=${FROM}&toDate=${TO}&mode=report`).then((r) =>
          r.json(),
        );
      expect((await orderAt('typeB')).voucherCount).toBe(1);
      expect((await orderAt('typeA')).voucherCount).toBe(0);
    });

    it('B10 on real rows: the six register buttons split A and B by the bill book (RP_ALL.cs:7653-7660)', async () => {
      const run = (mode: string, user: string) =>
        get(
          user,
          `/reports/sales-report?fromDate=${JUNE_FROM}&toDate=${JUNE_TO}&mode=${mode}`,
        ).then((r) => {
          expect(r.statusCode, r.body).toBe(200);
          return r.json();
        });
      const of = (type: 'A' | 'B' | 'All') =>
        TYPED_SALES.filter(([book]) => type === 'All' || book === (type === 'A' ? 'SB' : 'SBB'));
      const net = (rows: typeof TYPED_SALES) => rows.reduce((s, r) => s + r[2], 0);
      const nwt = (rows: typeof TYPED_SALES) =>
        Number(rows.reduce((s, r) => s + r[3], 0).toFixed(3));
      for (const [user, type] of [
        ['printer', 'All'],
        ['typeA', 'A'],
        ['typeB', 'B'],
      ] as const) {
        const rows = of(type);
        const report = await run('report', user);
        expect(report.voucherCount, `report ${type}`).toBe(rows.length);
        expect(report.totals.itmAmt).toBe(net(rows));
        expect(report.totals.nwt).toBe(nwt(rows));
        const register = await run('register', user);
        expect(register.voucherCount, `register ${type}`).toBe(rows.length);
        expect(register.totals.netAmt).toBe(net(rows));
        expect((await run('item', user)).totals.lineNetAmt, `item ${type}`).toBe(net(rows));
        expect((await run('group', user)).totals.itmTotAmt, `group ${type}`).toBe(net(rows));
        const employee = await run('employee', user);
        expect(employee.voucherCount, `employee ${type}`).toBe(rows.length);
        expect((await run('with-order', user)).totals.lineNetAmt, `with-order ${type}`).toBe(
          net(rows),
        );
      }
    });

    it('B10 on real rows: Purchase Rpt splits A and B by the voucher book (RP_ALL.cs:7978 btnPurcRpt)', async () => {
      const run = (mode: string, user: string) =>
        get(
          user,
          `/reports/purchase-report?fromDate=${JUNE_FROM}&toDate=${JUNE_TO}&mode=${mode}`,
        ).then((r) => {
          expect(r.statusCode, r.body).toBe(200);
          return r.json();
        });
      for (const [user, books] of [
        ['printer', ['PUR', 'PUB', 'PUX']],
        ['typeA', ['PUR']],
        ['typeB', ['PUB']],
      ] as const) {
        const rows = TYPED_PURCHASES.filter(([book]) =>
          (books as readonly string[]).includes(book),
        );
        for (const mode of ['report', 'register', 'item', 'group']) {
          const body = await run(mode, user);
          expect(body.selection.voucherCount, `${mode} ${user}`).toBe(rows.length);
          expect(body.selection.netAmt).toBe(rows.reduce((s, r) => s + r[2], 0));
        }
      }
    });
    it('B10 exact: a blank-type book or stock row is listed only for All (Order Report, Counter Sales)', async () => {
      const june = `fromDate=${JUNE_FROM}&toDate=${JUNE_TO}`;
      const orders = async (user: string) => {
        const r = await get(user, `/reports/order-report?${june}&mode=report`);
        expect(r.statusCode, r.body).toBe(200);
        return r.json().voucherCount;
      };
      // RP_ALL.cs:8405-8411: {BOOK_DATA.DATA_TYPE} = 'A' or 'B' exactly; ORY's blank type matches neither.
      expect(await orders('printer')).toBe(3);
      expect(await orders('typeA')).toBe(1);
      expect(await orders('typeB')).toBe(1);
      const counter = async (user: string) => {
        const r = await get(user, `/reports/sales-report?${june}&mode=counter`);
        expect(r.statusCode, r.body).toBe(200);
        return r.json().totals.netAmt;
      };
      // RP_ALL.cs:11706-11712: {MAIN_STOCK.DATA_TYPE} = 'A' or 'B' exactly; blank and NULL rows only for All.
      const all = TYPED_STOCK.reduce((s, r) => s + r[2], 0);
      expect(await counter('printer')).toBe(all);
      expect(await counter('typeA')).toBe(100);
      expect(await counter('typeB')).toBe(20);
    });

    it('G54: Sales and Order Report PDF behind the Print right', async () => {
      for (const path of ['sales-report', 'order-report']) {
        const url = `/reports/${path}/export.pdf?fromDate=${FROM}&toDate=${TO}&mode=report`;
        const ok = await get('printer', url);
        expect(ok.statusCode, ok.body).toBe(200);
        expect(ok.headers['content-type']).toBe('application/pdf');
        expect(ok.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
        const denied = await get('viewer', url);
        expect(denied.statusCode).toBe(403);
      }
      const bad = await get(
        'printer',
        `/reports/sales-report/export.pdf?fromDate=2026-13-01&toDate=${TO}`,
      );
      expect(bad.statusCode).toBe(400);
    });
  },
);
