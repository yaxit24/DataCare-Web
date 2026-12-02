import type { CompanyBackupDocument } from './backupManifest.js';
import { buildBackupFilename } from './backupFilename.js';
import { BackupTooLargeError, companyBackupMaxBytes } from './backupLimits.js';

export interface BackupDownloadDependencies {
  now?(): Date;
  generate(): Promise<CompanyBackupDocument>;
  loadCompanyType(): Promise<string | undefined>;
  record(document: CompanyBackupDocument): Promise<void>;
  /** The largest file to hand out (default: the limit the restore accepts, backupLimits.ts). */
  maxBytes?: number;
}

/**
 * Capture the filename clock before generation, then preserve archive metadata and audit ordering.
 * This matches UT_BKP.cs:1216-1248 constructing the target path before starting the backup.
 *
 * The archive is serialized once, here, so that its size is known before anything is recorded or sent: a file larger
 * than the restore accepts is refused (`BackupTooLargeError`, 413) instead of handed out as a backup that cannot be
 * brought back. The route sends `serialized` as it is.
 */
export async function prepareBackupDownload(
  fiscalYear: string,
  dependencies: BackupDownloadDependencies,
): Promise<{ data: CompanyBackupDocument; serialized: string; filename: string }> {
  const filenameTime = dependencies.now?.() ?? new Date();
  const maxBytes = dependencies.maxBytes ?? companyBackupMaxBytes();
  const data = await dependencies.generate();
  let serialized: string;
  try {
    serialized = JSON.stringify(data);
  } catch (error) {
    // "Invalid string length": larger than the engine can hold as one string, so larger than any limit.
    if (error instanceof RangeError) throw new BackupTooLargeError(maxBytes);
    throw error;
  }
  if (Buffer.byteLength(serialized, 'utf8') > maxBytes) throw new BackupTooLargeError(maxBytes);
  const companyType = await dependencies.loadCompanyType();
  const filename = buildBackupFilename({ fiscalYear, companyType, now: filenameTime });
  await dependencies.record(data);
  return { data, serialized, filename };
}
