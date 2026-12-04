import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  oldFieldCheckOf,
  oldFieldSummaryOf,
  tableWords,
} from '../src/modules/utilities/oldFieldOperation.js';
import { OLD_FIELD_DATA, planOf, tokenize } from '../src/modules/utilities/oldFieldScan.js';

/**
 * The Old Field statements the web checks its data against are the desktop's (WP-D3F, G109). This reads `MS_UPDATE.cs`
 * and the sorting WP-D3 made of it (`orchestration/work/WP-D3/old-field-statements.jsonl`) and proves that the list is
 * exactly the 427 statements that change or add business rows, each the text at its line with the values the desktop
 * splices in named; that every one is read by the parser, except the ones SQL Server would refuse too; and that the
 * reading keeps each statement's table, columns, values and condition.
 */
const ROOT = resolve(__dirname, '../../../..');
const SOURCE = readFileSync(
  resolve(ROOT, 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'),
  'latin1',
).split(/\r?\n/);
const SORTED = readFileSync(
  resolve(ROOT, 'orchestration/work/WP-D3/old-field-statements.jsonl'),
  'utf8',
)
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l) as { line: number; class: string; sql: string });
const DATA_CLASSES = new Set(['b-book', 'b-null', 'b-fix', 'seed-master', 'a-done', 'a-admin']);

