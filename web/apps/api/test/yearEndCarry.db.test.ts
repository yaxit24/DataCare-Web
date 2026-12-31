import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PrismaClient } from '@datacare/db';
import { withTenant } from '@datacare/db';
import {
  yearEndPreview,
  yearEndClose,
  YearEndValidationError,
} from '../src/modules/ops/yearEnd.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * Year-end carry-forward.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `ops/yearEnd.ts` is 280 lines, reachable through `POST /year-end/preview` and `POST /year-end/close`,
 * policed in `routePolicy.ts` as `Utilities/Year-End Close` — and it had **no test of any kind**. It
 * determines every account's opening balance for a new fiscal year. If it is wrong, every account opens
 * wrong, and it is the sort of defect nobody notices until the annual close, by which time the prior year
 * is shut.
 *
 * WHAT THE DESKTOP DOES, AND HOW THE TWO MODELS DIFFER
 * ---------------------------------------------------
 * The desktop keeps `OP_LDR`: on this customer's database that is **7011 rows across 117 accounts**,
 * carrying the prior year's transaction DETAIL — `VCH_TYPE MBENT/TGSL/CREC/TSSL/CPAY`, real books, and
 * 2566 rows for a single account. `RP_LEDR.cs` reads it ten times, summing `DR_AMT`/`CR_AMT` and the
 * gold/silver fine per account to produce a ledger's opening figure.
 *
 * The web keeps only the **net**: one `AC_DATA` leg per account, `CO_BOOK '000'`, `VCH_TYPE 'ACOP'`.
 *
 * For the opening FIGURE the two must agree, because summing the detail gives the net — and that is what
 * these tests pin. What the web does **not** retain is the prior-year detail itself, so it cannot drill
 * from an opening balance into last year's transactions the way the desktop can. That is recorded as a
 * deliberate model difference in `MODULE-VERIFICATION-CATALOGUE.md` §2.9, not as a defect.
 *
 * `OP_LDR` is also NOT balanced on its own — 86,510,920.77 debit against 87,615,844.46 credit on the real
 * data, and only 117 of 918 accounts appear. So it is a partial prior-year copy, which is a further reason
 * the web's net-per-account model is not simply a lossy version of it.
 *
 * WHICH ACCOUNTS (G345, owner's decision 2026-12-31)
 * -------------------------------------------------
 * The close carries what the desktop's year change carries, Balance TrFr's Ac Balance: accounts whose main group, from
 * the account's AC_GROUP row first and else its own AC_MAST.AC_MAIN_GR, is below '3' (BtmSchm.cs:2686, :2695-2709).
 * Parties, cash and bank open at their closing; SALES, PURCHASE, the gold accounts 00003 / 00008, KASAR, ROUNDOFF and
 * every other main group '3' and up start at zero. Until G345 the close carried those too; a second close takes away
 * the openings such an older run wrote, and nothing else.
 */

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'year-end-carry';
const CO = '01';
const LC = '01';
const FROM = '2024-2025';
const TO = '2025-2026';
/** The day before TO opens: the date of every carried opening leg (Ac_Ledr.cs:9-28). */
const LEG_DAY = '2025-03-31';

/** The installer's groups and main groups (25 SALES '3', 30 PURCHASE '4', 35 expenses '5'). */
const GROUPS: Array<[string, string]> = [
  ['05', '1'], // VEPARI
  ['20', '2'], // SUNDRY DEBTORS
  ['21', '2'], // CASH ON HAND
  ['22', '2'], // BANK
  ['25', '3'], // SALES
  ['30', '4'], // PURCHASE
  ['35', '5'], // EXPENSES
];
/** AC_CODE, AC_GR (null: no group), the account's own AC_MAIN_GR. */
const ACCOUNTS: Array<[string, string | null, string | null]> = [
  ['CUST', '20', '2'],
  ['VEND', '05', '1'],
  ['CASH', '21', '2'],
  ['BANK', '22', '2'],
  ['GOLDAC', '05', '1'],
  ['SETTLED', '20', '2'],
  ['SALES', '25', null], // web-seeded: NULL main group, placed by its group (B375)
  ['PURCHASE', '30', null],
  ['00003', '25', '3'],
  ['00008', '30', '4'],
  ['KASAR', '35', null],
  ['ROUNDOFF', null, '5'], // no group row: its own main group
  ['STALEGR', '25', '1'], // own main group says party, its group says sales: the group's row wins
  ['OWNMAIN', null, '2'], // no group row, own main group '2': carried
];

databaseDescribe('year-end carry-forward', () => {
  let owner: PrismaClient; // postgres — setup and inspection only; BYPASSES RLS
  let runtime: PrismaClient; // app_user — what the module must be given
  const scope = { tenantId: TENANT, coCode: CO, lcCode: LC } as any;

  // The module MUST be called with the runtime client. Handed the owner it bypasses row-level security, so
  // `withTenant` sets a context the owner ignores and the close sums EVERY tenant's AC_DATA for the company and
  // year. The first run of this file did exactly that and reported a 637,842.82 opening for an account seeded with
  // 1,000 - the RLS trap in its less familiar direction: not zero rows, but all of them.

  const exec = (sql: string, ...p: unknown[]) =>
    withTenant(owner, TENANT, (tx: any) => tx.$executeRawUnsafe(sql, ...p));

  const wipe = async (): Promise<void> => {
    const rows = (await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
    )) as { table_name: string }[];
    for (const r of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
  };

  let n = 0;
  /** One AC_DATA leg. Books other than '000' are ordinary trading; '000' is the opening book itself. */
  const leg = async (
    acCode: string,
    dr: number,
    cr: number,
    opts: {
      book?: string;
      year?: string;
      itType?: string;
      sign?: string;
      fine?: number;
      date?: string;
      lc?: string;
      vchType?: string;
      vchNo?: string;
      bookName?: string;
    } = {},
  ): Promise<string> => {
    n += 1;
    const key = `YEC-${n}`;
    await exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE",
          "AC_CODE","DR_AMT","CR_AMT","IT_TYPE","SIGN","FINE_WT","VCH_TYPE","BOOK_NAME","DATA_TYPE","LEDR_KEY")
       VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14,$15,'A',$16)`,
      TENANT,
      CO,
      opts.lc ?? LC,
      opts.year ?? FROM,
      opts.book ?? 'SAL',
      opts.vchNo ?? String(n).padStart(5, '0'),
      opts.date ?? '2024-06-01',
      acCode,
      dr,
      cr,
      opts.itType ?? 'A',
      opts.sign ?? '',
      opts.fine ?? 0,
      opts.vchType ?? 'JV',
      opts.bookName ?? 'SALE',
      key,
    );
    return key;
  };

  const openingLegs = async (): Promise<Array<Record<string, unknown>>> =>
    withTenant(owner, TENANT, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "AC_CODE","DR_AMT"::float dr,"CR_AMT"::float cr,"SIGN","IT_TYPE",
                "FINE_WT"::float fine,"CO_BOOK","VCH_TYPE","LD_CODE","BOOK_NAME"
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "VCH_TYPE"='ACOP'
          ORDER BY "AC_CODE","IT_TYPE"`,
        TENANT,
        TO,
      ),
    ) as Promise<Array<Record<string, unknown>>>;
  const codes = async (): Promise<string[]> => [
    ...new Set((await openingLegs()).map((r) => String(r.AC_CODE))),
  ];

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const url = process.env.MIGRATE_DATABASE_URL;
    if (!url) throw new Error('RUN_DB_INTEGRITY_TESTS requires MIGRATE_DATABASE_URL');
    const runtimeUrl = process.env.DATABASE_URL;
    if (!runtimeUrl) throw new Error('RUN_DB_INTEGRITY_TESTS requires DATABASE_URL');
    owner = new PrismaClient({ datasources: { db: { url } } });
    runtime = new PrismaClient({ datasources: { db: { url: runtimeUrl } } });
  });

  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  beforeEach(async () => {
    await wipe();
    // A close runs between two years of the company (YEAR_MAST), as Balance TrFr does.
    for (const year of [FROM, TO])
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
        TENANT,
        CO,
        year,
        `${year.slice(0, 4)}-04-01`,
        `${year.slice(5)}-03-31`,
      );
    for (const [gr, main] of GROUPS)
      await exec(
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME","AC_MAIN_GR") VALUES ($1,$2,$3,$3,$4)`,
        TENANT,
        CO,
        gr,
        main,
      );
    for (const [code, gr, main] of ACCOUNTS)
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR")
         VALUES ($1,$2,$3,$4,$4,$5,$6)`,
        TENANT,
        CO,
        LC,
        code,
        gr,
        main,
      );
  });

  /** A year of trade: a cash sale, a credit sale with kasar and round-off, a purchase paid by bank, gold sold. */
  const seedTrade = async (): Promise<void> => {
    await leg('CASH', 11800, 0);
    await leg('SALES', 0, 11800);
    await leg('CUST', 5000, 0, { date: '2024-07-01' });
    await leg('00003', 0, 4990, { date: '2024-07-01' });
    await leg('KASAR', 0, 10.25, { date: '2024-07-01' });
    await leg('ROUNDOFF', 0.25, 0, { date: '2024-07-01' });
    await leg('PURCHASE', 7000, 0, { date: '2024-08-01', book: 'PUR' });
    await leg('00008', 1500, 0, { date: '2024-08-01', book: 'PUR' });
    await leg('BANK', 0, 8500, { date: '2024-08-01', book: 'PUR' });
    await leg('STALEGR', 0, 300, { date: '2024-09-01' });
    await leg('OWNMAIN', 300, 0, { date: '2024-09-01' });
    await leg('SALES', 0, 0, { itType: 'G', sign: '+', fine: 2.5, date: '2024-10-01' });
    await leg('GOLDAC', 0, 0, { itType: 'G', sign: '-', fine: 2.5, date: '2024-10-01' });
  };

  it('carries each party forward as ΣDR − ΣCR, one leg per account', async () => {
    // Two parties, several legs each, so the sum is doing real work rather than copying one row.
    await leg('CUST', 5000, 0);
    await leg('CUST', 3000, 0);
    await leg('CUST', 0, 1200);
    await leg('VEND', 0, 6800);

    const result = await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    expect(result.carried).toBe(2);

    const rows = await openingLegs();
    expect(rows).toHaveLength(2);
    const cust = rows.find((r) => r.AC_CODE === 'CUST')!;
    const vend = rows.find((r) => r.AC_CODE === 'VEND')!;
    // 5000 + 3000 − 1200 = 6800 debit.
    expect(Number(cust.dr)).toBeCloseTo(6800, 2);
    expect(Number(cust.cr)).toBe(0);
    // SIGN is a metal movement on AC_DATA, blank on a money row (Ac_Ledr.cs:13-16 AcOp_Ledr writes '').
    expect(cust.SIGN).toBe('');
    // A credit balance opens on the credit side, stated positively.
    expect(Number(vend.cr)).toBeCloseTo(6800, 2);
    expect(Number(vend.dr)).toBe(0);
    expect(vend.SIGN).toBe('');
  });

  it('writes into the opening book 000 as VCH_TYPE ACOP with the carried-opening marker', async () => {
    await leg('CUST', 1000, 0);
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const [row] = await openingLegs();
    expect(row!.CO_BOOK).toBe('000');
    expect(row!.VCH_TYPE).toBe('ACOP');
    expect(row!.BOOK_NAME).toBe('BAL TRFR');
    // LD_CODE carries the sequence, which is how the desktop distinguishes opening legs within one voucher.
    expect(String(row!.LD_CODE)).not.toBe('');
  });

  it('G345: carries no sales, purchase, kasar or round-off account; parties, cash and bank at their closing', async () => {
    await seedTrade();
    const result = await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    // Main group below '3' by the group's row first: CUST, CASH, BANK, GOLDAC, and OWNMAIN by its own main group.
    expect(await codes()).toEqual(['BANK', 'CASH', 'CUST', 'GOLDAC', 'OWNMAIN']);
    expect(result.carried).toBe(5);
    const rows = await openingLegs();
    const money = (ac: string) => rows.find((r) => r.AC_CODE === ac && r.IT_TYPE === 'A')!;
    expect(money('CASH')).toMatchObject({ dr: 11800, cr: 0 });
    expect(money('CUST')).toMatchObject({ dr: 5000, cr: 0 });
    expect(money('BANK')).toMatchObject({ dr: 0, cr: 8500 });
    expect(money('OWNMAIN')).toMatchObject({ dr: 300, cr: 0 });
    expect(rows.find((r) => r.AC_CODE === 'GOLDAC')).toMatchObject({
      IT_TYPE: 'G',
      SIGN: '-',
      fine: 2.5,
    });
    // One OP_DATA row per carried account, as Balance TrFr writes (Rtl_AcOpbl).
    const op = (await withTenant(owner, TENANT, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "AC_CODE" ac FROM "OP_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2 ORDER BY 1`,
        TENANT,
        TO,
      ),
    )) as Array<{ ac: string }>;
    expect(op.map((r) => r.ac)).toEqual(['BANK', 'CASH', 'CUST', 'GOLDAC', 'OWNMAIN']);
    // The preview lists the same accounts.
    const preview = await yearEndPreview(runtime, { scope, fromYear: FROM } as any);
    expect(preview.closings.map((c) => c.acCode)).toEqual([
      'BANK',
      'CASH',
      'CUST',
      'GOLDAC',
      'OWNMAIN',
    ]);
  });

  it('G345: a second close takes away the trading openings an older run wrote, and changes nothing else', async () => {
    await seedTrade();
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    // What the close before G345 also wrote for the accounts it no longer carries: the carried legs (book '000',
    // ACOP, voucher '00000', 'BAL TRFR', the day before TO), the correction a shop typed over one on Party Opening
    // ('OPBL CORR'), and a legacy leg of a database restored from before migration 20261122100000.
    const carried = { book: '000', year: TO, date: LEG_DAY, vchType: 'ACOP', vchNo: '00000' };
    const old = [
      await leg('SALES', 0, 11800, { ...carried, bookName: 'BAL TRFR' }),
      await leg('SALES', 0, 0, {
        ...carried,
        bookName: 'BAL TRFR',
        itType: 'G',
        sign: '+',
        fine: 2.5,
      }),
      await leg('00003', 0, 4990, { ...carried, bookName: 'BAL TRFR' }),
      await leg('KASAR', 0, 10.25, { ...carried, bookName: 'BAL TRFR' }),
      await leg('KASAR', 0, 4.75, { ...carried, bookName: 'OPBL CORR' }),
      await leg('ROUNDOFF', 0.25, 0, { ...carried, bookName: 'BAL TRFR' }),
      await leg('PURCHASE', 7000, 0, { ...carried, bookName: 'OPENING', vchNo: '1' }),
      await leg('00008', 1500, 0, { ...carried, bookName: 'BAL TRFR' }),
      await leg('STALEGR', 0, 300, { ...carried, bookName: 'BAL TRFR' }),
    ];
    // Rows that must stay: the year's own trade, a hand-keyed opening of a trading account (Party Opening,
    // TR_AC_OPBL) and an Account Opening (voucher not '1'), another location's carried leg, the closed year.
    await leg('SALES', 0, 900, { year: TO, date: '2025-05-01' });
    await leg('KASAR', 0, 50, { ...carried, bookName: 'TR_AC_OPBL' });
    await leg('PURCHASE', 75, 0, { ...carried, bookName: 'OPENING', vchNo: '00001' });
    await leg('SALES', 0, 123, { ...carried, bookName: 'BAL TRFR', lc: '02' });

    const before = await snapshotTenant(owner, TENANT);
    const result = await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const after = await snapshotTenant(owner, TENANT);
    expect(result.deleted).toBe(old.length);

    const { added, removed } = diffTenant(before, after);
    // The carry rewrote its party rows (new ids and keys, the same content); strip what a rewrite renews.
    const VOLATILE =
      /^(id|row_id|LEDR_KEY|ENTRY_TIME|ADD_DATE|UPD_DATE|LAST_DATE|created_at|updated_at)$/;
    const content = (rows: Array<Record<string, unknown>> = []) =>
      rows.map((r) => JSON.stringify(Object.entries(r).filter(([k]) => !VOLATILE.test(k)))).sort();
    expect(Object.keys(removed).sort()).toEqual(['AC_DATA', 'OP_DATA']);
    expect(Object.keys(added).sort()).toEqual(['AC_DATA', 'OP_DATA']);
    expect(content(added.OP_DATA)).toEqual(content(removed.OP_DATA));
    const removedOld = removed.AC_DATA!.filter((r) => old.includes(String(r.LEDR_KEY)));
    expect(removedOld.map((r) => String(r.LEDR_KEY)).sort()).toEqual([...old].sort());
    const removedRest = removed.AC_DATA!.filter((r) => !old.includes(String(r.LEDR_KEY)));
    expect(removedRest.every((r) => r.BOOK_NAME === 'BAL TRFR' && r.LC_CODE === LC)).toBe(true);
    expect(content(added.AC_DATA)).toEqual(content(removedRest));
    // Left: the parties, KASAR's hand-keyed opening, PURCHASE's Account Opening, SALES's leg of location 02.
    expect(await codes()).toEqual([
      'BANK',
      'CASH',
      'CUST',
      'GOLDAC',
      'KASAR',
      'OWNMAIN',
      'PURCHASE',
      'SALES',
    ]);
    // A third close finds nothing more to take away.
    expect(
      (await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any)).deleted,
    ).toBe(0);
  });

  it('excludes an account whose balance nets to zero', async () => {
    // A fully settled account has nothing to open with. Carrying a zero leg would clutter every new year's
    // ledger with accounts that have no position.
    await leg('SETTLED', 2500, 0);
    await leg('SETTLED', 0, 2500);
    await leg('CUST', 100, 0);

    const result = await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    expect(await codes()).toEqual(['CUST']);
    expect(result.carried).toBe(1);
  });

  it('is idempotent — running twice leaves one opening per account, not two', async () => {
    // The close is the kind of operation an operator re-runs after fixing a stray voucher. Without the
    // replace step the second run would double every opening balance in the new year.
    await leg('CUST', 4000, 0);
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const first = await openingLegs();

    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const after = await openingLegs();
    expect(after).toHaveLength(first.length);
    expect(Number(after[0]!.dr)).toBeCloseTo(Number(first[0]!.dr), 2);
  });

  it('re-running after a correction produces the corrected figure, not the stale one', async () => {
    // The stronger form of idempotency: not just "same count" but "reflects the current data".
    await leg('CUST', 4000, 0);
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    await leg('CUST', 0, 1500); // a correction posted afterwards
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const rows = await openingLegs();
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.dr)).toBeCloseTo(2500, 2);
  });

  it('carries metal fine and its metal letter; money accounts stay 0 / A', async () => {
    await leg('GOLDAC', 0, 0, { itType: 'G', fine: 12.345 });
    await leg('CUST', 500, 0);
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const rows = await openingLegs();
    const gold = rows.find((r) => r.AC_CODE === 'GOLDAC')!;
    // A fine row that is not '+' is a debit one (BtmSchm.cs:2786), and opens as '-' (Ac_Ledr.cs:19-20).
    expect(gold.SIGN).toBe('-');
    const money = rows.find((r) => r.AC_CODE === 'CUST')!;
    expect(gold.IT_TYPE).toBe('G');
    expect(Number(gold.fine)).toBeCloseTo(12.345, 3);
    expect(money.IT_TYPE).toBe('A');
    expect(Number(money.fine)).toBe(0);
  });

  it('only reads the year being closed', async () => {
    await leg('CUST', 1000, 0, { year: FROM });
    await leg('CUST', 7777, 0, { year: '2023-2024', date: '2023-06-01' }); // an older year must not leak in
    await yearEndClose(runtime, { scope, fromYear: FROM, toYear: TO } as any);
    const rows = await openingLegs();
    expect(Number(rows[0]!.dr)).toBeCloseTo(1000, 2);
  });

  it('preview reports the same figures and writes nothing', async () => {
    await leg('CUST', 2000, 0);
    await leg('CUST', 0, 500);
    await leg('VEND', 0, 1500);
    await leg('SALES', 0, 2000);
    const preview = await yearEndPreview(runtime, { scope, fromYear: FROM } as any);
    expect(preview.accounts).toBe(2);
    expect(preview.totals.dr).toBeCloseTo(2000, 2);
    expect(preview.totals.cr).toBeCloseTo(2000, 2);
    expect(preview.totals.balance).toBeCloseTo(0, 2);
    // Read-only: no opening legs should exist for any year.
    const [openingCount] = (await withTenant(owner, TENANT, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_TYPE"='ACOP'`,
        TENANT,
      ),
    )) as Array<{ n: number }>;
    expect(openingCount!.n).toBe(0);
  });

  it('refuses a close that would carry a year onto itself', async () => {
    await expect(
      yearEndClose(runtime, { scope, fromYear: FROM, toYear: FROM } as any),
    ).rejects.toBeInstanceOf(YearEndValidationError);
    await expect(
      yearEndClose(runtime, { scope, fromYear: '', toYear: TO } as any),
    ).rejects.toBeInstanceOf(YearEndValidationError);
  });
});
