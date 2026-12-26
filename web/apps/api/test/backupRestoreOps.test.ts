import { describe, expect, it, vi } from 'vitest';
import {
  BackupRestoreError,
  applyBackupRestore,
  assertRestoreReady,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../src/modules/ops/backupRestoreOps.js';
import type { Readiness } from '../src/modules/ops/health.js';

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
