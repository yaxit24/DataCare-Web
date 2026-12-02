/**
 * B44: the Wh Sales Return writer posts Wh_Sales_Rtn_Ledr and Wh_Sales_Rtn_Rojmel exactly (TR_WH_SALE_RTN.cs:7754,
 * :7757). Every expected row below is derived by hand from the desktop statements, not from the web builder:
 *
 *   Ac_Ledr.cs:780-839 (columns AC_CODE, LD_CODE, CR_AMT, DR_AMT; B = BOOK_DETL with MAIN_BOOK 'WH RTN',
 *   BOOK_INOUT 'I', VCH_TYPE B.BOOK_SNAME, DATA_TYPE B.DATA_TYPE, BILL_NO A.BILL_NO, PARTY_AC_CODE the party on its own
 *   legs): 01 party Cr DR_AMT+SL_ITM_AMT+SL_TAX_AMT, IT_TYPE A.IT_TYPE, SIGN '+', FINE_WT CR_FINE / 02 slot 1 Dr;
 *   07/08 SL_LBR_AMT slot 4, party Cr; 09/10 SL_OTH_AMT slot 6, party Cr; 11/12 SL_FINE '+'/'-' slot 1;
 *   15/16 SL_CHQ_AMT party Dr / BANK_AC; 17/18 SL_CARD_AMT party Dr / CARD_AC; 19/20 SL_CASH_AMT party Dr / slot 3;
 *   21/22 SL_KASAR_AMT party Cr / slot 4.
 *   Ac_Rojmel.cs:312-335: 01 (SL_BILL_OS > 0) party / slot 1, CR SL_BILL_OS, AC_NAME BOOK_SNAME+' - '+AC_NAME, SIGN '-',
 *   ITM_FINE DR_FINE; 02 slot 1 DR CR_AMT+SL_ITM_AMT; 03+STR(SR_NO) per line with fine and no amount, AC_NAME from
 *   AC_MAST, IT_DESC ITM_REMARK; 07 BANK_AC CR; 08 CARD_AC CR; 09 slot 5 CR kasar 'KSR - '; 10 slot 4 DR labour+other
 *   'LBR - '; IT_DESC VCH_DESC elsewhere.
 *
 * The voucher: line 1 GOLD 2 pcs 10 g at 90 + 10 % (fine 10.000), piece rate 50 (item 100), piece labour 5 (10), other
 * 3; line 2 GOLD 1 pc 5 g at 100 % (fine 5.000), no rate; tenders cash 10, cheque 20, card 30, kasar 5. So
 * SL_ITM_AMT 100, SL_LBR_AMT 10, SL_OTH_AMT 3, SL_FINE 15, total 113, settled 65, SL_BILL_OS 48.
 */
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveWholesaleSaleReturn } from '../src/modules/sales/wholesaleSaleReturn.js';
import { accountCheck } from '../src/modules/utilities/accountRefresh.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wh-rtn-posting-db';
const YEAR = '2024-2025';
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'WRT' };
const P = `0101${YEAR}WRT00001`;

