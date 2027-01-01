import { PrismaClient, withTenant } from '@datacare/db';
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
import {
  getSavedSaleReturnIncoming,
  SAVED_RETURN_FORM_EDIT_REASON,
} from '../src/modules/sales/savedSaleReturn.js';
import { lookup, lookupAvailableTags } from '../src/modules/masters/lookup.js';
import { SaleValidationError, type SaleLineInput } from '../src/modules/sales/sales.js';
import { assertNoLinkedReturnTx } from '../src/modules/shared/linkedReturns.js';
import { tourIssue } from '../src/modules/tour/tour.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/** What the Sales Return screen makes of a bill line and sends. */
const { importedLine, receivedLinePayload } = (await import(
  /* @vite-ignore */ new URL('../../web/lib/saleReturnReceived.ts', import.meta.url).href
)) as {
  importedLine(line: unknown): unknown;
  receivedLinePayload(line: unknown): SaleLineInput;
};

/**
 * B214 (WIN2-BATCH-7 C1-20): every line taken back on a Sales Return is a BAR_DETL row of its own, the sold tag and the
 * loose 'N' line included, with a new id (VCH_SRNO) that SL_DETL_RTN and MAIN_STOCK carry too.
 *
 * Desktop (TR_SALE_RTN.cs):
 * - every Receive-grid row gets a new id in column 40 when it is added (CommPassAdd_Pr :3801) or imported from the bill
 *   (tIsuNo_KeyDown :16644); a reopened row keeps its stored one (DISPLAY_DATA :10419); the save writes it to SL_DETL_RTN
 *   (:14482-14497), SaleReturn_Stk copies it to MAIN_STOCK (Ac_Stock.cs:247);
 * - BAR_DATA once when the grid has a value (:13073-13132);
 * - BAR_DETL once per row with pieces + net + amount and a TagNo cell (:13895-13901), 'N' included: ENTRY_TYPE 'P'
 *   (:13952), the row's weights and fine, ITM_RATE and ITM_AMT 0, the tag-labour cells, its types and ids (:13908-14229).
 *
 * Lite 046/00003 (scenario R3: bill 00004, the tag ORG00001 and a loose line, each 1 pc 2 g at 6,000, labour G 450 =
 * 900): BAR_DATA 1 row; BAR_DETL 2 rows ENTRY_TYPE P, INOUT_TYPE I, VCH_TYPE GSRTN, TAG_NO ORG00001 and N, ITM_GWT 2,
 * ITM_NWT 2, ITM_FINE 2, KR_FINE 2, LBR_RATE 450, LBR_TYPE G, LBR_AMT 900, RATE_TYPE G, IT_TYPE G, TAG_TYPE G, PR_CODE
 * OR, TBL_CODE 001, a new VCH_SRNO per row, the same on SL_DETL_RTN and MAIN_STOCK (TR_TYPE I, ITM_SIGN +, KR_FINE 2).
 * The web's id is its location tag counter (numbering.ts nextTagNoTx), not the desktop's time-stamped number.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wp-t2g-srt-bar-rows';
const CO = '01';
const LC = '01';
const YEAR = '2023-2024';
const DAY = '2023-12-01';
/** The sold tag's own id, given by its Tag Opening. */
const SOLD_ID = 7;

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
  origVchNo: 4,
  origBook: 'SAL',
  ...overrides,
});
/** A bill line of R3 as the screen sends it after the import (sale-return/page.tsx importedLine). */
const imported = (tagNo: string, oldSrNo: number): SaleLineInput => ({
  itCode: 'ORG',
  tagNo,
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
  rateType: 'G',
  prCode: 'OR',
  itType: 'G',
  tagType: 'G',
  oldSrNo,
});
const TAG = imported('ORG00001', 1);
const LOOSE = imported('N', 2);

