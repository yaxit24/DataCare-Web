/**
 * G39 / D15: Party Opening's location-wise contra opening (TR_AC_OPBL OpStk_Val, :3314-3360).
 *
 * Desktop, run when the form loads (:2246):
 * - :3318-3322 reads LOCT_MAST of the company; with more than one location the operator confirms "Are You Sure To
 *   insert Opning blance Entry In Contra Data  Location Wise...?" and No stops the routine.
 * - :3324-3325 the next CONTRA_DATA voucher of book '017' in the session's location and year (MAX(VCH_NO) + 1, '00001'
 *   when none).
 * - :3326-3333 for each BAL_GR row (ordered by CLG_AC) that has an OP_DATA row (DATA_TYPE 'A') for its CLG_AC:
 *   - none yet (:3349-3354): two CONTRA_DATA rows dated the year's opening date: SR 1 Cr on CLG_AC against OP_AC (LDR_TYPE 0),
 *     SR 2 Dr on OP_AC against CLG_AC (LDR_TYPE 1), both VCH_TYPE 'JV', INOUT 'O', ENTRY 'J', BOOK_NAME 'CONTRA', EMP '001',
 *     DATA_TRFR 'N', HD_VCH_NO = the voucher number; then Contra_Ledr (Ac_Ledr.cs:840-848) writes the ledger legs, keyed
 *     STR(SR_NO)+'01' (credit) / '02' (debit), for a book whose BOOK_DATA is MAIN_BOOK 'CONTRA' with BOOK_INOUT 'O';
 *   - already there (:3336-3342): CR_AMT / DR_AMT are updated to the opening amount, the voucher's AC_DATA is deleted and
 *     Contra_Ledr runs again. The voucher number is only advanced after an insert.
 */
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  OPENING_CONTRA_CONFIRM,
  postOpeningContra,
} from '../src/modules/finance/partyOpeningContra.js';
import { savePartyOpening } from '../src/modules/finance/partyOpening.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'party-opening-contra';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';
const CLG = '00031';
const OPA = '00032';
const CLG2 = '00033';
const OPB = '00034';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scope = { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: YEAR };
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));
const rows = <T = any>(sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$queryRawUnsafe(sql, ...p)) as Promise<T[]>;

async function wipe() {
  const tables = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const t of tables)
    await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, TENANT);
}

async function seed(options: { locations?: number; contraBook?: boolean } = {}) {
  const { locations = 1, contraBook = true } = options;
  await exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE") VALUES ($1,$2,$3,'2026-04-01')`,
    TENANT,
    CO,
    YEAR,
  );
  for (let i = 1; i <= locations; i++)
    await exec(
      `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,$2,$3,$4)`,
      TENANT,
      CO,
      String(i).padStart(2, '0'),
      `LOC ${i}`,
    );
  for (const [code, name] of [
    [CLG, 'CLOSING STOCK'],
    [OPA, 'OPENING STOCK'],
    [CLG2, 'CLOSING STOCK 2'],
    [OPB, 'OPENING STOCK 2'],
  ])
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,'0012')`,
      TENANT,
      CO,
      code,
      name,
    );
  for (const [trad, clg, op] of [
    ['GOLD', CLG, OPA],
    ['SILVER', CLG2, OPB],
  ])
    await exec(
      `INSERT INTO "BAL_GR"(tenant_id,"CO_CODE","TRAD_TYPE","TRAD_NAME","CLG_AC","OP_AC") VALUES ($1,$2,$3,$3,$4,$5)`,
      TENANT,
      CO,
      trad,
      clg,
      op,
    );
  if (contraBook)
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_INOUT","MAIN_BOOK","DATA_TYPE","CUR_USE")
       VALUES ($1,$2,$3,'017','Journal','JV','O','CONTRA','A','Y')`,
      TENANT,
      CO,
      LC,
    );
}

/** The Closing Stock opening the operator typed on Party Opening (its OP_DATA row). */
const open = (ac: string, amount: number) =>
  savePartyOpening(runtime, {
    scope,
    acCode: ac,
    mainUser: 'ADMIN',
    amount,
    sign: 'D',
    gold: 0,
    goldSign: 'C',
    silver: 0,
    silverSign: 'C',
  });
