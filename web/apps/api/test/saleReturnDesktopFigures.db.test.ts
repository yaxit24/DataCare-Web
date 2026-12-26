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
import {
  returnBillsTx,
  saleReturnEntryHelpsTx,
  tagDayRateTx,
} from '../src/modules/sales/saleReturnHelps.js';
import type { SaleReturnLineInput } from '../src/modules/sales/saleReturnReceived.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * docs/parity/functions/sales-return.md: the rows on money, stones, the original bill and the narration, at the writer.
 * Figures are worked by hand from NextDm TR_SALE_RTN.cs, on a company with SL_AMT_TYPE N and a blank LBR_TYPE.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'srt-desktop-figures';
const CO = '01';
const LC = '01';
const YEAR = '2023-2024';
const LAST_YEAR = '2022-2023';
const DAY = '2023-12-01';

const scope = (coBook: string, coYear = YEAR): VoucherScope => ({
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear,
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
/** Gross 10.25, net 10 at 6,123.45 with labour 237.5 and no labour type. */
const LINE_R: SaleReturnLineInput = {
  itCode: 'ORG',
  tagNo: 'N',
  pcs: 1,
  grossWt: 10.25,
  netWt: 10,
  rate: 6123.45,
  labourRate: 237.5,
};
/** 2 g at 6,000 and 450 a gram: 12,000 + 900 = 12,900. */
const LOOSE_X: SaleReturnLineInput = {
  itCode: 'ORG',
  tagNo: 'N',
  pcs: 1,
  grossWt: 2,
  netWt: 2,
  rate: 6000,
  labourType: 'per_gram',
  labourRate: 450,
};
/** Given: 4 g at 4,888.50 = 19,554, labour 450 typed: 20,004. */
const DEAR: SaleReturnLineInput = {
  itCode: 'ORG',
  tagNo: '',
  pcs: 1,
  grossWt: 4,
  netWt: 4,
  rate: 4888.5,
  labourType: 'G' as SaleReturnLineInput['labourType'],
  labourFixed: 450,
};
/** 5 pcs, 0.5 g, 3,000 a gram: 1,500; 0.1 g off the net weight. */
const RUBY = {
  IT_CODE: 'STN',
  IT_TYPE: 'D',
  DM_CODE: 'RB1',
  DM_NAME: 'RUBY ROUND',
  DM_COLOR: 'RED',
  DM_SIZE: '2MM',
  IT_PCS: 5,
  IT_GWT: 0.5,
  KR_WT: 0.5,
  IT_CON_PRC: 0.2,
  IT_CON_WT: 0.1,
  IT_RATE: 3000,
  IT_AMT: 1500,
  IT_NET_AMT: 1500,
};
const EMPTY_STONE = { IT_CODE: 'STN', IT_PCS: 0, IT_GWT: 0, IT_NET_AMT: 0 };
const BEAD = { IT_CODE: 'BEAD', IT_PCS: 7, IT_GWT: 0, IT_NET_AMT: 70 };

databaseDescribe('Sales Return: desktop labour, MRP, stones, bill and narration (writer)', () => {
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
       VALUES ($1,$2,'ORG','GOLD ORNAMETNS','G','G01','OR','G','G'),($1,$2,'STN','RUBY','D','G01','ST','D','G'),
              ($1,$2,'BEAD','BEADS','O','G01','BD','O','G')`,
      TENANT,
      CO,
    );
    await sql(
      `UPDATE "ITEM_MAST" SET "OTH_DETL_POSTING"='Y' WHERE tenant_id=$1 AND "IT_CODE"='STN'`,
      TENANT,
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

  /** A bill of one loose line, 5.5 g gross and 5 g net, with LType G. */
  const seedBill = async (
    coYear: string,
    vchNo: string,
    sold: { lbr: number; net: number },
    date = DAY,
  ): Promise<void> => {
    await sql(
      `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE","AC_NAME","TOT_AMT")
       VALUES ($1,$2,$3,$4,'SAL',$5,$6::date,$6::timestamp,'CUST','C1 RAMESH',$7)`,
      TENANT,
      CO,
      LC,
      coYear,
      vchNo,
      date,
      sold.net,
    );
    await sql(
      `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","SR_NO","OLD_SRNO","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","LBR_TYPE","LBR_AMT","NET_AMT","TOT_AMT","AC_CODE")
       VALUES ($1,$2,$3,$4,'SAL',$5,$6::date,1,1,'ORG','N',1,1,5.5,5,'G',$7,$8,$8,'CUST')`,
      TENANT,
      CO,
      LC,
      coYear,
      vchNo,
      date,
      sold.lbr,
      sold.net,
    );
  };

  const line = async (vchNo: string) =>
    ofVoucher(
      'SL_DETL_RTN',
      'SRT',
      vchNo,
      `"LBR_TYPE" type,"LBR_RATE"::float rate,"LBR_AMT"::float lbr,"ITM_AMT"::float amt,"DISC_AMT"::float disc,
       "ITM_MRP"::float mrp,"TOT_AMT"::float tot,"TAX_PRC"::float tax,"NET_AMT"::float net`,
      '"SR_NO"',
    );
  const versionOf = async (vchNo: string) =>
    String((await getSaleReturn(runtime, scope('SRT'), vchNo)).version);
  const count = async (table: string) =>
    (
      await rows<{ n: number }>(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`, TENANT)
    )[0]!.n;

  describe('line figures (CommPassTotal_Pr, TR_SALE_RTN.cs:4847-5077)', () => {
    it('SRT-105: a line without a labour type is the company LType, G on the gross weight when it is blank (:3777-3797)', async () => {
      // round(10.25 x 237.5 = 2,434.375) = 2,434; round(61,234.5) = 61,234 half to even; 63,668.
      const saved = await createSaleReturn(runtime, input(), [LINE_R]);
      expect(await line(voucher(saved.vchNo))).toMatchObject([
        { type: 'G', rate: 237.5, lbr: 2434, amt: 61234, net: 63668 },
      ]);
      await sql(`UPDATE "CO_SET" SET "LBR_TYPE"='N' WHERE tenant_id=$1`, TENANT);
      const onNet = await createSaleReturn(runtime, input(), [LINE_R]);
      expect(await line(voucher(onNet.vchNo))).toMatchObject([
        { type: 'N', lbr: 2375, net: 63609 },
      ]);
    });

    it('SRT-108: a typed labour amount is saved as typed (:4919-4943)', async () => {
      const saved = await createSaleReturn(runtime, input(), [
        { ...LINE_R, labourRate: undefined, labourFixed: 1500 },
      ]);
      expect(await line(voucher(saved.vchNo))).toMatchObject([
        { type: 'G', lbr: 1500, net: 62734 },
      ]);
    });

    it('SRT-130: the labour a typed NetAmt gave is saved with its paise (:6982-6999)', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [{ ...DEAR, labourFixed: 450.5 }], cashAmt: 7105 }),
        [LOOSE_X],
      );
      const [row] = await ofVoucher(
        'SL_DETL',
        'SRT',
        voucher(saved.vchNo),
        `"LBR_AMT"::float lbr,"NET_AMT"::float net`,
      );
      expect(row).toEqual({ lbr: 450.5, net: 20004.5 });
    });

    it('SRT-112: RtnMrp is the price of the line; its discount stays beside it (:4974-4990), also without a rate (SRT-172)', async () => {
      const saved = await createSaleReturn(runtime, input(), [
        { ...LOOSE_X, mrp: 9999, discountAmount: 99 },
        { itCode: 'ORG', tagNo: 'N', pcs: 1, grossWt: 0, netWt: 0, mrp: 2500 },
      ]);
      expect(await line(voucher(saved.vchNo))).toMatchObject([
        { mrp: 9999, disc: 99, tot: 9999, net: 9999 },
        { mrp: 2500, tot: 2500, net: 2500 },
      ]);
      expect(saved.totals.net).toBe(12499);
    });

    it('SRT-107: a tag sold for a labour amount without a rate is taken back at that amount (:16474-16499)', async () => {
      await seedBill(YEAR, '00001', { lbr: 25000, net: 25000 });
      const bill = await saleForReturn(runtime, {
        scope: scope('SAL'),
        origVchNo: 1,
        origBook: 'SAL',
      });
      expect(bill.lines).toMatchObject([
        { rate: 0, labourRate: 0, labourAmount: 25000, labourCode: 'G', net: 25000 },
      ]);
      const saved = await createSaleReturn(runtime, input({ origVchNo: 1, origBook: 'SAL' }), [
        {
          itCode: 'ORG',
          tagNo: 'N',
          oldSrNo: 1,
          pcs: 1,
          grossWt: 5.5,
          netWt: 5,
          rate: 0,
          metalAmount: 0,
          labourType: 'G' as SaleReturnLineInput['labourType'],
          labourRate: 0,
          labourFixed: 25000,
          lineTotal: 25000,
          lineNet: 25000,
        },
      ]);
      const vchNo = voucher(saved.vchNo);
      expect(await line(vchNo)).toMatchObject([{ rate: 0, lbr: 25000, tot: 25000, net: 25000 }]);
      const [party] = await rows(
        `SELECT sum("CR_AMT"-"DR_AMT")::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "AC_CODE"='CUST'`,
        TENANT,
        vchNo,
      );
      expect(party).toEqual({ cr: 25000 });
    });

    it('SRT-131: a tag with an MRP given on a company that hides Mrp is saved as labour (:6951-6991), and reopens so', async () => {
      await sql(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO") VALUES ($1,$2,'SALES','Mrp','Mrp','N')`,
        TENANT,
        CO,
      );
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","PR_CODE","RATE_TYPE","EMP_ISU","ITM_MRP")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00009',99,1,4,4,4,'OR','G','N',25000)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'TOP','00009',1,$5::date,'ORG','ORG00009',99,'+',1,4,4)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      const tagLine: SaleReturnLineInput = {
        itCode: 'ORG',
        tagNo: 'ORG00009',
        pcs: 1,
        grossWt: 4,
        netWt: 4,
        rate: 6000,
        otherAmount: 40,
        labourType: 'G' as SaleReturnLineInput['labourType'],
        mrp: 25000,
      };
      // A typed row was never walked over a filled Mrp cell: it stays an MRP row.
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [tagLine, { ...tagLine, tagNo: '', mrp: 9000 }] }),
        [],
      );
      const vchNo = voucher(saved.vchNo);
      const given = () =>
        ofVoucher(
          'SL_DETL',
          'SRT',
          vchNo,
          `"ITM_MRP"::float mrp,"ITM_RATE"::float rate,"ITM_AMT"::float amt,"LBR_TYPE" type,"LBR_PRC"::float prc,
           "LBR_RATE"::float lrate,"LBR_AMT"::float lbr,"OTH_AMT"::float oth,"NET_AMT"::float net`,
          '"SR_NO"',
        );
      const walked = {
        mrp: 0,
        rate: 0,
        amt: 0,
        type: 'G',
        prc: 0,
        lrate: 0,
        lbr: 25000,
        oth: 0,
        net: 25000,
      };
      expect(await given()).toMatchObject([walked, { mrp: 9000, lbr: 0, net: 9000 }]);
      expect(saved.totals.issuedNet).toBe(34000);
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(reopened.issuedLines[0]).toMatchObject({ mrp: 0, labourFixed: 25000 });
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        reopened.lines,
        vchNo,
        reopened.version,
      );
      expect(await given()).toMatchObject([walked, { mrp: 9000, lbr: 0, net: 9000 }]);
    });

    it('SRT-154: a defaulter cannot be left owing on an exchange (:12035-12050); paid in full it saves', async () => {
      await sql(`UPDATE "AC_MAST" SET "DEFAULTER_AC"='Y' WHERE tenant_id=$1`, TENANT);
      // 20,004 given, 12,900 back: 7,104 to receive.
      await expect(
        createSaleReturn(runtime, input({ issuedLines: [DEAR], cashAmt: 5000 }), [LOOSE_X]),
      ).rejects.toThrow(/defaulter/i);
      expect(await count('SL_DATA')).toBe(0);
      expect(await count('AC_DATA')).toBe(0);
      const paid = await createSaleReturn(runtime, input({ issuedLines: [DEAR], cashAmt: 7104 }), [
        LOOSE_X,
      ]);
      expect(paid.totals).toMatchObject({ side: 'received', total: 7104 });
      // The shop owes on a plain return, so a defaulter's return is saved (Os Amt [8,4] is blank).
      await createSaleReturn(runtime, input(), [LOOSE_X]);
    });

    it('SRT-155: cash over CASH_LIMIT with the cash already received is refused (:12054-12080)', async () => {
      await sql(`UPDATE "CO_SET" SET "CASH_LIMIT"=10000 WHERE tenant_id=$1`, TENANT);
      const pay = () =>
        createSaleReturn(runtime, input({ issuedLines: [DEAR], cashAmt: 7104 }), [LOOSE_X]);
      const first = await pay();
      const before = await count('AC_DATA');
      // 7,104 + 7,104 = 14,208.
      await expect(pay()).rejects.toThrow(
        /Cash Recieved Limit Amount = 10000 \r\nOld Ledr Value Is 7104 \r\nAnd Total Cash Amount Is 14208/,
      );
      expect(await count('AC_DATA')).toBe(before);
      // An edit does not count its own cash twice.
      const open: any = await getSaleReturn(runtime, scope('SRT'), voucher(first.vchNo));
      await editSaleReturn(
        runtime,
        input({ issuedLines: [DEAR], cashAmt: 7104 }),
        [LOOSE_X],
        voucher(first.vchNo),
        open.version,
      );
    });
  });

  describe('stones (TR_SALE_RTN.cs:13604-13774, :14486-14638; Ac_Stock.cs:777-782)', () => {
    const stones = async (table: 'SL_IDTL' | 'BAR_IDTL', vchNo: string) =>
      ofVoucher(
        table,
        'SRT',
        vchNo,
        `"SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"VCH_SRNO"::float id,"IT_CODE" item,"DM_CODE" dm,"IT_PCS"::float pcs,
         "IT_GWT"::float wt,"IT_CON_WT"::float con,"IT_NET_AMT"::float net,"ENTRY_TYPE" entry`,
        '"SR_NO","ISR_NO"',
      );
    const diamonds = (vchNo: string) =>
      ofVoucher(
        'DM_DATA',
        'SRT',
        vchNo,
        `"MAIN_SRNO"::int side,"DM_SIGN" sign,"INOUT_TYPE" io,"IT_CODE" item,"DM_PCS"::float pcs,"DM_WT"::float wt,
         "DM_AMT"::float amt,"MAIN_IT_CODE" main,"TAG_NO" tag`,
        '"MAIN_SRNO","ISR_NO"',
      );
    const NEW_TAG: SaleReturnLineInput = {
      ...LOOSE_X,
      tagNo: '',
      stones: [RUBY, EMPTY_STONE, BEAD],
    };

    it('saves, reopens, edits and deletes the stones of both grids', async () => {
      const saved = await createSaleReturn(
        runtime,
        input({ issuedLines: [{ ...DEAR, stones: [RUBY] }] }),
        [NEW_TAG],
      );
      const vchNo = voucher(saved.vchNo);
      const [tag] = await ofVoucher(
        'SL_DETL_RTN',
        'SRT',
        vchNo,
        `"TAG_NO" tag,"VCH_SRNO"::float id`,
      );
      // A row with no pieces, weight or amount is not a stone (:14486).
      expect(await stones('BAR_IDTL', vchNo)).toMatchObject([
        {
          isr: 1,
          tag: tag!.tag,
          id: tag!.id,
          item: 'STN',
          dm: 'RB1',
          pcs: 5,
          wt: 0.5,
          con: 0.1,
          net: 1500,
          entry: 'S',
        },
        { isr: 2, tag: tag!.tag, id: tag!.id, item: 'BEAD', pcs: 7, net: 70 },
      ]);
      expect(await stones('SL_IDTL', vchNo)).toMatchObject([
        { sr: 1, isr: 1, item: 'STN', pcs: 5 },
      ]);
      // Only the item with OTH_DETL_POSTING Y moves the diamond stock: given out, taken back in.
      const moved = [
        {
          side: 1,
          sign: '-',
          io: 'S',
          item: 'STN',
          pcs: 5,
          wt: 0.5,
          amt: 1500,
          main: 'ORG',
          tag: 'N',
        },
        {
          side: 2,
          sign: '+',
          io: 'I',
          item: 'STN',
          pcs: 5,
          wt: 0.5,
          amt: 1500,
          main: 'ORG',
          tag: tag!.tag,
        },
      ];
      expect(await diamonds(vchNo)).toEqual(moved);

      const open: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(open.lines[0].stones).toMatchObject([
        { IT_CODE: 'STN', IT_NAME: 'RUBY', DM_COLOR: 'RED', IT_CON_PRC: 0.2 },
        { IT_CODE: 'BEAD', IT_PCS: 7 },
      ]);
      expect(open.issuedLines[0].stones).toMatchObject([{ IT_CODE: 'STN', IT_RATE: 3000 }]);
      const before = [await stones('BAR_IDTL', vchNo), await stones('SL_IDTL', vchNo)];
      await editSaleReturn(
        runtime,
        input({ issuedLines: open.issuedLines }),
        open.lines,
        vchNo,
        open.version,
      );
      expect([await stones('BAR_IDTL', vchNo), await stones('SL_IDTL', vchNo)]).toEqual(before);
      expect(await diamonds(vchNo)).toEqual(moved);
      await editSaleReturn(
        runtime,
        input({ issuedLines: open.issuedLines }),
        [{ ...open.lines[0], stones: [] }],
        vchNo,
        await versionOf(vchNo),
      );
      expect(await stones('BAR_IDTL', vchNo)).toEqual([]);
      expect(await diamonds(vchNo)).toEqual([moved[0]]);
      const last: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      await deleteSaleReturn(runtime, {
        scope: scope('SRT'),
        vchNo,
        expectedVersion: last.version,
      });
      for (const table of ['BAR_IDTL', 'SL_IDTL', 'DM_DATA']) expect(await count(table)).toBe(0);
    });
  });

  describe('the voucher: bill, narration, cheque, blank bill number', () => {
    it('SRT-025, 026: the help lists every year, and a bill of last year is taken back once', async () => {
      await seedBill(LAST_YEAR, '00007', { lbr: 0, net: 12900 }, '2023-02-10');
      await seedBill(YEAR, '00007', { lbr: 0, net: 500 });
      const bills = await withTxBudget(runtime, TENANT, 'read', (tx: any) =>
        returnBillsTx(tx, scope('SRT')),
      );
      expect(bills).toMatchObject([
        {
          vchNo: '00007',
          vchDate: '10/02/2023',
          partyName: 'C1 RAMESH',
          book: 'Sales',
          billAmt: 12900,
          year: LAST_YEAR,
          coBook: 'SAL',
        },
        { vchNo: '00007', year: YEAR, billAmt: 500 },
      ]);
      const importBill = () =>
        saleForReturn(runtime, {
          scope: scope('SAL'),
          origVchNo: 7,
          origBook: 'SAL',
          origYear: LAST_YEAR,
        });
      expect((await importBill()).lines).toMatchObject([{ net: 12900 }]);
      const saved = await createSaleReturn(
        runtime,
        input({ origVchNo: 7, origBook: 'SAL', origYear: LAST_YEAR }),
        [{ ...LOOSE_X, oldSrNo: 1 }],
      );
      const [h] = await ofVoucher(
        'SL_DATA',
        'SRT',
        voucher(saved.vchNo),
        `"ISU_YRCD" yr,"ISU_DBCD" book,"ISU_NO" no,"BILL_NO" bill`,
      );
      expect(h).toEqual({ yr: LAST_YEAR, book: 'SAL', no: '00007', bill: '' });
      await expect(importBill()).rejects.toThrow(/This Sales Bill Is All ready Import/);
    });

    it('SRT-022, 186, 221, 224, 183, 236: narration, cheque number and card account are saved, read back and kept', async () => {
      const header = {
        description: 'RETURN FOR SIZE',
        chequeNo: '004512',
        cardAc: 'CARDAC',
        cardAmt: 900,
      };
      const saved = await createSaleReturn(runtime, input(header), [LOOSE_X]);
      const vchNo = voucher(saved.vchNo);
      const stored = async () =>
        (await ofVoucher('SL_DATA', 'SRT', vchNo, `"VCH_DESC" d,"CHQ_NO" q,"CARD_AC" card`))[0];
      expect(await stored()).toEqual({ d: 'RETURN FOR SIZE', q: '004512', card: 'CARDAC' });
      const remark = async () =>
        (await ofVoucher('REMARK_DATA', 'SRT', vchNo)).map((r: any) => Object.values(r).join('|'));
      expect((await remark()).join()).toContain('RETURN FOR SIZE');
      expect(
        (await ofVoucher('ROJ_MEL_DATA', 'SRT', vchNo, `"IT_DESC" d`)).map((r: any) => r.d),
      ).toContain('RETURN FOR SIZE');
      const open: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      expect(open).toMatchObject(header);
      await editSaleReturn(runtime, input(header), open.lines, vchNo, open.version);
      expect(await stored()).toEqual({ d: 'RETURN FOR SIZE', q: '004512', card: 'CARDAC' });
      expect(await remark()).toHaveLength(1);
      await deleteSaleReturn(runtime, {
        scope: scope('SRT'),
        vchNo,
        expectedVersion: await versionOf(vchNo),
      });
      expect(await count('REMARK_DATA')).toBe(0);
    });

    it('SRT-136: the tax amount typed over is saved with halves for SGST and CGST (:15888-15894, :12753-12757)', async () => {
      // 12,900 x 3% = 387; typed 386.98: total round(13,286.98) = 13,287, halves 193.49.
      const taxed = { scope: scope('CRN'), taxRatePct: 3, taxCode: '10', taxAmount: 386.98 };
      const saved = await createSaleReturn(runtime, input(taxed), [LOOSE_X]);
      const [h] = await ofVoucher(
        'SL_DATA',
        'CRN',
        voucher(saved.vchNo),
        `"TAX_AMT"::float tax,"CGST_TAX"::float cgst,"SGST_TAX"::float sgst,"RTN_TOT_AMT"::float tot`,
      );
      expect(h).toEqual({ tax: 386.98, cgst: 193.49, sgst: 193.49, tot: 13287 });
      const open: any = await getSaleReturn(runtime, scope('CRN'), voucher(saved.vchNo));
      expect(open).toMatchObject({ settlementNet: 12900, totals: { tax: 386.98 } });
      await expect(createSaleReturn(runtime, input({ taxAmount: 5 }), [LOOSE_X])).rejects.toThrow(
        'choose the tax before typing its amount',
      );
    });

    it("SRT-220: the day book's GST row is on 00085, the ledger's on the account of the tax code (Ac_Rojmel.cs:608-609)", async () => {
      const taxed = input({ scope: scope('CRN'), taxRatePct: 3, taxCode: '10' });
      const account = async () => {
        const vchNo = voucher((await createSaleReturn(runtime, taxed, [LOOSE_X])).vchNo);
        const legs = await ofVoucher('AC_DATA', 'CRN', vchNo, `btrim("AC_CODE") ac`);
        expect(legs.map((r: any) => r.ac)).toContain('GSTLED');
        const book = await ofVoucher('ROJ_MEL_DATA', 'CRN', vchNo, `"AC_CODE" ac,"AC_NAME" name`);
        return book.find((r: any) => String(r.name).startsWith('GST - '))?.ac;
      };
      // A company with neither account keeps the tax code's: the row never names an account that does not exist.
      expect(await account()).toBe('GSTLED');
      for (const code of ['GST', '00085']) {
        await sql(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,$2,'00',$3,'GST TAX')`,
          TENANT,
          CO,
          code,
        );
        expect(await account()).toBe(code);
      }
    });

    it('SRT-195, 199, 200: TagMrp, the employee of the voucher and the issue flags are on the row and its tag', async () => {
      const saved = await createSaleReturn(runtime, input({ empCode: '001' }), [
        { ...LOOSE_X, tagNo: '', tagMrp: 14000 },
      ]);
      const vchNo = voucher(saved.vchNo);
      const [row] = await ofVoucher(
        'SL_DETL_RTN',
        'SRT',
        vchNo,
        `"TAG_MRP"::float mrp,"EMP_CODE" emp,"APR_ISU" apr,"EMP_ISU" emp_isu`,
      );
      expect(row).toEqual({ mrp: 14000, emp: '001', apr: 'N', emp_isu: 'N' });
      const [tag] = await ofVoucher('BAR_DETL', 'SRT', vchNo, `"ITM_MRP"::float mrp`);
      expect(tag).toEqual({ mrp: 14000 });
    });
  });

  describe('the opening reads', () => {
    it('SRT-083: the day rate of a tag without rate and MRP, by the rate type (:8855-8943)', async () => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'PUR','00001',1,$5::date,'ORG','T1',5,4,4)`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
         VALUES ($1,$2,$3,$4::date,1,'G01',61234.56)`,
        TENANT,
        CO,
        LC,
        DAY,
      );
      const rate = () =>
        withTxBudget(runtime, TENANT, 'read', (tx: any) =>
          tagDayRateTx(tx, scope('SRT'), { tagNo: 'T1', vchSrno: 5, vchDate: DAY }),
        );
      const kind = (value: string) =>
        sql(
          `UPDATE "ITEM_MAST" SET "RATE_TYPE"=$2 WHERE tenant_id=$1 AND "IT_CODE"='ORG'`,
          TENANT,
          value,
        );
      expect(await rate()).toBe(6123.46);
      await kind('K');
      expect(await rate()).toBe(6123);
      await kind('1');
      expect(await rate()).toBe(61235);
      await sql(`UPDATE "BAR_DETL" SET "ITM_MRP"=100 WHERE tenant_id=$1`, TENANT);
      expect(await rate()).toBeNull();
    });

    it('SRT-036, 038: the grid setups of COL_MAST, one per grid', async () => {
      await sql(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO")
         VALUES ($1,$2,'SALES RETURNE','Fine','Fine','N'),($1,$2,'SALES','HmId','Huid','Y')`,
        TENANT,
        CO,
      );
      const helps = await withTxBudget(runtime, TENANT, 'read', (tx: any) =>
        saleReturnEntryHelpsTx(tx, scope('SRT'), 'counter'),
      );
      expect(helps.receivedColumns).toEqual([{ name: 'Fine', caption: 'Fine', hidden: true }]);
      expect(helps.givenColumns).toEqual([{ name: 'HmId', caption: 'Huid', hidden: false }]);
    });
  });
});
