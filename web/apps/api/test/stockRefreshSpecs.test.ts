import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHECK_STATEMENTS,
  TARGET_COLUMNS,
  completeStockScope,
  splitSelectList,
  statementsOf,
  termsOf,
  unverifiedReason,
} from '../src/modules/utilities/stockRefresh.js';
import { LITE_MAIN_BOOKS } from '../src/modules/utilities/stockRefreshLite.js';
import {
  STOCK_AREAS,
  STOCK_COLUMNS,
  type StockSettings,
  type StockStatement,
} from '../src/modules/utilities/stockRefreshSpecs.js';

/**
 * The stock specs are the desktop's `Ac_Stock.cs` statements, transcribed. This test reads that source and proves the
 * transcription: for every statement, the table it fills and that INSERT's column list, the source table, the books,
 * the in/out direction, the extra conditions and every SELECT expression are the desktop's, at the line the spec cites.
 * Only the slots listed in DIALECT differ from the desktop text (a blank book data type of a stock row reads as 'A',
 * as the posting layer reads it; a missing number is the desktop's default 0; a column the desktop leaves unqualified is
 * qualified with the one joined table that has it, which this test checks against the schema), and each of those is
 * covered by a database case in stockRefresh.db.test.ts.
 */
const SOURCE = resolve(__dirname, '../../../../unified/src/csharp/DataCareNext/Ac_Stock.cs');
const SCHEMA = resolve(__dirname, '../../../packages/db/prisma/schema.prisma');
const LITERAL = /"((?:[^"\\]|\\.)*)"/g;

/** The SQL text of every `ExeQuteDc` / `ExeQuteDcSave` call, by its line: the string pieces since the previous call. */
function desktopStatements(): Map<number, string> {
  const out = new Map<number, string>();
  let pieces: string[] = [];
  readFileSync(SOURCE, 'latin1')
    .split(/\r?\n/)
    .forEach((line, index) => {
      if (/public static void \w+\(string StkBook, string StkVchNo\)/.test(line)) pieces = [];
      for (const match of line.matchAll(LITERAL)) pieces.push(match[1]!);
      if (line.includes('ExeQuteDc(') || line.includes('ExeQuteDcSave(')) {
        out.set(index + 1, pieces.join('').replace(/\s+/g, ' ').trim());
        pieces = [];
      }
    });
  return out;
}

/** table -> its columns, from the Prisma models (the web keeps the desktop's column names). */
function schemaColumns(): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  let current: Set<string> | null = null;
  for (const line of readFileSync(SCHEMA, 'utf8').split('\n')) {
    const model = /^model (\w+) \{/.exec(line);
    if (model) tables.set(model[1]!, (current = new Set()));
    else if (line.startsWith('}')) current = null;
    else if (current) {
      const field = /^\s+(\w+)\s+\S/.exec(line);
      if (field && !line.trim().startsWith('@@')) current.add(field[1]!);
    }
  }
  return tables;
}

