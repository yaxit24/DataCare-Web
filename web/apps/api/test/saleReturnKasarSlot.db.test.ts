import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createSaleReturn,
  deleteSaleReturn,
  editSaleReturn,
  type SaleReturnInput,
} from '../src/modules/sales/salesReturn.js';
import type { SaleLineInput } from '../src/modules/sales/sales.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * G370 / G371 (SLOT45, decided by the Mac, 1 Jan 2027): the Sales Return SRT (the desktop's 046) and the Credit Note 346 of a company
 * the web provisions carry slot 4, the received kasar, as the installer's books do (BOOK_DETL.json 046 / 346 SR_NO 4
 * 00042 KASAR AVAK; the web's account is KASAR).
 *
 * SaleReturn_Ledr posts a kasar on the receipt side, where the customer pays the difference of an exchange, as the pair
 * 26 party Cr / 27 slot 4 Dr (Ac_Ledr.cs:1377-1379); the web's writer requires that slot (salesReturn.ts
 * returnTenderAccountsTx). A provisioned company had slots 1-3 only, so the voucher below was refused with "book SRT
 * account row 4 is missing" (G370). SaleReturn_RojMel writes the refund kasar's day-book row 10 on slot 4 Cr
 * (Ac_Rojmel.cs:606); without the slot the row was skipped (G371). The refund kasar's ledger pair 28/29 stays on slot 3
 * (Ac_Ledr.cs:1381-1383).
 *
 * The vouchers go through the writer the Sales Return screen's routes call (routes/saleReturnVoucher.ts: POST, PUT and
 * DELETE /sales-returns call createSaleReturn, editSaleReturn and deleteSaleReturn), on a company seedCompany made.
 *
 * The walked voucher (SLOT45 section 4 A): 10 g taken back at 6,000 = 60,000; a new piece of 10 g at 6,010 = 60,100 given;
 * the customer pays 50 cash and 50 is written off as kasar. Party: 60,000 Cr, 60,100 Dr, 50 Cr cash, 50 Cr kasar = nil.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'g370-return-kasar';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';
const DAY = '2026-12-20';
const PARTY = 'G370C';

const scope = (coBook: string): VoucherScope => ({
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  coBook,
});
const input = (coBook: string, overrides: Partial<SaleReturnInput> = {}): SaleReturnInput => ({
  scope: scope(coBook),
  mainUser: 'counter',
  acCode: PARTY,
  acName: 'G370 CUSTOMER',
  vchDate: DAY,
  taxRatePct: 0,
  interState: false,
  ...overrides,
});
/** The item taken back: 10 g of the template's 999 GOLD at 6,000, loose. */
const BACK: SaleLineInput = {
  itCode: '999',
  tagNo: 'N',
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  rate: 6000,
};
/** The new piece given: 10 g at 6,010 = 60,100, loose. */
const GIVEN: SaleLineInput = { ...BACK, rate: 6010 };

