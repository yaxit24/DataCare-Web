import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OLD_FIELD_PROVISIONED } from '../src/modules/ops/oldFieldProvision.js';
import { DESKTOP_COLUMN_DEFAULTS } from '../src/modules/posting/desktopColumnDefaults.js';
import { OLD_FIELD_DATA_STATEMENTS } from '../src/modules/utilities/dataRefreshOldField.js';
import { OLD_FIELD_DATA, planOf } from '../src/modules/utilities/oldFieldScan.js';

/**
 * WP-D6 (G48): the verdict of every Old Field data statement (`MS_UPDATE.cs:9412-32332`), with its evidence, in
 * orchestration/work/WP-D3/old-field-statements.jsonl. Each of the 424 statements that touch data or add starting rows
 * (and the three repairs) says "implemented" (by which web code), "not-needed" (why) or "desktop-noop" (it changes
 * nothing on the desktop either); "open" is allowed only for the statements the plan row G48 names as left. What a
 * verdict claims of the source is checked here; what it claims of a new company's data, in oldFieldFresh.db.test.ts.
 */
const ROOT = resolve(__dirname, '../../../..');
interface Row {
  line: number;
  class: string;
  table: string;
  verdict?: string;
  basis?: string;
  evidence?: string;
  by?: number;
  gate?: number;
}
const rows: Row[] = readFileSync(
  resolve(ROOT, 'orchestration/work/WP-D3/old-field-statements.jsonl'),
  'utf8',
)
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as Row);
const DATA = new Set(['b-book', 'b-null', 'b-fix', 'seed-master', 'a-done', 'a-admin']);
const data = rows.filter((r) => DATA.has(r.class));
const source = readFileSync(
  resolve(ROOT, 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'),
  'latin1',
).split(/\r?\n/);
const plan = readFileSync(resolve(ROOT, 'orchestration/LITE-FINISH-PLAN.md'), 'utf8');
const sqlOf = (line: number) => OLD_FIELD_DATA.find((s) => s.line === line)!.sql;

/** The bases each verdict may give. */
const BASES: Record<string, readonly string[]> = {
  implemented: [
    'provision',
    'seed',
    'insert-default',
    'role-account',
    'field-update',
    'clearing-dates',
    'book-template',
  ],
  'not-needed': [
    'absent',
    'superseded',
    'insert-default',
    'schema-default',
    'provisioned',
    'seed',
    'role-seed',
    'web-writer',
    'desktop-writer',
    'no-writer',
    'no-reader',
    'harmless',
    'adaptation',
  ],
  'desktop-noop': ['invalid', 'gated', 'null-to-null'],
  open: ['open'],
};

/** `UPDATE T SET C = v WHERE ...`: the target, the columns set and the WHERE text, as the desktop wrote them. */
const parts = (line: number) => {
  const p = planOf(OLD_FIELD_DATA.find((s) => s.line === line)!);
  if (p.kind !== 'update') throw new Error(`MS_UPDATE.cs:${line} is not an UPDATE`);
  return {
    plan: p,
    where: sqlOf(line)
      .replace(/^.*?\bWHERE\b/i, '')
      .trim(),
  };
};

describe('Old Field verdicts (G48)', () => {
  it('gives every data statement a verdict, a basis its verdict allows and evidence that cites its source', () => {
    expect(data).toHaveLength(OLD_FIELD_DATA_STATEMENTS);
    expect(data.filter((r) => !['a-done', 'a-admin'].includes(r.class))).toHaveLength(424);
    const missing = data.filter(
      (r) => !r.verdict || !BASES[r.verdict]?.includes(r.basis ?? '') || !r.evidence?.trim(),
    );
    expect(missing.map((r) => [r.line, r.verdict, r.basis])).toEqual([]);
    // Evidence names a web file or a desktop line, never only an opinion.
    for (const r of data)
      expect(r.evidence, `MS_UPDATE.cs:${r.line}`).toMatch(
        /\.(ts|tsx|json|md|cs|prisma)\b|MS_UPDATE\.cs:\d+/,
      );
    // Only the data statements carry one.
    expect(rows.filter((r) => !DATA.has(r.class) && r.verdict).map((r) => r.line)).toEqual([]);
  });

  it('leaves open only what the plan row G48 names as left', () => {
    const open = data.filter((r) => r.verdict === 'open').map((r) => r.line);
    const row = plan
      .split('\n')
      .find((l) => l.startsWith('| [ ] G48 ') || l.startsWith('| [x] G48 '))!;
    expect(row, 'plan row G48').toBeDefined();
    if (open.length) {
      expect(row.startsWith('| [ ] G48 '), 'G48 stays open while a statement is open').toBe(true);
      for (const line of open) expect(row, `G48 names :${line}`).toContain(`:${line}`);
    }
  });

  it('runs on a new company exactly the statements whose verdict is "implemented by provisioning"', () => {
    const provisioned = data
      .filter((r) => r.verdict === 'implemented' && r.basis === 'provision')
      .map((r) => r.line);
    // :27677 is Field Update's own statement; provisioning runs it on the accounts it creates as well.
    expect([...OLD_FIELD_PROVISIONED].sort((a, b) => a - b)).toEqual(
      [...provisioned, 27677].sort((a, b) => a - b),
    );
    // Each is a plain UPDATE of the company's books, groups or accounts, in the desktop's order.
    expect([...OLD_FIELD_PROVISIONED]).toEqual([...OLD_FIELD_PROVISIONED].sort((a, b) => a - b));
    for (const line of OLD_FIELD_PROVISIONED) {
      const { plan: p } = parts(line);
      expect(p.from, `MS_UPDATE.cs:${line}`).toBeNull();
      expect(sqlOf(line), `MS_UPDATE.cs:${line}`).not.toMatch(/\{(LC|YEAR|OPENING)\}/);
    }
  });

  it('calls a statement superseded only when a later one sets the same columns of the same rows', () => {
    for (const r of data.filter((x) => x.basis === 'superseded')) {
      expect(r.by, `MS_UPDATE.cs:${r.line}`).toBeGreaterThan(r.line);
      const a = parts(r.line);
      const b = parts(r.by!);
      expect([b.plan.table, b.where], `MS_UPDATE.cs:${r.line} by :${r.by}`).toEqual([
        a.plan.table,
        a.where,
      ]);
      const later = new Set(b.plan.sets.map((s) => s.column));
      for (const s of a.plan.sets) expect(later.has(s.column), `${r.line} ${s.column}`).toBe(true);
    }
  });

  it('calls a statement desktop-noop only when SQL Server refuses it, it is gated, or it sets NULL where NULL is', () => {
    for (const r of data.filter((x) => x.verdict === 'desktop-noop')) {
      const statement = OLD_FIELD_DATA.find((s) => s.line === r.line)!;
      if (r.basis === 'invalid') expect(planOf(statement).kind, `${r.line}`).toBe('invalid');
      if (r.basis === 'null-to-null')
        expect(statement.sql, `${r.line}`).toMatch(
          /^UPDATE \w+ SET (\w+) = null WHERE \1 Is NULL$/i,
        );
      if (r.basis === 'gated') {
        // The gate is the `if` of a registration serial or manufacturing type a few lines above, whose block holds the
        // statement: no other condition between them.
        expect(r.gate, `${r.line}`).toBeLessThan(r.line);
        expect(r.line - r.gate!, `${r.line}`).toBeLessThan(60);
        expect(source[r.gate! - 1], `${r.line}`).toMatch(/if \(.*(SSRegSrNo|MsMfgType)/);
        const between = source.slice(r.gate!, r.line - 1).filter((l) => /^\s*if \(/.test(l));
        expect(between, `${r.line}`).toEqual([]);
        expect(r.evidence, `${r.line}`).toContain(`MS_UPDATE.cs:${r.gate}`);
      }
    }
  });

  it('rests an insert-default verdict on a column the web writer never leaves NULL', () => {
    for (const r of data.filter((x) => x.basis === 'insert-default')) {
      const { plan: p, where } = parts(r.line);
      const nullColumns = [...where.matchAll(/(\w+)\s+IS\s+NULL/gi)].map((m) => m[1]!);
      expect(nullColumns.length, `MS_UPDATE.cs:${r.line}`).toBeGreaterThan(0);
      const defaults = DESKTOP_COLUMN_DEFAULTS[p.table] ?? {};
      for (const c of nullColumns)
        expect(defaults[c], `MS_UPDATE.cs:${r.line} ${p.table}.${c}`).toBeDefined();
      // "implemented": the default IS the value the statement fills.
      if (r.verdict === 'implemented') {
        const [set] = p.sets;
        const filled =
          set!.value.k === 'num'
            ? Number(set!.value.v)
            : set!.value.k === 'str'
              ? set!.value.v
              : null;
        expect(defaults[set!.column], `MS_UPDATE.cs:${r.line}`).toBe(filled);
      }
    }
  });
});
