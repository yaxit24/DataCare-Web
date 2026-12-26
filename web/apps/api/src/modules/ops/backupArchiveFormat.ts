import { createHash, type Hash } from 'node:crypto';
import {
  CompanyBackupValidationError,
  assertBackupEnvelope,
  assertNoSecretInRow,
  decodeBackupCell,
  orderedCompanyTables,
  secretColumnsOf,
  stableStringify,
  type BackupEnvelope,
  type BackupTableManifest,
  type BackupTotals,
  type EncodedBackupRow,
} from './backupManifest.js';

/**
 * The company backup file, version 3 (B275): lines of JSON with gzip around them, so that a file of any size is made and
 * read one line at a time.
 *
 *   line 1        the header: kind, version, company, schema manifest and the tenant configuration section
 *   lines 2..n    {"table":"<name>","row":{...}}, a table's rows together, in key order, the tables parents first
 *   last line     the footer: row counts, a checksum per table and the checksum of the file
 *
 * A file that was cut off has no footer and is refused. A table's checksum is the SHA-256 of its rows' JSON, one per line,
 * in key order; the file's is the SHA-256 of every line before the footer and of the footer's own counts and checksums.
 * It is what `company_backup_run` records, so any change to a line, or to the order of two, is a file this system did not
 * hand out. Version 2 (one JSON document, backupManifest.ts) can still be restored.
 */
export const COMPANY_BACKUP_FILE_VERSION = 3 as const;

/** The longest line written or read. A picture is at most 4 MB (images/entityImage.ts); this leaves room for any row. */
export const MAX_ARCHIVE_LINE_BYTES = 128 * 1024 * 1024;

export interface BackupArchiveHeader extends BackupEnvelope {
  version: typeof COMPANY_BACKUP_FILE_VERSION;
}

export interface ArchiveTableSeal {
  rowCount: number;
  checksum: string;
}

/** What is known of an archive once its last row has passed. */
export interface ArchiveSeal {
  totals: BackupTotals;
  tables: Record<string, ArchiveTableSeal>;
  checksum: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The text a row has in a table's checksum: its cells in the manifest's column order. */
const rowText = (row: EncodedBackupRow): string => JSON.stringify(row);

/** The running checksum of one table's rows, in the order they are given. */
export class TableChecksum {
  private readonly hash: Hash = createHash('sha256');
  rowCount = 0;

  add(text: string): void {
    this.hash.update(text, 'utf8').update('\n');
    this.rowCount += 1;
  }

  addRows(rows: readonly EncodedBackupRow[]): void {
    for (const row of rows) this.add(rowText(row));
  }

  seal(): ArchiveTableSeal {
    return { rowCount: this.rowCount, checksum: this.hash.digest('hex') };
  }
}

/** Counts and checksums of an archive while its lines pass, for the writer and the reader alike. */
class ArchiveTally {
  private readonly file: Hash = createHash('sha256');
  private readonly tables: Record<string, ArchiveTableSeal> = {};
  private readonly order: BackupTableManifest[];
  private position = 0;
  private current = new TableChecksum();

  constructor(private readonly header: BackupArchiveHeader) {
    this.order = orderedCompanyTables(header.manifest);
  }

  /** The bytes of a line, its newline included. */
  line(bytes: Buffer): void {
    this.file.update(bytes);
  }

  /** Moves on to `name`; the tables passed over are complete. A table that comes back, or is not one, is refused. */
  table(name: string): BackupTableManifest {
    while (this.order[this.position] && this.order[this.position]!.name !== name) this.close();
    const table = this.order[this.position];
    if (!table)
      throw new CompanyBackupValidationError(
        'backup rows are not in the order of the manifest tables',
      );
    return table;
  }

  row(text: string): void {
    this.current.add(text);
  }

  private close(): void {
    this.tables[this.order[this.position]!.name] = this.current.seal();
    this.current = new TableChecksum();
    this.position += 1;
  }

  seal(): ArchiveSeal {
    while (this.position < this.order.length) this.close();
    const manifest = this.header.manifest.tables;
    const totals: BackupTotals = {
      schemaTables: manifest.length,
      companyTables: this.order.length,
      excludedTables: manifest.length - this.order.length,
      rows: Object.values(this.tables).reduce((sum, table) => sum + table.rowCount, 0),
    };
    const checksum = this.file
      .update(stableStringify({ totals, tables: this.tables }), 'utf8')
      .digest('hex');
    return { totals, tables: this.tables, checksum };
  }
}

/** Turns a header and batches of rows into the bytes of the file (before gzip). */
export class ArchiveEncoder {
  private readonly tally: ArchiveTally;

  constructor(private readonly header: BackupArchiveHeader) {
    this.tally = new ArchiveTally(header);
  }

  private emit(text: string): Buffer {
    const bytes = Buffer.from(text, 'utf8');
    this.tally.line(bytes);
    return bytes;
  }

  head(): Buffer {
    return this.emit(`${JSON.stringify(this.header)}\n`);
  }

  rows(table: string, rows: readonly EncodedBackupRow[]): Buffer {
    this.tally.table(table);
    const prefix = `{"table":${JSON.stringify(table)},"row":`;
    let lines = '';
    for (const row of rows) {
      const text = rowText(row);
      this.tally.row(text);
      lines += `${prefix}${text}}\n`;
    }
    return this.emit(lines);
  }

  seal(): ArchiveSeal {
    return this.tally.seal();
  }

