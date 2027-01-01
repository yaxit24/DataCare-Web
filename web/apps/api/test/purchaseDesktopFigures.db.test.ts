import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createPurchase,
  deletePurchase,
  editPurchase,
  getPurchase,
} from '../src/modules/purchase/purchase.js';
import { purchaseItemInfo } from '../src/modules/purchase/purchaseItemInfo.js';
import { createSale } from '../src/modules/sales/sales.js';

/**
 * The Purchase save against TR_PURC (NextDm TR_PURC.cs), Ac_Ledr, Ac_Stock and Ac_Tax. Every figure is worked by hand
 * from the cited statement, not read back from the code.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const T = 'purchase-figures-db';
const CO = '01';
const DAY = '2024-04-10';
const scope = { tenantId: T, coCode: CO, lcCode: '01', coYear: '2024-2025', coBook: 'PUR' };
const TABLES =
  'DELETE_DATA REMARK_DATA DM_DATA TAX_DATA AC_DATA ROJ_MEL_DATA SL_IDTL SL_DETL SL_DATA BAR_IDTL BAR_DETL BAR_DATA PR_IDTL PR_DETL PR_DATA ITM_LOT_DETL LOT_DETL MAIN_STOCK TEMP_BOOK_DATA SRNO_MAST BOOK_DETL BOOK_DATA ITEM_MAST GROUP_MAST RATE_MAST TAX_MAST AC_MAST YEAR_MAST CO_SET CO_SET_NEW CO_MAST'.split(
    ' ',
  );

(RUN ? describe : describe.skip)('Purchase figures and rows as TR_PURC saves them', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (sql: string, ...args: unknown[]) => owner.$executeRawUnsafe(sql, ...args);
  const rows = (sql: string, ...args: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql, T, ...args);
  const cleanup = async () => {
    for (const table of TABLES) await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, T);
  };
  const input = (over: Record<string, unknown> = {}) => ({
    scope,
    mainUser: 'fx2',
    acCode: 'SUPP',
    vchDate: DAY,
    taxRatePct: 3,
    interState: false,
    ...over,
  });
  const no = (vchNo: unknown) => String(vchNo).padStart(5, '0');
  const header = async (vchNo: unknown) =>
    (
      await rows(
        `SELECT "NET_AMT"::float net,"DISC_AMT"::float disc,"TAX_AMT"::float tax,"TOT_AMT"::float total,"CASH_AMT"::float cash,
                "KASAR_AMT"::float kasar,"BILL_OS"::float os,"AC_NAME" name,"PARTY_FINE"::float fine,"TDS_AMT"::float tds,
                "TCS_AMT"::float tcs,"OTH_AMT"::float oth
           FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        no(vchNo),
      )
    )[0];
  const legs = (vchNo: unknown) =>
    rows(
      `SELECT right(rtrim("LEDR_KEY"),2) leg,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
      no(vchNo),
    );
  const count = async (table: string, vchNo: unknown) =>
    (
      await rows(
        `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2`,
        no(vchNo),
      )
    )[0].n;
  const balanced = (found: any[]) =>
    expect(found.reduce((s, l) => s + l.dr - l.cr, 0)).toBeCloseTo(0, 2);
  const edit = async (vchNo: number, over: Record<string, unknown>, lines: any[]) =>
    editPurchase(
      runtime,
      input(over) as any,
      lines,
      vchNo,
      String((await getPurchase(runtime, scope, vchNo)).version),
    );

  beforeAll(() => {
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  });
  beforeEach(async () => {
    await cleanup();
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01','2024-2025','2024-04-01','2025-03-31')`,
      T,
    );
    await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`, T);
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PR_TDS_TAX") VALUES ($1,'01','N')`,
      T,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,'01','01','SUPP','Figures Supplier','L'),($1,'01','01','CUST','Figures Customer','L'),
              ($1,'01','01','00050','CASH PURCHASE','L')`,
      T,
    );
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,'01','10',0,'','GST 3%',3,'GSTLED'),($1,'01','10',1,'SGST','SGST',1.5,'SGSTLED'),
              ($1,'01','10',2,'CGST','CGST',1.5,'CGSTLED'),
              ($1,'01','NT',0,'','NIL RATED',0,''),($1,'01','NT',1,'SGST','SGST',0,''),($1,'01','NT',2,'CGST','CGST',0,''),
              ($1,'01','TD',0,'','TDS',1,'TDSLED')`,
      T,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','G01','Gold','SALEAC','PURCAC')`,
      T,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE","RATE_TYPE","IT_TOUCH","IT_WEST","OTH_DETL_POSTING")
       VALUES ($1,'01','GOLD','Gold Chain','G','G01','CH','G',91.6,2,'N'),
              ($1,'01','DIAM','Loose Diamond','O','G01','DI','P',0,0,'Y')`,
      T,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE","BOOK_TYPE")
       VALUES ($1,'01','01','PUR','Purchase Book','PB','PURCHASE','I','Y','PR_DATA','A','T'),
              ($1,'01','01','SAL','Sales Book','SB','SALES','O','Y','SL_DATA','A',NULL)`,
      T,
    );
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,'01','01','PUR',1,'CTRL','PURCHASE','I'),($1,'01','01','PUR',2,'CASH','PURCHASE','I'),
              ($1,'01','01','PUR',3,'ROUND','PURCHASE','I'),($1,'01','01','PUR',5,'DISC','PURCHASE','I'),($1,'01','01','SAL',1,'CTRL','SALES','O'),
              ($1,'01','01','SAL',2,'CASH','SALES','O'),($1,'01','01','SAL',3,'ROUND','SALES','O')`,
      T,
    );
    await exec(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
      T,
    );
  });
  afterAll(async () => {
    if (owner) await cleanup();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('a type O item from the cash seller: Disc % on the labour, all paid in cash, the typed name kept', async () => {
    const saved = await createPurchase(
      runtime,
      input({
        ...{ acCode: '00050', acName: 'Ramesh Soni', discountPct: 10, kasar: 7, taxCode: '10' },
      }) as any,
      [
        {
          ...{ itCode: 'DIAM', metal: 'O', pcs: 5, grossWt: 2, netWt: 2, withStock: 'Y' },
          ...{ metalAmount: 5000, labourAmount: 1000 },
        },
      ],
    );
    // Net 5000 + 1000; discount 10% of the labour 1000 = 100 (:15064-15067); tax 5900 x 3% = 177; total 6077.
    // Cash = Round(6000 - 100 + 177 - 7, 0) = 6070 (:15087-15090); outstanding 6077 - 6070 - 7 = 0 (:15092).
    expect(await header(saved.vchNo)).toMatchObject({
      ...{ net: 6000, disc: 100, tax: 177, total: 6077, cash: 6070, kasar: 7, os: 0 },
      name: 'Ramesh Soni',
    });
    expect(
      await rows(
        `SELECT "IT_CODE" it,"ITM_SIGN" sign,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt FROM "MAIN_STOCK" WHERE tenant_id=$1`,
      ),
    ).toEqual([{ it: 'DIAM', sign: '+', pcs: 5, gwt: 2 }]);
    balanced(await legs(saved.vchNo));
  });

  it('priced, unpriced and Mrp lines on one bill: the net and the party fine', async () => {
    const saved = await createPurchase(runtime, input({ taxCode: '10' }) as any, [
      {
        ...{ itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, metalAmount: 1000 },
        withStock: 'N',
      },
      { itCode: 'GOLD', grossWt: 5, netWt: 5, touch: 90, otherFineWt: 0.25, withStock: 'Y' },
      {
        ...{ itCode: 'GOLD', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 600 },
        ...{ mrp: 700, withStock: 'N' },
      },
      {
        ...{ itCode: 'GOLD', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 400 },
        ...{ commissionPct: 5, commissionAmount: 20, withStock: 'N' },
      },
    ]);
    // Line nets 1000, 0, Mrp 700 (:7391-7395), 400 + 20 commission (:7318-7325) = 2120; tax 63.60.
    // PARTY_FINE = PurcAcFine (4.500 + 0.250 of the line without an amount) + the OFine total 0.250 (:12579).
    expect(await header(saved.vchNo)).toMatchObject({
      ...{ net: 2120, tax: 63.6, total: 2183.6, os: 2183.6, fine: 5 },
    });
    // Only the WthStk Y line is stocked, and its blank piece count stays blank (Ac_Stock.cs:131).
    expect(await rows(`SELECT "ITM_PCS"::float pcs FROM "MAIN_STOCK" WHERE tenant_id=$1`)).toEqual([
      { pcs: 0 },
    ]);
    balanced(await legs(saved.vchNo));
  });

  it('the GST register: a nil-rated code still writes its rows, and both rows hold the bill total (B280)', async () => {
    const line = { itCode: 'GOLD', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 1000 };
    const nil = await createPurchase(
      runtime,
      input({ taxCode: 'NT', taxRatePct: 0, urd: false }) as any,
      [{ ...line, otherAmount: 20 }],
    );
    const taxed = await createPurchase(runtime, input({ taxCode: '10' }) as any, [
      { ...line, otherAmount: 20 },
    ]);
    const register = (vchNo: unknown) =>
      rows(
        `SELECT "SR_NO"::int sr,"TAX_AMT"::float tax,"TOT_AMT"::float total FROM "TAX_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        no(vchNo),
      );
    // Purc_GST (Ac_Tax.cs:122-126) has no test of the tax amount. Both rows hold the bill's total with the other
    // amount in it, as :124; the March 2026 build's row 1 (:122) leaves it out and is not copied (B280).
    expect(await register(nil.vchNo)).toEqual([
      { sr: 1, tax: 0, total: 1020 },
      { sr: 2, tax: 0, total: 1020 },
    ]);
    // 1020 x 3% = 30.60; total 1050.60.
    expect(await register(taxed.vchNo)).toEqual([
      { sr: 1, tax: 15.3, total: 1050.6 },
      { sr: 2, tax: 15.3, total: 1050.6 },
    ]);
  });

  it('DM_DATA, ITM_LOT_DETL and REMARK_DATA are written, rewritten and removed with the voucher', async () => {
    const line = {
      ...{ itCode: 'DIAM', metal: 'O' as const, pcs: 3, grossWt: 1.5, netWt: 1.5, withStock: 'Y' },
      ...{ metalAmount: 900, itmLot: 'L-7' },
    };
    const saved = await createPurchase(runtime, input({ vchDesc: 'first note' }) as any, [line]);
    const diamonds = () =>
      rows(
        `SELECT "MAIN_SRNO"::int m,"ENTRY_TYPE" e,"DM_SIGN" sign,"DM_PCS"::float pcs,"DM_WT"::float wt,"TAG_NO" tag FROM "DM_DATA" WHERE tenant_id=$1`,
      );
    const lots = () =>
      rows(
        `SELECT "LOT_NO" lot,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ENTRY_TYPE" e FROM "ITM_LOT_DETL" WHERE tenant_id=$1`,
      );
    const notes = async () =>
      (await rows(`SELECT * FROM "REMARK_DATA" WHERE tenant_id=$1`)).map((r) =>
        Object.values(r).some((v) => v === 'first note')
          ? 'first note'
          : Object.values(r).some((v) => v === 'second note')
            ? 'second note'
            : '?',
      );
    // Ac_Stock.cs:753-757; TR_PURC.cs:13145-13214.
    expect(await diamonds()).toEqual([{ m: 1, e: 'L', sign: '+', pcs: 3, wt: 1.5, tag: 'N' }]);
    expect(await lots()).toEqual([{ lot: 'L-7', pcs: 3, gwt: 1.5, e: 'P' }]);
    expect(await notes()).toEqual(['first note']);
    await edit(saved.vchNo, { vchDesc: 'second note' }, [
      { ...line, pcs: 4, grossWt: 2, netWt: 2 },
    ]);
    expect(await diamonds()).toEqual([{ m: 1, e: 'L', sign: '+', pcs: 4, wt: 2, tag: 'N' }]);
    expect(await lots()).toEqual([{ lot: 'L-7', pcs: 4, gwt: 2, e: 'P' }]);
    expect(await notes()).toEqual(['second note']);
    await deletePurchase(runtime, {
      ...{ scope, vchNo: saved.vchNo, deleteUser: 'fx2' },
      expectedVersion: String((await getPurchase(runtime, scope, saved.vchNo)).version),
    } as any);
    for (const table of ['DM_DATA', 'ITM_LOT_DETL', 'REMARK_DATA', 'MAIN_STOCK', 'AC_DATA'])
      expect(await count(table, saved.vchNo), table).toBe(0);
  });

  it('a loose line in stock: counter, design, ghat %, the cost of a per-piece item, less the fine-cut part', async () => {
    await createPurchase(runtime, input({}) as any, [
      {
        ...{ itCode: 'DIAM', metal: 'O', pcs: 5, grossWt: 2, netWt: 2, withStock: 'Y' },
        ...{
          rateType: 'P',
          metalAmount: 5000,
          labourAmount: 1000,
          tblCode: 'C1',
          designNo: 'D9',
          ghtPct: 1.5,
        },
        ...{ fineCutPcs: 1, fineCutGrossWt: 0.5, fineCutNetWt: 0.4, fineCutFine: 0.3 },
      },
    ]);
    // Purc_Stk's first insert (Ac_Stock.cs:131): KR_COST = NET_AMT when A.RATE_TYPE = 'P', weights less FINE_CUT_*.
    expect(
      await rows(
        `SELECT btrim("TBL_CODE") tbl,btrim("DESIGN_NO") design,"GHT_PRC"::float ght,"KR_COST"::float cost,"NET_AMT"::float net,
                "ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt FROM "MAIN_STOCK" WHERE tenant_id=$1`,
      ),
    ).toEqual([
      { tbl: 'C1', design: 'D9', ght: 1.5, cost: 6000, net: 6000, pcs: 4, gwt: 1.5, nwt: 1.6 },
    ]);
  });

  it('TDS comes off what the supplier is owed and posts its own pair of legs', async () => {
    await exec(`UPDATE "CO_SET_NEW" SET "PR_TDS_TAX"='Y' WHERE tenant_id=$1`, T);
    const saved = await createPurchase(
      runtime,
      input({ taxCode: '10', tdsCode: 'TD', tdsPct: 1 }) as any,
      [{ itCode: 'GOLD', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 2540 }],
    );
    // Round(2540 x 1%, 0) = 25 (:15076-15082). Tax 76.20. Owed 2540 - 25 + 76.20 = 2591.20; TOT_AMT adds the TDS back
    // (:12594) = 2616.20. Legs 14 and 15: Ac_Ledr.cs:436-438.
    expect(await header(saved.vchNo)).toMatchObject({ tds: 25, total: 2616.2, os: 2591.2 });
    const found = await legs(saved.vchNo);
    expect(found.filter((l) => ['14', '15'].includes(l.leg))).toEqual([
      { leg: '14', ac: 'SUPP', ld: 'TDSLED', dr: 25, cr: 0 },
      { leg: '15', ac: 'TDSLED', ld: 'SUPP', dr: 0, cr: 25 },
    ]);
    balanced(found);
  });

  it('a kasar the other way (negative) still posts and balances', async () => {
    const saved = await createPurchase(runtime, input({ taxRatePct: 0, kasar: -5 }) as any, [
      { itCode: 'GOLD', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 995 },
    ]);
    // 995 - (-5) = 1000 owed.
    expect(await header(saved.vchNo)).toMatchObject({ total: 995, kasar: -5, os: 1000 });
    const found = await legs(saved.vchNo);
    expect(found.some((l) => Math.abs(l.dr) === 5 || Math.abs(l.cr) === 5)).toBe(true);
    balanced(found);
  });

  it('an edit after a tag was sold: other changes save, the sold tag keeps its stock rows', async () => {
    const tag = {
      ...{ itCode: 'GOLD', tagNo: 'T001', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6 },
      metalAmount: 1000,
    };
    const loose = { itCode: 'GOLD', pcs: 1, grossWt: 2, netWt: 2, touch: 90, metalAmount: 200 };
    const saved = await createPurchase(runtime, input({ taxCode: '10' }) as any, [tag, loose]);
    await createSale(
      runtime,
      {
        ...{ scope: { ...scope, coBook: 'SAL' }, mainUser: 'fx2', acCode: 'CUST', vchDate: DAY },
        ...{ taxRatePct: 3, interState: false },
      } as any,
      [
        {
          ...{ itCode: 'GOLD', tagNo: 'T001', vchSrno: 1, pcs: 1, grossWt: 10, netWt: 10 },
          ...{ touch: 91.6, metalAmount: 1100 },
        } as any,
      ],
    );
    const stock = () =>
      rows(
        `SELECT "CO_BOOK" book,"ITM_SIGN" sign,"ITM_GWT"::float gwt FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='T001' ORDER BY 1`,
      );
    const before = await stock();
    await edit(saved.vchNo, { taxCode: '10', billNo: 'B-2' }, [
      { ...tag, vchSrno: 1, srNo: 1, metalAmount: 1050 },
      { ...loose, srNo: 2, metalAmount: 250 },
    ]);
    // 1050 + 250 = 1300; tax 39.
    expect(await header(saved.vchNo)).toMatchObject({ net: 1300, tax: 39, total: 1339 });
    expect(await stock()).toEqual(before);
    expect(before.map((r) => r.sign).sort()).toEqual(['+', '-']);
    for (const changed of [[{ ...tag, vchSrno: 1, grossWt: 9, netWt: 9 }, loose], [loose]])
      await expect(edit(saved.vchNo, { taxCode: '10' }, changed)).rejects.toThrow(
        'Tag T001 is already sold or issued, so its weight, pieces and item cannot be changed',
      );
  });

  it('the item cell reads the item defaults, its stock and the rates of the bill date', async () => {
    await exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE","FINE_GL_RATE","FINE_SL_RATE")
       VALUES ($1,'01','01','2024-04-10',1,'G01',72345,71000,82500),($1,'01','01','2024-04-11',1,'G01',99999,99999,99999)`,
      T,
    );
    await createPurchase(runtime, input({ taxRatePct: 0 }) as any, [
      {
        ...{ itCode: 'GOLD', pcs: 1, grossWt: 2.5, netWt: 2.4, touch: 90, metalAmount: 1 },
        withStock: 'Y',
      },
    ]);
    // F1 on Rate, RATE_TYPE G: Round(72345 / 10, 2) (:6451-6454); the day rates 71000 / 10 and 82500 / 1000 (:7464-7480).
    expect(await purchaseItemInfo(runtime, scope, { itCode: 'gold', date: DAY })).toEqual({
      item: {
        ...{ itCode: 'GOLD', itName: 'Gold Chain', itType: 'G', prCode: 'CH', rateType: 'G' },
        ...{
          touch: 91.6,
          west: 2,
          labourRate: 0,
          dayRate: 7234.5,
          stockGrossWt: 2.5,
          stockNetWt: 2.4,
          tagType: '',
        },
      },
      goldRate: 7100,
      silverRate: 82.5,
      party: null,
    });
    // The book's metal limits the item (:6560-6564).
    expect(
      (await purchaseItemInfo(runtime, scope, { itCode: 'GOLD', date: DAY, itmType: 'S' })).item,
    ).toBeNull();
  });
});
