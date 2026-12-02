import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createSaleReturn,
  saleForReturn,
  type SaleReturnInput,
} from '../src/modules/sales/salesReturn.js';
import { saleReturnTaxesTx } from '../src/modules/sales/saleReturnTax.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import type { SaleLineInput } from '../src/modules/sales/sales.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T2G: the Sales Return follow-ups of the Win(2) comparison (orchestration/compare/findings/WIN2-BATCH-3.md), at the
 * writer, on the isolated database. The desktop is TR_SALE_RTN.cs with its builders SaleReturn_Ledr (Ac_Ledr.cs:1321-
 * 1396), SaleReturn_RojMel (Ac_Rojmel.cs:584-613), SaleReturn_Stk (Ac_Stock.cs:239-248) and Sales_Rtn_GST
 * (Ac_Tax.cs:179-202).
 *
 * Line X (the Win(2) scenario C1-05/C1-13): ORG 1 pc, gross 2, net 2, rate 6,000, making 450 per gram, SL_AMT_TYPE N:
 *   metal round(2 x 6,000) = 12,000 (:4955), making round(2 x 450) = 900 (:4985), net 12,900.
 *   Tax 3% on a tax-invoice book: round(12,900 x 3%, 2) = 387 (:16402), total round(12,900 + 387, 0) = 13,287 (:16405),
 *   SGST = CGST = 387 / 2 = 193.5 (:12753-12757).
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wp-t2g-srt-exchange';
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
/** Line X kept loose ('N'), so the tax cases do not depend on the new-tag rule (B214). */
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

