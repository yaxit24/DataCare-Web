import { describe, expect, it } from 'vitest';
import {
  COMPANY_BACKUP_MAX_BYTES,
  RESTORE_PART_BYTES,
  companyBackupMaxBytes,
} from '../src/modules/ops/backupLimits.js';

/** B275: a new file has no limit; an old (version 2) one is read in memory and keeps the limit it was made under. */
describe('company backup size limits', () => {
  it('is 256 MiB for a version 2 file unless configured, and a file is sent in parts of 4 to 8 MiB', () => {
    expect(companyBackupMaxBytes({})).toBe(256 * 1024 * 1024);
    expect(COMPANY_BACKUP_MAX_BYTES).toBe(256 * 1024 * 1024);
    expect(RESTORE_PART_BYTES).toBeGreaterThanOrEqual(4 * 1024 * 1024);
    expect(RESTORE_PART_BYTES).toBeLessThanOrEqual(8 * 1024 * 1024);
  });

  it('takes a configured whole number of bytes from 1 MiB to 1 GiB and refuses anything else', () => {
    expect(companyBackupMaxBytes({ DATACARE_COMPANY_BACKUP_MAX_BYTES: '5242880' })).toBe(5242880);
    for (const bad of ['0', '1024', 'abc', '1.5', '-1', '2147483648'])
      expect(() => companyBackupMaxBytes({ DATACARE_COMPANY_BACKUP_MAX_BYTES: bad }), bad).toThrow(
        /DATACARE_COMPANY_BACKUP_MAX_BYTES/,
      );
  });
});
