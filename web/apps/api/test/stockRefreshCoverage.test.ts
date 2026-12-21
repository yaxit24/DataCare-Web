import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECK_STATEMENTS } from '../src/modules/utilities/stockRefresh.js';
import { CORRECTIONS, FIXED_LINES } from '../src/modules/utilities/stockRefreshCorrections.js';
import {
  OTHER_BOOKS,
  PRE_REFRESH,
  STOCK_BUILDERS,
  UNCHECKED_STATEMENTS,
  stockCoverage,
} from '../src/modules/utilities/stockRefreshCoverage.js';
import {
  LITE_BOOKLESS_TABLES,
  LITE_MAIN_BOOKS,
  LITE_STOCK_MENUS,
} from '../src/modules/utilities/stockRefreshLite.js';
import { STOCK_AREAS } from '../src/modules/utilities/stockRefreshSpecs.js';

/**
 * The Stock check covers every builder of a voucher type the Lite edition makes, and this proves it from the desktop
 * source rather than from the check's own tables. It reads `MDI_FORM.cs` (which book each Lite menu opens),
 * `MS_UPDATE.cs` (the Stock button) and `Ac_Stock.cs` (the builders) and proves, in both directions, that every builder
 * the button calls is listed once, in call order; that every INSERT of a builder reading a Lite voucher type is a
 * statement of the check; that no builder listed as not checked reads one; and that every UPDATE the button runs
 * before (and after) it rebuilds is named with what the check does with it. A builder, statement or correction added
 * to the desktop, or dropped from these lists, fails here.
 */
const DIR = resolve(__dirname, '../../../../unified/src/csharp/DataCareNext');
const read = (file: string) => readFileSync(resolve(DIR, file), 'latin1').split(/\r?\n/);
const MS_UPDATE = read('MS_UPDATE.cs');
const AC_STOCK = read('Ac_Stock.cs');
const MDI_FORM = read('MDI_FORM.cs');
const MENUS = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../docs/handbook/menu-editions.json'), 'utf8'),
) as { menus: Array<{ menu: string; edition: string; visible: boolean }> };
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

interface DesktopInsert {
  line: number;
  target: string;
  /** The source table, alias A (the stone statements name the line D first). */
  table: string;
  /** The MAIN_BOOK or BOOK_NAME values its WHERE selects, empty when it selects none. */
  books: string[];
}

/** The INSERT statements of one builder, by the line of their `ExeQuteDc` call. */
function insertsOf(name: string): DesktopInsert[] {
  const { from, to } = rangeOf(name);
  const out: DesktopInsert[] = [];
  let pieces: string[] = [];
  for (let n = from; n <= to; n++) {
    const line = AC_STOCK[n - 1]!;
    for (const m of line.matchAll(LITERAL)) pieces.push(m[1]!);
    if (line.includes('ExeQuteDc(') || line.includes('ExeQuteDcSave(')) {
      const sql = pieces.join('').replace(/\s+/g, ' ');
      pieces = [];
      const target = /INSERT INTO (\w+)/i.exec(sql)?.[1];
      if (!target) continue;
      const from = sql.slice(sql.search(/ FROM /i));
      const table = /(\w+)\s+AS\s+A\b/i.exec(from)![1]!;
      const books = [
        ...from.matchAll(/(?:B\.MAIN_BOOK|A\.BOOK_NAME) (?:IN \(([^)]*)\)|= '([^']*)')/g),
      ].flatMap((m) => [...(m[1] ?? `'${m[2]}'`).matchAll(/'([^']*)'/g)].map((x) => x[1]!));
      out.push({ line: n, target, table, books: [...new Set(books)] });
    }
  }
  return out;
}
const lineOf = (desktop: string) => Number(/^Ac_Stock\.cs:(\d+) /.exec(desktop)![1]);
/** A statement reads a Lite voucher type: a Lite book, or the Item Opening lines (which take no book). */
const readsLite = (s: DesktopInsert) =>
  s.books.some((b) => LITE_MAIN_BOOKS.has(b)) ||
  (s.books.length === 0 && LITE_BOOKLESS_TABLES.has(s.table));

