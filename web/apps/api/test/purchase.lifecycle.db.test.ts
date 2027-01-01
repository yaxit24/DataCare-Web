import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTenant } from '@datacare/db';
import { checkTagInvariants } from '../src/modules/stock/tagInvariants.js';
import { PeriodLockValidationError } from '../src/modules/posting/posting.js';
import {
  createPurchase,
  deletePurchase,
  editPurchase,
  getPurchase,
  PurchaseValidationError,
} from '../src/modules/purchase/purchase.js';
import { createSale } from '../src/modules/sales/sales.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { footprintOf, ledgerLegs, voucherTables } from './support/footprint.js';

/** N51: the purchase's current version, as the screen would have read it before saving or deleting. */
const versionOfPurchase = async (prisma: any, scope: any, vchNo: number | string) =>
  String((await getPurchase(prisma, scope, vchNo)).version);

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'purchase-lifecycle-db';
const CO = '01';
const LC = '01';
const YEAR = '2024-2025';
const BOOK = 'PUR';
/**
 * Established empirically by posting a purchase and enumerating every VCH_NO table that received rows.
 *
 * Richer than a sale's because a purchase CREATES stock: it registers tags (BAR_DETL, BAR_IDTL) as well as
 * posting the ledger and tax. No BILL_OS_DATA (the purchase save has no such write) and no LOT_DETL, because these
 * lines name no lot (Ac_Stock.cs:624 copies only `LOT_NO <> ''`).
 */
const FOOTPRINT_PURCHASE: string[] = [
  'AC_DATA',
  // The tags' header, rewritten with the voucher when its tag lines hold weight (TR_PURC.cs:13297-13329, WP-T1 B06).
  'BAR_DATA',
  'BAR_DETL',
  'BAR_IDTL',
  'MAIN_STOCK',
  'PR_DATA',
  'PR_DETL',
  // The day book. A purchase brings metal IN, so these rows carry SIGN '+' where a sale's carry '-'.
  'ROJ_MEL_DATA',
  'TAX_DATA',
];
const DAY = '2024-04-10';
const scope: VoucherScope = {
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  coBook: BOOK,
};

const purchaseInput = (overrides: Record<string, unknown> = {}) => ({
  scope,
  mainUser: 'original-user',
  acCode: 'SUPP',
  acName: 'Lifecycle Supplier',
  vchDate: DAY,
  taxRatePct: 3,
  interState: false,
  cashAmt: 10,
  cardAmt: 20,
  chequeAmt: 30,
  // P0-04: a non-cash settlement must name the bank it lands in. This used to be omitted and the tender
  // helper posted to the literal 'BANK', which is not an account in any real dataset.
  bankAc: 'BANKAC',
  // The card has its own account (TR_PURC.cs:12414-12419).
  cardAc: 'BANKAC',
  ...overrides,
});

const firstLines = [
  {
    itCode: 'GOLD',
    tagNo: 'TAG001',
    pcs: 1,
    grossWt: 10,
    netWt: 10,
    touch: 91.6,
    metalAmount: 1000,
    metal: 'G' as const,
  },
  {
    itCode: 'LOOSE',
    pcs: 1,
    grossWt: 2,
    netWt: 2,
    touch: 90,
    metalAmount: 200,
    metal: 'G' as const,
  },
];

const replacementLines = [
  {
    itCode: 'GOLD',
    tagNo: 'TAG002',
    pcs: 1,
    grossWt: 9,
    netWt: 8.5,
    touch: 92,
    metalAmount: 1100,
    metal: 'G' as const,
  },
  {
    itCode: 'LOOSE',
    pcs: 2,
    grossWt: 3,
    netWt: 3,
    touch: 88,
    metalAmount: 300,
    metal: 'G' as const,
  },
];

