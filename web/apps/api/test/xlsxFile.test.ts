import { readdirSync, readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { renderXlsx, type XlsxSheet } from '../src/modules/reports/xlsx.js';
import { readExcelTable } from '../src/modules/shared/excelSheet.js';

/**
 * U495: the writer of the Excel files. `fixtures/xlsx` holds, for every kind of export, what its route gave to renderXlsx and
 * the file `write-excel-file@4.1.1` made of it (`before`), recorded before that package went: the new writer must say the same.
 * The file stands in the JSON because Git keeps an .xlsx in its large-file storage, which the tests on GitHub do not fetch.
 */
const FIXTURES = new URL('./fixtures/xlsx/', import.meta.url);

const parts = (file: Uint8Array): Record<string, string> =>
  Object.fromEntries(Object.entries(unzipSync(file)).map(([name, xml]) => [name, strFromU8(xml)]));
/** Without the XML line on top and the names of schemas that nothing in the file uses. */
const bare = (xml: string) =>
  xml.replace(/^<\?xml[^>]*\?>/, '').replace(/ xmlns:(mc|mv|mx|x14|x14ac|xm)="[^"]*"/g, '');
/** Cells, styles, widths, the frozen row and the texts, sheet by sheet under its name. */
const said = (file: Uint8Array) => {
  const all = parts(file);
  const names = [...all['xl/workbook.xml']!.matchAll(/<sheet [^>]*?name="([^"]*)"/g)].map(
    (m) => m[1],
  );
  const content = Object.keys(all)
    .filter((name) => /^xl\/(worksheets\/sheet\d+|styles|sharedStrings)\.xml$/.test(name))
    .sort()
    .map((name) => [name, bare(all[name]!)]);
  return { names, content };
};
const revive = (_: string, value: unknown) => {
  const held = value as { $date?: string } | null;
  return held && typeof held === 'object' && held.$date ? new Date(held.$date) : value;
};

const column = (
  values: unknown[],
  more: Partial<XlsxSheet['columns'][number]> = {},
): XlsxSheet => ({
  name: 'S',
  columns: [{ header: 'H', key: 'h', ...more }],
  rows: values.map((h) => ({ h })),
});
const sheetOf = async (sheet: XlsxSheet) =>
  parts((await renderXlsx([sheet], 'x')).buffer)['xl/worksheets/sheet1.xml']!;
const readBack = async (values: string[]) =>
  readExcelTable((await renderXlsx([column(values)], 'x')).buffer).rows.map((row) => row[0]);

