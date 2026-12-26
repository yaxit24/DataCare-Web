import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, open, readdir, rm, stat, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RESTORE_PART_BYTES } from './backupLimits.js';
import { BackupRestoreError } from './backupRestoreError.js';

/**
 * The backup files being restored (B275). The browser sends a file once, in parts, into a private temporary file of the
 * API; Check File and Restore then read it from there as a stream. A file belongs to the session, user and company it was
 * started from, and nobody else can add to it, read it or restore it.
 *
 * Nothing is kept: the file is deleted when it was restored, when the operator cancels or sends another, when nothing has
 * happened to it for an hour, when the API stops, and, after a crash, when the API starts again. It lies in the system's
 * temporary folder (`TMPDIR`), in a folder and a file only the API's own user can open.
 */
export interface UploadOwner {
  tenantId: string;
  coCode: string;
  sessionId: string;
  operator: string;
}

/** What is done with a complete file: its check, or its restore. */
export type UploadStep = 'preview' | 'restore';

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

interface Upload {
  id: string;
  owner: string;
  path: string;
  size: number;
  received: number;
  /** The last part taken, to recognise it when it comes again because its answer was lost. */
  last: { offset: number; length: number; digest: string } | null;
  touched: number;
  writing: boolean;
  running: boolean;
  /** The work started last, and how it ends. */
  step: UploadStep | null;
  outcome: Promise<Outcome<unknown>> | null;
  deleted: boolean;
}

export const RUNNING = Symbol('the work on the backup file has not ended yet');

const IDLE_MS = 60 * 60 * 1000;
const SWEEP_MS = 5 * 60 * 1000;
/** Left free on the disk, so that a backup file never fills it for everything else. */
const DISK_RESERVE_BYTES = 256 * 1024 * 1024;
const FOLDER = /^datacare-restore-(\d+)-/;
/** The folders this process made: more than one when an app is built more than once (tests). */
const ownFolders = new Set<string>();

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM';
  }
};

/** Deletes the folders an API that no longer runs left behind; returns how many. */
export async function removeLeftUploads(root = tmpdir()): Promise<number> {
  let removed = 0;
  for (const name of await readdir(root).catch(() => [] as string[])) {
    const pid = Number(FOLDER.exec(name)?.[1] ?? 0);
    const folder = join(root, name);
    // In a container the API has the same process number after every start, so its own number proves nothing.
    if (!pid || ownFolders.has(folder) || (pid !== process.pid && alive(pid))) continue;
    await rm(folder, { recursive: true, force: true }).then(
      () => (removed += 1),
      () => undefined, // another user's folder
    );
  }
  return removed;
}

const noSpace = () =>
  new BackupRestoreError(
    'no-disk-space',
    'There is not enough free disk space on the server for this backup file. Nothing was changed. Free some space and try again.',
    507,
  );
const notFound = () =>
  new BackupRestoreError(
    'upload-not-found',
    'The backup file is no longer on the server. Press Check File again. Nothing was changed.',
    404,
  );
const busy = () =>
  new BackupRestoreError(
    'upload-busy',
    'The backup file is still being worked on. Wait until that has finished.',
    409,
  );
const wrongPart = () =>
  new BackupRestoreError(
    'upload-part',
    'A part of the backup file is missing or came twice. Press Check File again. Nothing was changed.',
    409,
  );

export interface UploadOptions {
  root?: string;
  idleMs?: number;
  now?: () => number;
  /** Free bytes on the disk that holds `folder`. */
  freeBytes?: (folder: string) => Promise<number>;
}

const freeBytesOf = async (folder: string): Promise<number> => {
  const disk = await statfs(folder);
  return disk.bavail * disk.bsize;
};

export class RestoreUploads {
  private readonly uploads = new Map<string, Upload>();
  private readonly root: string;
  private readonly idleMs: number;
  private readonly now: () => number;
  private readonly freeBytes: (folder: string) => Promise<number>;
  private folder: Promise<string> | null = null;
  private readonly timer: NodeJS.Timeout;

  constructor(options: UploadOptions = {}) {
    this.root = options.root ?? tmpdir();
    this.idleMs = options.idleMs ?? IDLE_MS;
    this.now = options.now ?? Date.now;
    this.freeBytes = options.freeBytes ?? freeBytesOf;
    this.timer = setInterval(() => void this.removeIdle(), Math.min(SWEEP_MS, this.idleMs));
    this.timer.unref();
  }

  private ownerKey(owner: UploadOwner): string {
    return JSON.stringify([owner.tenantId, owner.coCode, owner.sessionId, owner.operator]);
  }

  private find(owner: UploadOwner, id: string): Upload {
    const upload = this.uploads.get(id);
    if (!upload || upload.owner !== this.ownerKey(owner)) throw notFound();
    upload.touched = this.now();
    return upload;
  }

  private async ownFolder(): Promise<string> {
    // mkdtemp makes it readable by this user only (0700).
    this.folder ??= mkdtemp(join(this.root, `datacare-restore-${process.pid}-`)).then((made) => {
      ownFolders.add(made);
      return made;
    });
    return this.folder;
  }

