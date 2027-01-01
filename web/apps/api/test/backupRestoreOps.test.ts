import { describe, expect, it, vi } from 'vitest';
import {
  BackupRestoreError,
  applyBackupRestore,
  assertRestoreReady,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../src/modules/ops/backupRestoreOps.js';
import type { Readiness } from '../src/modules/ops/health.js';
import {
  BACKUP_SCHEMA_KIND,
  COMPANY_BACKUP_KIND,
  CompanyBackupValidationError,
  assertBackupEnvelope,
  schemaFingerprint,
  type BackupEnvelope,
} from '../src/modules/ops/backupManifest.js';
import { readMigrationStamp, schemaMismatchError } from '../src/modules/ops/backupSchemaStamp.js';
import { EXPECTED_MIGRATIONS } from '../src/modules/ops/migrationManifest.js';

/**
 * B12 (WP-C3). The release gate of the logical restore asks for "a green /ready probe" (containment.mjs). The
 * restore and its file check run the database, role and row-level-security part of that probe first and answer a
 * retryable 503 unless it is green, before they read the archive or open a transaction. The renderer part of /ready
 * (Chromium for PDFs) has nothing to do with restoring rows and is not asked.
 */
const scope: BackupRestoreScope = {
  tenantId: 'tenant-a',
  coCode: '01',
  coYear: '2025-2026',
  loginCoCode: '01',
  operator: 'admin',
};
const green: Readiness = {
  ready: false, // the renderer is not available here, on purpose
  db: 'up',
  role: { name: 'app_user', superuser: false, bypassRls: false, safe: true },
  rls: { tenantTables: 200, protectedTables: 200, safe: true },
  renderer: { available: false, engine: 'playwright-chromium', error: 'chromium-unavailable' },
};
const untouchedPrisma = new Proxy(
  {},
  {
    get() {
      throw new Error('the database must not be touched');
    },
  },
);

describe('Data Backup restore readiness gate', () => {
  it('passes when the database, the role and row-level security are safe, whatever the renderer says', async () => {
    const probe = vi.fn(async () => green);
    await expect(assertRestoreReady(untouchedPrisma, probe)).resolves.toBeUndefined();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the database is down', { ...green, db: 'down' as const }],
    [
      'the role bypasses row-level security',
      { ...green, role: { ...green.role, bypassRls: true, safe: false } },
    ],
    [
      'a tenant table has no forced row-level security',
      { ...green, rls: { ...green.rls, safe: false } },
    ],
  ])('refuses with a retryable 503 when %s', async (_name, unsafe) => {
    const error = await assertRestoreReady(untouchedPrisma, async () => unsafe).catch((e) => e);
    expect(error).toBeInstanceOf(BackupRestoreError);
    expect(error).toMatchObject({ code: 'not-ready', statusCode: 503 });
  });

  it('is asked before the archive is read, by the file check and by the restore', async () => {
    const unsafe = async () => ({ ...green, db: 'down' as const });
    const unread = vi.fn(async () => {
      throw new Error('the archive must not be opened');
    });
    await expect(
      previewBackupRestore(untouchedPrisma, scope, unread, { readiness: unsafe }),
    ).rejects.toMatchObject({ code: 'not-ready', statusCode: 503 });
    await expect(
      applyBackupRestore(
        untouchedPrisma,
        scope,
        unread,
        { coCode: '01', password: 'x', reason: 'a long enough reason' },
        { readiness: unsafe },
      ),
    ).rejects.toMatchObject({ code: 'not-ready', statusCode: 503 });
    expect(unread).not.toHaveBeenCalled();
  });
});

/**
 * G375 (decided by the Mac, 1 Jan 2027). A file made on another schema is refused in words a jeweller can act on
 * (`409 backup-schema-mismatch`), with the file's date. "Before" only when the file's migration stamp and the live one are
 * both names this build knows and the file's is earlier; an unstamped file (every file made before G375), an unknown
 * stamp or a later one get the words that say neither.
 */
describe('G375: the words of a schema refusal and of its siblings', () => {
  const names = EXPECTED_MIGRATIONS.map((entry) => entry.name);
  const last = names.at(-1)!;
  const envelope = (extra: Record<string, unknown> = {}) =>
    ({ generatedAt: '2026-12-20T12:00:00.000Z', ...extra }) as unknown as BackupEnvelope;
  const neutral =
    "This backup was made on 20/12/2026, before or after a change to HemaCloud's database, so it cannot be restored here. Nothing was changed. Keep the file and ask support.";

  it.each([
    ['an unstamped file', envelope(), last, neutral],
    [
      'a stamp this build does not know (a later version)',
      envelope({ migration: '29991231000000_later' }),
      last,
      neutral,
    ],
    ['a stamp equal to the live one', envelope({ migration: last }), last, neutral],
    [
      'a live stamp this build does not know',
      envelope({ migration: names[0] }),
      '29991231000000_later',
      neutral,
    ],
    ['a stamp that is not text', envelope({ migration: 42 }), last, neutral],
    [
      'a known earlier stamp',
      envelope({ migration: names.at(-2) }),
      last,
      "This backup was made on 20/12/2026, before a change to HemaCloud's database, so it cannot be restored here. Nothing was changed. Keep the file and ask support.",
    ],
  ])('%s', (_name, file, live, words) => {
    const error = schemaMismatchError(file, live);
    expect(error).toBeInstanceOf(BackupRestoreError);
    expect(error).toMatchObject({
      code: 'backup-schema-mismatch',
      statusCode: 409,
      message: words,
    });
  });

  it('the stamp is the last applied migration when the role may read the table, else the last expected name', async () => {
    const fake = (ok: boolean, name?: string) => ({
      $queryRawUnsafe: vi.fn(async (sql: string) =>
        sql.includes('has_table_privilege') ? [{ ok }] : name ? [{ name }] : [],
      ),
    });
    await expect(readMigrationStamp(fake(true, '20270101063060_x') as never)).resolves.toBe(
      '20270101063060_x',
    );
    const denied = fake(false, 'never-read');
    await expect(readMigrationStamp(denied as never)).resolves.toBe(last);
    expect(denied.$queryRawUnsafe).toHaveBeenCalledTimes(1);
    await expect(readMigrationStamp(fake(true) as never)).resolves.toBe(last);
  });

  const header = (extra: Record<string, unknown> = {}) => ({
    kind: COMPANY_BACKUP_KIND,
    version: 3,
    generatedAt: '2026-12-20T12:00:00.000Z',
    tenant: 't',
    company: '01',
    databaseTarget: '',
    source: { tenantId: 't', companyCode: '01' },
    manifest: { kind: BACKUP_SCHEMA_KIND, fingerprint: schemaFingerprint([]), tables: [] },
    ...extra,
  });

  it('a header field this build does not know, and the stamp, trip no check', () => {
    expect(() =>
      assertBackupEnvelope(header({ migration: last, futureField: { any: 1 } }) as never, 3),
    ).not.toThrow();
  });

  it.each([
    [
      'another kind or version',
      header({ version: 9 }),
      `This file is a HemaCloud file of a kind or version this system cannot restore. Nothing was changed. Keep the file and ask support.`,
    ],
    [
      'a schema description that does not add up',
      header({ manifest: { kind: BACKUP_SCHEMA_KIND, fingerprint: 'f'.repeat(64), tables: [] } }),
      'This backup file is damaged or was changed after it was made, so it cannot be restored. Nothing was changed. Keep the file and ask support.',
    ],
  ])('%s is refused in plain words', (_name, value, words) => {
    expect(() => assertBackupEnvelope(value as never, 3)).toThrow(
      new CompanyBackupValidationError(words),
    );
  });
});
