'use client';

import { ApiError, assertPageContextTicket, capturePageContextTicket, del, get, post } from './api';
import { pageContextHeaders } from './pageContext';

/**
 * Company → Data Backup, Restore Data: sends the chosen file to the server once, in parts (B275), and asks for the end of
 * the check or the restore when that takes longer than one request should. The file is never read into memory as a whole.
 */
const UPLOADS = '/backup/restore/uploads';
/** A part is sent again for about 40 seconds while the line is down. */
const TRIES = 14;
const LINE_DOWN =
  'The file could not be sent completely. Nothing was changed. Check the connection and press Check File again.';
const POLL_MS = 2_000;
/** How often in a row the end of a step is asked for without an answer. */
const ASK_AGAIN = 30;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The files this page has on the server. */
const onServer = new Set<string>();

/** The start of the file, unpacked when it is packed: enough to tell a backup from any other file. */
async function beginning(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const packed = head[0] === 0x1f && head[1] === 0x8b;
  if (!packed) return file.slice(0, 512).text();
  if (typeof DecompressionStream === 'undefined') return '{"kind":"datacare.company-backup"';
  const reader = file
    .slice(0, 64 * 1024)
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  try {
    const { value } = await reader.read();
    return new TextDecoder().decode(value?.slice(0, 512));
  } catch {
    return '';
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export async function looksLikeBackup(file: File): Promise<boolean> {
  return /^\s*\{\s*"kind"\s*:\s*"datacare\.company-backup"/.test(await beginning(file));
}

/** One part. The server knows a part that comes twice, so it is safe to send it again when its answer was lost. */
async function sendPart(path: string, part: Blob, signal: AbortSignal): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const ticket = capturePageContextTicket();
    let response: Response | null = null;
    try {
      response = await fetch('/api' + path, {
        method: 'PUT',
        credentials: 'include',
        headers: { ...pageContextHeaders(ticket), 'content-type': 'application/octet-stream' },
        body: part,
        signal,
      });
    } catch {
      signal.throwIfAborted();
      if (attempt >= TRIES) throw new Error(LINE_DOWN);
    }
    assertPageContextTicket(ticket);
    if (response?.ok) return;
    if (response) {
      const body = await response.json().catch(() => null);
      const again = response.status === 401 || response.status === 502 || response.status === 503;
      if (!again || attempt >= TRIES)
        throw new ApiError(body?.error || response.statusText, response.status, body);
      // A long upload outlives the sign-in token; this request renews it.
      if (response.status === 401) await get('/me');
    }
    await pause(Math.min(500 * attempt, 5_000));
    signal.throwIfAborted();
  }
}

/** Sends the whole file; `onProgress` gets the share that has arrived, 0 to 1. Answers the upload's id. */
export async function uploadBackupFile(
  file: File,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<string> {
  const { uploadId, partBytes } = await post<{ uploadId: string; partBytes: number }>(UPLOADS, {
    size: file.size,
  });
  onServer.add(uploadId);
  try {
    for (let offset = 0; offset < file.size; offset += partBytes) {
      signal.throwIfAborted();
      const path = `${UPLOADS}/${uploadId}?offset=${offset}`;
      await sendPart(path, file.slice(offset, offset + partBytes), signal);
      onProgress(Math.min(1, (offset + partBytes) / file.size));
    }
  } catch (error) {
    cancelUpload(uploadId);
    throw error;
  }
  return uploadId;
}

/** The server deletes the file; when this does not reach it, it deletes it by itself after an hour. */
export function cancelUpload(uploadId: string): void {
  onServer.delete(uploadId);
  void del(`${UPLOADS}/${uploadId}`).catch(() => undefined);
}

/** The browser or its tab is closed: these requests outlive the page. A restore that has begun goes on. */
export function cancelUploadsOnLeave(): void {
  if (!onServer.size) return;
  let headers: HeadersInit;
  try {
    headers = pageContextHeaders(capturePageContextTicket());
  } catch {
    return; // another company was opened in this browser: the server deletes the file after an hour
  }
  for (const uploadId of onServer)
    void fetch(`/api${UPLOADS}/${uploadId}`, {
      method: 'DELETE',
      credentials: 'include',
      keepalive: true,
      headers,
    }).catch(() => undefined);
  onServer.clear();
}

/** For the panel's effect: watches for the page being closed. */
export function deleteOnLeave(): () => void {
  window.addEventListener('pagehide', cancelUploadsOnLeave);
  return () => window.removeEventListener('pagehide', cancelUploadsOnLeave);
}

export const uploadIsGone = (error: unknown): boolean =>
  error instanceof ApiError && error.body?.code === 'upload-not-found';

const noAnswer = (error: unknown): boolean =>
  error instanceof ApiError && error.body?.error === 'no-answer';

/**
 * Starts the check or the restore of an uploaded file and waits for its end, however long that takes. The server goes on
 * when the line drops, so a lost answer is asked for again instead of being shown as a failure.
 */
export async function runOnUpload<T extends object>(
  step: 'preview' | 'restore',
  start: (uploadId: string) => Promise<T | { running: true }>,
  uploadId: string,
): Promise<T> {
  let lost = 0;
  let ask = () => start(uploadId);
  for (;;) {
    try {
      const answer = await ask();
      if (!('running' in answer)) {
        if (step === 'restore') onServer.delete(uploadId); // deleted with the restore
        return answer;
      }
      lost = 0;
    } catch (error) {
      if (!noAnswer(error) || ++lost > ASK_AGAIN) throw error;
    }
    await pause(POLL_MS);
    ask = () => get<T | { running: true }>(`${UPLOADS}/${uploadId}?step=${step}`);
  }
}