  static foot({ totals, tables, checksum }: ArchiveSeal): Buffer {
    return Buffer.from(`${JSON.stringify({ end: true, totals, tables, checksum })}\n`, 'utf8');
  }
}

export interface ArchiveRow {
  table: BackupTableManifest;
  row: EncodedBackupRow;
}

const damaged = () =>
  new CompanyBackupValidationError(
    'This backup file is damaged: a part of it could not be read. Nothing was changed.',
  );
export const incompleteArchive = () =>
  new CompanyBackupValidationError(
    'This backup file is not complete: its end is missing. Take a new backup, or copy the file again. Nothing was changed.',
  );

const parseLine = (bytes: Buffer): Record<string, unknown> => {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw damaged();
  }
  if (!isRecord(value)) throw damaged();
  return value;
};

/** The first line, checked: shape, manifest and fingerprint, tenant configuration. */
export function parseArchiveHeader(line: Buffer): BackupArchiveHeader {
  const header = parseLine(line) as unknown as BackupArchiveHeader;
  try {
    assertBackupEnvelope(header, COMPANY_BACKUP_FILE_VERSION);
  } catch (error) {
    if (error instanceof CompanyBackupValidationError) throw error;
    throw damaged();
  }
  return header;
}

/**
 * Reads the lines after the header. Every row is checked against the manifest (columns, tenant, company, types, no
 * secret), and the footer against what was read; `seal` is set only when the whole file agrees with itself.
 */
export class ArchiveDecoder {
  private readonly tally: ArchiveTally;
  private readonly checks = new Map<string, { columns: string[]; secrets: string[] }>();
  seal: ArchiveSeal | null = null;

  constructor(
    private readonly header: BackupArchiveHeader,
    headerLine: Buffer,
  ) {
    this.tally = new ArchiveTally(header);
    this.tally.line(headerLine);
  }

  /** The row of a line, or null for the footer. */
  next(line: Buffer): ArchiveRow | null {
    if (this.seal)
      throw new CompanyBackupValidationError('backup file has more lines after its end');
    const value = parseLine(line);
    if (value.end === true) {
      this.finish(value);
      return null;
    }
    if (typeof value.table !== 'string' || !isRecord(value.row)) throw damaged();
    this.tally.line(line);
    const table = this.tally.table(value.table);
    const row = this.checked(table, value.row as EncodedBackupRow);
    this.tally.row(rowText(row));
    return { table, row };
  }

  private checked(table: BackupTableManifest, row: EncodedBackupRow): EncodedBackupRow {
    let check = this.checks.get(table.name);
    if (!check) {
      check = { columns: table.columns.map(({ name }) => name), secrets: secretColumnsOf(table) };
      this.checks.set(table.name, check);
    }
    const names = Object.keys(row);
    if (
      names.length !== check.columns.length ||
      names.some((name, index) => name !== check.columns[index])
    )
      throw new CompanyBackupValidationError(`${table.name} row columns do not match the manifest`);
    if (row.tenant_id !== this.header.source.tenantId)
      throw new CompanyBackupValidationError(
        `${table.name} row tenant does not match the document`,
      );
    if (row.CO_CODE !== this.header.source.companyCode)
      throw new CompanyBackupValidationError(
        `${table.name} row company does not match the document`,
      );
    assertNoSecretInRow(table.name, check.secrets, row);
    for (const column of table.columns) decodeBackupCell(row[column.name] ?? null, column);
    return row;
  }

  private finish(footer: Record<string, unknown>): void {
    const { totals, tables, checksum } = footer;
    // Nothing in the last line is outside the checksum it carries.
    if (
      !isRecord(totals) ||
      !isRecord(tables) ||
      typeof checksum !== 'string' ||
      Object.keys(footer).length !== 4
    )
      throw damaged();
    const seal = this.tally.seal();
    for (const [name, expected] of Object.entries(seal.tables)) {
      const said = tables[name];
      if (!isRecord(said))
        throw new CompanyBackupValidationError('backup table data set does not match the manifest');
      if (said.rowCount !== expected.rowCount)
        throw new CompanyBackupValidationError(`backup table ${name} row count is invalid`);
      if (said.checksum !== expected.checksum)
        throw new CompanyBackupValidationError(`backup table ${name} checksum is invalid`);
    }
    if (Object.keys(tables).length !== Object.keys(seal.tables).length)
      throw new CompanyBackupValidationError('backup table data set does not match the manifest');
    if (stableStringify(totals) !== stableStringify(seal.totals))
      throw new CompanyBackupValidationError('backup totals are invalid');
    if (checksum !== seal.checksum)
      throw new CompanyBackupValidationError('backup document checksum is invalid');
    this.seal = seal;
  }
}

/** Splits a stream of chunks into lines, their newline included. A last line without one is a file that was cut off. */
export async function* archiveLines(chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  let held: Buffer[] = [];
  let heldBytes = 0;
  for await (const chunk of chunks) {
    let start = 0;
    for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, start)) {
      const piece = chunk.subarray(start, end + 1);
      yield held.length ? Buffer.concat([...held, piece]) : piece;
      held = [];
      heldBytes = 0;
      start = end + 1;
    }
    if (start < chunk.length) {
      held.push(chunk.subarray(start));
      heldBytes += chunk.length - start;
      if (heldBytes > MAX_ARCHIVE_LINE_BYTES) throw damaged();
    }
  }
  if (heldBytes) throw incompleteArchive();
}
