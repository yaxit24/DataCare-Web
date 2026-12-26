'use client';

import { ApiError, get, getDownload, type BinaryDownload } from './api';

/**
 * Company → Data Backup, the Backup button: a backup with thousands of photos is larger than the memory a shop's PC can
 * spare. What arrives is written to the browser's own storage on the disk, and handed to the Save dialog from there once
 * it is known to be complete. A browser without that storage (or a page opened without https) keeps it in memory.
 */
const PREFIX = 'datacare-backup-';
/** A connection that is open but brings nothing for this long has ended without telling. */
const SILENCE_MS = 120_000;
/** The browser copies the file to the chosen folder in this time; after that our own copy goes. */
const KEEP_MS = 5 * 60_000;
const ASK_AGAIN = 30;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Folder = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
const folder = async (): Promise<Folder | null> =>
  (await navigator.storage?.getDirectory?.().catch(() => null)) as Folder | null;

/** Copies an earlier visit left behind (the page was closed before it removed them). */
export async function removeOldCopies(olderThanMs = KEEP_MS): Promise<void> {
  try {
    const place = await folder();
    if (!place) return;
    const names: string[] = [];
    for await (const name of place.keys()) if (name.startsWith(PREFIX)) names.push(name);
    for (const name of names)
      if (Date.now() - Number(name.slice(PREFIX.length)) >= olderThanMs)
        await place.removeEntry(name).catch(() => undefined);
  } catch {
    // The next visit tries again.
  }
}

/** The server broke off: what arrived is no backup, so its copy goes at once. */
export async function dropCopy(file: Blob): Promise<void> {
  const name = file instanceof File ? file.name : '';
  if (name.startsWith(PREFIX)) await (await folder())?.removeEntry(name).catch(() => undefined);
}

interface Sink {
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(type: string): Promise<Blob>;
  drop(): Promise<void>;
}

function memorySink(): Sink {
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  return {
    write: async (chunk) => void chunks.push(chunk),
    finish: async (type) => new Blob(chunks, { type }),
    drop: async () => void (chunks = []),
  };
}

async function diskSink(): Promise<Sink | null> {
  const place = await folder();
  if (!place) return null;
  const name = `${PREFIX}${Date.now()}`;
  try {
    const handle = await place.getFileHandle(name, { create: true });
    const file = await handle.createWritable();
    const remove = () => place.removeEntry(name).catch(() => undefined);
    return {
      write: (chunk) => file.write(chunk),
      finish: async () => {
        await file.close();
        setTimeout(() => void remove(), KEEP_MS);
        return handle.getFile();
      },
      drop: async () => {
        await file.abort().catch(() => undefined);
        await remove();
      },
    };
  } catch {
    await place.removeEntry(name).catch(() => undefined);
    return null;
  }
}

/** One read, or an error when nothing arrives for `silenceMs`. */
async function readWithin<T>(read: Promise<T>, silenceMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silence = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('the download went silent')), silenceMs);
  });
  try {
    return await Promise.race([read, silence]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the answer to its end; `onBytes` gets how much has arrived. Nothing stays behind when it breaks off. */
export async function receive(
  response: Response,
  onBytes: (bytes: number) => void,
  silenceMs = SILENCE_MS,
): Promise<Blob> {
  if (!response.body) return response.blob();
  const reader = response.body.getReader();
  const sink = (await diskSink()) ?? memorySink();
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await readWithin(reader.read(), silenceMs);
      if (done) return await sink.finish(response.headers.get('content-type') ?? '');
      await sink.write(value as Uint8Array<ArrayBuffer>);
      bytes += value.byteLength;
      onBytes(bytes);
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    await sink.drop();
    throw error;
  }
}

export const downloadBackup = (onBytes: (bytes: number) => void): Promise<BinaryDownload> =>
  getDownload('/backup', (response) => receive(response, onBytes));

/**
 * The checksum of the newest backup file of the company the server has handed out. Asked again while the line is down: a
 * whole file that has arrived is not thrown away because this short question got no answer.
 */
export async function lastBackup(waitMs = 2_000): Promise<string | null> {
  for (let lost = 0; ;) {
    try {
      return (
        (await get<{ last: { checksum: string } | null }>('/backup/last')).last?.checksum ?? null
      );
    } catch (error) {
      const noAnswer = error instanceof ApiError && error.body?.error === 'no-answer';
      if (!noAnswer || ++lost > ASK_AGAIN) throw error;
    }
    await pause(waitMs);
  }
}
