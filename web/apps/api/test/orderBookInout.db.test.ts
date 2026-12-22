import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cancelSalesOrder,
  cancelTourOrder,
  createSalesOrder,
  createTourOrder,
  editSalesOrder,
  getSalesOrder,
  getTourOrder,
} from '../src/modules/sales/salesOrder.js';
import { resolveBookPolicyTx } from '../src/modules/shared/bookPolicy.js';

/**
 * A Sales Order on an 'I' book, as the desktop's own order books are (Order Booking, MS_UPDATE.cs:31987; Mobile Order
 * 1-5, :17799-17831). The desktop opens any SALES ORDER book (CurBookHelp, DC_Main.cs:1495-1536) and stamps its
 * BOOK_INOUT on INOUT_TYPE (TR_SALE_ORD.cs:9201, :9390, :9442, :9494). An 'I' book posts old metal legs 07-10 and the
 * rate-cut leg 11 (Ac_Ledr.cs:42-53) and the Order_Stk stock rows (Ac_Stock.cs, TR_SALE_ORD.cs:9564-9566).
 */
const run = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
run('Sales Order on an I book follows the desktop', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL ?? '' } },
  });
  const tenantId = 'order-book-inout';
  const YEAR = '2024-2025';
  const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR, coBook: '320' };
  const tables = [
    'DELETE_DATA',
    'ROJ_MEL_DATA',
    'AC_DATA',
    'SL_ORD_IDTL',
    'SL_ORD_DETL',
    'SL_ORD_DATA',
    'SL_PR_DETL',
    'SL_ORD_ADJ',
    'UPI_DATA',
    'MAIN_STOCK',
    'TEMP_BOOK_DATA',
    'SL_DETL',
    'BAR_DETL',
    'BOOK_DETL',
    'BOOK_DATA',
    'PRODUCT_MAST',
    'ITEM_MAST',
    'GROUP_MAST',
    'AC_MAST',
    'CO_SET_NEW',
    'CO_SET',
    'YEAR_MAST',
  ];
  const exec = (sql: string, ...params: unknown[]) =>
    withTenant(owner, tenantId, (tx: any) => tx.$executeRawUnsafe(sql, ...params));
  const query = (sql: string, ...params: unknown[]) => owner.$queryRawUnsafe<any[]>(sql, ...params);
  const clean = async () => {
    for (const table of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
  };
  beforeEach(async () => {
    await clean();
    await exec(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE") VALUES($1,'01',NULL)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","LBR_WITH_GHT") VALUES($1,'01','N')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,'01',$2,'2024-04-01','2025-03-31')`,
      tenantId,
      YEAR,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
       VALUES($1,'01','01','320','Order Booking','ORDBK','SALES ORDER','I','Y','SL_ORD_DATA','A')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE")
       VALUES($1,'01','01','320',1,'CASH','ORDBK','SALES ORDER','I','A')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME")
       VALUES($1,'01','01','PARTY','Order customer'),($1,'01','01','CASH','Cash'),($1,'01','01','PURCHASE','Gold purchase')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC","SALE_AC") VALUES($1,'01','E1','Gold','PURCHASE','SALEAC')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE") VALUES($1,'01','GL','Gold','G','E1','01')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES($1,'01','01','Gold product')`,
      tenantId,
    );
  });
  afterAll(async () => {
    await clean();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  const line = (extra: Record<string, unknown> = {}) => ({
    srNo: 1,
    itCode: 'GL',
    designNo: 'D1',
    designImageId: 'N',
    pcs: 1,
    grossWt: 2,
    netWt: 2,
    touch: 100,
    rate: 100,
    labourAmount: 0,
    labourRate: 0,
    labourPct: 0,
    components: [],
    ...extra,
  });
  const input = (extra: Record<string, unknown> = {}) => ({
    scope,
    vchDate: '2024-07-10',
    vchTime: '11:22:33',
    mainUser: 'clerk',
    acCode: 'PARTY',
    acName: 'Order customer',
    vchDesc: 'I book order',
    taxRatePct: 0,
    advanceAmount: 1000,
    cashAc: 'CASH',
    oldMetalRows: [
      {
        itCode: 'GL',
        pcs: 1,
        grossWt: 10.5,
        otherWt: 0.5,
        touch: 91.6,
        rateType: 'F',
        netAmt: 2000,
      },
      { itCode: 'GL', pcs: 1, grossWt: 4, touch: 75, rateType: 'F' },
    ],
    lines: [line()],
    ...extra,
  });

  // Ac_Stock.Order_Stk statement 1, run over the saved SL_PR_DETL.
  const DESKTOP_STOCK_IN = `
    SELECT A."CO_CODE",A."LC_CODE",A."CO_YEAR",A."CO_BOOK",A."VCH_NO",1 AS "SR_NO",A."SR_NO" AS "ISR_NO",A."VCH_DATE",
           to_char(A."VCH_DATE",'YYYY-MM-DD') AS "STK_DATE",B."BOOK_SNAME" AS "VCH_TYPE",B."MAIN_BOOK" AS "BOOK_NAME",A."AC_CODE",A."IT_CODE",
           'N' AS "TAG_NO",0 AS "VCH_SRNO",'' AS "TBL_CODE",'P' AS "TR_TYPE",'+' AS "ITM_SIGN",1 AS "ITM_QTY",
           A."ITM_PCS"::float,A."ITM_GWT"::float,A."ITM_NWT"::float,A."ITM_TOUCH"::float,0 AS "ITM_WEST",A."ITM_FINE"::float,
           A."ITM_RATE"::float,A."NET_AMT"::float AS "ITM_AMT",0 AS "LBR_RATE",0 AS "LBR_AMT",0 AS "OTH_AMT",0 AS "ITM_MRP",
           A."NET_AMT"::float,A."ITM_NWT"::float AS "KR_NWT",A."ITM_TOUCH"::float AS "KR_TOUCH",0 AS "KR_WEST",
           A."ITM_FINE"::float AS "KR_FINE",0 AS "KR_LBR_AMT",0 AS "KR_OTH_AMT",0 AS "KR_COST",'' AS "EMP_CODE",
           A."VCH_TIME"::date AS "ENTRY_TIME",A."MAIN_USER",B."DATA_TYPE",'' AS "DESIGN_NO",'' AS "ITM_SIZE",'' AS "ITM_DESC",
           0 AS "GHT_PRC",'' AS "ITM_LOT",0 AS "ITM_DISC"
      FROM "SL_PR_DETL" A LEFT JOIN "BOOK_DATA" B ON A.tenant_id=B.tenant_id AND A."CO_CODE"=B."CO_CODE"
       AND A."LC_CODE"=B."LC_CODE" AND A."CO_BOOK"=B."CO_BOOK"
     WHERE A.tenant_id=$1 AND B."MAIN_BOOK" IN ('SALES ORDER','TOUR ORDER') AND B."BOOK_INOUT"='I' ORDER BY A."SR_NO"`;
  const WEB_STOCK_IN = `
    SELECT "CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO"::int,"ISR_NO"::int,"VCH_DATE","STK_DATE","VCH_TYPE",
           "BOOK_NAME","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO"::int,"TBL_CODE","TR_TYPE","ITM_SIGN","ITM_QTY"::int,
           "ITM_PCS"::float,"ITM_GWT"::float,"ITM_NWT"::float,"ITM_TOUCH"::float,"ITM_WEST"::int,"ITM_FINE"::float,
           "ITM_RATE"::float,"ITM_AMT"::float,"LBR_RATE"::int,"LBR_AMT"::int,"OTH_AMT"::int,"ITM_MRP"::int,"NET_AMT"::float,
           "KR_NWT"::float,"KR_TOUCH"::float,"KR_WEST"::int,"KR_FINE"::float,"KR_LBR_AMT"::int,"KR_OTH_AMT"::int,
           "KR_COST"::int,"EMP_CODE","ENTRY_TIME","MAIN_USER","DATA_TYPE","DESIGN_NO","ITM_SIZE","ITM_DESC",
           "GHT_PRC"::int,"ITM_LOT","ITM_DISC"::int
      FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "SR_NO"=1 ORDER BY "ISR_NO"`;
  const legs = async () =>
    (
      await query(
        `SELECT btrim(substr("LEDR_KEY",22)) leg FROM "AC_DATA" WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
        tenantId,
      )
    )
      .map((row) => row.leg)
      .sort();
  const dayBook = async () =>
    (
      await query(
        `SELECT btrim(substr("LEDR_KEY",22)) leg FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
        tenantId,
      )
    )
      .map((row) => row.leg.replace(/\s+/g, ' '))
      .sort();
  const inoutTypes = async () =>
    query(
      `SELECT DISTINCT "INOUT_TYPE" t FROM (SELECT "INOUT_TYPE" FROM "SL_ORD_DETL" WHERE tenant_id=$1
        UNION ALL SELECT "INOUT_TYPE" FROM "SL_PR_DETL" WHERE tenant_id=$1) x`,
      tenantId,
    );

  it("accepts the 'I' book, stamps INOUT_TYPE I and posts legs 07-11 and Order_Stk statement 1", async () => {
    await createSalesOrder(runtime, input({ rateCutRate: 6000, rateCutFine: 0.5 }) as any);
    expect(await inoutTypes()).toEqual([{ t: 'I' }]);
    // 01/02 cash, line 1 valued 07/08, line 2 fine 09, rate cut 11 (Ac_Ledr.cs:30-53; leg 10 needs TRAD_FINE 'Y').
    expect(await legs()).toEqual(['01', '02', '107', '108', '11', '209']);
    const desktop = await query(DESKTOP_STOCK_IN, tenantId);
    expect(desktop).toHaveLength(2);
    expect(await query(WEB_STOCK_IN, tenantId)).toEqual(desktop);
  });

  it('old-metal fine leg 10 follows CO_SET.TRAD_FINE (Ac_Ledr.cs:48-50): 09 alone on N, mirrored on Y', async () => {
    await createSalesOrder(runtime, input() as any);
    // Blank TRAD_FINE is 'N' (MS_OPNCOMP.cs:813-816): the party's +fine leg 09 posts without a mirror,
    // and the purchase account's fine balance stays untouched. Both money amounts are zero, so only the
    // leg set — not assertBalanced — can see the difference.
    expect(await legs()).toEqual(['01', '02', '107', '108', '209']);
    // The fine day-book row 06 is unconditional (Ac_Rojmel.cs:21): the gate is on the ledger only.
    expect(await dayBook()).toEqual(['01', '04 1', '06 2']);
    // TRAD_FINE 'Y' adds the purchase account's -fine mirror on the same saved line.
    await exec(`UPDATE "CO_SET" SET "TRAD_FINE"='Y' WHERE tenant_id=$1`, tenantId);
    const doc = (await getSalesOrder(runtime, scope, 1)) as any;
    await editSalesOrder(
      runtime,
      { ...doc, scope, expectedVersion: doc.version, mainUser: 'clerk' } as any,
      1,
    );
    expect(await legs()).toEqual(['01', '02', '107', '108', '209', '210']);
    expect(await dayBook()).toEqual(['01', '04 1', '06 2']);
    const [leg10] = await query(
      `SELECT btrim("AC_CODE") ac,btrim("LD_CODE") ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
              btrim("IT_TYPE") typ,btrim(coalesce("SIGN",'')) sign,"FINE_WT"::float fine
         FROM "AC_DATA" WHERE tenant_id=$1 AND btrim(substr("LEDR_KEY",22))='210'`,
      tenantId,
    );
    expect(leg10).toEqual({
      ac: 'PURCHASE',
      ld: 'PARTY',
      dr: 0,
      cr: 0,
      typ: 'G',
      sign: '-',
      fine: 3,
    });
  });

  it('an edit rebuilds the old metal stock rows and delete removes them', async () => {
    await createSalesOrder(runtime, input() as any);
    const doc = (await getSalesOrder(runtime, scope, 1)) as any;
    expect(doc.editBlockedReason).toBeUndefined();
    await editSalesOrder(
      runtime,
      {
        ...doc,
        scope,
        expectedVersion: doc.version,
        mainUser: 'clerk',
        oldMetalRows: [doc.oldMetalRows[0]],
      } as any,
      1,
    );
    const desktop = await query(DESKTOP_STOCK_IN, tenantId);
    expect(desktop).toHaveLength(1);
    expect(await query(WEB_STOCK_IN, tenantId)).toEqual(desktop);
    await cancelSalesOrder(runtime, { scope, vchNo: 1, deleteUser: 'clerk' });
    expect(
      await query(`SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1`, tenantId),
    ).toEqual([{ n: 0 }]);
  });

  it("a TAG_STK_LESS 'Y' Order_Stk '-' row is rebuilt and does not block edit/delete", async () => {
    // A line holds its tag ('Y') when the company's ORD_TAG_STK_LESS is 'Y' and the Tag cell took a tag in stock
    // (TR_SALE_ORD.cs:5557, :7496, :9268-9286).
    await exec(`UPDATE "CO_SET_NEW" SET "ORD_TAG_STK_LESS"='Y' WHERE tenant_id=$1`, tenantId);
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","TBL_CODE","EMP_ISU")
       VALUES($1,'01','01','T9',9,'GL','001','N')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO","ITM_SIGN","TBL_CODE")
       VALUES($1,'01','01',$2,'TGO','00001',1,'T9',9,'+','001')`,
      tenantId,
      YEAR,
    );
    await createSalesOrder(
      runtime,
      input({
        oldMetalRows: [],
        advanceAmount: 0,
        lines: [line({ tagNo: 'T9', tblCode: '002' })],
      }) as any,
    );
    const [out] = await query(
      `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TR_TYPE" tr,"ITM_SIGN" sign,"TAG_NO" tag,"TBL_CODE" tbl,"ITM_NWT"::float nwt,
              "NET_AMT"::float net,"DATA_TYPE" dt,"VCH_TYPE" vt,"BOOK_NAME" bn,"MAIN_USER" mu
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='320'`,
      tenantId,
    );
    const [detl] = await query(
      `SELECT "TAG_NO" tag,"TBL_CODE" tbl,"ITM_NWT"::float nwt,"NET_AMT"::float net FROM "SL_ORD_DETL" WHERE tenant_id=$1`,
      tenantId,
    );
    expect(out).toEqual({
      sr: 2,
      isr: 1,
      tr: 'O',
      sign: '-',
      tag: detl.tag,
      tbl: detl.tbl,
      nwt: detl.nwt,
      net: detl.net,
      dt: 'A',
      vt: 'ORDBK',
      bn: 'SALES ORDER',
      mu: 'clerk',
    });
    const doc = (await getSalesOrder(runtime, scope, 1)) as any;
    // TR_SALE_ORD.cs:9564-9566 deletes/rebuilds Order_Stk on save; :9728 deletes it with the order.
    expect(doc.editBlockedReason).toBeUndefined();
    await editSalesOrder(
      runtime,
      { ...doc, scope, expectedVersion: doc.version, mainUser: 'clerk' } as any,
      1,
    );
    const edited = (await getSalesOrder(runtime, scope, 1)) as any;
    await cancelSalesOrder(runtime, {
      scope,
      vchNo: 1,
      deleteUser: 'clerk',
      expectedVersion: edited.version,
    });
    expect(
      await query(
        `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='320'`,
        tenantId,
      ),
    ).toEqual([{ n: 0 }]);
  });
  it("the SALES ORDER book policy (print, design selection, order image) accepts the desktop's 'I' direction", async () => {
    // CurBookHelp opens any SALES ORDER book (DC_Main.cs:1495-1536); the standard books are 'I' (MS_UPDATE.cs:31987).
    const policy = await withTenant(owner, tenantId, (tx: any) =>
      resolveBookPolicyTx(tx, scope, 'SALES ORDER'),
    );
    expect(policy).toMatchObject({ coBook: '320', mainBook: 'SALES ORDER', inout: 'I' });
  });

  // TR_SALE_ORD.cs:9552-9556 (save), :9680-9693 (delete refusal), :9702-9706 (delete release).
  describe('saved-tag reservation on BAR_DETL', () => {
    const seedTagged = async () => {
      await createSalesOrder(
        runtime,
        input({
          oldMetalRows: [],
          advanceAmount: 0,
          lines: [line({ tagStockLess: 'Y', tblCode: '002', oldTblCode: '001', oldSrNo: 4 })],
        }) as any,
      );
      await exec(
        `UPDATE "SL_ORD_DETL" SET "TAG_NO"='T1',"VCH_SRNO"=7,"TAG_STK_LESS"='Y' WHERE tenant_id=$1`,
        tenantId,
      );
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","TBL_CODE","ORD_NO","ORD_DBCD","ORD_YRCD","ORD_SRNO","ORD_AC")
         VALUES($1,'01','01','T1',7,'GL','001','','','',0,''),($1,'02','01','T1',7,'GL','009','','','',0,'')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO","ITM_SIGN","TBL_CODE")
         VALUES($1,'01','01',$2,'TGI','00009',1,'T1',7,'+','001')`,
        tenantId,
        YEAR,
      );
    };
    const bar = () =>
      query(
        `SELECT "CO_CODE" co,"TBL_CODE" tbl,"ORD_NO" ord,"ORD_DBCD" db,"ORD_YRCD" yr,"ORD_SRNO"::float sr,"ORD_AC" ac
           FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "CO_CODE"`,
        tenantId,
      );
    const stockTbl = async () =>
      (
        await query(
          `SELECT "TBL_CODE" tbl FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "ITM_SIGN"='+' AND "TAG_NO"='T1'`,
          tenantId,
        )
      ).map((r) => r.tbl);
    const reserved = {
      co: '01',
      tbl: '002',
      ord: '00001',
      db: '320',
      yr: YEAR,
      sr: 4,
      ac: 'PARTY',
    };
    const untouchedOtherCompany = {
      co: '02',
      tbl: '009',
      ord: '',
      db: '',
      yr: '',
      sr: 0,
      ac: '',
    };

    it('an unchanged edit reserves the kept tag on BAR_DETL and sets both TBL_CODEs', async () => {
      await seedTagged();
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await editSalesOrder(
        runtime,
        { ...doc, scope, expectedVersion: doc.version, mainUser: 'clerk' } as any,
        1,
      );
      expect(await bar()).toEqual([reserved, untouchedOtherCompany]);
      expect(await stockTbl()).toEqual(['002']);
      // B264: a reserving line is saved as issued and tagged (TR_SALE_ORD.cs:9270-9278).
      expect(
        await query(
          `SELECT "DESIGN_ISU" isu,"TAG_GEN" gen FROM "SL_ORD_DETL" WHERE tenant_id=$1`,
          tenantId,
        ),
      ).toEqual([{ isu: 'Y', gen: 'Y' }]);
    });

    it('delete releases the tag: ORD_* cleared and TBL_CODE restored from OLD_TBL_CODE', async () => {
      await seedTagged();
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await editSalesOrder(
        runtime,
        { ...doc, scope, expectedVersion: doc.version, mainUser: 'clerk' } as any,
        1,
      );
      const edited = (await getSalesOrder(runtime, scope, 1)) as any;
      await cancelSalesOrder(runtime, {
        scope,
        vchNo: 1,
        deleteUser: 'clerk',
        expectedVersion: edited.version,
      });
      expect(await bar()).toEqual([
        { co: '01', tbl: '001', ord: '', db: '', yr: '', sr: 0, ac: '' },
        untouchedOtherCompany,
      ]);
      expect(await stockTbl()).toEqual(['001']);
      expect(
        await query(`SELECT count(*)::int n FROM "SL_ORD_DATA" WHERE tenant_id=$1`, tenantId),
      ).toEqual([{ n: 0 }]);
    });

    it('delete is refused with the desktop message when the tag is already in SL_DETL, and nothing is written', async () => {
      await seedTagged();
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO")
         VALUES($1,'01','01','SAL','00042',3,'T1',7)`,
        tenantId,
      );
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      const before = await bar();
      await expect(
        cancelSalesOrder(runtime, {
          scope,
          vchNo: 1,
          deleteUser: 'clerk',
          expectedVersion: doc.version,
        }),
      ).rejects.toThrow(
        'You Cant Delete This Order Because  This Tag T1 Sales With  Book =  SAL And Vch No = 00042 And Sr No = 3 ... ',
      );
      expect(await bar()).toEqual(before);
      expect(
        await query(`SELECT count(*)::int n FROM "SL_ORD_DATA" WHERE tenant_id=$1`, tenantId),
      ).toEqual([{ n: 1 }]);
      expect(
        await query(`SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1`, tenantId),
      ).toEqual([{ n: 0 }]);
    });

    // SOR-079, SOR-081. This test pinned a web-only refusal; the desktop's Ctrl+D frees the tag (NextDm
    // TR_SALE_ORD.cs:7239-7247) unless it is already in SL_DETL.
    it('an edit that removes a saved tagged row frees its tag; a sold tag refuses it', async () => {
      await seedTagged();
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      const without = (d: any) =>
        editSalesOrder(
          runtime,
          { ...d, scope, expectedVersion: d.version, mainUser: 'clerk', lines: [] } as any,
          1,
        );
      // Hold the tag first, as an unchanged save does.
      await editSalesOrder(
        runtime,
        { ...doc, scope, expectedVersion: doc.version, mainUser: 'clerk' } as any,
        1,
      );
      expect((await bar())[0]).toMatchObject({ tbl: '002', ord: '00001' });
      const [line] = await query(
        `SELECT btrim("TAG_NO") tag,"VCH_SRNO" srno FROM "SL_ORD_DETL" WHERE tenant_id=$1`,
        tenantId,
      );
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO") VALUES($1,'01','01','2024-2025','001','00009',1,$2,$3)`,
        tenantId,
        line.tag,
        line.srno,
      );
      const held = (await getSalesOrder(runtime, scope, 1)) as any;
      await expect(without(held)).rejects.toThrow(/You Cant Delete This Order Because {2}This Tag/);
      expect((await bar())[0]).toMatchObject({ tbl: '002', ord: '00001' });
      await exec(`DELETE FROM "SL_DETL" WHERE tenant_id=$1`, tenantId);
      await without(held);
      // The order link goes; the counter stays where the order put it, and the stock '-' row goes with the line.
      expect((await bar())[0]).toMatchObject({ tbl: '002', ord: '' });
      expect(
        await query(
          `SELECT (SELECT count(*)::int FROM "SL_ORD_DETL" WHERE tenant_id=$1) lines,
                  (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "ITM_SIGN"='-') issued`,
          tenantId,
        ),
      ).toEqual([{ lines: 0, issued: 0 }]);
    });
    it('an edit that omits oldTblCode keeps the saved OLD_TBL_CODE, so a later delete still restores TBL_CODE', async () => {
      await seedTagged();
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await editSalesOrder(
        runtime,
        {
          ...doc,
          scope,
          expectedVersion: doc.version,
          mainUser: 'clerk',
          lines: doc.lines.map(({ oldTblCode: _omitted, ...rest }: any) => rest),
        } as any,
        1,
      );
      expect(
        await query(`SELECT "OLD_TBL_CODE" o FROM "SL_ORD_DETL" WHERE tenant_id=$1`, tenantId),
      ).toEqual([{ o: '001' }]);
      const edited = (await getSalesOrder(runtime, scope, 1)) as any;
      await cancelSalesOrder(runtime, {
        scope,
        vchNo: 1,
        deleteUser: 'clerk',
        expectedVersion: edited.version,
      });
      expect((await bar())[0]).toMatchObject({ tbl: '001', ord: '' });
    });

    it('an edit that omits tagStockLess keeps the saved TAG_STK_LESS, the Order_Stk row and the reservation', async () => {
      await seedTagged();
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await editSalesOrder(
        runtime,
        {
          ...doc,
          scope,
          expectedVersion: doc.version,
          mainUser: 'clerk',
          lines: doc.lines.map(({ tagStockLess: _omitted, ...rest }: any) => rest),
        } as any,
        1,
      );
      expect(
        await query(`SELECT "TAG_STK_LESS" t FROM "SL_ORD_DETL" WHERE tenant_id=$1`, tenantId),
      ).toEqual([{ t: 'Y' }]);
      expect(
        await query(
          `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "ITM_SIGN"='-'`,
          tenantId,
        ),
      ).toEqual([{ n: 1 }]);
      expect((await bar())[0]).toMatchObject({ tbl: '002', ord: '00001' });
    });

    it('a create never reserves anything: a new line is untagged (TAG_NO N), so another tag on BAR_DETL is untouched', async () => {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","TBL_CODE","ORD_NO","ORD_SRNO")
         VALUES($1,'01','01','T1',7,'GL','001','',0)`,
        tenantId,
      );
      await createSalesOrder(
        runtime,
        input({
          oldMetalRows: [],
          advanceAmount: 0,
          lines: [line({ tagStockLess: 'Y', tblCode: '002', oldTblCode: '001' })],
        }) as any,
      );
      expect(await bar()).toEqual([
        { co: '01', tbl: '001', ord: '', db: null, yr: null, sr: 0, ac: null },
      ]);
    });

    // SOR-239: BtnDelete_Click refuses only a held tag (col 70 'Y') already in SL_DETL (NextDm TR_SALE_ORD.cs:9680-9694),
    // so with the default ORD_TAG_STK_LESS 'N' the order is deleted and the tag goes back to its old counter
    // (:9705-9706). BAR_DETL.ORD_* belongs to held lines only (:9702-9704).
    it('a tagged line that is not TAG_STK_LESS Y is deleted and gives the tag its counter back', async () => {
      await seedTagged();
      await exec(`UPDATE "SL_ORD_DETL" SET "TAG_STK_LESS"='N' WHERE tenant_id=$1`, tenantId);
      await exec(`DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "ITM_SIGN"='-'`, tenantId);
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await expect(
        cancelSalesOrder(runtime, {
          scope,
          vchNo: 1,
          deleteUser: 'clerk',
          expectedVersion: doc.version,
        }),
      ).resolves.toEqual({ cancelled: true });
      for (const table of ['SL_ORD_DATA', 'SL_ORD_DETL', 'SL_ORD_ADJ', 'AC_DATA', 'ROJ_MEL_DATA'])
        expect(
          await query(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`, tenantId),
          table,
        ).toEqual([{ n: 0 }]);
      expect((await bar())[0]).toMatchObject({ tbl: '001' });
      expect(await stockTbl()).toEqual(['001']);
    });

    it('a line saved without its old counter leaves the tag on its counter when the order is deleted', async () => {
      await seedTagged();
      await exec(
        `UPDATE "SL_ORD_DETL" SET "TAG_STK_LESS"='N',"OLD_TBL_CODE"=NULL WHERE tenant_id=$1`,
        tenantId,
      );
      await exec(`UPDATE "BAR_DETL" SET "TBL_CODE"='002' WHERE tenant_id=$1`, tenantId);
      const doc = (await getSalesOrder(runtime, scope, 1)) as any;
      await cancelSalesOrder(runtime, {
        scope,
        vchNo: 1,
        deleteUser: 'clerk',
        expectedVersion: doc.version,
      });
      expect((await bar())[0]).toMatchObject({ tbl: '002' });
    });

    it('a tagged Tour Order keeps the old delete refusal and no BAR_DETL write', async () => {
      const tourScope = { ...scope, coBook: '510' };
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
         VALUES($1,'01','01','510','Tour Order','TUROD','TOUR ORDER','I','Y','SL_ORD_DATA','A')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE")
         VALUES($1,'01','01','510',1,'CASH','TUROD','TOUR ORDER','I','A')`,
        tenantId,
      );
      await createTourOrder(
        runtime,
        input({
          scope: tourScope,
          oldMetalRows: [],
          advanceAmount: 0,
          lines: [line({ tagStockLess: 'Y', tblCode: '002', oldTblCode: '001' })],
        }) as any,
      );
      await exec(
        `UPDATE "SL_ORD_DETL" SET "TAG_NO"='T1',"VCH_SRNO"=7,"TAG_STK_LESS"='Y' WHERE tenant_id=$1`,
        tenantId,
      );
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","TBL_CODE","ORD_NO")
         VALUES($1,'01','01','T1',7,'GL','001','')`,
        tenantId,
      );
      const doc = (await getTourOrder(runtime, tourScope, 1)) as any;
      await expect(
        cancelTourOrder(runtime, {
          scope: tourScope,
          vchNo: 1,
          deleteUser: 'clerk',
          expectedVersion: doc.version,
        }),
      ).rejects.toThrow(/tagged order cannot be deleted/);
      expect(await bar()).toMatchObject([{ tbl: '001', ord: '' }]);
    });
  });
});
