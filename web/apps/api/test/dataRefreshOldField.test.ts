import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OLD_FIELD_CLASSIFICATION,
  oldFieldSummary,
} from '../src/modules/utilities/dataRefreshOldField.js';

/**
 * Old Field (`btnFildUpdate2_Click`, MS_UPDATE.cs:9412-32332) classified statement by statement (D-REF-3, G48). The
 * list is orchestration/work/WP-D3/old-field-statements.jsonl, written by classify-old-field.py. This test keeps three
 * things true: the totals the operator reads equal the list, every listed statement sits at its cited desktop line,
 * and no statement is left without a class.
 */
const ROOT = resolve(__dirname, '../../../..');
const rows = readFileSync(
  resolve(ROOT, 'orchestration/work/WP-D3/old-field-statements.jsonl'),
  'utf8',
)
  .trim()
  .split('\n')
  .map(
    (line) =>
      JSON.parse(line) as {
        line: number;
        class: string;
        verb: string;
        table: string;
        reason: string;
        inWebSchema?: boolean;
        done?: string;
      },
  );
const count = (cls: string) => rows.filter((r) => r.class === cls).length;

describe('Old Field classification', () => {
  it('classifies every statement of the handler, once', () => {
    expect(rows).toHaveLength(OLD_FIELD_CLASSIFICATION.statements);
    expect(new Set(rows.map((r) => r.line)).size).toBe(rows.length);
    expect(rows.every((r) => r.line >= 9412 && r.line <= 32332)).toBe(true);
    expect(rows.every((r) => r.class && r.reason)).toBe(true);
  });

  it('matches the totals the operator reads', () => {
    const c = OLD_FIELD_CLASSIFICATION;
    expect(count('schema')).toBe(c.schema);
    expect(count('c')).toBe(c.catalogue);
    expect(count('b-book')).toBe(c.bookMetadata);
    expect(count('b-null')).toBe(c.emptyValueBackfills);
    expect(count('b-fix')).toBe(c.otherCorrections);
    expect(count('a-done')).toBe(c.repairedElsewhere);
    expect(count('read')).toBe(c.reads);
    expect(count('a')).toBe(c.needed);
    const named = c.schema + c.catalogue + c.bookMetadata + c.emptyValueBackfills;
    expect(named + c.otherCorrections + c.repairedElsewhere + c.reads + c.needed).toBe(
      c.statements,
    );
  });

  it('finds each statement at its line in the desktop source', () => {
    const source = readFileSync(
      resolve(ROOT, 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'),
      'latin1',
    ).split(/\r?\n/);
    for (const r of rows) {
      const text = source[r.line - 1] ?? '';
      expect(
        /ExeQuteDc\(|ExeQuteDcSave\(|OpenRecordSetDc\(|RsQry = "/.test(text),
        `line ${r.line}`,
      ).toBe(true);
    }
  });

  it('records the three repairs the web already has, and no repair it lacks', () => {
    const done = rows.filter((r) => r.class === 'a-done');
    expect(done.map((r) => [r.line, r.done])).toEqual([
      [21551, 'data-refresh-account'],
      [26201, 'data-refresh-field-update'],
      [27677, 'data-refresh-field-update'],
    ]);
    expect(rows.filter((r) => r.class === 'a')).toEqual([]);
  });

  it('tells the operator in plain words what the desktop button would do', () => {
    const text = oldFieldSummary().join('\n');
    expect(text).toContain('1,768 statements');
    expect(text).toContain('None of them needs a repair on data entered on the web');
    expect(text).not.toMatch(/MS_UPDATE|btnFildUpdate|classif|D-REF/i);
  });
});