describe('the voucher types the Lite edition makes', () => {
  it('takes each from the book help of a Lite menu in MDI_FORM.cs', () => {
    const lite = new Set(
      MENUS.menus.filter((m) => m.edition === 'L' && m.visible).map((m) => m.menu),
    );
    expect(lite.size).toBe(49);
    for (const m of LITE_STOCK_MENUS) {
      expect(lite.has(m.menu), `${m.menu} is a Lite menu`).toBe(true);
      expect(MDI_FORM[m.dispatch - 1], m.menu).toContain(`case "${m.menu}":`);
      // The first book help of the case, before the next case.
      const end = MDI_FORM.findIndex((l, i) => i >= m.dispatch && /^\t+case "/.test(l));
      const help = MDI_FORM.slice(m.dispatch, end)
        .map((l) => /CurBookHelp\("([^"]+)"\)/.exec(l)?.[1])
        .find(Boolean);
      expect(help ?? null, m.menu).toBe(m.mainBook);
    }
    expect([...LITE_MAIN_BOOKS].sort()).toEqual(
      LITE_STOCK_MENUS.flatMap((m) => (m.mainBook ? [m.mainBook] : [])).sort(),
    );
  });

  it('puts every Lite book in a stock area', () => {
    for (const book of LITE_MAIN_BOOKS)
      expect(
        STOCK_AREAS.some((a) => a.books?.includes(book)),
        book,
      ).toBe(true);
  });

  it('keeps every area and every statement to the books a Lite menu opens', () => {
    for (const area of STOCK_AREAS)
      for (const book of area.books ?? [])
        expect(LITE_MAIN_BOOKS.has(book), `${area.id} reads ${book}`).toBe(true);
    for (const s of CHECK_STATEMENTS)
      for (const book of s.books ?? [])
        expect(LITE_MAIN_BOOKS.has(book), `${s.area}/${s.id} reads ${book}`).toBe(true);
  });
});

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

  it("points at each builder's method in Ac_Stock.cs and names the table it fills", () => {
    for (const b of STOCK_BUILDERS) {
      expect(AC_STOCK[b.line - 1], b.name).toMatch(new RegExp(`public static void ${b.name}\\(`));
      const targets = insertsOf(b.name).map((s) => s.target);
      expect(targets.length, `${b.name} inserts rows`).toBeGreaterThan(0);
      expect(targets, b.name).toContain(b.table);
    }
  });

  it('checks every INSERT of a checked builder that reads a Lite voucher type, for its Lite books only', () => {
    const cited = new Map(CHECK_STATEMENTS.map((s) => [lineOf(s.desktop), s]));
    for (const b of STOCK_BUILDERS.filter((x) => x.coverage === 'checked')) {
      expect(insertsOf(b.name).some(readsLite), `${b.name} reads no Lite voucher type`).toBe(true);
      expect(STOCK_AREAS.map((a) => a.id)).toContain(b.area);
      const named: number[] = UNCHECKED_STATEMENTS.filter((u) => u.builder === b.name).flatMap(
        (u) => [...u.lines],
      );
      for (const s of insertsOf(b.name)) {
        if (!readsLite(s)) {
          // A statement that reads only books no Lite menu opens is left out, and named.
          expect(named, `${b.name} :${s.line} reads ${s.books} and is not named`).toContain(s.line);
          expect(cited.has(s.line), `${b.name} :${s.line} is checked`).toBe(false);
          continue;
        }
        expect(named, `${b.name} :${s.line}`).not.toContain(s.line);
        const statement = cited.get(s.line);
        expect(
          statement,
          `${b.name}: Ac_Stock.cs:${s.line} has no statement in the check`,
        ).toBeDefined();
        expect(statement!.area, `${b.name} :${s.line}`).toBe(b.area);
        expect(statement!.target ?? 'MAIN_STOCK', `${b.name} :${s.line}`).toBe(s.target);
        // Exactly the desktop's books that a Lite menu opens.
        if (s.books.length)
          expect([...(statement!.books ?? [])].sort(), `${b.name} :${s.line}`).toEqual(
            s.books.filter((book) => LITE_MAIN_BOOKS.has(book)).sort(),
          );
      }
      // The other books its checked statements read are named as not checked, exactly.
      const other = new Set(
        insertsOf(b.name)
          .filter(readsLite)
          .flatMap((s) => s.books.filter((book) => !LITE_MAIN_BOOKS.has(book))),
      );
      expect(
        [...(OTHER_BOOKS.find((o) => o.builder === b.name)?.books ?? [])].sort(),
        b.name,
      ).toEqual([...other].sort());
    }
    for (const o of OTHER_BOOKS) {
      expect(STOCK_BUILDERS.find((b) => b.name === o.builder)?.coverage, o.builder).toBe('checked');
      expect(new Set(o.books).size, o.builder).toBe(o.books.length);
    }
  });

  it('proves a builder outside the check reads only books or lines no Lite menu has', () => {
    // Tables no Lite menu writes, read by a statement that selects no book (manufacturing).
    const liteTables = new Set(CHECK_STATEMENTS.map((s) => s.table));
    for (const b of STOCK_BUILDERS.filter((x) => x.coverage === 'not-lite'))
      for (const s of insertsOf(b.name)) {
        expect(readsLite(s), `${b.name} :${s.line} ${s.books}`).toBe(false);
        if (!s.books.length)
          expect(liteTables.has(s.table), `${b.name} :${s.line} reads ${s.table}`).toBe(false);
      }
    for (const u of UNCHECKED_STATEMENTS)
      for (const line of u.lines)
        expect(insertsOf(u.builder).some((x) => x.line === line && !readsLite(x))).toBe(true);
  });

  it('puts every statement of the check inside a builder that is claimed as checked', () => {
    for (const s of CHECK_STATEMENTS) {
      const line = lineOf(s.desktop);
      const owner = STOCK_BUILDERS.find((b) => {
        const { from, to } = rangeOf(b.name);
        return line >= from && line <= to;
      });
      expect(owner?.coverage, `${s.area}/${s.id} at Ac_Stock.cs:${line}`).toBe('checked');
      expect(owner?.area).toBe(s.area);
    }
  });

  it('counts 74 builders, 24 checked and 50 of voucher types the Lite edition does not make', () => {
    expect(STOCK_BUILDERS).toHaveLength(74);
    const by = (c: string) => STOCK_BUILDERS.filter((b) => b.coverage === c).length;
    expect([by('checked'), by('not-lite')]).toEqual([24, 50]);
    const coverage = stockCoverage();
    expect(coverage.builders).toEqual({ total: 74, checked: 24, notLite: 50 });
    // The 50 builders and the three statements of checked builders that read only other books.
    expect(coverage.notLite).toHaveLength(53);
    for (const n of coverage.notLite)
      expect(n.desktop).toMatch(/^Ac_Stock\.\w+ \(Ac_Stock\.cs:\d+/);
    // The other books of eleven checked builders.
    expect(coverage.otherBooks).toHaveLength(11);
    for (const o of coverage.otherBooks) expect(o.desktop).toMatch(/^Ac_Stock\.\w+: /);
  });
});

