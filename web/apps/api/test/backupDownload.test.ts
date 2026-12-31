import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import type { BackupRunRecord } from '../src/modules/ops/backup.js';
import { startBackupDownload } from '../src/modules/ops/backupDownload.js';

const run: BackupRunRecord = {
  version: 3,
  generatedAt: '2026-11-02T18:00:00.001Z',
  tenant: 't',
  company: '01',
  totals: { schemaTables: 1, companyTables: 1, excludedTables: 0, rows: 1 },
  tables: { AC_MAST: { rowCount: 1, checksum: 'a'.repeat(64) } },
  checksum: 'b'.repeat(64),
};
const collect = async (stream: AsyncIterable<Buffer>): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};
const base = {
  loadCompanyType: async () => 'R' as string | undefined,
  record: async () => undefined,
};

describe('Data Backup download orchestration', () => {
  it('captures 17:59 before generation completes after 18:00 and keeps filename hour 17', async () => {
    const events: string[] = [];
    const download = await startBackupDownload('2024-2025', {
      now: () => {
        events.push('clock');
        return new Date(2026, 10, 2, 17, 59, 59, 999);
      },
      loadCompanyType: async () => {
        events.push('company-type');
        return 'R';
      },
      generate: async (write) => {
        events.push('generate');
        await write(Buffer.from('header\nrow\n'));
        return run;
      },
      record: async (recorded) => {
        events.push('record');
        expect(recorded).toBe(run);
      },
    });
    const text = gunzipSync(await collect(download.stream)).toString('utf8');
    expect(events).toEqual(['clock', 'company-type', 'generate', 'record']);
    expect(download.filename).toBe('HemaCloud24_R_021126_17.json.gz');
    expect(text.startsWith('header\nrow\n')).toBe(true);
    expect(JSON.parse(text.trimEnd().split('\n').at(-1)!)).toMatchObject({
      end: true,
      checksum: run.checksum,
    });
  });

  it('answers a failure before the first line as an error, not as a file', async () => {
    const record = vi.fn(async () => undefined);
    await expect(
      startBackupDownload('2024-2025', {
        ...base,
        record,
        generate: async () => {
          throw new Error('no snapshot');
        },
      }),
    ).rejects.toThrow('no snapshot');
    expect(record).not.toHaveBeenCalled();
  });

  it.each([
    ['the database fails part-way', { failAfter: true, recordFails: false }],
    ['the run cannot be recorded', { failAfter: false, recordFails: true }],
  ])(
    'ends the file without its last line when %s, so it is never taken for whole',
    async (_name, { failAfter, recordFails }) => {
      const record = vi.fn(async () => {
        if (recordFails) throw new Error('not recorded');
      });
      const { stream, finished } = await startBackupDownload('2024-2025', {
        ...base,
        record,
        generate: async (write) => {
          await write(randomBytes(300_000));
          await new Promise((resolve) => setTimeout(resolve, 20));
          if (failAfter) throw new Error('lost the database');
          return run;
        },
      });
      // The answer ends, it does not hang: the web server in front would not pass a broken one on to the browser.
      const file = await collect(stream);
      expect(file.length).toBeGreaterThan(0);
      expect(() => gunzipSync(file)).toThrow(/unexpected end of file/);
      expect(await finished).toMatchObject({
        message: failAfter ? 'lost the database' : 'not recorded',
      });
      expect(record).toHaveBeenCalledTimes(recordFails ? 1 : 0);
    },
  );

  it('waits for the receiver, holds little meanwhile, and stops when it goes away or takes nothing', async () => {
    for (const leave of [true, false]) {
      let written = 0;
      const record = vi.fn(async () => undefined);
      const { stream, finished } = await startBackupDownload('2024-2025', {
        ...base,
        record,
        stallMs: leave ? 60_000 : 200,
        generate: async (write) => {
          for (; written < 100; written++) await write(randomBytes(1024 * 1024));
          return run;
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(written).toBeLessThan(3);
      if (leave) stream.destroy();
      expect(await finished).toBeInstanceOf(Error);
      expect(written).toBeLessThan(3);
      expect(record).not.toHaveBeenCalled();
    }
  });
});
