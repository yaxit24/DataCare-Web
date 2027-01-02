/**
 * The largest company backup file, for the download and the restore alike (B12 review).
 *
 * The desktop's Restore has no size ceiling of its own (`UT_BKP.cs:1253-1273`), but the web holds a whole archive in
 * memory, as text and as rows, while it is made and while it is checked. Both ends therefore read this one limit:
 * a file that Backup Data hands out is a file that Restore accepts, and a company too large for it is told so when the
 * file is asked for, not when the day comes to restore. Such a company is recovered by support from the physical
 * database backup (`pg_dump`, docs/handbook/web/data-backup.md).
 *
 * `DATACARE_COMPANY_BACKUP_MAX_BYTES` raises or lowers it for an installation (1 MiB to 1 GiB); it is read when the API
 * starts, so the two ends cannot disagree.
 */
export const COMPANY_BACKUP_MAX_BYTES = 256 * 1024 * 1024;
/** What a restore request carries besides the archive: the company code, the password, the reason and the JSON around them. */
export const RESTORE_REQUEST_ENVELOPE_BYTES = 64 * 1024;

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

/** The body limit of a restore request: the archive at the limit, and the envelope around it. */
export const restoreRequestLimit = (env: Environment = process.env): number =>
  companyBackupMaxBytes(env) + RESTORE_REQUEST_ENVELOPE_BYTES;

/** The company's backup would be larger than the restore accepts: nothing was handed out or recorded. */
export class BackupTooLargeError extends Error {
  readonly code = 'backup-too-large';
  readonly statusCode = 413;
  constructor(readonly limitBytes: number) {
    super(
      `This company's backup file would be larger than ${Math.floor(limitBytes / (1024 * 1024))} MB, the most that can be restored here, so no file was made. Ask your administrator for a full backup of the system.`,
    );
    this.name = 'BackupTooLargeError';
  }
}
