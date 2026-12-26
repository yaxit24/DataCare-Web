import { inflateRawSync } from 'node:zlib';

/**
 * The first sheet of an Excel file as text cells, for the masters' Exel Import buttons (MS_ADD_MAST.cs:4595-4626,
 * MS_ACCT.cs:8596-8626, MS_ITEM.cs:3824-3854 ImportExceltoDatatable). The desktop reads the file through the ACE
 * driver with HDR=YES: the first table by name, whose first used row is the header and whose cells are columns from the
 * first used column on. The web reads the same two formats itself, .xlsx (Office Open XML) and .xls (BIFF8), because
 * neither the driver nor a maintained reader is on the server (see reports/xlsx.ts for SheetJS). Only values are read:
 * no formula is evaluated (the stored result is used), no link is followed and nothing is written.
 */
export class ExcelReadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExcelReadValidationError';
  }
}

export const MAX_EXCEL_BYTES = 8 * 1024 * 1024;
const MAX_PART_BYTES = 64 * 1024 * 1024;
const MAX_ROWS = 20_000;
/** The imports read eight columns at most; cells further right are counted for the used range only. */
const MAX_COLUMNS = 256;

const NOT_EXCEL = 'The chosen file is not an Excel file (.xls or .xlsx) that can be read.';
const PROTECTED = 'The Excel file is protected with a password. Save it without one and try again.';
const OLD_EXCEL =
  'The Excel file is of a version before Excel 97. Save it as .xlsx and choose it again.';
const TOO_LARGE = 'The Excel file is too large.';

const fail = (message: string): never => {
  throw new ExcelReadValidationError(message);
};

/** Conversions.ToString of a cell's number: at most 15 digits (.NET Framework's Double.ToString). */
const numberText = (n: number): string =>
  Number.isFinite(n) ? String(Number(n.toPrecision(15))) : '';

/** Cells by row and column, both from 0. */
class Grid {
  readonly cells = new Map<number, Map<number, string>>();
  set(row: number, column: number, value: string): void {
    if (value === '' || column >= MAX_COLUMNS || column < 0 || row < 0) return;
    let line = this.cells.get(row);
    if (!line) {
      if (this.cells.size > MAX_ROWS)
        fail(`The Excel sheet has more than ${MAX_ROWS} rows. Split it and import the parts.`);
      this.cells.set(row, (line = new Map()));
    }
    line.set(column, value);
  }
  /** The used range without its header row. */
  table(): ExcelTable {
    const rows = [...this.cells.keys()];
    if (!rows.length) return { header: [], rows: [] };
    let [top, bottom, left, right] = [Infinity, -1, Infinity, -1];
    for (const [row, line] of this.cells) {
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
      for (const column of line.keys()) {
        left = Math.min(left, column);
        right = Math.max(right, column);
      }
    }
    if (bottom - top > MAX_ROWS)
      fail(`The Excel sheet has more than ${MAX_ROWS} rows. Split it and import the parts.`);
    const line = (row: number) =>
      Array.from({ length: right - left + 1 }, (_, i) => this.cells.get(row)?.get(left + i) ?? '');
    return {
      header: line(top),
      rows: Array.from({ length: bottom - top }, (_, i) => line(top + 1 + i)),
    };
  }
}

export interface ExcelTable {
  header: string[];
  rows: string[][];
}

/** The driver lists the sheets by name; the desktop takes the first. */
const firstByName = <T extends { name: string }>(sheets: T[]): T => {
  const [first] = [...sheets].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return first ?? fail('The Excel file has no sheet.');
};

export function readExcelTable(bytes: Uint8Array): ExcelTable {
  const file = Buffer.from(bytes);
  if (file.length > MAX_EXCEL_BYTES) fail(TOO_LARGE);
  try {
    if (file.length > 4 && file.readUInt32LE(0) === 0x04034b50) return readXlsx(file);
    if (file.length >= 512 && file.subarray(0, 8).equals(OLE_SIGNATURE)) return readXls(file);
  } catch (error) {
    if (error instanceof ExcelReadValidationError) throw error;
    if ((error as NodeJS.ErrnoException)?.code === 'ERR_BUFFER_TOO_LARGE') fail(TOO_LARGE);
    // A damaged file runs into the end of a buffer or an unreadable part.
    fail(NOT_EXCEL);
  }
  return fail(NOT_EXCEL);
}

