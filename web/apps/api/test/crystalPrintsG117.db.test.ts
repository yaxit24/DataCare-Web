import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G117 / G120 over HTTP: the Ledger Report Print (AcSummLdr, AcLedger; RP_LEDR.cs:6097-6380) and the Stock Report InOut
 * print (ItemLedger; RP_STOCK.cs:5943-5973). Expected figures are worked by hand from the rows seeded below:
 *
 *   Ledger, account Y800 (AC_GR 'Y1' "YY DEBTORS"), counter Y801:
 *     2024-03-31 cr 100 (before From)         -> @AcOpAmt 100.00 (Cr: Credit Rs)
 *     2024-05-10 dr 40, IT_DESC 'CHAIN 22K'   -> balance 60.00 Cr
 *     2024-05-12 cr 0 / dr 0                  -> suppressed (CR_AMT + DR_AMT = 0)
 *     2024-06-15 cr 60                        -> balance 120.00 Cr
 *     Transaction Total: Dr 40.00, Cr 100 + 60 = 160.00; @BalDiff 120.00 (Debit Rs), Balance 120.00 Cr
 *   account Y802 (same group) dr 30 on 2024-04-20 -> summary Dr 30.00; Group Total Dr 30.00 Cr 120.00
 *
 *   Stock, item YRNG, From 2024-04-01 To 2024-06-30:
 *     before From: + gross 42 net 40, - gross 16 net 15  -> @ItOpCr 25.000, @ItOpIsuGwt 26.000
 *     2024-04-03 + gross 11 net 10                        -> Balance Gross 11.000, Balance Net 35.000
 *     2024-04-10 - gross 6 net 5                          -> Balance Gross 5.000, Balance Net 30.000
 *     2024-07-02 + (after To: not read)
 *     Closing: Isu 6 / 5, Rec 11 / 10, @ItemClosing (25 + 10) - (0 + 5) = 30.000
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'crystal-prints-g117';
const PASSWORD = 'Crystal-Prints!2026';
const SECRET = 'crystal-prints-g117-test-signing-secret-32-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = '2024-04-01';
const TO = '2024-06-30';

