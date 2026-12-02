import { readFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B200: the master tables the screens write with only their own boxes take the desktop's column defaults.
 *
 * The desktop's DataRow names the boxes of the form and SQL Server fills every other column from the table's default
 * constraints (`sys.default_constraints`), so a group, item or Daily Rate row the desktop saves has 0 in the day-close
 * fields, 'Y' in BULK_SALE and 'N' in DATA_TRFR. The web table had no defaults, so the same save left NULL, and the
 * desktop's `BULK_SALE <> 'N'` filters (TR_SALE.cs:12791, TR_SALE_RTN.cs:8416, TR_SALE_LBR.cs:7662, TR_TAG_SPLIT.cs:8732)
 * drop a NULL row. The expected values below are the desktop's own DDL (unified/database/schema/01_Schema.sql, the
 * `ALTER TABLE ... ADD ... DEFAULT` lines named on each table) and the 1 Dec 2026 side-by-side SQL of a saved group,
 * item, AutoItem batch and Daily Rate (C5-04, C5-07, C5-17, C5-20). They are written down here and not read back from
 * the migration, whose backfill is replayed against them.
 *
 * Not covered, on purpose: OP_DATA (insertRowTx writes the defaults measured on the desktop's data, which say '' for
 * DATA_TRFR where the DDL says 'Y'), OP_DETL (the web writes every column the desktop does) and TAX_MAST (the desktop's
 * INPUT_TAX_AC is not a web column). A column the desktop leaves NULL (GR_NAME of RATE_MAST) is not defaulted.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenant = 'masters-desktop-defaults';
