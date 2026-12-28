import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { halfRowsOf, printField, printRowsOf } from './printRows.js';

/**
 * WP-R1J Ledger Report voucher-wise Gold / Silver summaries (RP_LEDR.cs Gold_Summ :8437-8658, Silver_Summ :8659-8870)
 * and the Print Hz question (:6226, AcWithWtSumm / AcWithWtGold) over HTTP. Figures are worked by hand.
 *
 * Gold account Z800 (counter Z801), dates 2024-04-01 .. 2024-06-30, one voucher each (entry time = its date):
 *   opening 2024-03-31   A cr 100 | G '+' fine 1                       -> opening amount 100.00, gold 1.00
 *   V1 SL 00001 05-10    A dr 1000 | G '-' fine 9 (rate 0)  | stock '-' item GRNG gwt 10 nwt 10 touch 90 fine 9, no money
 *   V2 SL 00002 05-12    A cr 3100 | stock '+' GRNG gwt 5 nwt 5 rate 6000 amt 3000 net 3100 (a money line)
 *   V3 RC 00003 05-15    G '+' fine 1.5 rate 6000 dr 9000 (RATE CUT leg)
 *   V4 JV 00004 05-20    G '+' fine 2 (FINE JV leg)
 *   closing amount 100 - 1000 + 3100 - 9000 = -6800.00; gold 1 - 9 + 1.5 + 2 = -4.50
 *   FINE_DATA rows: V1 ISR1 dr 1000 and ISR5 fine 9 '-'; V2 ISR1 cr 3100 and ISR9 cr 3100 '+'; V3 ISR2 fine 1.5 dr 9000;
 *   V4 ISR3 fine 2 -> 6 rows. Print totals: fine Jama 1.5 + 2 + opening 1 = 4.500, Udhar 9.000; amount Jama 3100 + 3100
 *   + opening 100 = 6300.00, Udhar 1000 + 9000 = 10000.00.
 * Silver account Z810: opening A cr 50 | S '+' 20; V5 SL 00005 06-01 A dr 500, S '-' 80, stock '-' item SLVR gwt 100 fine 80;
 *   V7 KR 00007 06-05 S '+' 12.5, KR_DETL KARIGAR RECEIPT SILVER_FINE 12.5 (a "KADLI FINE SILVER" line).
 *   closing amount 50 - 500 = -450.00; silver 20 - 80 + 12.5 = -47.50 (two decimals, SILVER_THREE_DIGIT not Y).
 */
const tenantId = 'ledger-summ-db';
const PASSWORD = 'Ledger-Summ!2026';
const SECRET = 'ledger-summ-test-signing-secret-over-32-chars';
const LOGIN = 'summ-reader';
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = '2024-04-01';
const TO = '2024-06-30';

