import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  completeStockScope,
  splitSelectList,
  statementsOf,
  termsOf,
  unverifiedReason,
} from '../src/modules/utilities/stockRefresh.js';
import {
  STOCK_AREAS,
  STOCK_COLUMNS,
  STOCK_STATEMENTS,
  type StockSettings,
} from '../src/modules/utilities/stockRefreshSpecs.js';

/**
 * The stock specs are the desktop's `Ac_Stock.cs` statements, transcribed. This test reads that source and proves the
 * transcription: for every statement, the table, the books, the in/out direction and the 49 SELECT expressions are the
 * desktop's, at the line the spec cites. Only the slots listed in DIALECT differ from the desktop text (a blank book data type reads as 'A', as the posting layer reads it, and a missing number is the desktop's default 0), and each of
 * those is covered by a database case in stockRefresh.db.test.ts.
 */
const SOURCE = resolve(__dirname, '../../../../unified/src/csharp/DataCareNext/Ac_Stock.cs');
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

/** A desktop slot the spec words differently on purpose: dynamic text or a T-SQL function with a PostgreSQL form. */
const DIALECT =
  /MM\/dd\/yyyy|^$|IIF\(|FORMAT\(|SUBSTRING\(|^ITM_LOT$|^B\.DATA_TYPE$|FINE_CUT_|IT_DISC_AMT|CASE WHEN (RATE_TYPE|A\.TAG_NO = '')/;

const OPEN: StockSettings = {
  stockView: 'OLD',
  slTagWtDiff: true,
  oldGoldType: '',
  companyTypes: [],
};

describe('stock specs against Ac_Stock.cs', () => {
  const desktop = desktopStatements();

  it('lists 49 columns in the desktop INSERT order', () => {
    expect(STOCK_COLUMNS).toHaveLength(49);
    const first = [...desktop.values()].find((sql) => sql.includes('INSERT INTO MAIN_STOCK'))!;
    const list = /INSERT INTO MAIN_STOCK \(([^)]*)\)/.exec(first)![1]!;
    expect(list.split(',').map((c) => c.trim())).toEqual([...STOCK_COLUMNS]);
  });

  it.each(STOCK_STATEMENTS.map((s) => [`${s.area}/${s.id}`, s] as const))(
    '%s is the desktop statement',
    (_name, s) => {
      const line = Number(/^Ac_Stock\.cs:(\d+) /.exec(s.desktop)![1]);
      const sql = desktop.get(line);
      expect(sql, `no ExeQuteDc at Ac_Stock.cs:${line}`).toBeDefined();
      const parsed =
        /INSERT INTO MAIN_STOCK \(([^)]*)\)\s*Select (.*?) FROM (.*?)(?: WHERE (.*?))?(?: GROUP BY (.*))?$/i.exec(
          sql!,
        )!;
      expect(parsed, sql).not.toBeNull();
      const [, , select, from, where] = parsed;
      // The table is the source alias A (the aggregate statements join BAR_DATA as C, with BAR_DETL as A).
      const source = /(\w+)\s+AS\s+A\b/i.exec(from!)![1];
      expect(source).toBe(s.table);
      // The books and the direction of the desktop WHERE.
      const books = /B\.MAIN_BOOK (?:IN \(([^)]*)\)|= '([^']*)')/.exec(where ?? '');
      if (s.books) {
        const named = [...(books![1] ?? `'${books![2]}'`).matchAll(/'([^']*)'/g)].map((m) => m[1]!);
        expect([...new Set(named)]).toEqual([...s.books]);
      } else expect(books).toBeNull();
      const inout = /B\.BOOK_INOUT = '(\w)'/.exec(where ?? '');
      expect(inout?.[1]).toBe(s.inout);
      // The SELECT list, slot by slot.
      const want = splitSelectList(select!);
      const have = splitSelectList(
        typeof s.select === 'function' ? s.select(termsOf(OPEN)) : s.select,
      );
      expect(want).toHaveLength(49);
      expect(have).toHaveLength(49);
      let compared = 0;
      STOCK_COLUMNS.forEach((column, i) => {
        if (DIALECT.test(want[i]!)) return;
        compared++;
        expect(have[i], `${column}`).toBe(want[i]);
      });
      // Almost every slot is compared verbatim; the dialect slots are few.
      expect(compared).toBeGreaterThanOrEqual(40);
    },
  );

  it('keeps every statement id unique within its area and every area populated', () => {
    for (const area of STOCK_AREAS) {
      const ids = STOCK_STATEMENTS.filter((s) => s.area === area.id).map((s) => s.id);
      expect(ids.length, area.id).toBeGreaterThan(0);
      expect(new Set(ids).size, area.id).toBe(ids.length);
    }
    expect(STOCK_STATEMENTS.every((s) => STOCK_AREAS.some((a) => a.id === s.area))).toBe(true);
  });

  it("an area's books cover the books of its statements", () => {
    for (const area of STOCK_AREAS) {
      const named = new Set(
        STOCK_STATEMENTS.filter((s) => s.area === area.id).flatMap((s) => s.books ?? []),
      );
      if (!area.books) {
        expect(named.size, area.id).toBe(0);
        continue;
      }
      for (const book of named) expect(area.books, `${area.id} ${book}`).toContain(book);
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

  it('never guesses: a company of type P and a year without an opening date are not checked', () => {
    const sales = STOCK_AREAS.find((a) => a.id === 'sales')!;
    expect(unverifiedReason(sales, { ...OPEN, companyTypes: ['P'] }, true)).toContain('type P');
    expect(unverifiedReason(sales, OPEN, true)).toBeNull();
    const approval = STOCK_AREAS.find((a) => a.id === 'approval')!;
    expect(unverifiedReason(approval, OPEN, false)).toContain('opening date');
    expect(
      unverifiedReason(
        STOCK_AREAS.find((a) => a.id === 'purchase')!,
        OPEN,
        false,
      ),
    ).toBeNull();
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