const contra = (book = '017') =>
  rows(
    `SELECT "CO_BOOK" bk, "VCH_NO" vch, "SR_NO" sr, "VCH_DATE"::date::text dt, "VCH_TYPE" vt, "INOUT_TYPE" io, "ENTRY_TYPE" et,
            "BOOK_NAME" bn, "AC_CODE" ac, "LD_CODE" ld, coalesce("DR_AMT",0)::float dr, coalesce("CR_AMT",0)::float cr,
            "CRDR_TYPE" crdr, "LDR_TYPE" ldr, "EMP_CODE" emp, "DATA_TRFR" tr, "HD_VCH_NO" hd, "IT_TYPE" it
       FROM "CONTRA_DATA" WHERE tenant_id='${TENANT}' AND "CO_BOOK"='${book}' ORDER BY "VCH_NO","SR_NO"`,
  );
const legs = (book = '017') =>
  rows(
    `SELECT "VCH_NO" vch, "LEDR_KEY" key, "VCH_TYPE" vt, "BOOK_NAME" bn, "VCH_DATE"::date::text dt, "AC_CODE" ac, "LD_CODE" ld,
            coalesce("DR_AMT",0)::float dr, coalesce("CR_AMT",0)::float cr, "HD_VCH_NO" hd, "PARTY_AC_CODE" pac
       FROM "AC_DATA" WHERE tenant_id='${TENANT}' AND "CO_BOOK"='${book}' ORDER BY "LEDR_KEY"`,
  );

