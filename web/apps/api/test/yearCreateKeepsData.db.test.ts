import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { YEAR_ALREADY_EXISTS, createYear } from '../src/modules/masters/year.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Year Create never removes or changes a row of another year, company or tenant. The desktop does: it takes an existing data
 * file of the target year as it is and then deletes every row of the other years, of every company, from the tables below
 * (MS_YEAR.cs:1308-1336, DeleteOldYear_Data :1403-1503). The web keeps all years in one database, so that would lose them.
 *
 * Every table with a year holds one row for each year, company and tenant here, and the whole tables are compared.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const [A, B] = ['wpfx11-year-a', 'wpfx11-year-b'];
const DELETED_BY_THE_DESKTOP = `
  AC_DATA AD_ADJ AD_DATA AD_OS APR_DATA APR_DETL APR_IDTL BANK_RECONCILE BAR_CAN_DATA BAR_CAN_DETL BAR_CAN_IDTL BAR_DATA 
  BAR_DETL BAR_IDTL BILL_OS_DATA BUL_DATA CARD_DATA CASH_DATA CONTRA_DATA CRNT_DATA CUT_DATA CUT_DETL CUT_STK_DETL 
  DELETE_DATA DHRN_DATA DHRN_ISU_DATA DHRN_ISU_DETL DHRN_REC_DATA DHRN_REC_DETL DM_DATA DM_KR_DATA E_DATA EMP_DATA 
  FINE_DATA INOUT_DATA INOUT_DETL INOUT_IDTL ITM_LOT_DETL ITM_OPBL KR_DATA KR_DETL KR_IDTL LBR_DATA LBR_ISU_DETL 
  LBR_ISU_IDTL LBR_REC_DETL LDR_ADJ_DATA LEDR_AC_DATA LOCT_AMT LOT_DETL MAIN_STOCK MFG_DATA MFG_DETL MFG_IDTL MFG_ISU_REC 
  MLT_DATA MLT_DETL OP_DATA OP_DETL OP_LDR PAY_DATA PAY_DETL PR_DATA PR_DETL PR_IDTL RATE_CUT_DATA RATE_CUT_ISU 
  RATE_CUT_ISU_REC RATE_CUT_REC RATE_MAST REP_DATA REP_DETL ROJ_MEL_DATA ROJMEL_BAL SL_DATA SL_DETL SL_DETL_RTN SL_IDTL 
  SL_ORD_ADJ SL_ORD_DATA SL_ORD_DETL SL_ORD_IDTL SL_PR_DETL TAG_PRINT_DATA TAG_STOCK_PRINT TAG_SUM_DATA TAX_DATA 
  TEMP_AD_DATA TEMP_ADD TEMP_BOOK_DATA UPI_DATA USER_DATA USER_REQUEST VP_ADJ_DATA WEB_DATA `
  .trim()
  .split(/\s+/);

