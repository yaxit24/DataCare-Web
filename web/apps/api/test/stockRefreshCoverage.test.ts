import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PRE_REFRESH,
  STOCK_BUILDERS,
  UNCHECKED_STATEMENTS,
  stockCoverage,
} from '../src/modules/utilities/stockRefreshCoverage.js';
import { STOCK_AREAS, STOCK_STATEMENTS } from '../src/modules/utilities/stockRefreshSpecs.js';

/**
 * The Stock check is PARTIAL, and this says by how much from the desktop source rather than from the check's own tables.
 * It reads `MS_UPDATE.cs` (the Stock button) and `Ac_Stock.cs` (the builders) and proves, in both directions, that the
 * coverage statement the screen shows leaves nothing out: every builder the button calls is listed once, in call order,
 * every builder the check claims is backed by statements that sit inside that builder, every INSERT of a claimed builder
 * is either checked or named as unchecked, every claim about a derived table is true of the builder's own text, and every
 * UPDATE the button runs before it rebuilds belongs to exactly one named correction the check does not apply.
 * A builder or a correction added to the desktop, or dropped from this list, fails here.
 */
const DIR = resolve(__dirname, '../../../../unified/src/csharp/DataCareNext');
const read = (file: string) => readFileSync(resolve(DIR, file), 'latin1').split(/\r?\n/);
const MS_UPDATE = read('MS_UPDATE.cs');
const AC_STOCK = read('Ac_Stock.cs');
const LITERAL = /"((?:[^"\\]|\\.)*)"/g;

/** The first and last line (1-based) of the Stock button and its helper `StockRefresh()` in MS_UPDATE.cs. */
function buttonRange(): { first: number; last: number } {
  const first = MS_UPDATE.findIndex((l) => l.includes('private void btnStock_Click')) + 1;
  const helper = MS_UPDATE.findIndex((l) => l.includes('private void StockRefresh()')) + 1;
  const next = MS_UPDATE.findIndex(
    (l, i) => i + 1 > helper && /^\t(private|public|protected|internal) /.test(l),
  );
  return { first, last: next }; // `next` is 0-based, so it is the last line of the helper
}

