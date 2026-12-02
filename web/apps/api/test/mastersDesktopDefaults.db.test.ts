import { readFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { desktopColumns, desktopDefaults } from './support/desktopSchemaCapture.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B200: the master tables the screens write with only their own boxes take the desktop's column defaults.
 *
 * The desktop's DataRow names the boxes of the form and SQL Server fills every other column from the table's default
 * constraints (`sys.default_constraints`), so a group, item or Daily Rate row the desktop saves has 0 in the day-close
 * fields, 'Y' in BULK_SALE and 'N' in DATA_TRFR. The web table had no defaults, so the same save left NULL, and the
 * desktop's `BULK_SALE <> 'N'` filters (TR_SALE.cs:12791, TR_SALE_RTN.cs:8416, TR_SALE_LBR.cs:7662, TR_TAG_SPLIT.cs:8732)
 * drop a NULL row.
 *
 * The expected values are NOT written down here. They are read from the capture of the real desktop database
 * (`project-memory/catalogs/realdb-schema-full.json`, source "Next24r (authoritative real DB)": every column's type,
 * nullability and default constraint), through `support/desktopSchemaCapture.ts`. The test then checks three things
 * against that capture: the constants in the migration, the defaults the isolated database holds, and the rows an INSERT
 * and the backfill produce. So the migration cannot assert a value the desktop does not have, which an expectation copied
 * from the migration could not show. The DDL in unified/database/schema/01_Schema.sql agrees where it names a column
 * (GROUP_MAST :1652-1677, ITEM_MAST :353 and :1748-1815, AC_MAST :749-750, EMP_MAST :1637-1641) and does not show
 * GROUP_MAST.GR_RATE, ITEM_MAST.MIN_STK, OTHER_RATE, CON_PRC, DISC_PRC, ITEM_RATE and RATE_MAST.CASH_AMT; for those the
 * capture is the evidence.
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

/** The columns the migration gives a default, by table; each one's value is the real database's. */
const COLUMNS: Record<string, string[]> = {
  GROUP_MAST: [
    'GR_RATE',
    'TAX_PRC',
    'AVG_TOUCH',
    'AVG_FINE',
    'AVG_NWT',
    'AVG_RATE',
    'DAY_OP_PCS',
    'DAY_OP_WT',
    'DAY_CL_PCS',
    'DAY_CL_WT',
    'OP_TOUCH',
    'OP_FINE',
    'TOT_PCS',
    'PCS_RATE',
    'DATA_TRFR',
  ],
  ITEM_MAST: [
    'LBR_PRC',
    'IT_TOUCH',
    'IT_WEST',
    'OTH_RATE',
    'IT_LBR_RATE',
    'IT_GHT_PRC',
    'IT_BAG_WT',
    'MRP_DISC_PRC',
    'OP_TOUCH',
    'OP_FINE',
    'TOT_PCS',
    'PCS_RATE',
    'AVG_RATE',
    'AVG_TOUCH',
    'AVG_FINE',
    'AVG_NWT',
    'MIN_STK',
    'OTHER_RATE',
    'CON_PRC',
    'DISC_PRC',
    'ITEM_RATE',
    'BULK_SALE',
    'DATA_TRFR',
    'ITM_WITH_LOT_STK',
    'OTH_DETL_POSTING',
    'OTH_ITM_WT_REMOVE',
    'OTH_RATE_TYPE',
  ],
  RATE_MAST: ['CASH_AMT'],
  AC_MAST: ['APP_TRFR'],
  EMP_MAST: ['DAY_HOURS', 'TDS_PRC', 'TDS_AMT', 'PF_PRC', 'PF_AMT'],
};
const DEFAULTS: Record<string, Record<string, number | string>> = Object.fromEntries(
  Object.entries(COLUMNS).map(([table, columns]) => [
    table,
    Object.fromEntries(columns.map((column) => [column, desktopDefaults(table)[column]!])),
  ]),
);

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

    it("takes every value from the real desktop database's capture, none from the migration", () => {
      // Each column the migration defaults has a default constraint on the desktop, including the seven the DDL file does
      // not show; the values below are the capture's, read by the helper, so a wrong constant in the migration fails here.
      for (const [table, columns] of Object.entries(COLUMNS))
        for (const column of columns) {
          const captured = desktopColumns(table).find((c) => c.col === column);
          expect(captured, `${table}.${column} is in the capture`).toBeDefined();
          expect(captured!.default, `${table}.${column} has a desktop default`).not.toBeNull();
        }
      expect(DEFAULTS.GROUP_MAST!.GR_RATE).toBe(0);
      expect(DEFAULTS.RATE_MAST).toEqual({ CASH_AMT: 0 });
      for (const column of ['MIN_STK', 'OTHER_RATE', 'CON_PRC', 'DISC_PRC', 'ITEM_RATE'])
        expect(DEFAULTS.ITEM_MAST![column], column).toBe(0);
      expect(DEFAULTS.ITEM_MAST).toMatchObject({
        BULK_SALE: 'Y',
        DATA_TRFR: 'N',
        OTH_RATE_TYPE: 'W',
      });
    });

    it("the migration's constants are the desktop's", () => {
      const constants: Record<string, Record<string, number | string>> = {};
      let table = '';
      for (const line of sql.split('\n')) {
        const alter = /^ALTER TABLE "(\w+)"/.exec(line);
        if (alter) table = alter[1]!;
        const set = /^\s+ALTER COLUMN "(\w+)" SET DEFAULT (\d+(?:\.\d+)?|'[^']*')[,;]/.exec(line);
        if (set && table)
          (constants[table] ??= {})[set[1]!] = set[2]!.startsWith("'")
            ? set[2]!.slice(1, -1)
            : Number(set[2]);
      }
      expect(constants).toEqual(DEFAULTS);
    });

    it("the database holds the desktop's defaults as column defaults", async () => {
      for (const [table, expected] of Object.entries(DEFAULTS))
        for (const [column, value] of Object.entries(expected)) {
          const [row] = await query<Array<{ column_default: string | null }>>(
            `SELECT column_default FROM information_schema.columns
              WHERE table_schema='public' AND table_name=$1 AND column_name=$2`,
            table,
            column,
          );
          const text = String(row?.column_default ?? '').replace(/::[\w\s]+$/, '');
          const held = text.startsWith("'") ? text.slice(1, -1) : Number(text);
          expect(held, `${table}.${column}`).toBe(value);
        }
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