(RUN ? describe : describe.skip)('G370 / G371 Sales Return and Credit Note slot 4 kasar', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
  const rows = <T = Record<string, any>>(q: string, ...p: unknown[]) =>
    owner.$queryRawUnsafe(q, ...p) as Promise<T[]>;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const voucher = (n: number) => String(n).padStart(5, '0');
  const ledger = (book: string, vchNo: string) =>
    rows<{ ac: string; ld: string; dr: number; cr: number }>(
      `SELECT btrim("AC_CODE") ac,btrim("LD_CODE") ld,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      TENANT,
      book,
      vchNo,
    );
  const dayBook = (book: string, vchNo: string) =>
    rows<{ k: string; ac: string; ld: string; dr: number; cr: number; name: string }>(
      `SELECT right(btrim("LEDR_KEY"),2) k,btrim("AC_CODE") ac,btrim("LD_CODE") ld,coalesce("DR_AMT",0)::float dr,
              coalesce("CR_AMT",0)::float cr,coalesce("AC_NAME",'') name
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      TENANT,
      book,
      vchNo,
    );
  /** The party's net (Dr - Cr) on its own side of the legs, and the voucher's total Dr - Cr. */
  const balances = async (book: string, vchNo: string) => {
    const legs = await ledger(book, vchNo);
    const net = (list: typeof legs) =>
      Math.round(list.reduce((s, l) => s + l.dr - l.cr, 0) * 100) / 100;
    return { party: net(legs.filter((l) => l.ac === PARTY)), voucher: net(legs), legs };
  };
  const kasarLegs = (legs: Array<{ ac: string; ld: string; dr: number; cr: number }>) =>
    legs.filter(
      (l) => l.ac === 'KASAR' || l.ld === 'KASAR' || l.ac === 'ROUNDOFF' || l.ld === 'ROUNDOFF',
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, CO);
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE")
       VALUES ($1,$2,$3,$4,'G370 CUSTOMER','10','L')`,
      TENANT,
      CO,
      LC,
      PARTY,
    );
  }, 120_000);
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it("a new company's SRT and 346 carry slot 4 KASAR beside 1-3, as the installer's 046 / 346 carry 00042", async () => {
    for (const book of ['SRT', '346'])
      expect(
        (
          await rows<{ s: number; a: string; n: string; m: string; io: string }>(
            `SELECT "SR_NO"::int s,btrim("AC_CODE") a,"AC_NAME" n,btrim("MAIN_BOOK") m,btrim("BOOK_INOUT") io
               FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 ORDER BY 1`,
            TENANT,
            CO,
            book,
          )
        ).map((r) => `${r.s} ${r.a} ${r.m} ${r.io}`),
      ).toEqual([
        '1 00003 SALES RETURNE I',
        '2 CASH SALES RETURNE I',
        '3 ROUNDOFF SALES RETURNE I',
        '4 KASAR SALES RETURNE I',
      ]);
  });

  for (const book of ['SRT', '346']) {
    it(`${book}: the exchange with a received kasar saves, the party is nil, the kasar is on slot 4 and the ledger balances; changed and deleted again`, async () => {
      const saved = await createSaleReturn(
        runtime,
        input(book, { issuedLines: [GIVEN], cashAmt: 50, kasar: 50 }),
        [BACK],
      );
      expect(saved.totals).toMatchObject({
        side: 'received',
        issuedNet: 60100,
        returnedNet: 60000,
        net: 100,
      });
      const vchNo = voucher(saved.vchNo);
      const [h] = await rows<{ kasar: number; rtn_kasar: number; cash: number }>(
        `SELECT "KASAR_AMT"::float kasar,coalesce("RTN_KASAR_AMT",0)::float rtn_kasar,"CASH_AMT"::float cash
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        TENANT,
        book,
        vchNo,
      );
      expect(h).toEqual({ kasar: 50, rtn_kasar: 0, cash: 50 });
      const first = await balances(book, vchNo);
      expect(first.party).toBe(0);
      expect(first.voucher).toBe(0);
      // Legs 26 party / slot 4 Cr 50 and 27 slot 4 / party Dr 50 (Ac_Ledr.cs:1377-1379); no refund kasar on slot 3.
      expect(kasarLegs(first.legs)).toEqual([
        { ac: PARTY, ld: 'KASAR', dr: 0, cr: 50 },
        { ac: 'KASAR', ld: PARTY, dr: 50, cr: 0 },
      ]);
      // Day-book row 09 is the received kasar on slot 3 Dr (Ac_Rojmel.cs:604); no row 10 on this side.
      const rojmel = await dayBook(book, vchNo);
      expect(rojmel.filter((r) => r.k === '09' || r.k === '10')).toEqual([
        { k: '09', ac: 'ROUNDOFF', ld: PARTY, dr: 50, cr: 0, name: 'KSR - G370 CUSTOMER' },
      ]);

      // Changed: cash 60, kasar 40.
      await editSaleReturn(
        runtime,
        input(book, { issuedLines: [GIVEN], cashAmt: 60, kasar: 40 }),
        [BACK],
        vchNo,
      );
      const changed = await balances(book, vchNo);
      expect(changed.party).toBe(0);
      expect(changed.voucher).toBe(0);
      expect(kasarLegs(changed.legs)).toEqual([
        { ac: PARTY, ld: 'KASAR', dr: 0, cr: 40 },
        { ac: 'KASAR', ld: PARTY, dr: 40, cr: 0 },
      ]);

      await deleteSaleReturn(runtime, { scope: scope(book), vchNo, deleteUser: 'counter' });
      expect(await ledger(book, vchNo)).toEqual([]);
      expect(await dayBook(book, vchNo)).toEqual([]);
    });

    it(`${book}: the refund kasar stays on slot 3 in the ledger and now writes day-book row 10 on slot 4 (G371); changed and deleted again`, async () => {
      // 60,000 taken back, 59,950 refunded in cash, 50 written off on the refund side.
      const saved = await createSaleReturn(runtime, input(book, { cashAmt: 59950, kasar: 50 }), [
        BACK,
      ]);
      expect(saved.totals).toMatchObject({ side: 'payment', returnedNet: 60000 });
      const vchNo = voucher(saved.vchNo);
      const first = await balances(book, vchNo);
      expect(first.party).toBe(0);
      expect(first.voucher).toBe(0);
      // Legs 28 party Dr 50 / 29 slot 3 Cr 50 (Ac_Ledr.cs:1381-1383): unchanged by the new slot 4.
      expect(kasarLegs(first.legs)).toEqual([
        { ac: PARTY, ld: 'ROUNDOFF', dr: 50, cr: 0 },
        { ac: 'ROUNDOFF', ld: PARTY, dr: 0, cr: 50 },
      ]);
      // Row 10: slot 4 / party Cr RTN_KASAR_AMT, 'KSR - ' + name (Ac_Rojmel.cs:606).
      expect((await dayBook(book, vchNo)).filter((r) => r.k === '09' || r.k === '10')).toEqual([
        { k: '10', ac: 'KASAR', ld: PARTY, dr: 0, cr: 50, name: 'KSR - G370 CUSTOMER' },
      ]);

      await editSaleReturn(runtime, input(book, { cashAmt: 59970, kasar: 30 }), [BACK], vchNo);
      const changed = await balances(book, vchNo);
      expect(changed.party).toBe(0);
      expect(kasarLegs(changed.legs)).toEqual([
        { ac: PARTY, ld: 'ROUNDOFF', dr: 30, cr: 0 },
        { ac: 'ROUNDOFF', ld: PARTY, dr: 0, cr: 30 },
      ]);
      expect((await dayBook(book, vchNo)).filter((r) => r.k === '10')).toEqual([
        { k: '10', ac: 'KASAR', ld: PARTY, dr: 0, cr: 30, name: 'KSR - G370 CUSTOMER' },
      ]);

      await deleteSaleReturn(runtime, { scope: scope(book), vchNo, deleteUser: 'counter' });
      expect(await ledger(book, vchNo)).toEqual([]);
      expect(await dayBook(book, vchNo)).toEqual([]);
    });
  }
});