describe('the file of an Excel export', () => {
  const recorded = readdirSync(FIXTURES).filter((name) => name.endsWith('.json'));
  it.each(recorded)('says the same as the writer before it: %s', async (name) => {
    const { fileName, sheets, before } = JSON.parse(
      readFileSync(new URL(name, FIXTURES), 'utf8'),
      revive,
    );
    const made = await renderXlsx(sheets, fileName);
    expect(said(made.buffer)).toEqual(said(Buffer.from(before, 'base64')));
  });

  it('keeps every text as it was typed', async () => {
    const texts = [
      `a & b < c > d "e" 'f'`,
      '  blanks around  ',
      'two\nlines',
      'tab\there',
      'ગુજરાતી દાગીના',
      'हिन्दी ₹ 1,250',
      'ring 💍 👨‍👩‍👧',
      '=1+1',
      '+91 98765',
      '-5',
      '@SUM(A1)',
      '007',
      '000123',
      '1234567890123456789',
      ']]>',
      // Names every JavaScript object has: the package before this one wrote a broken cell for them.
      'constructor',
      '__proto__',
      'toString',
    ];
    expect(await readBack(texts)).toEqual(texts);
  });

  it('cuts a text at the 32,767 letters Excel takes, never through a pair', async () => {
    const most = 32_767;
    const long = 'x'.repeat(most);
    expect(await readBack([long, `${long}y`, `${long.slice(1)}💍`, `${long.slice(2)}💍z`])).toEqual(
      [long, long, long.slice(1), `${long.slice(2)}💍`],
    );
    // What XML forbids is not counted.
    expect(await readBack([`\u0000${long}`])).toEqual([long]);
  });

  it('leaves out what XML forbids and keeps the rest of the text', async () => {
    expect(
      await readBack([
        'a\u0000b\u0008c\u001fd',
        'x\ud800y',
        'x\udc00y',
        'p\uffffq\ufdd0r',
        'n\u007fm',
      ]),
    ).toEqual(['abcd', 'xy', 'xy', 'pqr', 'nm']);
  });

  it('writes numbers, dates, yes and no as such, and an empty cell not at all', async () => {
    const numbers = await sheetOf(column([-1.5, 0, '12.50', 1e21, null, ''], { type: 'number' }));
    expect(numbers.match(/<v>[^<]*<\/v>/g)!.slice(1)).toEqual(
      ['-1.5', '0', '12.5', '1e+21'].map((n) => `<v>${n}</v>`),
    );
    expect(numbers).toContain('<row r="6"/><row r="7"/>');
    const days = [new Date('2026-04-01T00:00:00Z'), '1900-03-01T00:00:00Z', '2026-04-01T12:00:00Z'];
    expect((await sheetOf(column(days, { type: 'date' }))).match(/<v>[\d.]+/g)!.slice(1)).toEqual(
      ['46113', '61', '46113.5'].map((n) => `<v>${n}`),
    );
    expect(await sheetOf(column([true, false], { type: 'boolean' }))).toMatch(
      /t="b"><v>1<.*t="b"><v>0</,
    );
  });

  it('takes any sheet name, an empty report and more columns than letters', async () => {
    const wide = Array.from({ length: 703 }, (_, i) => ({ header: `H${i}`, key: `k${i}` }));
    const file = await renderXlsx(
      [
        { name: 'A/b\\c?d*e[f]g:h & "x"', columns: wide, rows: [{ k0: 'first', k702: 'last' }] },
        { name: 'n'.repeat(40), columns: [{ header: 'H', key: 'h' }], rows: [] },
      ],
      'x',
    );
    const all = parts(file.buffer);
    expect(all['xl/workbook.xml']).toContain('name="A b c d e f g h &amp; &quot;x&quot;"');
    expect(all['xl/workbook.xml']).toContain(`name="${'n'.repeat(31)}"`);
    for (const cell of ['Z1', 'AA1', 'ZZ1', 'AAA1', 'AAA2'])
      expect(all['xl/worksheets/sheet1.xml']).toContain(`<c r="${cell}"`);
    expect(all['xl/worksheets/sheet2.xml']!.match(/<row /g)).toHaveLength(1);
  });

  it('carries the right check sum and length of every part', async () => {
    const { buffer } = await renderXlsx([column(['a', 'b'])], 'x');
    let at = buffer.readUInt32LE(buffer.length - 6);
    for (const part of Object.values(unzipSync(buffer))) {
      expect(buffer.readUInt32LE(at + 16)).toBe(crc32(part));
      expect(buffer.readUInt32LE(at + 24)).toBe(part.length);
      at += 46 + buffer.readUInt16LE(at + 28);
    }
    expect(at).toBe(buffer.length - 22);
  });

  it('lets the server work for others between two blocks of rows', async () => {
    const rows = Array.from({ length: 20_000 }, (_, n) => ({ a: `TAG${n}`, b: n }));
    const sheet: XlsxSheet = {
      name: 'S',
      columns: [
        { header: 'A', key: 'a' },
        { header: 'B', key: 'b', type: 'number' },
      ],
      rows,
    };
    // Which row was being read each time somebody else had a turn.
    let reading = 0;
    sheet.rows = rows.map((row, n) =>
      Object.defineProperty({ ...row }, 'a', { get: () => ((reading = n), row.a) }),
    );
    const turns = new Set<number>();
    let done = false;
    const other = () => {
      turns.add(reading);
      if (!done) setImmediate(other);
    };
    setImmediate(other);
    await renderXlsx([sheet], 'x');
    done = true;
    const stops = [...turns].sort((a, b) => a - b);
    const longest = Math.max(...stops.map((row, i) => row - (stops[i - 1] ?? 0)));
    expect(longest).toBeLessThan(5_000);
  });
});