databaseDescribe('database-backed purchase voucher lifecycle', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;

  const cleanup = async (): Promise<void> => {
    for (const table of [
      'DELETE_DATA',
      'BILL_OS_DATA',
      'TAX_DATA',
      'AC_DATA',
      'SL_IDTL',
      'ROJ_MEL_DATA',
      'SL_DETL',
      'SL_DATA',
      'SL_PR_DETL',
      'BAR_IDTL',
      'BAR_DETL',
      'BAR_DATA',
      'PR_IDTL',
      'PR_DETL',
      'PR_DATA',
      'ITM_LOT_DETL',
      'USER_DATA',
      'LOT_DETL',
      'MAIN_STOCK',
      'TEMP_BOOK_DATA',
      'SRNO_MAST',
      'BOOK_DETL',
      'BOOK_DATA',
      'ITEM_MAST',
      'GROUP_MAST',
      'TAX_MAST',
      'AC_MAST',
      'YEAR_MAST',
      'CO_SET',
      'CO_SET_NEW',
      'CO_MAST',
    ]) {
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
    }
  };

  const seed = async (): Promise<void> => {
    // X01 (WP-X1): the shared save guards read the year's dates; every desktop session has its YEAR_MAST row.
    await owner.$executeRawUnsafe(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,'2024-04-01','2025-03-31')`,
      TENANT,
      CO,
      YEAR,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE") VALUES ($1,$2,NULL)`,
      TENANT,
      CO,
    );
    /**
     * P4: purchase TDS is company-gated. The desktop exposes and writes TDS_CODE/TDS_PRC/TDS_AMT only
     * when `MsPrTdsTax = 'Y'` and otherwise writes blank/zero (TR_PURC.cs:12160-12172, :12990-13003).
     * This fixture asserts the columns DO persist, which is only true for a company that charges TDS,
     * so the flag is seeded rather than the assertion weakened.
     */
    await owner.$executeRawUnsafe(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PR_TDS_TAX") VALUES ($1,$2,'Y')`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,$2,$3,'SUPP','Lifecycle Supplier','L'),
              ($1,$2,$3,'CUST','Lifecycle Customer','L')`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,$2,'10',1,'GST','GST 3%',3,'GSTLED')`,
      TENANT,
      CO,
    );
    // The TCS and TDS codes' accounts: TAX_MAST SR_NO 0 (Ac_Ledr.cs:434, :436).
    await owner.$executeRawUnsafe(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_AC")
       VALUES ($1,$2,'T1',0,'TCS','TCSLED'),($1,$2,'TD',0,'TDS','TDSLED')`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,$2,'G01','Gold','SALEAC','PURCAC')`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,$2,'GOLD','Gold','G','G01'),($1,$2,'LOOSE','Loose Gold','G','G01')`,
      TENANT,
      CO,
    );
    // A GST tax-invoice purchase book: Purc_GST writes TAX_DATA only for BOOK_TYPE 'T' (Ac_Tax.cs:111-132, WP-T1).
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(
         tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
         "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE","BOOK_TYPE")
       VALUES ($1,$2,$3,'PUR','Configured Purchase Book','CPB','PURCHASE','I','Y','PR_DATA','A','T'),
              ($1,$2,$3,'SAL','Configured Sales Book','CSB','SALES','O','Y','SL_DATA','A',NULL)`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,$2,$3,'PUR',1,'CTRL','PURCHASE','I'),
              ($1,$2,$3,'PUR',2,'CASH','PURCHASE','I'),
              ($1,$2,$3,'PUR',3,'ROUND','PURCHASE','I'),
              ($1,$2,$3,'SAL',1,'CTRL','SALES','O'),
              ($1,$2,$3,'SAL',2,'CASH','SALES','O'),
              ($1,$2,$3,'SAL',3,'ROUND','SALES','O')`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO")
       VALUES ($1,$2,$3,0,0)`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "PR_DATA"(
         tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE")
       VALUES ($1,$2,$3,$4,'PUR','00007',$5::date,'SUPP')`,
      TENANT,
      CO,
      LC,
      YEAR,
      DAY,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "TEMP_BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","VCH_NO","BOOK_NAME")
       VALUES ($1,$2,$3,'PUR','00040','Configured Purchase Book')`,
      TENANT,
      CO,
      LC,
    );
  };

  beforeAll(async () => {
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    const runtimeUrl = process.env.DATABASE_URL;
    if (!ownerUrl || !runtimeUrl) {
      throw new Error('RUN_DB_INTEGRITY_TESTS requires MIGRATE_DATABASE_URL and DATABASE_URL');
    }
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

  it('adds TCS before the final half-even bill rounding (TR_PURC.cs:15082)', async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=0 WHERE tenant_id=$1`,
      TENANT,
    );
    const saved = await createPurchase(
      runtime,
      purchaseInput({ tcsCode: 'T1', tcsPct: 1, cashAmt: 0, cardAmt: 0, chequeAmt: 0 }),
      [{ itCode: 'LOOSE', netWt: 1, touch: 100, metalAmount: 50 }],
    );
    // Net 50 + tax 3% 1.50 = 51.50; TCS Round(0.515, 0) = 1; 52.50 rounds half-even to 52.
    expect(saved.totals.total).toBe(52);
    const [h] = await owner.$queryRawUnsafe<any[]>(
      `SELECT "TCS_AMT"::float tcs,"TOT_AMT"::float total,"BILL_OS"::float os FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      String(saved.vchNo).padStart(5, '0'),
    );
    expect(h).toEqual({ tcs: 1, total: 52, os: 52 });
  });

  it.each([
    [250, 2],
    [350, 4],
  ])('rounds TCS half-even on %s (TR_PURC.cs:15072)', async (amount, expectedTcs) => {
    const saved = await createPurchase(
      runtime,
      purchaseInput({
        taxRatePct: 0,
        tcsCode: 'T1',
        tcsPct: 1,
        cashAmt: 0,
        cardAmt: 0,
        chequeAmt: 0,
      }),
      [{ itCode: 'LOOSE', netWt: 1, touch: 100, metalAmount: amount }],
    );
    const [h] = await owner.$queryRawUnsafe<any[]>(
      `SELECT "TCS_AMT"::float tcs,"TOT_AMT"::float total FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      String(saved.vchNo).padStart(5, '0'),
    );
    expect(h).toEqual({ tcs: expectedTcs, total: amount + expectedTcs });
  });

  it.each([
    ['Y', 'ROUND'],
    ['N', 'ROUND'],
    ['Y', ''],
  ])(
    'computes TCS and posts a non-A book (labour %s, TCS account "%s")',
    async (withLabour, taxAccount) => {
      await owner.$executeRawUnsafe(
        `UPDATE "BOOK_DATA" SET "ITM_TYPE"='G' WHERE tenant_id=$1 AND "CO_BOOK"='PUR'`,
        TENANT,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "TAX_MAST" (tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_AC") VALUES ($1,$2,'TC',0,'ROUND')`,
        TENANT,
        CO,
      );
      await owner.$executeRawUnsafe(
        `UPDATE "CO_SET" SET "PURC_WITH_LBR"=$2 WHERE tenant_id=$1`,
        TENANT,
        withLabour,
      );
      await owner.$executeRawUnsafe(
        `UPDATE "TAX_MAST" SET "TAX_AC"=$2 WHERE tenant_id=$1 AND "TAX_CODE"='TC'`,
        TENANT,
        taxAccount,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "BOOK_DETL" (tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,$2,$3,'PUR',4,'LAB','PURCHASE','I')`,
        TENANT,
        CO,
        LC,
      );
      const attempt = createPurchase(
        runtime,
        purchaseInput({
          tcsCode: 'TC',
          tcsPct: 0.1,
          cashAmt: 0,
          cardAmt: 0,
          chequeAmt: 0,
        }),
        [
          {
            itCode: 'LOOSE',
            netWt: 1,
            touch: 100,
            metalAmount: 200000,
            labourType: 'fixed',
            labourFixed: 100,
            otherAmount: 20,
          },
        ],
      );
      // A TCS code without a tax account is refused: the desktop would post no TCS leg (Ac_Ledr.cs:434).
      if (!taxAccount) {
        await expect(attempt).rejects.toThrow('TCS code TC has no tax account in the Tax master');
        return;
      }
      const saved = await attempt;
      // 200120 + 3% 6003.60 = 206123.60; whole-rupee TCS = 206.
      const [h] = await owner.$queryRawUnsafe<any[]>(
        `SELECT "TCS_AMT"::float tcs,"TOT_AMT"::float total,"BILL_OS"::float os FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        TENANT,
        String(saved.vchNo).padStart(5, '0'),
      );
      expect(h).toEqual({ tcs: 206, total: 206329.6, os: 206329.6 });
      const legs = await owner.$queryRawUnsafe<any[]>(
        `SELECT "AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,"LEDR_KEY" k FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        TENANT,
        String(saved.vchNo).padStart(5, '0'),
      );
      // TCS leg 13 (Ac_Ledr.cs:434; B255 source numbering).
      expect(legs.find((l) => String(l.k).endsWith('13'))).toMatchObject({
        ac: taxAccount,
        ld: 'SUPP',
        dr: 206,
        cr: 0,
      });
      expect(legs.find((l) => l.ac === 'CTRL')).toMatchObject({
        dr: withLabour === 'Y' ? 200120 : 200000,
        cr: 0,
      });
      if (withLabour === 'N')
        expect(legs.find((l) => l.ac === 'LAB')).toMatchObject({
          ac: 'LAB',
          ld: 'SUPP',
          dr: 120,
          cr: 0,
        });
      expect(saved.totals.total).toBe(h.total);
      expect(legs.some((l) => l.ac === 'PURCAC')).toBe(false);
      expect(legs.reduce((n, l) => n + l.dr - l.cr, 0)).toBeCloseTo(0, 2);
      // Purc_Rojmel (Ac_Rojmel.cs:115-177) on the data's codes, as the real data (TCS credited on type 04):
      // item 01 (:119/:124), labour 02 on slot 4 only when PURC_WITH_LBR = 'N' (:126), tax 03 DR (:136),
      // TCS 04 CR (:138), party 08 CR BILL_OS against slot 1 named the supplier (:156).
      const day: Array<Record<string, unknown>> = await owner.$queryRawUnsafe(
        `SELECT substr("LEDR_KEY",22,2) t,btrim("AC_CODE"::text) ac,btrim("LD_CODE"::text) ld,
                "DR_AMT"::float dr,"CR_AMT"::float cr,coalesce("AC_NAME",'') nm
           FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
        TENANT,
        String(saved.vchNo).padStart(5, '0'),
      );
      expect(day.map((r) => r.t)).toEqual(
        // Purc_Rojmel source codes (B255): item 01 with labour (:119) or 02 alone (:124), labour 03 (:126), tax 06
        // (:136), TCS 07 (:138), party 13 (:156).
        withLabour === 'Y' ? ['01', '06', '07', '13'] : ['02', '03', '06', '07', '13'],
      );
      const byType = (t: string) => day.find((r) => r.t === t)!;
      expect(byType(withLabour === 'Y' ? '01' : '02')).toMatchObject({
        ld: 'SUPP',
        dr: withLabour === 'Y' ? 200120 : 200000,
      });
      if (withLabour === 'N')
        expect(byType('03')).toMatchObject({ ac: 'LAB', ld: 'SUPP', dr: 120, cr: 0, nm: '' });
      expect(byType('06')).toMatchObject({ ld: 'SUPP', dr: 6003.6, cr: 0, nm: '' });
      expect(byType('07')).toMatchObject({ ac: 'ROUND', ld: 'SUPP', dr: 0, cr: 206, nm: '' });
      expect(byType('13')).toMatchObject({ ac: 'SUPP', ld: 'CTRL', dr: 0, cr: 206329.6 });
      expect(byType('13').nm).not.toBe('');
      const taxes = await owner.$queryRawUnsafe<any[]>(
        `SELECT "SR_NO"::int sr,"TOT_AMT"::float total FROM "TAX_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        TENANT,
        String(saved.vchNo).padStart(5, '0'),
      );
      expect(taxes.length).toBeGreaterThan(0);
      // B280: every Purc_GST row holds the bill's total, the other amount of 20 inside (Ac_Tax.cs:124, :126).
      for (const row of taxes) expect(row.total).toBe(206329.6);
    },
  );

  /**
   * G02 / N32. "Tag Wise Purc" opens TR_PURC_HM on a TAG PURCHASE book (MDI_FORM.cs:8540-8541) and the form
   * posts it through the same Purc_Ledr / Purc_Rojmel / Purc_GST / Purc_Stk routines as a PURCHASE book
   * (TR_PURC_HM.cs:8426-8441). The web purchase writer used to refuse every TAG PURCHASE book.
   */
  it('posts a TAG PURCHASE book exactly like a PURCHASE book, and supports reopen and delete', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
         "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE","BOOK_TYPE")
       VALUES ($1,$2,$3,'TPR','Tag Wise Purchase','CPB','TAG PURCHASE','I','Y','PR_DATA','A','T')`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,$2,$3,'TPR',1,'CTRL','TAG PURCHASE','I'),($1,$2,$3,'TPR',2,'CASH','TAG PURCHASE','I'),
              ($1,$2,$3,'TPR',3,'ROUND','TAG PURCHASE','I')`,
      TENANT,
      CO,
      LC,
    );
    const tagScope = { ...scope, coBook: 'TPR' };
    const lines = [{ ...firstLines[1]! }];
    const regular = await createPurchase(runtime, purchaseInput(), lines);
    const tagged = await createPurchase(runtime, purchaseInput({ scope: tagScope }), lines);
    const footprint = async (book: string, vchNo: number) => {
      const out: Record<string, unknown[]> = {};
      for (const table of [
        'PR_DATA',
        'PR_DETL',
        'AC_DATA',
        'TAX_DATA',
        'MAIN_STOCK',
        'ROJ_MEL_DATA',
      ]) {
        out[table] = (await owner.$queryRawUnsafe(
          // WITH_STOCK differs by design: a TAG PURCHASE line stores 'N' (TR_PURC_HM.cs:8025, WP-28 D5). The item has no
          // PR_CODE, so NewTagNo gives it no number (TR_PURC_HM.cs:5826-5829) and it stays untagged.
          `SELECT to_jsonb(t) - ARRAY['row_id','CO_BOOK','VCH_NO','LEDR_KEY','HD_VCH_NO','VCH_TIME',
                  'ENTRY_TIME','BOOK_NAME','MAIN_BOOK','WITH_STOCK','TAG_NO','VCH_SRNO'] AS r
             FROM "${table}" t WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3
            ORDER BY to_jsonb(t) - ARRAY['row_id','CO_BOOK','VCH_NO','LEDR_KEY','HD_VCH_NO','VCH_TIME',
                  'ENTRY_TIME','BOOK_NAME','MAIN_BOOK','WITH_STOCK','TAG_NO','VCH_SRNO']`,
          TENANT,
          book,
          String(vchNo).padStart(5, '0'),
        )) as unknown[];
      }
      return out;
    };
    const a = await footprint('PUR', regular.vchNo);
    const b = await footprint('TPR', tagged.vchNo);
    expect(b.AC_DATA!.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    await expect(getPurchase(runtime, tagScope, tagged.vchNo)).resolves.toMatchObject({
      acCode: 'SUPP',
      lines: [{ itCode: 'LOOSE', tagNo: '' }],
    });
    await deletePurchase(runtime, {
      scope: tagScope,
      vchNo: tagged.vchNo,
      deleteUser: 'tester',
      expectedVersion: await versionOfPurchase(runtime, tagScope, tagged.vchNo),
    });
    const remaining = (await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TPR'`,
      TENANT,
    )) as Array<{ n: number }>;
    expect(remaining[0]?.n).toBe(0);
  });

  it('creates, opens and edits with independent numbering and preserved identity without delete audit', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    expect(created.vchNo).toBe(8);

    const persisted = (await owner.$queryRawUnsafe(
      `SELECT p."VCH_NO",p."HD_VCH_NO",p."MAIN_USER",p."VCH_TIME"::date::text time_date,
              to_char(p."VCH_TIME",'HH24:MI:SS.MS') clock,t."BOOK_NAME"
         FROM "PR_DATA" p JOIN "TEMP_BOOK_DATA" t
           ON t.tenant_id=p.tenant_id AND t."CO_CODE"=p."CO_CODE" AND t."LC_CODE"=p."LC_CODE"
          AND t."CO_BOOK"=p."CO_BOOK" AND t."VCH_NO"=p."HD_VCH_NO"
        WHERE p.tenant_id=$1 AND p."VCH_NO"='00008'`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(persisted[0]).toMatchObject({
      VCH_NO: '00008',
      HD_VCH_NO: '00041',
      MAIN_USER: 'original-user',
      time_date: DAY,
      BOOK_NAME: 'Configured Purchase Book',
    });
    const originalClock = String(persisted[0]?.clock);

    await expect(getPurchase(runtime, scope, created.vchNo)).resolves.toMatchObject({
      voucherNo: '00008',
      hiddenVoucherNo: '00041',
      mainUser: 'original-user',
      vchDate: DAY,
      acCode: 'SUPP',
      lines: [
        { itCode: 'GOLD', tagNo: 'TAG001', vchSrno: 1 },
        { itCode: 'LOOSE', tagNo: '' },
      ],
      tags: [{ itCode: 'GOLD', tagNo: 'TAG001', vchSrno: 1 }],
    });

    await expect(
      editPurchase(
        runtime,
        purchaseInput({
          mainUser: 'different-user',
          acName: 'request-controlled spoof',
          vchDate: '2024-04-11',
        }),
        replacementLines.map((line) => ({ ...line, metal: 'S' as const })),
        created.vchNo,
        await versionOfPurchase(
          runtime,
          purchaseInput({
            mainUser: 'different-user',
            acName: 'request-controlled spoof',
            vchDate: '2024-04-11',
          }).scope,
          created.vchNo,
        ),
      ),
    ).resolves.toMatchObject({ vchNo: 8 });

    const edited = (await owner.$queryRawUnsafe(
      `SELECT p."HD_VCH_NO",p."MAIN_USER",p."AC_NAME",p."IT_TYPE",to_char(p."VCH_TIME",'HH24:MI:SS.MS') clock,
              p."VCH_TIME"::date::text time_date,
              (SELECT count(*)::int FROM "PR_DETL" d WHERE d.tenant_id=$1 AND d."VCH_NO"='00008') details,
              (SELECT count(*)::int FROM "DELETE_DATA" x WHERE x.tenant_id=$1) audits,
              (SELECT count(*)::int FROM "BAR_DETL" b WHERE b.tenant_id=$1
                AND b."CO_BOOK"='PUR' AND b."VCH_NO"='00008' AND b."TAG_NO"='TAG002') tags,
              (SELECT count(*)::int FROM "MAIN_STOCK" m WHERE m.tenant_id=$1
                AND m."CO_BOOK"='PUR' AND m."VCH_NO"='00008' AND m."TAG_NO"='TAG002'
                AND m."ITM_SIGN"='+') tag_receipts,
              (SELECT count(*)::int FROM "BAR_DETL" b WHERE b.tenant_id=$1
                AND b."CO_BOOK"='PUR' AND b."VCH_NO"='00008' AND b."TAG_NO"='TAG001') old_tags
         FROM "PR_DATA" p WHERE p.tenant_id=$1 AND p."VCH_NO"='00008'`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(edited[0]).toMatchObject({
      HD_VCH_NO: '00041',
      MAIN_USER: 'original-user',
      AC_NAME: 'Lifecycle Supplier',
      IT_TYPE: 'G',
      clock: originalClock,
      time_date: '2024-04-11',
      details: 2,
      audits: 0,
      tags: 1,
      tag_receipts: 1,
      old_tags: 0,
    });

    // GV-PRDETL-001/002: TR_PURC.cs mSG_PR[Row,40] = lbrAmt + othAmt + itmAmt at TWO decimals (no
    // Math.Round — unlike the sale line total), and mSG_PR[Row,44] = total + commission when tax% = 0.
    const prMoney = (await owner.$queryRawUnsafe(
      `SELECT "ITM_AMT"::float itm, "LBR_AMT"::float lbr, "OTH_AMT"::float oth,
              "COMM_AMT"::float comm, "TOT_AMT"::float tot, "NET_AMT"::float net
         FROM "PR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00008' ORDER BY "SR_NO"`,
      TENANT,
    )) as Array<{ itm: number; lbr: number; oth: number; comm: number; tot: number; net: number }>;
    expect(prMoney.length).toBeGreaterThan(0);
    for (const row of prMoney) {
      const expectedTotal = Math.round((row.itm + row.lbr + row.oth) * 100) / 100;
      expect(row.tot).toBeCloseTo(expectedTotal, 2);
      expect(row.net).toBeCloseTo(Math.round((expectedTotal + row.comm) * 100) / 100, 2);
    }
  }, 30_000);

  it('stores whole-rupee Purchase components and preserves a 0.40 line adjunct downstream', async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET"
          SET "PR_AMT_TYPE"='F',"TAX_ROF"=2,"LBR_ROF"=2
        WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW"
          SET "TOT_AMT_ROF"=0,"LBR_WITH_GHT"='Y'
        WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );

    const created = await createPurchase(
      runtime,
      purchaseInput({ cashAmt: 0, cardAmt: 0, chequeAmt: 0, tcsAmount: 0, tdsAmount: 0 }),
      [
        {
          itCode: 'LOOSE',
          pcs: 1,
          grossWt: 10,
          netWt: 10,
          ghtWt: 0,
          touch: 91.6,
          rate: 6123.45,
          rateType: 'G',
          labourType: 'per_gram',
          labourRate: 237.5,
          otherAmount: 0.4,
          metal: 'G' as const,
        },
      ],
    );
    const vchNo = String(created.vchNo).padStart(5, '0');

    const rows = (await owner.$queryRawUnsafe(
      `SELECT d."ITM_FINE"::float fine,d."ITM_AMT"::float item,d."LBR_AMT"::float labour,
              d."OTH_AMT"::float other,d."TOT_AMT"::float detail_total,d."NET_AMT"::float detail_net,
              h."LBR_AMT"::float header_labour,h."OTH_AMT"::float header_other,
              h."NET_AMT"::float header_net,h."TAX_AMT"::float tax,h."CGST_TAX"::float cgst,
              h."SGST_TAX"::float sgst,h."IGST_TAX"::float igst,h."ROF_AMT"::float round_off,
              h."TOT_AMT"::float total,h."BILL_OS"::float bill_os,
              s."ITM_SIGN" stock_sign,s."ITM_AMT"::float stock_item,
              s."LBR_AMT"::float stock_labour,s."OTH_AMT"::float stock_other,
              s."NET_AMT"::float stock_net
         FROM "PR_DETL" d
         JOIN "PR_DATA" h USING (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO")
         JOIN "MAIN_STOCK" s USING (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO")
        WHERE d.tenant_id=$1 AND d."CO_BOOK"=$2 AND d."VCH_NO"=$3`,
      TENANT,
      BOOK,
      vchNo,
    )) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      fine: 9.16,
      item: 56091,
      labour: 2375,
      other: 0.4,
      detail_total: 58466.4,
      detail_net: 58466.4,
      header_labour: 2375,
      header_other: 0.4,
      header_net: 58466,
      tax: 1753.98,
      cgst: 876.99,
      sgst: 876.99,
      igst: 0,
      round_off: 0, // only a typed round-off is stored (TR_PURC.cs:12600; owner decision 1B)
      total: 60220,
      bill_os: 60220,
      stock_sign: '+',
      stock_item: 56091,
      stock_labour: 2375,
      stock_other: 0.4,
      stock_net: 58466.4,
    });

    const taxRows = (await owner.$queryRawUnsafe(
      `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax
         FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      TENANT,
      BOOK,
      vchNo,
    )) as Array<{ net: number; tax: number }>;
    expect(taxRows).toHaveLength(2);
    expect(taxRows.every((row) => row.net === 58466)).toBe(true);
    expect(taxRows.reduce((sum, row) => sum + row.tax, 0)).toBeCloseTo(1753.98, 2);

    const ledger = (await owner.$queryRawUnsafe(
      `SELECT btrim("AC_CODE"::text) ac,"DR_AMT"::float dr,"CR_AMT"::float cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      TENANT,
      BOOK,
      vchNo,
    )) as Array<{ ac: string; dr: number; cr: number }>;
    expect(ledger).toEqual(
      expect.arrayContaining([
        { ac: 'SUPP', dr: 0, cr: 60220 },
        { ac: 'PURCAC', dr: 58466, cr: 0 },
        { ac: 'GSTLED', dr: 1753.98, cr: 0 },
      ]),
    );
    // 60,219.98 rounds to 60,220 and the 0.02 is posted nowhere, as on the desktop (owner decision 1B).
    expect(ledger.some((row) => row.ac === 'ROUND')).toBe(false);
    expect(ledger.reduce((sum, row) => sum + row.dr, 0)).toBeCloseTo(60219.98, 2);
    expect(ledger.reduce((sum, row) => sum + row.cr, 0)).toBeCloseTo(60220, 2);

    const rojmel = (await owner.$queryRawUnsafe(
      `SELECT btrim("AC_CODE"::text) ac,btrim(coalesce("IT_CODE"::text,'')) item,
              "SIGN" stock_sign,"ITM_AMT"::float item_amount,"LBR_AMT"::float labour,
              "OTH_AMT"::float other,"NET_AMT"::float net,"DR_AMT"::float dr,"CR_AMT"::float cr
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      TENANT,
      BOOK,
      vchNo,
    )) as Array<Record<string, unknown>>;
    expect(rojmel).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ac: 'PURCAC',
          item: 'LOOSE',
          stock_sign: '+',
          item_amount: 56091,
          labour: 2375,
          other: 0.4,
          net: 58466.4,
          dr: 58466.4,
          cr: 0,
        }),
        expect.objectContaining({ ac: 'GSTLED', item: '', dr: 1753.98, cr: 0 }),
        expect.objectContaining({ ac: 'SUPP', item: '', dr: 0, cr: 60220 }),
      ]),
    );
  }, 30_000);

  /**
   * Owner decision 1B (2026-11-27): PR_DATA.ROF_AMT is only the typed round-off (TR_PURC.cs:12600), added before the
   * bill total's rounding (:15085) and posted as leg 26 on slot 3 (Ac_Ledr.cs:460); the total's own rounding is not.
   */
  it('posts only a typed round-off, as leg 26 on slot 3, and leaves the total rounding unposted', async () => {
    // Row 4 is the round-off only when PR_TDS_TAX is not 'Y' (TR_PURC.cs:12590-12600).
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=0,"PR_TDS_TAX"='N' WHERE tenant_id=$1`,
      TENANT,
    );
    const save = (roundOffAmount?: number) =>
      createPurchase(
        runtime,
        purchaseInput({ cashAmt: 0, cardAmt: 0, chequeAmt: 0, roundOffAmount }),
        [{ itCode: 'LOOSE', netWt: 1, touch: 100, metalAmount: 1010 }],
      );
    const read = async (vchNo: number) => {
      const vch = String(vchNo).padStart(5, '0');
      const [h] = await owner.$queryRawUnsafe<any[]>(
        `SELECT "TAX_AMT"::float tax,"ROF_AMT"::float rof,"TOT_AMT"::float tot FROM "PR_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        TENANT,
        BOOK,
        vch,
      );
      const legs = await owner.$queryRawUnsafe<any[]>(
        `SELECT right(rtrim("LEDR_KEY"),2) leg,btrim("AC_CODE"::text) ac,"DR_AMT"::float dr,"CR_AMT"::float cr
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        TENANT,
        BOOK,
        vch,
      );
      const off = Math.round(legs.reduce((t, l) => t + l.dr - l.cr, 0) * 100) / 100 || 0;
      return { h, legs, off };
    };
    // 1,010 + 3% 30.30 = 1,040.30 rounds to 1,040: ROF_AMT 0, no round-off leg, the ledger 0.30 over on the debit side.
    const plain = await read((await save()).vchNo);
    expect(plain.h).toEqual({ tax: 30.3, rof: 0, tot: 1040 });
    expect(plain.legs.some((l) => l.leg === '26' || l.leg === '99' || l.ac === 'ROUND')).toBe(
      false,
    );
    expect(plain.off).toBe(0.3);
    // A typed -0.30: 1,040.00 exactly; leg 26 credits slot 3 ABS(ROF_AMT) and the voucher balances.
    const typed = await read((await save(-0.3)).vchNo);
    expect(typed.h).toEqual({ tax: 30.3, rof: -0.3, tot: 1040 });
    expect(typed.legs.filter((l) => l.leg === '26')).toEqual([
      { leg: '26', ac: 'ROUND', dr: 0, cr: 0.3 },
    ]);
    expect(typed.off).toBe(0);
    // A typed +0.70: Round(1,041.00) = 1,041; leg 26 debits slot 3.
    const up = await read((await save(0.7)).vchNo);
    expect(up.h).toMatchObject({ rof: 0.7, tot: 1041 });
    expect(up.legs.filter((l) => l.leg === '26')).toEqual([
      { leg: '26', ac: 'ROUND', dr: 0.7, cr: 0 },
    ]);
    expect(up.off).toBe(0);
    expect(
      ((await getPurchase(runtime, scope, (await save(0.7)).vchNo)) as any).roundOffAmount,
    ).toBe(0.7);
  }, 30_000);

  it("reopens an old web purchase's computed round-off as 0 and re-saves it without the '99' leg", async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=0,"PR_TDS_TAX"='N' WHERE tenant_id=$1`,
      TENANT,
    );
    const input = purchaseInput({ cashAmt: 0, cardAmt: 0, chequeAmt: 0 });
    const lines = [{ itCode: 'LOOSE', netWt: 1, touch: 100, metalAmount: 1010 }];
    const created = await createPurchase(runtime, input, lines);
    const vch = String(created.vchNo).padStart(5, '0');
    // The previous web stored the computed -0.30 and posted it as its own leg '99' (synthetic copy).
    await owner.$executeRawUnsafe(
      `UPDATE "PR_DATA" SET "ROF_AMT"=-0.3 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      TENANT,
      BOOK,
      vch,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","LEDR_KEY",
         "AC_CODE","LD_CODE","DR_AMT","CR_AMT","SIGN")
       VALUES ($1,$2,$3,$4,$5,$6,'PURC',$7,'ROUND','SUPP',0,0.3,'C')`,
      TENANT,
      CO,
      LC,
      YEAR,
      BOOK,
      vch,
      `${CO}${LC}${YEAR}${BOOK}${vch}99`,
    );
    const view: any = await getPurchase(runtime, scope, created.vchNo);
    expect(view.roundOffAmount).toBe(0);
    await editPurchase(
      runtime,
      { ...input, roundOffAmount: view.roundOffAmount },
      lines,
      created.vchNo,
      view.version,
    );
    const [h] = await owner.$queryRawUnsafe<any[]>(
      `SELECT "ROF_AMT"::float rof,"TOT_AMT"::float tot FROM "PR_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      TENANT,
      BOOK,
      vch,
    );
    expect(h).toEqual({ rof: 0, tot: 1040 });
    const legs = await owner.$queryRawUnsafe<any[]>(
      `SELECT right(rtrim("LEDR_KEY"),2) leg FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      TENANT,
      BOOK,
      vch,
    );
    expect(legs.some((l) => l.leg === '99' || l.leg === '26')).toBe(false);
  }, 30_000);

  it('rejects and fully rolls back edit after a created tag was sold', async () => {
    const created = await createPurchase(runtime, purchaseInput(), [firstLines[0]!]);
    await createSale(
      runtime,
      {
        scope: { ...scope, coBook: 'SAL' },
        mainUser: 'seller',
        acCode: 'CUST',
        acName: 'Lifecycle Customer',
        vchDate: DAY,
        taxRatePct: 3,
        interState: false,
      },
      [
        {
          itCode: 'GOLD',
          tagNo: 'TAG001',
          vchSrno: 1,
          pcs: 1,
          grossWt: 10,
          netWt: 10,
          touch: 91.6,
          metalAmount: 1100,
        },
      ],
    );
    const before = await getPurchase(runtime, scope, created.vchNo);

    // TR_PURC.cs:12390-13380 never looks at the sale on an edit; the web lets the edit through as long as the sold tag
    // itself comes back unchanged (assertSoldTagsKept), and refuses one that drops or changes it.
    await expect(
      editPurchase(
        runtime,
        purchaseInput(),
        replacementLines,
        created.vchNo,
        await versionOfPurchase(runtime, purchaseInput().scope, created.vchNo),
      ),
    ).rejects.toEqual(
      expect.objectContaining<Partial<PurchaseValidationError>>({
        name: 'PurchaseValidationError',
        // G364: the refusal in plain words (Z10).
        message:
          'Tag TAG001 is already sold or issued, so its weight, pieces and item cannot be changed and its line ' +
          'cannot be removed. Nothing was saved. The rate, the party and the other lines can still be changed.',
      }),
    );

    expect(await getPurchase(runtime, scope, created.vchNo)).toEqual(before);
    const state = (await owner.$queryRawUnsafe(
      `SELECT
         (SELECT count(*)::int FROM "DELETE_DATA" WHERE tenant_id=$1) audits,
         (SELECT count(*)::int FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='PUR'
           AND "VCH_NO"='00008' AND "TAG_NO"='TAG001') purchase_tags,
         (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='SAL'
           AND "TAG_NO"='TAG001' AND "VCH_SRNO"=1 AND "ITM_SIGN"='-') sale_issues`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(state[0]).toEqual({ audits: 0, purchase_tags: 1, sale_issues: 1 });
  }, 30_000);

  it('refuses a voucher whose footer totals are all zero, in desktop wording', async () => {
    // TR_PURC.cs: labour amount + pieces + gross weight + net amount all zero means no content.
    await expect(
      createPurchase(runtime, purchaseInput(), [
        {
          itCode: 'LOOSE',
          pcs: 0,
          grossWt: 0,
          netWt: 0,
          touch: 0,
          metalAmount: 0,
          metal: 'G' as const,
        },
      ]),
    ).rejects.toThrow('Please Insert Party Entry And Try.....');
  }, 30_000);

  it('freezes the item code of a tagged line on edit, in desktop wording', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    // TR_PURC.cs ItCodeLock: TAG001 already carries GOLD in stock, so the item code cannot change.
    await expect(
      editPurchase(
        runtime,
        purchaseInput(),
        [{ ...firstLines[0], itCode: 'LOOSE' }, firstLines[1]!],
        created.vchNo,
        await versionOfPurchase(runtime, purchaseInput().scope, created.vchNo),
      ),
    ).rejects.toThrow(
      'You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag',
    );
  }, 30_000);

  it('allows an edit that keeps the tagged item code, and lets untagged lines change freely', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    const edited = await editPurchase(
      runtime,
      purchaseInput(),
      [
        { ...firstLines[0]!, netWt: 9.5 },
        { ...firstLines[1], itCode: 'GOLD' },
      ],
      created.vchNo,
      await versionOfPurchase(runtime, purchaseInput().scope, created.vchNo),
    );
    expect(String(edited.vchNo).padStart(5, '0')).toBe(String(created.vchNo).padStart(5, '0'));
  }, 30_000);

  it('rejects an edit locked by the persisted date and leaves the voucher unchanged', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    const before = await getPurchase(runtime, scope, created.vchNo);
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "LOCK_DATE"=$1::date WHERE tenant_id=$2 AND "CO_CODE"=$3`,
      DAY,
      TENANT,
      CO,
    );

    await expect(
      editPurchase(
        runtime,
        purchaseInput({ vchDate: '2024-04-20' }),
        replacementLines,
        created.vchNo,
        await versionOfPurchase(
          runtime,
          purchaseInput({ vchDate: '2024-04-20' }).scope,
          created.vchNo,
        ),
      ),
    ).rejects.toBeInstanceOf(PeriodLockValidationError);

    expect(await getPurchase(runtime, scope, created.vchNo)).toEqual(before);
    const state = (await owner.$queryRawUnsafe(
      `SELECT
         (SELECT count(*)::int FROM "DELETE_DATA" WHERE tenant_id=$1) audits,
         (SELECT count(*)::int FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='PUR'
           AND "VCH_NO"='00008' AND "TAG_NO"='TAG001') tags,
         (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='PUR'
           AND "VCH_NO"='00008' AND "TAG_NO"='TAG001' AND "ITM_SIGN"='+') receipts`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(state[0]).toEqual({ audits: 0, tags: 1, receipts: 1 });
  }, 30_000);

  it('rejects an edit locked only by the requested date and leaves the voucher unchanged', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    const before = await getPurchase(runtime, scope, created.vchNo);
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "LOCK_DATE"='2024-04-09'::date WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );

    await expect(
      editPurchase(
        runtime,
        purchaseInput({ vchDate: '2024-04-09' }),
        replacementLines,
        created.vchNo,
        await versionOfPurchase(
          runtime,
          purchaseInput({ vchDate: '2024-04-09' }).scope,
          created.vchNo,
        ),
      ),
    ).rejects.toBeInstanceOf(PeriodLockValidationError);
    expect(await getPurchase(runtime, scope, created.vchNo)).toEqual(before);
  }, 30_000);

  it('deletes with one configured-book header audit plus one desktop-shaped row per purchase line', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    await owner.$executeRawUnsafe(
      `UPDATE "PR_DATA" SET "TOT_AMT"=500,"CASH_AMT"=5,"CARD_AMT"=4,"CHQ_AMT"=3,
              "IT_TYPE"='G',"PARTY_FINE"=11.5,"VCH_DESC"='purchase deleted'
        WHERE tenant_id=$1 AND "VCH_NO"='00008'`,
      TENANT,
    );
    await expect(
      deletePurchase(runtime, {
        scope,
        vchNo: created.vchNo,
        deleteUser: 'current-user',
        expectedVersion: await versionOfPurchase(runtime, scope, created.vchNo),
      }),
    ).resolves.toEqual({ reversed: true });

    const audits = (await owner.$queryRawUnsafe(
      `SELECT "SR_NO"::int sr,"VCH_TYPE" type,"BOOK_NAME" book,"AC_CODE" ac,"AC_NAME" name,
              "VCH_VAL_DR" dr,"VCH_VAL_CR" cr,"FINE_TYPE" fine_type,
              "VCH_FINE_DR"::float fine_dr,"VCH_FINE_CR"::float fine_cr,
              "HD_VCH_NO" hidden,"MAIN_USER" main_user,"DELETE_USER" delete_user,"VCH_DESC" description
         FROM "DELETE_DATA" WHERE tenant_id=$1 ORDER BY "SR_NO"`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(audits).toHaveLength(3);
    expect(audits[0]).toMatchObject({
      sr: 0,
      type: 'CPB',
      book: 'Configured Purchase Book',
      ac: 'SUPP',
      name: 'Lifecycle Supplier',
      dr: 12,
      cr: 500,
      fine_type: 'G',
      fine_dr: 0,
      fine_cr: 11.5,
      hidden: '00041',
      main_user: 'original-user',
      delete_user: 'current-user',
      description: 'purchase deleted',
    });
    expect(audits[1]).toMatchObject({
      sr: 1,
      type: 'CPB',
      book: 'Configured Purchase Book',
      name: 'Lifecycle Supplier',
      dr: 0,
      cr: 1000,
      fine_type: 'G',
      fine_cr: 9.16,
      description: 'ItCode/GOLD',
    });
    expect(audits[2]).toMatchObject({
      sr: 2,
      dr: 0,
      cr: 200,
      fine_type: 'G',
      fine_cr: 1.8,
      description: 'ItCode/LOOSE',
    });
    const remaining = (await owner.$queryRawUnsafe(
      `SELECT
         (SELECT count(*)::int FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"='00008') headers,
         (SELECT count(*)::int FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "VCH_NO"='00041') temp_rows`,
      TENANT,
    )) as Array<{ headers: number; temp_rows: number }>;
    expect(remaining[0]).toEqual({ headers: 0, temp_rows: 0 });
  }, 30_000);

  // Depth gate (Phase B): the desktop purchase header persists party address/contact, bank and
  // cheque reference, credit terms, bill discount % and the TDS/TCS settlement rows
  // (TR_PURC.cs:12982-13056). Asserted as a full set so a dropped column fails here.
  it('persists every desktop purchase header column', async () => {
    const created = await createPurchase(
      runtime,
      purchaseInput({
        address1: 'Shop 12, Gold Market',
        address2: 'Ring Road',
        address3: 'Near Temple',
        city: 'Rajkot',
        mobile: '9876543210',
        bankName: 'State Bank',
        chequeNo: 'CHQ-8891',
        cardAc: 'CARDAC',
        creditDays: 21,
        discountPct: 1.5,
        tcsCode: 'T1',
        tcsPct: 0.1,
        tcsAmount: 12.34,
        tdsCode: 'TD',
        tdsPct: 0.2,
        tdsAmount: 56.78,
      }),
      firstLines,
    );

    const rows = (await owner.$queryRawUnsafe(
      `SELECT "ADD1","ADD2","ADD3","CITY","MOBILE","BANK_NAME","CHQ_NO","CARD_AC",
              "CR_DAYS"::float cr_days, "DISC_PRC"::float disc_prc,
              "TCS_CODE","TCS_PRC"::float tcs_prc,"TCS_AMT"::float tcs_amt,
              "TDS_CODE","TDS_PRC"::float tds_prc,"TDS_AMT"::float tds_amt,
              "OZ_RATE"::float oz_rate,"OZ_CONV"::float oz_conv,"FX_RATE"::float fx_rate,
              "FX_CODE","MTL_RATE"::float mtl_rate
         FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      String(created.vchNo).padStart(5, '0'),
    )) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    const row = rows[0]!;

    expect(String(row.ADD1 ?? '').trim()).toBe('Shop 12, Gold Market');
    expect(String(row.ADD2 ?? '').trim()).toBe('Ring Road');
    expect(String(row.ADD3 ?? '').trim()).toBe('Near Temple');
    expect(String(row.CITY ?? '').trim()).toBe('Rajkot');
    expect(String(row.MOBILE ?? '').trim()).toBe('9876543210');
    expect(String(row.BANK_NAME ?? '').trim()).toBe('State Bank');
    expect(String(row.CHQ_NO ?? '').trim()).toBe('CHQ-8891');
    expect(String(row.CARD_AC ?? '').trim()).toBe('CARDAC');
    expect(row.cr_days).toBe(21);
    expect(row.disc_prc).toBeCloseTo(1.5, 2);
    expect(String(row.TCS_CODE ?? '').trim()).toBe('T1');
    expect(row.tcs_prc).toBeCloseTo(0.1, 2);
    // TR_PURC.cs:15070-15074 works TCS out only when the net changes; an amount typed after that is saved (:12600).
    expect(row.tcs_amt).toBeCloseTo(12.34, 2);
    expect(String(row.TDS_CODE ?? '').trim()).toBe('TD');
    expect(row.tds_prc).toBeCloseTo(0.2, 2);
    expect(row.tds_amt).toBeCloseTo(56.78, 2);
    // Desktop writes literal zeros/blank for these on the purchase book.
    expect(row.oz_rate).toBe(0);
    expect(row.oz_conv).toBe(0);
    expect(row.fx_rate).toBe(0);
    expect(String(row.FX_CODE ?? '').trim()).toBe('');
    expect(row.mtl_rate).toBe(0);
  }, 30_000);

  // Depth gate (Phase B): PR_IDTL is the stone/diamond sub-detail the desktop writes from the
  // DtIdtlPr grid (TR_PURC.cs:13211-13243). It was previously never written by the web.
  it('writes the stone sub-detail and reverses it on delete', async () => {
    const created = await createPurchase(runtime, purchaseInput(), [
      {
        itCode: 'LOOSE',
        pcs: 1,
        grossWt: 5,
        netWt: 5,
        touch: 91.6,
        metalAmount: 500,
        metal: 'G' as const,
        stones: [
          {
            itCode: 'DIA1',
            dmCode: 'DM1',
            dmName: 'Round Brilliant',
            dmColor: 'VS1',
            dmSize: '2.5MM',
            dmOrigin: 'NATURAL',
            dmRemark: 'centre stone',
            dmSfNo: 'SF-9',
            pcs: 3,
            grossWt: 0.45,
            conPct: 12.5,
            rateType: 'C',
            rate: 45_000,
            amount: 20_250,
            lbrRate: 100,
            lbrAmount: 300,
            netAmount: 20_550,
            conWt: 0.05,
            itType: 'D',
          },
          { isrNo: 2, itCode: 'DIA2', dmCode: 'DM2', pcs: 2, grossWt: 0.2, amount: 5_000 },
        ],
      },
    ]);
    const vchNo = String(created.vchNo).padStart(5, '0');

    const rows = (await owner.$queryRawUnsafe(
      `SELECT "SR_NO"::int sr_no,"ISR_NO"::int isr_no,"IT_CODE","DM_CODE","DM_NAME","DM_COLOR",
              "DM_SIZE","DM_ORIGIN","DM_REMARK","DM_SFNO","IT_PCS"::float it_pcs,
              "IT_GWT"::float it_gwt,"IT_CON_PRC"::float con_prc,"IT_RATE_TYPE",
              "IT_RATE"::float it_rate,"IT_AMT"::float it_amt,"IT_LBR_RATE"::float lbr_rate,
              "IT_LBR_AMT"::float lbr_amt,"IT_NET_AMT"::float net_amt,"IT_CON_WT"::float con_wt,
              "IT_TYPE","AC_CODE","VCH_TYPE","ENTRY_TYPE","INOUT_TYPE","MAIN_USER",
              "VCH_SRNO"::float vch_srno
         FROM "PR_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
      TENANT,
      vchNo,
    )) as Array<Record<string, any>>;
    expect(rows).toHaveLength(2);

    const first = rows[0]!;
    expect(first.sr_no).toBe(1);
    expect(first.isr_no).toBe(1);
    expect(String(first.IT_CODE).trim()).toBe('DIA1');
    expect(String(first.DM_CODE).trim()).toBe('DM1');
    expect(String(first.DM_NAME).trim()).toBe('Round Brilliant');
    expect(String(first.DM_COLOR).trim()).toBe('VS1');
    expect(String(first.DM_SIZE).trim()).toBe('2.5MM');
    expect(String(first.DM_ORIGIN).trim()).toBe('NATURAL');
    expect(String(first.DM_REMARK).trim()).toBe('centre stone');
    expect(String(first.DM_SFNO).trim()).toBe('SF-9');
    expect(first.it_pcs).toBe(3);
    expect(first.it_gwt).toBeCloseTo(0.45, 3);
    expect(first.con_prc).toBeCloseTo(12.5, 2);
    expect(String(first.IT_RATE_TYPE).trim()).toBe('C');
    expect(first.it_rate).toBeCloseTo(45_000, 2);
    expect(first.it_amt).toBeCloseTo(20_250, 2);
    expect(first.lbr_rate).toBeCloseTo(100, 2);
    expect(first.lbr_amt).toBeCloseTo(300, 2);
    expect(first.net_amt).toBeCloseTo(20_550, 2);
    expect(first.con_wt).toBeCloseTo(0.05, 3);
    expect(String(first.IT_TYPE).trim()).toBe('D');
    // Oracle defect B7: VCH_SRNO is not set by TR_PURC.cs:13213-13244, so the desktop column default 0 applies.
    expect(rows.map((r) => r.vch_srno)).toEqual([0, 0]);
    // Header-derived columns come from the book/scope, never from the request body.
    expect(String(first.AC_CODE).trim()).toBe('SUPP');
    expect(String(first.ENTRY_TYPE).trim()).toBe('P');
    expect(String(first.INOUT_TYPE).trim()).toBe('I');
    expect(String(first.MAIN_USER).trim()).toBe('original-user');
    // An explicit ISR_NO is honoured rather than renumbered.
    expect(rows[1]!.isr_no).toBe(2);
    expect(String(rows[1]!.IT_CODE).trim()).toBe('DIA2');

    await deletePurchase(runtime, {
      scope,
      vchNo: created.vchNo,
      deleteUser: 'deleter',
      expectedVersion: await versionOfPurchase(runtime, scope, created.vchNo),
    });
    const after = (await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "PR_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    )) as Array<{ n: number }>;
    expect(after[0]!.n).toBe(0);
  }, 30_000);

  // Depth gate (Phase B): LOT_DETL is the lot register desktop populates after saving a purchase
  // (Ac_Stock.cs:624 `PrKr_Lot`, filtered to MAIN_BOOK IN ('PURCHASE','B2B PURC') and BOOK_INOUT='I').
  it('populates the lot register from the saved purchase and reverses it on delete', async () => {
    const created = await createPurchase(runtime, purchaseInput(), [
      {
        itCode: 'LOOSE',
        pcs: 2,
        grossWt: 6,
        netWt: 6,
        touch: 91.6,
        metalAmount: 600,
        metal: 'G' as const,
        lotNo: 'LOT-77',
        prCode: 'PR',
      },
    ]);
    const vchNo = String(created.vchNo).padStart(5, '0');

    const rows = (await owner.$queryRawUnsafe(
      `SELECT "SR_NO"::int sr_no,"LOT_NO","IT_CODE","IT_PCS"::float it_pcs,"IT_GWT"::float it_gwt,
              "IT_NWT"::float it_nwt,"IT_SIGN","ENTRY_TYPE","VCH_TYPE","INOUT_TYPE","BOOK_NAME",
              "AC_CODE","PR_CODE","DATA_TRFR","TAG_NO","VCH_SRNO"::int vch_srno,"HD_VCH_NO"
         FROM "LOT_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      TENANT,
      vchNo,
    )) as Array<Record<string, any>>;
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.sr_no).toBe(1);
    expect(String(row.LOT_NO).trim()).toBe('LOT-77');
    expect(String(row.IT_CODE).trim()).toBe('LOOSE');
    expect(row.it_pcs).toBe(2);
    expect(row.it_gwt).toBeCloseTo(6, 2);
    expect(row.it_nwt).toBeCloseTo(6, 2);
    // Literals and book-derived values from the desktop statement.
    expect(String(row.IT_SIGN).trim()).toBe('+');
    expect(String(row.ENTRY_TYPE).trim()).toBe('L');
    expect(String(row.VCH_TYPE).trim()).toBe('CPB'); // BOOK_DATA.BOOK_SNAME
    expect(String(row.INOUT_TYPE).trim()).toBe('I'); // BOOK_DATA.BOOK_INOUT
    expect(String(row.BOOK_NAME).trim()).toBe('PURCHASE'); // BOOK_DATA.MAIN_BOOK
    expect(String(row.AC_CODE).trim()).toBe('SUPP');
    expect(String(row.PR_CODE).trim()).toBe('PR');
    expect(String(row.DATA_TRFR).trim()).toBe('N');
    expect(String(row.TAG_NO ?? '').trim()).toBe('');
    expect(row.vch_srno).toBe(0);
    // Desktop stamps HD_VCH_NO with the voucher number here, not the hidden number.
    expect(String(row.HD_VCH_NO).trim()).toBe(vchNo);

    await deletePurchase(runtime, {
      scope,
      vchNo: created.vchNo,
      deleteUser: 'deleter',
      expectedVersion: await versionOfPurchase(runtime, scope, created.vchNo),
    });
    const gone = (await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "LOT_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    )) as Array<{ n: number }>;
    expect(gone[0]!.n).toBe(0);
  }, 30_000);

  // Depth gate (Phase B): USER_DATA is the desktop's per-field edit audit — one row per changed
  // header column on save-over-an-existing-voucher (TR_SALE_RTN.cs:13497-13545, shared by TR_PURC).
  // The web never wrote it, so edits left no record of what changed.
  it('records one USER_DATA row per changed header column on edit', async () => {
    const created = await createPurchase(
      runtime,
      purchaseInput({ mainUser: 'original-user', city: 'Rajkot', creditDays: 21 }),
      firstLines,
    );
    const vchNo = String(created.vchNo).padStart(5, '0');

    await editPurchase(
      runtime,
      purchaseInput({ mainUser: 'editing-user', city: 'Surat', creditDays: 30 }),
      firstLines,
      created.vchNo,
      await versionOfPurchase(
        runtime,
        purchaseInput({ mainUser: 'editing-user', city: 'Surat', creditDays: 30 }).scope,
        created.vchNo,
      ),
    );

    const rows = (await owner.$queryRawUnsafe(
      `SELECT "COL_TYPE","OLD_VAL","NEW_VAL","USER_NAME","NEW_USER","BOOK_NAME","AC_CODE",
              "ENTRY_CHECK","CO_BOOK","VCH_NO"
         FROM "USER_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "COL_TYPE"`,
      TENANT,
      vchNo,
    )) as Array<Record<string, any>>;

    const byColumn = new Map(rows.map((r) => [String(r.COL_TYPE).trim(), r]));
    // Both changed columns are recorded with their before/after values.
    expect(byColumn.has('CITY')).toBe(true);
    expect(byColumn.has('CR_DAYS')).toBe(true);
    expect(String(byColumn.get('CITY')!.OLD_VAL).trim()).toBe('Rajkot');
    expect(String(byColumn.get('CITY')!.NEW_VAL).trim()).toBe('Surat');
    expect(String(byColumn.get('CR_DAYS')!.OLD_VAL).trim()).toBe('21');
    expect(String(byColumn.get('CR_DAYS')!.NEW_VAL).trim()).toBe('30');
    // Unchanged columns must NOT appear: the audit records changes, not the whole header.
    expect(byColumn.has('AC_CODE')).toBe(false);
    expect(byColumn.has('TOT_AMT')).toBe(false);
    // Identity/bookkeeping columns are never reported as changes.
    for (const ignored of ['VCH_TIME', 'HD_VCH_NO', 'MAIN_USER', 'CO_CODE', 'VCH_NO']) {
      expect(byColumn.has(ignored), `${ignored} must not be audited`).toBe(false);
    }
    // Desktop pairs the original entering user with the editing user, and stamps ENTRY_CHECK 'N'.
    const sample = byColumn.get('CITY')!;
    expect(String(sample.USER_NAME).trim()).toBe('original-user');
    expect(String(sample.NEW_USER).trim()).toBe('editing-user');
    expect(String(sample.ENTRY_CHECK).trim()).toBe('N');
    expect(String(sample.AC_CODE).trim()).toBe('SUPP');
    // Desktop stamps the MAIN_BOOK here (FormMainBook), not the book's display name.
    expect(String(sample.BOOK_NAME).trim()).toBe('PURCHASE');

    // The audit survives deletion of the voucher it describes.
    await deletePurchase(runtime, {
      scope,
      vchNo: created.vchNo,
      deleteUser: 'deleter',
      expectedVersion: await versionOfPurchase(runtime, scope, created.vchNo),
    });
    const after = (await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "USER_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    )) as Array<{ n: number }>;
    expect(after[0]!.n).toBe(rows.length);
    expect(after[0]!.n).toBeGreaterThan(0);
  }, 30_000);

  // Depth gate (Phase B): every AC_DATA ledger row carries the desktop's 29-column shape
  // (Ac_Ledr.cs:13). The shared posting layer previously stamped 18 of them.
  it('stamps the full desktop ledger-row shape on AC_DATA', async () => {
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    const vchNo = String(created.vchNo).padStart(5, '0');

    const rows = (await owner.$queryRawUnsafe(
      `SELECT "AC_CODE","LEDR_KEY","IT_TYPE","DATA_TYPE","BILL_NO","CHQ_NO","LDR_NAME","DATA_TRFR",
              "HD_VCH_NO","PARTY_AC_CODE","BOOK_NAME","FINE_RATE"::float fine_rate,
              "BILL_DATE"::text bill_date,"ENTRY_TIME"::text entry_time,"CLR_DATE"::text clr_date
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
      TENANT,
      vchNo,
    )) as Array<Record<string, any>>;
    expect(rows.length).toBeGreaterThan(0);
    const [head] = (await owner.$queryRawUnsafe(
      `SELECT "HD_VCH_NO" FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    )) as Array<Record<string, any>>;

    for (const row of rows) {
      // Desktop literals on every ledger leg.
      expect(String(row.IT_TYPE).trim()).toBe('A');
      expect(String(row.DATA_TYPE).trim()).toBe('A');
      expect(String(row.DATA_TRFR).trim()).toBe('N');
      expect(String(row.BILL_NO ?? '').trim()).toBe('');
      expect(String(row.CHQ_NO ?? '').trim()).toBe('');
      // LDR_NAME: the supplier's name on its bill leg (01) and on the cash credit (Ac_Ledr.cs:377, :454), '' elsewhere.
      const leg = String(row.LEDR_KEY).trim().slice(-2);
      expect(String(row.LDR_NAME ?? '').trim()).toBe(
        leg === '01' || leg === '23' ? 'Lifecycle Supplier' : '',
      );
      expect(row.fine_rate).toBe(0);
      // Every Purc_Ledr leg copies PR_DATA.HD_VCH_NO (Ac_Ledr.cs:377 A.HD_VCH_NO).
      expect(String(row.HD_VCH_NO).trim()).toBe(String(head!.HD_VCH_NO).trim());
      expect(row.bill_date).toBeNull();
      /**
       * PARTY_AC_CODE names the VOUCHER'S party, and only on that party's own leg.
       *
       * This asserted the leg's own account on every row, and the code echoed `AC_CODE` to match — so a contra
       * leg carried the settlement or expense account as though it were a party. Measured over the captured
       * `AC_DATA` rows: a party leg carries the party on 120 of 120, and a contra leg is blank on 79 of 88. The
       * 9 exceptions are multi-party vouchers, where each leg pair carries its own line's party.
       */
      const isPartyLeg = String(row.AC_CODE).trim() === 'SUPP';
      expect(String(row.PARTY_AC_CODE ?? '').trim()).toBe(isPartyLeg ? 'SUPP' : '');
      // ENTRY_TIME takes the row date on every family.
      expect(String(row.entry_time ?? '')).toContain('2024-04-10');
      /**
       * CLR_DATE must be NULL on a PURCHASE ledger row.
       *
       * This previously asserted the row date, and the code stamped it on every family to match. Measured
       * over all 5150 real AC_DATA rows in Live24, the desktop sets CLR_DATE on exactly 345 and only on
       * three books — BANK PAY 130/130, BANK REC 98/98, OPSTK 117/117 — with PURCHASE at 0 of 143 and
       * SALES at 0 of 1020. A clearance date belongs to a bank instrument, not to a purchase.
       */
      expect(row.clr_date).toBeNull();
      // Book name comes from the configured book, and the ledger key is stamped.
      expect(String(row.BOOK_NAME).trim()).toBe('PURCHASE');
      expect(String(row.LEDR_KEY).trim().length).toBeGreaterThan(10);
    }
  }, 30_000);

  /**
   * Oracle defect A18. PR_DATA.IT_TYPE is the hidden header Item Type combo (TR_PURC.cs:12972, TR_PURC_HM.cs:7832),
   * which a new voucher sets from the company metal type, CO_MAST.METAL_TYPE (TR_PURC.cs:11880-11889; blank is 'G',
   * MS_OPNCOMP.cs:481-485), and a reopened voucher keeps (TR_PURC.cs:12144-12149). It is not the first line's metal.
   */
  it('writes the header item type from the company metal type and keeps it on edit', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,$2,'SILV','Silver Bar','S','G01')`,
      TENANT,
      CO,
    );
    const silverLine = [
      {
        itCode: 'SILV',
        pcs: 1,
        grossWt: 50,
        netWt: 50,
        touch: 99,
        metalAmount: 4000,
        metal: 'S' as const,
      },
    ];
    const headerType = async (vchNo: number) =>
      (
        (await owner.$queryRawUnsafe(
          `SELECT "IT_TYPE" FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=lpad($2::text,5,'0')`,
          TENANT,
          vchNo,
        )) as Array<{ IT_TYPE: string }>
      )[0]?.IT_TYPE;

    // No CO_MAST row / blank METAL_TYPE reads as Gold, even for a silver-only bill.
    const gold = await createPurchase(runtime, purchaseInput(), silverLine);
    expect(await headerType(gold.vchNo)).toBe('G');

    // A silver company writes 'S', even for a gold-only bill.
    await owner.$executeRawUnsafe(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","METAL_TYPE") VALUES ($1,$2,'S')`,
      TENANT,
      CO,
    );
    const silver = await createPurchase(runtime, purchaseInput(), firstLines);
    expect(await headerType(silver.vchNo)).toBe('S');

    // The edit keeps the stored type although the company is now silver.
    await editPurchase(
      runtime,
      purchaseInput(),
      silverLine,
      gold.vchNo,
      await versionOfPurchase(runtime, scope, gold.vchNo),
    );
    expect(await headerType(gold.vchNo)).toBe('G');
  }, 30_000);

  /**
   * Oracle defects B5 and B6. The save ends with PrKr_Lot (TR_PURC.cs:13685-13687), which copies only lines with a
   * lot number (Ac_Stock.cs:624 `AND A.LOT_NO <> ''`), and it writes no BILL_OS_DATA at all: the unpaid amount is
   * PR_DATA.BILL_OS (TR_PURC.cs:12773-13688).
   */
  it('writes LOT_DETL only for lot lines and no BILL_OS_DATA, even when the bill is unpaid', async () => {
    const created = await createPurchase(
      runtime,
      purchaseInput({ cashAmt: 0, cardAmt: 0, chequeAmt: 0 }),
      [
        {
          itCode: 'LOOSE',
          pcs: 1,
          grossWt: 4,
          netWt: 4,
          touch: 91.6,
          metalAmount: 400,
          metal: 'G' as const,
        },
        {
          itCode: 'LOOSE',
          pcs: 1,
          grossWt: 3,
          netWt: 3,
          touch: 91.6,
          metalAmount: 300,
          metal: 'G' as const,
          lotNo: 'L-9',
        },
        {
          itCode: 'LOOSE',
          pcs: 1,
          grossWt: 2,
          netWt: 2,
          touch: 91.6,
          metalAmount: 200,
          metal: 'G' as const,
          lotNo: '   ',
        },
      ],
    );
    const vchNo = String(created.vchNo).padStart(5, '0');
    const counts = (
      (await owner.$queryRawUnsafe(
        `SELECT (SELECT count(*)::int FROM "BILL_OS_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2) bill_os,
                (SELECT coalesce(json_agg("SR_NO"::int),'[]'::json) FROM "LOT_DETL"
                  WHERE tenant_id=$1 AND "VCH_NO"=$2) lot_lines,
                (SELECT "BILL_OS"::float FROM "PR_DATA"
                  WHERE tenant_id=$1 AND "CO_BOOK"='PUR' AND "VCH_NO"=$2) header_os`,
        TENANT,
        vchNo,
      )) as Array<{ bill_os: number; lot_lines: number[]; header_os: number }>
    )[0]!;
    expect(counts.bill_os).toBe(0);
    expect(counts.header_os).toBeGreaterThan(0);
    expect(counts.lot_lines).toEqual([2]);
  }, 30_000);

  it('projects the purchase into an INWARD Rojmel (metal in, party credited)', async () => {
    // The mirror of the sale case. Verified against the real desktop database: books 035/037 (gold
    // purchase) write IT_TYPE 'G' with SIGN '+' and 036/038 (silver) write 'S' '+', where the
    // tax-invoice books write '-'. Getting the sign wrong would make a purchase look like a sale in
    // the day book and reverse the shop's metal position.
    await createPurchase(runtime, purchaseInput(), firstLines);
    const rows = (await owner.$queryRawUnsafe(
      `SELECT "AC_CODE","IT_TYPE","SIGN","LEDR_KEY","DR_AMT"::float dr,"CR_AMT"::float cr,"ITM_GWT"::float gwt
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
      TENANT,
    )) as Array<Record<string, unknown>>;
    expect(rows.length).toBeGreaterThan(0);
    const metal = rows.filter((r) => r.IT_TYPE !== 'A');
    expect(metal.length).toBeGreaterThan(0);
    expect(metal.every((r) => r.SIGN === '+')).toBe(true); // metal IN
    expect(metal.every((r) => Number(r.gwt ?? 0) > 0)).toBe(true);
    /**
     * Split by ROW TYPE, because the two item rows book different things.
     *
     * This asserted a debit on every metal row. That holds for the money row (type `01`) but not for the
     * unpriced-metal row (type `14`), which the desktop writes with no money at all — measured on all 51 captured
     * purchases: `14` carries `ITM_FINE` on the party with `DR_AMT` and `CR_AMT` both zero.
     */
    const typeOf = (r: Record<string, unknown>) => String(r.LEDR_KEY ?? '').slice(21, 23);
    const moneyRows = metal.filter((r) => typeOf(r) === '01');
    const metalRows = metal.filter((r) => typeOf(r) === '14');
    expect(moneyRows.length + metalRows.length).toBe(metal.length);
    // Expense debited on an inward voucher, the opposite of a sale's credited revenue.
    expect(moneyRows.every((r) => Number(r.dr ?? 0) > 0 && Number(r.cr ?? 0) === 0)).toBe(true);
    // Weight only: an unpriced line has no value to book yet.
    expect(metalRows.every((r) => Number(r.dr ?? 0) === 0 && Number(r.cr ?? 0) === 0)).toBe(true);
  });

  it('writes exactly the declared set of tables, so a dropped write cannot pass unnoticed', async () => {
    // Same guard as the sales suite, for the reason established there: dropping every tax row from a voucher
    // passed 26 tests because nothing asserted WHICH tables received rows, only the content of the rows the
    // tests happened to read. The probe is schema-driven so a table nobody listed is still covered.
    const created = await createPurchase(runtime, purchaseInput(), firstLines);
    const vch = String(created.vchNo).padStart(5, '0');

    const tables = await voucherTables(owner);
    expect(tables.length, 'the schema must expose voucher tables to probe').toBeGreaterThan(30);
    const touched = await footprintOf(owner, tables, TENANT, vch);

    // Asserted as an exact SET so both directions fail: a table that stops receiving rows, and one that starts
    // receiving them unexpectedly - which is how a duplicate ledger posting appears.
    expect(touched).toEqual(FOOTPRINT_PURCHASE);

    // A footprint check alone would pass if AC_DATA received rows that did not balance.
    const legs = await ledgerLegs(owner, TENANT, vch);
    expect(legs.dr, 'the ledger must actually be posted').toBeGreaterThan(0);
    expect(legs.dr, 'and it must balance').toBeCloseTo(legs.cr, 2);
  });

  // CALLER-LEVEL guard for the Rojmel party row. The shared builder's own condition was always correct; the
  // DEFECT was in this module's argument - it passed `totals.total`, so `outstanding` was never zero and every
  // purchase got a party row. A unit test on the builder passes either way, so the regression has to be caught
  // here, through createPurchase.
  //
  // Real voucher 035/00001 pays 6780.00 cash against a 6780.00 bill and has exactly ONE Rojmel row.
  it('writes no party Rojmel row when the purchase is paid in full', async () => {
    const line = {
      itCode: 'LOOSE',
      pcs: 1,
      grossWt: 1,
      netWt: 1,
      touch: 100,
      /**
       * A RATE, because the voucher this test cites has one.
       *
       * Real 035/00001 carries `ITM_RATE 6780`. The fixture omitted the rate, which now matters: a purchase line
       * taken in at no rate gets the unpriced-metal day-book row (type `14`, on the party), measured on all 51
       * captured purchases. Without a rate this fixture described unpriced metal while claiming to model a priced
       * voucher, and the party row it asserts against would legitimately appear.
       */
      rate: 1000,
      metalAmount: 1000,
      metal: 'G' as const,
    };
    // Settle the bill exactly: no tax, cash equal to the metal amount, nothing else tendered.
    const created = await createPurchase(
      runtime,
      purchaseInput({ taxRatePct: 3, cashAmt: 1030, cardAmt: 0, chequeAmt: 0 }),
      [line],
    );
    const rows = (await owner.$queryRawUnsafe(
      `SELECT "AC_CODE","IT_CODE",coalesce("DR_AMT",0) dr,coalesce("CR_AMT",0) cr
         FROM "ROJ_MEL_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=lpad($6::text,5,'0')
        ORDER BY "LEDR_KEY"`,
      TENANT,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      created.vchNo,
    )) as Array<{ AC_CODE: string; IT_CODE: string; dr: number; cr: number }>;
    // ONE row — the metal line row — not a line row plus a party row.
    const hdr = (await owner.$queryRawUnsafe(
      `SELECT coalesce("BILL_OS",0) os,coalesce("TOT_AMT",0) tot,coalesce("CASH_AMT",0) cash,
              coalesce("KASAR_AMT",0) kasar
         FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=lpad($3::text,5,'0')`,
      TENANT,
      scope.coBook,
      created.vchNo,
    )) as Array<Record<string, unknown>>;
    // A FULLY SETTLED bill writes no PARTY row. That is the property under test, and it holds: measured on
    // the real database, of 47 sales with BILL_OS = 0 none carries a party row, and of 42 with BILL_OS <> 0
    // all 42 do (see shared/rojmel.ts:380-383).
    expect(Number(hdr[0]!.os)).toBe(0);
    expect(rows.filter((r) => String(r.AC_CODE).trim() === 'SUPP')).toHaveLength(0);

    // This voucher is raised with taxRatePct 3, so a TAX row is expected alongside the metal line.
    // Previously this asserted `toHaveLength(1)` and failed, which looked like an over-posting defect but
    // was the assertion forgetting the tax the test itself configured.
    //
    // Desktop reference — Live24 purchase 035/00017, TAX_PRC 3, ROJ_MEL_DATA:
    //     ac=00008  it=ORG  dr=22949     (metal line 1)
    //     ac=00008  it=ORG  dr=16343     (metal line 2)
    //     ac=00085  it=''   dr=1178.76   (TAX account, blank IT_CODE)
    //     ac=000636 it=''   cr=40471     (party — that voucher is not fully settled)
    // Aggregate: taxed purchases average 4.20 Rojmel rows (min 3, max 6); tax-free average 1.75 (min 1).
    // So a tax row with a blank IT_CODE is the desktop's shape, not an extra row.
    const metal = rows.filter((r) => String(r.IT_CODE).trim() === 'LOOSE');
    const tax = rows.filter((r) => String(r.IT_CODE).trim() === '');
    expect(rows).toHaveLength(2);
    expect(metal).toHaveLength(1);
    // The metal row carries its item: every real metal Rojmel row does (240 rows, 0 blank).
    expect(metal[0]!.AC_CODE).not.toBe('SUPP');
    expect(Number(metal[0]!.dr)).toBe(1000);
    // The tax row carries the tax and no item, exactly as ac=00085 does on 035/00017.
    expect(tax).toHaveLength(1);
    expect(Number(tax[0]!.dr)).toBe(30);
  });

  /**
   * WP-08 — reopening a tagged purchase and saving it unchanged must lose nothing.
   *
   * This is the same defect class that P0-06 records for tag opening: `editPurchase` deletes the write set and
   * rebuilds it from its input, so any field the reader does not return is wiped by a save the operator
   * believes changed nothing. `PurchaseLineInput` accepts 45 fields per line and `getPurchase` returns 24 of
   * them, so the exposure is real — and unlike tag opening, `PUT /purchases/:vchNo` is NOT contained by WP-01,
   * which means this path is reachable in production today.
   *
   * The assertion reads the FULL persisted rows rather than a list of field names, so a field added to the
   * writer and forgotten in the reader fails here without anyone editing this test.
   */
  it('preserves every persisted purchase column across reopen and save unchanged', async () => {
    // Values are deliberately non-zero and non-default: a field that defaults to 0 or '' would round-trip by
    // accident and hide the loss this test exists to find.
    const richLine = {
      itCode: 'GOLD',
      tagNo: 'TAGRT01',
      pcs: 1,
      grossWt: 12.345,
      netWt: 11.111,
      touch: 91.6,
      ghtWt: 0.234,
      westPct: 2.5,
      rate: 6100,
      metalAmount: 67777.7,
      labourType: 'percentage' as const,
      labourPct: 3.5,
      labourRate: 55.25,
      otherAmount: 41.5,
      metal: 'G' as const,
      huid: 'HUID9Z8Y',
      designNo: 'D-4711',
      tblCode: '007',
      itDesc: 'ROUND-TRIP ORNAMENT',
      mrp: 99999.5,
      commissionPct: 1.25,
      otherRate: 7.5,
      bagWt: 0.321,
      lessWt: 1.234,
    };

    const created = await createPurchase(runtime, purchaseInput(), [richLine]);

    const snapshot = async (table: string): Promise<Array<Record<string, unknown>>> => {
      const rows = (await owner.$queryRawUnsafe(
        `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        TENANT,
        BOOK,
        String(created.vchNo).padStart(5, '0'),
      )) as Array<Record<string, unknown>>;
      // row_id is a surrogate; the edit path legitimately deletes and re-inserts each row.
      return rows.map((row) => {
        const copy = { ...row };
        delete copy.row_id;
        return copy;
      });
    };

    const before = { PR_DETL: await snapshot('PR_DETL'), BAR_DETL: await snapshot('BAR_DETL') };
    expect(before.PR_DETL).toHaveLength(1);
    expect(before.BAR_DETL, 'the tagged line must have produced a barcode row').toHaveLength(1);

    const reopened = (await getPurchase(runtime, scope, created.vchNo)) as Record<
      string,
      unknown
    > & {
      lines: Array<Record<string, unknown>>;
    };

    // Feed the reopened voucher straight back, which is what an operator pressing save does.
    await editPurchase(
      runtime,
      { ...purchaseInput(), vchDate: String(reopened.vchDate) },
      reopened.lines as never,
      created.vchNo,
      await versionOfPurchase(
        runtime,
        { ...purchaseInput(), vchDate: String(reopened.vchDate) }.scope,
        created.vchNo,
      ),
    );

    const after = { PR_DETL: await snapshot('PR_DETL'), BAR_DETL: await snapshot('BAR_DETL') };

    for (const table of ['PR_DETL', 'BAR_DETL'] as const) {
      const first = before[table][0] ?? {};
      const second = after[table][0] ?? {};
      const changed = Object.keys(first).filter(
        (column) => String(first[column] ?? '') !== String(second[column] ?? ''),
      );
      /**
       * Every column, including `VCH_SRNO`.
       *
       * The tag serial used to move (1 → 2) on an unchanged save, changing the tag IDENTITY and violating plan
       * §7.1 invariants 1 and 2 on a route WP-01 does not contain. `assertPurchaseTagsUnconsumedTx` was already
       * reading and locking the persisted `TAG_NO`/`VCH_SRNO` pairs and discarding them; it now returns them and
       * the writer keeps each tag's serial, mirroring how tag opening threads `ctx.persistedTagSrnos`.
       */
      expect(
        changed,
        `an unchanged save altered ${table}: ${changed.map((c) => `${c} ${String(first[c])} -> ${String(second[c])}`).join('; ')}`,
      ).toEqual([]);
    }

    /**
     * The identity fix must not have traded one defect for a worse one.
     *
     * Reusing a persisted `VCH_SRNO` risks two lines sharing one serial, which would mint a DUPLICATE tag
     * identity — worse than the field loss being fixed, because `BAR_DETL` carries no uniqueness constraint to
     * catch it (WP-07 measured that). So WP-07's data invariants run over this tenant: INV-2 scans for a serial
     * handed out twice, INV-3 for an ornament admitted twice.
     */
    const invariants = await withTenant(runtime, TENANT, (tx) => checkTagInvariants(tx));
    expect(
      invariants.results.flatMap((r) =>
        r.violations.map((v) => `${r.invariant} ${v.identity} ${v.detail}`),
      ),
      'the round trip must leave every tag invariant intact',
    ).toEqual([]);
    expect(
      invariants.results.find((r) => r.invariant.startsWith('INV-2'))!.examined,
      'the invariant scan must have had rows to examine',
    ).toBeGreaterThan(0);
  });
  it('rejects a missing taxRatePct with a named field instead of a DecimalError 500', async () => {
    // FOUND BY RUNNING THE APP, NOT BY THE SUITE. Posting a real voucher through the live stack with
    // no taxRatePct produced `[DecimalError] Invalid argument: undefined` as an unhandled HTTP 500,
    // naming no field. Every fixture here supplies a complete header, so the suite never saw it.
    // The contract declares taxRatePct a required number; omitting it is a caller error and must be
    // reported as one. It is deliberately NOT defaulted to 0, which would silently post a tax-free
    // bill for a company that charges tax and put a wrong figure on a GST return.
    await expect(
      createPurchase(runtime, { ...purchaseInput(), taxRatePct: undefined as unknown as number }, [
        { itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, touch: 90, rate: 6000 },
      ]),
    ).rejects.toThrow(/numeric taxRatePct/);
  });

  /**
   * TR_PURC_HM.cs:8185-8197: a Tag Wise Purchase edit rewrites a tag's BAR_DETL row only when that line's weights
   * or text columns changed, so an unchanged tag keeps its STK_DATE when only the voucher date moves. The plain
   * TR_PURC deletes every tag and rewrites it with the voucher date (TR_PURC.cs:13298, :13347).
   */
  it('a TAG PURCHASE edit keeps an unchanged tag STK_DATE; a changed tag and a plain purchase take the new date', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
         "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE")
       VALUES ($1,$2,$3,'TPS','Tag Wise Purchase S','CPS','TAG PURCHASE','I','Y','PR_DATA','A')`,
      TENANT,
      CO,
      LC,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,$2,$3,'TPS',1,'CTRL','TAG PURCHASE','I'),($1,$2,$3,'TPS',2,'CASH','TAG PURCHASE','I'),
              ($1,$2,$3,'TPS',3,'ROUND','TAG PURCHASE','I')`,
      TENANT,
      CO,
      LC,
    );
    const later = '2024-04-20';
    const lines = [
      { ...firstLines[0]!, tagNo: 'TSK001' },
      { ...firstLines[0]!, tagNo: 'TSK002', grossWt: 5, netWt: 5, metalAmount: 500 },
    ];
    const stkDates = async (book: string, vchNo: number) =>
      (await owner.$queryRawUnsafe(
        `SELECT "TAG_NO" tag,"STK_DATE" stk,"VCH_DATE"::text vch FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        TENANT,
        book,
        String(vchNo).padStart(5, '0'),
      )) as Array<{ tag: string; stk: string; vch: string }>;
    const editDated = async (book: string, vchNo: number, change: boolean) => {
      const bookScope = { ...scope, coBook: book };
      const reopened = (await getPurchase(runtime, bookScope, vchNo)) as {
        lines: Array<Record<string, unknown>>;
      };
      const edited = reopened.lines.map((line, i) =>
        change && i === 1 ? { ...line, grossWt: 6, netWt: 6 } : line,
      );
      await editPurchase(
        runtime,
        purchaseInput({ scope: bookScope, vchDate: later }),
        edited as never,
        vchNo,
        await versionOfPurchase(runtime, bookScope, vchNo),
      );
    };
    const tagged = await createPurchase(
      runtime,
      purchaseInput({ scope: { ...scope, coBook: 'TPS' } }),
      lines,
    );
    expect((await stkDates('TPS', tagged.vchNo)).map((r) => r.stk)).toEqual([DAY, DAY]);
    await editDated('TPS', tagged.vchNo, true);
    expect(await stkDates('TPS', tagged.vchNo)).toEqual([
      { tag: 'TSK001', stk: DAY, vch: later },
      { tag: 'TSK002', stk: later, vch: later },
    ]);

    const plain = await createPurchase(runtime, purchaseInput(), [
      { ...firstLines[0]!, tagNo: 'TSK003' },
    ]);
    await editDated(BOOK, plain.vchNo, false);
    expect(await stkDates(BOOK, plain.vchNo)).toEqual([{ tag: 'TSK003', stk: later, vch: later }]);
  }, 30_000);
});