// ---------------------------------------------------------------------------------------------------------------------
// .xlsx: a ZIP of XML parts
// ---------------------------------------------------------------------------------------------------------------------

function zipParts(file: Buffer): (name: string) => string | null {
  // The end record is in the last 22 bytes plus a comment of at most 65,535.
  let end = file.length - 22;
  const lowest = Math.max(0, end - 0xffff);
  while (end >= lowest && file.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < lowest) fail(NOT_EXCEL);
  const entries = new Map<string, { method: number; size: number; at: number }>();
  let at = file.readUInt32LE(end + 16);
  for (let n = file.readUInt16LE(end + 10); n > 0; n--) {
    if (file.readUInt32LE(at) !== 0x02014b50) fail(NOT_EXCEL);
    const nameLength = file.readUInt16LE(at + 28);
    const name = file.toString('utf8', at + 46, at + 46 + nameLength);
    entries.set(name.replace(/\\/g, '/').toLowerCase(), {
      method: file.readUInt16LE(at + 10),
      size: file.readUInt32LE(at + 20),
      at: file.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  let total = 0;
  return (name) => {
    const entry = entries.get(name.toLowerCase());
    if (!entry) return null;
    if (file.readUInt32LE(entry.at) !== 0x04034b50) fail(NOT_EXCEL);
    const start =
      entry.at + 30 + file.readUInt16LE(entry.at + 26) + file.readUInt16LE(entry.at + 28);
    const packed = file.subarray(start, start + entry.size);
    const part =
      entry.method === 0
        ? packed
        : entry.method === 8
          ? inflateRawSync(packed, { maxOutputLength: MAX_PART_BYTES })
          : fail(NOT_EXCEL);
    total += part.length;
    if (total > 2 * MAX_PART_BYTES) fail(TOO_LARGE);
    return part.toString('utf8').replace(/^\uFEFF/, '');
  };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string): string =>
  s.includes('&')
    ? s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (whole, name: string) => {
        if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
        const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
    : s;

/** The XML walked once, in order: tags by local name, and the text between them. A document type is refused. */
function walk(
  xml: string,
  on: {
    open?: (name: string, attribute: (key: string) => string) => void;
    close?: (name: string) => void;
    text?: (value: string) => void;
  },
): void {
  let at = 0;
  while (at < xml.length) {
    const lt = xml.indexOf('<', at);
    if (lt < 0) break;
    if (lt > at) on.text?.(unescape(xml.slice(at, lt)));
    const skip = (open: string, close: string): number | null => {
      if (!xml.startsWith(open, lt)) return null;
      const stop = xml.indexOf(close, lt + open.length);
      return stop < 0 ? xml.length : stop + close.length;
    };
    const cdata = skip('<![CDATA[', ']]>');
    if (cdata !== null) {
      on.text?.(xml.slice(lt + 9, cdata - 3));
      at = cdata;
      continue;
    }
    const other = skip('<!--', '-->') ?? skip('<?', '?>');
    if (other !== null) {
      at = other;
      continue;
    }
    if (xml.startsWith('<!', lt)) fail(NOT_EXCEL);
    const gt = xml.indexOf('>', lt);
    if (gt < 0) fail(NOT_EXCEL);
    const closing = xml[lt + 1] === '/';
    const empty = xml[gt - 1] === '/';
    const tag = xml.slice(lt + (closing ? 2 : 1), empty ? gt - 1 : gt);
    const space = tag.search(/\s/);
    const qualified = space < 0 ? tag : tag.slice(0, space);
    const name = qualified.slice(qualified.indexOf(':') + 1);
    if (closing) on.close?.(name);
    else {
      const attributes = space < 0 ? '' : tag.slice(space);
      on.open?.(name, (key) => {
        const found = new RegExp(`\\s(?:\\w+:)?${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(
          attributes,
        );
        return unescape(found?.[1] ?? found?.[2] ?? '');
      });
      if (empty) on.close?.(name);
    }
    at = gt + 1;
  }
}

/** "BC12" as a column and a row from 0. */
function cellAt(reference: string): [row: number, column: number] | null {
  const m = /^([A-Z]{1,3})(\d{1,7})$/.exec(reference);
  if (!m) return null;
  let column = 0;
  for (const letter of m[1]!) column = column * 26 + letter.charCodeAt(0) - 64;
  return [Number(m[2]) - 1, column - 1];
}

function readXlsx(file: Buffer): ExcelTable {
  const part = zipParts(file);
  const workbook = part('xl/workbook.xml') ?? fail(NOT_EXCEL);
  const sheets: { name: string; id: string }[] = [];
  walk(workbook, {
    open: (name, attribute) => {
      if (name === 'sheet')
        // The relation's attribute is r:id; sheetId has another name.
        sheets.push({ name: attribute('name'), id: attribute('id') });
    },
  });
  const targets = new Map<string, string>();
  walk(part('xl/_rels/workbook.xml.rels') ?? fail(NOT_EXCEL), {
    open: (name, attribute) => {
      if (name === 'Relationship' && attribute('Type').endsWith('/worksheet'))
        targets.set(attribute('Id'), attribute('Target'));
    },
  });
  const target = targets.get(firstByName(sheets.filter((s) => targets.has(s.id))).id)!;
  const sheet =
    part(target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) ??
    fail(NOT_EXCEL);

  const shared: string[] = [];
  /** The text of <t> elements; the phonetic text of <rPh> is not part of the value. */
  let [value, inText, phonetic] = ['', false, false];
  walk(part('xl/sharedStrings.xml') ?? '', {
    open: (name) => {
      if (name === 'si') value = '';
      else if (name === 'rPh') phonetic = true;
      else if (name === 't') inText = !phonetic;
    },
    text: (t) => {
      if (inText) value += t;
    },
    close: (name) => {
      if (name === 't') inText = false;
      else if (name === 'rPh') phonetic = false;
      else if (name === 'si') shared.push(value);
    },
  });

  const grid = new Grid();
  let [row, column, type] = [-1, -1, ''];
  [value, inText, phonetic] = ['', false, false];
  walk(sheet, {
    open: (name, attribute) => {
      if (name === 'row') {
        const r = Number(attribute('r'));
        row = r > 0 ? r - 1 : row + 1;
        column = -1;
      } else if (name === 'c') {
        const at = cellAt(attribute('r'));
        if (at) [row, column] = at;
        else column += 1;
        type = attribute('t');
        value = '';
      } else if (name === 'rPh') phonetic = true;
      else if (name === 'v' || name === 't') inText = !phonetic;
    },
    text: (t) => {
      if (inText) value += t;
    },
    close: (name) => {
      if (name === 'v' || name === 't') inText = false;
      else if (name === 'rPh') phonetic = false;
      else if (name === 'c') {
        const text =
          type === 's'
            ? (shared[Number(value)] ?? '')
            : type === 'b'
              ? value === '1'
                ? 'True'
                : 'False'
              : type === 'e'
                ? ''
                : type === 'str' || type === 'inlineStr' || type === 'd'
                  ? value
                  : value.trim() === ''
                    ? ''
                    : numberText(Number(value));
        grid.set(row, column, text);
      }
    },
  });
  return grid.table();
}

// ---------------------------------------------------------------------------------------------------------------------
// .xls: BIFF8 records in the "Workbook" stream of an OLE2 file ([MS-CFB], [MS-XLS])
// ---------------------------------------------------------------------------------------------------------------------

const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const LAST_SECTOR = 0xfffffffa;

function oleStream(file: Buffer, wanted: string[]): Buffer | null {
  const sectorSize = 1 << file.readUInt16LE(30);
  const miniSize = 1 << file.readUInt16LE(32);
  if (![512, 4096].includes(sectorSize) || miniSize !== 64) fail(NOT_EXCEL);
  const sector = (n: number) => file.subarray((n + 1) * sectorSize, (n + 2) * sectorSize);
  // Every sector is in the file once: neither the table nor a chain is longer than the file itself.
  const sectors = Math.ceil(file.length / sectorSize) - 1;
  // The sectors of the allocation table: 109 in the header, more in a chain of their own.
  const tables: number[] = [];
  for (let i = 0; i < 109; i++) tables.push(file.readUInt32LE(76 + i * 4));
  let more = file.readUInt32LE(68);
  for (let i = 0; more < LAST_SECTOR; i++) {
    if (i >= sectors || more >= sectors) fail(NOT_EXCEL);
    const block = sector(more);
    for (let k = 0; k < sectorSize / 4 - 1; k++) tables.push(block.readUInt32LE(k * 4));
    more = block.readUInt32LE(sectorSize - 4);
  }
  const used = tables.filter((n) => n < LAST_SECTOR);
  if (used.length > sectors || used.some((n) => n >= sectors)) fail(NOT_EXCEL);
  const next = Buffer.concat(used.map(sector));
  const chain = (
    start: number,
    table: Buffer,
    read: (n: number) => Buffer,
    blocks = sectors,
  ): Buffer => {
    const parts: Buffer[] = [];
    for (let n = start; n < LAST_SECTOR; n = table.readUInt32LE(n * 4)) {
      if (parts.length >= blocks || n >= blocks) fail(NOT_EXCEL);
      parts.push(read(n));
    }
    return Buffer.concat(parts);
  };
  const directory = chain(file.readUInt32LE(48), next, sector);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const length = directory.readUInt16LE(at + 64);
    entries.push({
      name: directory.toString('utf16le', at, at + Math.max(0, Math.min(length, 64) - 2)),
      type: directory[at + 66]!,
      start: directory.readUInt32LE(at + 116),
      size: directory.readUInt32LE(at + 120),
    });
  }
  const entry = entries.find((e) => e.type === 2 && wanted.includes(e.name.toLowerCase()));
  if (!entry) return null;
  if (entry.size >= file.readUInt32LE(56))
    return chain(entry.start, next, sector).subarray(0, entry.size);
  const root = entries.find((e) => e.type === 5) ?? fail(NOT_EXCEL);
  const mini = chain(root.start, next, sector);
  const miniTable = chain(file.readUInt32LE(60), next, sector);
  return chain(
    entry.start,
    miniTable,
    (n) => mini.subarray(n * miniSize, (n + 1) * miniSize),
    Math.ceil(mini.length / miniSize),
  ).subarray(0, entry.size);
}

/** A record's data, which goes on in the CONTINUE records after it. A string split over them repeats its flag byte. */
class RecordReader {
  private block = 0;
  private at = 0;
  constructor(private readonly blocks: Buffer[]) {}
  private left(): number {
    while (this.block < this.blocks.length - 1 && this.at >= this.blocks[this.block]!.length) {
      this.block++;
      this.at = 0;
    }
    return (this.blocks[this.block]?.length ?? 0) - this.at;
  }
  get done(): boolean {
    return this.left() <= 0;
  }
  skip(bytes: number): void {
    while (bytes > 0) {
      const step = Math.min(bytes, this.left());
      if (step <= 0) fail(NOT_EXCEL);
      this.at += step;
      bytes -= step;
    }
  }
  byte(): number {
    if (this.left() <= 0) fail(NOT_EXCEL);
    return this.blocks[this.block]![this.at++]!;
  }
  word(): number {
    return this.byte() | (this.byte() << 8);
  }
  /** XLUnicodeRichExtendedString: count, flags, runs, extension, characters, then the runs and the extension. */
  string(count = this.word()): string {
    let flags = this.byte();
    const runs = flags & 8 ? this.word() : 0;
    const extension = flags & 4 ? this.word() + this.word() * 0x10000 : 0;
    let text = '';
    while (count > 0) {
      if (this.at >= this.blocks[this.block]!.length) {
        if (this.left() <= 0) fail(NOT_EXCEL);
        flags = this.byte();
      }
      const wide = flags & 1;
      const block = this.blocks[this.block]!;
      const take = Math.min(count, Math.floor((block.length - this.at) / (wide ? 2 : 1)));
      if (take <= 0) fail(NOT_EXCEL);
      const stop = this.at + take * (wide ? 2 : 1);
      text += block.toString(wide ? 'utf16le' : 'latin1', this.at, stop);
      this.at = stop;
      count -= take;
    }
    this.skip(runs * 4 + extension);
    return text;
  }
}

/** RkNumber: 30 bits of a double or a whole number, perhaps in hundredths. */
function rkNumber(rk: number): number {
  let n: number;
  if (rk & 2) n = rk >> 2;
  else {
    const double = Buffer.alloc(8);
    double.writeInt32LE(rk & ~3, 4);
    n = double.readDoubleLE(0);
  }
  return rk & 1 ? n / 100 : n;
}

function readXls(file: Buffer): ExcelTable {
  if (oleStream(file, ['encryptedpackage'])) fail(PROTECTED);
  const book = oleStream(file, ['workbook', 'book']) ?? fail(NOT_EXCEL);
  /** The records from an offset to the end of its substream. */
  function* records(at: number): Generator<{ type: number; data: Buffer; reader: RecordReader }> {
    while (at + 4 <= book.length) {
      const type = book.readUInt16LE(at);
      const data = book.subarray(at + 4, at + 4 + book.readUInt16LE(at + 2));
      at += 4 + data.length;
      const blocks = [data];
      while (at + 4 <= book.length && book.readUInt16LE(at) === 0x3c) {
        const length = book.readUInt16LE(at + 2);
        blocks.push(book.subarray(at + 4, at + 4 + length));
        at += 4 + length;
      }
      if (type === 0x0a) return;
      yield { type, data, reader: new RecordReader(blocks) };
    }
  }
  const sheets: { name: string; at: number }[] = [];
  const shared: string[] = [];
  let first = true;
  for (const { type, data, reader } of records(0)) {
    if (first && (type !== 0x809 || data.readUInt16LE(0) !== 0x600)) fail(OLD_EXCEL);
    first = false;
    if (type === 0x2f) fail(PROTECTED);
    else if (type === 0x85 && data[5] === 0) {
      reader.skip(6);
      sheets.push({ name: reader.string(reader.byte()), at: data.readUInt32LE(0) });
    } else if (type === 0xfc) {
      reader.skip(4);
      const unique = reader.word() + reader.word() * 0x10000;
      while (shared.length < unique && !reader.done) shared.push(reader.string());
    }
  }
  const grid = new Grid();
  /** The formula whose text result comes in the STRING record after it. */
  let pending: [number, number] | null = null;
  for (const { type, data, reader } of records(firstByName(sheets).at)) {
    const cell = (): [number, number] => [data.readUInt16LE(0), data.readUInt16LE(2)];
    if (type === 0xfd) grid.set(...cell(), shared[data.readUInt32LE(6)] ?? '');
    else if (type === 0x204 || type === 0xd6) {
      reader.skip(6);
      grid.set(...cell(), reader.string());
    } else if (type === 0x203) grid.set(...cell(), numberText(data.readDoubleLE(6)));
    else if (type === 0x27e) grid.set(...cell(), numberText(rkNumber(data.readInt32LE(6))));
    else if (type === 0xbd) {
      const [row, column] = cell();
      for (let i = 0; 4 + (i + 1) * 6 <= data.length - 2; i++)
        grid.set(row, column + i, numberText(rkNumber(data.readInt32LE(4 + i * 6 + 2))));
    } else if (type === 0x205) {
      if (data[7] === 0) grid.set(...cell(), data[6] ? 'True' : 'False');
    } else if (type === 0x06) {
      if (data.readUInt16LE(12) !== 0xffff) grid.set(...cell(), numberText(data.readDoubleLE(6)));
      else if (data[6] === 0) pending = cell();
      else if (data[6] === 1) grid.set(...cell(), data[8] ? 'True' : 'False');
    } else if (type === 0x207 && pending) {
      grid.set(...pending, reader.string());
      pending = null;
    }
  }
  return grid.table();
}
