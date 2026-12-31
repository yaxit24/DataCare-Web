import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DESKTOP_DEFAULT_ACCOUNT_ROLES } from '../src/modules/masters/bookTemplates.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { OLD_FIELD_DATA, scanOldFieldTx } from '../src/modules/utilities/oldFieldScan.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-D6 (G48): a freshly provisioned web company against every Old Field data statement (`MS_UPDATE.cs:9412-32332`),
 * read-only, with the verdicts of orchestration/work/WP-D3/old-field-statements.jsonl. After provisioning (which now runs
 * the statements implemented by provisioning, `oldFieldProvision.ts`) no statement changes a row, except those whose
 * verdict says why it may: superseded by a later statement, gated off on the desktop, a slot or account the web names by
 * role, the Last Visit placeholder and PF account left out on purpose, and the statements left open. The clock is frozen.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;
const T = 'old-field-fresh-db';
const CO = '01';
const LC = '01';
const FROZEN = new Date('2026-06-15T06:00:00.000Z');
const YEAR = '2026-2027';
const ROOT = resolve(__dirname, '../../../..');
interface Row {
  line: number;
  class: string;
  verdict?: string;
  basis?: string;
}
const verdicts = new Map(
  readFileSync(resolve(ROOT, 'orchestration/work/WP-D3/old-field-statements.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Row)
    .filter((r) => r.verdict)
    .map((r) => [r.line, r]),
);
/** The bases under which a statement may still find rows of a new company to change. */
const MAY_CHANGE = new Set([
  'superseded',
  'gated',
  'role-account',
  'role-seed',
  'harmless',
  'open',
]);

d('Old Field on a freshly provisioned company (G48)', () => {
  const owner = new PrismaClient({
    datasources: {
      db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
    },
  });
  const runtime = new PrismaClient();
  const scope = { tenantId: T, coCode: CO, lcCode: LC, coYear: YEAR };
  const scan = () => withTenant(runtime, T, (tx: any) => scanOldFieldTx(tx, scope));
  const query = <R>(sql: string, ...p: unknown[]) =>
    withTenant(owner, T, (tx: any) => tx.$queryRawUnsafe(sql, T, ...p)) as Promise<R>;
  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, T, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, T);
    });
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
    await wipe();
    await seedCompany(runtime, T, CO, { lcCode: LC });
  });
  afterAll(async () => {
    await wipe();
    vi.useRealTimers();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it('changes no row of a new company but where the verdict says why', async () => {
    const results = await scan();
    expect(results).toHaveLength(OLD_FIELD_DATA.length);
    const unexpected = results
      .filter((r) => r.status === 'changes' && !MAY_CHANGE.has(verdicts.get(r.line)?.basis ?? ''))
      .map((r) => [r.line, r.cls, r.rows, verdicts.get(r.line)?.basis]);
    expect(unexpected).toEqual([]);
    expect(results.filter((r) => r.status === 'unread')).toEqual([]);
    // Every statement implemented by provisioning, a seed or a repair finds nothing left to do.
    for (const r of results) {
      const v = verdicts.get(r.line)!;
      if (v.verdict === 'implemented' && v.basis !== 'role-account')
        expect([r.line, r.status], v.basis).toEqual([r.line, 'clean']);
      if (v.basis === 'absent') expect([r.line, r.status]).toEqual([r.line, 'absent']);
      if (v.basis === 'invalid') expect([r.line, r.status]).toEqual([r.line, 'invalid']);
      if (v.basis === 'provisioned' || v.basis === 'seed')
        expect([r.line, r.status]).toEqual([r.line, 'clean']);
    }
  });

  it('holds the desktop values Old Field sets: books, groups, balance groups, company and accounts', async () => {
    const book = await query<any[]>(
      `SELECT "CO_BOOK","MENU_NAME","BOOK_TBL_NAME","BOOK_TBL_DETL","RESET_BOOK","TRFR_BOOK" FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK" IN ('SOT','BKR','WHS','SIN') ORDER BY "CO_BOOK"`,
    );
    expect(book).toEqual([
      // :16374, :16537
      {
        CO_BOOK: 'BKR',
        MENU_NAME: 'Bank Received',
        BOOK_TBL_NAME: 'CASH_DATA',
        BOOK_TBL_DETL: 'CASH_DATA',
        RESET_BOOK: 'N',
        TRFR_BOOK: 'N',
      },
      // :16414, :16645 (after :16625)
      {
        CO_BOOK: 'SIN',
        MENU_NAME: 'Stock Inword',
        BOOK_TBL_NAME: 'INOUT_DATA',
        BOOK_TBL_DETL: 'INOUT_DETL',
        RESET_BOOK: 'N',
        TRFR_BOOK: 'N',
      },
      // :16414, :16641 (after :16621)
      {
        CO_BOOK: 'SOT',
        MENU_NAME: 'Stock Outword',
        BOOK_TBL_NAME: 'INOUT_DATA',
        BOOK_TBL_DETL: 'INOUT_DETL',
        RESET_BOOK: 'N',
        TRFR_BOOK: 'N',
      },
      // :16398, :16577
      {
        CO_BOOK: 'WHS',
        MENU_NAME: 'Wh Sales',
        BOOK_TBL_NAME: 'RATE_CUT_DATA',
        BOOK_TBL_DETL: 'RATE_CUT_ISU',
        RESET_BOOK: 'N',
        TRFR_BOOK: 'N',
      },
    ]);
    // :24511, the desktop's own short name on the URD book's slots.
    expect(
      await query(
        `SELECT DISTINCT "BOOK_SNAME" s FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='043'`,
      ),
    ).toEqual([{ s: 'SLURD' }]);
    // :21983, :21987, :21991 and the installer GROUP_MAST.
    expect(
      await query(
        `SELECT "GR_CODE" g FROM "GROUP_MAST" WHERE tenant_id=$1 AND "RATE_DISPLAY"='Y' ORDER BY 1`,
      ),
    ).toEqual([{ g: 'FGL' }, { g: 'FSL' }]);
    expect(
      await query(
        `SELECT count(*)::int n FROM "GROUP_MAST" WHERE tenant_id=$1 AND "RATE_DISPLAY" IS NULL`,
      ),
    ).toEqual([{ n: 0 }]);
    // :23247-:23282
    expect(
      await query(
        `SELECT "TRAD_TYPE" t,"IT_TYPE" i,"AVG_AMT"::float8 a FROM "BAL_GR" WHERE tenant_id=$1 ORDER BY 1`,
      ),
    ).toEqual([
      { t: 'GO', i: 'G', a: 0 },
      { t: 'OG', i: 'G', a: 0 },
      { t: 'OS', i: 'S', a: 0 },
      { t: 'OT', i: 'O', a: 0 },
      { t: 'SL', i: 'S', a: 0 },
    ]);
    // :24219
    expect(await query(`SELECT "ALTER_YEAR" a FROM "CO_MAST" WHERE tenant_id=$1`)).toEqual([
      { a: 'N' },
    ]);
    // :24797, :28941, :27677; LAST_VISIT stays empty (verdict 'harmless', :24816).
    expect(
      await query(
        `SELECT DISTINCT "VISIT_TRAN" v,"MAIN_AC_CODE" m,"DEFAULTER_AC" d,"LAST_VISIT" l FROM "AC_MAST" WHERE tenant_id=$1`,
      ),
    ).toEqual([{ v: 'AC', m: '', d: 'N', l: null }]);
    // :26709, :22219: TDS 25 and TCS 20 with the desktop's groups.
    expect(
      await query(
        `SELECT "TAX_CODE" c,"TAX_GROUP" g,"TAX_NAME" n,"TAX_PRC"::float8 p FROM "TAX_MAST"
          WHERE tenant_id=$1 AND "TAX_CODE" IN ('20','25') ORDER BY 1`,
      ),
    ).toEqual([
      { c: '20', g: 'G', n: 'TCS 0.1%', p: 0.1 },
      { c: '25', g: 'D', n: 'TDS 0.1%', p: 0.1 },
    ]);
  });

  it('names by role the slots the desktop names by number (role-account verdicts)', async () => {
    const slots: Array<{ b: string; s: number; a: string }> = await query(
      `SELECT "CO_BOOK" b,"SR_NO"::int s,"AC_CODE" a FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK" IN ('LBR','RTC')`,
    );
    const at = (b: string, s: number) => slots.find((x) => x.b === b && x.s === s)?.a;
    // :23741 LABOUR WORK 1 00003; :24434-:24454 RATE CUT 1-6.
    for (const [line, b, s, code] of [
      [23741, 'LBR', 1, '00003'],
      [24434, 'RTC', 1, '00003'],
      [24438, 'RTC', 2, '00008'],
      [24442, 'RTC', 3, '00001'],
      [24446, 'RTC', 4, '00057'],
      [24450, 'RTC', 5, '00042'],
      [24454, 'RTC', 6, '00041'],
    ] as const) {
      expect(verdicts.get(line)?.basis).toBe('role-account');
      // O7: the gold pair 00003 / 00008 is in every company under its own number, so the slot names the number itself.
      const own = code === '00003' || code === '00008';
      expect(at(b, s), `MS_UPDATE.cs:${line}`).toBe(
        own ? code : DESKTOP_DEFAULT_ACCOUNT_ROLES[code],
      );
    }
  });

  it('rests a schema-default verdict on a web column default', async () => {
    const lines = [...verdicts.values()]
      .filter((v) => v.basis === 'schema-default')
      .map((v) => v.line);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const [, table, column] = /^UPDATE (\w+) SET (\w+) =/i.exec(
        OLD_FIELD_DATA.find((s) => s.line === line)!.sql,
      )!;
      const [col]: any[] = await owner.$queryRawUnsafe(
        `SELECT column_default d FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2`,
        table,
        column,
      );
      expect(col?.d, `MS_UPDATE.cs:${line} ${table}.${column}`).not.toBeNull();
    }
  });

  it('runs Old Field only on the rows a provisioning pass creates, never on an existing company', async () => {
    await withTenant(owner, T, (tx: any) =>
      tx.$executeRawUnsafe(
        `UPDATE "BOOK_DATA" SET "MENU_NAME"='Operator', "RESET_BOOK"=NULL WHERE tenant_id=$1 AND "CO_BOOK"='SOT'`,
        T,
      ),
    );
    await seedCompany(runtime, T, CO, { lcCode: LC });
    expect(
      await query(
        `SELECT "MENU_NAME" m,"RESET_BOOK" r FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOT'`,
      ),
    ).toEqual([{ m: 'Operator', r: null }]);
  });
});