describe.runIf(RUN)('Wh Sales Return writer posts the desktop rows (B44)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, TENANT, ...p);
  const rows = (q: string): Promise<any[]> => owner.$queryRawUnsafe(q, TENANT) as Promise<any[]>;
  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await owner.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
    });
  };
  beforeAll(() => {
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  });
  beforeEach(async () => {
    await wipe();
    await sql(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE","EMP_CODE_MANDATORY","TAX_ROF","LBR_ROF","ITM_RATE_ROF") VALUES ($1,'01',NULL,'N',2,2,2)`,
    );
    await sql(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF","PR_RATE_ROF") VALUES ($1,'01',2,2)`,
    );
    await sql(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,'2024-04-01','2025-03-31')`,
      YEAR,
    );
    await sql(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
       VALUES ($1,'01','01','WRT','Wholesale Return','WRT','WH RTN','I','Y','RATE_CUT_DATA','A')`,
    );
    for (const [sr, ac] of [
      [1, 'ITEMAC'],
      [2, 'SLVAC'],
      [3, 'CASH'],
      [4, 'LBRAC'],
      [5, 'KASAR'],
      [6, 'OTHAC'],
      [9, 'SLVROJ'],
    ] as const)
      await sql(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT","DATA_TYPE","BOOK_SNAME")
         VALUES ($1,'01','01','WRT',$2,$3,'WH RTN','I','A','WRT')`,
        sr,
        ac,
      );
    for (const [code, name] of [
      ['PARTY', 'Return Party'],
      ['ITEMAC', 'Item'],
      ['SLVAC', 'Silver'],
      ['SLVROJ', 'Silver day book'],
      ['LBRAC', 'Labour'],
      ['OTHAC', 'Other'],
      ['CASH', 'Cash'],
      ['KASAR', 'Kasar'],
      ['BANK', 'Bank'],
      ['CARD', 'Card'],
    ])
      await sql(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,'01','01',$2,$3)`,
        code,
        name,
      );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","IT_TOUCH","IT_WEST","IT_LBR_RATE","IT_GHT_PRC")
       VALUES ($1,'01','GOLD','Gold Ornament','G','01','P',0,0,0,0),($1,'01','SLV','Silver Ornament','S','01','P',0,0,0,0)`,
    );
    await sql(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE")
       VALUES ($1,'01','01',$2,'OPN','00001',1,'2024-04-01','GOLD','N',0,'+',100,100,100,100)`,
      YEAR,
    );
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  const loose = (extra: Record<string, unknown>) => ({
    tagNo: 'N',
    itemCode: 'GOLD',
    tableCode: '001',
    ...extra,
  });
  const save = (lines: unknown[], tenders: Record<string, unknown> = {}) =>
    saveWholesaleSaleReturn(runtime, {
      scope,
      vchDate: '2024-06-10',
      partyCode: 'PARTY',
      billNo: 'R-1',
      description: 'Wholesale return',
      mainUser: 'return-user',
      lines,
      ...tenders,
    } as any);
  const gold = [
    loose({
      pcs: 2,
      grossWt: 10,
      touch: 90,
      westPct: 10,
      rateType: 'P',
      rate: 50,
      labourType: 'P',
      labourRate: 5,
      otherAmount: 3,
      remark: 'priced',
    }),
    loose({ pcs: 1, grossWt: 5, touch: 100, remark: 'metal only' }),
  ];
  const tenders = {
    cashAmount: 10,
    chequeAmount: 20,
    cardAmount: 30,
    kasarAmount: 5,
    bankAccount: 'BANK',
    cardAccount: 'CARD',
    chequeNo: 'C1',
  };

  it('posts the ledger legs of Wh_Sales_Rtn_Ledr, party credited for the return (Ac_Ledr.cs:780-839)', async () => {
    await save(gold, tenders);
    const [h] = await rows(
      `SELECT "SL_ITM_AMT"::float i,"SL_LBR_AMT"::float l,"SL_OTH_AMT"::float o,"SL_FINE"::float f,"SL_BILL_OS"::float os
         FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT'`,
    );
    expect(h).toEqual({ i: 100, l: 10, o: 3, f: 15, os: 48 });
    const legs = await rows(
      `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr,"IT_TYPE" it,"SIGN" sg,
              "FINE_WT"::float fine,"PARTY_AC_CODE" party,"VCH_TYPE" vt,"BOOK_NAME" bk,"BILL_NO" bill
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT' ORDER BY "LEDR_KEY"`,
    );
    const L = (t: string, ac: string, ld: string, cr: number, dr: number, extra = {}) => ({
      k: P + t,
      ac,
      ld,
      cr,
      dr,
      it: 'A',
      sg: '',
      fine: 0,
      party: ac === 'PARTY' ? 'PARTY' : '',
      vt: 'WRT',
      bk: 'WH RTN',
      bill: 'R-1',
      ...extra,
    });
    expect(legs).toEqual([
      L('01', 'PARTY', 'ITEMAC', 100, 0, { it: 'G', sg: '+' }),
      L('02', 'ITEMAC', 'PARTY', 0, 100),
      L('07', 'PARTY', 'LBRAC', 10, 0),
      L('08', 'LBRAC', 'PARTY', 0, 10),
      L('09', 'PARTY', 'OTHAC', 3, 0),
      L('10', 'OTHAC', 'PARTY', 0, 3),
      L('11', 'PARTY', 'ITEMAC', 0, 0, { it: 'G', sg: '+', fine: 15 }),
      L('12', 'ITEMAC', 'PARTY', 0, 0, { it: 'G', sg: '-', fine: 15 }),
      L('15', 'PARTY', 'BANK', 0, 20),
      L('16', 'BANK', 'PARTY', 20, 0),
      L('17', 'PARTY', 'CARD', 0, 30),
      L('18', 'CARD', 'PARTY', 30, 0),
      L('19', 'PARTY', 'CASH', 0, 10),
      L('20', 'CASH', 'PARTY', 10, 0),
      L('21', 'PARTY', 'LBRAC', 5, 0),
      L('22', 'LBRAC', 'PARTY', 0, 5),
    ]);
  });

  it('posts the day book of Wh_Sales_Rtn_Rojmel (Ac_Rojmel.cs:312-335)', async () => {
    await save(gold, tenders);
    const day = await rows(
      `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr,"AC_NAME" nm,"IT_TYPE" it,
              "SIGN" sg,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_FINE"::float fine,"IT_DESC" ds,"IT_CODE" ic
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT' ORDER BY "LEDR_KEY"`,
    );
    const D = (
      t: string,
      ac: string,
      ld: string,
      cr: number,
      dr: number,
      nm: string,
      extra = {},
    ) => ({
      k: P + t,
      ac,
      ld,
      cr,
      dr,
      nm,
      it: 'A',
      sg: '',
      pcs: 0,
      gwt: 0,
      fine: 0,
      ds: 'Wholesale return',
      ic: '',
      ...extra,
    });
    expect(day).toEqual([
      D('01', 'PARTY', 'ITEMAC', 48, 0, 'WRT - Return Party', { it: 'G', sg: '-' }),
      D('02', 'ITEMAC', 'PARTY', 0, 100, 'WRT - Return Party'),
      D(`03${'2'.padStart(10)}`, 'PARTY', 'ITEMAC', 0, 0, 'Return Party', {
        it: 'G',
        sg: '+',
        pcs: 1,
        gwt: 5,
        fine: 5,
        ds: 'metal only',
        ic: 'GOLD',
      }),
      D('07', 'BANK', 'PARTY', 20, 0, ''),
      D('08', 'CARD', 'PARTY', 30, 0, ''),
      D('09', 'KASAR', 'PARTY', 5, 0, 'KSR - Return Party'),
      D('10', 'LBRAC', 'PARTY', 0, 13, 'LBR - Return Party'),
    ]);
  });

  it('a silver return posts on slot 2 and its day book on slot 9 (Ac_Ledr.cs:791-797, Ac_Rojmel.cs:320-324)', async () => {
    await save([
      loose({
        itemCode: 'SLV',
        pcs: 1,
        grossWt: 20,
        touch: 100,
        rateType: 'P',
        rate: 40,
        remark: 'silver',
      }),
    ]);
    const legs = await rows(
      `SELECT right("LEDR_KEY",2) k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr,"IT_TYPE" it,"SIGN" sg,"FINE_WT"::float fine
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT' ORDER BY "LEDR_KEY"`,
    );
    expect(legs).toEqual([
      { k: '04', ac: 'PARTY', ld: 'SLVAC', cr: 40, dr: 0, it: 'S', sg: '+', fine: 0 },
      { k: '05', ac: 'SLVAC', ld: 'PARTY', cr: 0, dr: 40, it: 'A', sg: '', fine: 0 },
      { k: '13', ac: 'PARTY', ld: 'SLVAC', cr: 0, dr: 0, it: 'S', sg: '+', fine: 20 },
      { k: '14', ac: 'SLVAC', ld: 'PARTY', cr: 0, dr: 0, it: 'S', sg: '-', fine: 20 },
    ]);
    // 04 credits PR_BILL_OS (0 here) when SL_BILL_OS > 0; 05 debits slot 9 with AC_NAME ''.
    const day = await rows(
      `SELECT right("LEDR_KEY",2) k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr,"AC_NAME" nm
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WRT' ORDER BY "LEDR_KEY"`,
    );
    expect(day).toEqual([
      { k: '04', ac: 'PARTY', ld: 'SLVROJ', cr: 0, dr: 0, nm: 'WRT - Return Party' },
      { k: '05', ac: 'SLVROJ', ld: 'PARTY', cr: 0, dr: 40, nm: '' },
    ]);
  });

  it('the Data Refresh account check reports a return the writer saved as match', async () => {
    await save(gold, tenders);
    await save([loose({ pcs: 1, grossWt: 3, touch: 100, remark: 'second' })]);
    const all = [
      ...(await accountCheck(runtime, 'wholesale-return', scope, { limit: 100 })).vouchers,
      ...(await accountCheck(runtime, 'wholesale-return', scope, { status: 'match' })).vouchers,
    ];
    expect(all.map((v) => [v.vchNo, v.status, v.reason ?? ''])).toEqual([
      ['00001', 'match', ''],
      ['00002', 'match', ''],
    ]);
  });
});