// tenant_id is varchar(24).
const otherTenant = 'masters-defaults-other';
const MIGRATION = '20261202100000_masters_desktop_column_defaults';
const sql = readFileSync(
  new URL(`../../../packages/db/prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url),
  'utf8',
);
const backfills = [...sql.matchAll(/^UPDATE "(\w+)"[\s\S]*?;$/gm)].map((m) => ({
  table: m[1]!,
  statement: m[0].replace(/;$/, ''),
}));

const DEFAULTS: Record<string, Record<string, number | string>> = {
  // 01_Schema.sql:1652-1677 (the ALTERs of the day-close, average, opening and pieces columns); C5-04 for GR_RATE.
  GROUP_MAST: {
    GR_RATE: 0,
    TAX_PRC: 0,
    AVG_TOUCH: 0,
    AVG_FINE: 0,
    AVG_NWT: 0,
    AVG_RATE: 0,
    DAY_OP_PCS: 0,
    DAY_OP_WT: 0,
    DAY_CL_PCS: 0,
    DAY_CL_WT: 0,
    OP_TOUCH: 0,
    OP_FINE: 0,
    TOT_PCS: 0,
    PCS_RATE: 0,
    DATA_TRFR: 'N',
  },
  // 01_Schema.sql:353 (CREATE) and :1748-1815 (ALTERs); C5-07 and C5-17 for MIN_STK, OTHER_RATE and the number boxes.
  ITEM_MAST: {
    LBR_PRC: 0,
    IT_TOUCH: 0,
    IT_WEST: 0,
    OTH_RATE: 0,
    IT_LBR_RATE: 0,
    IT_GHT_PRC: 0,
    IT_BAG_WT: 0,
    MRP_DISC_PRC: 0,
    OP_TOUCH: 0,
    OP_FINE: 0,
    TOT_PCS: 0,
    PCS_RATE: 0,
    AVG_RATE: 0,
    AVG_TOUCH: 0,
    AVG_FINE: 0,
    AVG_NWT: 0,
    MIN_STK: 0,
    OTHER_RATE: 0,
    CON_PRC: 0,
    DISC_PRC: 0,
    ITEM_RATE: 0,
    BULK_SALE: 'Y',
    DATA_TRFR: 'N',
    ITM_WITH_LOT_STK: 'N',
    OTH_DETL_POSTING: 'N',
    OTH_ITM_WT_REMOVE: 'N',
    OTH_RATE_TYPE: 'W',
  },
  // C5-20: CASH_AMT is 0 on every saved row; MS_RATE.cs:1906-1926 never names it.
  RATE_MAST: { CASH_AMT: 0 },
  // 01_Schema.sql:750; the Party save never names APP_TRFR (MS_ACCT.cs:7650-7900).
  AC_MAST: { APP_TRFR: 'N' },
  // 01_Schema.sql:1638-1641.
  EMP_MAST: { DAY_HOURS: 0, TDS_PRC: 0, TDS_AMT: 0, PF_PRC: 0, PF_AMT: 0 },
};

/** How to make one row of each table whose key is `n`, and how to find it again. */
const ROW: Record<
  string,
  { columns: string; values: (n: number) => string; match: (n: number) => string }
> = {
  GROUP_MAST: {
    columns: '"GR_CODE"',
    values: (n) => `'B2${n}'`,
    match: (n) => `"GR_CODE"='B2${n}'`,
  },
  ITEM_MAST: {
    columns: '"CO_CODE","IT_CODE"',
    values: (n) => `'01','B2${n}'`,
    match: (n) => `"IT_CODE"='B2${n}'`,
  },
  RATE_MAST: {
    columns: '"CO_CODE","LC_CODE","VCH_DATE","SR_NO"',
    values: (n) => `'01','01','2026-12-02'::date,${n}`,
    match: (n) => `"SR_NO"=${n}`,
  },
  AC_MAST: {
    columns: '"AC_CODE"',
    values: (n) => `'B2${n}'`,
    match: (n) => `"AC_CODE"='B2${n}'`,
  },
  EMP_MAST: {
    columns: '"EMP_CODE"',
    values: (n) => `'B${n}'`,
    match: (n) => `"EMP_CODE"='B${n}'`,
  },
};
const columnsOf = (table: string) => Object.keys(DEFAULTS[table]!);
const insertRow = (table: string, n: number) =>
  `INSERT INTO "${table}"(tenant_id,${ROW[table]!.columns}) VALUES ($1,${ROW[table]!.values(n)})`;
const setNulls = (table: string, n: number, keep?: string) =>
  `UPDATE "${table}" SET ${columnsOf(table)
    .map(
      (c) =>
        `"${c}"=${c === keep ? (typeof DEFAULTS[table]![c] === 'string' ? `'K'` : '7.25') : 'NULL'}`,
    )
    .join(',')} WHERE tenant_id=$1 AND ${ROW[table]!.match(n)}`;
const readRow = (table: string, n: number) =>
  `SELECT ${columnsOf(table)
    .map((c) => `"${c}"`)
    .join(',')} FROM "${table}" WHERE tenant_id=$1 AND ${ROW[table]!.match(n)}`;
/** numeric columns come back as numbers or decimal strings; the character ones as strings. */
const plain = (row: Record<string, unknown>, table: string) =>
  Object.fromEntries(
    Object.entries(row).map(([column, value]) => [
      column,
      typeof DEFAULTS[table]![column] === 'string' || value === null ? value : Number(value),
    ]),
  );

(enabled ? describe : describe.skip)(
  'B200 the master tables take the desktop column defaults',
  () => {
    let owner: PrismaClient;
    const query = <T>(text: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe(text, ...params) as Promise<T>;
    const exec = (text: string, ...params: unknown[]) => owner.$executeRawUnsafe(text, ...params);
    const wipe = async () => {
      for (const table of Object.keys(DEFAULTS))
        await exec(`DELETE FROM "${table}" WHERE tenant_id IN ($1,$2)`, tenant, otherTenant);
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      await wipe();
    });
    afterAll(async () => {
      if (owner) {
        await wipe();
        await owner.$disconnect();
      }
    });

    it('is one migration: a default for every column of every table, then a backfill of the rows already there', () => {
      for (const table of Object.keys(DEFAULTS)) {
        expect(sql, table).toContain(`ALTER TABLE "${table}"`);
        for (const column of columnsOf(table))
          expect(sql, `${table}.${column}`).toContain(`"${column}"`);
      }
      expect(backfills.map((b) => b.table).sort()).toEqual(Object.keys(DEFAULTS).sort());
      // The migration role must see every tenant despite forced row-level security (the precedent of 20261126120000).
      expect(sql).toMatch(/rolsuper OR rolbypassrls/);
      expect(sql).toContain('SET LOCAL row_security=off');
    });

    it("an INSERT that names only the key gets each column's desktop default", async () => {
      for (const table of Object.keys(DEFAULTS)) {
        await exec(insertRow(table, 0), tenant);
        const [row] = await query<Array<Record<string, unknown>>>(readRow(table, 0), tenant);
        expect(plain(row!, table), table).toEqual(DEFAULTS[table]);
      }
    });

    it('backfills the NULLs of the rows already there, in every tenant, and keeps each value that is set', async () => {
      await wipe();
      for (const table of Object.keys(DEFAULTS)) {
        // Rows the web wrote before the defaults existed: every listed column NULL, in two tenants.
        for (const [who, n] of [
          [tenant, 1],
          [otherTenant, 2],
        ] as const) {
          await exec(insertRow(table, n), who);
          await exec(setNulls(table, n), who);
        }
        // A row with one real value (an operator's or an import's): it must survive the backfill.
        await exec(insertRow(table, 3), tenant);
        await exec(setNulls(table, 3, columnsOf(table)[0]), tenant);
      }
      for (const { statement } of backfills) await exec(statement);
      for (const table of Object.keys(DEFAULTS)) {
        for (const [who, n] of [
          [tenant, 1],
          [otherTenant, 2],
        ] as const) {
          const [row] = await query<Array<Record<string, unknown>>>(readRow(table, n), who);
          expect(plain(row!, table), `${table} of ${who}`).toEqual(DEFAULTS[table]);
        }
        const [kept] = await query<Array<Record<string, unknown>>>(readRow(table, 3), tenant);
        const first = columnsOf(table)[0]!;
        expect(plain(kept!, table), `${table} keeps ${first}`).toEqual({
          ...DEFAULTS[table],
          [first]: typeof DEFAULTS[table]![first] === 'string' ? 'K' : 7.25,
        });
      }
      // A second run finds nothing to change.
      for (const { statement } of backfills) expect(await exec(statement)).toBe(0);
    });
  },
);
