import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { ledgerInOut } from '../src/modules/reports/ledgerInOut.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { halfRowsOf, printField, printRowsOf } from './printRows.js';

/**
 * WP-R1I Ledger Report In Out / Ac Sale / Ac Purc prints over HTTP (RP_LEDR.cs BtnJmaUdhar_Click :9068-9276,
 * BtnPurcRpt_Click :10481-10613). Expected figures are worked by hand from the seeded vouchers:
 *   account Z700, counter accounts Z701 (group 09) and Z702 (group 25, cash: left out of In Out, :9126)
 *   AC_DATA  2024-03-31 cr 100 (opening) | 05-10 dr 40 vs Z701 | 05-12 cr 60 vs Z702 | 06-15 cr 25 vs Z701
 *   opening 100.00; closing 100 - 40 + 60 + 25 = 145.00
 *   MAIN_STOCK '+' 05-20 gwt 10 nwt 9.5 net 500 | '-' 06-01 gwt 4 nwt 4 net 300 | '-' 2024-03-01 (outside the dates)
 *   plus '-' 06-02 book 018 gwt 7 net 777 and '+' 06-03 book 019 gwt 8 net 888 (skipped by the wholesale prints only)
 *   arm 3: group 12 account Z703 debit 15 with LD Z700 -> printed as a credit; arm 6: its credit 11 -> printed as a debit
 *   In Out rows: dr 40, cr 25, arm 3 cr 15, arm 6 dr 11, stock + 500 and 888, stock - 300 and 777
 *   In half 25+15+500+888=1428 (gwt 18, nwt 17.5), Out half 40+11+300+777=1128 (gwt 11)
 */
const tenantId = 'ledger-in-out-db';
const PASSWORD = 'Ledger-In-Out!2026';
const SECRET = 'ledger-in-out-test-signing-secret-over-32-chars';
const LOGIN = 'inout-reader';
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const NEXT = `${startYear + 1}-${startYear + 2}`;
const FROM = '2024-04-01';
const TO = '2024-06-30';

