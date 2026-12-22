import { voucherHelp } from '../src/modules/vouchers/voucherHelp.js';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cancelSalesOrder,
  createSalesOrder,
  editSalesOrder,
  getSalesOrder,
  getSalesOrderConfiguration,
} from '../src/modules/sales/salesOrder.js';
import { fineRatesOn, itemDayRate } from '../src/modules/masters/rate.js';

/**
 * The Sales Order row the operator types (NextDm TR_SALE_ORD.cs CommPassTotal, :6305-7156) and what the save keeps of
 * it. The figures are worked out by hand from the desktop's formulas.
 */
const run = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
run('Sales Order typed amounts, line tax and saved rows', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } },
  });
  const runtime = new PrismaClient();
  const tenantId = 'sales-order-line-amounts';
  const scope = { tenantId, coCode: '01', lcCode: '01', coYear: '2024-2025', coBook: 'S95' };
  const sql = (statement: string, ...values: unknown[]) =>
    owner.$executeRawUnsafe(statement, ...values);
  const query = (statement: string, ...values: unknown[]) =>
    owner.$queryRawUnsafe<any[]>(statement, ...values);
  const TABLES = [
    'DELETE_DATA',
    'REMARK_DATA',
    'ROJ_MEL_DATA',
    'AC_DATA',
    'SL_ORD_IDTL',
    'SL_ORD_DETL',
    'SL_ORD_ADJ',
    'SL_ORD_DATA',
    'MAIN_STOCK',
    'BAR_DETL',
    'TEMP_BOOK_DATA',
    'BOOK_DETL',
    'BOOK_DATA',
    'COL_MAST',
    'RATE_MAST',
    'UPI_DATA',
    'ITEM_MAST',
    'EMP_MAST',
    'AC_MAST',
    'CO_SET',
    'CO_SET_NEW',
    'YEAR_MAST',
  ];
  const clean = async () => {
    for (const table of TABLES) await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
  };
  beforeEach(async () => {
    await clean();
    await sql(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES($1,'01')`, tenantId);
    await sql(`INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE") VALUES($1,'01')`, tenantId);
    await sql(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,'01','2024-2025','2024-04-01','2025-03-31')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","MAIN_BOOK","BOOK_INOUT","BOOK_SNAME","BOOK_NAME","CUR_USE","BOOK_TBL_NAME") VALUES($1,'01','01','S95','SALES ORDER','I','SORD','Sales Order','Y','SL_ORD_DATA')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE") VALUES($1,'01','01','S95',1,'CASH','SORD','SALES ORDER','I','A')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES($1,'01','01','PARTY','Master name'),($1,'01','01','CASH','Cash')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","GR_CODE") VALUES($1,'01','GL','Gold','G1')`,
      tenantId,
    );
  });
  afterAll(async () => {
    await clean();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  const field = (name: string, value: string | number, draft = false) => ({
    kind: 'field' as const,
    field: name,
    value,
    ...(draft ? { draft: true } : {}),
  });
  const line = (cells: Record<string, unknown>, edits: unknown[]) => ({
    itCode: 'GL',
    labourType: 'G',
    designImageId: 'N',
    components: [],
    ...cells,
    orderEdits: [field('itCode', String(cells.itCode ?? 'GL')), field('labourType', 'G'), ...edits],
  });
  const create = (lines: unknown[], over: Record<string, unknown> = {}) =>
    createSalesOrder(runtime, {
      scope,
      vchDate: '2024-07-10',
      acCode: 'PARTY',
      acName: 'Typed name',
      taxRatePct: 0,
      lines,
      ...over,
    } as any);
  const detail = () =>
    query(
      `SELECT "IT_CODE" it,"ITM_RATE"::float rate,"ITM_AMT"::float metal,"LBR_AMT"::float labour,"OTH_AMT"::float other,
              "TOT_AMT"::float total,"TAX_PRC"::float tax,"NET_AMT"::float net,"RATE_FIX" fix,"ORD_DEL_DATE"::date::text del
         FROM "SL_ORD_DETL" WHERE tenant_id=$1 ORDER BY "SR_NO"`,
      tenantId,
    );
  const load = async () => (await getSalesOrder(runtime, scope, 1)) as any;
  const count = async (table: string) =>
    (await query(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`, tenantId))[0].n;

  it('a typed ItAmt gives the blank rate: 60,000 / 10 g = 6,000 (:6680-6728)', async () => {
    await create([
      line({ grossWt: 10, netWt: 10, rate: 6000 }, [
        field('grossWt', 10),
        field('netWt', 10),
        field('itemAmount', 60000),
      ]),
    ]);
    expect(await detail()).toMatchObject([
      { rate: 6000, metal: 60000, labour: 0, total: 60000, net: 60000 },
    ]);
  });

  it('the server works the row out itself: a rate that does not follow from the edits is refused', async () => {
    await expect(
      create([
        line({ grossWt: 10, netWt: 10, rate: 7000 }, [
          field('grossWt', 10),
          field('netWt', 10),
          field('itemAmount', 60000),
        ]),
      ]),
    ).rejects.toThrow(/rate does not match its committed edits/);
    expect(await count('SL_ORD_DATA')).toBe(0);
  });

  const taxed = () =>
    line({ grossWt: 10, netWt: 10, rate: 6000, labourRate: 48.5, labourAmount: 485, taxPct: 3 }, [
      field('grossWt', 10),
      field('netWt', 10),
      field('rate', 6000),
      field('lineTotalAmount', 62300),
      field('taxPct', 3),
    ]);
  it('a line Tax% is inside the total: 62,300 x 100 / 103 = 60,485, labour 485 (:7012-7097)', async () => {
    await create([taxed()]);
    const saved = { rate: 6000, metal: 60000, labour: 485, total: 62300, tax: 3, net: 60485 };
    expect(await detail()).toMatchObject([saved]);
    const doc = await load();
    expect(doc.lines[0]).toMatchObject({ lineTotalAmount: 62300, lineNetAmount: 60485 });
    expect(Number(doc.lines[0].taxPct)).toBe(3);
    // The order's own Net Amt is the sum of the lines' NetAmt.
    expect(Number(doc.netAmount)).toBe(60485);
    // An unchanged edit keeps every figure, and the order deletes as a whole.
    await editSalesOrder(runtime, { ...doc, scope, expectedVersion: doc.version }, 1);
    expect(await detail()).toMatchObject([saved]);
    const again = await load();
    await cancelSalesOrder(runtime, { scope, vchNo: 1, expectedVersion: again.version });
    expect(await count('SL_ORD_DETL')).toBe(0);
  });

  it('a line sent without a journal takes its Tax% the same way', async () => {
    await create([
      {
        itCode: 'GL',
        labourType: 'G',
        netWt: 10,
        grossWt: 10,
        rate: 6000,
        labourAmount: 2300,
        taxPct: 3,
      },
    ]);
    expect(await detail()).toMatchObject([{ labour: 485, total: 62300, tax: 3, net: 60485 }]);
  });

  // LbrRate is worked out again only where one was there (:6917), so it stays 0.
  it('an MRP is the total, and the item and other amounts go blank (:6971-6986)', async () => {
    await create([
      line({ grossWt: 10, netWt: 10, rate: 6000, mrp: 25000, labourAmount: 25000 }, [
        field('grossWt', 10),
        field('netWt', 10),
        field('rate', 6000),
        field('mrp', 25000),
      ]),
    ]);
    expect(await detail()).toMatchObject([{ metal: 0, other: 0, total: 25000, net: 25000 }]);
  });

  it('a row with an amount and no item code is saved (:9190)', async () => {
    await create([line({ itCode: '', otherAmount: 250 }, [field('otherAmount', 250)])]);
    expect(await detail()).toMatchObject([{ it: '', other: 250, net: 250 }]);
  });

  it('an advance without an item is saved and posted (:9089)', async () => {
    await create([], { advanceAmount: 5000 });
    expect(
      await query(
        `SELECT "NET_AMT"::float net,"ADV_AMT"::float adv FROM "SL_ORD_DATA" WHERE tenant_id=$1`,
        tenantId,
      ),
    ).toEqual([{ net: 0, adv: 5000 }]);
    expect(
      await query(
        `SELECT "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 ORDER BY 1`,
        tenantId,
      ),
    ).toMatchObject([
      { ac: 'CASH', dr: 5000 },
      { ac: 'PARTY', cr: 5000 },
    ]);
  });

  it('a negative total is stored; the save checks no amount (:9089-9104)', async () => {
    await create([line({ otherAmount: -100 }, [field('otherAmount', -100)])]);
    expect(await detail()).toMatchObject([{ net: -100 }]);
  });

  it('RATE_FIX follows the rate while RtFix is hidden, and a row without a date takes the header one (:9235-9245, :9288-9294)', async () => {
    const lines = () => [
      line({ grossWt: 1, netWt: 1, rate: 100, rateFix: 'N' }, [
        field('grossWt', 1),
        field('netWt', 1),
        field('rate', 100),
      ]),
      line({ grossWt: 1, orderDeliveryDate: '2024-08-01' }, [field('grossWt', 1)]),
    ];
    await create(lines(), { deliveryDate: '2024-08-15' });
    expect(await detail()).toMatchObject([
      { fix: 'N', del: '2024-08-15' },
      { fix: 'N', del: '2024-08-01' },
    ]);
    await sql(
      `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO") VALUES($1,'01','SALE_ORDER','RtFix','RtFix','N'),($1,'01','SALE_ORDER','LbrAmt','Making','Y'),($1,'01','TAG_IDTL','DmCode','DmCode','N')`,
      tenantId,
    );
    const doc = await load();
    await editSalesOrder(runtime, { ...doc, scope, expectedVersion: doc.version }, 1);
    expect(await detail()).toMatchObject([{ fix: 'Y' }, { fix: 'N' }]);
    const setup = (await getSalesOrderConfiguration(runtime, scope)) as any;
    expect(setup.columns).toEqual([
      { name: 'LbrAmt', caption: 'Making', hidden: false },
      { name: 'RtFix', caption: 'RtFix', hidden: true },
    ]);
    expect(setup.stoneColumns).toEqual([{ name: 'DmCode', caption: 'DmCode', hidden: true }]);
  });

  it('REMARK_DATA follows the order: written, replaced and removed (:9567, :9726)', async () => {
    const remarks = () =>
      query(
        `SELECT "SR_NO"::int sr,"AC_NAME" name,"MAIN_BOOK" book,"VCH_REMARK" remark FROM "REMARK_DATA" WHERE tenant_id=$1`,
        tenantId,
      );
    await create([line({ otherAmount: 10 }, [field('otherAmount', 10)])], {
      vchDesc: 'For a wedding',
    });
    expect(await remarks()).toEqual([
      { sr: 0, name: 'Master name', book: 'SALES ORDER', remark: 'For a wedding' },
    ]);
    let doc = await load();
    await editSalesOrder(
      runtime,
      { ...doc, scope, expectedVersion: doc.version, vchDesc: 'Changed', dirtyFields: ['vchDesc'] },
      1,
    );
    expect(await remarks()).toMatchObject([{ remark: 'Changed' }]);
    doc = await load();
    await cancelSalesOrder(runtime, { scope, vchNo: 1, expectedVersion: doc.version });
    expect(await remarks()).toEqual([]);
    // A row an earlier web delete left behind does not stop the next order of that number.
    await sql(
      `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_REMARK") SELECT $1,'01','01','2024-2025','S95',v,0,'Left behind' FROM unnest(ARRAY['1','00001','2','00002']) v`,
      tenantId,
    );
    const next = await create([line({ otherAmount: 10 }, [field('otherAmount', 10)])], {
      vchDesc: 'Next order',
    });
    expect(
      (await remarks())
        .filter((row: any) => row.name === 'Master name')
        .map((row: any) => row.remark),
    ).toEqual(['Next order']);
    expect(next.total).toBe(10);
  });

  it('a picked tag gives the line its image number (:7689)', async () => {
    await sql(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","EMP_ISU","TBL_CODE","DESIGN_IMG_ID","VCH_DATE") VALUES($1,'01','01','T1',3,'GL','N','001','IMG-9','2024-05-01')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO","ITM_SIGN") VALUES($1,'01','01','2024-2025','TAG','00001',1,'T1',3,'+')`,
      tenantId,
    );
    await create([
      line({ tagNo: 'T1', vchSrno: 3, designImageId: 'N', otherAmount: 5 }, [
        field('otherAmount', 5),
      ]),
    ]);
    expect(
      await query(
        `SELECT "TAG_NO" t,"DESIGN_IMG_ID" img FROM "SL_ORD_DETL" WHERE tenant_id=$1`,
        tenantId,
      ),
    ).toEqual([{ t: 'T1', img: 'IMG-9' }]);
  });

  it('the rate cell takes that day and location only: 61,234 per 10 g = 6,123 (:7374-7394)', async () => {
    await sql(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","VCH_DATE","SR_NO","GR_CODE","GR_RATE") VALUES($1,'01','01','2024-2025','2024-07-10',1,'G1',61234),($1,'01','02','2024-2025','2024-07-11',1,'G1',99999)`,
      tenantId,
    );
    expect(await itemDayRate(runtime, scope, 'GL', '2024-07-10')).toEqual({ rate: 6123 });
    expect(await itemDayRate(runtime, scope, 'GL', '2024-07-11')).toEqual({ rate: 0 });
  });

  it('the old-metal fine rates are for a gram, from the last day on or before the date (:4505-4595)', async () => {
    await sql(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","VCH_DATE","SR_NO","GR_CODE","FINE_GL_RATE","FINE_SL_RATE") VALUES($1,'01','01','2024-2025','2024-07-01',1,'G1',72505,91234),($1,'01','01','2024-2025','2024-07-01',2,'G2',1,1)`,
      tenantId,
    );
    // 72,505 / 10 = 7,250.5 and 91,234 / 1,000 = 91.234.
    expect(await fineRatesOn(runtime, scope, '2024-07-10')).toEqual({
      gold: 7250.5,
      silver: 91.23,
    });
    expect(await fineRatesOn(runtime, scope, '2024-06-30')).toEqual({ gold: 0, silver: 0 });
  });

  it('the configuration lists the UPI types used before (:3898)', async () => {
    await sql(
      `INSERT INTO "UPI_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","UPI_TYPE") VALUES($1,'01','01','2024-2025','ZZZ','00001',1,1,'PHONEPE'),($1,'01','01','2024-2025','ZZZ','00001',2,1,'GPAY'),($1,'01','01','2024-2025','ZZZ','00002',1,1,'GPAY'),($1,'01','01','2024-2025','ZZZ','00003',1,1,'')`,
      tenantId,
    );
    expect((await getSalesOrderConfiguration(runtime, scope)).upiTypes).toEqual([
      'GPAY',
      'PHONEPE',
    ]);
  });

  it('the configuration opens a new order with the counter party, the own employee and the bank lock (:8447, :8491-8494, :10780-10784)', async () => {
    const opening = async () => (await getSalesOrderConfiguration(runtime, scope, 'ASHA')).opening;
    expect(await opening()).toEqual({ party: null, employee: null, bankLocked: false });
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES($1,'01','01','ORDADV','ORDER ADVANCE')`,
      tenantId,
    );
    await sql(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES($1,'01','007','Asha','ASHA')`,
      tenantId,
    );
    await sql(
      `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y',"ESTMATE_BANK_LOCK"='Y' WHERE tenant_id=$1`,
      tenantId,
    );
    expect(await opening()).toEqual({
      party: { code: 'ORDADV', name: 'ORDER ADVANCE' },
      employee: { empCode: '007', empName: 'Asha' },
      bankLocked: true,
    });
    // A tax invoice book takes cheque and card (FormBookType = "T").
    await sql(`UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1`, tenantId);
    expect((await opening()).bankLocked).toBe(false);
  });

  it('the cash limit is not asked of the counter party, 00020 or ORDADV (:8967)', async () => {
    await sql(`UPDATE "CO_SET" SET "CASH_LIMIT"=1000 WHERE tenant_id=$1`, tenantId);
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES($1,'01','01','ORDADV','ORDER ADVANCE')`,
      tenantId,
    );
    const lines = [
      line({ grossWt: 10, netWt: 10, rate: 6000 }, [
        field('grossWt', 10),
        field('netWt', 10),
        field('rate', 6000),
      ]),
    ];
    await expect(create(lines, { advanceAmount: 5000 })).rejects.toThrow(/cash/i);
    await create(lines, { advanceAmount: 5000, acCode: 'ORDADV', acName: 'MEENA' });
    expect(
      await query(
        `SELECT "AC_CODE" ac,"AC_NAME" name,"CASH_AMT"::float cash FROM "SL_ORD_DATA" WHERE tenant_id=$1`,
        tenantId,
      ),
    ).toEqual([{ ac: 'ORDADV', name: 'MEENA', cash: 5000 }]);
  });

  it('SOR-252, 253, 254: F1 lists the orders whose advance is open with what is used of it, All lists every order (:10057, :11673)', async () => {
    const lines = [
      line({ grossWt: 10, netWt: 10, rate: 6000 }, [
        field('grossWt', 10),
        field('netWt', 10),
        field('rate', 6000),
      ]),
    ];
    await create(lines, { advanceAmount: 5000 });
    await create(lines, { advanceAmount: 3000 });
    await create(lines);
    // A bill uses 3,000 of the second order's advance and 1,200 of the first's.
    for (const [no, used] of [
      ['00001', 1200],
      ['00002', 3000],
    ])
      await sql(
        `INSERT INTO "SL_ORD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO",
           "ORD_LC","ORD_YRCD","ORD_DBCD","ORD_NO","ORD_SIGN","ORD_AMT")
         VALUES($1,'01','01',$2,'SAL','00001',$5::float8,'01',$2,$3,$4,'-',$5::float8)`,
        tenantId,
        scope.coYear,
        scope.coBook,
        no,
        used,
      );
    const list = async (layout: string) =>
      (await voucherHelp(runtime, scope as any, layout, scope.coBook!)).map((row) => [
        row.vchNo,
        row.ordAmt,
        row.adjAmt,
      ]);
    expect(await list('order')).toEqual([['00001', '5000.00', '1200.00']]);
    expect(await list('order-all')).toEqual([
      ['00001', '5000.00', '1200.00'],
      ['00002', '3000.00', '3000.00'],
      ['00003', '0.00', '0.00'],
    ]);
    // The other forms' columns read their own tables; an unknown layout lists nothing.
    for (const layout of ['purchase-return', 'sales-return', 'wholesale', 'other'])
      expect(await voucherHelp(runtime, scope as any, layout, scope.coBook!)).toEqual([]);
  });
});
