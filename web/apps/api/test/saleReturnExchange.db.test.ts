import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createSaleReturn,
  deleteSaleReturn,
  editSaleReturn,
  getSaleReturn,
  saleForReturn,
  type SaleReturnInput,
} from '../src/modules/sales/salesReturn.js';
import { tagAvailable } from '../src/modules/stock/stock.js';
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
const round2 = (n: number) => Math.round(n * 100) / 100;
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
    order = '1',
  ) =>
    rows<T>(
      `SELECT ${columns} FROM "${table}" x WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY ${order}`,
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

    it("B222: the line's TAX_PRC is its own Tax% cell, not the voucher's rate; RTN_IT_TAX_AMT is never written", async () => {
      // A taxed return on the T book: the header carries 3%, an imported or typed line's Tax% cell is blank
      // (TR_SALE_RTN.cs:16614-16623: filled from the sold line only when its TAX_PRC is 0) and the save writes the
      // cell (:14470). The desktop has no RTN_IT_TAX_AMT write (MS_UPDATE turns NULL into 0).
      const taxed = await createSaleReturn(
        runtime,
        input({ scope: scope('CRN'), taxRatePct: 3, taxCode: '10' }),
        [LOOSE_X, { ...LOOSE_X, taxPct: 3 }],
      );
      const lineTax = (book: string, vchNo: number) =>
        ofVoucher(
          'SL_DETL_RTN',
          book,
          voucher(vchNo),
          `"TAX_PRC"::float prc,"RTN_IT_TAX_AMT"::float amt`,
          '"SR_NO"',
        );
      expect(await lineTax('CRN', taxed.vchNo)).toEqual([
        { prc: 0, amt: 0 },
        { prc: 3, amt: 0 },
      ]);
      const [h] = await ofVoucher(
        'SL_DATA',
        'CRN',
        voucher(taxed.vchNo),
        `"TAX_PRC"::float prc,"TAX_AMT"::float tax`,
      );
      expect(h).toEqual({ prc: 3, tax: 774 });
      // A reopened row keeps its stored cell (:10415).
      const reopened: any = await getSaleReturn(runtime, scope('CRN'), voucher(taxed.vchNo));
      expect(reopened.lines.map((line: any) => line.taxPct)).toEqual([0, 3]);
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

  describe('B214: a returned item typed without a tag becomes a new tag (TR_SALE_RTN.cs:3788, :4596-4722)', () => {
    /** Line X typed with a blank tag, as the desktop's Receive Item grid takes it. */
    const TYPED_X: SaleLineInput = { ...LOOSE_X, tagNo: '' };
    const detail = (vchNo: string) =>
      ofVoucher(
        'SL_DETL_RTN',
        'SRT',
        vchNo,
        `"TAG_NO" tag,"TAG_SRNO"::int srno,"VCH_SRNO"::float id,"PR_CODE" pr,"TAG_TYPE" type,"RATE_TYPE" rate,"IT_TYPE" it`,
        '"SR_NO"',
      );

    it('verify: ORG 1 pc 2 g without a tag is tag ORG00001, with BAR_DATA, BAR_DETL and a tagged MAIN_STOCK row', async () => {
      const saved = await createSaleReturn(runtime, input(), [TYPED_X]);
      const vchNo = voucher(saved.vchNo);
      // NewTagNo: PR_CODE 'OR' + IT_TYPE 'G' + the first serial of OR/G, 00001 (:4683-4722).
      const [line] = await detail(vchNo);
      expect(line).toEqual({
        tag: 'ORG00001',
        srno: 1,
        id: line!.id,
        pr: 'OR',
        type: 'G',
        rate: 'G',
        it: 'G',
      });
      expect(line!.id).toBeGreaterThan(0);
      expect(
        await ofVoucher(
          'MAIN_STOCK',
          'SRT',
          vchNo,
          `"TAG_NO" tag,"VCH_SRNO"::float id,"TR_TYPE" tr,"ITM_SIGN" sign,"ITM_NWT"::float nwt`,
        ),
      ).toEqual([{ tag: 'ORG00001', id: line!.id, tr: 'I', sign: '+', nwt: 2 }]);
      expect(
        await ofVoucher(
          'BAR_DATA',
          'SRT',
          vchNo,
          `"STK_IT_CODE" stk,"DATA_TRFR" trfr,"MAIN_USER" usr,"VCH_DATE"::text vch_date`,
        ),
      ).toEqual([{ stk: '', trfr: 'N', usr: 'counter', vch_date: DAY }]);
      expect(
        await ofVoucher(
          'BAR_DETL',
          'SRT',
          vchNo,
          `"TAG_NO" tag,"ENTRY_TYPE" entry,"INOUT_TYPE" io,"BOOK_NAME" book,"VCH_TYPE" vt,"SR_NO"::int sr,
           "IT_CODE" item,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,
           "KR_FINE"::float kr_fine,"ITM_RATE"::float rate,"ITM_AMT"::float amt,"TAG_SRNO"::int srno,
           "VCH_SRNO"::float id,"PR_CODE" pr,"TAG_TYPE" type,"RATE_TYPE" rt,"IT_TYPE" it,"APR_ISU" apr,
           "EMP_ISU" emp,"DATA_TYPE" dt,"AC_CODE" ac`,
        ),
      ).toEqual([
        {
          tag: 'ORG00001',
          entry: 'P',
          io: 'I',
          book: 'SALES RETURNE',
          vt: 'GSRTN',
          sr: 1,
          item: 'ORG',
          pcs: 1,
          gwt: 2,
          nwt: 2,
          fine: 2,
          kr_fine: 2,
          rate: 0,
          amt: 0,
          srno: 1,
          id: line!.id,
          pr: 'OR',
          type: 'G',
          rt: 'G',
          it: 'G',
          apr: 'N',
          emp: 'N',
          dt: 'A',
          ac: 'CUST',
        },
      ]);
      // The returned piece is in stock again by its tag, so it can be sold or scanned (Tag Stock, the tag helps).
      await expect(
        tagAvailable(runtime, TENANT, {
          CO_CODE: CO,
          LC_CODE: LC,
          TAG_NO: 'ORG00001',
          VCH_SRNO: line!.id,
          IT_CODE: 'ORG',
        }),
      ).resolves.toBe(true);
    });

    it('the serial follows the last tag of the product and tag type, and two rows take two numbers (:4680-4719)', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO","VCH_SRNO","TAG_SRNO","PR_CODE","TAG_TYPE")
         VALUES ($1,$2,$3,$4,'TOP','00001',1,'ORG','ORG00007',70,7,'OR','G')`,
        TENANT,
        CO,
        LC,
        YEAR,
      );
      // Every saved tag has its SRNO_MAST row (B235); a company that has a type reads the last number there (:4600-4603).
      await sql(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
         VALUES ($1,$2,$3,'000070','70','ORG00007','ORG')`,
        TENANT,
        CO,
        LC,
      );
      const saved = await createSaleReturn(runtime, input(), [TYPED_X, TYPED_X]);
      const lines = await detail(voucher(saved.vchNo));
      expect(lines.map((l) => [l.tag, l.srno])).toEqual([
        ['ORG00008', 8],
        ['ORG00009', 9],
      ]);
      expect(new Set(lines.map((l) => l.id)).size).toBe(2);
    });

    it('B364: a company without a type reads BAR_DETL, one with a type SRNO_MAST, P too (:4600-4607)', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO","VCH_SRNO","TAG_SRNO","PR_CODE","TAG_TYPE")
         VALUES ($1,$2,$3,$4,'TOP','00001',1,'ORG','ORG00007',70,7,'OR','G')`,
        TENANT,
        CO,
        LC,
        YEAR,
      );
      // ORG00011 was taken off its voucher: only its SRNO_MAST row is left.
      await sql(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
         VALUES ($1,$2,$3,'000070','70','ORG00007','ORG'),($1,$2,$3,'000074','74','ORG00011','ORG')`,
        TENANT,
        CO,
        LC,
      );
      try {
        for (const [type, tag] of [
          ['', 'ORG00008'],
          ['P', 'ORG00012'],
          ['A', 'ORG00013'],
        ] as const) {
          await sql(`UPDATE "CO_MAST" SET "CO_TYPE"=$2 WHERE tenant_id=$1`, TENANT, type);
          const saved = await createSaleReturn(runtime, input(), [TYPED_X]);
          const [made] = await detail(voucher(saved.vchNo));
          expect([type, made!.tag]).toEqual([type, tag]);
        }
      } finally {
        await sql(`UPDATE "CO_MAST" SET "CO_TYPE"='A' WHERE tenant_id=$1`, TENANT);
      }
    });

    it("'N' keeps a typed line loose, with its own BAR_DETL 'N' row and id, as a TagNo cell 'N' does (:13895-13979)", async () => {
      const saved = await createSaleReturn(runtime, input(), [LOOSE_X]);
      const vchNo = voucher(saved.vchNo);
      const [line] = await detail(vchNo);
      expect(line).toMatchObject({ tag: 'N', srno: 0 });
      expect(line!.id).toBeGreaterThan(0);
      expect(await ofVoucher('BAR_DATA', 'SRT', vchNo)).toHaveLength(1);
      expect(
        await ofVoucher(
          'BAR_DETL',
          'SRT',
          vchNo,
          `"TAG_NO" tag,"ENTRY_TYPE" entry,"VCH_SRNO"::float id`,
        ),
      ).toEqual([{ tag: 'N', entry: 'P', id: line!.id }]);
      // A reopened loose line comes back as 'N', so saving it unchanged keeps it loose.
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(reopened.lines.map((l: any) => l.tagNo)).toEqual(['N']);
    });

    it('an edit keeps the tag the voucher made, and rewrites the same rows when nothing changed', async () => {
      const saved = await createSaleReturn(runtime, input(), [TYPED_X]);
      const vchNo = voucher(saved.vchNo);
      const tables = ['SL_DETL_RTN', 'MAIN_STOCK', 'BAR_DATA', 'BAR_DETL'];
      const state = async () =>
        Object.fromEntries(
          await Promise.all(
            tables.map(
              async (t) =>
                [
                  t,
                  await ofVoucher(
                    t,
                    'SRT',
                    vchNo,
                    `to_jsonb(x) - 'row_id' r`,
                    `(to_jsonb(x) - 'row_id')::text`,
                  ),
                ] as const,
            ),
          ),
        );
      const before = await state();
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(reopened.lines[0]).toMatchObject({ tagNo: 'ORG00001', tagSrNo: 1 });
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        reopened.lines,
        vchNo,
        reopened.version,
      );
      expect(await state()).toEqual(before);
    });

    it('a new tag sold since refuses the edit and the delete of its return (fail-closed)', async () => {
      const saved = await createSaleReturn(runtime, input(), [TYPED_X]);
      const vchNo = voucher(saved.vchNo);
      const [line] = await detail(vchNo);
      // A later sale of ORG00001.
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE")
         VALUES ($1,$2,$3,$4,'SAL','00002',$5::date,$5::timestamp,'CUST')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_NWT","NET_AMT")
         VALUES ($1,$2,$3,$4,'SAL','00002',1,$5::date,'CUST','ORG','ORG00001',$6,2,12900)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
        line!.id,
      );
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      await expect(
        editSaleReturn(
          runtime,
          { ...input(), ...reopened, scope: scope('SRT') },
          reopened.lines,
          vchNo,
          reopened.version,
        ),
      ).rejects.toThrow('sales return cannot be edited — returned tag ORG00001 was sold again');
      await expect(
        deleteSaleReturn(runtime, { scope: scope('SRT'), vchNo, deleteUser: 'counter' }),
      ).rejects.toThrow('sales return cannot be deleted — returned tag ORG00001 was sold again');
      expect(await ofVoucher('BAR_DETL', 'SRT', vchNo)).toHaveLength(1);
    });

    it('a delete removes the new tag with its voucher (TR_SALE_RTN.cs:15089-15102)', async () => {
      const saved = await createSaleReturn(runtime, input(), [TYPED_X]);
      const vchNo = voucher(saved.vchNo);
      await deleteSaleReturn(runtime, { scope: scope('SRT'), vchNo, deleteUser: 'counter' });
      for (const table of ['SL_DETL_RTN', 'MAIN_STOCK', 'BAR_DATA', 'BAR_DETL'])
        expect(await ofVoucher(table, 'SRT', vchNo)).toHaveLength(0);
    });
  });

  describe('G202: an exchange is one voucher (TR_SALE_RTN.cs:12960, :13030, :16381-16429)', () => {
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
    /** The item taken back: line X typed without a tag, so it is the new tag ORG00001 (B214). */
    const BACK: SaleLineInput = { ...LOOSE_X, tagNo: '' };
    const PREFIX = `${CO}${LC}${YEAR}SRT`;
    const header = (book: string, vchNo: string) =>
      ofVoucher(
        'SL_DATA',
        book,
        vchNo,
        `"NET_AMT"::float net,"RTN_NET_AMT"::float rtn_net,"TOT_AMT"::float tot,"RTN_TOT_AMT"::float rtn_tot,
         "CASH_AMT"::float cash,"RTN_CASH_AMT"::float rtn_cash,"BILL_OS"::float os,"RTN_BILL_OS"::float rtn_os,
         "TAX_AMT"::float tax,"CGST_TAX"::float cgst,"SGST_TAX"::float sgst,"DISC_AMT"::float disc,
         "LBR_AMT"::float lbr,"OTH_AMT"::float oth`,
      );
    const ledger = (book: string, vchNo: string) =>
      ofVoucher(
        'AC_DATA',
        book,
        vchNo,
        `"LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,"PARTY_AC_CODE" party,
         "BILL_NO" bill,"HD_VCH_NO" hd,"MAIN_USER" usr,"IT_TYPE" it,"SIGN" sign`,
        '"LEDR_KEY"',
      );
    const counts = async (book: string, vchNo: string) =>
      Object.fromEntries(
        await Promise.all(
          [
            'SL_DATA',
            'SL_DETL',
            'SL_DETL_RTN',
            'MAIN_STOCK',
            'AC_DATA',
            'ROJ_MEL_DATA',
            'TAX_DATA',
            'BILL_OS_DATA',
            'BAR_DATA',
            'BAR_DETL',
          ].map(async (table) => [table, (await ofVoucher(table, book, vchNo)).length] as const),
        ),
      );

    it('verify: 046/00002, 1 pc 4 g out and 1 pc 2 g back with cash 6,450, is Payment 6,450 and the desktop rows', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [GIVEN], cashAmt: 6450 }),
        [BACK],
      );
      expect(saved.totals).toMatchObject({
        side: 'payment',
        issuedNet: 6450,
        returnedNet: 12900,
        net: 6450,
        tax: 0,
        total: 6450,
      });
      const vchNo = voucher(saved.vchNo);
      // The table counts of the desktop voucher (WIN2-BATCH-3 G202): SL_DETL 1, SL_DETL_RTN 1, MAIN_STOCK 2, AC_DATA 6,
      // ROJ_MEL_DATA 2; with the new tag of the item taken back, BAR_DATA 1 and BAR_DETL 1 (B214).
      expect(await counts('SRT', vchNo)).toEqual({
        SL_DATA: 1,
        SL_DETL: 1,
        SL_DETL_RTN: 1,
        MAIN_STOCK: 2,
        AC_DATA: 6,
        ROJ_MEL_DATA: 2,
        TAX_DATA: 0,
        BILL_OS_DATA: 0,
        BAR_DATA: 1,
        BAR_DETL: 1,
      });
      // SL_DATA NET_AMT 6450, RTN_NET_AMT 12900, RTN_TOT_AMT 6450, RTN_CASH_AMT 6450 (:12623, :12707, :12789, :12801);
      // LBR_AMT is the top grid's labour total (:12671).
      expect((await header('SRT', vchNo))[0]).toEqual({
        net: 6450,
        rtn_net: 12900,
        tot: 0,
        rtn_tot: 6450,
        cash: 0,
        rtn_cash: 6450,
        os: 0,
        rtn_os: 0,
        tax: 0,
        cgst: 0,
        sgst: 0,
        disc: 0,
        lbr: 450,
        oth: 0,
      });
      expect(
        await ofVoucher(
          'SL_DETL',
          'SRT',
          vchNo,
          `"ENTRY_TYPE" entry,"INOUT_TYPE" io,"SR_NO"::int sr,"IT_CODE" item,"ITM_REMARK" remark,"TAG_NO" tag,
           "ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"ITM_RATE"::float rate,
           "ITM_AMT"::float amt,"LBR_RATE"::float lrate,"LBR_AMT"::float lbr,"NET_AMT"::float net,
           "IT_TYPE" it,"PR_CODE" pr,"RATE_TYPE" rt,"KR_NET_WT"::float kr_nwt,"BAG_WT"::float bag,
           "ORD_TAG_STK_ADD" ord,"VCH_SRNO"::float id,"KR_FINE"::float kr_fine,"LBR_TYPE" lt`,
        ),
      ).toEqual([
        {
          entry: 'C',
          io: 'I',
          sr: 1,
          item: 'ORG',
          remark: 'GOLD ORNAMETNS',
          tag: 'N',
          pcs: 1,
          gwt: 4,
          nwt: 4,
          rate: 1500,
          amt: 6000,
          lrate: 112.5,
          lbr: 450,
          net: 6450,
          it: 'G',
          pr: 'OR',
          rt: 'G',
          kr_nwt: 4,
          bag: 0,
          ord: 'N',
          id: 0,
          // KrNwt = GrWt - KrOthWt and, with no karigar touch, KrFine = KrNwt (CommPassTotal :6687, :6784).
          kr_fine: 4,
          lt: 'N',
        },
      ]);
      const [back] = await ofVoucher(
        'SL_DETL_RTN',
        'SRT',
        vchNo,
        `"ENTRY_TYPE" entry,"INOUT_TYPE" io,"TAG_NO" tag,"ITM_GWT"::float gwt,"NET_AMT"::float net`,
      );
      expect(back).toEqual({ entry: 'P', io: 'I', tag: 'ORG00001', gwt: 2, net: 12900 });
      // SaleReturn_Stk: SR_NO 1 'O' '-' for the item given, SR_NO 2 'I' '+' for the one taken back (Ac_Stock.cs:245, :247).
      expect(
        await ofVoucher(
          'MAIN_STOCK',
          'SRT',
          vchNo,
          `"SR_NO"::int sr,"ISR_NO"::int isr,"TR_TYPE" tr,"ITM_SIGN" sign,"IT_CODE" item,"TAG_NO" tag,
           "ITM_NWT"::float nwt,"NET_AMT"::float net,"ITM_QTY"::float qty,"ITM_WEST"::float west,"KR_NWT"::float kr_nwt`,
          '"SR_NO"',
        ),
      ).toEqual([
        {
          sr: 1,
          isr: 1,
          tr: 'O',
          sign: '-',
          item: 'ORG',
          tag: 'N',
          nwt: 4,
          net: 6450,
          qty: 1,
          west: 0,
          kr_nwt: 4,
        },
        {
          sr: 2,
          isr: 1,
          tr: 'I',
          sign: '+',
          item: 'ORG',
          tag: 'ORG00001',
          nwt: 2,
          net: 12900,
          qty: 1,
          west: 0,
          kr_nwt: 2,
        },
      ]);
      // SaleReturn_Ledr: party Cr 12,900 / SALE_AC Dr (01/02 + line), party Dr 6,450 / SALE_AC Cr (10/11 + line), party Dr
      // 6,450 / cash Cr (24/25) (Ac_Ledr.cs:1324-1327, :1345-1348, :1373-1376), with the desktop keys `...01         1`.
      const line1 = '         1';
      // BILL_NO of a return is blank on the header (TR_SALE_RTN.cs:12744), and so on its legs (Ac_Ledr.cs:1353-1384).
      const common = { bill: '', hd: '00001', usr: 'counter', it: 'A', sign: '' };
      expect(await ledger('SRT', vchNo)).toEqual([
        {
          ...common,
          k: `${PREFIX}0000101${line1}`,
          ac: 'CUST',
          ld: 'SALEAC',
          dr: 0,
          cr: 12900,
          party: 'CUST',
          bill: '',
        },
        {
          ...common,
          k: `${PREFIX}0000102${line1}`,
          ac: 'SALEAC',
          ld: 'CUST',
          dr: 12900,
          cr: 0,
          party: '',
          bill: '',
        },
        {
          ...common,
          k: `${PREFIX}0000110${line1}`,
          ac: 'CUST',
          ld: 'SALEAC',
          dr: 6450,
          cr: 0,
          party: 'CUST',
          bill: '',
        },
        {
          ...common,
          k: `${PREFIX}0000111${line1}`,
          ac: 'SALEAC',
          ld: 'CUST',
          dr: 0,
          cr: 6450,
          party: '',
          bill: '',
        },
        {
          ...common,
          k: `${PREFIX}0000124`,
          ac: 'CUST',
          ld: 'CASH',
          dr: 6450,
          cr: 0,
          party: 'CUST',
        },
        { ...common, k: `${PREFIX}0000125`, ac: 'CASH', ld: 'CUST', dr: 0, cr: 6450, party: '' },
      ]);
      // SaleReturn_RojMel on a book that is not a tax invoice: the line taken back Dr 12,900 and the line given Cr 6,450,
      // both SIGN '-' (Ac_Rojmel.cs:590, :594); RTN_BILL_OS 0 writes no party row (:586), cash none.
      expect(
        await ofVoucher(
          'ROJ_MEL_DATA',
          'SRT',
          vchNo,
          `"LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,"IT_TYPE" it,"SIGN" sign,
           "ITM_GWT"::float gwt,"IT_DESC" descr,"AC_NAME" name,"ITM_FINE"::float fine`,
          '"LEDR_KEY"',
        ),
      ).toEqual([
        {
          k: `${PREFIX}0000102${line1}`,
          ac: 'SALEAC',
          ld: 'CUST',
          dr: 12900,
          cr: 0,
          it: 'G',
          sign: '-',
          gwt: 2,
          descr: 'GOLD ORNAMETNS',
          name: 'C1 RAMESH',
          fine: 0,
        },
        {
          k: `${PREFIX}0000104${line1}`,
          ac: 'CUST',
          ld: 'SALEAC',
          dr: 0,
          cr: 6450,
          it: 'G',
          sign: '-',
          gwt: 4,
          descr: 'GOLD ORNAMETNS',
          name: 'C1 RAMESH',
          fine: 0,
        },
      ]);
    });

    it('the customer pays the difference on the Received side: no tax, sale columns, BILL_OS_DATA and the 22/23 legs', async () => {
      const DEAR: SaleLineInput = { ...GIVEN, rate: 4888.5 }; // 4 x 4,888.5 = 19,554 + 450 = 20,004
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
      // 20,004 given, 12,900 back: Received 7,104, with no tax even on the tax-invoice book (:16408-16419).
      expect(saved.totals).toMatchObject({ side: 'received', net: 7104, tax: 0, total: 7104 });
      const vchNo = voucher(saved.vchNo);
      expect((await header('CRN', vchNo))[0]).toMatchObject({
        net: 20004,
        rtn_net: 12900,
        tot: 7104,
        rtn_tot: 0,
        cash: 5000,
        rtn_cash: 0,
        os: 2104,
        rtn_os: 0,
        tax: 0,
      });
      // BILL_OS_DATA when the Received column has a total (TR_SALE_RTN.cs:13194-13372): BILL_AMT 7,104,
      // REC_AMT = 7,104 - (2,104 + 0) = 5,000.
      expect(
        await ofVoucher(
          'BILL_OS_DATA',
          'CRN',
          vchNo,
          `"BILL_AMT"::float bill,"REC_AMT"::float rec,"KASAR_AMT"::float ksr,"ENTRY_TYPE" entry,"BILL_DBCD" book,
           "BILL_NO" no,"BILL_SRNO"::int sr,"AC_CODE" ac`,
        ),
      ).toEqual([
        { bill: 7104, rec: 5000, ksr: 0, entry: 'O', book: 'CRN', no: vchNo, sr: 1, ac: 'CUST' },
      ]);
      const prefix = `${CO}${LC}${YEAR}CRN${vchNo}`;
      expect(
        (await ledger('CRN', vchNo)).map((l) => [l.k.slice(prefix.length), l.ac, l.dr, l.cr]),
      ).toEqual([
        ['01         1', 'CUST', 0, 12900],
        ['02         1', 'SALEAC', 12900, 0],
        ['10         1', 'CUST', 20004, 0],
        ['11         1', 'SALEAC', 0, 20004],
        ['22', 'CUST', 0, 5000],
        ['23', 'CASH', 5000, 0],
      ]);
      // A tax-invoice book: Sales_Rtn_GST writes the code's rows with no tax (it has no TAX_AMT condition, Ac_Tax.cs:191-193),
      // with RTN_NET_AMT 12,900 and RTN_TOT_AMT 0.
      expect(
        await ofVoucher(
          'TAX_DATA',
          'CRN',
          vchNo,
          `"SR_NO"::int sr,"TAX_AMT"::float amt,"NET_AMT"::float net,"TOT_AMT"::float tot`,
          '"SR_NO"',
        ),
      ).toEqual([
        { sr: 1, amt: 0, net: 12900, tot: 0 },
        { sr: 2, amt: 0, net: 12900, tot: 0 },
      ]);
      // The day book of a tax-invoice book: party Dr RTN_NET_AMT 'RTN - ' (:588), the open BILL_OS Dr (:592) and the
      // line given Cr (:594); no GST row without tax.
      expect(
        (
          await ofVoucher(
            'ROJ_MEL_DATA',
            'CRN',
            vchNo,
            `"LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,"AC_NAME" name`,
            '"LEDR_KEY"',
          )
        ).map((r) => [r.k.slice(prefix.length), r.ac, r.ld, r.dr, r.cr, r.name]),
      ).toEqual([
        ['02', 'CUST', 'CTRL', 12900, 0, 'RTN - C1 RAMESH'],
        ['03', 'CUST', 'CTRL', 2104, 0, ''],
        ['04         1', 'CUST', 'SALEAC', 0, 20004, 'C1 RAMESH'],
      ]);
    });

    it('a taxed exchange on the tax-invoice book taxes the Payment net and reverses it in the register and legs 12/13', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ scope: scope('CRN'), taxRatePct: 3, taxCode: '10', issuedLines: [GIVEN] }),
        [LOOSE_X],
      );
      // Payment 6,450 at 3%: tax 193.50, total round(6,643.50, 0) = 6,644 (half to even).
      expect(saved.totals).toMatchObject({ side: 'payment', net: 6450, tax: 193.5, total: 6644 });
      const vchNo = voucher(saved.vchNo);
      expect((await header('CRN', vchNo))[0]).toMatchObject({
        rtn_net: 12900,
        rtn_tot: 6644,
        rtn_os: 6644,
        tax: 193.5,
        cgst: 96.75,
        sgst: 96.75,
      });
      const legs = await ledger('CRN', vchNo);
      const prefix = `${CO}${LC}${YEAR}CRN${vchNo}`;
      // Leg 12 names no party (Ac_Ledr.cs:1349 selects '' for PARTY_AC_CODE).
      expect(
        legs
          .filter((l) => ['12', '13'].includes(l.k.slice(prefix.length)))
          .map((l) => [l.ac, l.ld, l.dr, l.cr, l.party]),
      ).toEqual([
        ['CUST', 'GSTLED', 0, 193.5, ''],
        ['GSTLED', 'CUST', 193.5, 0, ''],
      ]);
      expect(
        await ofVoucher(
          'TAX_DATA',
          'CRN',
          vchNo,
          `"SR_NO"::int sr,"TAX_AMT"::float amt,"NET_AMT"::float net,"TOT_AMT"::float tot`,
          '"SR_NO"',
        ),
      ).toEqual([
        { sr: 1, amt: 96.75, net: 12900, tot: 6644 },
        { sr: 2, amt: 96.75, net: 12900, tot: 6644 },
      ]);
      const sums = legs.reduce((t, l) => ({ dr: t.dr + l.dr, cr: t.cr + l.cr }), { dr: 0, cr: 0 });
      expect(round2(sums.dr)).toBe(round2(sums.cr));
    });

    it('a tag handed out must be in stock, goes out with the voucher and comes back when the voucher is deleted', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","PR_CODE","RATE_TYPE","KR_TOUCH","KR_FINE","EMP_ISU")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00007',77,1,4,4,4,'OR','G',91.6,3.664,'N')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00007',77,'+',1,4,4)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      const tag = { CO_CODE: CO, LC_CODE: LC, TAG_NO: 'ORG00007', VCH_SRNO: 77, IT_CODE: 'ORG' };
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [{ ...GIVEN, tagNo: 'ORG00007' }], cashAmt: 6450 }),
        [LOOSE_X],
      );
      const vchNo = voucher(saved.vchNo);
      const [row] = await ofVoucher(
        'SL_DETL',
        'SRT',
        vchNo,
        `"TAG_NO" tag,"VCH_SRNO"::float id,"KR_TOUCH"::float kr_touch,"KR_FINE"::float kr_fine`,
      );
      expect(row).toEqual({ tag: 'ORG00007', id: 77, kr_touch: 91.6, kr_fine: 3.664 });
      await expect(tagAvailable(runtime, TENANT, tag)).resolves.toBe(false);
      // The same tag again while it is out: the shared tag check refuses it.
      await expect(
        createSaleReturn(runtime, input({ issuedLines: [{ ...GIVEN, tagNo: 'ORG00007' }] }), [
          LOOSE_X,
        ]),
      ).rejects.toThrow('tag not available for issue: ORG00007');
      await deleteSaleReturn(runtime, { scope: scope('SRT'), vchNo, deleteUser: 'counter' });
      await expect(tagAvailable(runtime, TENANT, tag)).resolves.toBe(true);
      expect(await ofVoucher('SL_DETL', 'SRT', vchNo)).toHaveLength(0);
    });

    it('B235 follow-up: the delete removes the SRNO_MAST row of each issued tag by VCH_SRNO + TAG_NO; the save and the counter are untouched (NextDm TR_SALE_RTN.cs:14959)', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","PR_CODE","RATE_TYPE","EMP_ISU")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00007',77,1,4,4,4,'OR','G','N')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00007',77,'+',1,4,4)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      // The issued tag's row, another tag's row, and the web's counter (blank TAG_NO).
      await sql(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
         VALUES ($1,$2,$3,'000077','77','ORG00007','ORG'),($1,$2,$3,'000088','88','ORG00008','ORG'),
                ($1,$2,$3,'120','0',NULL,NULL)`,
        TENANT,
        CO,
        LC,
      );
      const serials = () =>
        rows(
          `SELECT "TAG_SRNO" s,"VCH_SRNO" id,"TAG_NO" tag FROM "SRNO_MAST"
            WHERE tenant_id=$1 AND coalesce("TAG_NO",'')<>'' ORDER BY "TAG_SRNO"`,
          TENANT,
        );
      const counter = () =>
        rows(
          `SELECT "TAG_SRNO" s FROM "SRNO_MAST" WHERE tenant_id=$1 AND coalesce("TAG_NO",'')=''`,
          TENANT,
        );
      const all = [
        { s: '000077', id: '77', tag: 'ORG00007' },
        { s: '000088', id: '88', tag: 'ORG00008' },
      ];
      // The issued grid also holds a loose line (TAG_NO 'N', shown blank, :10175-10178): it matches nothing.
      const saved = await createSaleReturn(
        runtime,
        input({
          issuedLines: [
            { ...GIVEN, tagNo: 'ORG00007' },
            { ...GIVEN, tagNo: 'N' },
          ],
        }),
        [LOOSE_X],
      );
      const vchNo = voucher(saved.vchNo);
      // The save has no per-tag SRNO_MAST statement (the counter only hands out the loose lines' ids).
      expect(await serials()).toEqual(all);
      const counterAfterSave = await counter();
      expect(counterAfterSave).toHaveLength(1);
      await deleteSaleReturn(runtime, { scope: scope('SRT'), vchNo, deleteUser: 'counter' });
      // :14959, per SL_DETL row: DELETE FROM SRNO_MAST WHERE VCH_SRNO = col 29 (77) AND TAG_NO = col 1 (ORG00007).
      expect(await serials()).toEqual([all[1]]);
      expect(await counter()).toEqual(counterAfterSave);
    });

    it('a reopened exchange saved unchanged rewrites the same rows', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({
          issuedLines: [GIVEN, { ...GIVEN, netWt: 1, grossWt: 1, otherAmount: 25 }],
          cashAmt: 1000,
        }),
        [BACK],
      );
      const vchNo = voucher(saved.vchNo);
      const tables = [
        'SL_DATA',
        'SL_DETL',
        'SL_DETL_RTN',
        'MAIN_STOCK',
        'AC_DATA',
        'ROJ_MEL_DATA',
        'BAR_DETL',
      ];
      const state = async () =>
        Object.fromEntries(
          await Promise.all(
            tables.map(
              async (t) =>
                [
                  t,
                  await ofVoucher(
                    t,
                    'SRT',
                    vchNo,
                    `to_jsonb(x) - 'row_id' r`,
                    `(to_jsonb(x) - 'row_id')::text`,
                  ),
                ] as const,
            ),
          ),
        );
      const before = await state();
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(reopened.issuedLines).toHaveLength(2);
      expect(reopened.issuedLines[0]).toMatchObject({
        itCode: 'ORG',
        tagNo: '',
        netWt: 4,
        metalAmount: 6000,
      });
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        reopened.lines,
        vchNo,
        reopened.version,
      );
      expect(await state()).toEqual(before);
    });

    it('the desktop return has no bill discount: a discount is refused and nothing is written', async () => {
      await expect(
        createSaleReturn(runtime, input({ discountAmount: 100 }), [LOOSE_X]),
      ).rejects.toThrow('A sales return has no bill discount: TR_SALE_RTN saves DISC_AMT 0');
      expect(
        await rows(`SELECT 1 FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT'`, TENANT),
      ).toHaveLength(0);
    });

    it('empty grids are "Please Insert Item Value and try"; items given only are paid on the Received side', async () => {
      await expect(createSaleReturn(runtime, input({ issuedLines: [] }), [])).rejects.toThrow(
        'Please Insert Item Value and try',
      );
      const given = await createSaleReturn(runtime, input({ issuedLines: [GIVEN] }), []);
      expect(given.totals).toMatchObject({ side: 'received', net: 6450, total: 6450 });
    });
  });

  describe('B222, B223: the returned line and its day book as the desktop writes them (Win(2) R3)', () => {
    /** Bill 026/00004 line 2 of R3 as the sale stored it: ORG loose, 2 g at 6,000, labour G 450 = 900, counter 001. */
    const sellR3 = async () => {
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
           "AC_CODE","IT_CODE","TAG_NO","TBL_CODE","DESIGN_NO","ITM_SIZE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "KR_TOUCH","KR_FINE","ITM_RATE","ITM_AMT","LBR_TYPE","LBR_RATE","LBR_AMT","OTH_AMT","NET_AMT","TOT_AMT",
           "RATE_TYPE","IT_TYPE","PR_CODE")
         VALUES ($1,$2,$3,$4,'SAL','00004',1,1,$5::date,'CUST','ORG','N','001','D8','8',1,2,2,0,0,2,6000,12000,'G',
           450,900,0,12900,12900,'G','G','OR')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
    };
    /** The line the screen sends for that bill line (sale-return/page.tsx importedLine, tIsuNo_KeyDown :16562-16641). */
    const IMPORTED: SaleLineInput = {
      itCode: 'ORG',
      tagNo: 'N',
      pcs: 1,
      grossWt: 2,
      netWt: 2,
      fineWt: 2,
      rate: 6000,
      metalAmount: 12000,
      labourType: 'G' as SaleLineInput['labourType'],
      labourRate: 450,
      tagLabourRate: 450,
      tagLabourAmount: 900,
      remark: 'GOLD ORNAMETNS',
      tblCode: '001',
      designNo: 'D8',
      itmSize: '8',
      rateType: 'G',
      prCode: 'OR',
      itType: 'G',
      tagType: 'G',
      oldSrNo: 1,
    };
    const returnedRow = (vchNo: string) =>
      ofVoucher(
        'SL_DETL_RTN',
        'SRT',
        vchNo,
        `"ENTRY_TYPE" entry,"INOUT_TYPE" io,"VCH_TYPE" vt,"TBL_CODE" tbl,"LBR_TYPE" lt,"LBR_RATE"::float lrate,
         "LBR_AMT"::float lbr,"TAG_LBR_RATE"::float tlrate,"TAG_LBR_AMT"::float tlbr,"TOT_AMT"::float tot,
         "NET_AMT"::float net,"RATE_TYPE" rt,"IT_TYPE" it,"TAG_TYPE" tt,"PR_CODE" pr,"ITM_REMARK" remark,
         "ITM_FINE"::float fine,"DESIGN_NO" design,"ITM_SIZE" size`,
      );

    it("the import brings the bill line's item name, counter, design, size, karigar fine, labour type and rate", async () => {
      await sellR3();
      const bill = await saleForReturn(runtime, {
        scope: scope('SRT'),
        origVchNo: 4,
        origBook: 'SAL',
      });
      expect(bill.lines[0]).toMatchObject({
        IT_CODE: 'ORG',
        TAG_NO: 'N',
        itemName: 'GOLD ORNAMETNS',
        tblCode: '001',
        designNo: 'D8',
        itmSize: '8',
        karigarTouch: 0,
        karigarFine: 2,
        labourCode: 'G',
        labourRate: 450,
        labourAmount: 900,
        metalAmount: 12000,
        totalAmount: 12900,
        rateType: 'G',
        itType: 'G',
        prCode: 'OR',
      });
    });

    it('verify R3: SL_DETL_RTN is ENTRY_TYPE P with the desktop columns; the day book is one line row, G, SIGN "-"', async () => {
      await sellR3();
      const saved = await createSaleReturn(
        runtime,
        input({ origVchNo: 4, origBook: 'SAL', cashAmt: 12900 }),
        [IMPORTED],
      );
      const vchNo = voucher(saved.vchNo);
      // Lite 046/00003 (WIN2-BATCH-7 C1-21; TR_SALE_RTN.cs:14299-14509).
      expect(await returnedRow(vchNo)).toEqual([
        {
          entry: 'P',
          io: 'I',
          vt: 'GSRTN',
          tbl: '001',
          lt: 'G',
          lrate: 450,
          lbr: 900,
          tlrate: 450,
          tlbr: 900,
          tot: 12900,
          net: 12900,
          rt: 'G',
          it: 'G',
          tt: 'G',
          pr: 'OR',
          remark: 'GOLD ORNAMETNS',
          fine: 2,
          design: 'D8',
          size: '8',
        },
      ]);
      // SaleReturn_Stk copies the design and size (Ac_Stock.cs:247; WIN2-BATCH-12 C8-03).
      expect(
        await ofVoucher(
          'MAIN_STOCK',
          'SRT',
          vchNo,
          `"DESIGN_NO" design,"ITM_SIZE" size,"TBL_CODE" tbl`,
        ),
      ).toEqual([{ design: 'D8', size: '8', tbl: '001' }]);
      // SaleReturn_RojMel on a book that is not type T (WIN2-BATCH-7 C1-22, Ac_Rojmel.cs:590): one row per line, Dr
      // NET_AMT, the item's IT_TYPE, SIGN '-', with pieces, weights, rate and labour; a cash refund writes no row and
      // RTN_BILL_OS 0 no party row (:586); no tax, no GST row (:608).
      expect(
        await ofVoucher(
          'ROJ_MEL_DATA',
          'SRT',
          vchNo,
          `"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,"IT_TYPE" it,"SIGN" sign,
           "ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"ITM_RATE"::float rate,"ITM_AMT"::float amt,
           "LBR_RATE"::float lrate,"LBR_AMT"::float lbr,"NET_AMT"::float net,"IT_DESC" descr,"IT_CODE" item`,
          '"LEDR_KEY"',
        ),
      ).toEqual([
        {
          ac: 'SALEAC',
          ld: 'CUST',
          dr: 12900,
          cr: 0,
          it: 'G',
          sign: '-',
          pcs: 1,
          gwt: 2,
          nwt: 2,
          rate: 6000,
          amt: 12000,
          lrate: 450,
          lbr: 900,
          net: 12900,
          descr: 'GOLD ORNAMETNS',
          item: 'ORG',
        },
      ]);
    });

    it('a typed line takes its name, product, rate type, item type and tag type from the item master', async () => {
      const saved = await createSaleReturn(runtime, input(), [LOOSE_X]);
      expect(await returnedRow(voucher(saved.vchNo))).toEqual([
        expect.objectContaining({
          entry: 'P',
          remark: 'GOLD ORNAMETNS',
          pr: 'OR',
          rt: 'G',
          it: 'G',
          tt: 'G',
          lt: 'N',
          tot: 12900,
          net: 12900,
          tlrate: 0,
          tlbr: 0,
        }),
      ]);
    });

    it("a line from the bill keeps the sold line's blank product and types; only a typed item reads the master (:16626-16632, :4172-4177)", async () => {
      // The sold line had no PR_CODE, RATE_TYPE or IT_TYPE; the item master has OR / G / G. The import copies the sold
      // columns as they are, so the returned row stays blank where the bill was.
      const fromBill: SaleLineInput = { ...LOOSE_X, oldSrNo: 1, prCode: '', rateType: '' };
      const saved = await createSaleReturn(runtime, input(), [fromBill]);
      expect(await returnedRow(voucher(saved.vchNo))).toEqual([
        expect.objectContaining({ pr: '', rt: '', it: '', tt: '' }),
      ]);
    });

    it('the LType of a line prices its labour: G on gross, a typed amount kept with its rate, both kept by an unchanged edit', async () => {
      // A returned line LType G at 450 on 2.5 g gross: round(2.5 x 450) = 1,125 (:4975-4993). An item given LType G
      // whose amount 450 was typed on 4 g: the rate given back is 112.5, kept as typed (:7104-7144).
      const saved = await createSaleReturn(
        runtime,
        input({
          issuedLines: [
            {
              itCode: 'ORG',
              pcs: 1,
              grossWt: 4,
              netWt: 4,
              rate: 1500,
              labourType: 'G' as SaleLineInput['labourType'],
              labourRate: 112,
              labourFixed: 450,
            },
          ],
        }),
        [{ ...LOOSE_X, grossWt: 2.5, labourType: 'G' as SaleLineInput['labourType'] }],
      );
      const vchNo = voucher(saved.vchNo);
      const labour = async () => ({
        back: await ofVoucher(
          'SL_DETL_RTN',
          'SRT',
          vchNo,
          `"LBR_TYPE" lt,"LBR_RATE"::float rate,"LBR_AMT"::float amt,"NET_AMT"::float net`,
        ),
        given: await ofVoucher(
          'SL_DETL',
          'SRT',
          vchNo,
          `"LBR_TYPE" lt,"LBR_RATE"::float rate,"LBR_AMT"::float amt,"NET_AMT"::float net`,
        ),
      });
      const before = await labour();
      expect(before).toEqual({
        back: [{ lt: 'G', rate: 450, amt: 1125, net: 13125 }],
        given: [{ lt: 'G', rate: 112, amt: 450, net: 6450 }],
      });
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(reopened.lines[0]).toMatchObject({ labourType: 'G', labourRate: 450 });
      expect(reopened.issuedLines[0]).toMatchObject({
        labourType: 'G',
        labourRate: 112,
        labourFixed: 450,
      });
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        reopened.lines,
        vchNo,
        reopened.version,
      );
      expect(await labour()).toEqual(before);
    });
  });
});