(enabled ? describe : describe.skip)('RP_LEDR In Out / Ac Purc over HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const wipeTenant = async (tid: string) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const account = (code: string, name: string, group: string) =>
    exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_TYPE") VALUES($1,'01','01',$2,$3,$4,'A')`,
      tenantId,
      code,
      name,
      group,
    );
  let seq = 0;
  const leg = (
    ac: string,
    ld: string,
    date: string,
    cr: number,
    dr: number,
    o: { book?: string; lc?: string; dataType?: string } = {},
  ) => {
    seq += 1;
    return exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","ENTRY_TIME","DATA_TYPE")
       VALUES($1,'01',$11,$2,$3,$4,'SAL',$5::date,$6,'SALES',$7,$8,$9,$10,$5::timestamp,$12)`,
      tenantId,
      YEAR,
      o.book ?? 'SL',
      `0000${seq}`,
      date,
      `${tenantId}-K${seq}`,
      ac,
      ld,
      cr,
      dr,
      o.lc ?? '01',
      o.dataType ?? 'A',
    );
  };
  const stock = (
    sign: '+' | '-',
    date: string,
    book: string,
    vch: string,
    gwt: number,
    nwt: number,
    net: number,
  ) =>
    exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","NET_AMT","DATA_TYPE")
       VALUES($1,'01','01',$2,$3,$4,1,1,$5::date,'SALES','Z700','GRNG',$6,1,$7,$8,$8,$9,'A')`,
      tenantId,
      YEAR,
      book,
      vch,
      date,
      sign,
      gwt,
      nwt,
      net,
    );

  const purchase = async (
    book: string,
    vch: string,
    date: string,
    net: number,
    lbr: number,
    oth: number,
    party = 'Z700',
  ) => {
    await exec(
      `INSERT INTO "PR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","NET_AMT","TOT_AMT") VALUES($1,'01','01',$2,$3,$4,$5::date,$7,$6,$6)`,
      tenantId,
      YEAR,
      book,
      vch,
      date,
      net,
      party,
    );
    await exec(
      `INSERT INTO "PR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","LBR_AMT","OTH_AMT","NET_AMT") VALUES($1,'01','01',$2,$3,$4,1,$5::date,'PUR','GRNG',2,10,9,8,$6,$7,$8)`,
      tenantId,
      YEAR,
      book,
      vch,
      date,
      lbr,
      oth,
      net,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant(tenantId);
    await seedCompany(runtime, tenantId, '01');
    await account('Z700', 'ZZ PARTY', '04');
    await account('Z701', 'ZZ COUNTER', '09');
    await account('Z702', 'ZZ CASH', '25');
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES($1,'01','GRNG','GOLD RING','G')`,
      tenantId,
    );
    await leg('Z700', 'Z701', '2024-03-31', 100, 0);
    await leg('Z700', 'Z701', '2024-05-10', 0, 40);
    await leg('Z700', 'Z702', '2024-05-12', 60, 0);
    await leg('Z700', 'Z701', '2024-06-15', 25, 0);
    // Arms 3 and 6: the party is the LD_CODE side of a group 12 account's legs (:9130, :9136)
    await account('Z703', 'ZZ GROUP TWELVE', '12');
    await leg('Z703', 'Z700', '2024-06-10', 0, 15);
    await leg('Z703', 'Z700', '2024-06-11', 11, 0);
    // Filters: Z710 has an A leg, a B leg and a leg of another location
    await account('Z710', 'ZZ FILTER', '04');
    await leg('Z710', 'Z701', '2024-06-10', 10, 0);
    await leg('Z710', 'Z701', '2024-06-11', 20, 0, { dataType: 'B' });
    await leg('Z710', 'Z701', '2024-06-12', 5, 0, { lc: '02' });
    await stock('+', '2024-05-20', 'PU', '00101', 10, 9.5, 500);
    await stock('-', '2024-06-01', 'SL', '00102', 4, 4, 300);
    await stock('-', '2024-03-01', 'SL', '00103', 99, 99, 9999);
    // Wholesale arms: the 018 book is skipped by Ac Sale, 019 by Ac Purc (:9087, :10497)
    await stock('-', '2024-06-02', '018', '00104', 7, 7, 777);
    await stock('+', '2024-06-03', '019', '00105', 8, 8, 888);
    // Retail Ac Purc: one In book voucher (net 200, lbr 5, oth 3) and one Out book voucher (net 50)
    for (const [book, name, inout] of [
      ['991', 'ZZ PURCHASE', 'I'],
      ['992', 'ZZ PURC RETURN', 'O'],
    ]) {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE") VALUES($1,'01','01',$2,$3::text,$3::text,$4,'A')`,
        tenantId,
        book,
        name,
        inout,
      );
    }
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE") VALUES($1,'01','01','993','ZZ BLANK FLAG','ZZ BLANK FLAG','','A')`,
      tenantId,
    );
    await purchase('991', '00201', '2024-05-05', 200, 5, 3);
    await purchase('992', '00202', '2024-05-06', 50, 1, 1);
    // a book whose In/Out flag is blank counts as 0 in every signed sum (rpt_xml/AcPurcRpt.xml @NetAmt)
    await purchase('993', '00203', '2024-05-07', 30, 2, 2);
    // another party, printed only when the account box is blank
    await account('Z711', 'ZZ OTHER PARTY', '04');
    await purchase('991', '00204', '2024-05-08', 40, 0, 0, 'Z711');
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','N','N','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Report','Ledger Report','Y','N','N','Y')`,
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
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipeTenant(tenantId);
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const q = `acCode=Z700&fromDate=${FROM}&toDate=${TO}`;
  const setWork = (w: string) =>
    exec(`UPDATE "CO_MAST" SET "WORK_TYPE"=$2 WHERE tenant_id=$1`, tenantId, w);

  it('In Out (retail, LedrInOut): the six sources, cash counter accounts left out, balances at 0.00', async () => {
    await setWork('R');
    const res = await get(`/reports/account-ledger/in-out?${q}`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.report).toBe('LedrInOut');
    // RP_LEDR.cs:9226 {{Party Wise Sales Purchase Report As On }}
    expect(b.title).toBe('Party Wise Sales Purchase Report As On 30/06/2024');
    expect(b.opening.amount).toBe(100);
    expect(b.closing.amount).toBe(145);
    expect(b.parameters).toContain('OpAmtBal = 100.00');
    expect(b.parameters).toContain('ClAmtBal = 145.00');
    // the 018 and 019 books are only skipped by the wholesale prints: retail In Out keeps all six
    expect(b.rows).toHaveLength(8);
    expect(b.rows.map((r: any) => r.vchNo)).not.toContain('00103');
    expect(b.rows.every((r: any) => r.ldCode !== 'Z702')).toBe(true);
    expect(b.halves.in).toMatchObject({ grossWt: 18, netWt: 17.5, amount: 1428 });
    expect(b.halves.out).toMatchObject({ grossWt: 11, netWt: 11, amount: 1128 });
  });

  it('B421: one day stands in one order, whatever order the rows were written in', async () => {
    await setWork('R');
    const DAY = '2024-08-01';
    const ledgerLeg = (book: string, line: number, cr: number) =>
      exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","ENTRY_TIME","DATA_TYPE")
         VALUES($1,'01','01',$2,$3,'00900','SAL',$4::date,$5,'SALES','Z700','Z701',$6,0,$4::timestamp,'A')`,
        tenantId,
        YEAR,
        book,
        DAY,
        `${tenantId}-${book}-${line}`,
        cr,
      );
    const entries = [
      () => stock('-', DAY, 'TUR', '00900', 1, 1, 101),
      () => stock('-', DAY, 'WHS', '00900', 2, 2, 102),
      () => ledgerLeg('TUR', 2, 1),
      () => ledgerLeg('TUR', 12, 2),
      () => ledgerLeg('WHS', 2, 3),
    ];
    const printed = async (order: Array<() => Promise<unknown>>) => {
      for (const write of order) await write();
      try {
        const url = `/reports/account-ledger/in-out?acCode=Z700&fromDate=${DAY}&toDate=${DAY}`;
        return (await get(url)).json().rows.map((r: any) => [r.coBook, r.crAmt || r.netAmt]);
      } finally {
        for (const table of ['AC_DATA', 'MAIN_STOCK'])
          await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "VCH_NO"='00900'`, tenantId);
      }
    };
    const expected = [
      ...[
        ['TUR', 101],
        ['WHS', 102],
      ],
      ...[
        ['TUR', 1],
        ['TUR', 2],
        ['WHS', 3],
      ],
    ];
    expect(await printed(entries)).toEqual(expected);
    expect(await printed([...entries].reverse())).toEqual(expected);
  });

  it("In Out (wholesale, AcSaleWhRpt): the account's sale stock outside book 018", async () => {
    await setWork('W');
    const res = await get(`/reports/account-ledger/in-out?${q}`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.report).toBe('AcSaleWhRpt');
    expect(b.title).toBe('Party Sales Report From 01/04/2024 To 30/06/2024');
    expect(b.rows.map((r: any) => r.vchNo)).toEqual(['00102']);
    expect(b.totals).toMatchObject({ grossWt: 4, netWt: 4, amount: 300 });
  });

  it('Ac Purc (wholesale, AcPurcWhRpt): sign + stock outside book 019', async () => {
    await setWork('W');
    const b = (await get(`/reports/account-ledger/ac-purc?${q}`)).json();
    expect(b.report).toBe('AcPurcWhRpt');
    expect(b.rows.map((r: any) => r.vchNo)).toEqual(['00101']);
    expect(b.totals).toMatchObject({ grossWt: 10, amount: 500 });
  });

  it('wholesale: the approvals of a company made on the web (TUR and TRR) are left out too (B330)', async () => {
    await setWork('W');
    const rename = (from: string, to: string) =>
      exec(
        `UPDATE "MAIN_STOCK" SET "CO_BOOK"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        from,
        to,
      );
    await rename('018', 'TUR');
    await rename('019', 'TRR');
    try {
      const numbers = async (kind: string) =>
        (await get(`/reports/account-ledger/${kind}?${q}`)).json().rows.map((r: any) => r.vchNo);
      expect(await numbers('in-out')).toEqual(['00102']);
      expect(await numbers('ac-purc')).toEqual(['00101']);
    } finally {
      await rename('TUR', '018');
      await rename('TRR', '019');
    }
  });

  it('Ac Purc (retail, AcPurcRpt): an Out book subtracts, Lbr/Oth added', async () => {
    await setWork('R');
    const b = (await get(`/reports/account-ledger/ac-purc?${q}`)).json();
    expect(b.report).toBe('AcPurcRpt');
    // the blank-flag voucher (00203, net 30) is listed but counts 0 in every signed sum
    expect(b.rows).toHaveLength(3);
    // pcs 2-2, gr 10-10, net 9-9, fine 8-8, lbr/oth (5+3)-(1+1)=6, amount 200-50=150
    expect(b.totals).toMatchObject({
      pcs: 0,
      grossWt: 0,
      netWt: 0,
      fine: 0,
      other: 6,
      amount: 150,
    });
    expect(b.title).toBe('Party Purchase Report From 01/04/2024 To 30/06/2024');
  });

  it('typed dates that reach into a later year bring no row of that year (WP-FX15)', async () => {
    // On the desktop that year is another database (MS_YEAR.cs:1403-1406).
    const prints = async () => {
      const out: Record<string, unknown> = {};
      for (const [work, name] of [
        ...[
          ['R', 'in-out'],
          ['R', 'ac-purc'],
          ['W', 'in-out'],
          ['W', 'ac-purc'],
        ],
        ...[
          ['R', 'jama-udhar'],
          ['R', 'gold-fine'],
        ],
      ]) {
        await setWork(work!);
        const url = `/reports/account-ledger/${name}?acCode=Z700&fromDate=${FROM}&toDate=2025-06-30`;
        const res = await get(url);
        expect(res.statusCode, `${name}: ${res.body}`).toBe(200);
        out[`${work} ${name}`] = res.json();
      }
      return out;
    };
    const before = await prints();
    await leg('Z700', 'Z701', '2025-05-10', 0, 777);
    await stock('+', '2025-05-11', 'PU', '00901', 77, 77, 777);
    await stock('-', '2025-05-12', 'SL', '00902', 78, 78, 778);
    await purchase('991', '00903', '2025-05-13', 777, 0, 0);
    for (const table of ['AC_DATA', 'MAIN_STOCK', 'PR_DATA', 'PR_DETL'])
      await exec(
        `UPDATE "${table}" SET "CO_YEAR"=$2 WHERE tenant_id=$1 AND "VCH_DATE">='2025-04-01'`,
        tenantId,
        NEXT,
      );
    const after = await prints();
    for (const table of ['AC_DATA', 'MAIN_STOCK', 'PR_DATA', 'PR_DETL'])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_YEAR"=$2`, tenantId, NEXT);
    await setWork('R');
    expect(after).toEqual(before);
  });

  it('exports: PDF and Excel answer for both prints', async () => {
    for (const p of ['in-out', 'ac-purc']) {
      for (const ext of ['pdf', 'xlsx']) {
        const res = await get(`/reports/account-ledger/${p}/export.${ext}?${q}`);
        expect(res.statusCode, `${p} ${ext}: ${res.body.slice(0, 200)}`).toBe(200);
      }
    }
  });

  it('refuses an unknown account and a missing account code for In Out', async () => {
    expect(
      (await get(`/reports/account-ledger/in-out?acCode=NOPE&fromDate=${FROM}&toDate=${TO}`))
        .statusCode,
    ).toBe(404);
    expect(
      (await get(`/reports/account-ledger/in-out?fromDate=${FROM}&toDate=${TO}`)).statusCode,
    ).toBe(400);
  });

  it('Ac Purc with a blank account prints every party (RP_LEDR.cs:10527)', async () => {
    await setWork('R');
    const b = (await get(`/reports/account-ledger/ac-purc?fromDate=${FROM}&toDate=${TO}`)).json();
    expect(b.rows.map((r: any) => r.acCode).sort()).toEqual(['Z700', 'Z700', 'Z700', 'Z711']);
    expect(b.partyTotals.map((p: any) => [p.acCode, p.amount])).toEqual([
      ['Z700', 150],
      ['Z711', 40],
    ]);
    expect(b.totals.amount).toBe(190);
  });

  it('filters: data type A / B and the session location (RP_LEDR.cs:9187-9201)', async () => {
    await setWork('R');
    // The HTTP route takes the data type from the session (MsDataType), so the filter is read at the function.
    const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };
    const run = (dataType: string) =>
      ledgerInOut(runtime, scope, 'in-out', {
        acCode: 'Z710',
        fromDate: FROM,
        toDate: TO,
        dataType,
        hz: false,
      });
    const credits = (r: Awaited<ReturnType<typeof run>>) => r.rows.map((x) => x.crAmt);
    // Z710: A 10 + B 20 in the session location; the leg of location 02 is never printed
    const all = await run('C');
    expect(credits(all).sort((x, y) => x - y)).toEqual([10, 20]);
    expect(all.closing?.amount).toBe(30);
    const a = await run('A');
    expect(credits(a)).toEqual([10]);
    expect(a.closing?.amount).toBe(10);
    const b = await run('B');
    expect(credits(b)).toEqual([20]);
    expect(b.closing?.amount).toBe(20);
    expect(b.parameters).toContain("DataType = 'B'");
  });

  const printHtml = async (path: string, extra = ''): Promise<string> => {
    const res = await get(`/reports/account-ledger/${path}/export.pdf?${q}&format=html${extra}`);
    expect(res.statusCode, res.body.slice(0, 300)).toBe(200);
    return res.body;
  };
  const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  it('LedrInOut page: landscape, Jma and Udr halves, opening and closing balances, Net Fine Balance', async () => {
    await setWork('R');
    const html = await printHtml('in-out');
    expect(html).toContain('size:A4 landscape');
    expect(html).toContain('data-template="LedrInOut"');
    expect(html).toContain('data-half="Jma"');
    expect(html).toContain('data-half="Udr"');
    expect(html).toContain('Jma Amt');
    expect(html).toContain('Udr Amt');
    expect(text(html)).toContain('Opening Balance');
    // opening 100.00 is a credit balance: it prints in the Jma half
    expect([printField(html, 'opAmtJma'), printField(html, 'opAmtUdr')]).toEqual(['100.00', '']);
    // closing 145.00 Jama, Net Fine Balance 0.000 Udhar
    expect(['clAmt', 'clAmtSide', 'clFine', 'clFineSide'].map((c) => printField(html, c))).toEqual([
      '145.00',
      'Jama',
      '0.000',
      'Udhar',
    ]);
    // under the lines: Jma 25 + 15 + 500 + 888 = 1428, Udr 40 + 11 + 300 + 777 = 1128, without the opening ({#RTotal0})
    expect(halfRowsOf(html, 'Jma', 'half-total')[0]!.at(-1)).toBe('1428.00'); // with paise: D2-inout-off-p1-desk.png (U479)
    expect(halfRowsOf(html, 'Udr', 'half-total')[0]!.at(-1)).toBe('1128.00');
    // each half's closing line has the opening too ({@AmtCrTot}, {@AmtDrTot}); a stock row carries its NET_AMT there (:9157)
    expect([printField(html, 'amtJma'), printField(html, 'amtUdr')]).toEqual(['1528', '1128']);
    // U433: the date, voucher and account group headers are suppressed or drill-down only (LedrInOut.xml, Areas 6, 8, 10)
    for (const kind of ['group-date', 'group-vch', 'group-ld'])
      expect(html).not.toContain(`data-row="${kind}"`);
    // the item group header prints for the stock rows, the ledger line for the cash-less legs
    expect(html).toContain('data-row="item"');
    expect(html).toContain('data-row="ledger"');
    expect(html).toContain('ZZ COUNTER');
  });

  it('AcSaleWhRpt page: party group, voucher group, Party Total and Total', async () => {
    await setWork('W');
    const html = await printHtml('in-out');
    expect(html).toContain('data-template="AcSaleWhRpt"');
    const t = text(html);
    expect(t).toContain('Party_Name');
    expect(t).toContain('ZZ PARTY');
    expect(t).toContain('Party Total :');
    expect(t).toContain('Total :');
    expect(html).toMatch(/data-row="party-total"(?:(?!<\/tr>).)*300\.00/s);
  });

  it('AcPurcRpt page: In / Out captions, voucher bill total, signed Total lines', async () => {
    await setWork('R');
    const html = await printHtml('ac-purc');
    expect(html).toContain('data-template="AcPurcRpt"');
    const t = text(html);
    expect(t).toContain('Purchase / Recept');
    expect(t).toContain('Purchase Return / Issue');
    // U432: the voucher footer and the In / Out total print a return's own figures (PR_DATA.TOT_AMT, Sum of
    // PR_DETL.NET_AMT); only the party and the report total take it off
    const last = (kind: string) => printRowsOf(html, kind).map((x) => x.at(-1));
    expect(last('voucher-total')).toContain('200.00');
    expect(last('voucher-total')).toContain('50.00');
    expect(html).not.toMatch(/>-[\d.]+<\/b>/);
    expect(printRowsOf(html, 'in-out-total').map((x) => [x[0], x[1], x.at(-1)])).toContainEqual([
      'Purchase Return / Issue',
      'Total :',
      '50.00',
    ]);
    expect(last('party-total')).toContain('150.00');
  });
});