/** The statement at a line, the spliced values named as the list names them. */
function statementAt(line: number): string {
  let text = SOURCE[line - 1]!;
  text = text.slice(text.indexOf('"'));
  const values: Array<[RegExp, string]> = [
    [/DC_Main\.MCo_code/, '{CO}'],
    [/DC_Main\.MLc_code/, '{LC}'],
    [/DC_Main\.MCo_year/, '{YEAR}'],
    [/Strings\.Format\(\(object\)DC_Main\.MOp_dt, "MM\/dd\/yyyy"\)/, '{OPENING}'],
  ];
  for (const [pattern, name] of values)
    text = text.replace(new RegExp(`"\\s*\\+\\s*${pattern.source}\\s*\\+\\s*"`, 'g'), name);
  return [...text.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
    .map((m) => m[1])
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('Old Field statements against MS_UPDATE.cs', () => {
  it('lists exactly the 427 statements that change or add business rows, in source order', () => {
    const wanted = SORTED.filter((r) => DATA_CLASSES.has(r.class));
    expect(OLD_FIELD_DATA.map((s) => [s.line, s.cls])).toEqual(
      wanted.map((r) => [r.line, r.class]),
    );
    expect(OLD_FIELD_DATA).toHaveLength(427);
  });

  it('quotes each statement as the desktop runs it, at its line', () => {
    for (const s of OLD_FIELD_DATA)
      expect(s.sql, `MS_UPDATE.cs:${s.line}`).toBe(statementAt(s.line));
  });

  it('reads every statement but those SQL Server refuses as well', () => {
    const invalid = OLD_FIELD_DATA.filter((s) => planOf(s).kind === 'invalid');
    // :23431 lacks the comma between "MAIN_BOOK = 'TOUR ORDER'" and "AC_CODE = ..." (a syntax error on SQL Server).
    expect(invalid.map((s) => s.line)).toEqual([23431]);
    expect(invalid[0]!.sql).toMatch(/MAIN_BOOK = '[^']*' AC_CODE = /);
  });

  it("keeps a statement's table, columns, values and condition", () => {
    const plan = (line: number) => planOf(OLD_FIELD_DATA.find((s) => s.line === line)!);
    // A back-fill of an empty value.
    expect(plan(17205)).toEqual({
      kind: 'update',
      table: 'RATE_CUT_ISU',
      alias: null,
      sets: [{ column: 'HM_FINE', value: { k: 'num', v: '0' } }],
      from: null,
      where: { k: 'isnull', e: { k: 'col', alias: null, name: 'HM_FINE' }, not: false },
    });
    // Book settings by MAIN_BOOK.
    const book = plan(16370);
    expect(book).toMatchObject({
      kind: 'update',
      table: 'BOOK_DATA',
      sets: [
        { column: 'BOOK_TBL_NAME', value: { k: 'str', v: 'BAR_DATA' } },
        { column: 'BOOK_TBL_DETL', value: { k: 'str', v: 'BAR_DETL' } },
      ],
      where: { k: 'in', e: { k: 'col', name: 'MAIN_BOOK' } },
    });
    // An UPDATE ... FROM that names the table it updates by an alias.
    expect(plan(28507)).toMatchObject({
      kind: 'update',
      table: 'PR_DETL',
      alias: 'A',
      sets: [{ column: 'PR_CODE', value: { k: 'col', alias: 'B', name: 'PR_CODE' } }],
      from: { table: 'ITEM_MAST', alias: 'B' },
    });
    // One that names it twice, and the company the desktop splices in.
    expect(plan(18327)).toMatchObject({
      table: 'RATE_CUT_ISU',
      from: { table: 'RATE_CUT_DATA', alias: 'B' },
    });
    expect(JSON.stringify(plan(18327))).toContain('{"k":"ph","v":"CO"}');
    // A starting row.
    expect(plan(19032)).toMatchObject({
      kind: 'insert',
      table: 'AC_MAST',
      values: { CO_CODE: { k: 'ph', v: 'CO' }, AC_CODE: { k: 'str', v: '00088' } },
    });
    // The cash clearing date and the Field Update repairs are among them.
    expect(plan(21551)).toMatchObject({ table: 'CASH_DATA', sets: [{ column: 'CLR_DATE' }] });
    expect(plan(27677)).toMatchObject({ table: 'AC_MAST', sets: [{ column: 'DEFAULTER_AC' }] });
  });

  it('quotes text and splits nothing it should not', () => {
    expect(tokenize("SET A = 'it''s' WHERE B IN ('X','Y') AND C <= .5")).toEqual([
      { t: 'id', v: 'SET' },
      { t: 'id', v: 'A' },
      { t: 'op', v: '=' },
      { t: 'str', v: "it's" },
      { t: 'id', v: 'WHERE' },
      { t: 'id', v: 'B' },
      { t: 'id', v: 'IN' },
      { t: 'op', v: '(' },
      { t: 'str', v: 'X' },
      { t: 'op', v: ',' },
      { t: 'str', v: 'Y' },
      { t: 'op', v: ')' },
      { t: 'id', v: 'AND' },
      { t: 'id', v: 'C' },
      { t: 'op', v: '<=' },
      { t: 'num', v: '.5' },
    ]);
  });
});

describe('what the operator reads', () => {
  const results = OLD_FIELD_DATA.map((s) => ({
    line: s.line,
    cls: s.cls,
    table: planOf(s).table,
    status: s.line === 17205 || s.line === 21551 ? ('changes' as const) : ('clean' as const),
    rows: s.line === 17205 ? 3 : s.line === 21551 ? 2 : 0,
  }));

  it('says what would change, in plain words, with no table or source names', () => {
    const check = oldFieldCheckOf(results);
    expect(check.counts).toMatchObject({ changes: 2, clean: 425 });
    const text = oldFieldSummaryOf(check);
    expect(text[0]).toContain('427 of them change or add business records');
    expect(text.join('\n')).toContain('2 of them would make 5 change(s) to records of your data');
    expect(text.join('\n')).toContain('2 cash and bank voucher line(s) have no clearing date');
    expect(text).toContain('Wholesale lines: 3 row(s), empty values the desktop fills in');
    for (const line of text)
      expect(line, line).not.toMatch(/MS_UPDATE|btnFildUpdate|\.cs\b|[A-Z]+_[A-Z_]+|classif/);
  });

  it('never tells the operator that nothing is needed when something would change', () => {
    const text = oldFieldSummaryOf(oldFieldCheckOf(results)).join('\n');
    expect(text).not.toMatch(/none of them would change|nothing is needed|not needed/i);
  });

  it('has a plain name for every table a statement changes', () => {
    for (const s of OLD_FIELD_DATA) {
      const table = planOf(s).table;
      expect(tableWords(table), `${s.line} ${table}`).not.toBe('Other records');
    }
  });
});
