import { APP_NAME } from '@datacare/core';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream';
import { createGunzip } from 'node:zlib';
import {
  ArchiveDecoder,
  archiveLines,
  incompleteArchive,
  parseArchiveHeader,
  type ArchiveRow,
  type ArchiveSeal,
} from './backupArchiveFormat.js';
import { BackupTooLargeError } from './backupLimits.js';
import {
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  orderedCompanyTables,
  type BackupEnvelope,
  type BackupTableManifest,
  type CompanyBackupDocument,
  type EncodedBackupRow,
} from './backupManifest.js';
import type { RestoreCompanyTarget } from './backupSql.js';

/**
 * An archive to restore, whichever version it is: its header, and its rows one at a time in the order they go in (parents
 * first). The v3 file is read as a stream each time `rows` is called; a v2 document is in memory already.
 */
export interface RestoreSource {
  envelope: BackupEnvelope;
  /** How the archive's table checksums were made: over sorted rows (v2), or over the rows in key order (v3). */
  tableChecksums: 'sorted' | 'key-order';
  /** Yields every row; the returned seal is known, and the whole archive proved, only when the last one was taken. */
  rows(): AsyncGenerator<ArchiveRow, ArchiveSeal, void>;
}

export const assertRestoreDocument = (value: unknown): CompanyBackupDocument => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CompanyBackupValidationError('company backup document must be an object');
  const document = value as CompanyBackupDocument;
  try {
    assertCompanyBackupIntegrity(document);
  } catch (error) {
    if (error instanceof CompanyBackupValidationError) throw error;
    throw new CompanyBackupValidationError(
      `malformed company backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return document;
};

const assertScope = (target: RestoreCompanyTarget, envelope: BackupEnvelope): void => {
  if (!target.tenantId || !target.companyCode)
    throw new CompanyBackupValidationError('authenticated tenant and company are required');
  if (envelope.source.tenantId !== target.tenantId)
    throw new CompanyBackupValidationError('backup tenant does not match the authenticated tenant');
  if (envelope.source.companyCode !== target.companyCode)
    throw new CompanyBackupValidationError(
      'backup company does not match the authenticated company',
    );
};

/** The schema-level reasons a company table cannot be restored by this version; the same refusals for the file check. */
const assertRestorableTables = (tables: readonly BackupTableManifest[]): void => {
  for (const table of tables) {
    if (
      table.columns.some(
        (column) =>
          column.sequence !== null &&
          (column.sequence.cycle ||
            !/^\d+$/.test(column.sequence.increment) ||
            BigInt(column.sequence.increment) <= 0n),
      )
    )
      throw new CompanyBackupValidationError(
        `${table.name} contains an unsupported cycling or non-positive owned sequence`,
      );
    if (table.triggers.length)
      throw new CompanyBackupValidationError(
        `${table.name} contains restore-side-effect triggers, which are not supported`,
      );
    if (table.columns.some((column) => column.generated))
      throw new CompanyBackupValidationError(
        `${table.name} contains generated columns, which this restore version cannot preserve`,
      );
  }
};

/** A v2 document, checked as a whole before anything is read from it. */
export function documentSource(target: RestoreCompanyTarget, value: unknown): RestoreSource {
  const document = assertRestoreDocument(value);
  assertScope(target, document);
  const tables = orderedCompanyTables(document.manifest);
  assertRestorableTables(tables);
  return {
    envelope: document,
    tableChecksums: 'sorted',
    async *rows() {
      for (const table of tables)
        for (const row of document.tables[table.name]!.rows) yield { table, row };
      return { totals: document.totals, tables: document.tables, checksum: document.checksum };
    },
  };
}

const SNIFF_BYTES = 512;
const notABackup = () =>
  new CompanyBackupValidationError(
    `This file is not a ${APP_NAME} company backup: it could not be read. Nothing was changed.`,
  );

/** The unpacked bytes of a v3 file. A browser may have unpacked the download already (Safari does), so gzip is optional. */
async function* unpacked(path: string, gzip: boolean): AsyncGenerator<Buffer> {
  const file = createReadStream(path, { highWaterMark: 256 * 1024 });
  if (!gzip) return yield* file as AsyncIterable<Buffer>;
  const gunzip = createGunzip({ chunkSize: 256 * 1024 });
  pipeline(file, gunzip, () => undefined); // an error of either reaches the loop below through gunzip
  try {
    yield* gunzip as AsyncIterable<Buffer>;
  } catch (error) {
    const code = String((error as { code?: string }).code ?? '');
    if (code === 'Z_BUF_ERROR') throw incompleteArchive();
    if (code.startsWith('Z_'))
      throw new CompanyBackupValidationError(
        'This backup file is damaged: a part of it could not be read. Nothing was changed.',
      );
    throw error;
  }
}

const digest = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

async function archiveFileSource(
  target: RestoreCompanyTarget,
  path: string,
  gzip: boolean,
): Promise<RestoreSource> {
  let first: Buffer | undefined;
  for await (const line of archiveLines(unpacked(path, gzip))) {
    first = line;
    break;
  }
  if (!first) throw incompleteArchive();
  const header = parseArchiveHeader(first);
  assertScope(target, header);
  assertRestorableTables(orderedCompanyTables(header.manifest));
  const headerDigest = digest(first);
  return {
    envelope: header,
    tableChecksums: 'key-order',
    async *rows() {
      let decoder: ArchiveDecoder | null = null;
      for await (const line of archiveLines(unpacked(path, gzip))) {
        if (!decoder) {
          if (digest(line) !== headerDigest)
            throw new CompanyBackupValidationError('backup document checksum is invalid');
          decoder = new ArchiveDecoder(header, line);
          continue;
        }
        const next = decoder.next(line);
        if (next) yield next;
      }
      if (!decoder?.seal) throw incompleteArchive();
      return decoder.seal;
    },
  };
}

/**
 * Opens an uploaded backup file for the signed-in company: a v3 file as a stream, a v2 document (at most `v2MaxBytes`,
 * because it has to be held in memory) as a whole. A file of another tenant or company is refused here.
 */
export async function openBackupFile(
  target: RestoreCompanyTarget,
  path: string,
  v2MaxBytes: number,
): Promise<RestoreSource> {
  const file = await open(path, 'r');
  let start: Buffer;
  let size: number;
  try {
    const { bytesRead, buffer } = await file.read(Buffer.alloc(SNIFF_BYTES), 0, SNIFF_BYTES, 0);
    start = buffer.subarray(0, bytesRead);
    size = (await file.stat()).size;
  } finally {
    await file.close();
  }
  if (start[0] === 0x1f && start[1] === 0x8b) return archiveFileSource(target, path, true);
  const text = start.toString('utf8');
  if (!text.trimStart().startsWith('{')) throw notABackup();
  if (/"version"\s*:\s*3\b/.test(text)) return archiveFileSource(target, path, false);
  if (size > v2MaxBytes) throw new BackupTooLargeError(v2MaxBytes);
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw notABackup();
    throw error;
  }
  return documentSource(target, value);
}

export interface ArchiveLogin {
  name: string;
  active: string;
  category: string;
}

/** What the file check and the restore need to know of the rows, gathered while they pass. */
export class ArchiveFacts {
  companyName = '';
  readonly logins: ArchiveLogin[] = [];

  see(table: string, row: EncodedBackupRow): void {
    const text = (name: string) => (typeof row[name] === 'string' ? String(row[name]) : '');
    if (table === 'CO_MAST') this.companyName ||= text('CO_NAME');
    else if (table === 'LOGIN_MAST')
      this.logins.push({
        name: text('LOGIN_NAME'),
        active: text('LOGIN_ACTIVE'),
        category: text('LOGIN_CATG'),
      });
  }
}

export interface ArchiveSummary {
  seal: ArchiveSeal;
  facts: ArchiveFacts;
}

/** Reads the whole archive once, keeping nothing but the summary: every check that needs no database. */
export async function scanArchive(source: RestoreSource): Promise<ArchiveSummary> {
  const facts = new ArchiveFacts();
  const rows = source.rows();
  for (let next = await rows.next(); ; next = await rows.next()) {
    if (next.done) return { seal: next.value, facts };
    facts.see(next.value.table.name, next.value.row);
  }
}