(enabled ? describe : describe.skip)('Year Create leaves every other row as it is', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let tables: string[] = [];
  const planted = new Set<string>();
  const query = <T = any>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe<T[]>(sql, ...params);
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);

  const wipe = async () => {
    for (const table of tables)
      await exec(`DELETE FROM "${table}" WHERE tenant_id IN ($1,$2)`, A, B);
  };
  /** Every row of both tenants, table by table. */
  const snapshot = async () => {
    const all: Record<string, string[]> = {};
    for (const table of tables) {
      const rows = await query<{ r: string }>(
        `SELECT to_jsonb(t)::text r FROM "${table}" t WHERE tenant_id IN ($1,$2) ORDER BY 1`,
        A,
        B,
      );
      if (rows.length) all[table] = rows.map((x) => x.r);
    }
    return all;
  };
  /** The tables that differ, with the rows gone and the rows added. */
  const changes = (before: Record<string, string[]>, after: Record<string, string[]>) => {
    const out: Record<string, { gone: any[]; added: any[] }> = {};
    for (const table of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const [x, y] = [before[table] ?? [], after[table] ?? []];
      const gone = x.filter((r) => !y.includes(r)).map((r) => JSON.parse(r));
      const added = y.filter((r) => !x.includes(r)).map((r) => JSON.parse(r));
      if (gone.length || added.length || x.length !== y.length) out[table] = { gone, added };
    }
    return out;
  };

  /** One row in every table that has a year or that the desktop clears, for each owner of rows. */
  const plant = async (tenant: string, coCode: string, coYear: string) => {
    const columns = await query<{ t: string; c: string; type: string; len: number | null }>(
      `SELECT c.table_name t, c.column_name c, c.data_type type, c.character_maximum_length len
         FROM information_schema.columns c
         JOIN information_schema.tables b ON b.table_schema=c.table_schema AND b.table_name=c.table_name
        WHERE c.table_schema='public' AND b.table_type='BASE TABLE' AND c.table_name <> 'YEAR_MAST'
          AND (c.is_nullable='NO' OR c.column_name IN ('CO_CODE','CO_YEAR'))
          AND (c.column_default IS NULL OR c.column_name IN ('CO_CODE','CO_YEAR')) AND c.is_identity='NO'
          AND c.table_name IN (SELECT table_name FROM information_schema.columns
                                WHERE table_schema='public' AND column_name='tenant_id')
          AND (c.table_name = ANY($1::text[]) OR c.table_name IN
                (SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='CO_YEAR'))`,
      DELETED_BY_THE_DESKTOP,
    );
    const byTable = new Map<string, typeof columns>();
    for (const c of columns) byTable.set(c.t, [...(byTable.get(c.t) ?? []), c]);
    const value = (c: (typeof columns)[number]): unknown => {
      if (c.c === 'tenant_id') return tenant;
      if (c.c === 'CO_CODE') return coCode;
      if (c.c === 'CO_YEAR') return coYear;
      if (/char|text/.test(c.type)) return '7'.slice(0, c.len ?? 1);
      if (/timestamp|date/.test(c.type)) return '2024-05-01';
      if (c.type === 'boolean') return 'true';
      if (/json/.test(c.type)) return '{}';
      return '7';
    };
    for (const [table, list] of byTable)
      try {
        await exec(
          `INSERT INTO "${table}"(${list.map((c) => `"${c.c}"`).join(',')})
           VALUES (${list.map((c, i) => `$${i + 1}::text::${c.type}`).join(',')})`,
          ...list.map(value),
        );
        planted.add(table);
      } catch {
        // A table whose own rules refuse a made-up row; the desktop's tables must not be among them (first test).
      }
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    tables = (
      await query<{ t: string }>(
        `SELECT c.table_name t FROM information_schema.columns c
           JOIN information_schema.tables b ON b.table_schema=c.table_schema AND b.table_name=c.table_name
          WHERE c.table_schema='public' AND b.table_type='BASE TABLE' AND c.column_name='tenant_id'`,
      )
    ).map((r) => r.t);
    await wipe();
    for (const [tenant, coCode] of [
      [A, '01'],
      [A, '02'],
      [B, '01'],
    ] as const) {
      await exec(
        `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME") VALUES ($1,$2,'YEAR KEEPS DATA')`,
        tenant,
        coCode,
      );
      for (const first of [2023, 2024]) {
        const coYear = `${first}-${first + 1}`;
        await exec(
          `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE","YEAR_MONTH","OLD_METHOD")
           VALUES ($1,$2,$3,$4,$5::date,'04','Y')`,
          tenant,
          coCode,
          coYear,
          `${first}-04-01`,
          `${first + 1}-03-31`,
        );
        await plant(tenant, coCode, coYear);
      }
    }
  });
  afterAll(async () => {
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const scope = { tenantId: A, coCode: '01' };

  it('plants a row in every table the desktop clears that the web has', () => {
    const here = DELETED_BY_THE_DESKTOP.filter((t) => tables.includes(t));
    expect(here.length).toBeGreaterThan(40);
    expect(here.filter((t) => !planted.has(t))).toEqual([]);
  });

  it('a new year adds its own row and nothing else', async () => {
    const before = await snapshot();
    await createYear(runtime, scope, { coYear: '2025-2026' }, { canUpdate: true });
    const found = changes(before, await snapshot());
    expect(Object.keys(found)).toEqual(['YEAR_MAST']);
    expect(found.YEAR_MAST!.gone).toEqual([]);
    expect(found.YEAR_MAST!.added.map((r) => [r.tenant_id, r.CO_CODE, r.CO_YEAR])).toEqual([
      [A, '01', '2025-2026'],
    ]);
  });

  it('a year that exists without vouchers keeps everything; only its own dates are written', async () => {
    const before = await snapshot();
    const answer = await createYear(
      runtime,
      scope,
      { coYear: '2025-2026', opDate: '2025-04-01', clDate: '2026-03-30' },
      { canUpdate: true },
    );
    expect(answer.message).toBe(YEAR_ALREADY_EXISTS);
    const found = changes(before, await snapshot());
    expect(Object.keys(found)).toEqual(['YEAR_MAST']);
    for (const side of [found.YEAR_MAST!.gone, found.YEAR_MAST!.added])
      expect(side.map((r) => [r.tenant_id, r.CO_CODE, r.CO_YEAR])).toEqual([
        [A, '01', '2025-2026'],
      ]);
  });

  it('a year that holds vouchers keeps them, and so does every other year, company and tenant', async () => {
    const before = await snapshot();
    expect(before.AC_DATA).toHaveLength(6);
    const same = { coYear: '2024-2025', opDate: '2024-04-01', clDate: '2025-03-31' };
    const answer = await createYear(runtime, scope, same, { canUpdate: true });
    expect(answer.message).toBe(YEAR_ALREADY_EXISTS);
    expect(changes(before, await snapshot())).toEqual({});
    // Without the Edit right it is refused (MS_YEAR.cs:1146-1150), and nothing is written.
    await expect(
      createYear(runtime, scope, { ...same, clDate: '2025-03-30' }, { canUpdate: false }),
    ).rejects.toThrow('You Have No Rights.....');
    expect(changes(before, await snapshot())).toEqual({});
  });
});
