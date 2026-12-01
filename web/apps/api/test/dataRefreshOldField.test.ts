import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OLD_FIELD_CLASSIFICATION,
  OLD_FIELD_NOT_CHECKED,
  oldFieldSummary,
} from '../src/modules/utilities/dataRefreshOldField.js';
import { dataRefreshOperationIds } from '../src/modules/utilities/dataRefreshOps.js';
import { getRepair, undoAdapterFor } from '../src/modules/utilities/dataRepair.js';
import '../src/modules/utilities/dataRepairOps.js';

/**
 * Old Field (`btnFildUpdate2_Click`, MS_UPDATE.cs:9412-32332) sorted statement by statement (D-REF-3, G48). The list is
 * orchestration/work/WP-D3/old-field-statements.jsonl, written by classify-old-field.py. The sorting is by each
 * statement's own verb and table, so this test proves what a class says from the statement itself, and it proves that
 * the three statements said to be repaired by the web ARE those statements, by reading the desktop source and the
 * registry. Nothing here claims the web needs none of the repairs: the 424 statements that touch data are "not
 * checked", and the operator is told so.
 */
const ROOT = resolve(__dirname, '../../../..');
interface Row {
  line: number;
  class: string;
  verb: string;
  table: string;
  reason: string;
  sql: string;
  inWebSchema?: boolean;
  done?: string;
  same_as?: number;
}
const rows: Row[] = readFileSync(
  resolve(ROOT, 'orchestration/work/WP-D3/old-field-statements.jsonl'),
  'utf8',
)
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as Row);
const count = (cls: string) => rows.filter((r) => r.class === cls).length;
const source = readFileSync(
  resolve(ROOT, 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'),
  'latin1',
).split(/\r?\n/);

/** The SQL of one desktop line as the classifier reads it: its string pieces joined, blanks collapsed. */
const sqlAt = (line: number): string =>
  [...(source[line - 1] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)]
    .map((m) => m[1])
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

const DDL = new Set([
  'ALTER TABLE',
  'CREATE TABLE',
  'CREATE INDEX',
  'CREATE UNIQUE',
  'DROP TABLE',
  'DROP INDEX',
  'DROP',
  'EXEC',
  'TRUNCATE TABLE',
]);
const CATALOGUE = new Set([
  'COL_MAST',
  'MENU_DATA',
  'USER_MAST',
  'PRINT_MAST',
  'USER_SET',
  'WEIGHT_MAST',
  'FORM_DATA',
  'MENU_MAST',
]);
const BOOKS = new Set(['BOOK_DATA', 'BOOK_DETL', 'BOOK_IDTL']);
const MASTER_SEED = new Set(['ITEM_MAST', 'AC_MAST', 'PRODUCT_MAST', 'TAX_MAST']);

describe('Old Field sorting', () => {
  it('sorts every statement of the handler, once', () => {
    expect(rows).toHaveLength(OLD_FIELD_CLASSIFICATION.statements);
    expect(new Set(rows.map((r) => r.line)).size).toBe(rows.length);
    expect(rows.every((r) => r.line >= 9412 && r.line <= 32332)).toBe(true);
    expect(rows.every((r) => r.class && r.reason)).toBe(true);
    // No class that claims the web needs, or lacks, nothing: those two were retired with the claim.
    expect(new Set(rows.map((r) => r.class))).toEqual(
      new Set([
        'structure',
        'read',
        'seed',
        'seed-master',
        'b-book',
        'b-null',
        'b-fix',
        'a-done',
        'a-admin',
      ]),
    );
  });

  it('matches the totals the operator reads', () => {
    const c = OLD_FIELD_CLASSIFICATION;
    expect(count('structure')).toBe(c.structure);
    expect(count('read')).toBe(c.reads);
    expect(count('seed')).toBe(c.seeds);
    expect(count('seed-master')).toBe(c.masterSeeds);
    expect(count('b-book')).toBe(c.bookMetadata);
    expect(count('b-null')).toBe(c.emptyValueBackfills);
    expect(count('b-fix')).toBe(c.otherCorrections);
    expect(count('a-done')).toBe(c.repairedHere);
    expect(count('a-admin')).toBe(c.repairedByAdministrator);
    expect(
      c.structure +
        c.reads +
        c.seeds +
        c.masterSeeds +
        c.bookMetadata +
        c.emptyValueBackfills +
        c.otherCorrections +
        c.repairedHere +
        c.repairedByAdministrator,
    ).toBe(c.statements);
    expect(OLD_FIELD_NOT_CHECKED).toBe(
      count('seed-master') + count('b-book') + count('b-null') + count('b-fix'),
    );
  });

  it('finds each statement at its line in the desktop source, with the SQL the list quotes', () => {
    for (const r of rows) {
      const text = source[r.line - 1] ?? '';
      expect(
        /ExeQuteDc\(|ExeQuteDcSave\(|OpenRecordSetDc\(|RsQry = "/.test(text),
        `line ${r.line}`,
      ).toBe(true);
      // The list keeps the first 300 characters of the statement.
      expect(sqlAt(r.line).slice(0, 300), `line ${r.line}`).toBe(r.sql);
    }
  });

  it('says only what each class means of the statement itself', () => {
    for (const r of rows) {
      const verb = r.sql.toUpperCase().match(/^(\w+(?: \w+)?)/)?.[1] ?? '';
      switch (r.class) {
        case 'structure':
          expect(DDL.has(r.verb), `${r.line} ${r.sql}`).toBe(true);
          break;
        case 'read':
          expect(r.sql.toUpperCase(), `${r.line}`).toMatch(/^SELECT /);
          break;
        case 'seed':
          expect(CATALOGUE.has(r.table) || BOOKS.has(r.table), `${r.line} ${r.table}`).toBe(true);
          if (BOOKS.has(r.table)) expect(r.verb, `${r.line}`).not.toBe('UPDATE');
          break;
        case 'seed-master':
          expect(r.verb).toBe('INSERT INTO');
          expect(MASTER_SEED.has(r.table), `${r.line} ${r.table}`).toBe(true);
          break;
        case 'b-book':
          expect([r.verb, BOOKS.has(r.table)], `${r.line}`).toEqual(['UPDATE', true]);
          break;
        case 'b-null':
          expect(r.sql, `${r.line}`).toMatch(/^UPDATE .* SET .* WHERE .* IS NULL/i);
          break;
        case 'b-fix':
          expect(verb, `${r.line}`).toMatch(/^(UPDATE|DELETE|INSERT)/);
          break;
        default:
          break;
      }
    }
  });

  it('names a repair of the web only when the statement IS that repair, and the web really has it', () => {
    const here = rows.filter((r) => r.class === 'a-done');
    expect(here.map((r) => [r.line, r.done, r.same_as])).toEqual([
      [26201, 'data-refresh-field-update', 7214],
      [27677, 'data-refresh-field-update', 8608],
    ]);
    // The very statement of Field Update, at the desktop line it cites.
    for (const r of here) expect(r.sql, `${r.line}`).toBe(sqlAt(r.same_as!).slice(0, 300));
    // The web applies it on this screen, and can undo it.
    const field = getRepair('data-refresh-field-update');
    expect(field.applyAvailable).not.toBe(false);
    expect(undoAdapterFor('data-refresh-field-update')).toBeDefined();
    expect(dataRefreshOperationIds()).toContain('data-refresh-field-update');

    // CLR_DATE: the web has it only in the administrator's console, and that statement is the one it cites.
    const [admin] = rows.filter((r) => r.class === 'a-admin');
    expect(admin).toMatchObject({ line: 21551, done: 'ledger-normalise' });
    expect(getRepair('ledger-normalise').desktopSource).toBe('MS_UPDATE.cs:2334-2350');
    const cited = source
      .slice(2333, 2350)
      .map((_, i) => sqlAt(2334 + i))
      .find((sql) => /^UPDATE CASH_DATA SET CLR_DATE = VCH_DATE/i.test(sql));
    expect(cited?.toUpperCase()).toBe(admin!.sql.toUpperCase());
    expect(dataRefreshOperationIds(), 'it is not on the Data Refresh screen').not.toContain(
      'ledger-normalise',
    );
  });

  it('does not tell the operator that nothing is needed, and says what has not been checked', () => {
    const text = oldFieldSummary().join('\n');
    expect(text).toContain('1,768 statements');
    expect(text).toContain(
      `${OLD_FIELD_NOT_CHECKED} statements have not been checked against your data`,
    );
    expect(text).toContain('has not checked your data');
    expect(text).not.toMatch(/none of (them|it)|needs? no|no repair|cannot occur|not needed/i);
    expect(text).not.toMatch(/MS_UPDATE|btnFildUpdate|classif|D-REF/i);
  });
});