/** Method start lines of Ac_Stock.cs, ascending. */
const methodStarts = AC_STOCK.flatMap((line, index) => {
  const m = /public static void (\w+)\(/.exec(line);
  return m ? [{ name: m[1]!, line: index + 1 }] : [];
});
const rangeOf = (name: string) => {
  const at = methodStarts.findIndex((m) => m.name === name);
  return {
    from: methodStarts[at]!.line,
    to: (methodStarts[at + 1]?.line ?? AC_STOCK.length + 1) - 1,
  };
};

/** `INSERT INTO MAIN_STOCK` statements of one builder, by the line of their `ExeQuteDc` call. */
function insertLines(name: string, target = 'MAIN_STOCK'): number[] {
  const { from, to } = rangeOf(name);
  const out: number[] = [];
  let pieces: string[] = [];
  for (let n = from; n <= to; n++) {
    const line = AC_STOCK[n - 1]!;
    for (const m of line.matchAll(LITERAL)) pieces.push(m[1]!);
    if (line.includes('ExeQuteDc(') || line.includes('ExeQuteDcSave(')) {
      if (new RegExp(`INSERT INTO ${target}\\b`, 'i').test(pieces.join(''))) out.push(n);
      pieces = [];
    }
  }
  return out;
}

describe('the Stock button against the coverage statement', () => {
  const { first, last } = buttonRange();

  it('lists every builder the button calls, once, in call order, at the line of the call', () => {
    const called: Array<{ name: string; call: number }> = [];
    for (let n = first; n <= last; n++) {
      const m = /Ac_Stock\.(\w+)\(/.exec(MS_UPDATE[n - 1]!);
      if (m) called.push({ name: m[1]!, call: n });
    }
    expect(called.length).toBeGreaterThanOrEqual(70);
    expect(STOCK_BUILDERS.map((b) => ({ name: b.name, call: b.call }))).toEqual(called);
  });

  it("points at each builder's method in Ac_Stock.cs", () => {
    for (const b of STOCK_BUILDERS)
      expect(AC_STOCK[b.line - 1], b.name).toMatch(new RegExp(`public static void ${b.name}\\(`));
  });

  it('checks a builder only if statements inside that builder are in the area it names', () => {
    const checked = STOCK_BUILDERS.filter((b) => b.coverage === 'checked');
    expect(checked).toHaveLength(13);
    for (const b of checked) {
      expect(
        STOCK_AREAS.map((a) => a.id),
        b.name,
      ).toContain(b.area);
      const { from, to } = rangeOf(b.name);
      const inside = STOCK_STATEMENTS.filter((s) => {
        const line = Number(/^Ac_Stock\.cs:(\d+) /.exec(s.desktop)![1]);
        return line >= from && line <= to;
      });
      expect(inside.length, `${b.name} has no statement in the check`).toBeGreaterThan(0);
      for (const s of inside) expect(s.area, `${b.name} ${s.id}`).toBe(b.area);
    }
  });

  it('puts every statement of the check inside a builder that is claimed as checked', () => {
    for (const s of STOCK_STATEMENTS) {
      const line = Number(/^Ac_Stock\.cs:(\d+) /.exec(s.desktop)![1]);
      const owner = STOCK_BUILDERS.find((b) => {
        const { from, to } = rangeOf(b.name);
        return line >= from && line <= to;
      });
      expect(owner?.coverage, `${s.area}/${s.id} at Ac_Stock.cs:${line}`).toBe('checked');
      expect(owner?.area).toBe(s.area);
    }
  });

  it('leaves out no INSERT of a checked builder except the ones it names', () => {
    const cited = new Set(
      STOCK_STATEMENTS.map((s) => Number(/^Ac_Stock\.cs:(\d+) /.exec(s.desktop)![1])),
    );
    for (const b of STOCK_BUILDERS.filter((x) => x.coverage === 'checked')) {
      const left = insertLines(b.name).filter((line) => !cited.has(line));
      const named = UNCHECKED_STATEMENTS.filter((u) => u.builder === b.name).flatMap((u) => [
        ...u.lines,
      ]);
      expect(left, `${b.name}: INSERT statements with no check`).toEqual(named);
    }
    // And a name in the list is a real INSERT of that builder.
    for (const u of UNCHECKED_STATEMENTS)
      for (const line of u.lines) expect(insertLines(u.builder)).toContain(line);
  });

  it('says what a derived-table builder fills, and what the others write, from the builder itself', () => {
    for (const b of STOCK_BUILDERS) {
      if (b.coverage === 'derived-table') {
        expect(insertLines(b.name), `${b.name} writes no MAIN_STOCK row`).toEqual([]);
        expect(insertLines(b.name, b.table!).length, `${b.name} fills ${b.table}`).toBeGreaterThan(
          0,
        );
      } else {
        expect(insertLines(b.name).length, `${b.name} writes MAIN_STOCK`).toBeGreaterThan(0);
      }
    }
  });

  it('counts 74 builders, 13 checked, 25 filling derived tables and 36 not built', () => {
    expect(STOCK_BUILDERS).toHaveLength(74);
    const by = (c: string) => STOCK_BUILDERS.filter((b) => b.coverage === c).length;
    expect([by('checked'), by('derived-table'), by('not-built')]).toEqual([13, 25, 36]);
    const coverage = stockCoverage();
    expect(coverage.builders).toEqual({ total: 74, checked: 13, notChecked: 61 });
    // 61 builders and the one branch of a checked builder.
    expect(coverage.notChecked).toHaveLength(62);
    expect(coverage.notChecked.at(-1)).toMatchObject({ reason: 'branch' });
  });

  it('names every UPDATE the button runs before it rebuilds, each in exactly one group', () => {
    const lastBuilder = STOCK_BUILDERS.at(-1)!.call;
    const updates: number[] = [];
    for (let n = first; n <= lastBuilder; n++)
      if (MS_UPDATE[n - 1]!.includes('"UPDATE ')) updates.push(n);
    const grouped = PRE_REFRESH.flatMap((g) => [...g.lines]);
    expect(new Set(grouped).size, 'a line is in two groups').toBe(grouped.length);
    expect([...grouped].sort((a, b) => a - b)).toEqual(updates);
    expect(PRE_REFRESH.length).toBeGreaterThan(5);
    for (const g of PRE_REFRESH) expect(new Set(g.lines).size).toBe(g.lines.length);
  });

  it('words every title the operator reads in plain terms, with no source or table names', () => {
    const coverage = stockCoverage();
    const shown = [
      ...coverage.notChecked.map((n) => n.title),
      ...coverage.preRefresh.map((g) => g.title),
    ];
    expect(shown.length).toBeGreaterThan(70);
    for (const text of shown)
      expect(text, text).not.toMatch(
        /builder|_Stk|_Lot\b|Ac_Stock|MS_UPDATE|\.cs\b|MAIN_STOCK|LOT_DETL|DM_DATA|DM_KR_DATA|BAR_DETL|SL_DETL/i,
      );
  });

  it('lets no correction go unlisted on the result the operator reads', () => {
    const coverage = stockCoverage();
    expect(coverage.preRefresh.map((g) => g.id)).toEqual(PRE_REFRESH.map((g) => g.id));
    expect(coverage.preRefresh.reduce((n, g) => n + g.statements, 0)).toBe(
      PRE_REFRESH.flatMap((g) => [...g.lines]).length,
    );
    // The missing-fine-weight rows are listed by the preview; the correction itself is still not applied.
    expect(coverage.preRefresh.filter((g) => g.listed).map((g) => g.id)).toEqual(['fine-weight']);
  });
});
