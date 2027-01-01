import { crc32, createDeflateRaw, type DeflateRaw } from 'node:zlib';

/**
 * The file of a workbook: a ZIP of XML parts (Office Open XML). `xlsx.ts` decides what stands in a cell; this writes it.
 *
 * U495: the sheet of a busy shop's year is 40 MB of XML. It is made in blocks: each one is compressed outside the server's
 * thread and forgotten before the next, so that the server answers everybody else in between, and never holds the whole sheet.
 */

/** Characters of XML after which a block is handed over: a few milliseconds of work. */
const BLOCK = 128 * 1024;

/** One cell. `format` is for numbers and dates; an empty cell is undefined. */
export type FileCell =
  | { type: 'text'; value: string; bold?: boolean }
  | { type: 'number' | 'date'; value: number; format?: string; bold?: boolean }
  | { type: 'boolean'; value: boolean; bold?: boolean };

export interface FileSheet {
  name: string;
  widths: number[];
  /** The rows from the top, made one at a time while the file is written. */
  rows: Iterable<(FileCell | undefined)[]>;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OOXML = 'http://schemas.openxmlformats.org';
const MAIN = `${OOXML}/spreadsheetml/2006/main`;
const RELATIONS = `${OOXML}/officeDocument/2006/relationships`;
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** What XML 1.0 forbids or advises against: control characters, halves of a pair, non-characters. */
const NOT_XML =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f\ufffd]|\p{Cs}|\p{Noncharacter_Code_Point}/gu;
const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
/** Excel refuses the whole file when one cell holds more UTF-16 units than this. */
const LONGEST = 32_767;
/** What a cell can hold of a text; a pair is never cut in two. */
const fitting = (value: string) =>
  value
    .replace(NOT_XML, '')
    .slice(0, LONGEST)
    .replace(/[\ud800-\udbff]$/, '');
const text = (value: string) => fitting(value).replace(/[&<>]/g, (c) => ENTITIES[c]!);
const attribute = (value: string) =>
  value.replace(NOT_XML, '').replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/** 0 is A, 26 is AA. */
const columnName = (index: number): string =>
  (index < 26 ? '' : columnName(Math.floor(index / 26) - 1)) +
  String.fromCharCode(65 + (index % 26));

/** The styles in the order they are first used; 0 is the plain one. */
class Styles {
  private readonly formats: string[] = [];
  private readonly ids = new Map<string, number>();
  private readonly cells = ['<xf ></xf>'];

  /** The `s` of a cell, or undefined for the plain style. */
  id(format: string | undefined, bold: boolean | undefined): number | undefined {
    if (!format && !bold) return undefined;
    const key = `${bold ? 'b' : ''}|${format ?? ''}`;
    let id = this.ids.get(key);
    if (id === undefined) {
      const parts: string[] = [];
      if (format) {
        if (!this.formats.includes(format)) this.formats.push(format);
        parts.push(`numFmtId="${100 + this.formats.indexOf(format)}" applyNumberFormat="1"`);
      }
      if (bold) parts.push('fontId="1" applyFont="1"');
      this.ids.set(key, (id = this.cells.length));
      this.cells.push(`<xf ${parts.join(' ')}></xf>`);
    }
    return id;
  }

  xml(): string {
    const list = (name: string, items: string[]) =>
      `<${name} count="${items.length}">${items.join('')}</${name}>`;
    const font = (bold: string) =>
      `<font><family val="2"/><scheme val="minor"/>${bold}<color theme="1"/></font>`;
    const fill = (type: string) => `<fill><patternFill patternType="${type}"/></fill>`;
    const formats = this.formats.map(
      (code, i) => `<numFmt numFmtId="${100 + i}" formatCode="${attribute(code)}"/>`,
    );
    return [
      `${XML}<styleSheet xmlns="${MAIN}">`,
      formats.length ? list('numFmts', formats) : '',
      list('fonts', this.ids.size ? [font(''), font('<b/>')] : [font('')]),
      list('fills', [fill('none'), fill('gray125')]),
      list('borders', ['<border><left/><right/><top/><bottom/><diagonal/></border>']),
      list('cellXfs', this.cells),
      '</styleSheet>',
    ].join('');
  }
}

/** A ZIP written part by part; only the compressed bytes are kept. */
class Zip {
  private readonly chunks: Buffer[] = [];
  private readonly directory: Buffer[] = [];
  private size = 0;

  private keep(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  async add(name: string, blocks: Iterable<string>): Promise<void> {
    const path = Buffer.from(name);
    const at = this.size;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8); // deflate
    header.writeUInt16LE(0x21, 12); // 1 January 1980: the same report gives the same bytes
    header.writeUInt16LE(path.length, 26);
    this.keep(header);
    this.keep(path);
    const start = this.size;
    const deflate = createDeflateRaw({ level: 3 });
    deflate.on('data', (chunk: Buffer) => this.keep(chunk));
    const [crc, length] = await compress(deflate, blocks);
    // Known only now, and the header is still in memory.
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(this.size - start, 18);
    header.writeUInt32LE(length, 22);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(at, 42);
    this.directory.push(entry, path);
  }

  end(): Buffer {
    const directory = Buffer.concat(this.directory);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.directory.length / 2, 8);
    end.writeUInt16LE(this.directory.length / 2, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(this.size, 16);
    return Buffer.concat([...this.chunks, directory, end]);
  }
}

