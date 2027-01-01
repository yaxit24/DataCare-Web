import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listScopeBooks } from '../src/modules/auth/businessScope.js';
import { provisionCompanyTx, seedCompany } from '../src/modules/ops/seedCompany.js';
import { createSale } from '../src/modules/sales/sales.js';
import { createSaleReturn } from '../src/modules/sales/salesReturn.js';
import { resolveBookAccountTx, resolveBookPolicyTx } from '../src/modules/shared/bookPolicy.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant, tenantTables } from './support/tenantSnapshot.js';

/**
 * G201 (WP-C1G): a new company gets the Lite desktop's Estimate (032) and Credit Note (346) books.
 *
 * The desktop never seeds its Sales-family books in code. A new company copies every BOOK_DATA and BOOK_DETL row of
 * template company 01 (`NewCompParmCreat`, MS_YEAR.cs:1504, called at :1360; the copy statements are :1563-1566, or
 * :1524-1527 from a chosen company), and the one book it adds by code is 346, in the Old Field upgrade script an operator runs
 * from Data Refresh (btnFildUpdate2_Click, MS_UPDATE.cs:23668: 'Credit Note',
 * 'CRNOT', in, type T, series 'CR', in use). The Lite template's enabled Sales-family books are 026 Gold Tax Invoice,
 * 032 Estimate, 046 Sales Return, 346 Credit Note, 020 Sales Order and 081 Order Cancel; the web already seeds one book
 * for each family except the Estimate (type M) and the Credit Note (type T). With more than one book in a family the
 * desktop's book help lists them (CurBookHelp, DC_Main.cs:1490-1545: `CUR_USE = 'Y' ... MAIN_BOOK = <family> ORDER BY
 * BOOK_NAME`), which is the "Estimate, Gold Tax Invoice" and "Credit Note, Sales Return" the Win(2) lab saw.
 *
 * The expected values below are the installer template's own rows (`fixtures/desktop-template/BOOK_DATA.json`, the
 * independent oracle) and the MS_UPDATE.cs:23668 insert, never the web's output. The web's seed is checked against
 * them column by column.
 *
 * Nothing here reads the clock: the fiscal year is an explicit row and the days are literals.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const TENANT = 'lite-sales-books';
const CO = '01';
const LC = '01';
const YEAR = '2024-2025';
const DAY = '2024-04-10';

type TemplateRow = Record<string, string | number | null>;
const template = (file: string): TemplateRow[] =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/desktop-template/${file}.json`, import.meta.url), 'utf8'),
  );
const installerBook = (code: string): TemplateRow => {
  const row = template('BOOK_DATA').find((r) => r.CO_BOOK === code);
  if (!row) throw new Error(`the installer template has no book ${code}`);
  return row;
};

/** The BOOK_DATA columns the web copies from the installer row. Location and company differ by design. */
const TEMPLATE_COLUMNS = [
  'BOOK_NAME',
  'BOOK_SNAME',
  'CUR_USE',
  'BOOK_INOUT',
  'MAIN_BOOK',
  'ITM_TYPE',
  'BOOK_TYPE',
  'BOOK_SR_NAME',
  'RESET_BOOK',
  'DATA_TYPE',
  'TRFR_BOOK',
  'DATA_TRFR',
  'MENU_NAME',
  'BOOK_TBL_NAME',
  'WITH_MOBILE_ENTRY',
] as const;

/** Written from MS_UPDATE.cs:23668 (346) and the installer rows (both), not from the seed. */
const EXPECTED = {
  '032': {
    name: 'Estimate',
    sname: 'MIXSL',
    inout: 'O',
    family: 'SALES',
    bookType: 'M',
    itemType: 'A',
    series: null,
    menu: 'Sales',
    sibling: 'SL',
  },
  '346': {
    name: 'Credit Note',
    sname: 'CRNOT',
    inout: 'I',
    family: 'SALES RETURNE',
    bookType: 'T',
    itemType: 'A',
    series: 'CR',
    menu: 'Sales Return',
    sibling: 'SRT',
  },
} as const;
type Code = keyof typeof EXPECTED;
const CODES = Object.keys(EXPECTED) as Code[];