(enabled ? describe : describe.skip)(
  'Ledger and Stock InOut Crystal prints over HTTP (G117, G120)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    const cookies = new Map<string, string>();
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const get = (user: string, url: string) =>
      app.inject({ method: 'GET', url, headers: { cookie: cookies.get(user) ?? '' } });
    const wipe = async () => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const rowsOf = (html: string): string[][] =>
      [...html.matchAll(/<tr data-row="([a-z-]+)"[^>]*>(.*?)<\/tr>/gs)].map((m) => [
        m[1]!,
        ...[...m[2]!.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((c) => c[1]!),
      ]);
    let seq = 0;
    const leg = (ac: string, date: string, cr: number, dr: number, desc: string | null = null) => {
      seq += 1;
      return exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_DESC","ENTRY_TIME","DATA_TYPE")
       VALUES($1,'01','01',$2,'SL',$3,'SAL',$4::date,$5,'SALES',$6,'Y801',$7,$8,$9,$4::timestamp,'A')`,
        tenantId,
        YEAR,
        `0000${seq}`,
        date,
        `${tenantId}-K${seq}`,
        ac,
        cr,
        dr,
        desc,
      );
    };
    const stock = (sign: '+' | '-', date: string, vch: string, gwt: number, nwt: number) =>
      exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","DATA_TYPE")
       VALUES($1,'01','01',$2,'PU',$3,1,1,$4::date,'PURCHASE','Y801','YRNG',$5,1,$6,$7,$7,'A')`,
        tenantId,
        YEAR,
        vch,
        date,
        sign,
        gwt,
        nwt,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      await exec(
        `UPDATE "CO_MAST" SET "CO_NAME"='YY JEWELLERS',"CO_ADD1"='MAIN ROAD',"CO_ADD2"='NEAR TEMPLE',"CO_CITY"='SURAT' WHERE tenant_id=$1`,
        tenantId,
      );
      for (const [code, name] of [
        ['Y800', 'YY PARTY'],
        ['Y802', 'YY ANOTHER'],
        ['Y801', 'YY COUNTER'],
      ])
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_TYPE","AC_MAIN_GR") VALUES($1,'01','01',$2,$3,'Y1','A','1')`,
          tenantId,
          code,
          name,
        );
      await exec(
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME") VALUES($1,'01','Y1','YY DEBTORS')`,
        tenantId,
      );
      await leg('Y800', '2024-03-31', 100, 0);
      await leg('Y800', '2024-05-10', 0, 40, 'CHAIN 22K');
      await leg('Y800', '2024-05-12', 0, 0);
      await leg('Y800', '2024-06-15', 60, 0);
      await leg('Y802', '2024-04-20', 0, 30);
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES($1,'01','YRNG','YY GOLD RING','G')`,
        tenantId,
      );
      await stock('+', '2024-03-05', 'V1', 42, 40);
      await stock('-', '2024-03-20', 'V2', 16, 15);
      await stock('-', '2024-04-10', 'V4', 6, 5);
      await stock('+', '2024-04-03', 'V3', 11, 10);
      await stock('+', '2024-07-02', 'V5', 99, 99);
      const hash = await hashPassword(PASSWORD);
      for (const [user, print] of [
        ['g117print', 'Y'],
        ['g117view', 'N'],
      ] as const) {
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','N','N',$4,'N')`,
          tenantId,
          user,
          hash,
          print,
        );
        for (const menu of ['Ledger Report', 'Stock Report'])
          await exec(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES($1,'01','01',$2,'Report',$3,'Y','N','N',$4)`,
            tenantId,
            user,
            menu,
            print,
          );
      }
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      for (const user of ['g117print', 'g117view']) {
        const response = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenantId },
          payload: {
            coCode: '01',
            lcCode: '01',
            coYear: YEAR,
            loginName: user,
            password: PASSWORD,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        const value = response.headers['set-cookie'];
        cookies.set(
          user,
          (Array.isArray(value) ? value : [value ?? '']).map((p) => p.split(';', 1)[0]).join('; '),
        );
      }
    }, 120_000);

    afterAll(async () => {
      if (app) await app.close();
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    const drill = `acCode=Y800&fromDate=${FROM}&toDate=${TO}`;

    it('AcLedger: opening, lines without the zero record, Transaction Total and Closing Balance', async () => {
      const data = await get('g117print', `/reports/account-ledger/ac-ledger?${drill}`);
      expect(data.statusCode, data.body).toBe(200);
      const body = data.json();
      expect(body.report).toBe('AcLedger');
      expect(body.title).toBe('Ledr Report As On 30/06/2024');
      expect(body.openingNet).toBe(100);
      expect(body.records).toHaveLength(3);
      const html = (
        await get('g117print', `/reports/account-ledger/ac-ledger/export.pdf?${drill}&format=html`)
      ).body;
      expect(html).toContain('data-template="AcLedger"');
      expect(html).toContain('>YY JEWELLERS<');
      // @CoAdd1 = CO_ADD1 + ' ' + CO_ADD2 + ' ' + CO_CITY
      expect(html).toContain('>MAIN ROAD NEAR TEMPLE SURAT<');
      const rows = rowsOf(html);
      expect(rows.find((r) => r[0] === 'account')!.slice(1)).toEqual(['YY PARTY']);
      expect(rows.find((r) => r[0] === 'opening')!.slice(1, 4)).toEqual([
        'Opening Balance :',
        '',
        '100.00',
      ]);
      expect(
        rows.filter((r) => r[0] === 'line').map((r) => [r[3], r[4], r[5], r[6], r[7], r[8]]),
      ).toEqual([
        ['10/05/2024', 'YY COUNTER', '40.00', '', '60.00', 'Cr'],
        ['15/06/2024', 'YY COUNTER', '', '60.00', '120.00', 'Cr'],
      ]);
      expect(rows.find((r) => r[0] === 'desc')!.slice(-1)).toEqual(['CHAIN 22K']);
      expect(rows.find((r) => r[0] === 'transaction-total')!.slice(1, 4)).toEqual([
        'Transaction Total :',
        '40.00',
        '160.00',
      ]);
      expect(rows.find((r) => r[0] === 'closing')!.slice(1)).toEqual([
        'Closing Balance :',
        '120.00',
        '',
        '120.00',
        'Cr',
      ]);
      // The screen's Print of a drill-down (export.pdf with the detail query) is the same page
      const same = await get(
        'g117print',
        `/reports/account-ledger/export.pdf?view=detail&${drill}&format=html`,
      );
      expect(same.statusCode, same.body).toBe(200);
      expect(rowsOf(same.body)).toEqual(rows);
      const xlsx = await get('g117print', `/reports/account-ledger/ac-ledger/export.xlsx?${drill}`);
      expect(xlsx.statusCode).toBe(200);
      expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    });

    it('AcSummLdr: the summary grid grouped by AC_GR with Group Total and Grand Total', async () => {
      const q = `view=summary&fromDate=${FROM}&toDate=${TO}`;
      const html = (
        await get('g117print', `/reports/account-ledger/ac-summ-ldr/export.pdf?${q}&format=html`)
      ).body;
      expect(html).toContain('data-template="AcSummLdr"');
      expect(html).toContain('Ledr Report As On 30/06/2024');
      const rows = rowsOf(html);
      expect(rows.map((r) => r[0])).toEqual([
        'group',
        'account',
        'account',
        'group-total',
        'grand-total',
      ]);
      expect(rows[0]!.slice(1)).toEqual(['Y1 YY DEBTORS']);
      // accounts by name: YY ANOTHER (Dr 30), YY PARTY (Cr 120); the counter account has no balance
      expect(rows[1]!.slice(1, 4)).toEqual(['YY ANOTHER', '30.00', '0.00']);
      expect(rows[2]!.slice(1, 4)).toEqual(['YY PARTY', '0.00', '120.00']);
      expect(rows[3]!.slice(1, 4)).toEqual(['Group Total :', '30.00', '120.00']);
      expect(rows[4]!.slice(1, 4)).toEqual(['Grand Total :', '30.00', '120.00']);
      // The screen's summary Print is the same page
      expect(
        rowsOf(
          (await get('g117print', `/reports/account-ledger/export.pdf?${q}&format=html`)).body,
        ),
      ).toEqual(rows);
      const data = (await get('g117print', `/reports/account-ledger/ac-summ-ldr?${q}`)).json();
      expect(data.total).toMatchObject({ drAmt: 30, crAmt: 120 });
    });

    it('Print and Excel after a search hold only the accounts found (RP_LEDR.cs:5711, :5808, :6129-6163)', async () => {
      const print = async (search: string) =>
        rowsOf(
          (
            await get(
              'g117print',
              `/reports/account-ledger/ac-summ-ldr/export.pdf?view=summary&toDate=${TO}&${search}&format=html`,
            )
          ).body,
        );
      // Search: the name starts with the text. YY PARTY alone, Cr 100 - 40 + 60 = 120; the totals are of the printed rows.
      const byName = await print('search=yy%20p');
      expect(byName.filter((r) => r[0] === 'account').map((r) => r[1])).toEqual(['YY PARTY']);
      expect(byName.at(-1)!.slice(1, 4)).toEqual(['Grand Total :', '0.00', '120.00']);
      expect((await print('search=PARTY')).some((r) => r[0] === 'account')).toBe(false);
      // Ac Or Mobile: anywhere in the name.
      const any = await print('search=other&searchIn=any');
      expect(any.filter((r) => r[0] === 'account').map((r) => r[1])).toEqual(['YY ANOTHER']);
      expect(any.at(-1)!.slice(1, 4)).toEqual(['Grand Total :', '30.00', '0.00']);
      const csv = (
        await get('g117print', '/reports/account-ledger/export.csv?view=summary&search=YY%20A')
      ).body;
      expect(csv).toContain('YY ANOTHER');
      expect(csv).not.toContain('YY PARTY');
    });

    it('Main: the accounts of one Main Account up to To, and the refusal without a code (RP_LEDR.cs:11648-11718)', async () => {
      const main = (acCode: string, more = '', user = 'g117view') =>
        get(
          user,
          `/reports/account-ledger/main-ac-summ/export.pdf?acCode=${acCode}&toDate=2024-05-31${more}&format=html`,
        );
      const refused = await main('Y800');
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toBe('Thair is no Main Account code Set...');
      await exec(
        `UPDATE "AC_MAST" SET "MAIN_AC_CODE"='Y800',"AC_CITY"=CASE "AC_CODE" WHEN 'Y800' THEN 'SURAT' ELSE 'RAJKOT' END
          WHERE tenant_id=$1 AND "AC_CODE" IN ('Y800','Y802')`,
        tenantId,
      );
      try {
        const page = await main('Y802');
        expect(page.statusCode, page.body).toBe(200);
        expect(page.body).toContain('MAIN ACCOUNT WISE SUMMERY AS ON  31/05/2024');
        // Up to 31/05: YY PARTY Cr 100 - 40 = 60 (the 60 of 15/06 is later), YY ANOTHER Dr 30.
        expect(rowsOf(page.body).map((r) => r.slice(0, 4))).toEqual([
          ['account', 'YY ANOTHER', '30.00', '0.00'],
          ['account', 'YY PARTY', '0.00', '60.00'],
          ['grand-total', 'Grand Total :', '30.00', '60.00'],
        ]);
        const surat = rowsOf((await main('Y802', '&city=SURAT')).body);
        expect(surat.map((r) => r[1])).toEqual(['YY PARTY', 'Grand Total :']);
      } finally {
        await exec(
          `UPDATE "AC_MAST" SET "MAIN_AC_CODE"=NULL,"AC_CITY"=NULL WHERE tenant_id=$1`,
          tenantId,
        );
      }
    });

    it('both Ledger layouts need the print right (RP_LEDR.cs:6101)', async () => {
      for (const path of [
        `/reports/account-ledger/ac-ledger/export.pdf?${drill}&format=html`,
        `/reports/account-ledger/ac-ledger/export.xlsx?${drill}`,
        `/reports/account-ledger/ac-summ-ldr/export.pdf?view=summary&format=html`,
        `/reports/account-ledger/ac-summ-ldr/export.xlsx?view=summary`,
      ]) {
        expect((await get('g117view', path)).statusCode, path).toBe(403);
        expect((await get('g117print', path)).statusCode, path).toBe(200);
      }
    });

    it('ItemLedger: opening split, running Gross and Net balances, Closing Balance (no Print right needed)', async () => {
      const q = `items=YRNG&fromDate=${FROM}&toDate=${TO}`;
      const data = (await get('g117view', `/reports/stock-report/item-ledger?${q}`)).json();
      expect(data.items[0]).toMatchObject({
        openingRecNetWt: 40,
        openingIsuNetWt: 15,
        openingRecGrossWt: 42,
        openingIsuGrossWt: 16,
      });
      const res = await get('g117view', `/reports/stock-report/item-ledger.pdf?${q}&format=html`);
      expect(res.statusCode, res.body).toBe(200);
      const html = res.body;
      expect(html).toContain('data-template="ItemLedger"');
      expect(html).toContain('Stock Ledger Report From 01/04/2024 To 30/06/2024');
      expect(html).toContain('>MAIN ROAD NEAR TEMPLE SURAT<');
      const rows = rowsOf(html);
      expect(rows.map((r) => r[0])).toEqual(['item', 'opening', 'line', 'line', 'closing']);
      expect(rows[0]!.slice(1)).toEqual(['YY GOLD RING']);
      expect(rows[1]!.slice(1, 4)).toEqual(['Opening Balance :', '26.000', '25.000']);
      expect(rows[2]!.slice(3)).toEqual([
        '03/04/2024',
        'YY COUNTER',
        '',
        '',
        '11.000',
        '10.000',
        '11.000',
        '35.000',
      ]);
      expect(rows[3]!.slice(3)).toEqual([
        '10/04/2024',
        'YY COUNTER',
        '6.000',
        '5.000',
        '',
        '',
        '5.000',
        '30.000',
      ]);
      expect(rows[4]!.slice(1)).toEqual([
        'Closing Balance :',
        '6.000',
        '5.000',
        '11.000',
        '10.000',
        '',
        '30.000',
      ]);
      const xlsx = await get('g117view', `/reports/stock-report/item-ledger.xlsx?${q}`);
      expect(xlsx.statusCode).toBe(200);
      expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    });
  },
);
