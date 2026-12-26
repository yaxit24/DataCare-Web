import { deflateRawSync, gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ExcelReadValidationError, readExcelTable } from '../src/modules/shared/excelSheet.js';
import { renderXlsx } from '../src/modules/reports/xlsx.js';
import { LONG_XLS, SMALL_XLS } from './support/excelFixtures.js';
import { zipOf } from './support/zipFile.js';

/**
 * ImportExceltoDatatable (MS_ADD_MAST.cs:4595-4626, MS_ACCT.cs:8596-8626, MS_ITEM.cs:3824-3854): the first table by name,
 * HDR=YES, every cell read as text.
 */
const unpack = (text: string) => gunzipSync(Buffer.from(text, 'base64'));
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const workbook = (sheets: string, rels: string, parts: Record<string, string>) =>
  zipOf({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns:r="${REL}"><sheets>${sheets}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${rels}</Relationships>`,
    ...parts,
  });
const oneSheet = (rows: string, extra: Record<string, string> = {}) =>
  workbook(
    '<sheet name="Sheet1" sheetId="1" r:id="rId1"/>',
    `<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>`,
    {
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
      ...extra,
    },
  );

describe('Exel Import file reader', () => {
  it('reads an .xls: first sheet by name, used range, text, numbers, formula result', () => {
    expect(readExcelTable(unpack(SMALL_XLS))).toEqual({
      header: ['Name', 'Mobile', 'Add1'],
      rows: [
        ['first row', '9000000001', ''],
        ['Shah & Sons', '9000000002', '12.5'],
        ['', '', ''],
        ['\u0a97\u0ac1\u0a9c gold', '9876543210', 'True'],
        ['3', '7', '-0.25'],
      ],
    });
  });

  it('reads the texts of an .xls that go on in a second record', () => {
    const { rows } = readExcelTable(unpack(LONG_XLS));
    expect(rows).toHaveLength(300);
    rows.forEach((row, i) =>
      expect(row).toEqual([
        `PARTY ${String(i).padStart(3, '0')} ${(i % 3 === 0 ? '\u0a97' : 'x').repeat(30 + (i % 3))}`,
        '7000000000',
      ]),
    );
  });

  it('reads an .xlsx the app itself writes', async () => {
    const { buffer } = await renderXlsx(
      [
        {
          name: 'Party',
          columns: [
            { header: 'Name', key: 'n' },
            { header: 'Mobile', key: 'm', type: 'number' },
          ],
          rows: [
            { n: 'A & B <"x">', m: 9876543210 },
            { n: 'C', m: 0.1 },
          ],
        },
      ],
      'party.xlsx',
    );
    expect(readExcelTable(buffer)).toEqual({
      header: ['Name', 'Mobile'],
      rows: [
        ['A & B <"x">', '9876543210'],
        ['C', '0.1'],
      ],
    });
  });

  it('reads shared, rich, inline, formula and error cells, and the first sheet by name', () => {
    const file = workbook(
      '<sheet name="Zeta" sheetId="1" r:id="rId1"/><sheet name="Alpha" sheetId="2" r:id="rId2"/>',
      `<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="${REL}/worksheet" Target="/xl/worksheets/sheet2.xml"/>`,
      {
        'xl/worksheets/sheet1.xml':
          '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>',
        'xl/worksheets/sheet2.xml':
          '<x:worksheet xmlns:x="m"><x:sheetData><x:row r="2"><x:c r="B2" t="s"><x:v>0</x:v></x:c><x:c r="C2" t="s"><x:v>1</x:v></x:c></x:row>' +
          '<x:row r="4"><x:c r="B4" t="inlineStr"><x:is><x:t>in &#65;&amp;</x:t></x:is></x:c><x:c r="C4" t="str"><x:f>1</x:f><x:v>made</x:v></x:c><x:c r="D4" t="e"><x:v>#N/A</x:v></x:c></x:row></x:sheetData></x:worksheet>',
        'xl/sharedStrings.xml':
          '<sst><si><r><t>Na</t></r><r><t>me</t></r><rPh><t>no</t></rPh></si><si><t xml:space="preserve"> Mobile</t></si></sst>',
      },
    );
    expect(readExcelTable(file)).toEqual({
      header: ['Name', ' Mobile'],
      rows: [
        ['', ''],
        ['in A&', 'made'],
      ],
    });
  });

  it('refuses what is not a readable Excel file, without a crash', () => {
    const small = unpack(SMALL_XLS);
    const cases: Array<[string, Uint8Array]> = [
      ['empty', new Uint8Array()],
      ['text', Buffer.from('name,mobile\nA,1')],
      ['a zip that is no workbook', zipOf({ 'a.txt': 'x' })],
      ['a cut .xls', small.subarray(0, 1024)],
      ['a workbook without sheets', workbook('', '', {})],
      ['a document type', oneSheet('<!DOCTYPE x [<!ENTITY a "b">]>')],
      ['a cut .xlsx', oneSheet('').subarray(0, 60)],
    ];
    for (const [what, bytes] of cases)
      expect(() => readExcelTable(bytes), what).toThrow(ExcelReadValidationError);
    // Any single damaged byte of the header, the tables or the records: read, or refused in words.
    for (let at = 0; at < small.length; at += 7) {
      const damaged = Buffer.from(small);
      damaged[at] = damaged.readUInt8(at) ^ 0xff;
      try {
        readExcelTable(damaged);
      } catch (error) {
        expect(error, `byte ${at}`).toBeInstanceOf(ExcelReadValidationError);
      }
    }
  });

  it('refuses an .xls whose table or chain is longer than the file', () => {
    const small = unpack(SMALL_XLS);
    const damaged = (change: (file: Buffer) => void) => {
      const file = Buffer.from(small);
      change(file);
      return file;
    };
    const table = (small.readUInt32LE(76) + 1) * 512;
    const directory = small.readUInt32LE(48);
    const cases: Array<[string, Uint8Array]> = [
      // All 109 entries of the header name the one sector of the table.
      [
        'a table larger than the file',
        damaged((f) => {
          for (let i = 1; i < 109; i++) f.writeUInt32LE(f.readUInt32LE(76), 76 + i * 4);
        }),
      ],
      ['a table outside the file', damaged((f) => f.writeUInt32LE(0x00ffffff, 80))],
      [
        'a chain that goes round',
        damaged((f) => f.writeUInt32LE(directory, table + directory * 4)),
      ],
      ['a chain that leaves the file', damaged((f) => f.writeUInt32LE(100, table + directory * 4))],
      ['a table chain that goes round', damaged((f) => f.writeUInt32LE(0, 68))],
    ];
    expect(small.length / 512).toBeLessThan(100);
    for (const [what, bytes] of cases)
      expect(() => readExcelTable(bytes), what).toThrow('is not an Excel file');
  });

  it('refuses a sheet that unpacks to more than the limit', () => {
    const bomb = deflateRawSync(Buffer.alloc(80 * 1024 * 1024, 0x20));
    expect(() =>
      readExcelTable(oneSheet('', { 'xl/sharedStrings.xml': { packed: bomb } as never })),
    ).toThrow('The Excel file is too large.');
    expect(() =>
      readExcelTable(
        oneSheet(
          '<row r="1"><c r="A1"><v>1</v></c></row><row r="900000"><c r="A900000"><v>1</v></c></row>',
        ),
      ),
    ).toThrow(/more than 20000 rows/);
  });
});