  /** Starts a file of `size` bytes; the session's earlier one is deleted. */
  async begin(owner: UploadOwner, size: number): Promise<{ uploadId: string; partBytes: number }> {
    const key = this.ownerKey(owner);
    const mine = [...this.uploads.values()].filter((upload) => upload.owner === key);
    if (mine.some((upload) => upload.running)) throw busy();
    for (const upload of mine) await this.remove(upload);
    const folder = await this.ownFolder();
    const promised = [...this.uploads.values()].reduce(
      (sum, upload) => sum + (upload.deleted ? 0 : upload.size - upload.received),
      0,
    );
    if ((await this.freeBytes(folder)) - promised < size + DISK_RESERVE_BYTES) throw noSpace();
    const id = randomUUID();
    const path = join(folder, id);
    await (await open(path, 'wx', 0o600)).close();
    this.uploads.set(id, {
      id,
      owner: key,
      path,
      size,
      received: 0,
      last: null,
      touched: this.now(),
      writing: false,
      running: false,
      step: null,
      outcome: null,
      deleted: false,
    });
    return { uploadId: id, partBytes: RESTORE_PART_BYTES };
  }

  /**
   * Takes the part that starts at `offset`. Parts come in order. The last one may come again, unchanged, because its answer
   * was lost: it is answered as before and written once.
   */
  async write(
    owner: UploadOwner,
    id: string,
    offset: number,
    part: Buffer,
  ): Promise<{ received: number }> {
    const upload = this.find(owner, id);
    if (upload.deleted) throw notFound();
    if (upload.writing || upload.running) throw busy();
    if (!part.length) throw wrongPart();
    const digest = createHash('sha256').update(part).digest('hex');
    if (
      upload.last?.offset === offset &&
      upload.last.length === part.length &&
      upload.last.digest === digest
    )
      return { received: upload.received };
    if (offset !== upload.received || offset + part.length > upload.size) throw wrongPart();
    upload.writing = true;
    try {
      const file = await open(upload.path, 'r+');
      try {
        for (let done = 0; done < part.length;)
          done += (await file.write(part, done, part.length - done, offset + done)).bytesWritten;
      } finally {
        await file.close();
      }
      upload.received += part.length;
      upload.last = { offset, length: part.length, digest };
      return { received: upload.received };
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOSPC') throw noSpace();
      throw error;
    } finally {
      upload.writing = false;
    }
  }

  /** The path of a file whose every byte has arrived. */
  private async complete(upload: Upload): Promise<string> {
    if (upload.deleted) throw notFound();
    const onDisk = await stat(upload.path).catch(() => null);
    if (!onDisk) throw notFound();
    if (upload.writing || upload.received !== upload.size || onDisk.size !== upload.size)
      throw new BackupRestoreError(
        'upload-incomplete',
        'The backup file has not arrived completely. Press Check File again. Nothing was changed.',
        409,
      );
    return upload.path;
  }

  /**
   * Starts work on a complete file. It goes on when the request that started it ends: `outcome` tells how it ended, for as
   * long as the upload is remembered. A restore that succeeded deletes the file.
   */
  start<T>(
    owner: UploadOwner,
    id: string,
    step: UploadStep,
    work: (path: string) => Promise<T>,
  ): void {
    const upload = this.find(owner, id);
    if (upload.running || upload.writing) throw busy();
    upload.running = true;
    upload.step = step;
    upload.outcome = (async (): Promise<Outcome<unknown>> => {
      try {
        const value = await work(await this.complete(upload));
        if (step === 'restore') await this.deleteFile(upload);
        return { ok: true, value };
      } catch (error) {
        return { ok: false, error };
      } finally {
        upload.running = false;
        upload.touched = this.now();
      }
    })();
  }

  /**
   * The result of `step`, or RUNNING when it has not ended within `waitMs`. When another step, or none, was started last,
   * the request that should have started it never arrived: the answer of a check is never given for a restore.
   */
  async outcome(
    owner: UploadOwner,
    id: string,
    step: UploadStep,
    waitMs: number,
  ): Promise<unknown> {
    const upload = this.find(owner, id);
    if (!upload.outcome || upload.step !== step)
      throw new BackupRestoreError(
        'not-started',
        'The server did not get this request. Nothing was changed. Try again.',
        409,
      );
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<typeof RUNNING>((resolve) => {
      timer = setTimeout(() => resolve(RUNNING), waitMs);
    });
    const ended = await Promise.race([upload.outcome, waited]).finally(() => clearTimeout(timer));
    if (ended === RUNNING) return RUNNING;
    if (ended.ok) return ended.value;
    throw ended.error;
  }

  async cancel(owner: UploadOwner, id: string): Promise<void> {
    const upload = this.find(owner, id);
    if (upload.running || upload.writing) throw busy();
    await this.remove(upload);
  }

  private async deleteFile(upload: Upload): Promise<void> {
    upload.deleted = true;
    await rm(upload.path, { force: true });
  }

  private async remove(upload: Upload): Promise<void> {
    this.uploads.delete(upload.id);
    await this.deleteFile(upload);
  }

  /** Deletes what nobody has touched for the idle time. */
  async removeIdle(): Promise<void> {
    for (const upload of [...this.uploads.values()])
      if (!upload.running && !upload.writing && this.now() - upload.touched >= this.idleMs)
        await this.remove(upload).catch(() => undefined);
  }

  /** The API stops: every file goes, the unfinished ones too. */
  async close(): Promise<void> {
    clearInterval(this.timer);
    this.uploads.clear();
    if (!this.folder) return;
    const folder = await this.folder;
    await rm(folder, { recursive: true, force: true });
    ownFolders.delete(folder);
  }
}