/** A desktop slot the spec words differently on purpose: dynamic text or a T-SQL function with a PostgreSQL form. */
const DIALECT =
  /MM\/dd\/yyyy|^$|IIF\(|FORMAT\(|SUBSTRING\(|^ITM_LOT$|^B\.DATA_TYPE$|FINE_CUT_|IT_DISC_AMT|CASE WHEN (RATE_TYPE|A\.TAG_NO = '')/;

/**
 * Statements where the Lite build's own source (NextDm `Ac_Stock.cs`, not on main) differs from the unified copy, so the
 * unified text with the NextDm slots in place is what the spec must equal. Each entry is the whole difference: the
 * NextDm statement was compared piece by piece with the unified one and these slots are the only change.
 * - Itm_Opbl_Stk (NextDm Ac_Stock.cs:15 type A, :17 type B; unified :16, :18): NextDm writes SR_NO = the line and
 *   ISR_NO 1 / 2; the unified copy has SR_NO 1 / 2 and ISR_NO = the line (B156).
 */
const LITE_OVERRIDES: Readonly<Record<string, { unified: string; nextDm: string }>> = {
  'item-opening/data-a': { unified: 'A.VCH_NO,1,A.SR_NO,', nextDm: 'A.VCH_NO,A.SR_NO,1,' },
  'item-opening/data-b': { unified: 'A.VCH_NO,2,A.SR_NO,', nextDm: 'A.VCH_NO,A.SR_NO,2,' },
};

const OPEN: StockSettings = {
  stockView: 'OLD',
  slTagWtDiff: true,
  oldGoldType: '',
  companyTypes: [],
};

/** The tables of a statement by alias, as the desktop FROM names them. */
function aliasesOf(from: string): Map<string, string> {
  return new Map([...from.matchAll(/(\w+)\s+AS\s+([A-D])\b/gi)].map((m) => [m[2]!, m[1]!]));
}

/** The desktop WHERE without the scope, the book, the in/out direction and the one-voucher filters. */
function extraConditions(where: string): string[] {
  return where
    .split(/ AND /i)
    .map((c) => c.trim())
    .filter(
      (c) =>
        c &&
        !/^A\.(CO_CODE|LC_CODE|CO_YEAR|CO_BOOK|VCH_NO) ?=/.test(c) &&
        !/^B\.(MAIN_BOOK|BOOK_INOUT)\b/.test(c),
    );
}
/** A spec condition in the desktop's words: SQL Server compares text without trailing blanks. */
const desktopWords = (condition: string) =>
  condition
    .replace(/rtrim\(coalesce\(([A-Z]\.\w+),''\)\)/g, '$1')
    .replace(/rtrim\(([A-Z]\.\w+)\)/g, '$1')
    .replace(/\s*(<>|<=|>=|=|<|>)\s*/g, ' $1 ')
    .trim();

describe('stock specs against Ac_Stock.cs', () => {
  const desktop = desktopStatements();
  const schema = schemaColumns();

  it('lists 49 columns in the desktop INSERT order', () => {
    expect(STOCK_COLUMNS).toHaveLength(49);
    const first = [...desktop.values()].find((sql) => sql.includes('INSERT INTO MAIN_STOCK'))!;
    const list = /INSERT INTO MAIN_STOCK \(([^)]*)\)/.exec(first)![1]!;
    expect(list.split(',').map((c) => c.trim())).toEqual([...STOCK_COLUMNS]);
  });

  const parse = (s: StockStatement) => {
    const line = Number(/^Ac_Stock\.cs:(\d+) /.exec(s.desktop)![1]);
    let sql = desktop.get(line);
    expect(sql, `no ExeQuteDc at Ac_Stock.cs:${line}`).toBeDefined();
    const lite = LITE_OVERRIDES[`${s.area}/${s.id}`];
    if (lite) {
      // The unified text must still be the one the override was written against, with the swapped slots once.
      expect(sql!.split(lite.unified).length - 1, `Ac_Stock.cs:${line} ${lite.unified}`).toBe(1);
      sql = sql!.replace(lite.unified, lite.nextDm);
    }
    const parsed =
      /INSERT INTO (\w+) \(([^)]*)\)\s*Select (.*?) FROM (.*?)(?: WHERE (.*?))?(?: GROUP BY (.*))?$/i.exec(
        sql!,
      )!;
    expect(parsed, sql).not.toBeNull();
    const [, target, columns, select, from, where] = parsed;
    return { line, target: target!, columns: columns!, select: select!, from: from!, where };
  };

  it.each(
    CHECK_STATEMENTS.map((s) => [`${s.target ?? 'MAIN_STOCK'} ${s.area}/${s.id}`, s] as const),
  )('%s is the desktop statement', (_name, s) => {
    const { target, columns, select, from, where } = parse(s);
    // The table it fills and that INSERT's own column list.
    expect(target).toBe(s.target ?? 'MAIN_STOCK');
    const insert = columns.split(',').map((c) => c.trim());
    expect(insert).toEqual([...(s.columns ?? TARGET_COLUMNS[s.target ?? 'MAIN_STOCK'])]);
    // The table is the source alias A (the aggregate statements join BAR_DATA as C, with BAR_DETL as A).
    const aliases = aliasesOf(from);
    expect(aliases.get('A')).toBe(s.table);
    // The books and the direction of the desktop WHERE.
    const books = /B\.MAIN_BOOK (?:IN \(([^)]*)\)|= '([^']*)')/.exec(where ?? '');
    if (s.books) {
      const named = [...(books![1] ?? `'${books![2]}'`).matchAll(/'([^']*)'/g)].map((m) => m[1]!);
      // The desktop's books that a Lite menu opens, in its order; the others are named as not checked.
      expect([...s.books]).toEqual([...new Set(named)].filter((book) => LITE_MAIN_BOOKS.has(book)));
    } else expect(books).toBeNull();
    const inout = /B\.BOOK_INOUT = '(\w)'/.exec(where ?? '');
    expect(inout?.[1]).toBe(s.inout);
    // The SELECT list, slot by slot.
    const want = splitSelectList(select);
    const have = splitSelectList(
      typeof s.select === 'function' ? s.select(termsOf(OPEN)) : s.select,
    );
    expect(have).toHaveLength(want.length);
    let compared = 0;
    want.forEach((slot, i) => {
      if (DIALECT.test(slot)) return;
      compared++;
      if (/^[A-Z_]+$/.test(slot) && have[i] === `A.${slot}`) {
        // Unqualified on the desktop: exactly one table of the statement has the column, and it is A.
        const owners = [...aliases.values()].filter((t) => schema.get(t)?.has(slot));
        expect(owners, `${slot} of ${[...aliases.values()].join(',')}`).toEqual([s.table]);
        return;
      }
      expect(have[i], `${insert[i]}`).toBe(slot);
    });
    // Almost every slot is compared verbatim; the dialect slots are few.
    expect(compared).toBeGreaterThanOrEqual(want.length - 9);
  });

  it.each(
    CHECK_STATEMENTS.filter((s) => s.target).map(
      (s) => [`${s.target} ${s.area}/${s.id}`, s] as const,
    ),
  )('%s keeps the desktop conditions', (_name, s) => {
    const { where } = parse(s);
    expect((s.where ?? []).map(desktopWords).sort()).toEqual(
      extraConditions(where ?? '')
        .map(desktopWords)
        .sort(),
    );
  });

  it('applies each Lite source override to a checked statement', () => {
    const checked = new Set(CHECK_STATEMENTS.map((s) => `${s.area}/${s.id}`));
    expect(Object.keys(LITE_OVERRIDES).filter((key) => !checked.has(key))).toEqual([]);
  });

  it('keeps every statement id unique within its area and table, and every area populated', () => {
    for (const area of STOCK_AREAS) {
      const ids = CHECK_STATEMENTS.filter((s) => s.area === area.id).map(
        (s) => `${s.target ?? 'MAIN_STOCK'}/${s.id}`,
      );
      expect(ids.length, area.id).toBeGreaterThan(0);
      expect(new Set(ids).size, area.id).toBe(ids.length);
    }
    expect(CHECK_STATEMENTS.every((s) => STOCK_AREAS.some((a) => a.id === s.area))).toBe(true);
  });

  it("an area's books are exactly the books of its statements", () => {
    for (const area of STOCK_AREAS) {
      const named = new Set(
        CHECK_STATEMENTS.filter((s) => s.area === area.id).flatMap((s) => s.books ?? []),
      );
      if (!area.books) {
        expect(named.size, area.id).toBe(0);
        continue;
      }
      expect([...area.books].sort(), area.id).toEqual([...named].sort());
    }
  });

  it('runs the tag-weight difference statements only when the company setting is on', () => {
    const on = statementsOf('sales', { ...OPEN, slTagWtDiff: true }).map((s) => s.id);
    const off = statementsOf('sales', { ...OPEN, slTagWtDiff: false }).map((s) => s.id);
    expect(on).toEqual(expect.arrayContaining(['tag-short', 'tag-over']));
    expect(off).not.toContain('tag-short');
    expect(off).not.toContain('tag-over');
    expect(
      statementsOf('wholesale', { ...OPEN, slTagWtDiff: false }).map((s) => s.id),
    ).not.toContain('tag-over');
  });

  it('builds the sale of a company of type P its own way (Ac_Stock.cs:104-110), and nothing else of Sale_Stk', () => {
    const p = statementsOf('sales', { ...OPEN, companyTypes: ['P'] })
      .filter((s) => !s.target)
      .map((s) => s.id);
    expect(p).toEqual(['type-p-line', 'type-p-old-metal']);
    const general = statementsOf('sales', OPEN)
      .filter((s) => !s.target)
      .map((s) => s.id);
    expect(general).not.toContain('type-p-line');
    expect(general).toEqual(expect.arrayContaining(['line', 'old-metal']));
  });

  it('takes the weights of a sale from the stock view (Ac_Stock.cs:112-113) and old metal from OLD_GOLD_TYPE', () => {
    expect(termsOf({ ...OPEN, stockView: 'OLD' })).toMatchObject({
      saleGross: 'A.ITM_GWT',
      saleNet: 'A.ITM_NWT',
    });
    expect(termsOf({ ...OPEN, stockView: 'NEW' })).toMatchObject({
      saleGross: 'A.TAG_GWT',
      saleNet: 'A.TAG_NWT',
    });
    expect(termsOf({ ...OPEN, oldGoldType: 'G' }).oldMetalNet).toBe('A.ITM_GWT');
    expect(termsOf({ ...OPEN, oldGoldType: 'N' }).oldMetalNet).toBe('A.ITM_NWT');
    expect(termsOf({ ...OPEN, oldGoldType: '' }).oldMetalNet).toBe('A.ITM_NWT');
  });

  it('never guesses: a year without an opening date is not checked', () => {
    const sales = STOCK_AREAS.find((a) => a.id === 'sales')!;
    expect(unverifiedReason(sales, { ...OPEN, companyTypes: ['P'] }, true)).toBeNull();
    expect(unverifiedReason(sales, OPEN, true)).toBeNull();
    const approval = STOCK_AREAS.find((a) => a.id === 'approval')!;
    expect(unverifiedReason(approval, OPEN, false)?.reason).toContain('opening date');
    expect(
      unverifiedReason(
        STOCK_AREAS.find((a) => a.id === 'purchase')!,
        OPEN,
        false,
      ),
    ).toBeNull();
    // A reason the operator reads names no source file.
    expect(unverifiedReason(approval, OPEN, false)?.reason).not.toMatch(/\.cs|MOp_dt/);
  });

  it('needs the session company, location and year', () => {
    expect(() => completeStockScope({ tenantId: 't', coCode: '01' })).toThrow(
      /company, location and year/,
    );
    expect(
      completeStockScope({ tenantId: 't', coCode: '01', lcCode: '01', coYear: '2025-2026' }),
    ).toMatchObject({
      coYear: '2025-2026',
    });
  });
});