d('G201: a new company has the Lite Estimate and Credit Note books', () => {
  const prisma = new PrismaClient();
  // The migration owner, for whole-tenant cleanup, snapshots and the fixtures the runtime role cannot write.
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });

  const clean = async () => {
    for (const t of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id=$1`, TENANT);
  };
  const rows = <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
    withTenant(prisma, TENANT, (tx: any) => tx.$queryRawUnsafe(sql, ...params)) as Promise<T[]>;
  const scopeFor = (coBook: string, coCode = CO) =>
    ({ tenantId: TENANT, coCode, lcCode: LC, coBook, coYear: YEAR }) as any;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    await clean();
    await seedCompany(prisma, TENANT, CO, { coName: 'Lite Sales Books', lcCode: LC });
    // The posting fixtures: the fiscal year the vouchers below are dated in, a local customer, an item with its group.
    await withTenant(prisma, TENANT, async (tx: any) => {
      await tx.$executeRawUnsafe(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
         SELECT $1::text,$2::text,$3::text,'2024-04-01'::timestamp,'2025-03-31'::timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"=$2::text AND "CO_YEAR"=$3::text)`,
        TENANT,
        CO,
        YEAR,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
         VALUES ($1,$2,$3,'LSBCUS','LSB Customer','L')`,
        TENANT,
        CO,
        LC,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
         VALUES ($1,$2,'LSB','LSB Gold','SALES','PURCHASE')`,
        TENANT,
        CO,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
         VALUES ($1,$2,'LSBIT','LSB Item','G','LSB')`,
        TENANT,
        CO,
      );
    });
  }, 120_000);
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
    await owner.$disconnect();
  });

  const headerOf = (code: string, coCode = CO) =>
    rows<Record<string, unknown>>(
      `SELECT * FROM "BOOK_DATA" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_BOOK"=$3`,
      coCode,
      LC,
      code,
    );
  const slotsOf = (code: string, coCode = CO) =>
    rows<Record<string, unknown>>(
      `SELECT "SR_NO"::int AS sr,"AC_CODE" AS ac,"AC_NAME" AS acname,"BOOK_NAME","BOOK_SNAME","BOOK_TYPE","ITM_TYPE",
              "BOOK_INOUT","MAIN_BOOK","RESET_BOOK","DATA_TYPE"
         FROM "BOOK_DETL" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_BOOK"=$3 ORDER BY "SR_NO"`,
      coCode,
      LC,
      code,
    );

  it.each(CODES)(
    'book %s is the installer template row: same code, type and settings, in use',
    async (code) => {
      const got = await headerOf(code);
      expect(got, `one ${code} row`).toHaveLength(1);
      const expected = installerBook(code);
      for (const column of TEMPLATE_COLUMNS)
        expect(got[0]![column] ?? null, `${code} ${column}`).toBe(expected[column] ?? null);
      // The values the lab and the desktop source name, spelled out so a changed fixture cannot hide a drift.
      const want = EXPECTED[code];
      expect(got[0]).toMatchObject({
        CO_BOOK: code,
        BOOK_NAME: want.name,
        BOOK_SNAME: want.sname,
        BOOK_INOUT: want.inout,
        MAIN_BOOK: want.family,
        BOOK_TYPE: want.bookType,
        ITM_TYPE: want.itemType,
        BOOK_SR_NAME: want.series,
        MENU_NAME: want.menu,
        CUR_USE: 'Y',
        DATA_TYPE: 'A',
        RESET_BOOK: 'N',
      });
      // MS_UPDATE.cs:7841 stamps the header and detail tables of every SALES / SALES RETURNE book on company open.
      expect(got[0]).toMatchObject({ BOOK_TBL_NAME: 'SL_DATA', BOOK_TBL_DETL: 'SL_DETL' });
    },
  );

  it('the Credit Note row is the MS_UPDATE.cs:23668 insert', async () => {
    // INSERT INTO BOOK_DATA(...) VALUES (co, lc, '346','Credit Note','CRNOT','I','T','A','CR','SALES RETURNE','Y','A','N')
    const [row] = await headerOf('346');
    expect(row).toMatchObject({
      CO_BOOK: '346',
      BOOK_NAME: 'Credit Note',
      BOOK_SNAME: 'CRNOT',
      BOOK_INOUT: 'I',
      BOOK_TYPE: 'T',
      ITM_TYPE: 'A',
      BOOK_SR_NAME: 'CR',
      MAIN_BOOK: 'SALES RETURNE',
      CUR_USE: 'Y',
      DATA_TYPE: 'A',
      RESET_BOOK: 'N',
    });
  });

  it.each(CODES)('book %s has the slots of the web book of its family', async (code) => {
    // The template gives 032 the slots of 026 and 346 those of 046; the web writers' sale and return books are SL and SRT.
    const want = EXPECTED[code];
    const own = await slotsOf(code);
    const sibling = await slotsOf(want.sibling);
    expect(own.length).toBeGreaterThanOrEqual(3);
    expect(own.map((r) => [r.sr, r.ac, r.acname])).toEqual(
      sibling.map((r) => [r.sr, r.ac, r.acname]),
    );
    // Every slot row names the book, as the template rows and the Books master write them.
    for (const row of own)
      expect(row).toMatchObject({
        BOOK_NAME: want.name,
        BOOK_SNAME: want.sname,
        BOOK_TYPE: want.bookType,
        ITM_TYPE: 'A',
        BOOK_INOUT: want.inout,
        MAIN_BOOK: want.family,
        RESET_BOOK: 'N',
        DATA_TYPE: 'A',
      });
  });

  it('the sale layout has the five slots Sales_Ledr joins, the return layout the four its writer resolves', async () => {
    expect((await slotsOf('032')).map((r) => [r.sr, r.ac])).toEqual([
      [1, '00003'],
      [2, 'CASH'],
      [3, 'ROUNDOFF'],
      [4, 'ORDADV'],
      [5, 'DISCOUNT'],
    ]);
    // Slot 4 the received kasar (Ac_Ledr.cs:1377-1379, Ac_Rojmel.cs:606; G370).
    expect((await slotsOf('346')).map((r) => [r.sr, r.ac])).toEqual([
      [1, '00003'],
      [2, 'CASH'],
      [3, 'ROUNDOFF'],
      [4, 'KASAR'],
    ]);
  });

  it('names every slot account as a real AC_MAST row', async () => {
    // 5 sale slots + 4 return slots: the check below must have rows to look at, or it proves nothing.
    expect((await slotsOf('032')).length + (await slotsOf('346')).length).toBe(9);
    const orphans = await rows(
      `SELECT DISTINCT d."AC_CODE" FROM "BOOK_DETL" d
        WHERE d."CO_CODE"=$1 AND d."CO_BOOK" IN ('032','346')
          AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a WHERE a."CO_CODE"=d."CO_CODE" AND a."AC_CODE"=d."AC_CODE")`,
      CO,
    );
    expect(orphans).toEqual([]);
  });

  it("the book help lists them with the web's own books, by name, as the desktop's does", async () => {
    // CurBookHelp: CUR_USE = 'Y' AND MAIN_BOOK = <family> ORDER BY BOOK_NAME (DC_Main.cs:1495).
    const help = async (mainBooks: string[]) =>
      (await listScopeBooks(prisma, { tenantId: TENANT, coCode: CO, lcCode: LC, mainBooks })).map(
        (b) => `${b.CO_BOOK} ${b.BOOK_NAME} ${b.BOOK_TYPE}`,
      );
    expect(await help(['SALES'])).toEqual(['032 Estimate M', 'SL Sales T']);
    expect(await help(['SALES RETURNE'])).toEqual(['346 Credit Note T', 'SRT Sales Return null']);
  });

  it('each resolves under its own workflow and is refused under the other', async () => {
    await withTenant(prisma, TENANT, async (tx: any) => {
      const estimate = await resolveBookPolicyTx(tx, scopeFor('032'), 'SALES');
      expect(estimate).toMatchObject({
        coBook: '032',
        vchType: 'MIXSL',
        mainBook: 'SALES',
        inout: 'O',
      });
      const credit = await resolveBookPolicyTx(tx, scopeFor('346'), 'SALES RETURN');
      expect(credit).toMatchObject({
        coBook: '346',
        vchType: 'CRNOT',
        mainBook: 'SALES RETURNE',
        inout: 'I',
      });
      // The three slots the writers resolve: control, cash, round-off.
      for (const [policy, book] of [
        [estimate, '032'],
        [credit, '346'],
      ] as const)
        expect([
          await resolveBookAccountTx(tx, scopeFor(book), policy, 1),
          await resolveBookAccountTx(tx, scopeFor(book), policy, 2),
          await resolveBookAccountTx(tx, scopeFor(book), policy, 3),
        ]).toEqual(['00003', 'CASH', 'ROUNDOFF']);
      await expect(resolveBookPolicyTx(tx, scopeFor('346'), 'SALES')).rejects.toThrow(
        'book 346 is SALES RETURNE, expected SALES',
      );
      await expect(resolveBookPolicyTx(tx, scopeFor('032'), 'SALES RETURN')).rejects.toThrow(
        'book 032 is SALES, expected SALES RETURNE',
      );
    });
  });

  const ledger = (book: string, vchNo: number) =>
    rows<{ vt: string; dr: number; cr: number }>(
      `SELECT "VCH_TYPE" AS vt, sum(coalesce("DR_AMT",0))::float8 AS dr, sum(coalesce("CR_AMT",0))::float8 AS cr
         FROM "AC_DATA" WHERE "CO_CODE"=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 GROUP BY "VCH_TYPE"`,
      CO,
      book,
      String(vchNo).padStart(5, '0'),
    );
  const taxRows = async (book: string, vchNo: number) =>
    Number(
      (
        await rows<{ n: number }>(
          `SELECT count(*)::int AS n FROM "TAX_DATA" WHERE "CO_CODE"=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          CO,
          book,
          String(vchNo).padStart(5, '0'),
        )
      )[0]!.n,
    );

  it('a bill saves in the Estimate book without a GST register row, and in the tax-invoice book with one', async () => {
    const line = { itCode: 'LSBIT', pcs: 1, grossWt: 2, netWt: 2, touch: 90, metalAmount: 1000 };
    const common = {
      acCode: 'LSBCUS',
      acName: 'LSB Customer',
      vchDate: DAY,
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
    };
    const estimate = await createSale(
      prisma,
      { ...common, scope: scopeFor('032') } as any,
      [line] as any,
    );
    const invoice = await createSale(
      prisma,
      { ...common, scope: scopeFor('SL') } as any,
      [line] as any,
    );
    // Sales_GST inserts TAX_DATA only `B.BOOK_TYPE = 'T'` (Ac_Tax.cs:92): an estimate (M) writes no register row.
    expect(await taxRows('032', estimate.vchNo)).toBe(0);
    expect(await taxRows('SL', invoice.vchNo)).toBeGreaterThan(0);
    // Both bills post a balanced ledger under their book's own short name (the VCH_TYPE of the voucher).
    const [est] = await ledger('032', estimate.vchNo);
    expect(est!.vt).toBe('MIXSL');
    expect(est!.dr).toBeCloseTo(est!.cr, 2);
    expect(est!.dr).toBeGreaterThan(0);
    const [inv] = await ledger('SL', invoice.vchNo);
    expect(inv!.dr).toBeCloseTo(inv!.cr, 2);
  });

  it('a return saves in the Credit Note book under its own short name', async () => {
    const line = { itCode: 'LSBIT', pcs: 1, grossWt: 2, netWt: 2, touch: 90, metalAmount: 1000 };
    const saved = await createSaleReturn(
      prisma,
      {
        scope: scopeFor('346'),
        acCode: 'LSBCUS',
        acName: 'LSB Customer',
        vchDate: DAY,
        taxRatePct: 3,
        interState: false,
      } as any,
      [line] as any,
    );
    const header = await rows<Record<string, unknown>>(
      `SELECT "CO_BOOK","VCH_NO" FROM "SL_DATA" WHERE "CO_CODE"=$1 AND "CO_BOOK"='346' AND "VCH_NO"=$2`,
      CO,
      String(saved.vchNo).padStart(5, '0'),
    );
    expect(header).toHaveLength(1);
    const [post] = await ledger('346', saved.vchNo);
    expect(post!.vt).toBe('CRNOT');
    expect(post!.dr).toBeCloseTo(post!.cr, 2);
    expect(post!.dr).toBeGreaterThan(0);
  });

  it('is idempotent: provisioning again adds no book and changes no row', async () => {
    const before = await snapshotTenant(owner, TENANT);
    const again = await seedCompany(prisma, TENANT, CO, { coName: 'Lite Sales Books', lcCode: LC });
    expect(again.created.books).toBe(0);
    expect(diffTenant(before, await snapshotTenant(owner, TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });

  describe('a company that already has what the books would be', () => {
    const OWN_CODE = '04';
    const OWN_NAME = '05';
    const RETIRED = '06';
    const RESET = '07';
    const books = (coCode: string) =>
      rows<Record<string, string | null>>(
        `SELECT "CO_BOOK" b,"BOOK_NAME" n,"MAIN_BOOK" m,"CUR_USE" u FROM "BOOK_DATA"
          WHERE "CO_CODE"=$1 AND ("CO_BOOK" IN ('032','346') OR upper(btrim("BOOK_NAME")) IN ('ESTIMATE','CREDIT NOTE'))
          ORDER BY "CO_BOOK"`,
        coCode,
      );
    const operatorBook = (
      co: string,
      code: string,
      name: string,
      family: string,
      io: string,
      type: string,
    ) =>
      owner.$executeRawUnsafe(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Y',$9,'A','A')`,
        TENANT,
        co,
        LC,
        code,
        name,
        code,
        family,
        io,
        type,
      );
    /** The company as it stood before this change: provisioned, then without the two books. */
    const withoutTheBooks = async (coCode: string) => {
      await seedCompany(prisma, TENANT, coCode, { coName: `Existing ${coCode}`, lcCode: LC });
      for (const table of ['BOOK_DETL', 'BOOK_DATA'])
        await owner.$executeRawUnsafe(
          `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('032','346')`,
          TENANT,
          coCode,
        );
    };

    it('leaves an operator-made book that holds the code or the name, and a retired book retired', async () => {
      // 04: the operator's own book holds code 032 (a purchase book). 05: an operator-made estimate and credit note under
      // other codes; the Books master refuses a second book of the same name (booksMaster.ts saveBook), so none is added.
      // 06: both books exist and the operator switched the Credit Note off.
      await withoutTheBooks(OWN_CODE);
      await operatorBook(OWN_CODE, '032', 'Gold Purchase', 'PURCHASE', 'I', 'F');
      await withoutTheBooks(OWN_NAME);
      await operatorBook(OWN_NAME, 'EST', 'estimate', 'SALES', 'O', 'M');
      await operatorBook(OWN_NAME, 'CNT', 'CREDIT NOTE', 'SALES RETURNE', 'I', 'T');
      await seedCompany(prisma, TENANT, RETIRED, { coName: `Existing ${RETIRED}`, lcCode: LC });
      await owner.$executeRawUnsafe(
        `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"='346'`,
        TENANT,
        RETIRED,
      );
      const settled = await snapshotTenant(owner, TENANT, ['BOOK_DATA', 'BOOK_DETL']);

      for (const co of [OWN_CODE, OWN_NAME, RETIRED])
        await seedCompany(prisma, TENANT, co, { coName: `Existing ${co}`, lcCode: LC });

      // 04: the purchase book on 032 is untouched and gets no slots; no Estimate is added; the Credit Note is.
      expect(await books(OWN_CODE)).toEqual([
        { b: '032', n: 'Gold Purchase', m: 'PURCHASE', u: 'Y' },
        { b: '346', n: 'Credit Note', m: 'SALES RETURNE', u: 'Y' },
      ]);
      expect(await slotsOf('032', OWN_CODE)).toEqual([]);
      expect((await slotsOf('346', OWN_CODE)).map((r) => [r.sr, r.ac])).toEqual([
        [1, '00003'],
        [2, 'CASH'],
        [3, 'ROUNDOFF'],
        [4, 'KASAR'],
      ]);
      // 05: the names are taken, so neither book is added beside the operator's.
      expect(await books(OWN_NAME)).toEqual([
        { b: 'CNT', n: 'CREDIT NOTE', m: 'SALES RETURNE', u: 'Y' },
        { b: 'EST', n: 'estimate', m: 'SALES', u: 'Y' },
      ]);
      // 06: the retired Credit Note stays retired, with one row, and the Estimate is as it was.
      expect(await books(RETIRED)).toEqual([
        { b: '032', n: 'Estimate', m: 'SALES', u: 'Y' },
        { b: '346', n: 'Credit Note', m: 'SALES RETURNE', u: 'N' },
      ]);
      // Whatever was added, only the Credit Note of company 04 was: nothing else in these tables moved.
      const diff = diffTenant(
        settled,
        await snapshotTenant(owner, TENANT, ['BOOK_DATA', 'BOOK_DETL']),
      );
      expect(diff.removed).toEqual({});
      expect((diff.added.BOOK_DATA ?? []).map((r) => [r.CO_CODE, r.CO_BOOK])).toEqual([
        [OWN_CODE, '346'],
      ]);
      expect((diff.added.BOOK_DETL ?? []).map((r) => [r.CO_CODE, r.CO_BOOK, r.SR_NO])).toEqual(
        [1, 2, 3, 4].map((sr) => [OWN_CODE, '346', sr]),
      );
    });

    it('does not create books when it only puts back the default masters (company reset)', async () => {
      // companyReset.ts runs provisionCompanyTx(templatesOnly) after it has cleared a company: books are a kept table
      // and the reset never creates one.
      await withoutTheBooks(RESET);
      for (const table of ['BOOK_DETL', 'BOOK_DATA'])
        await owner.$executeRawUnsafe(
          `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
          TENANT,
          RESET,
        );
      await withTenant(prisma, TENANT, (tx: any) =>
        provisionCompanyTx(tx, TENANT, RESET, { templatesOnly: true }),
      );
      expect(await books(RESET)).toEqual([]);
    });
  });
});
