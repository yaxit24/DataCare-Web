import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RUNNING,
  RestoreUploads,
  removeLeftUploads,
  type UploadOwner,
} from '../src/modules/ops/backupUploads.js';
import { UploadPart, registerBackupRestoreRoutes } from '../src/routes/backupRestore.js';

const owner: UploadOwner = { tenantId: 't', coCode: '01', sessionId: 's1', operator: 'admin' };
const other: UploadOwner = { ...owner, sessionId: 's2' };

/** B275: the backup files being sent for a restore, and when they are deleted. */
describe('restore uploads', () => {
  let root = '';
  let uploads: RestoreUploads;
  let now = 1_000;
  let free = Number.MAX_SAFE_INTEGER;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'dc-b275-uploads-'));
    now = 1_000;
    free = Number.MAX_SAFE_INTEGER;
    uploads = new RestoreUploads({
      root,
      idleMs: 60_000,
      now: () => now,
      freeBytes: async () => free,
    });
  });
  afterEach(async () => {
    await uploads.close();
    await rm(root, { recursive: true, force: true });
  });
  const files = async (): Promise<string[]> => {
    const [folder] = await readdir(root);
    return folder ? readdir(join(root, folder)) : [];
  };
  const whole = async (who = owner): Promise<string> => {
    const { uploadId } = await uploads.begin(who, 6);
    await uploads.write(who, uploadId, 0, Buffer.from('abc'));
    await uploads.write(who, uploadId, 3, Buffer.from('def'));
    return uploadId;
  };

  it('puts the parts together and gives the work the whole file', async () => {
    const id = await whole();
    uploads.start(owner, id, 'preview', (path) => readFile(path, 'utf8'));
    expect(await uploads.outcome(owner, id, 'preview', 5_000)).toBe('abcdef');
    // A restore that never reached the server is not answered with the result of the check.
    await expect(uploads.outcome(owner, id, 'restore', 5_000)).rejects.toMatchObject({
      code: 'not-started',
    });
    expect(await files()).toEqual([id]);
  });

  it('deletes the file when it was restored, cancelled or replaced, but not when the restore was refused', async () => {
    const id = await whole();
    uploads.start(owner, id, 'restore', async () => Promise.reject(new Error('wrong password')));
    await expect(uploads.outcome(owner, id, 'restore', 5_000)).rejects.toThrow('wrong password');
    expect(await files()).toEqual([id]);
    uploads.start(owner, id, 'restore', async () => 'restored');
    expect(await uploads.outcome(owner, id, 'restore', 5_000)).toBe('restored');
    expect(await files()).toEqual([]);
    // How it ended can still be asked, by a screen whose first answer was lost.
    expect(await uploads.outcome(owner, id, 'restore', 5_000)).toBe('restored');

    await uploads.cancel(owner, await whole());
    expect(await files()).toEqual([]);
    const first = await whole();
    const second = await whole();
    const others = await whole(other);
    expect((await files()).sort()).toEqual([second, others].sort());
    await expect(uploads.cancel(owner, first)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('deletes what nobody touched for the idle time, never a file in work, and everything at the end', async () => {
    const idle = await whole(other);
    const working = await whole();
    let end!: () => void;
    uploads.start(owner, working, 'restore', () => new Promise<void>((resolve) => (end = resolve)));
    now += 59_999;
    await uploads.removeIdle();
    expect((await files()).sort()).toEqual([idle, working].sort());
    now += 1;
    await uploads.removeIdle();
    expect(await files()).toEqual([working]);
    await expect(uploads.cancel(owner, working)).rejects.toMatchObject({ code: 'upload-busy' });
    expect(() => uploads.start(owner, working, 'restore', async () => 1)).toThrow(
      /still being worked on/,
    );
    expect(await uploads.outcome(owner, working, 'restore', 5)).toBe(RUNNING);
    end();
    await uploads.outcome(owner, working, 'restore', 5_000);
    await uploads.close();
    expect(await readdir(root)).toEqual([]);
  });

  it('says so when the disk has no room, counting what other uploads still need', async () => {
    const reserve = 256 * 1024 * 1024;
    free = reserve + 100;
    await uploads.begin(other, 60);
    await expect(uploads.begin(owner, 41)).rejects.toMatchObject({
      code: 'no-disk-space',
      statusCode: 507,
      message: expect.stringMatching(/free disk space/),
    });
    await expect(uploads.begin(owner, 40)).resolves.toMatchObject({ uploadId: expect.any(String) });
  });

  it('at start deletes what an API that no longer runs left behind, and nothing else', async () => {
    const gone = spawnSync(process.execPath, ['-e', '']).pid;
    await uploads.begin(owner, 1);
    const [mine] = await readdir(root);
    const kept = [mine!, `datacare-restore-${process.ppid}-live`, 'something-else'];
    for (const name of [
      `datacare-restore-${gone}-dead`,
      `datacare-restore-${process.pid}-before-a-restart`,
      ...kept.slice(1),
    ])
      await mkdir(join(root, name));
    expect(await removeLeftUploads(root)).toBe(2);
    expect((await readdir(root)).sort()).toEqual([...kept].sort());
  });

  it('shows the hooks that search a body for fields nothing to walk through, not one entry per byte', () => {
    const part = new UploadPart(Buffer.from('abc'));
    expect(Object.entries(part)).toEqual([]);
    expect(part.bytes.toString()).toBe('abc');
  });

  it('answers 202 while the check goes on, and its result when it is asked for later', async () => {
    const app = Fastify();
    let end!: (value: unknown) => void;
    vi.spyOn(uploads, 'start').mockImplementationOnce((who, id, step) => {
      vi.mocked(uploads.start).mockRestore();
      uploads.start(who, id, step, () => new Promise((resolve) => (end = resolve)));
    });
    registerBackupRestoreRoutes(app, {
      prisma: {},
      auth: { preHandler: async () => undefined },
      requireAuth: async (req) => void ((req as any).principal = { isAdmin: true }),
      guard: () => true,
      sess: () => ({ ...owner, sid: owner.sessionId, sub: owner.operator, loginCoCode: '01' }),
      uploads,
      answerWithinMs: 20,
    });
    const id = await whole();
    const first = await app.inject({
      method: 'POST',
      url: '/backup/restore/preview',
      payload: { uploadId: id },
    });
    expect([first.statusCode, first.json()]).toEqual([202, { running: true }]);
    const ask = () =>
      app.inject({ method: 'GET', url: `/backup/restore/uploads/${id}?step=preview` });
    expect((await ask()).statusCode).toBe(202);
    end({ archive: 'checked' });
    const last = await ask();
    expect([last.statusCode, last.json()]).toEqual([200, { archive: 'checked' }]);
    await app.close();
  });
});
