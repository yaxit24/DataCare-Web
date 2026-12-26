import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPurchaseReturn } from '../src/modules/purchase/purchaseReturn.js';
import {
  deletePurchaseReturn,
  editPurchaseReturn,
  getPurchaseReturn,
} from '../src/modules/purchase/purchaseReturnLifecycle.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B42: the Purchase Return writer posts Purc_Rtn_Ledr (Ac_Ledr.cs:481-564) and Purc_Rtn_Rojmel (Ac_Rojmel.cs:763-796)
 * on create, edit and delete. Every expected row below is worked by hand from those statements:
 *
 *   gold line   metal 10000 + labour 450 + other 50 = NET 10500   (group G01, PURC_AC PURAC)
 *   silver line metal 4000                          = NET 4000    (group S01, PURC_AC SILAC)
 *   gold line   no money, net 1 g at 100 touch      = fine 1.000  (ITM_AMT 0: the fine legs 26/27, day book 11)
 *   NET 14500, discount 100, tax 3% of 14400 = 432, TOT 14832; cash 1000, cheque 2000, card 500, kasar 32,
 *   BILL_OS 14832 - 1000 - 2000 - 500 - 32 = 11300.
 */
const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenant = 'prtn-ledr-b42';
(run ? describe : describe.skip)('Purchase Return posts Purc_Rtn_Ledr (B42)', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const coYear = `${y}-${y + 1}`;
  const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear };
  const exec = (sql: string, ...args: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
  const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
    withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...args));
  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, tenant, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
    });
  };
  beforeAll(() => assertIsolatedTestDatabase());
  beforeEach(async () => {
    await wipe();
    await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
      coYear,
      `${y}-04-01`,
      `${y + 1}-03-31`,
    );
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF","NEGATIVE_STK_SALE") VALUES ($1,'01',0,'Y')`,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,'01','01','SUP','Master Supplier','L')`,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","PURC_AC") VALUES ($1,'01','G01','PURAC'),($1,'01','S01','SILAC')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','G','Gold','G','G01'),($1,'01','S','Silver','S','S01')`,
    );
    // PRT posts per line (ITM_TYPE 'A', Ac_Ledr.cs:518); PRG posts to slot 1 (any other type, :520-528).
    for (const [code, itmType] of [
      ['PRT', 'A'],
      ['PRG', 'G'],
    ]) {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
         VALUES ($1,'01','01',$2,'Purchase Return','PRTN','PURC RETURN','O','Y','PR_DATA','T',$3)`,
        code,
        itmType,
      );
      for (const [i, ac] of ['CTRL', 'CASH', 'KASAR', 'LABOUR', 'DISCOUNT'].entries())
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01',$2,$3,$4,'PURC RETURN','O')`,
          code,
          i + 1,
          ac,
        );
    }
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
       VALUES ($1,'01','10',0,'GST',3,'GSTIN'),($1,'01','10',1,'SGST',1.5,'SGST'),($1,'01','10',2,'CGST',1.5,'CGST')`,
    );
  });
  afterAll(async () => {
    if (run) await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  const gold = { itCode: 'G', pcs: 1, grossWt: 2, netWt: 2, touch: 91.6, rate: 6000 };
  const lines = [
    { ...gold, metalAmount: 10000, labourAmount: 450, otherAmount: 50 },
    { itCode: 'S', pcs: 1, grossWt: 50, netWt: 50, touch: 99.9, rate: 80, metalAmount: 4000 },
    { itCode: 'G', pcs: 1, grossWt: 1, netWt: 1, touch: 100, metalAmount: 0 },
  ];
  const input = (coBook: string, over: Record<string, unknown> = {}) =>
    ({
      scope: { ...scope, coBook },
      mainUser: 'tester',
      acCode: 'SUP',
      acName: 'Typed Supplier',
      vchDate: `${y}-06-10`,
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
      discountAmount: 100,
      cashAmt: 1000,
      chequeAmt: 2000,
      cardAmt: 500,
      bankAc: 'BANKAC',
      cardAc: 'CARDAC',
      kasar: 32,
      vchDesc: 'returned',
      ...over,
    }) as any;
  const STR = (n: number) => String(n).padStart(10, ' ');
  const prefix = (book: string) => `0101${coYear}${book}00001`;
  const ledger = async (book: string) =>
    (
      await query(
        `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,coalesce("CR_AMT",0)::float8 cr,coalesce("DR_AMT",0)::float8 dr,
                "IT_TYPE" it,"SIGN" sign,coalesce("FINE_WT",0)::float8 fine,"BILL_NO" bill,"PARTY_AC_CODE" party,
                "LDR_NAME" ldr,"HD_VCH_NO" hd,"MAIN_USER" usr,"VCH_TYPE" vt,"BOOK_NAME" bn
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY "LEDR_KEY"`,
        book,
      )
    )
      .map((r) => ({ ...r, k: String(r.k).slice(prefix(book).length) }))
      .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  const dayBook = async (book: string) =>
    (
      await query(
        `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld,coalesce("CR_AMT",0)::float8 cr,coalesce("DR_AMT",0)::float8 dr,
                "AC_NAME" name,"IT_DESC" descr,coalesce("ITM_FINE",0)::float8 fine
           FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY "LEDR_KEY"`,
        book,
      )
    )
      .map((r) => ({ ...r, k: String(r.k).slice(prefix(book).length) }))
      .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  const brief = (rows: any[]) => rows.map((r) => [r.k, r.ac, r.ld, r.cr, r.dr]);
  const header = async (book: string) =>
    (
      await query(
        `SELECT "HD_VCH_NO" hd,coalesce("LBR_AMT",0)::float8 lbr,coalesce("OTH_AMT",0)::float8 oth,
                coalesce("BILL_OS",0)::float8 os,"CARD_AC" card,coalesce("TOT_AMT",0)::float8 tot
           FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        book,
      )
    )[0];

  it("create on an ITM_TYPE 'A' book: every leg, key and column of Purc_Rtn_Ledr", async () => {
    await createPurchaseReturn(runtime, input('PRT'), lines as any);
    const h = await header('PRT');
    expect(h).toMatchObject({ lbr: 450, oth: 50, os: 11300, card: 'CARDAC', tot: 14832 });
    const legs = await ledger('PRT');
    // Sorted by LEDR_KEY: the line legs ('   ...1' + code) sort before the two-digit header codes.
    expect(brief(legs)).toEqual([
      [`${STR(1)}10`, 'PURAC', 'SUP', 10500, 0],
      [`${STR(2)}10`, 'SILAC', 'SUP', 4000, 0],
      [`${STR(3)}26`, 'SUP', 'PURAC', 0, 0],
      ['01', 'SUP', 'CTRL', 0, 14832],
      ['14', 'GSTIN', 'SUP', 432, 0],
      ['16', 'SUP', 'BANKAC', 2000, 0],
      ['17', 'BANKAC', 'SUP', 0, 2000],
      ['18', 'SUP', 'CARDAC', 500, 0],
      ['19', 'CARDAC', 'SUP', 0, 500],
      ['20', 'SUP', 'CASH', 1000, 0],
      ['21', 'CASH', 'SUP', 0, 1000],
      ['22', 'SUP', 'KASAR', 32, 0],
      ['23', 'KASAR', 'SUP', 0, 32],
    ]);
    const by = (k: string) => legs.find((l) => l.k === k)!;
    for (const l of legs) {
      expect(l.hd).toBe(h.hd); // the header's HD_VCH_NO, never '00000'
      expect(l.usr).toBe('tester');
      expect(l.vt).toBe('PRTN');
      expect(l.bn).toBe('PURC RETURN');
    }
    expect(h.hd).not.toBe('00000');
    // PRT-151: a blank Ref No is stored blank (TR_KR_ISU.cs:5004), and the legs copy A.BILL_NO.
    expect(by('01')).toMatchObject({
      bill: '',
      party: 'SUP',
      ldr: 'Typed Supplier',
      it: 'A',
      sign: '',
    });
    expect(by(`${STR(1)}10`)).toMatchObject({ bill: '', party: '', ldr: '' });
    expect(by('14')).toMatchObject({ bill: '', party: '' });
    expect(by('16')).toMatchObject({ party: 'SUP' });
    expect(by('21')).toMatchObject({ ldr: 'Typed Supplier', party: '' });
    expect(by(`${STR(3)}26`)).toMatchObject({
      it: 'G',
      sign: '-',
      fine: 1,
      party: 'SUP',
      bill: '',
    });
    // No leg carries the discount: the desktop voucher is 100 short, as Purc_Rtn_Ledr leaves it.
    const dr = legs.reduce((s, l) => s + l.dr, 0);
    const cr = legs.reduce((s, l) => s + l.cr, 0);
    expect(Math.round((dr - cr) * 100) / 100).toBe(-100);

    expect(brief(await dayBook('PRT'))).toEqual([
      [`01${STR(1)}`, 'PURAC', 'SUP', 10500, 0],
      [`01${STR(2)}`, 'SILAC', 'SUP', 4000, 0],
      ['03', 'GSTIN', 'SUP', 432, 0],
      ['05', 'SUP', 'CTRL', 0, 11300],
      ['06', 'BANKAC', 'SUP', 0, 2000],
      ['07', 'CARDAC', 'SUP', 0, 500],
      ['08', 'KASAR', 'SUP', 0, 32],
      ['09', 'DISCOUNT', 'SUP', 0, 100],
      [`11${STR(3)}`, 'SUP', 'PURAC', 0, 0],
    ]);
    const day = await dayBook('PRT');
    expect(day.find((r) => r.k === '08')).toMatchObject({
      name: 'KSR - Typed Supplier',
      descr: 'returned',
    });
    expect(day.find((r) => r.k === `11${STR(3)}`)).toMatchObject({
      name: 'Master Supplier',
      descr: 'Gold',
      fine: 1,
    });
  });

  it('a card amount needs the card account: the cheque account does not stand in (PUR-177)', async () => {
    await expect(
      createPurchaseReturn(runtime, input('PRT', { cardAc: undefined }), lines as any),
    ).rejects.toThrow('the card amount needs its account');
  });

  it('edit re-posts the legs and keeps HD_VCH_NO and the creator; delete removes every leg', async () => {
    const saved = await createPurchaseReturn(runtime, input('PRT'), lines as any);
    const hd = (await header('PRT')).hd;
    const view = await getPurchaseReturn(runtime, { ...scope, coBook: 'PRT' } as any, saved.vchNo);
    const edited = await editPurchaseReturn(
      runtime,
      input('PRT', {
        mainUser: 'editor',
        discountAmount: 0,
        cashAmt: 0,
        chequeAmt: 0,
        cardAmt: 0,
        kasar: 0,
      }),
      [lines[0]] as any,
      saved.vchNo,
      String(view.version),
    );
    // 10500 + 3% = 315, TOT 10815, no tender.
    expect(brief(await ledger('PRT'))).toEqual([
      [`${STR(1)}10`, 'PURAC', 'SUP', 10500, 0],
      ['01', 'SUP', 'CTRL', 0, 10815],
      ['14', 'GSTIN', 'SUP', 315, 0],
    ]);
    for (const l of await ledger('PRT')) expect(l).toMatchObject({ hd, usr: 'tester' });
    await deletePurchaseReturn(runtime, {
      scope: { ...scope, coBook: 'PRT' } as any,
      vchNo: saved.vchNo,
      expectedVersion: String(edited.version),
    });
    expect(await ledger('PRT')).toEqual([]);
    expect(await dayBook('PRT')).toEqual([]);
  });

  it('another book with PURC_WITH_LBR Y posts PR_DATA.NET_AMT to slot 1 (leg 11, Ac_Ledr.cs:522)', async () => {
    await exec(`UPDATE "CO_SET" SET "PURC_WITH_LBR"='Y' WHERE tenant_id=$1`);
    await createPurchaseReturn(runtime, input('PRG'), lines as any);
    expect(brief(await ledger('PRG')).slice(0, 3)).toEqual([
      [`${STR(3)}26`, 'SUP', 'PURAC', 0, 0],
      ['01', 'SUP', 'CTRL', 0, 14832],
      ['11', 'CTRL', 'SUP', 14500, 0],
    ]);
  });

  it('another book with PURC_WITH_LBR N splits labour and other to slot 4 (legs 12/13; day book 02)', async () => {
    await exec(`UPDATE "CO_SET" SET "PURC_WITH_LBR"='N' WHERE tenant_id=$1`);
    await createPurchaseReturn(runtime, input('PRG'), lines as any);
    const legs = brief(await ledger('PRG'));
    expect(legs.find((l) => l[0] === '12')).toEqual(['12', 'CTRL', 'SUP', 14000, 0]);
    expect(legs.find((l) => l[0] === '13')).toEqual(['13', 'LABOUR', 'SUP', 500, 0]);
    expect(legs.some((l) => String(l[0]).endsWith('10'))).toBe(false);
    expect(brief(await dayBook('PRG')).slice(0, 3)).toEqual([
      [`01${STR(1)}`, 'PURAC', 'SUP', 10000, 0],
      [`01${STR(2)}`, 'SILAC', 'SUP', 4000, 0],
      ['02', 'LABOUR', 'SUP', 500, 0],
    ]);
  });

  it('TRAD_FINE Y mirrors the fine leg as STR(SR_NO)+27 (Ac_Ledr.cs:558-561)', async () => {
    await exec(`UPDATE "CO_SET" SET "TRAD_FINE"='Y' WHERE tenant_id=$1`);
    await createPurchaseReturn(runtime, input('PRT'), lines as any);
    const legs = await ledger('PRT');
    expect(legs.find((l) => l.k === `${STR(3)}27`)).toMatchObject({
      ac: 'PURAC',
      ld: 'SUP',
      sign: '+',
      fine: 1,
      it: 'G',
      party: '',
    });
  });
});