(enabled ? describe : describe.skip)('RP_LEDR Gold / Silver voucher summaries over HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const wipeTenant = async () => {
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
  /** One AC_DATA leg of a voucher; entry time = the voucher date. */
  const leg = (
    ac: string,
    book: string,
    vch: string,
    date: string,
    o: {
      type?: string;
      ld?: string;
      cr?: number;
      dr?: number;
      sign?: string;
      fine?: number;
      rate?: number;
      bookName?: string;
    } = {},
  ) => {
    seq += 1;
    return exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","IT_TYPE","CR_AMT","DR_AMT","SIGN","FINE_WT","FINE_RATE","ENTRY_TIME","DATA_TYPE")
       VALUES($1,'01','01',$2,$3::text,$4,$3::text,$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$5::timestamp,'A')`,
      tenantId,
      YEAR,
      book,
      vch,
      date,
      `${tenantId}-K${seq}`,
      o.bookName ?? book,
      ac,
      o.ld ?? '',
      o.type ?? 'A',
      o.cr ?? 0,
      o.dr ?? 0,
      o.sign ?? '',
      o.fine ?? 0,
      o.rate ?? 0,
    );
  };
  const stock = (
    ac: string,
    book: string,
    vch: string,
    date: string,
    sign: '+' | '-',
    item: string,
    v: {
      gwt: number;
      nwt: number;
      touch: number;
      fine: number;
      rate?: number;
      amt?: number;
      net?: number;
    },
  ) =>
    exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","BOOK_NAME","AC_CODE","IT_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_WEST","ITM_FINE","ITM_RATE","ITM_AMT","NET_AMT","DATA_TYPE")
       VALUES($1,'01','01',$2,$3::text,$4,1,$5::date,$3::text,'SALES',$6,$7,$8,1,$9,$10,$11,0,$12,$13,$14,$15,'A')`,
      tenantId,
      YEAR,
      book,
      vch,
      date,
      ac,
      item,
      sign,
      v.gwt,
      v.nwt,
      v.touch,
      v.fine,
      v.rate ?? 0,
      v.amt ?? 0,
      v.net ?? 0,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant();
    await seedCompany(runtime, tenantId, '01');
    await account('Z800', 'ZZ GOLD PARTY', '04');
    await account('Z801', 'ZZ COUNTER', '09');
    await account('Z810', 'ZZ SILVER PARTY', '04');
    for (const [code, name, type] of [
      ['GRNG', 'GOLD RING', 'G'],
      ['SLVR', 'SILVER CHAIN', 'S'],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES($1,'01',$2,$3,$4)`,
        tenantId,
        code,
        name,
        type,
      );
    for (const [book, main] of [
      ['SL', 'SALES'],
      ['RC', 'RATE CUT'],
      ['JV', 'FINE JV'],
      ['KR', 'KARIGAR RECEIPT'],
    ])
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","DATA_TYPE") VALUES($1,'01','01',$2,$3::text,$3::text,'A')`,
        tenantId,
        book,
        main,
      );
    // Gold account
    await leg('Z800', 'SL', '00000', '2024-03-31', { cr: 100 });
    await leg('Z800', 'SL', '00000', '2024-03-31', { type: 'G', sign: '+', fine: 1 });
    await leg('Z800', 'SL', '00001', '2024-05-10', { dr: 1000, ld: 'Z801' });
    await leg('Z800', 'SL', '00001', '2024-05-10', { type: 'G', sign: '-', fine: 9 });
    await stock('Z800', 'SL', '00001', '2024-05-10', '-', 'GRNG', {
      gwt: 10,
      nwt: 10,
      touch: 90,
      fine: 9,
    });
    await leg('Z800', 'SL', '00002', '2024-05-12', { cr: 3100, ld: 'Z801' });
    await stock('Z800', 'SL', '00002', '2024-05-12', '+', 'GRNG', {
      gwt: 5,
      nwt: 5,
      touch: 100,
      fine: 0,
      rate: 6000,
      amt: 3000,
      net: 3100,
    });
    await leg('Z800', 'RC', '00003', '2024-05-15', {
      type: 'G',
      sign: '+',
      fine: 1.5,
      rate: 6000,
      dr: 9000,
    });
    await leg('Z800', 'JV', '00004', '2024-05-20', {
      type: 'G',
      sign: '+',
      fine: 2,
      bookName: 'FINE JV',
    });
    // Silver account
    await leg('Z810', 'SL', '00000', '2024-03-31', { cr: 50 });
    await leg('Z810', 'SL', '00000', '2024-03-31', { type: 'S', sign: '+', fine: 20 });
    await leg('Z810', 'SL', '00005', '2024-06-01', { dr: 500, ld: 'Z801' });
    await leg('Z810', 'SL', '00005', '2024-06-01', { type: 'S', sign: '-', fine: 80 });
    await stock('Z810', 'SL', '00005', '2024-06-01', '-', 'SLVR', {
      gwt: 100,
      nwt: 100,
      touch: 80,
      fine: 80,
    });
    await leg('Z810', 'KR', '00007', '2024-06-05', { type: 'S', sign: '+', fine: 12.5 });
    await exec(
      `INSERT INTO "KR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE","BOOK_NAME","AC_CODE","ITM_AMT","SILVER_FINE")
       VALUES($1,'01','01',$2,'KR','00007',1,'2024-06-05'::date,'KR','KARIGAR RECEIPT','Z810',0,12.5)`,
      tenantId,
      YEAR,
    );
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
    if (owner) await wipeTenant();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const q = (ac: string, extra = '') => `acCode=${ac}&fromDate=${FROM}&toDate=${TO}${extra}`;

  it('Gold_Summ: one source row per voucher line, in the desktop sequence, balances at 0.00', async () => {
    const res = await get(`/reports/account-ledger/gold-summ?${q('Z800', '&hz=Y')}`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    // RP_LEDR.cs:8626 Yes -> JmUdFineHzSummVch
    expect(b.report).toBe('JmUdFineHzSummVch');
    expect(b.question).toBe('Hz Jama Udhar Gold Voucher Wise Summ Report');
    expect(b.title).toBe('Ledr With Gold Fine Report As On 30/06/2024');
    expect(b.opening).toEqual({ amount: 100, fine: 1 });
    expect(b.closing).toEqual({ amount: -6800, fine: -4.5 });
    expect(b.parameters).toContain('OpBal = 1.00');
    expect(b.parameters).toContain('ClBal = -4.50');
    expect(b.parameters).toContain('OpAmtBal = 100.00');
    expect(b.parameters).toContain('ClAmtBal = -6800.00');
    const rows = b.rows.map((r: any) => [r.vchNo, r.ord, r.fine, r.crAmt, r.drAmt, r.sign]);
    expect(rows).toEqual([
      ['00001', 0, 0, 0, 1000, null], // ISR 1 the account's own leg
      ['00001', 4, 9, 0, 0, '-'], // ISR 5 stock line without money
      ['00002', 0, 0, 3100, 0, null],
      ['00002', 8, 0, 3100, 0, '+'], // ISR 9 money line: CR_AMT = NET_AMT
      ['00003', 1, 1.5, 0, 9000, '+'], // ISR 2 RATE CUT
      ['00004', 2, 2, 0, 0, '+'], // ISR 3 FINE JV
    ]);
    const cut = b.rows.find((r: any) => r.vchNo === '00003');
    expect(cut).toMatchObject({ acName: 'RATE CUT', rate: 6000, touch: 100 });
    const money = b.rows.find((r: any) => r.vchNo === '00002' && r.ord === 8);
    expect(money).toMatchObject({
      itCode: 'GRNG',
      grossWt: 5,
      rate: 6000,
      fine: 0,
      date: '2024-05-12',
    });
    // the layout is picked by the question: No -> JmUdFineHzSumm
    const no = await get(`/reports/account-ledger/gold-summ?${q('Z800', '&hz=N')}`);
    expect(no.json().report).toBe('JmUdFineHzSumm');
  });

  it('Gold_Summ page: voucher lines, opening on the Jama side and the closing totals', async () => {
    const res = await get(
      `/reports/account-ledger/gold-summ/export.pdf?${q('Z800', '&hz=Y&format=html')}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const html = res.body;
    expect(html).toContain('data-template="JmUdFineHzSummVch"');
    const fields = (...names: string[]) => names.map((n) => printField(html, n));
    expect(fields('clAmt', 'clAmtSide')).toEqual(['6800.00', 'Udhar']);
    expect(fields('clFine', 'clFineSide')).toEqual(['4.500', 'Udhar']);
    // fine Jama 1.5 + 2 + opening 1; Udr 9; amounts Jama 3100 + 3100 + 100, Udr 1000 + 9000: each half's own
    // Closing Balance line, the gold amount without decimals (U251, V9-G111-gold-yes-desk.png)
    expect(fields('fineJma', 'amtJma')).toEqual(['4.500', '6300']);
    expect(fields('fineUdr', 'amtUdr')).toEqual(['9.000', '10000']);
    expect(html).not.toContain('Fine Jma');
    // U251: no voucher-number lines (Hide (Drill-Down OK)); the RATE CUT leg is a Udr money line of 9000.00 with its
    // cut rate 6000.00 in Oth / Cut (dd/MM/yy date)
    expect(html).not.toContain('data-row="group-vch"');
    const cut = halfRowsOf(html, 'Udr', 'ledger').find((c) => c[3] === 'RATE CUT')!;
    expect(cut.slice(2)).toEqual(['15/05/24', 'RATE CUT', '6000.00', '9000.00']);
  });

  it('Silver_Summ: KADLI FINE SILVER line, balances at 0.00 (SILVER_THREE_DIGIT off), Yes picks JmUdFineSlSum', async () => {
    const res = await get(`/reports/account-ledger/silver-summ?${q('Z810', '&hz=Y')}`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.report).toBe('JmUdFineSlSum');
    expect(b.question).toBe('Silver Report Summery');
    expect(b.title).toBe('Ledr With Silver Fine Report As On 30/06/2024');
    expect(b.opening).toEqual({ amount: 50, fine: 20 });
    expect(b.closing).toEqual({ amount: -450, fine: -47.5 });
    expect(b.parameters).toContain('OpBal = 20.000');
    expect(b.parameters).toContain('ClBal = -47.500');
    expect(b.rows.map((r: any) => [r.vchNo, r.ord, r.fine, r.drAmt, r.sign])).toEqual([
      ['00005', 0, 0, 500, null],
      ['00005', 3, 80, 0, '-'],
      ['00007', 5, 12.5, 0, '+'],
    ]);
    const fsl = b.rows.find((r: any) => r.vchNo === '00007');
    expect(fsl).toMatchObject({
      itCode: 'FSL',
      itDesc: 'KADLI FINE SILVER',
      grossWt: 12.5,
      netWt: 12.5,
      touch: 100,
    });
    expect(
      (await get(`/reports/account-ledger/silver-summ?${q('Z810', '&hz=N')}`)).json().report,
    ).toBe('JmUdFineSlHz');
  });

  it('Silver_Summ page and the empty-location refusal (RP_LEDR.cs:8667)', async () => {
    const res = await get(
      `/reports/account-ledger/silver-summ/export.pdf?${q('Z810', '&hz=Y&format=html')}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const fields = (...names: string[]) => names.map((n) => printField(res.body, n));
    expect(fields('clAmt', 'clAmtSide')).toEqual(['450.00', 'Udhar']);
    expect(fields('clFine', 'clFineSide')).toEqual(['47.500', 'Udhar']);
    // the Closing Balance row under Cr / Dr fine and amount: fine 12.5 + opening 20 = 32.500, Dr 80.000
    expect(fields('fineJma', 'amtJma', 'fineUdr', 'amtUdr')).toEqual([
      '32.500',
      '50.00',
      '80.000',
      '500.00',
    ]);
    expect(res.body).not.toContain('data-row="line"');
    const none = await get(`/reports/account-ledger/silver-summ?${q('Z810', '&location=')}`);
    expect(none.statusCode).toBe(400);
    expect(none.json().message).toBe('Please Select Lc Code and Try...');
  });

  it('Print Hz question: AcWithWtSumm / AcWithWtGold over the account rows with the opening gold, amount and silver', async () => {
    const res = await get(`/reports/account-ledger/with-wt?${q('Z800', '&vchSumm=Y')}`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.report).toBe('AcWithWtSumm');
    expect(b.title).toBe('Ledger With Gold and Silver From 01/04/2024 To 30/06/2024');
    expect(b.parameters).toEqual([
      "RptTitel = 'Ledger With Gold and Silver From 01/04/2024 To 30/06/2024'",
      'AcOpGold = 1.000',
      'AcOPAmt = 100.00',
      'AcOpSilver = 0.000',
    ]);
    expect(b.rows).toHaveLength(5);
    const gold = await get(`/reports/account-ledger/with-wt?${q('Z800')}`);
    expect(gold.json().report).toBe('AcWithWtGold');
    const html = await get(
      `/reports/account-ledger/with-wt/export.pdf?${q('Z800', '&format=html')}`,
    );
    expect(html.statusCode, html.body).toBe(200);
    // closing: amount 100 + 3100 - 1000 - 9000 = -6800.00 Dr; gold 1 + 1.5 + 2 - 9 = -4.500 Dr
    const page = (name: string, body = html.body) => printRowsOf(body, name);
    const closing = page('closing')[0]!;
    expect(closing.slice(2, 4)).toEqual(['-6800.00', 'Dr']);
    expect(closing.slice(6, 8)).toEqual(['-4.500', 'Dr']);
    // U431: AcWithWtGold prints a line a record and no voucher line (Section19 is drill-down only); AcWithWtSumm the reverse
    expect(page('line')).toHaveLength(5);
    expect(page('voucher')).toEqual([]);
    const summ = await get(
      `/reports/account-ledger/with-wt/export.pdf?${q('Z800', '&vchSumm=Y&format=html')}`,
    );
    expect(page('voucher', summ.body).length).toBeGreaterThan(0);
    expect(page('line', summ.body)).toEqual([]);
    // the running balances end where the closing line stands, printed without a sign and with Cr / Dr
    expect(page('voucher', summ.body).at(-1)!.slice(7, 9)).toEqual(['6800.00', 'Dr']);
  });
});
