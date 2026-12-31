import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DESKTOP_COLUMN_SETUP,
  SHOWN_ON_THE_WEB,
  UPDATE_COLUMN_SETUP,
  seedDesktopColumnSetup,
} from '../src/modules/ops/desktopColumnSetup.js';

/**
 * B233 / B234: the template rows a company gets, at provisioning and from the backfill migrations, are the installer's
 * company 01 rows that the desktop's new-company branch copies (MS_YEAR.cs:1571-1572 COL_MAST, :1585-1586 PRINT_MAST).
 */
const fixture = (table: string): Record<string, string>[] =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/desktop-template/${table}.json`, import.meta.url), 'utf8'),
  );
const desktop = readFileSync(
  new URL('../../../../unified/src/csharp/DataCareNext/MS_YEAR.cs', import.meta.url),
  'utf8',
).split('\n');
const migration = (name: string) =>
  readFileSync(
    new URL(`../../../packages/db/prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  );
/** The rows of the migration's VALUES list, without the trailing order number. */
const migrationRows = (sql: string): string[][] =>
  [...sql.matchAll(/^\s*\(((?:'(?:[^']|'')*',)+)\d+\),?$/gm)].map((m) =>
    [...m[1]!.matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1]!.replaceAll("''", "'")),
  );

describe('B234 desktop column setup (COL_MAST)', () => {
  const installer = fixture('COL_MAST').filter((row) => row.CO_CODE === '01');

  it("is every COL_MAST row of the installer's company 01, the columns MS_YEAR.cs:1572 copies, in its order", () => {
    expect(desktop[1571 - 1]).toContain('DELETE FROM COL_MAST WHERE CO_CODE');
    expect(desktop[1572 - 1]).toContain(
      'INSERT INTO COL_MAST (CO_CODE,BOOK_NAME,COL_NAME,COL_RPT,COL_NEW_NAME,YES_NO)',
    );
    expect(desktop[1572 - 1]).toContain("FROM COL_MAST WHERE CO_CODE = '01'");
    expect(installer).toHaveLength(371);
    expect(DESKTOP_COLUMN_SETUP.map((row) => [...row])).toEqual(
      installer.map((row) => [
        row.BOOK_NAME,
        row.COL_NAME,
        row.COL_RPT,
        row.COL_NEW_NAME,
        row.YES_NO,
      ]),
    );
    // What the Win(2) rows name: Tag Cancel / Stock Adjust hides BagWt, Color, Ght%, GhtWt (TR_TAG_CAN.cs:2710-2728),
    // Tag Opening hides Touch, Fine and Lbr% (U227).
    const hidden = (book: string) =>
      DESKTOP_COLUMN_SETUP.filter((row) => row[0] === book && row[4] === 'N').map((row) => row[1]);
    expect(hidden('TAG_CAN_DETL')).toEqual(
      expect.arrayContaining(['BagWt', 'Color', 'Ght%', 'GhtWt']),
    );
    expect(hidden('TAG_DETL')).toEqual(expect.arrayContaining(['Touch', 'Fine', 'Lbr%']));
  });

  it('the backfill migration carries the same rows, for companies with no COL_MAST row, by a role that sees every tenant', () => {
    const sql = migration('20261220120000_col_mast_backfill');
    expect(migrationRows(sql)).toEqual(DESKTOP_COLUMN_SETUP.map((row) => [...row]));
    expect(sql).toContain(
      'WHERE NOT EXISTS (SELECT 1 FROM "COL_MAST" m WHERE m.tenant_id=c.tenant_id AND m."CO_CODE"=c."CO_CODE")',
    );
    expect(sql).toContain('rolsuper OR rolbypassrls');
    expect(sql).toContain('SET LOCAL row_security=off;');
    expect(sql).not.toMatch(/\b(UPDATE|DELETE)\b/);
  });

  it('provisioning inserts the rows in one statement, bound, only for a company that has none', async () => {
    const calls: { sql: string; values: unknown[] }[] = [];
    await seedDesktopColumnSetup(
      {
        async $executeRawUnsafe(sql: string, ...values: unknown[]) {
          calls.push({ sql, values });
          return 372;
        },
      },
      'isolated-unit-tenant',
      '73',
    );
    expect(calls).toHaveLength(1);
    const [tenant, coCode, ...columns] = calls[0]!.values as [string, string, ...string[][]];
    expect([tenant, coCode]).toEqual(['isolated-unit-tenant', '73']);
    // The update's own row after them: Purchase has no BagTot (MS_UPDATE.cs:6353).
    expect(UPDATE_COLUMN_SETUP).toEqual([['PURC_AC', 'BagTot', 'N', 'BagTot', 'N']]);
    // Owner decision, 31 Dec: Lbr% on Sales is the one column a new company shows and the installer hides.
    expect(SHOWN_ON_THE_WEB).toEqual([['SALES', 'Lbr%']]);
    const rows = [...DESKTOP_COLUMN_SETUP, ...UPDATE_COLUMN_SETUP].map((row) =>
      row[0] === 'SALES' && row[1] === 'Lbr%' ? [...row.slice(0, 4), 'Y'] : row,
    );
    expect(columns).toEqual([0, 1, 2, 3, 4].map((i) => rows.map((r) => r[i])));
    expect(calls[0]!.sql).toContain(
      'WHERE NOT EXISTS (SELECT 1 FROM "COL_MAST" c WHERE c.tenant_id=$1::text AND c."CO_CODE"=$2::text)',
    );
  });
});

describe('B233 print files (PRINT_MAST) backfill', () => {
  it("carries the nine rows of the installer's company 01 that MS_YEAR.cs:1586 copies, for companies with none", () => {
    expect(desktop[1586 - 1]).toContain(
      'INSERT INTO PRINT_MAST (CO_CODE,PRINT_TYPE,PRINT_FILE,BOOK_TYPE,PRINT_SET_A)',
    );
    expect(desktop[1586 - 1]).toContain("FROM PRINT_MAST WHERE CO_CODE = '01'");
    const sql = migration('20261220110000_print_mast_backfill');
    const installer = fixture('PRINT_MAST')
      .filter((row) => row.CO_CODE === '01')
      .map((row) => [row.PRINT_TYPE, row.PRINT_FILE, row.BOOK_TYPE, row.PRINT_SET_A]);
    expect(installer).toHaveLength(9);
    expect(migrationRows(sql).sort()).toEqual(installer.sort());
    expect(migrationRows(sql)).toContainEqual(['TAG', 'BarPrint10', 'F', 'Y']);
    expect(sql).toContain(
      'WHERE NOT EXISTS (SELECT 1 FROM "PRINT_MAST" p WHERE p.tenant_id=c.tenant_id AND p."CO_CODE"=c."CO_CODE")',
    );
    expect(sql).toContain('rolsuper OR rolbypassrls');
    expect(sql).toContain('SET LOCAL row_security=off;');
    expect(sql).not.toMatch(/\b(UPDATE|DELETE)\b/);
  });
});
