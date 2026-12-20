import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createSaleReturn,
  getSaleReturn,
  saleForReturn,
  type SaleReturnInput,
} from '../src/modules/sales/salesReturn.js';
import { saleReturnPrintData, saleReturnPrintHtml } from '../src/modules/sales/saleReturnPrint.js';
import type { SaleLineInput } from '../src/modules/sales/sales.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T2H, at the writer on the isolated database.
 *
 * G114: the credit-note print of an exchange. BtnPrint_Click stages the items given (SL_DETL, SR_NO = OLD_SRNO, 'I')
 * and the lines taken back (SL_DETL_RTN, 'R') into RATE_CUT_ISU_REC (TR_SALE_RTN.cs:15193-15196) and prints
 * SalesRtnA4Gst on a 'T' book, else SalesRtnA4 (:15198-15205). SalesRtnA4 (SalesRtnA4.xml) groups ENTRY_TYPE ("Issue
 * Item" / "Received Item") and SR_NO and prints the Paid Amt / Received Amt band from SL_DATA; SalesRtnA4Gst reads
 * SL_DETL_RTN only, with RTN_NET_AMT / RTN_TOT_AMT as stored.
 *
 * G115: the line labour discount LDisc% / LDiscAmt (columns 25/26, TR_SALE_RTN.cs:3659-3664). CommPassTotal_Pr:
 * LDiscAmt = Math.Round(LAmt x LDisc% / 100, MsLbrRof) (:5022-5025), line total = ItAmt + LAmt + OthAmt - LDiscAmt
 * (:5071), saved as DISC_PRC / DISC_AMT / TOT_AMT / NET_AMT (:14422-14426, :14466-14474); SL_DATA.DISC_AMT stays 0
 * (:12627-12631). Worked by hand on line X (ORG 1 pc 2 g at 6,000, making 450 per gram): metal 12,000, LAmt 900.
 *   LDisc% 2.5, LBR_ROF 0: LDiscAmt = Math.Round(22.5, 0) = 22 (midpoint to even), line net 12,878.
 *   3% on the T book: tax round(12,878 x 3%, 2) = 386.34, CGST = SGST = 193.17, total round(13,264.34, 0) = 13,264.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const round2 = (n: number) => Math.round(n * 100) / 100;
const TENANT = 'wp-t2h-srt-credit-note';
const CO = '01';
const LC = '01';
const YEAR = '2023-2024';
const DAY = '2023-12-01';

const scope = (coBook: string): VoucherScope => ({
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  coBook,
});
const input = (overrides: Partial<SaleReturnInput> = {}): SaleReturnInput => ({
  scope: scope('SRT'),
  mainUser: 'counter',
  acCode: 'CUST',
  acName: 'C1 RAMESH',
  vchDate: DAY,
  taxRatePct: 0,
  interState: false,
  ...overrides,
});
const LOOSE_X: SaleLineInput = {
  itCode: 'ORG',
  tagNo: 'N',
  pcs: 1,
  grossWt: 2,
  netWt: 2,
  rate: 6000,
  labourType: 'per_gram',
  labourRate: 450,
};
/** The Win(2) item given on 046/00002: 1 pc 4 g at 1,500 = 6,000, labour 4 x 112.5 = 450, net 6,450. */
const GIVEN: SaleLineInput = {
  itCode: 'ORG',
  pcs: 1,
  grossWt: 4,
  netWt: 4,
  rate: 1500,
  labourType: 'per_gram',
  labourRate: 112.5,
};

databaseDescribe('WP-T2H Sales Return: exchange credit note and line labour discount', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
  const rows = <T = Record<string, any>>(q: string, ...p: unknown[]) =>
    owner.$queryRawUnsafe(q, ...p) as Promise<T[]>;
  const voucher = (vchNo: number) => String(vchNo).padStart(5, '0');
  const ofVoucher = <T = Record<string, any>>(
    table: string,
    book: string,
    vchNo: string,
    columns = '*',
    order = '1',
  ) =>
    rows<T>(
      `SELECT ${columns} FROM "${table}" x WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY ${order}`,
      TENANT,
      book,
      vchNo,
    );
  const print = async (book: string, vchNo: string) => {
    const data = await saleReturnPrintData(runtime, {
      tenantId: TENANT,
      coCode: CO,
      lcCode: LC,
      coYear: YEAR,
      coBook: book,
      vchNo,
    });
    expect(data).not.toBeNull();
    return saleReturnPrintHtml(data!);
  };

  const cleanup = async (): Promise<void> => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name: table } of tables)
      await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };

  const seed = async (lbrRof: number): Promise<void> => {
    await sql(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,$2,$3,'2023-04-01','2024-03-31')`,
      TENANT,
      CO,
      YEAR,
    );
    await sql(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES($1,$2,'Exchange','01','A')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE","SL_AMT_TYPE","TAX_ROF","LBR_ROF") VALUES ($1,$2,NULL,'N','2',$3)`,
      TENANT,
      CO,
      lbrRof,
    );
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,$2,$3,'CUST','C1 RAMESH','L')`,
      TENANT,
      CO,
      LC,
    );
    await sql(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,$2,'00',0,'F','TAX FREE',0,NULL),
              ($1,$2,'10',0,'GST','GST 3%',3,'GSTLED'),($1,$2,'10',1,'SGST','SGST 1.5%',1.5,'GSTLED'),
              ($1,$2,'10',2,'CGST','CGST 1.5%',1.5,'GSTLED'),($1,$2,'10',3,'IGST','IGST 3%',3,'GSTLED')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC") VALUES ($1,$2,'G01','Gold','SALEAC')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE","TAG_TYPE","RATE_TYPE")
       VALUES ($1,$2,'ORG','GOLD ORNAMETNS','G','G01','OR','G','G')`,
      TENANT,
      CO,
    );
    // SRT is the Lite "Sales Return" book 046, type F; CRN the "Credit Note" book 346, type T (MS_UPDATE.cs:23668).
    await sql(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","BOOK_SR_NAME")
       VALUES ($1,$2,$3,'SAL','Sales','SALE','SALES','O','Y','SL_DATA','T',''),
              ($1,$2,$3,'SRT','Sales Return','GSRTN','SALES RETURNE','I','Y','SL_DATA','F',''),
              ($1,$2,$3,'CRN','Credit Note','CRNOT','SALES RETURNE','I','Y','SL_DATA','T','CN')`,
      TENANT,
      CO,
      LC,
    );
    for (const book of ['SRT', 'CRN'])
      await sql(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
         VALUES ($1,$2,$3,$4,1,'CTRL','SALES RETURNE','I'),($1,$2,$3,$4,2,'CASH','SALES RETURNE','I'),
                ($1,$2,$3,$4,3,'RKASAR','SALES RETURNE','I'),($1,$2,$3,$4,4,'KASAR','SALES RETURNE','I')`,
        TENANT,
        CO,
        LC,
        book,
      );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    const runtimeUrl = process.env.DATABASE_URL;
    if (!ownerUrl || !runtimeUrl)
      throw new Error('RUN_DB_INTEGRITY_TESTS requires MIGRATE_DATABASE_URL and DATABASE_URL');
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient({ datasources: { db: { url: runtimeUrl } } });
  });
  beforeEach(async () => {
    await cleanup();
    await seed(0);
  });
  afterAll(async () => {
    if (owner) await cleanup();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  describe('G114: the credit note of an exchange (TR_SALE_RTN.cs:15193-15205)', () => {
    it('verify: 046/00002 prints the item given and the line taken back with the Paid / Received band (SalesRtnA4)', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [GIVEN], cashAmt: 6450 }),
        [{ ...LOOSE_X, tagNo: '' }],
      );
      const html = await print('SRT', voucher(saved.vchNo));
      const issue = html.indexOf('<b>Issue Item</b>');
      const received = html.indexOf('<b>Received Item</b>');
      expect(issue).toBeGreaterThan(0);
      expect(received).toBeGreaterThan(issue);
      // @SrNo counts across both groups; @ItemName is TAG_NO - IT_NAME, and a loose item given is saved with TAG_NO 'N'
      // (TR_SALE_RTN.cs:14860-14867), so it prints "N - ".
      expect(html.slice(issue, received)).toContain(
        '<td class="c">1</td><td>N - GOLD ORNAMETNS</td><td class="r">1</td><td class="r">4.000</td><td class="r">4.000</td>' +
          '<td class="r">112.50</td><td class="r">450.00</td><td class="r">0.00</td><td class="r">6,450.00</td>',
      );
      expect(html.slice(received)).toContain(
        '<td class="c">2</td><td>ORG00001 - GOLD ORNAMETNS</td><td class="r">1</td><td class="r">2.000</td><td class="r">2.000</td>' +
          '<td class="r">450.00</td><td class="r">900.00</td><td class="r">0.00</td><td class="r">12,900.00</td>',
      );
      // @CrTot RTN_NET_AMT / @DrTot NET_AMT; the cash on the Paid side (RTN_CASH_AMT); Section8's captions.
      expect(html).toContain(
        '<tr><td>Total Amount :</td><td class="r">12,900.00</td><td class="r">6,450.00</td></tr>',
      );
      expect(html).toContain(
        '<tr><td>Cash Amount :</td><td class="r">6,450.00</td><td class="r">0.00</td></tr>',
      );
      expect(html).toContain('Cr Gold');
      expect(html).toContain('Dr Gold');
    });

    it('the items given print in OLD_SRNO order, one row per staged SR_NO (RATE_CUT_ISU_REC.SR_NO = OLD_SRNO)', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [GIVEN, { ...GIVEN, grossWt: 5, netWt: 5 }], cashAmt: 0 }),
        [{ ...LOOSE_X, grossWt: 20, netWt: 20 }],
      );
      const vchNo = voucher(saved.vchNo);
      await sql(
        `UPDATE "SL_DETL" SET "OLD_SRNO"=3-"SR_NO" WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2`,
        TENANT,
        vchNo,
      );
      const html = await print('SRT', vchNo);
      expect(html.indexOf('<td class="r">5.000</td>')).toBeLessThan(
        html.indexOf('<td class="r">4.000</td>'),
      );
      await sql(
        `UPDATE "SL_DETL" SET "OLD_SRNO"=1 WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2`,
        TENANT,
        vchNo,
      );
      const one = await print('SRT', vchNo);
      expect(one).toContain('<td class="r">4.000</td>');
      expect(one).not.toContain('<td class="r">5.000</td>');
    });

    it('on the T book the credit note (SalesRtnA4Gst) prints RTN_TOT_AMT as stored: 0 on a Received exchange', async () => {
      const DEAR: SaleLineInput = { ...GIVEN, rate: 4888.5 }; // 19,554 + 450 = 20,004 given, 12,900 back
      const saved = await createSaleReturn(
        runtime,
        input({
          scope: scope('CRN'),
          taxRatePct: 3,
          taxCode: '10',
          issuedLines: [DEAR],
          cashAmt: 5000,
        }),
        [LOOSE_X],
      );
      const vchNo = voucher(saved.vchNo);
      const [h] = await ofVoucher(
        'SL_DATA',
        'CRN',
        vchNo,
        `"TOT_AMT"::float tot,"RTN_TOT_AMT"::float rtn_tot`,
      );
      expect(h).toEqual({ tot: 7104, rtn_tot: 0 });
      const html = await print('CRN', vchNo);
      // SalesRtnA4Gst reads SL_DETL_RTN only (SalesRtnA4Gst.xml): the line taken back, not the item given.
      expect(html).toContain('12,900.00');
      expect(html).not.toContain('20,004.00');
      expect(html).not.toContain('7,104.00');
    });
  });

  describe('G115: the line labour discount LDisc% / LDiscAmt (TR_SALE_RTN.cs:5022-5025, :14422-14426)', () => {
    const lineRow = (book: string, vchNo: string) =>
      ofVoucher(
        'SL_DETL_RTN',
        book,
        vchNo,
        `"LBR_AMT"::float lbr,"DISC_PRC"::float prc,"DISC_AMT"::float disc,"TOT_AMT"::float tot,"NET_AMT"::float net`,
        '"SR_NO"',
      );

    it('verify: LDisc% 2.5 on 900 labour is 22 off the line; header, tax, register, legs and stock follow 12,878', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ scope: scope('CRN'), taxRatePct: 3, taxCode: '10' }),
        [{ ...LOOSE_X, discountPct: 2.5 }],
      );
      expect(saved.totals).toMatchObject({ net: 12878, tax: 386.34, total: 13264 });
      const vchNo = voucher(saved.vchNo);
      expect(await lineRow('CRN', vchNo)).toEqual([
        { lbr: 900, prc: 2.5, disc: 22, tot: 12878, net: 12878 },
      ]);
      const [h] = await ofVoucher(
        'SL_DATA',
        'CRN',
        vchNo,
        `"DISC_AMT"::float disc,"RTN_NET_AMT"::float net,"RTN_TOT_AMT"::float tot,"TAX_AMT"::float tax,
         "CGST_TAX"::float cgst,"SGST_TAX"::float sgst,"RTN_BILL_OS"::float os`,
      );
      expect(h).toEqual({
        disc: 0,
        net: 12878,
        tot: 13264,
        tax: 386.34,
        cgst: 193.17,
        sgst: 193.17,
        os: 13264,
      });
      expect(
        await ofVoucher(
          'TAX_DATA',
          'CRN',
          vchNo,
          `"SR_NO"::int sr,"TAX_AMT"::float amt,"NET_AMT"::float net,"DISC_AMT"::float disc,"TOT_AMT"::float tot`,
          '"SR_NO"',
        ),
      ).toEqual([
        { sr: 1, amt: 193.17, net: 12878, disc: 0, tot: 13264 },
        { sr: 2, amt: 193.17, net: 12878, disc: 0, tot: 13264 },
      ]);
      // SaleReturn_Ledr: the line legs 01/02 carry the line NET_AMT, 12/13 the tax (Ac_Ledr.cs:1324-1327, :1349-1352).
      const prefix = `${CO}${LC}${YEAR}CRN${vchNo}`;
      const legs = await ofVoucher<{ k: string; ac: string; dr: number; cr: number }>(
        'AC_DATA',
        'CRN',
        vchNo,
        `"LEDR_KEY" k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr`,
        '"LEDR_KEY"',
      );
      expect(
        legs
          .filter((l) =>
            ['01', '02', '12', '13'].includes(l.k.slice(prefix.length, prefix.length + 2)),
          )
          .map((l) => [l.k.slice(prefix.length, prefix.length + 2), l.ac, l.dr, l.cr]),
      ).toEqual([
        ['01', 'CUST', 0, 12878],
        ['02', 'SALEAC', 12878, 0],
        ['12', 'CUST', 0, 386.34],
        ['13', 'GSTLED', 386.34, 0],
      ]);
      const sums = legs.reduce((t, l) => ({ dr: t.dr + l.dr, cr: t.cr + l.cr }), { dr: 0, cr: 0 });
      expect(round2(sums.dr)).toBe(round2(sums.cr));
      // SaleReturn_Stk: the line comes in at its NET_AMT, ITM_DISC 0 (Ac_Stock.cs:247).
      expect(
        await ofVoucher(
          'MAIN_STOCK',
          'CRN',
          vchNo,
          `"LBR_AMT"::float lbr,"NET_AMT"::float net,"ITM_DISC"::float disc`,
        ),
      ).toEqual([{ lbr: 900, net: 12878, disc: 0 }]);
      // The credit note prints the line at its discounted net.
      expect(await print('CRN', vchNo)).toContain('12,878.00');
    });

    it('LBR_ROF 2 keeps the paise (22.50); a typed LDiscAmt without LDisc% is kept; the items given take none', async () => {
      await cleanup();
      await seed(2);
      const saved = await createSaleReturn(runtime, input({ issuedLines: [GIVEN] }), [
        { ...LOOSE_X, discountPct: 2.5 },
        { ...LOOSE_X, discountAmount: 50 },
      ]);
      const vchNo = voucher(saved.vchNo);
      expect(await lineRow('SRT', vchNo)).toEqual([
        { lbr: 900, prc: 2.5, disc: 22.5, tot: 12877.5, net: 12877.5 },
        { lbr: 900, prc: 0, disc: 50, tot: 12850, net: 12850 },
      ]);
      // RTN_NET_AMT is nAcCrAmt = Math.Round(sum of the line nets 25,727.50, 0) = 25,728 (midpoint to even,
      // BILL_TOTAL TR_SALE_RTN.cs:16386); the item given stays 6,450 (no LDisc column on the top grid).
      const [h] = await ofVoucher(
        'SL_DATA',
        'SRT',
        vchNo,
        `"NET_AMT"::float net,"RTN_NET_AMT"::float rtn_net,"DISC_AMT"::float disc`,
      );
      expect(h).toEqual({ net: 6450, rtn_net: 25728, disc: 0 });
    });

    it("a reopened line keeps LDisc% and LDiscAmt; the bill import copies the sold line's (:10397-10398, :16603-16604)", async () => {
      const saved = await createSaleReturn(runtime, input(), [{ ...LOOSE_X, discountPct: 2.5 }]);
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), voucher(saved.vchNo));
      expect(reopened.lines[0]).toMatchObject({ discountPct: 2.5, discountAmount: 22 });
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME")
         VALUES ($1,$2,$3,$4,'SAL','00004',$5::date,'CUST','C1 RAMESH')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE",
           "AC_CODE","IT_CODE","TAG_NO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_RATE","ITM_AMT","LBR_TYPE","LBR_RATE",
           "LBR_AMT","DISC_PRC","DISC_AMT","OTH_AMT","NET_AMT","TOT_AMT")
         VALUES ($1,$2,$3,$4,'SAL','00004',1,1,$5::date,'CUST','ORG','N',1,2,2,6000,12000,'G',450,900,10,90,0,12810,12810)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      const bill = await saleForReturn(runtime, {
        scope: scope('SRT'),
        origVchNo: 4,
        origBook: 'SAL',
      });
      expect(bill.lines[0]).toMatchObject({ discountPct: 10, discountAmount: 90 });
    });
  });
});
