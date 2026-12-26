import { PassThrough, type Readable } from 'node:stream';
import { constants, createGzip, type Gzip } from 'node:zlib';
import type { BackupRunRecord } from './backup.js';
import { ArchiveEncoder } from './backupArchiveFormat.js';
import { buildBackupFilename } from './backupFilename.js';

export interface BackupDownloadDependencies {
  now?(): Date;
  /** Writes the file up to its last line (`streamCompanyBackup`); `write` resolves when there is room for more. */
  generate(write: (bytes: Buffer) => Promise<void>): Promise<BackupRunRecord>;
  loadCompanyType(): Promise<string | undefined>;
  record(run: BackupRunRecord): Promise<void>;
  /** How long the receiver may take nothing before the download is given up. */
  stallMs?: number;
}

const STALL_MS = 5 * 60 * 1000;

/** Writes to the packer and waits for room; fails when the receiver is gone, or takes nothing for `stallMs`. */
const writer =
  (gzip: Gzip, stallMs: number) =>
  (bytes: Buffer): Promise<void> =>
    new Promise((resolve, reject) => {
      if (gzip.destroyed) return reject(new Error('the backup download was closed'));
      const done = (error?: Error) => {
        clearTimeout(timer);
        gzip.off('drain', onDrain).off('close', onClose).off('error', done);
        if (error) reject(error);
        else resolve();
      };
      const onDrain = () => done();
      const onClose = () => done(new Error('the backup download was closed'));
      const timer = setTimeout(
        () => gzip.destroy(new Error('the backup download stopped moving')),
        stallMs,
      );
      gzip.on('drain', onDrain).on('close', onClose).on('error', done);
      if (gzip.write(bytes)) done();
    });

/**
 * Makes the download of a company backup: resolves with its name and its bytes once the first line is there, so a failure
 * before that is an ordinary error answer. The name takes the clock from before the generation (UT_BKP.cs:1216-1248).
 *
 * The run is recorded when every row has been taken, and only then the last line follows. When the work fails before that,
 * the answer ends there: a file without its last line, which no restore accepts, and no recorded run, by which the screen
 * knows. It ends instead of breaking off, because the web server in front does not pass a broken answer on: the browser
 * would wait for ever. `finished` settles when the work has ended, with what it failed on.
 */
export async function startBackupDownload(
  fiscalYear: string,
  dependencies: BackupDownloadDependencies,
): Promise<{ filename: string; stream: Readable; finished: Promise<unknown> }> {
  const filenameTime = dependencies.now?.() ?? new Date();
  const companyType = await dependencies.loadCompanyType();
  const filename = buildBackupFilename({ fiscalYear, companyType, now: filenameTime });
  // Pictures are packed already; the fastest level takes the base64 around them off again.
  const gzip = createGzip({ level: constants.Z_BEST_SPEED, chunkSize: 64 * 1024 });
  const out = new PassThrough();
  gzip.pipe(out);
  out.on('close', () => gzip.destroy()); // the browser went away
  const write = writer(gzip, dependencies.stallMs ?? STALL_MS);
  let begun!: () => void;
  const started = new Promise<void>((resolve) => (begun = resolve));
  const finished = (async (): Promise<unknown> => {
    try {
      const run = await dependencies.generate((bytes) => {
        begun();
        return write(bytes);
      });
      await dependencies.record(run);
      gzip.end(ArchiveEncoder.foot(run));
      return undefined;
    } catch (error) {
      gzip.unpipe(out);
      gzip.destroy();
      out.end();
      return error ?? new Error('the backup failed');
    }
  })();
  gzip.on('error', () => undefined); // reported by `finished`; unheard it would end the process
  const early = await Promise.race([started, finished]);
  if (early) throw early;
  return { filename, stream: out, finished };
}