databaseDescribe(
  'B214 (C1-20): every returned line is a BAR_DETL row with a new id (writer)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
    const rows = <T = Record<string, any>>(q: string, ...p: unknown[]) =>
      owner.$queryRawUnsafe(q, ...p) as Promise<T[]>;
    const voucher = (vchNo: number) => String(vchNo).padStart(5, '0');
    const ofVoucher = <T = Record<string, any>>(
      table: string,
      vchNo: string,
      columns = '*',
      order = '"SR_NO"',
    ) =>
      rows<T>(
        `SELECT ${columns} FROM "${table}" x WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2 ORDER BY ${order}`,
        TENANT,
        vchNo,
      );
    const ids = (table: string, vchNo: string) =>
      // MAIN_STOCK has two rows a line: without the id their order is the database's choice.
      ofVoucher<{ tag: string; id: number }>(
        table,
        vchNo,
        `"TAG_NO" tag,"VCH_SRNO"::float id`,
        '"SR_NO","VCH_SRNO"',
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
        `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES($1,$2,'Bar rows','01','A')`,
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
       VALUES ($1,$2,$3,'CUST','C1 RAMESH','L')`,
        TENANT,
        CO,
        LC,
      );
      await sql(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,$2,'00',0,'F','TAX FREE',0,NULL)`,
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
      // SRT is the Lite "Sales Return" book 046 (GSRTN, type F).
      await sql(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
       VALUES ($1,$2,$3,'SAL','Sales','SALE','SALES','O','Y','SL_DATA','T'),
              ($1,$2,$3,'SRT','Sales Return','GSRTN','SALES RETURNE','I','Y','SL_DATA','F')`,
        TENANT,
        CO,
        LC,
      );
      await sql(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,$2,$3,'SRT',1,'CTRL','SALES RETURNE','I'),($1,$2,$3,'SRT',2,'CASH','SALES RETURNE','I')`,
        TENANT,
        CO,
        LC,
      );
      // The tag ORG00001 came in by Tag Opening (id 7) and went out on bill 00004 with a loose line of the same item.
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TAG_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","PR_CODE","TAG_TYPE","RATE_TYPE","EMP_ISU")
       VALUES ($1,$2,$3,$4,'TOP','00001',1,$5::date,'ORG','ORG00001',$6,1,1,2,2,2,'OR','G','G','N')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
        SOLD_ID,
      );
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME")
       VALUES ($1,$2,$3,$4,'SAL','00004',$5::date,'CUST','C1 RAMESH')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      for (const [sr, tag, id] of [
        [1, 'ORG00001', SOLD_ID],
        [2, 'N', 0],
      ] as const) {
        await sql(
          `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE",
           "AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT","KR_FINE","ITM_RATE","ITM_AMT",
           "LBR_TYPE","LBR_RATE","LBR_AMT","NET_AMT","TOT_AMT","RATE_TYPE","IT_TYPE","PR_CODE")
         VALUES ($1,$2,$3,$4,'SAL','00004',$6,$6,$5::date,'CUST','ORG',$7,$8,'001',1,2,2,2,6000,12000,'G',450,900,
           12900,12900,'G','G','OR')`,
          TENANT,
          CO,
          LC,
          YEAR,
          DAY,
          sr,
          tag,
          id,
        );
      }
      for (const [book, vch, tag, id, sign] of [
        ['TOP', '00001', 'ORG00001', SOLD_ID, '+'],
        ['SAL', '00004', 'ORG00001', SOLD_ID, '-'],
        ['SAL', '00004', 'N', 0, '-'],
      ] as const)
        await sql(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,$6,$7,1,$5::date,'ORG',$8,$9,$10,1,2,2)`,
          TENANT,
          CO,
          LC,
          YEAR,
          DAY,
          book,
          vch,
          tag,
          id,
          sign,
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

    it('verify R3: BAR_DATA once, a BAR_DETL row for the sold tag and for N, each with a new id on all three tables', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
      const vchNo = voucher(saved.vchNo);
      expect(await ofVoucher('BAR_DATA', vchNo, `"STK_IT_CODE" stk,"DATA_TRFR" trfr`, '1')).toEqual(
        [{ stk: '', trfr: 'N' }],
      );
      const bar = await ofVoucher(
        'BAR_DETL',
        vchNo,
        `"TAG_NO" tag,"ENTRY_TYPE" entry,"INOUT_TYPE" io,"VCH_TYPE" vt,"SR_NO"::int sr,"OLD_SRNO"::int old,
       "IT_CODE" item,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,
       "KR_FINE"::float kr_fine,"ITM_RATE"::float rate,"ITM_AMT"::float amt,"LBR_TYPE" lt,"LBR_RATE"::float lrate,
       "LBR_AMT"::float lbr,"RATE_TYPE" rt,"IT_TYPE" it,"TAG_TYPE" tt,"PR_CODE" pr,"TBL_CODE" tbl,
       "TAG_SRNO"::int srno,"VCH_SRNO"::float id`,
      );
      const same = {
        entry: 'P',
        io: 'I',
        vt: 'GSRTN',
        item: 'ORG',
        pcs: 1,
        gwt: 2,
        nwt: 2,
        fine: 2,
        kr_fine: 2,
        rate: 0,
        amt: 0,
        lt: 'G',
        lrate: 450,
        lbr: 900,
        rt: 'G',
        it: 'G',
        tt: 'G',
        pr: 'OR',
        tbl: '001',
        // An imported row has no tag serial in column 56 (tIsuNo_KeyDown does not fill it).
        srno: 0,
      };
      expect(bar).toEqual([
        { ...same, tag: 'ORG00001', sr: 1, old: 1, id: bar[0]!.id },
        { ...same, tag: 'N', sr: 2, old: 2, id: bar[1]!.id },
      ]);
      const [tagId, looseId] = bar.map((row) => row.id);
      expect(tagId).toBeGreaterThan(0);
      expect(looseId).toBeGreaterThan(0);
      expect(new Set([tagId, looseId, SOLD_ID]).size).toBe(3);
      const expected = [
        { tag: 'ORG00001', id: tagId },
        { tag: 'N', id: looseId },
      ];
      expect(await ids('SL_DETL_RTN', vchNo)).toEqual(expected);
      expect(
        await ofVoucher(
          'MAIN_STOCK',
          vchNo,
          `"TAG_NO" tag,"VCH_SRNO"::float id,"TR_TYPE" tr,"ITM_SIGN" sign,"KR_FINE"::float kr_fine`,
          '"ISR_NO"',
        ),
      ).toEqual(expected.map((row) => ({ ...row, tr: 'I', sign: '+', kr_fine: 2 })));
      // The sold piece stays sold under its old id; it is in stock again under the return's id, the only one by its number.
      const tag = { CO_CODE: CO, LC_CODE: LC, TAG_NO: 'ORG00001', IT_CODE: 'ORG' };
      await expect(tagAvailable(runtime, TENANT, { ...tag, VCH_SRNO: SOLD_ID })).resolves.toBe(
        false,
      );
      await expect(tagAvailable(runtime, TENANT, { ...tag, VCH_SRNO: tagId })).resolves.toBe(true);
      await expect(tagAvailable(runtime, TENANT, tag)).resolves.toBe(true);
    });

    it('the tag helps list the returned tag once, by its new id, and never the loose N (TR_WH_SALE.cs:10525)', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
      const [tagRow] = await ids('BAR_DETL', voucher(saved.vchNo));
      const available = await lookupAvailableTags(runtime, TENANT, '', CO, 50, { lcCode: LC });
      expect(available.map((row) => [row.code ?? row.TAG_NO, Number(row.VCH_SRNO)])).toEqual([
        ['ORG00001', tagRow!.id],
      ]);
      const typeAhead = await lookup(runtime, TENANT, 'tags', '', CO, 50);
      expect(typeAhead.map((row) => row.code)).not.toContain('N');
    });

    it('U225: the Approval Isu TagNo help lists the loose N piece first by TAG_NO, and an issue of it takes it out of the help (TR_APR_ISU.cs:4949-4953, :6194)', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
      const [tagRow, looseRow] = await ids('BAR_DETL', voucher(saved.vchNo));
      const approvalHelp = () =>
        lookupAvailableTags(runtime, TENANT, '', CO, null, { lcCode: LC, form: 'approval' });
      // The desktop query has no TAG_NO <> 'N': a loose piece with a positive VCH_SRNO balance is a row like any tag,
      // ORDER BY A.TAG_NO puts N before ORG00001; its item, weights and id come from its BAR_DETL row.
      const listed = await approvalHelp();
      expect(
        listed.map((row) => [
          row.code,
          Number(row.VCH_SRNO),
          row.IT_CODE,
          row.ITM_GWT,
          row.ITM_NWT,
        ]),
      ).toEqual([
        ['N', looseRow!.id, 'ORG', 2, 2],
        ['ORG00001', tagRow!.id, 'ORG', 2, 2],
      ]);
      // Every other tag help keeps leaving it out (TR_SALE_RTN.cs:8585, TR_WH_SALE.cs:10525).
      const sales = await lookupAvailableTags(runtime, TENANT, '', CO, null, { lcCode: LC });
      expect(sales.map((row) => row.code)).toEqual(['ORG00001']);
      // The pick fills a tag-less line with the row's id (grid column 41); the save writes APR_DETL and MAIN_STOCK with
      // TAG_NO N and that VCH_SRNO (TR_APR_ISU.cs:6194, Ac_Stock.cs:60-72), so the piece's balance is 0.
      await sql(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TBL_DETL")
         VALUES ($1,$2,$3,'TUR','Approval Isu','AISU','APR ISU','O','Y','APR_DATA','APR_DETL')`,
        TENANT,
        CO,
        LC,
      );
      await sql(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","MAIN_BOOK","BOOK_INOUT","AC_CODE")
         VALUES ($1,$2,$3,'TUR',1,'APR ISU','O','CUST')`,
        TENANT,
        CO,
        LC,
      );
      const issued = await tourIssue(runtime, {
        scope: scope('TUR'),
        vchDate: DAY,
        partyAc: 'CUST',
        mainUser: 'counter',
        lines: [
          {
            itCode: 'ORG',
            tagNo: 'N',
            vchSrno: looseRow!.id,
            pcs: 1,
            grossWt: 2,
            netWt: 2,
            touch: 100,
          },
        ],
      } as any);
      const stock = await rows(
        `SELECT "TAG_NO" tag,"VCH_SRNO"::float id,"ITM_SIGN" sign FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
        TENANT,
        voucher(issued.vchNo),
      );
      expect(stock).toEqual([{ tag: 'N', id: looseRow!.id, sign: '-' }]);
      expect((await approvalHelp()).map((row) => row.code)).toEqual(['ORG00001']);
    });

    it("the returned tag's BAR_DETL row has the sold line's MRP and style, so its next sale is priced the same (:16613, :14099)", async () => {
      // The import copies the sold ITM_MRP into RtnMrp (column 28) and TagMrp (column 35) and ITM_STYLE into column 6
      // (tIsuNo_KeyDown :16562-16641); BAR_DETL takes ITM_MRP from TagMrp and ITM_STYLE from column 6 (:13908-14229).
      await sql(
        `UPDATE "SL_DETL" SET "ITM_MRP"=15000,"ITM_STYLE"='ST1' WHERE tenant_id=$1 AND "TAG_NO"='ORG00001'`,
        TENANT,
      );
      const soldTag = { ...TAG, mrp: 15000, style: 'ST1' };
      // A typed line has a blank TagMrp (CommPassAdd_Pr :3782-3803), whatever its RtnMrp, so its new tag has no MRP.
      const typed: SaleLineInput = { ...imported('', 3), mrp: 9000, style: 'ST2' };
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [soldTag, typed]);
      const bar = await ofVoucher(
        'BAR_DETL',
        voucher(saved.vchNo),
        `"TAG_NO" tag,"ITM_MRP"::float mrp,"ITM_STYLE" style,"VCH_SRNO"::float id`,
      );
      expect(bar.map(({ mrp, style }) => ({ mrp, style }))).toEqual([
        { mrp: 15000, style: 'ST1' },
        { mrp: 0, style: 'ST2' },
      ]);
      const available = await lookupAvailableTags(runtime, TENANT, 'ORG00001', CO, 50, {
        lcCode: LC,
      });
      expect(available.map((row) => [Number(row.VCH_SRNO), Number(row.ITM_MRP)])).toEqual([
        [bar[0]!.id, 15000],
      ]);
    });

    it('a sold tag already taken back from the bill cannot be returned again (TR_SALE_RTN.cs:3882)', async () => {
      await createSaleReturn(runtime, input({ cashAmt: 12900 }), [TAG]);
      await expect(createSaleReturn(runtime, input({ cashAmt: 12900 }), [TAG])).rejects.toThrow(
        'tag is not currently sold or was already returned: ORG00001',
      );
      expect(
        await rows(`SELECT 1 FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT'`, TENANT),
      ).toHaveLength(1);
    });

    describe('SRT-170: a tag comes back with or without its bill, once (TR_SALE_RTN.cs:3870-3890)', () => {
      const noBill = { origVchNo: undefined, origBook: undefined, cashAmt: 12900 };
      const back = (over: Partial<SaleReturnInput> = {}, line: SaleLineInput = TAG) =>
        createSaleReturn(runtime, input({ cashAmt: 12900, ...over }), [line]);
      const refused = 'tag is not currently sold or was already returned: ORG00001';
      const inStock = async () =>
        (
          await rows<{ n: number }>(
            `SELECT count(*)::int n FROM (SELECT 1 FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='ORG00001'
              GROUP BY "VCH_SRNO" HAVING sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END)>0) x`,
            TENANT,
          )
        )[0]!.n;
      const sale = { ...scope('SAL'), coYear: YEAR, coBook: 'SAL', voucherNo: '00004' };

      it('without a bill: in stock once, and refused again with or without the bill', async () => {
        await sql(`UPDATE "SL_DETL" SET "ITM_MRP"=15000 WHERE tenant_id=$1`, TENANT);
        const saved = await back(noBill);
        const [bar] = await ofVoucher('BAR_DETL', voucher(saved.vchNo), `"ITM_MRP"::float mrp`);
        expect(bar).toEqual({ mrp: 15000 });
        expect(await inStock()).toBe(1);
        await expect(back(noBill)).rejects.toThrow(refused);
        await expect(back()).rejects.toThrow(refused);
        // The sale stays while its piece is back: without it the tag would be in stock twice.
        await expect(
          withTenant(runtime, TENANT, (tx: any) =>
            assertNoLinkedReturnTx(tx, 'sale', sale, SaleValidationError),
          ),
        ).rejects.toThrow(/its goods came back on Sales Return/);
      });

      it('an edit of a return without a bill keeps the tag and its id', async () => {
        const vchNo = voucher((await back(noBill)).vchNo);
        const before = await ids('MAIN_STOCK', vchNo);
        const open: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
        await editSaleReturn(runtime, input(noBill), open.lines, vchNo, open.version);
        expect(await ids('MAIN_STOCK', vchNo)).toEqual(before);
      });

      it('with a bill that does not hold it, of another party, or one of an earlier year', async () => {
        await sql(
          `UPDATE "SL_DATA" SET "CO_YEAR"='2022-2023',"VCH_DATE"='2022-12-01',"AC_CODE"='OTHER' WHERE tenant_id=$1`,
          TENANT,
        );
        for (const table of ['SL_DETL', 'MAIN_STOCK'])
          await sql(
            `UPDATE "${table}" SET "CO_YEAR"='2022-2023',"VCH_DATE"='2022-12-01' WHERE tenant_id=$1`,
            TENANT,
          );
        await back({ origVchNo: 99 });
        expect(await inStock()).toBe(1);
        await expect(back({ origYear: '2022-2023' })).rejects.toThrow(refused);
      });

      it('a tag the company never moved comes back once; one in stock or out on approval does not', async () => {
        const old = { ...TAG, tagNo: 'OLD777' };
        await back(noBill, old);
        await expect(back(noBill, old)).rejects.toThrow('already returned: OLD777');
        const move = (sign: string, book: string) =>
          sql(
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN")
             VALUES ($1,$2,$3,$4,$5,'00009',1,$6::date,'ORG','ORG00009',9,$7)`,
            TENANT,
            CO,
            LC,
            YEAR,
            book,
            DAY,
            sign,
          );
        await sql(
          `INSERT INTO "TAG_STOCK"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO") VALUES ($1,$2,$3,'WEB00001',5)`,
          TENANT,
          CO,
          LC,
        );
        await expect(back(noBill, { ...TAG, tagNo: 'WEB00001' })).rejects.toThrow(
          'already returned: WEB00001',
        );
        const other = { ...TAG, tagNo: 'ORG00009' };
        await move('+', 'TOP');
        await expect(back(noBill, other)).rejects.toThrow('already returned: ORG00009');
        await move('-', 'TUR');
        await expect(back(noBill, other)).rejects.toThrow('already returned: ORG00009');
      });
    });

    it('SRT-097: a sold line without a karigar fine leaves the fine of the stock as it was before the sale (Ac_Stock.cs:108, :238)', async () => {
      await sql(
        `UPDATE "SL_DETL" SET "KR_FINE"=0,"ITM_TOUCH"=91.5,"ITM_FINE"=1.83 WHERE tenant_id=$1 AND "TAG_NO"='N'`,
        TENANT,
      );
      await sql(
        `UPDATE "MAIN_STOCK" SET "ITM_FINE"=1.83,"KR_FINE"=0 WHERE tenant_id=$1 AND "TAG_NO"='N'`,
        TENANT,
      );
      const bill = await saleForReturn(runtime, {
        scope: scope('SRT'),
        origVchNo: 4,
        origBook: 'SAL',
      });
      const loose = bill.lines.find((line: any) => String(line.TAG_NO).trim() === 'N')!;
      await createSaleReturn(runtime, input({ cashAmt: 12900 }), [
        receivedLinePayload(importedLine(loose)),
      ]);
      // The stock report's fine: KR_FINE in, ITM_FINE out (RP_STOCK.cs:2896).
      const [stock] = await rows(
        `SELECT sum(CASE WHEN "ITM_SIGN"='+' THEN "KR_FINE" ELSE -"ITM_FINE" END)::float fine
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='N'`,
        TENANT,
      );
      expect(stock).toEqual({ fine: 0 });
    });

    it('a reopened return saved unchanged keeps every id and rewrites the same rows (DISPLAY_DATA :10419)', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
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
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        reopened.lines,
        vchNo,
        reopened.version,
      );
      expect(await state()).toEqual(before);
    });

    it('a saved return is edited in its form, tags included, as the desktop re-saves it (TR_SALE_RTN.cs:13014-13022)', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
      const vchNo = voucher(saved.vchNo);
      // The metadata-only Saved workflow never rewrites the voucher's tags, so it hands the voucher to the form.
      const observed = await getSavedSaleReturnIncoming(
        runtime,
        { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: YEAR, coBook: 'SRT' },
        vchNo,
      );
      expect(observed.capabilities).toEqual({
        canUpdate: false,
        reason: SAVED_RETURN_FORM_EDIT_REASON,
      });
      expect(observed.provenance).toMatchObject({ tagHeaderCount: 1, tagParentCount: 2 });
      for (const line of observed.lines)
        expect(line.capabilities.huid).toEqual({
          allowed: false,
          reason: SAVED_RETURN_FORM_EDIT_REASON,
        });
      // The form edit: a new HUID and remark on the sold tag's line; every row is rewritten with the same ids.
      const before = await ids('BAR_DETL', vchNo);
      const reopened: any = await getSaleReturn(runtime, scope('SRT'), vchNo);
      const lines = reopened.lines.map((line: any, index: number) =>
        index === 0 ? { ...line, huid: 'HU1234', remark: 'RING RETURNED' } : line,
      );
      await editSaleReturn(
        runtime,
        { ...input(), ...reopened, scope: scope('SRT'), mainUser: 'editor' },
        lines,
        vchNo,
        reopened.version,
      );
      expect(await ids('BAR_DETL', vchNo)).toEqual(before);
      expect(await ids('SL_DETL_RTN', vchNo)).toEqual(before);
      expect(await ids('MAIN_STOCK', vchNo)).toEqual(before);
      expect(
        await ofVoucher(
          'SL_DETL_RTN',
          vchNo,
          `"TAG_NO" tag,coalesce("HM_ID",'') huid,"ITM_REMARK" remark`,
        ),
      ).toEqual([
        { tag: 'ORG00001', huid: 'HU1234', remark: 'RING RETURNED' },
        { tag: 'N', huid: '', remark: 'GOLD ORNAMETNS' },
      ]);
      expect(await ofVoucher('BAR_DETL', vchNo, `"TAG_NO" tag,coalesce("HM_ID",'') huid`)).toEqual([
        { tag: 'ORG00001', huid: 'HU1234' },
        { tag: 'N', huid: '' },
      ]);
    });

    it('the returned piece sold again under its new id refuses the edit and the delete of the return', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 12900 }), [TAG]);
      const vchNo = voucher(saved.vchNo);
      const [line] = await ids('SL_DETL_RTN', vchNo);
      await sql(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE")
       VALUES ($1,$2,$3,$4,'SAL','00005',$5::date,$5::timestamp,'CUST')`,
        TENANT,
        CO,
        LC,
        YEAR,
        DAY,
      );
      await sql(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_NWT","NET_AMT")
       VALUES ($1,$2,$3,$4,'SAL','00005',1,$5::date,'CUST','ORG','ORG00001',$6,2,12900)`,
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
    });

    it('a delete removes the return and its BAR rows; the tag can then be taken back again', async () => {
      const saved = await createSaleReturn(runtime, input({ cashAmt: 25800 }), [TAG, LOOSE]);
      const vchNo = voucher(saved.vchNo);
      await deleteSaleReturn(runtime, { scope: scope('SRT'), vchNo, deleteUser: 'counter' });
      for (const table of ['SL_DETL_RTN', 'MAIN_STOCK', 'BAR_DATA', 'BAR_DETL'])
        expect(await ofVoucher(table, vchNo, '1', '1')).toHaveLength(0);
      const again = await createSaleReturn(runtime, input({ cashAmt: 12900 }), [TAG]);
      expect((await ids('BAR_DETL', voucher(again.vchNo))).map((row) => row.tag)).toEqual([
        'ORG00001',
      ]);
    });
  },
);