describe('the corrections the Stock button makes first', () => {
  const { first, last } = buttonRange();
  const updates: number[] = [];
  for (let n = first; n <= last; n++) if (MS_UPDATE[n - 1]!.includes('"UPDATE ')) updates.push(n);
  const effect = new Map(CORRECTIONS.map((c) => [c.line, c.effect]));
  const sqlAt = (n: number) =>
    [...MS_UPDATE[n - 1]!.matchAll(LITERAL)]
      .map((m) => m[1])
      .join('')
      .replace(/\s+/g, ' ');

  it('names every UPDATE of the button once, in one group, with what the check does with it', () => {
    expect(CORRECTIONS.map((c) => c.line)).toEqual(updates);
    const grouped = PRE_REFRESH.flatMap((g) => [...g.lines]);
    expect(new Set(grouped).size, 'a line is in two groups').toBe(grouped.length);
    expect([...grouped].sort((a, b) => a - b)).toEqual(updates);
  });

  it('reproduces or marks exactly the corrections it says it does', () => {
    // The source-table corrections, the two the rebuild's own rows take (stockRefresh.ts) and a statement's own marks.
    const marked = CHECK_STATEMENTS.flatMap((s) =>
      s.unsure ? [...s.unsure.lines.matchAll(/\d+/g)].map((m) => Number(m[0])) : [],
    );
    const done = new Set([...FIXED_LINES, 2829, 2830, 3047, ...marked]);
    for (const c of CORRECTIONS)
      expect(done.has(c.line), `MS_UPDATE.cs:${c.line} ${c.effect}`).toBe(
        c.effect === 'applied' || c.effect === 'unverified',
      );
  });

  it('leaves out the three corrections the Lite build does not run (B152, B153)', () => {
    // The Lite source (NextDm MS_UPDATE.cs:2657-2830, read-only, not in this repository) runs no KR_FINE update into
    // RATE_CUT_ISU / SL_DETL, and its tag-number statement is `TAG_NO = 'N' WHERE TAG_NO = 'Y'` (NextDm :2689), not
    // the blank-to-'N' of the unified source.
    expect(CORRECTIONS.filter((c) => c.effect === 'unified-only').map((c) => c.line)).toEqual([
      2705, 2726, 2728,
    ]);
    expect(sqlAt(2705)).toContain("SET TAG_NO = 'N'");
    expect(sqlAt(2726)).toMatch(/^UPDATE A SET A\.KR_FINE = B\.KR_FINE FROM RATE_CUT_ISU/);
    expect(sqlAt(2728)).toMatch(/^UPDATE A SET A\.KR_FINE = B\.KR_FINE FROM SL_DETL/);
  });

  it('runs an edition correction only in the Advance and Enterprise editions', () => {
    for (const c of CORRECTIONS.filter((x) => x.effect === 'edition')) {
      // The nearest enclosing `if` names MsSoftType A or E.
      const guard = MS_UPDATE.slice(c.line - 20, c.line)
        .reverse()
        .find((l) => /^\t+if \(/.test(l));
      expect(guard, `MS_UPDATE.cs:${c.line}`).toMatch(/MsSoftType, "A".*MsSoftType, "E"/);
    }
  });

  it('runs a vendor correction only for one registration, and never runs the dead one', () => {
    for (const c of CORRECTIONS.filter((x) => x.effect === 'vendor')) {
      const guard = MS_UPDATE.slice(c.line - 15, c.line)
        .reverse()
        .find((l) => /^\t+if \(/.test(l) && l.includes('SSRegSrNo'));
      expect(guard, `MS_UPDATE.cs:${c.line}`).toMatch(/SSRegSrNo, "\w+", false\) == 0/);
    }
    for (const c of CORRECTIONS.filter((x) => x.effect === 'never-run')) {
      // Assigned to RsQry inside an else block that executes nothing.
      expect(MS_UPDATE[c.line - 1]).toMatch(/^\t+DC_Main\.RsQry = "UPDATE /);
      expect(MS_UPDATE[c.line]).toMatch(/^\t+\}/);
    }
  });

  it('leaves out only corrections of tables or books the Lite edition does not use, or of columns no builder reads', () => {
    const notLiteTables = new Set(['LBR_ISU_DETL', 'KR_DETL', 'LBR_REC_DETL']);
    for (const c of CORRECTIONS.filter((x) => x.effect === 'not-lite')) {
      const sql = sqlAt(c.line);
      const table = /UPDATE (?:\w+ SET .*? FROM )?(\w+)/.exec(sql)![1]!;
      expect(
        notLiteTables.has(table) || /'(EMP ISU|EMP REC|TOUR SALES)'/.test(sql),
        `MS_UPDATE.cs:${c.line}: ${sql.slice(0, 120)}`,
      ).toBe(true);
    }
    // A no-stock correction sets a column that no statement of the check reads from its table.
    const read = CHECK_STATEMENTS.map((s) =>
      typeof s.select === 'function'
        ? s.select({ saleGross: 'A.ITM_GWT', saleNet: 'A.ITM_NWT', oldMetalNet: 'A.ITM_NWT' })
        : s.select,
    ).join(',');
    for (const c of CORRECTIONS.filter((x) => x.effect === 'no-stock')) {
      const sql = sqlAt(c.line);
      const column = /SET (?:\w+\.)?(\w+)\s*=/.exec(sql)![1]!;
      if (/UPDATE MAIN_STOCK/.test(sql)) continue; // the stored stock row, which the rebuild replaces
      expect(read, `MS_UPDATE.cs:${c.line} sets ${column}`).not.toMatch(
        new RegExp(`\\bA\\.${column}\\b`),
      );
    }
  });

  it('sums the effects on the result the operator reads', () => {
    const coverage = stockCoverage();
    expect(coverage.corrections.total).toBe(updates.length);
    expect(Object.values(coverage.corrections.effects).reduce((n, x) => n + x, 0)).toBe(
      updates.length,
    );
    expect(coverage.corrections.groups.map((g) => g.id)).toEqual(PRE_REFRESH.map((g) => g.id));
    for (const g of coverage.corrections.groups)
      expect(Object.values(g.effects).reduce((n, x) => n + (x ?? 0), 0)).toBe(g.statements);
    expect(effect.get(2695)).toBe('applied');
  });
});

describe('what the operator reads', () => {
  it('words every title in plain terms, with no source or table names', () => {
    const coverage = stockCoverage();
    const shown = [
      ...coverage.notLite.map((n) => n.title),
      ...coverage.otherBooks.map((o) => o.title),
      ...coverage.corrections.groups.map((g) => g.title),
    ];
    expect(shown.length).toBeGreaterThan(50);
    for (const text of shown)
      expect(text, text).not.toMatch(
        /builder|_Stk|_Lot\b|Ac_Stock|MS_UPDATE|\.cs\b|MAIN_STOCK|LOT_DETL|DM_DATA|DM_KR_DATA|BAR_DETL|SL_DETL/i,
      );
  });
});
