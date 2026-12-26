/**
 * Sizes of Data Backup and Restore Data (B275). The desktop's Backup and Restore have no ceiling of their own
 * (`UT_BKP.cs:1198-1273`), and neither has the web's file (version 3, backupArchiveFormat.ts): it is written and read as a
 * stream, so only free disk space limits it.
 *
 * A version 2 file, made before, is one JSON document that has to be held in memory to be read. It keeps the limit it was
 * made under: 256 MiB, or `DATACARE_COMPANY_BACKUP_MAX_BYTES` (1 MiB to 1 GiB, read when the API starts).
 */
export const COMPANY_BACKUP_MAX_BYTES = 256 * 1024 * 1024;

/** The parts a backup file is sent in: the web server in front of the API holds a request in memory. */
export const RESTORE_PART_BYTES = 8 * 1024 * 1024;

const MINIMUM_BYTES = 1024 * 1024;
const MAXIMUM_BYTES = 1024 * 1024 * 1024;
const VARIABLE = 'DATACARE_COMPANY_BACKUP_MAX_BYTES';

type Environment = Record<string, string | undefined>;

export function companyBackupMaxBytes(env: Environment = process.env): number {
  const raw = env[VARIABLE]?.trim();
  if (!raw) return COMPANY_BACKUP_MAX_BYTES;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < MINIMUM_BYTES || value > MAXIMUM_BYTES)
    throw new Error(
      `${VARIABLE} must be a whole number of bytes from ${MINIMUM_BYTES} to ${MAXIMUM_BYTES}`,
    );
  return value;
}

/** An old (version 2) file that is too large to be read in memory. */
export class BackupTooLargeError extends Error {
  readonly code = 'backup-too-large';
  readonly statusCode = 413;
  constructor(readonly limitBytes: number) {
    super(
      `This backup file was made by an older version and is larger than ${Math.floor(limitBytes / (1024 * 1024))} MB, the most of that kind that can be restored here. Nothing was changed. Ask your administrator to restore a full backup of the system.`,
    );
    this.name = 'BackupTooLargeError';
  }
}