describe.skipIf(!RUN)('Party Opening contra opening (TR_AC_OPBL OpStk_Val)', () => {
  beforeEach(wipe);
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('writes the Cr/Dr contra pair and its ledger legs for a balance group with an opening', async () => {
    await seed();
    await open(CLG, 125000);
    const out = await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(out).toMatchObject({ needsConfirmation: false, inserted: 1, updated: 0 });
    expect(await contra()).toEqual([
      {
        bk: '017',
        vch: '00001',
        sr: 1,
        dt: '2026-04-01',
        vt: 'JV',
        io: 'O',
        et: 'J',
        bn: 'CONTRA',
        ac: CLG,
        ld: OPA,
        dr: 0,
        cr: 125000,
        crdr: 'Cr',
        ldr: '0',
        emp: '001',
        tr: 'N',
        hd: '00001',
        it: 'A',
      },
      {
        bk: '017',
        vch: '00001',
        sr: 2,
        dt: '2026-04-01',
        vt: 'JV',
        io: 'O',
        et: 'J',
        bn: 'CONTRA',
        ac: OPA,
        ld: CLG,
        dr: 125000,
        cr: 0,
        crdr: 'Dr',
        ldr: '1',
        emp: '001',
        tr: 'N',
        hd: '00001',
        it: 'A',
      },
    ]);
    const posted = await legs();
    // Ac_Ledr.cs:840-848: CO+LC+YEAR+BOOK+VCH_NO+STR(SR_NO)+'01'/'02', the tail right-aligned in 12 as Contra does.
    const key = (tail: string) => `${CO}${LC}${YEAR}01700001${tail.padStart(12, ' ')}`;
    expect(
      posted.map((l: any) => [l.key, l.ac, l.ld, l.dr, l.cr, l.vt, l.bn, l.dt, l.pac, l.hd]),
    ).toEqual([
      [key('101'), CLG, OPA, 0, 125000, 'JV', 'CONTRA', '2026-04-01', CLG, '00001'],
      [key('202'), OPA, CLG, 125000, 0, 'JV', 'CONTRA', '2026-04-01', OPA, '00001'],
    ]);
  });

  it('numbers each new pair after the last voucher of book 017 and skips a group without an opening', async () => {
    await seed();
    await open(CLG, 100);
    await open(CLG2, 250.5);
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    const written = await contra();
    expect(written.map((r: any) => [r.vch, r.sr, r.ac, r.dr, r.cr])).toEqual([
      ['00001', 1, CLG, 0, 100],
      ['00001', 2, OPA, 100, 0],
      ['00002', 1, CLG2, 0, 250.5],
      ['00002', 2, OPB, 250.5, 0],
    ]);
  });

  it('updates the pair and rewrites its legs on a second run, without a new voucher', async () => {
    await seed();
    await open(CLG, 100);
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    await open(CLG, 180);
    const out = await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(out).toMatchObject({ inserted: 0, updated: 1, changed: true });
    // The form asks again each time it opens: the same pair, so nothing changed (B453).
    expect(await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' })).toMatchObject({
      updated: 1,
      changed: false,
    });
    expect((await contra()).map((r: any) => [r.vch, r.sr, r.dr, r.cr])).toEqual([
      ['00001', 1, 0, 180],
      ['00001', 2, 180, 0],
    ]);
    expect((await legs()).map((l: any) => [l.dr, l.cr])).toEqual([
      [0, 180],
      [180, 0],
    ]);
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(await contra()).toHaveLength(2);
    expect(await legs()).toHaveLength(2);
  });

  it('asks for the confirmation and writes nothing when the company has more than one location', async () => {
    await seed({ locations: 2 });
    await open(CLG, 100);
    const asked = await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(asked).toMatchObject({
      needsConfirmation: true,
      message: OPENING_CONTRA_CONFIRM,
      inserted: 0,
    });
    expect(OPENING_CONTRA_CONFIRM).toBe(
      'Are You Sure To insert Opning blance Entry In Contra Data  Location Wise...?',
    );
    expect(await contra()).toEqual([]);
    const done = await postOpeningContra(runtime, scope, { mainUser: 'ADMIN', confirmed: true });
    expect(done).toMatchObject({ needsConfirmation: false, inserted: 1 });
    expect(await contra()).toHaveLength(2);
  });

  it('writes nothing for a company with no opening of its balance accounts', async () => {
    await seed();
    const out = await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(out).toMatchObject({ inserted: 0, updated: 0 });
    expect(await contra()).toEqual([]);
    expect(await legs()).toEqual([]);
  });

  it('writes the contra rows but no ledger legs when book 017 is not a CONTRA book (Contra_Ledr joins BOOK_DATA)', async () => {
    await seed({ contraBook: false });
    await open(CLG, 100);
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(await contra()).toHaveLength(2);
    expect(await legs()).toEqual([]);
  });

  it('B404: a company made on the web, which has no book 017, gets the pair and its legs in its own Contra book', async () => {
    await seed({ contraBook: false });
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_INOUT","MAIN_BOOK","DATA_TYPE","CUR_USE")
       VALUES ($1,$2,$3,'CON','Contra','CON','O','CONTRA','A','Y')`,
      TENANT,
      CO,
      LC,
    );
    // The operator's own voucher of that book: the pair takes the next number.
    await exec(
      `INSERT INTO "CONTRA_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE")
       VALUES ($1,$2,$3,$4,'CON','00004',1,'2026-05-02')`,
      TENANT,
      CO,
      LC,
      YEAR,
    );
    await open(CLG, 100);
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(await contra()).toEqual([]);
    expect((await contra('CON')).slice(1).map((r: any) => [r.vch, r.vt, r.ac, r.dr, r.cr])).toEqual(
      [
        ['00005', 'CON', CLG, 0, 100],
        ['00005', 'CON', OPA, 100, 0],
      ],
    );
    const posted = async () =>
      (await legs('CON')).map((l: any) => [l.vch, l.vt, l.ac, l.ld, l.dr, l.cr]);
    expect(await posted()).toEqual([
      ['00005', 'CON', CLG, OPA, 0, 100],
      ['00005', 'CON', OPA, CLG, 100, 0],
    ]);
    await open(CLG, 180);
    expect(await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' })).toMatchObject({
      inserted: 0,
      updated: 1,
    });
    expect(await posted()).toEqual([
      ['00005', 'CON', CLG, OPA, 0, 180],
      ['00005', 'CON', OPA, CLG, 180, 0],
    ]);
  });

  it("does not read another location's or year's opening", async () => {
    await seed();
    await exec(
      `INSERT INTO "OP_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","OP_AMT","OP_SIGN","DATA_TYPE")
       VALUES ($1,$2,'02',$3,'000','00000',$4,999,'D','A'),($1,$2,$5,'2025-2026','000','00000',$4,888,'D','A')`,
      TENANT,
      CO,
      YEAR,
      CLG,
      LC,
    );
    await postOpeningContra(runtime, scope, { mainUser: 'ADMIN' });
    expect(await contra()).toEqual([]);
  });
});
