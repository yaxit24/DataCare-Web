import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json, Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Stock Report every way: every button, every filter alone and two together, the year, one day and
 * an empty period, the list behind every figure, print and file. What must come out is worked out here from the plain
 * MAIN_STOCK rows of the old year; the opening of the new year from what was left of each item and each tag
 * (Ac_Stock.cs:11-29), and the new year's own rows on top.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';

type Row = {
  year: string;
  book: string;
  vch: string;
  date: string;
  ac: string;
  it: string;
  tag: string;
  tbl: string;
  type: string;
  sign: string;
  pcs: number;
  gwt: number;
  nwt: number;
  itmFine: number;
  krFine: number;
  design: string;
  size: string;
};
type Item = Record<
  'IT_CODE' | 'IT_NAME' | 'IT_TYPE' | 'GR_CODE' | 'PR_CODE' | 'SAFE_NAME' | 'TRAD_TYPE',
  string
> & { STK_DISPLAY: string; RATE_TYPE: string };

const r3 = (v: number) => Math.round((v + Math.sign(v) * 1e-9) * 1000) / 1000 || 0;
const add = <T>(rows: T[], of: (x: T) => number) => r3(rows.reduce((t, x) => t + of(x), 0));
const up = (x: Row) => (x.sign === '+' ? 1 : -1);
const groupBy = <T>(rows: T[], key: (x: T) => string): Record<string, T[]> => {
  const out: Record<string, T[]> = {};
  for (const x of rows) (out[key(x)] ??= []).push(x);
  return out;
};
const sorted = <T>(rows: T[]) =>
  rows.map((x) => JSON.stringify(x)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

(enabled ? describe : describe.skip)('Stock Report, every way', () => {
  let shop: Shop;
  const year: Record<string, Row[]> = {};
  const items = new Map<string, Item>();
  const names: Record<string, Map<string, string>> = {};

  const item = (x: Row) => items.get(x.it)!;
  const groupOf = (x: Row) => item(x).GR_CODE;
  const FILTERS: [param: string, value: string, keep: (x: Row) => boolean][] = [
    ['stockType', 'tag', (x) => x.tag !== 'N'],
    ['stockType', 'item', (x) => x.tag === 'N'],
    ['acCode', 'CUST2', (x) => x.ac === 'CUST2'],
    ['tagNo', 'DAY2', (x) => x.tag === 'DAY2'],
    ['itemType', 'Gold', (x) => item(x).IT_TYPE === 'G'],
    ['prCode', 'OR', (x) => item(x).PR_CODE === 'OR'],
    ['grCode', 'GO', (x) => groupOf(x) === 'GO'],
    ['itCode', 'ORG', (x) => x.it === 'ORG'],
    ['designNo', 'D1', (x) => x.design === 'D1'],
    ['safe', 'VAULT', (x) => item(x).SAFE_NAME === 'VAULT'],
    ['tblCode', '002', (x) => x.tbl === '002'],
  ];
  const trading = (x: Row) => item(x).TRAD_TYPE || names.groupTrade!.get(groupOf(x)) || '';
  const BUTTONS: Record<string, (x: Row) => [code: string, name: string]> = {
    item: (x) => [x.it, item(x).IT_NAME],
    product: (x) => [item(x).PR_CODE, names.product!.get(item(x).PR_CODE) ?? ''],
    group: (x) => [groupOf(x), names.group!.get(groupOf(x)) ?? ''],
    design: (x) => [x.design, x.design],
    size: (x) => [x.size, x.size],
    safe: (x) => [item(x).SAFE_NAME, item(x).SAFE_NAME],
    counter: (x) => [x.tbl, names.counter!.get(x.tbl) ?? ''],
    trading: (x) => [trading(x), names.trading!.get(trading(x)) ?? ''],
  };

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-stock');
    // Two safes, two counters, designs, sizes, an item without its own trading type, one "not displayed in stock".
    for (const sql of [
      `INSERT INTO "TABLE_MAST" (tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME")
       SELECT tenant_id,"CO_CODE","LC_CODE",'002','WINDOW' FROM "TABLE_MAST" WHERE tenant_id=$1 AND "TABLE_CODE"='001'`,
      `UPDATE "ITEM_MAST" SET "SAFE_NAME"='VAULT' WHERE tenant_id=$1 AND "IT_CODE" IN ('ORG','OG')`,
      `UPDATE "ITEM_MAST" SET "TRAD_TYPE"='' WHERE tenant_id=$1 AND "IT_CODE"='ORS'`,
      `UPDATE "ITEM_MAST" SET "STK_DISPLAY"='N' WHERE tenant_id=$1 AND "IT_CODE"='OG'`,
      `UPDATE "ITEM_MAST" SET "RATE_TYPE"='P' WHERE tenant_id=$1 AND "IT_CODE"='ORS'`,
      `UPDATE "MAIN_STOCK" SET "DESIGN_NO"=CASE WHEN "TAG_NO" IN ('DAY2','DAY3') THEN 'D1' ELSE 'D2' END,
              "ITM_SIZE"=CASE WHEN "TAG_NO" IN ('DAY2','GEN1') THEN '12' ELSE '14' END,
              "TBL_CODE"=CASE WHEN "TAG_NO" IN ('DAY2','DAY3','ORG100001') THEN '002' ELSE '001' END
        WHERE tenant_id=$1 AND "TAG_NO"<>'N'`,
    ])
      await shop.exec(sql);
    for (const x of await shop.rows<Item>(
      `SELECT * FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ))
      items.set(x.IT_CODE, x);
    for (const [key, table, code, name] of [
      ['product', 'PRODUCT_MAST', 'PR_CODE', 'PR_NAME'],
      ['group', 'GROUP_MAST', 'GR_CODE', 'GR_NAME'],
      ['groupTrade', 'GROUP_MAST', 'GR_CODE', 'TRAD_TYPE'],
      ['counter', 'TABLE_MAST', 'TABLE_CODE', 'TABLE_NAME'],
      ['trading', 'BAL_GR', 'TRAD_TYPE', 'TRAD_NAME'],
    ])
      names[key!] = new Map(
        (
          await shop.rows(
            `SELECT "${code}" c,"${name}" n FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          )
        ).map((x: Json) => [x.c, x.n]),
      );
    const posted = (
      await shop.rows<Row>(
        `SELECT "CO_YEAR" "year","CO_BOOK" book,"VCH_NO" vch,"VCH_DATE"::date::text date,"AC_CODE" ac,"IT_CODE" it,
                "TAG_NO" tag,coalesce("TBL_CODE",'') tbl,"TR_TYPE" "type","ITM_SIGN" sign,coalesce("ITM_PCS",0)::float pcs,
                coalesce("ITM_GWT",0)::float gwt,coalesce("ITM_NWT",0)::float nwt,coalesce("ITM_FINE",0)::float "itmFine",
                coalesce("KR_FINE",0)::float "krFine",coalesce("DESIGN_NO",'') design,coalesce("ITM_SIZE",'') size
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      )
    ).map((x) => ({ ...x, tbl: x.tbl || '001' }));
    year[YEAR] = posted.filter((x) => x.year === YEAR);
    // What is left of each loose item, and each tag still there, opens the new year the day before.
    const opening: Row[] = [];
    const left = groupBy(year[YEAR], (x) => (x.tag === 'N' ? `N ${x.it}` : `T ${x.tag}`));
    for (const [key, rows] of Object.entries(left)) {
      const pcs = add(rows, (x) => up(x) * x.pcs);
      const nwt = add(rows, (x) => up(x) * x.nwt);
      if (key.startsWith('T') ? pcs <= 0 : !pcs && !nwt) continue;
      opening.push({
        ...rows.filter((x) => x.sign === '+').at(-1)!,
        ...{ year: NEXT, book: '000', date: '2026-03-31', type: 'P', sign: '+', pcs, nwt },
        gwt: add(rows, (x) => up(x) * x.gwt),
        ...(key.startsWith('N')
          ? { ac: '00000', vch: items.get(rows[0]!.it)!.IT_TYPE, tbl: '001', design: '', size: '' }
          : { ac: '', vch: '00001' }),
      });
    }
    year[NEXT] = [...opening, ...posted.filter((x) => x.year === NEXT)];
  }, 200_000);
  afterAll(async () => shop?.close());

  const FIGURES = ['op', 'pr', 'in', 'out', 'sl', 'cl'] as const;
  const COLUMN = {
    op: 'opening',
    pr: 'purchase',
    in: 'inward',
    out: 'outward',
    sl: 'sale',
    cl: 'closing',
  } as const;
  const behind = (rows: Row[], c: (typeof FIGURES)[number], from: string, to: string) =>
    rows.filter((x) =>
      c === 'op'
        ? x.date < from
        : c === 'cl'
          ? x.date <= to
          : x.date >= from &&
            x.date <= to &&
            x.sign + x.type === { pr: '+P', in: '+I', out: '-O', sl: '-S' }[c],
    );
  const figure = (
    rows: Row[],
    c: (typeof FIGURES)[number],
    from: string,
    to: string,
    of: (x: Row) => number,
  ) => add(behind(rows, c, from, to), (x) => (c === 'op' || c === 'cl' ? up(x) : 1) * of(x));
  const lines = (rows: Row[], button: string) =>
    Object.values(groupBy(rows, (x) => JSON.stringify([...BUTTONS[button]!(x), item(x).IT_TYPE])));
  const chosen = (y: string, picks: number[], hidden = false) =>
    year[y]!.filter(
      (x) =>
        (hidden || item(x).STK_DISPLAY !== 'N') && picks.every((i) => i < 0 || FILTERS[i]![2](x)),
    );
  const params = (from: string, to: string, picks: number[]) => {
    const q = new URLSearchParams({ fromDate: from, toDate: to });
    for (const i of picks) if (i >= 0) q.set(FILTERS[i]![0], FILTERS[i]![1]);
    return q;
  };
  const PERIODS: Record<string, [from: string, to: string][]> = {
    [YEAR]: [
      ['2025-04-01', '2026-03-31'],
      ['2026-03-30', '2026-03-30'],
      ['2026-03-31', '2026-03-31'],
      ['2025-06-01', '2025-06-30'],
      ['2026-03-31', '2026-03-30'],
    ],
    [NEXT]: [
      [DAY3, '2027-03-31'],
      ['2026-03-31', '2026-03-31'],
      ['2026-06-01', '2026-06-30'],
    ],
  };
  const pairs = (): number[][] => {
    const out: number[][] = [[-1]];
    for (let i = 0; i < FILTERS.length; i++)
      for (let j = i; j < FILTERS.length; j++)
        if (i === j || FILTERS[i]![0] !== FILTERS[j]![0]) out.push(i === j ? [i] : [i, j]);
    return out;
  };

  it.each([YEAR, NEXT])(
    '%s: every button, every filter alone and two together, net and gross',
    async (y) => {
      await shop.openYear(y);
      const wrong: string[] = [];
      let filled = 0;
      for (const [p, [from, to]] of PERIODS[y]!.entries())
        for (const picks of p ? pairs().filter((x) => x.length === 1) : pairs())
          for (const button of Object.keys(BUTTONS)) {
            const weight = (filled + picks.length) % 2 ? 'gross' : 'net';
            const q = params(from, to, picks);
            q.set('dimension', button);
            q.set('weight', weight);
            const got = await shop.ok('GET', `/reports/stock-report?${q}`);
            const rows = chosen(y, picks);
            const want = lines(rows, button).map((g) => [
              ...BUTTONS[button]!(g[0]!),
              item(g[0]!).IT_TYPE,
              ...FIGURES.flatMap((c) => [
                figure(g, c, from, to, (x) => x.pcs),
                figure(g, c, from, to, (x) => (weight === 'net' ? x.nwt : x.gwt)),
              ]),
            ]);
            const cells = (x: Json) => FIGURES.flatMap((c) => [x[`${c}Pcs`], x[`${c}Wt`]]);
            const shown = (got.rows as Json[]).map((x) => [x.code, x.name, x.itType, ...cells(x)]);
            filled += 1;
            if (JSON.stringify(sorted(shown)) !== JSON.stringify(sorted(want)))
              wrong.push(`${q}\n got ${sorted(shown).join()}\nwant ${sorted(want).join()}`);
            const total = cells(got.totals);
            const sum = total.map((_, i) => add(want, (w) => w[i + 3] as number));
            if (JSON.stringify(total) !== JSON.stringify(sum))
              wrong.push(`${q} total ${total.join()} want ${sum.join()}`);
            const order = (got.rows as Json[]).map((x) => x.name);
            if (JSON.stringify(order) !== JSON.stringify([...order].sort()))
              wrong.push(`${q} order ${order.join()}`);
          }
      expect(wrong.slice(0, 4)).toEqual([]);
      expect(filled).toBeGreaterThan(600);
    },
    120_000,
  );

  it.each([YEAR, NEXT])(
    '%s: the vouchers behind every figure add up to it',
    async (y) => {
      await shop.openYear(y);
      const wrong: string[] = [];
      let lists = 0;
      for (const [from, to] of PERIODS[y]!.slice(0, 2))
        for (const picks of pairs().filter((x) => x.length === 1))
          for (const button of picks[0]! < 0 ? Object.keys(BUTTONS) : ['item', 'counter'])
            for (const line of lines(chosen(y, picks), button)) {
              const [key] = BUTTONS[button]!(line[0]!);
              const type = item(line[0]!).IT_TYPE;
              // The list has no "not displayed" condition (RP_STOCK.cs:2896).
              const all = chosen(y, picks, true).filter(
                (x) => BUTTONS[button]!(x)[0] === key && item(x).IT_TYPE === type,
              );
              for (const c of FIGURES) {
                const want = behind(all, c, from, to);
                if (!want.length) continue;
                const q = params(from, to, picks);
                q.set('dimension', button);
                q.set('column', COLUMN[c]);
                q.set('key', key);
                q.set('rowType', type);
                const got = await shop.ok('GET', `/reports/stock-report/movements?${q}`);
                lists += 1;
                const shown = (got.rows as Json[]).map((x) => [
                  x.vchDate,
                  x.coBook,
                  x.vchNo,
                  x.itCode,
                  x.tagNo,
                  x.sign,
                  x.pcs,
                  x.gwt,
                  x.nwt,
                ]);
                const rows = want.map((x) => [
                  x.date,
                  x.book,
                  x.vch,
                  x.it,
                  x.tag,
                  x.sign,
                  x.pcs,
                  x.gwt,
                  x.nwt,
                ]);
                if (JSON.stringify(sorted(shown)) !== JSON.stringify(sorted(rows)))
                  wrong.push(`${q}\n got ${sorted(shown).join()}\nwant ${sorted(rows).join()}`);
                const s = (x: Row) => (c === 'op' || c === 'cl' ? up(x) : 1);
                const total = [
                  add(want, (x) => s(x) * x.pcs),
                  add(want, (x) => s(x) * x.gwt),
                  add(want, (x) => s(x) * x.nwt),
                ];
                if (y === YEAR)
                  total.push(add(want, (x) => s(x) * (x.sign === '+' ? x.krFine : x.itmFine)));
                const t = got.totals as Json;
                const have = [t.pcs, t.gwt, t.nwt, t.fine].slice(0, total.length);
                if (JSON.stringify(have) !== JSON.stringify(total))
                  wrong.push(`${q} total ${have.join()} want ${total.join()}`);
              }
            }
      expect(wrong.slice(0, 4)).toEqual([]);
      expect(lists).toBeGreaterThan(80);
    },
    120_000,
  );

  const cellsOf = (html: string) =>
    [...html.matchAll(/<tr data-row="([a-z-]+)"([^>]*)>(.*?)<\/tr>/gs)].map((m) => [
      m[1]!,
      m[2]!.includes('data-piece') ? 'Y' : '',
      ...[...m[3]!.matchAll(/<b[^>]*>(.*?)<\/b>/gs)].map((c) => c[1]!.replace(/,/g, '')),
    ]);

  it.each([YEAR, NEXT])(
    '%s: the print of every button adds up every row its own selection takes',
    async (y) => {
      await shop.openYear(y);
      // The print looks at Stock Type, Item Type, product, group, safe and counter only (RP_STOCK.cs:4107-4155).
      const looks = ['stockType', 'itemType', 'prCode', 'grCode', 'safe', 'tblCode'];
      const wrong: string[] = [];
      let printed = 0;
      for (const [from, to] of PERIODS[y]!)
        for (const picks of pairs().filter((x) => x.length === 1 || x[0]! < 2))
          for (const button of ['item', 'product', 'group', 'counter', 'safe']) {
            const q = params(from, to, picks);
            q.set('dimension', button);
            q.set('format', 'html');
            const res = await shop.call('GET', `/reports/stock-report/export.pdf?${q}`);
            expect(res.status, res.body.slice(0, 200)).toBe(200);
            const rows = year[y]!.filter(
              (x) =>
                x.date <= to &&
                picks.every((i) => i < 0 || !looks.includes(FILTERS[i]![0]) || FILTERS[i]![2](x)),
            );
            const sums = (g: Row[], piece?: 'amount' | 0) => {
              const inside = g.filter((x) => x.date >= from);
              const before = g.filter((x) => x.date < from);
              return (
                [
                  [before, up],
                  [inside.filter((x) => x.sign === '+'), () => 1],
                  [inside.filter((x) => x.sign === '-'), () => 1],
                  [g, up],
                ] as [Row[], (x: Row) => number][]
              ).flatMap(([set, s]) => [
                add(set, (x) => s(x) * x.pcs),
                ...(button === 'counter' ? [add(set, (x) => s(x) * x.gwt)] : []),
                piece ?? add(set, (x) => s(x) * x.nwt),
              ]);
            };
            const split = (g: Row[], of: (x: Row) => string) => Object.values(groupBy(g, of));
            const want: unknown[][] = [];
            const kind = (x: Row) => item(x).IT_TYPE;
            if (button === 'safe')
              for (const g of split(rows, (x) => item(x).SAFE_NAME))
                want.push(['main-total', item(g[0]!).SAFE_NAME, ...sums(g)]);
            else {
              const at = button === 'counter' ? 'product' : button;
              const counters = button === 'counter' ? split(rows, (x) => x.tbl) : [rows];
              for (const counter of counters) {
                for (const g of split(counter, (x) => `${kind(x)} ${BUTTONS[at]!(x)[0]}`))
                  want.push([
                    'line',
                    ...BUTTONS[at]!(g[0]!),
                    // An item sold by the piece prints amounts there (RST-068's own test), and nothing by Counter (U444).
                    ...sums(
                      g,
                      item(g[0]!).RATE_TYPE !== 'P'
                        ? undefined
                        : button === 'counter'
                          ? 0
                          : 'amount',
                    ),
                  ]);
                if (button === 'counter') want.push(['counter-total', ...sums(counter)]);
              }
            }
            const got = cellsOf(res.body)
              .filter((c) => want.some((w) => w[0] === c[0]))
              .map(([row, piece, ...c]) => {
                const text = row === 'line' ? 2 : 1;
                // The names stand after the figures, but before them on the counter print; a zero of a line is `-`.
                const names = button === 'counter' ? c.slice(0, text) : c.slice(-text);
                const figures = button === 'counter' ? c.slice(text) : c.slice(0, -text);
                return [
                  row,
                  ...(row === 'counter-total' ? [] : names),
                  ...figures.map((v, i) => (piece && i % 2 ? 'amount' : v === '-' ? 0 : Number(v))),
                ];
              });
            printed += got.length;
            if (JSON.stringify(sorted(got)) !== JSON.stringify(sorted(want)))
              wrong.push(`${q}\n got ${sorted(got).join()}\nwant ${sorted(want).join()}`);
          }
      expect(wrong.slice(0, 3)).toEqual([]);
      expect(printed).toBeGreaterThan(500);
    },
    120_000,
  );

  it.each([YEAR, NEXT])('%s: InOut and the CSV file say what the screen says', async (y) => {
    await shop.openYear(y);
    const codes = [...new Set(year[y]!.map((x) => x.it))].sort();
    for (const [from, to] of PERIODS[y]!) {
      const got = await shop.ok(
        'GET',
        `/reports/stock-report/item-ledger?items=${codes.join()}&fromDate=${from}&toDate=${to}`,
      );
      const want = codes
        .map((it) => year[y]!.filter((x) => x.it === it && x.date <= to))
        .filter((g) => g.length)
        .map((g) => [
          g[0]!.it,
          figure(g, 'op', from, to, (x) => x.pcs),
          figure(g, 'op', from, to, (x) => x.nwt),
          g.filter((x) => x.date >= from).length,
          figure(g, 'cl', from, to, (x) => x.pcs),
          figure(g, 'cl', from, to, (x) => x.nwt),
        ]);
      expect(
        (got.items as Json[]).map((x) => [
          x.code,
          x.openingPcs,
          x.openingNetWt,
          x.rows.length,
          x.closingPcs,
          x.closingNetWt,
        ]),
        `${from} ${to}`,
      ).toEqual(want);
      for (const x of got.items as Json[]) {
        const s = (of: string) =>
          add(x.rows as Json[], (l) => (l.sign === '+' ? 1 : -1) * (l[of] as number));
        expect([r3(x.openingPcs + s('pcs')), r3(x.openingNetWt + s('netWt'))]).toEqual([
          x.closingPcs,
          x.closingNetWt,
        ]);
      }
      for (const button of Object.keys(BUTTONS)) {
        const q = params(from, to, []);
        q.set('dimension', button);
        const screen = await shop.ok('GET', `/reports/stock-report?${q}`);
        const file = await shop.call('GET', `/reports/stock-report/export.csv?${q}`);
        expect(file.status).toBe(200);
        for (const row of [...screen.rows, screen.totals] as Json[]) {
          const cells = FIGURES.flatMap((c) => [row[`${c}Pcs`], row[`${c}Wt`]]) as number[];
          const numbers = (l: string) =>
            l
              .split(',')
              .map((v) => v.replace(/"/g, ''))
              .filter((v) => v !== '' && !Number.isNaN(Number(v)))
              .map(Number)
              .join();
          expect(
            file.body.split(/\r?\n/).some((l: string) => numbers(l).endsWith(cells.join())),
            `${button} ${row.name ?? 'total'} ${cells.join()}\n${file.body.slice(0, 900)}`,
          ).toBe(true);
        }
      }
    }
  });
});
