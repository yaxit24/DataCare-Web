import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Data Backup at 1 GB (B3-01 to B3-04, B3-07): the file goes over the disk, and a line that drops is waited for. */
const SESSION = {
  sessionId: '11111111-1111-4111-8111-111111111111',
  contextEpoch: '7',
  coCode: '01',
  lcCode: '01',
  coYear: '2024-2025',
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

/** The browser's own storage: a file is there once it was closed. */
function fakeFolder(names: string[] = []) {
  const files = new Map<string, Blob>(names.map((name) => [name, new Blob(['old'])]));
  const state = { files, aborted: 0 };
  const place = {
    async *keys() {
      yield* [...files.keys()];
    },
    removeEntry: async (name: string) => void files.delete(name),
    getFileHandle: async (name: string) => {
      const parts: BlobPart[] = [];
      files.set(name, new Blob());
      return {
        createWritable: async () => ({
          write: async (part: BlobPart) => void parts.push(part),
          close: async () => void files.set(name, new File(parts, name)),
          abort: async () => void (state.aborted += 1),
        }),
        getFile: async () => files.get(name),
      };
    },
  };
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => place } });
  return state;
}
const stream = (parts: string[], end: 'close' | 'break' | 'silent') => {
  let next = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (next < parts.length) return controller.enqueue(new TextEncoder().encode(parts[next++]));
        if (end === 'close') controller.close();
        if (end === 'break') controller.error(new TypeError('network error'));
        return end === 'silent' ? new Promise(() => undefined) : undefined;
      },
    }),
  );
};

describe('Data Backup transfer', () => {
  let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
  beforeEach(async () => {
    vi.resetModules();
    fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetcher);
    (await import('../lib/api')).pinPageContext(SESSION);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('writes what arrives to the disk, tells how much, and hands over the file from there', async () => {
    const disk = fakeFolder();
    const { dropCopy, receive } = await import('../lib/backupDownload');
    const seen: number[] = [];
    const file = await receive(stream(['abc', 'defg'], 'close'), (bytes) => seen.push(bytes));
    expect(seen).toEqual([3, 7]);
    expect(await file.text()).toBe('abcdefg');
    expect([...disk.files.values()]).toEqual([file]);
    await dropCopy(file);
    expect(disk.files.size).toBe(0);
  });

  it.each(['break', 'silent'] as const)(
    'leaves nothing behind when the line ends with a %s',
    async (end) => {
      const disk = fakeFolder();
      const { receive } = await import('../lib/backupDownload');
      await expect(receive(stream(['abc'], end), () => undefined, 30)).rejects.toThrow();
      expect([disk.files.size, disk.aborted]).toEqual([0, 1]);
    },
  );

  it('keeps the file in memory where the browser has no storage of its own', async () => {
    vi.stubGlobal('navigator', {});
    const { receive } = await import('../lib/backupDownload');
    expect(await (await receive(stream(['abc'], 'close'), () => undefined)).text()).toBe('abc');
  });

  it('removes the copies of an earlier visit, no other file and none that is still being saved', async () => {
    const recent = `datacare-backup-${Date.now()}`;
    const disk = fakeFolder(['datacare-backup-1000', recent, 'something-else']);
    await (await import('../lib/backupDownload')).removeOldCopies();
    expect([...disk.files.keys()]).toEqual([recent, 'something-else']);
  });

  it('asks again which backup was made last when the question got no answer, and not after a refusal', async () => {
    const { lastBackup } = await import('../lib/backupDownload');
    fetcher
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json({ last: { checksum: 'c1' } }));
    expect(await lastBackup(1)).toBe('c1');
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockResolvedValueOnce(json({ error: 'forbidden' }, 403));
    // The refusal keeps its code; its text is the desktop's (plainErrors.ts, Z10).
    await expect(lastBackup(1)).rejects.toMatchObject({
      message: 'You Have No Rights.....',
      body: { error: 'forbidden' },
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  const file = () => new File(['12345678'], 'b.json.gz');
  const answerStart = () => fetcher.mockResolvedValueOnce(json({ uploadId: 'u1', partBytes: 8 }));

  it('sends a part again while the line is down for 20 seconds', async () => {
    vi.useFakeTimers();
    const { uploadBackupFile } = await import('../lib/backupUpload');
    const back = Date.now() + 20_000;
    fetcher.mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') return json({ uploadId: 'u1', partBytes: 8 });
      if (Date.now() < back) throw new TypeError('Failed to fetch');
      return json({});
    });
    const sent = uploadBackupFile(file(), () => undefined, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await sent).toBe('u1');
  });

  it('says in plain words that the file was not sent when the line stays down', async () => {
    vi.useFakeTimers();
    const { uploadBackupFile } = await import('../lib/backupUpload');
    answerStart().mockRejectedValue(new TypeError('Failed to fetch'));
    const sent = uploadBackupFile(file(), () => undefined, new AbortController().signal);
    const refused = expect(sent).rejects.toThrow(/^The file could not be sent completely\./);
    await vi.advanceTimersByTimeAsync(120_000);
    await refused;
  });

  it('deletes the file on the server when the page is closed, once', async () => {
    const { uploadBackupFile, cancelUploadsOnLeave } = await import('../lib/backupUpload');
    answerStart().mockImplementation(async () => json({}));
    await uploadBackupFile(file(), () => undefined, new AbortController().signal);
    fetcher.mockClear();
    cancelUploadsOnLeave();
    cancelUploadsOnLeave();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]).toMatchObject([
      '/api/backup/restore/uploads/u1',
      { method: 'DELETE', keepalive: true },
    ]);
  });
});
