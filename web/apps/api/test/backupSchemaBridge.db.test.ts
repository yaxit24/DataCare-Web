import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/auth/password.js';
import {
  backupCompany,
  recordCompanyBackup,
  streamCompanyBackup,
  type CompanyBackup,
} from '../src/modules/ops/backup.js';
import { ArchiveEncoder } from '../src/modules/ops/backupArchiveFormat.js';
import {
  checksumBackupRows,
  orderedCompanyTables,
  schemaFingerprint,
} from '../src/modules/ops/backupManifest.js';
import {
  applyBackupRestore,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../src/modules/ops/backupRestoreOps.js';
import type { BridgeChange, SchemaBridge } from '../src/modules/ops/backupSchemaBridge.js';
import { openBackupFile } from '../src/modules/ops/backupSource.js';
import { EXPECTED_MIGRATIONS } from '../src/modules/ops/migrationManifest.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { readArchive, sealArchive, type ReadArchive } from './support/backupArchive.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * S7 (G375 option (d), decided by the Mac, 1 Jan 2027): a backup made before a schema change is restored by bridging
 * inside the restore (docs/handbook/web/data-backup.md, "Restoring across a schema change").
 *
 * The older file is the real file of this database with the manifest it would have had one migration earlier: a column
 * with a default not yet there (AC_MAST.AC_SHARE_HOLDER_COM), a table not yet there (DESIGN_MAST), two types not yet
 * widened (AC_MAST.AC_NAME varchar(40) → varchar(50), AC_MAST.AC_INT_PRC real → double precision) and an index not yet
 * made (AC_MAST_tenant_id_idx); its rows are the real rows without that column and table, its fingerprint is computed
 * again from its own manifest and it is stamped with the migration before the live one. The bridge list is the test's
 * own: the one migration between the stamps made exactly those changes, and one data-only top-up.
 * Expected values come from the rows the test wrote and from the file; nothing is read back from the restore's own answer.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 's7-bridge';
const CO = '01';
const CO2 = '02';
const ADMIN = 's7-admin';
const PASSWORD = 'Bridge-Admin!2027-a';
const REASON = 'Back to the file made before the update';
const FILE_STAMP = EXPECTED_MIGRATIONS.at(-2)!.name;
const LIVE_STAMP = EXPECTED_MIGRATIONS.at(-1)!.name;
const words = (when: string) =>
  `This backup was made on 20/12/2026, ${when} a change to HemaCloud's database, so it cannot be restored here. Nothing was changed. Keep the file and ask support.`;

const CHANGES: BridgeChange[] = [
  { kind: 'add-column-with-default', table: 'AC_MAST', column: 'AC_SHARE_HOLDER_COM' },
  { kind: 'add-table', table: 'DESIGN_MAST' },
  {
    kind: 'widen-type',
    table: 'AC_MAST',
    column: 'AC_NAME',
    from: 'character varying(40)',
    to: 'character varying(50)',
  },
  {
    kind: 'widen-type',
    table: 'AC_MAST',
    column: 'AC_INT_PRC',
    from: 'real',
    to: 'double precision',
  },
  { kind: 'index', table: 'AC_MAST', name: 'AC_MAST_tenant_id_idx' },
];

(enabled ? describe : describe.skip)('S7: restore of a backup made before a schema change', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let directory = '';
  let archive: ReadArchive;
  /** What the data-only top-up saw when it ran: the number of the company's accounts, inside the restore. */
  let toppedUp: number[] = [];

  const scope: BackupRestoreScope = {
    tenantId: TENANT,
    coCode: CO,
    loginCoCode: CO,
    operator: ADMIN,
  };
  const bridge = (changes: BridgeChange[] = CHANGES): SchemaBridge => ({
    floor: FILE_STAMP,
    entries: [
      {
        migration: LIVE_STAMP,
        changes: [
          ...changes,
          {
            kind: 'data-only',
            table: 'AC_MAST',
            topUp: {
              name: 's7-test-top-up',
              run: async (tx, target) => {
                const [row] = await tx.$queryRawUnsafe<Array<{ n: number }>>(
                  `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
                  target.tenantId,
                  target.companyCode,
                );
                toppedUp.push(row!.n);
              },
            },
          },
        ],
      },
    ],
  });

  const wipe = async () => {
    await owner.$executeRawUnsafe(`
      DO $s7_cleanup$
      DECLARE candidate record;
      BEGIN
        PERFORM set_config('app.allow_repair_purge', 'on', true);
        FOR candidate IN
          SELECT DISTINCT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='tenant_id'
        LOOP
          EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', candidate.table_name) USING '${TENANT}';
        END LOOP;
      END
      $s7_cleanup$;
    `);
  };
  const rows = <T>(sql: string, ...values: unknown[]) => owner.$queryRawUnsafe<T[]>(sql, ...values);
  const count = async (sql: string, ...values: unknown[]): Promise<number> =>
    (await rows<{ n: number }>(sql, ...values))[0]!.n;
  const checksums = (document: CompanyBackup): Record<string, string> =>
    Object.fromEntries(
      Object.entries(document.tables).map(([name, table]) => [name, table.checksum]),
    );

  /** The file as the Backup button writes it, read whole. */
  const takeBackup = async (): Promise<ReadArchive> => {
    const parts: Buffer[] = [];
    const seal = await streamCompanyBackup(runtime, TENANT, CO, async (bytes) => {
      parts.push(bytes);
    });
    parts.push(ArchiveEncoder.foot(seal));
    return readArchive(gzipSync(Buffer.concat(parts)));
  };

  /** The same file as the database one migration earlier would have made it (see the file's comment). */
  const older = (stamp: string | null = FILE_STAMP): ReadArchive => {
    const header = structuredClone(archive.header);
    header.generatedAt = '2026-12-20T12:00:00.000Z';
    header.manifest.tables = header.manifest.tables.filter((table) => table.name !== 'DESIGN_MAST');
    const account = header.manifest.tables.find((table) => table.name === 'AC_MAST')!;
    account.columns = account.columns.filter((column) => column.name !== 'AC_SHARE_HOLDER_COM');
    const name = account.columns.find((column) => column.name === 'AC_NAME')!;
    expect(name.formattedType).toBe('character varying(50)');
    name.formattedType = 'character varying(40)';
    const rate = account.columns.find((column) => column.name === 'AC_INT_PRC')!;
    expect(rate.formattedType).toBe('double precision');
    Object.assign(rate, { dataType: 'real', udtName: 'float4', formattedType: 'real' });
    expect(account.indexes.some((index) => index.name === 'AC_MAST_tenant_id_idx')).toBe(true);
    account.indexes = account.indexes.filter((index) => index.name !== 'AC_MAST_tenant_id_idx');
    header.manifest.fingerprint = schemaFingerprint(header.manifest.tables);
    if (stamp === null) delete header.migration;
    else header.migration = stamp;
    const { DESIGN_MAST: _designs, ...kept } = structuredClone(archive.rows);
    kept.AC_MAST = kept.AC_MAST!.map(({ AC_SHARE_HOLDER_COM: _column, ...row }) => row);
    return { header, rows: kept, footer: archive.footer };
  };

  /** Sealed and recorded in the ledger as the Backup button records a file; written to disk as an upload is. */
  const recorded = async (file: Pick<ReadArchive, 'header' | 'rows'>): Promise<string> => {
    const sealed = sealArchive(file);
    await recordCompanyBackup(
      runtime,
      { ...file.header, checksum: sealed.checksum, totals: sealed.totals },
      's7-test',
    );
    const path = join(directory, `${sealed.checksum}.json.gz`);
    await writeFile(path, sealed.file);
    return path;
  };
  const open = (path: string) => () =>
    openBackupFile({ tenantId: TENANT, companyCode: CO }, path, 256 * 1024 * 1024);
  const restore = (path: string, changes?: BridgeChange[]) =>
    applyBackupRestore(
      runtime,
      scope,
      open(path),
      { coCode: CO, password: PASSWORD, reason: REASON },
      {
        bridge: bridge(changes),
      },
    );

  /** Rows written after the backup: the restore must replace or empty all of them. */
  const afterTheBackup = async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET "AC_NAME"='CHANGED LATER', "AC_SHARE_HOLDER_COM"='Y', "AC_INT_PRC"=9
        WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "DESIGN_MAST"(tenant_id,"CO_CODE","DESIGN_NO","MAIN_USER") VALUES ($1,$2,'MADE-LATER','s7')`,
      TENANT,
      CO,
    );
  };
  /** The refusal a promise ends with, as the route would answer it. */
  const refusal = async (work: Promise<unknown>) => {
    const error = await work.then(
      () => null,
      (reason: unknown) => reason as { code?: string; statusCode?: number; message?: string },
    );
    return error && { code: error.code, status: error.statusCode, message: error.message };
  };
  const refusedBoth = async (path: string, when: string, changes?: BridgeChange[]) => {
    const before = checksums(await backupCompany(runtime, TENANT, CO));
    const expected = { code: 'backup-schema-mismatch', status: 409, message: words(when) };
    expect(
      await refusal(previewBackupRestore(runtime, scope, open(path), { bridge: bridge(changes) })),
    ).toEqual(expected);
    expect(await refusal(restore(path, changes))).toEqual(expected);
    expect(checksums(await backupCompany(runtime, TENANT, CO))).toEqual(before);
    expect(toppedUp).toEqual([]);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    if (!ownerUrl) throw new Error('MIGRATE_DATABASE_URL is required');
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient();
    directory = await mkdtemp(join(tmpdir(), 's7-bridge-'));
  }, 60_000);

  beforeEach(async () => {
    toppedUp = [];
    await wipe();
    await seedCompany(runtime, TENANT, CO, { coName: 'Bridge Company', lcCode: '01' });
    await seedCompany(runtime, TENANT, CO2, { coName: 'Second Company', lcCode: '01' });
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED")
       VALUES ($1,$2,$3,$4,'ADMIN','N')`,
      TENANT,
      CO,
      ADMIN,
      await hashPassword(PASSWORD),
    );
    // What the file has and the older schema could not: a share-holder account (the column the older file lacks), a
    // rate a real holds exactly, and a design in each company (the table the older file lacks).
    await owner.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET "AC_SHARE_HOLDER_COM"='Y', "AC_INT_PRC"=1.5 WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "DESIGN_MAST"(tenant_id,"CO_CODE","DESIGN_NO","MAIN_USER")
       VALUES ($1,$2,'IN-THE-FILE','s7'),($1,$3,'OTHER-COMPANY','s7')`,
      TENANT,
      CO,
      CO2,
    );
    archive = await takeBackup();
    expect(archive.header.migration).toBe(LIVE_STAMP);
  }, 180_000);

  afterAll(async () => {
    if (owner) await wipe();
    if (directory) await rm(directory, { recursive: true, force: true });
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('restores the older file: rows equal the file, the new column takes its default, the new table is empty, the top-up runs', async () => {
    const file = older();
    const path = await recorded(file);
    await afterTheBackup();
    const secondCompany = checksums(await backupCompany(runtime, TENANT, CO2));

    const preview = await previewBackupRestore(runtime, scope, open(path), { bridge: bridge() });
    expect(preview.archive.rows).toBe(
      Object.values(file.rows).reduce((sum, list) => sum + list.length, 0),
    );
    expect(toppedUp).toEqual([]);
    // S7b: the preview says what the file lacks will be empty: the company's two designs (the file's and the later one).
    expect(preview.changes.find((entry) => entry.table === 'DESIGN_MAST')).toEqual({
      table: 'DESIGN_MAST',
      now: 2,
      backup: 0,
    });
    expect(preview.notice).toBe(
      'This backup is from an earlier version of HemaCloud. After the restore these will be empty: Designs (2 rows).',
    );

    const outcome = await restore(path);
    expect(outcome.restored).toBe(preview.archive.rows);

    // Every table of the file is the file's, row for row; AC_MAST without the column the file did not have.
    const live = await backupCompany(runtime, TENANT, CO);
    for (const [name, list] of Object.entries(file.rows)) {
      const now =
        name === 'AC_MAST'
          ? live.tables.AC_MAST!.rows.map(({ AC_SHARE_HOLDER_COM: _column, ...row }) => row)
          : live.tables[name]!.rows;
      expect(checksumBackupRows(now), name).toBe(checksumBackupRows(list));
    }
    const accounts = await rows<{ flag: string; name: string; rate: number }>(
      `SELECT "AC_SHARE_HOLDER_COM" flag,"AC_NAME" name,"AC_INT_PRC" rate FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    expect(accounts.length).toBe(file.rows.AC_MAST!.length);
    expect(accounts.length).toBeGreaterThan(0);
    // The file had 'Y' for every account; the older schema had no such column, so the restore gives the default 'N'.
    expect(new Set(accounts.map((row) => row.flag))).toEqual(new Set(['N']));
    expect(new Set(accounts.map((row) => row.rate))).toEqual(new Set([1.5]));
    expect(accounts.some((row) => row.name === 'CHANGED LATER')).toBe(false);
    // The new table stays empty for the restored company; the other company keeps its design.
    expect(
      await count(
        `SELECT count(*)::int n FROM "DESIGN_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      ),
    ).toBe(0);
    expect(checksums(await backupCompany(runtime, TENANT, CO2))).toEqual(secondCompany);
    // The data-only top-up ran once, inside the restore, after the file's accounts were in.
    expect(toppedUp).toEqual([file.rows.AC_MAST!.length]);
    // The run records the bridge, and the emptied table's two rows (the file's and the later one) are kept in the protected archive with the rest.
    const [run] = await rows<{
      samples: string[];
      counts: Array<{ table: string; delete: number }>;
    }>(
      `SELECT samples, applied_counts counts FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='company-restore'`,
      TENANT,
    );
    expect(run!.samples.at(-1)).toBe(
      `bridged from ${FILE_STAMP} to ${LIVE_STAMP}: emptied ["DESIGN_MAST"], widened ["AC_MAST.AC_NAME","AC_MAST.AC_INT_PRC"], top-ups ["s7-test-top-up"]`,
    );
    expect(run!.counts.find((entry) => entry.table === 'DESIGN_MAST')).toMatchObject({ delete: 2 });
    expect(
      await count(
        `SELECT count(*)::int n FROM "company_reset_archive" WHERE tenant_id=$1 AND table_name='DESIGN_MAST'`,
        TENANT,
      ),
    ).toBe(2);
  }, 240_000);

  it('refuses a difference the list does not name, with the G375 words, and changes nothing', async () => {
    const path = await recorded(older());
    await afterTheBackup();
    for (const left of CHANGES)
      await refusedBoth(
        path,
        'before',
        CHANGES.filter((change) => change !== left),
      );
  }, 240_000);

  it("refuses the older file under this version's own list, which bridges no table change", async () => {
    const path = await recorded(older());
    const before = checksums(await backupCompany(runtime, TENANT, CO));
    expect(
      await refusal(
        applyBackupRestore(runtime, scope, open(path), {
          coCode: CO,
          password: PASSWORD,
          reason: REASON,
        }),
      ),
    ).toEqual({ code: 'backup-schema-mismatch', status: 409, message: words('before') });
    expect(checksums(await backupCompany(runtime, TENANT, CO))).toEqual(before);
  }, 240_000);

  it('refuses the older file unstamped, or with a stamp the list does not know, with the G375 words', async () => {
    await refusedBoth(await recorded(older(null)), 'before or after');
    await refusedBoth(await recorded(older('29991231000000_a_later_version')), 'before or after');
  }, 240_000);

  it('S7b: a foreign key made since the file, between two tables the file has, restores in the live order (the parent first)', async () => {
    // The file's manifest has no foreign key between AC_MAST and CO_MAST, so its order puts AC_MAST (A) before CO_MAST
    // (C); the live schema gets one, AC_MAST's company must exist in CO_MAST, so the parent has to go in first.
    const fk = 's7b_ac_mast_company_fk';
    const file = {
      header: { ...structuredClone(archive.header), migration: FILE_STAMP },
      rows: archive.rows,
    };
    const order = orderedCompanyTables(file.header.manifest).map((table) => table.name);
    expect(order.indexOf('AC_MAST')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('AC_MAST')).toBeLessThan(order.indexOf('CO_MAST'));
    expect(file.rows.AC_MAST!.length).toBeGreaterThan(0);
    expect(file.rows.CO_MAST!.length).toBe(1);
    const path = await recorded(file);
    await afterTheBackup();
    await owner.$executeRawUnsafe(
      `ALTER TABLE "AC_MAST" ADD CONSTRAINT ${fk} FOREIGN KEY (tenant_id,"CO_CODE") REFERENCES "CO_MAST"(tenant_id,"CO_CODE")`,
    );
    try {
      const secondCompany = checksums(await backupCompany(runtime, TENANT, CO2));
      const changes: BridgeChange[] = [{ kind: 'constraint-only', table: 'AC_MAST', name: fk }];
      const preview = await previewBackupRestore(runtime, scope, open(path), {
        bridge: bridge(changes),
      });
      // Bridged, and no table is left empty: the line says the version and nothing more.
      expect(preview.notice).toBe(
        'This backup is from an earlier version of HemaCloud. It is restored into this version, and nothing that has rows now is left empty.',
      );
      await restore(path, changes);
      const live = checksums(await backupCompany(runtime, TENANT, CO));
      for (const [name, list] of Object.entries(archive.rows))
        expect(live[name], name).toBe(checksumBackupRows(list));
      expect(checksums(await backupCompany(runtime, TENANT, CO2))).toEqual(secondCompany);
      expect(toppedUp).toEqual([archive.rows.AC_MAST!.length]);
    } finally {
      await owner.$executeRawUnsafe(`ALTER TABLE "AC_MAST" DROP CONSTRAINT IF EXISTS ${fk}`);
    }
  }, 240_000);

  it('a file of the live schema stamped with the earlier migration restores exactly, and its data-only top-up runs', async () => {
    const header = { ...structuredClone(archive.header), migration: FILE_STAMP };
    const path = await recorded({ header, rows: archive.rows });
    await afterTheBackup();
    // Nothing differs but the stamp: the preview has nothing to say about versions.
    expect(
      (await previewBackupRestore(runtime, scope, open(path), { bridge: bridge() })).notice,
    ).toBeNull();
    await restore(path);
    const live = checksums(await backupCompany(runtime, TENANT, CO));
    for (const [name, list] of Object.entries(archive.rows))
      expect(live[name], name).toBe(checksumBackupRows(list));
    expect(toppedUp).toEqual([archive.rows.AC_MAST!.length]);
  }, 240_000);

  it("S9a, by this version's own list: a file from before a shop's own settings and fields is restored, every new column empty", async () => {
    const NEW = ['shop_config', 'shop_config_log', 'print_layout'];
    const at = EXPECTED_MIGRATIONS.findIndex(({ name }) => name === '20270102090000_shop_config');
    const header = structuredClone(archive.header);
    header.migration = EXPECTED_MIGRATIONS[at - 1]!.name;
    header.manifest.tables = header.manifest.tables.filter(({ name }) => !NEW.includes(name));
    const withOwn = header.manifest.tables.filter((t) =>
      t.columns.some((c) => c.name === 'custom'),
    );
    expect(withOwn.length).toBe(16);
    for (const table of withOwn)
      table.columns = table.columns.filter((column) => column.name !== 'custom');
    header.manifest.fingerprint = schemaFingerprint(header.manifest.tables);
    const old = Object.fromEntries(
      Object.entries(structuredClone(archive.rows))
        .filter(([name]) => !NEW.includes(name))
        .map(([name, list]) => [name, list.map(({ custom: _custom, ...row }) => row)]),
    );
    const path = await recorded({ header, rows: old });

    await afterTheBackup();
    await owner.$executeRawUnsafe(
      `INSERT INTO shop_config(tenant_id,"CO_CODE",kind,key,value) VALUES ($1,$2,'message','made-later','{}'),($1,$3,'message','other','{}')`,
      TENANT,
      CO,
      CO2,
    );
    await owner.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET custom='{"shoe":"7"}' WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    const answer = { coCode: CO, password: PASSWORD, reason: REASON };
    expect((await previewBackupRestore(runtime, scope, open(path))).notice).toBe(
      "This backup is from an earlier version of HemaCloud. After the restore these will be empty: The shop's own settings (1 row).",
    );
    await applyBackupRestore(runtime, scope, open(path), answer);

    const live = (await takeBackup()).rows;
    for (const [name, list] of Object.entries(old))
      expect(
        live[name]!.map(({ custom: _custom, ...row }) => row),
        name,
      ).toEqual(list);
    const own = `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND custom<>'{}'`;
    expect(await count(own, TENANT, CO)).toBe(0);
    expect(await rows(`SELECT "CO_CODE" co FROM shop_config WHERE tenant_id=$1`, TENANT)).toEqual([
      { co: CO2 },
    ]);
  }, 240_000);
});