databaseDescribe('WP-T2G Sales Return: book tax, new tags, exchange (writer)', () => {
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
    order = 'row_id',
  ) =>
    rows<T>(
      `SELECT ${columns} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY ${order}`,
      TENANT,
      book,
      vchNo,
    );

  const cleanup = async (): Promise<void> => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name: table } of tables)
      await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };

  const seed = async (): Promise<void> => {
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
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE","SL_AMT_TYPE","TAX_ROF") VALUES ($1,$2,NULL,'N','2')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,$2,$3,'CUST','C1 RAMESH','L'),($1,$2,$3,'ICUST','C1 PUNE','I')`,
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
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
       VALUES ($1,$2,$3,'SAL','Sales','SALE','SALES','O','Y','SL_DATA','T'),
              ($1,$2,$3,'SRT','Sales Return','GSRTN','SALES RETURNE','I','Y','SL_DATA','F'),
              ($1,$2,$3,'CRN','Credit Note','CRNOT','SALES RETURNE','I','Y','SL_DATA','T')`,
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
    await seed();
  });
  afterAll(async () => {
    if (owner) await cleanup();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  describe('B211: the tax follows the book type (TR_SALE_RTN.cs:10017-10031)', () => {
    const taxes = (coBook: string) =>
      withTxBudget(runtime, TENANT, 'read', (tx: any) => saleReturnTaxesTx(tx, scope(coBook)));

    it('a type F book opens with no tax; a type T book with GST code 10; both offer the header list', async () => {
      const plain = await taxes('SRT');
      expect(plain).toMatchObject({ defaultCode: '', taxInvoice: false });
      expect(plain.rows.map((row) => [row.code, row.name, row.pct])).toEqual([
        ['00', 'TAX FREE', 0],
        ['10', 'GST 3%', 3],
      ]);
      expect(await taxes('CRN')).toMatchObject({ defaultCode: '10', taxInvoice: true });
      // A blank BOOK_TYPE is not a tax invoice either (FormBookType = "T" only).
      await sql(
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=NULL WHERE tenant_id=$1 AND "CO_BOOK"='SRT'`,
        TENANT,
      );
      expect(await taxes('SRT')).toMatchObject({ defaultCode: '', taxInvoice: false });
      // CLEAR_DATA reads code '10' only; without it the T book opens with no tax too (:10019-10021).
      await sql(`DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"='10'`, TENANT);
      expect(await taxes('CRN')).toMatchObject({ defaultCode: '', taxInvoice: true });
    });

    it('verify: 2 g at 450 making on the F book saves no GST, no TAX_DATA and no tax leg', async () => {
      const saved = await createSaleReturn(runtime, input(), [LOOSE_X]);
      const vchNo = voucher(saved.vchNo);
      const [h] = await ofVoucher(
        'SL_DATA',
        'SRT',
        vchNo,
        `"TAX_CODE","TAX_PRC"::float prc,"TAX_AMT"::float tax,"RTN_NET_AMT"::float net,"RTN_TOT_AMT"::float tot`,
      );
      expect(h).toMatchObject({ prc: 0, tax: 0, net: 12900, tot: 12900 });
      expect(await ofVoucher('TAX_DATA', 'SRT', vchNo)).toHaveLength(0);
      expect(
        await rows(
          `SELECT 1 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2 AND ("AC_CODE"='GSTLED' OR "LD_CODE"='GSTLED')`,
          TENANT,
          vchNo,
        ),
      ).toHaveLength(0);
    });

    it('a tax picked on the F book posts the ledger but no GST register (Sales_Rtn_GST needs BOOK_TYPE T, Ac_Tax.cs:191)', async () => {
      const saved = await createSaleReturn(runtime, input({ taxRatePct: 3, taxCode: '10' }), [
        LOOSE_X,
      ]);
      const vchNo = voucher(saved.vchNo);
      const [h] = await ofVoucher(
        'SL_DATA',
        'SRT',
        vchNo,
        `"TAX_AMT"::float tax,"RTN_TOT_AMT"::float tot`,
      );
      expect(h).toEqual({ tax: 387, tot: 13287 });
      expect(await ofVoucher('TAX_DATA', 'SRT', vchNo)).toHaveLength(0);
      const legs = await rows<{ dr: number; cr: number }>(
        `SELECT coalesce(sum("DR_AMT"),0)::float dr,coalesce(sum("CR_AMT"),0)::float cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2 AND ("AC_CODE"='GSTLED' OR "LD_CODE"='GSTLED')`,
        TENANT,
        vchNo,
      );
      expect(legs[0]?.dr).toBe(387);
    });

    it('verify: the same return in the T book reverses 3% with the Sales_Rtn_GST columns (Ac_Tax.cs:191-195)', async () => {
      const local = await createSaleReturn(
        runtime,
        input({ scope: scope('CRN'), taxRatePct: 3, taxCode: '10' }),
        [LOOSE_X],
      );
      const register = (book: string, vchNo: number) =>
        ofVoucher(
          'TAX_DATA',
          book,
          voucher(vchNo),
          `"SR_NO"::int sr,"TAX_TYPE" type,"TAX_PRC"::float prc,"TAX_AMT"::float amt,"NET_AMT"::float net,
           "DISC_AMT"::float disc,"TOT_AMT"::float tot,"TAX_SIGN" sign,"TRAN_TYPE" tran,"TAX_CODE" code,
           "BOOK_NAME" book,"PARTY_NAME" party,"R_CHARG" rc,"ISR_NO"::int isr,"TAX_FREE_AMT"::float free,
           "ZERO_RATED_AMT"::float zero`,
          '"SR_NO"',
        );
      const common = {
        net: 12900,
        disc: 0,
        tot: 13287,
        sign: '-',
        tran: 'S',
        code: '10',
        book: 'SALES RETURNE',
        rc: 'N',
        isr: 0,
        free: 0,
        zero: 0,
      };
      expect(await register('CRN', local.vchNo)).toEqual([
        { ...common, party: 'C1 RAMESH', sr: 1, type: 'SGST', prc: 1.5, amt: 193.5 },
        { ...common, party: 'C1 RAMESH', sr: 2, type: 'CGST', prc: 1.5, amt: 193.5 },
      ]);
      const inter = await createSaleReturn(
        runtime,
        input({
          scope: scope('CRN'),
          acCode: 'ICUST',
          acName: 'C1 PUNE',
          interState: true,
          taxRatePct: 3,
          taxCode: '10',
        }),
        [LOOSE_X],
      );
      expect(await register('CRN', inter.vchNo)).toEqual([
        { ...common, party: 'C1 PUNE', sr: 3, type: 'IGST', prc: 3, amt: 387 },
      ]);
    });

    it("the import does not hand the bill's tax to the return (tIsuNo_KeyDown, TR_SALE_RTN.cs:16521-16709)", async () => {
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE","AC_NAME","TAX_PRC","TAX_CODE")
         VALUES ($1,$2,$3,$4,'SAL','00001',$5::date,$5::timestamp,'CUST','C1 RAMESH',3,'10')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      const bill = await saleForReturn(runtime, {
        scope: scope('SAL'),
        origVchNo: 1,
        origBook: 'SAL',
      });
      expect(bill).not.toHaveProperty('taxRatePct');
      expect(bill).toMatchObject({ acCode: 'CUST', interState: false });
    });
  });
});