/** Compress the blocks one after the other. Each is waited for, and the server works for others meanwhile. */
function compress(deflate: DeflateRaw, blocks: Iterable<string>): Promise<[number, number]> {
  return new Promise((resolve, reject) => {
    deflate.on('error', reject);
    const run = async () => {
      let crc = 0;
      let length = 0;
      for (const block of blocks) {
        const bytes = Buffer.from(block);
        crc = crc32(bytes, crc);
        length += bytes.length;
        await new Promise<void>((next) => deflate.write(bytes, () => next()));
      }
      deflate.on('end', () => resolve([crc, length]));
      deflate.end();
    };
    run().catch(reject);
  });
}

/** Small pieces joined to blocks. */
function* inBlocks(pieces: Iterable<string>): Generator<string> {
  let block = '';
  for (const piece of pieces) {
    block += piece;
    if (block.length >= BLOCK) {
      yield block;
      block = '';
    }
  }
  if (block) yield block;
}

/** Each text once, in the order it is first used; the cells hold its number. */
type Texts = Map<string, number>;

function* sheetXml(sheet: FileSheet, first: boolean, styles: Styles, texts: Texts) {
  yield `${XML}<worksheet xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheetViews><sheetView tabSelected="${first ? 1 : 0}" workbookViewId="0"><pane ySplit="1" xSplit="0" topLeftCell="A2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>`;
  yield sheet.widths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join('');
  yield '</cols><sheetData>';
  const names = sheet.widths.map((_, i) => columnName(i));
  let line = 0;
  for (const row of sheet.rows) {
    line += 1;
    let xml = '';
    for (let i = 0; i < row.length; i++) {
      const cell = row[i];
      if (!cell) continue;
      const style = styles.id('format' in cell ? cell.format : undefined, cell.bold);
      if (cell.value === '' && style === undefined) continue;
      xml += `<c r="${names[i]}${line}"${style === undefined ? '' : ` s="${style}"`}`;
      if (cell.value === '') xml += '/>';
      else if (cell.type === 'text') {
        let id = texts.get(cell.value);
        if (id === undefined) texts.set(cell.value, (id = texts.size));
        xml += ` t="s"><v>${id}</v></c>`;
      } else if (cell.type === 'boolean') xml += ` t="b"><v>${cell.value ? 1 : 0}</v></c>`;
      else xml += `><v>${cell.value}</v></c>`;
    }
    yield xml ? `<row r="${line}">${xml}</row>` : `<row r="${line}"/>`;
  }
  yield '</sheetData></worksheet>';
}

function* textsXml(texts: Texts) {
  yield `${XML}<sst xmlns="${MAIN}">`;
  for (const value of texts.keys()) {
    const space = value.trim().length === value.length ? '' : ' xml:space="preserve"';
    yield `<si><t${space}>${text(value)}</t></si>`;
  }
  yield '</sst>';
}

const relations = (targets: Array<[string, string]>) =>
  `${XML}<Relationships xmlns="${OOXML}/package/2006/relationships">${targets
    .map(
      ([type, target], i) =>
        `<Relationship Id="rId${i + 1}" Type="${RELATIONS}/${type}" Target="${target}"/>`,
    )
    .join('')}</Relationships>`;

export async function xlsxFile(sheets: FileSheet[]): Promise<Buffer> {
  const paths = sheets.map((_, i) => `worksheets/sheet${i + 1}.xml`);
  const override = (path: string, type: string) =>
    `<Override ContentType="${CONTENT}.${type}+xml" PartName="/xl/${path}"/>`;
  const styles = new Styles();
  const texts: Texts = new Map();
  const zip = new Zip();
  await zip.add('[Content_Types].xml', [
    `${XML}<Types xmlns="${OOXML}/package/2006/content-types"><Default ContentType="application/xml" Extension="xml"/><Default ContentType="application/vnd.openxmlformats-package.relationships+xml" Extension="rels"/>`,
    override('workbook.xml', 'sheet.main'),
    override('sharedStrings.xml', 'sharedStrings'),
    override('styles.xml', 'styles'),
    ...paths.map((path) => override(path, 'worksheet')),
    '</Types>',
  ]);
  await zip.add('_rels/.rels', [relations([['officeDocument', 'xl/workbook.xml']])]);
  await zip.add('xl/_rels/workbook.xml.rels', [
    relations([
      ...paths.map((path): [string, string] => ['worksheet', path]),
      ['sharedStrings', 'sharedStrings.xml'],
      ['styles', 'styles.xml'],
    ]),
  ]);
  await zip.add('xl/workbook.xml', [
    `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><bookViews><workbookView/></bookViews><sheets>`,
    ...sheets.map(
      (sheet, i) =>
        `<sheet name="${attribute(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    ),
    '</sheets></workbook>',
  ]);
  for (const [i, sheet] of sheets.entries())
    await zip.add(`xl/${paths[i]}`, inBlocks(sheetXml(sheet, i === 0, styles, texts)));
  await zip.add('xl/styles.xml', [styles.xml()]);
  await zip.add('xl/sharedStrings.xml', inBlocks(textsXml(texts)));
  return zip.end();
}
