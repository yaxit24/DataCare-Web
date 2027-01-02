import { describe, expect, it } from 'vitest';
import {
  COMPANY_BACKUP_MAX_BYTES,
  RESTORE_REQUEST_ENVELOPE_BYTES,
  companyBackupMaxBytes,
  restoreRequestLimit,
} from '../src/modules/ops/backupLimits.js';

/** B12 review: one limit for the file Backup Data hands out and the file Restore accepts. */
describe('company backup size limit', () => {
  it('is 256 MiB unless configured, and a restore request has room for what surrounds the archive', () => {
    expect(companyBackupMaxBytes({})).toBe(256 * 1024 * 1024);
    expect(COMPANY_BACKUP_MAX_BYTES).toBe(256 * 1024 * 1024);
    // The company code, the password, the reason and the JSON around the archive travel with it.
    expect(restoreRequestLimit({})).toBe(COMPANY_BACKUP_MAX_BYTES + RESTORE_REQUEST_ENVELOPE_BYTES);
  });

  it('takes a configured whole number of bytes from 1 MiB to 1 GiB and refuses anything else', () => {
    expect(companyBackupMaxBytes({ DATACARE_COMPANY_BACKUP_MAX_BYTES: '5242880' })).toBe(5242880);
    expect(restoreRequestLimit({ DATACARE_COMPANY_BACKUP_MAX_BYTES: '5242880' })).toBe(
      5242880 + RESTORE_REQUEST_ENVELOPE_BYTES,
    );
    for (const bad of ['0', '1024', 'abc', '1.5', '-1', '2147483648'])
      expect(() => companyBackupMaxBytes({ DATACARE_COMPANY_BACKUP_MAX_BYTES: bad }), bad).toThrow(
        /DATACARE_COMPANY_BACKUP_MAX_BYTES/,
      );
  });
});
