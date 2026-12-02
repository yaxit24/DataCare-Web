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

    it('the serial follows BAR_DETL of the product and tag type, and two rows take two numbers (:4680-4719)', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO","VCH_SRNO","TAG_SRNO","PR_CODE","TAG_TYPE")
         VALUES ($1,$2,$3,$4,'TOP','00001',1,'ORG','ORG00007',70,7,'OR','G')`,
        TENANT,
        CO,
        LC,
        YEAR,
      );
      const saved = await createSaleReturn(runtime, input(), [TYPED_X, TYPED_X]);
      const lines = await detail(voucher(saved.vchNo));
      expect(lines.map((l) => [l.tag, l.srno])).toEqual([
        ['ORG00008', 8],
        ['ORG00009', 9],
      ]);
      expect(new Set(lines.map((l) => l.id)).size).toBe(2);
    });

    it("'N' keeps a typed line loose, as clearing the desktop's cell does: no tag, no BAR rows (:13901, :14330)", async () => {
      const saved = await createSaleReturn(runtime, input(), [LOOSE_X]);
      const vchNo = voucher(saved.vchNo);
      expect((await detail(vchNo)).map((l) => [l.tag, l.id])).toEqual([['N', 0]]);
      expect(await ofVoucher('BAR_DATA', 'SRT', vchNo)).toHaveLength(0);
      expect(await ofVoucher('BAR_DETL', 'SRT', vchNo)).toHaveLength(0);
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
});
