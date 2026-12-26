import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import {
  ArchiveEncoder,
  type BackupArchiveHeader,
} from '../../src/modules/ops/backupArchiveFormat.js';
import {
  checksumBackupRows,
  orderedCompanyTables,
  type CompanyBackupDocument,
  type EncodedBackupRow,
} from '../../src/modules/ops/backupManifest.js';

/** A v3 backup file read whole by the test: its header, its rows per table, and what its last line says. */
export interface ReadArchive {
  header: BackupArchiveHeader;
  rows: Record<string, EncodedBackupRow[]>;
  footer: {
    end: true;
    totals: { rows: number; companyTables: number; schemaTables: number; excludedTables: number };
    tables: Record<string, { rowCount: number; checksum: string }>;
    checksum: string;
  };
}

export const archiveText = (file: Buffer): string => gunzipSync(file).toString('utf8');
export const packText = (text: string): Buffer => gzipSync(Buffer.from(text, 'utf8'));

export function readArchive(file: Buffer): ReadArchive {
  const lines = archiveText(file).split('\n');
  if (lines.pop() !== '') throw new Error('the file does not end with a line end');
  const header = JSON.parse(lines[0]!) as BackupArchiveHeader;
  const footer = JSON.parse(lines.at(-1)!) as ReadArchive['footer'];
  const rows: ReadArchive['rows'] = {};
  for (const table of orderedCompanyTables(header.manifest)) rows[table.name] = [];
  for (const line of lines.slice(1, -1)) {
    const entry = JSON.parse(line) as { table: string; row: EncodedBackupRow };
    rows[entry.table]!.push(entry.row);
  }
  return { header, rows, footer };
}

/** The file these rows make, with every count and checksum computed anew: what a careful forger could do. */
export function sealArchive({ header, rows }: Pick<ReadArchive, 'header' | 'rows'>): {
  file: Buffer;
  checksum: string;
  totals: ReadArchive['footer']['totals'];
} {
  const encoder = new ArchiveEncoder(header);
  const parts = [encoder.head()];
  for (const table of orderedCompanyTables(header.manifest))
    if (rows[table.name]!.length) parts.push(encoder.rows(table.name, rows[table.name]!));
  const seal = encoder.seal();
  parts.push(ArchiveEncoder.foot(seal));
  return { file: gzipSync(Buffer.concat(parts)), checksum: seal.checksum, totals: seal.totals };
}

/** Checksums that do not depend on the version of the file: over each table's sorted rows, as `backupCompany` makes them. */
export const rowChecksums = (rows: ReadArchive['rows']): Record<string, string> =>
  Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, checksumBackupRows(list)]));

export const documentBytes = (document: CompanyBackupDocument): Buffer =>
  Buffer.from(JSON.stringify(document), 'utf8');

/** The file's checksum computed from its bytes, without the code under test. */
export function independentChecksum(file: Buffer): string {
  const text = archiveText(file);
  const footerAt = text.lastIndexOf('\n', text.length - 2) + 1;
  const { totals, tables } = JSON.parse(text.slice(footerAt));
  const stable = (value: any): string =>
    value && typeof value === 'object'
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
          .join(',')}}`
      : JSON.stringify(value);
  return createHash('sha256')
    .update(text.slice(0, footerAt), 'utf8')
    .update(stable({ totals, tables }), 'utf8')
    .digest('hex');
}

/** Sends a file as the screen does: started with its size, then in parts. Answers the upload's id. */
export async function uploadFile(
  app: FastifyInstance,
  cookie: string,
  file: Buffer,
  partBytes = 1024 * 1024,
): Promise<string> {
  const begun = await app.inject({
    method: 'POST',
    url: '/backup/restore/uploads',
    headers: { cookie },
    payload: { size: file.length },
  });
  if (begun.statusCode !== 200) throw new Error(`upload refused: ${begun.body}`);
  const { uploadId } = begun.json() as { uploadId: string };
  for (let offset = 0; offset < file.length; offset += partBytes) {
    const sent = await sendPart(
      app,
      cookie,
      uploadId,
      offset,
      file.subarray(offset, offset + partBytes),
    );
    if (sent.statusCode !== 200) throw new Error(`part refused: ${sent.body}`);
  }
  return uploadId;
}

export const sendPart = (
  app: FastifyInstance,
  cookie: string,
  uploadId: string,
  offset: number,
  part: Buffer,
) =>
  app.inject({
    method: 'PUT',
    url: `/backup/restore/uploads/${uploadId}?offset=${offset}`,
    headers: { cookie, 'content-type': 'application/octet-stream' },
    payload: part,
  });
