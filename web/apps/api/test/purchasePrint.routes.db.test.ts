import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G04 (WP-P1F): TR_PURC.BtnPrint_Click chooses PurcBillA4Gst / PurcBillA4 / KrRecVch(Gst) / OldItmSaleVch from the book
 * (TR_PURC.cs:13978-14062) and passes OpAmt / ClAmt (DC_Main.MsAcBal, DC_Main.cs:1463-1489) and, off a T book, the gold
 * and silver balances; MS_PRINT prints one document per ticked copy (:14084-14104).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'purchase-print-db';
const PASSWORD = 'Purchase-Print!2026';
const SECRET = 'purchase-print-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('purchase voucher print variants (G04)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const wipe = async () => {
    const found: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of found)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const book = (code: string, name: string, type: string, main: string) =>
    exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_TYPE","MAIN_BOOK","BOOK_SR_NAME","CUR_USE")
       VALUES ($1,'01','01',$2,$3,$4,$5,$6,'Y')`,
      tenantId,
      code,
      name,
      type,
      main,
      code,
    );
  const voucher = (head: string, detl: string, code: string, extra = '') =>
    (async () => {
      await exec(
        `INSERT INTO "${head}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE","AC_NAME",
           "NET_AMT","TOT_AMT","CASH_AMT","BILL_OS","TAX_PRC","TAX_AMT","CGST_TAX","SGST_TAX","VCH_DESC")
         VALUES ($1,'01','01',$2,$3,'00001',$4::date,$5::timestamp,'SUPP1','Supplier One',10000,10300,4000,6300,3,300,150,150,'LOT ${extra}')`,
        tenantId,
        YEAR,
        code,
        DAY,
        `${DAY} 12:00:00`,
      );
      await exec(
        `INSERT INTO "${detl}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
           "ITM_TOUCH","ITM_WEST_PRC","ITM_FINE","ITM_RATE","ITM_AMT","NET_AMT")
         VALUES ($1,'01','01',$2,$3,'00001',1,'LR916',2,5,4.5,92,1,4.14,6000,9000,10000)`,
        tenantId,
        YEAR,
        code,
      );
    })();

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MOBILE") VALUES ($1,'01','01','SUPP1','Supplier One','10','9876500000')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","HSN_CODE") VALUES ($1,'01','LR916','L RING 916','G','7113')`,
      tenantId,
    );
    await book('PGT', 'TAX PURCHASE', 'T', 'PURCHASE');
    await book('PNT', 'PLAIN PURCHASE', '', 'PURCHASE');
    await book('KRC', 'KARIGAR RECEIPT BK', '', 'KARIGAR RECEIPT');
    await book('KRG', 'KARIGAR RECEIPT GST', 'T', 'KARIGAR RECEIPT');
    await book('OIS', 'OLD ITEM SALES BK', '', 'OLD ITEM SALES');
    await voucher('PR_DATA', 'PR_DETL', 'PGT');
    await voucher('PR_DATA', 'PR_DETL', 'PNT');
    await voucher('KR_DATA', 'KR_DETL', 'KRC');
    await voucher('KR_DATA', 'KR_DETL', 'KRG');
    await voucher('KR_DATA', 'KR_DETL', 'OIS');
    // The party's ledger: a 500 Dr and 1.250 gold Cr before the voucher, a 6,300 Cr leg of the voucher itself.
    const leg = (time: string, cr: number, dr: number, sign: string, fine: number, book: string) =>
      exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","ENTRY_TIME","AC_CODE",
           "CR_AMT","DR_AMT","SIGN","IT_TYPE","FINE_WT") VALUES ($1,'01','01',$2,$3,'00009',$4::date,$5::timestamp,'SUPP1',$6,$7,$8,'G',$9)`,
        tenantId,
        YEAR,
        book,
        DAY,
        time,
        cr,
        dr,
        sign,
        fine,
      );
    await leg(`${DAY} 09:00:00`, 0, 500, '+', 1.25, 'PNT');
    await leg(`${DAY} 12:00:00`, 6300, 0, '-', 0.5, 'PNT');
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','printer',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'printer',
        password: PASSWORD,
      },
    });
    expect(login.statusCode, login.body).toBe(200);
    const value = login.headers['set-cookie'];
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

  it('a T purchase book prints PurcBillA4Gst with the copy name, a plain one PurcBillA4', async () => {
    const gst = await get('/purchases/invoice?coBook=PGT&vchNo=1&format=html&copy=D');
    expect(gst.statusCode, gst.body).toBe(200);
    expect(gst.headers['x-print-template']).toBe('PurcBillA4Gst');
    expect(gst.body).toContain('DUPLICATE FOR SUPPLIER');
    expect(gst.body).toContain('L RING 916');
    const plain = await get('/purchases/invoice?coBook=PNT&vchNo=1&format=html&copy=D');
    expect(plain.headers['x-print-template']).toBe('PurcBillA4');
    expect(plain.body).toContain('Touch%');
    expect(plain.body).not.toContain('DUPLICATE FOR SUPPLIER');
  });

  it('PurcBillA4 carries OpAmt / ClAmt and the gold balance from AC_DATA before and after the voucher', async () => {
    const plain = await get('/purchases/invoice?coBook=PNT&vchNo=1&format=html');
    // before 12:00: 500 Dr (Sum(CR - DR) = -500) and 1.250 Cr; up to 12:00: 5,800 Cr and 0.750 Cr.
    expect(plain.body).toContain('500.00 Dr');
    expect(plain.body).toContain('5,800.00 Cr');
    expect(plain.body).toContain('1.250 Cr');
    expect(plain.body).toContain('0.750 Cr');
  });

  it('copies=OD prints one document per ticked copy', async () => {
    const both = await get('/purchases/invoice?coBook=PGT&vchNo=1&format=html&copies=OD');
    expect(both.statusCode, both.body).toBe(200);
    expect(both.body).toContain('ORIGINAL FOR RECIPIENT');
    expect(both.body).toContain('DUPLICATE FOR SUPPLIER');
    const bad = await get('/purchases/invoice?coBook=PGT&vchNo=1&format=html&copies=OX');
    expect(bad.statusCode).toBe(400);
  });

  it('Karigar Receipt, its Gst variant and Old Item Sales print their own files from KR_DATA', async () => {
    const files: Array<[string, string, string]> = [
      ['/karigar/receive/1/print?coBook=KRC&format=html', 'KrRecVch', 'Fine Wt'],
      ['/karigar/receive/1/print?coBook=KRG&format=html', 'KrRecVchGst', 'Taxable Value'],
      ['/old-item-sales/1/print?coBook=OIS&format=html', 'OldItmSaleVch', 'Fine Wt'],
    ];
    for (const [url, file, text] of files) {
      const r = await get(url);
      expect(r.statusCode, `${url}: ${r.body}`).toBe(200);
      expect(r.headers['x-print-template'], url).toBe(file);
      expect(r.body, url).toContain(text);
      expect(r.body, url).toContain('L RING 916');
    }
  });
});
