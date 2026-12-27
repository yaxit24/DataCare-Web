import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Sales Report every way: every button that lists goods or bills, sale and return, every filter alone and two together, the
 * year, one day, an empty month and the new year. What must come out is worked out from BILLS, every bill and line written
 * down by hand from the vouchers, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };

const ITEM = {
  ORG: { type: 'G', product: 'OR', group: 'GO' },
  ORS: { type: 'S', product: 'EW', group: 'SL' },
  '999': { type: 'G', product: 'FN', group: 'GO' },
};
const PARTY = {
  CUST1: { name: 'Retail One', city: 'SURAT', area: 'NORTH', state: 'GUJARAT' },
  CUST2: { name: 'Retail Two', city: 'RAJKOT', area: 'NORTH', state: 'KERALA' },
  WHOL1: { name: 'Wholesaler', city: 'KADI', area: 'NORTH', state: 'KERALA' },
};
interface Line {
  it: keyof typeof ITEM;
  tag: string;
  pcs: number;
  gwt: number;
  nwt: number;
  rate: number;
  /** Net weight x rate. */
  itm: number;
  lbr: number;
  oth: number;
  /** The line's share of the bill's tax and discount. */
  tax: number;
  disc: number;
  /** Wholesale: the metal, and I for goods given, R for goods received. */
  touch?: number;
  fine?: number;
  entry?: 'I' | 'R';
}
interface Bill {
  ret: boolean;
  book: string;
  year: string;
  date: string;
  vch: string;
  ac: keyof typeof PARTY;
  emp: string;
  lines: Line[];
  cash: number;
  bank: number;
  adv: number;
  oldGold: number;
  kasar: number;
  os: number;
}
const line = (
  it: Line['it'],
  tag: string,
  [pcs, gwt, nwt, rate]: number[],
  [itm, lbr, oth, tax, disc]: number[],
): Line => ({
  ...{ it, tag, pcs: pcs!, gwt: gwt!, nwt: nwt!, rate: rate! },
  ...{ itm: itm!, lbr: lbr!, oth: oth!, tax: tax!, disc: disc! },
});
const bill = (
  [book, year, date, vch, ac, emp]: [string, string, string, string, Bill['ac'], string],
  lines: Line[],
  paid: Partial<Bill>,
): Bill => ({
  ...{ ret: book === '346', book, year, date, vch, ac, emp, lines },
  ...{ cash: 0, bank: 0, adv: 0, oldGold: 0, kasar: 0, os: 0 },
  ...paid,
});
const DAY1_TAG = line('ORG', 'DAY1', [1, 5.5, 5, 6600], [33000, 2500, 0, 1065, 0]);
const BILLS: Bill[] = [
  // The retail day (wholeDayRetail.ts): 36565 less old gold 9600, cash 5000, card 3000 and UPI 2000.
  bill(['SL', YEAR, DAY1, '00001', 'CUST2', ''], [DAY1_TAG], {
    ...{ cash: 5000, oldGold: 9600, os: 16965 },
  }),
  bill(
    ['SL', YEAR, DAY1, '00002', 'CUST1', ''],
    [line('ORG', 'N', [1, 8, 8, 6600], [52800, 0, 0, 1584, 0])],
    { cash: 30000, adv: 20000, os: 4384 },
  ),
  bill(
    ['SL', YEAR, DAY1, '00003', 'CUST2', ''],
    [line('ORG', 'DAY3', [1, 7.5, 7, 6600], [46200, 0, 0, 1386, 0])],
    { os: 47586 },
  ),
  // The credit note of bill 1.
  bill(['346', YEAR, DAY1, '00001', 'CUST2', ''], [DAY1_TAG], { os: 36565 }),
  // 18300 + 549 tax = 18849, of it 18800 cash and 49 kasar.
  bill(
    ['SL', YEAR, DAY2, '00004', 'CUST1', '001'],
    [
      line('ORG', 'N', [1, 2.1, 2, 6600], [13200, 1000, 100, 429, 0]),
      line('ORS', 'N', [2, 50, 50, 80], [4000, 0, 0, 120, 0]),
    ],
    { cash: 18800, kasar: 49 },
  ),
  // 900 less 100 is 800, tax 24: 824, of it 500 by cheque.
  bill(
    ['SL', YEAR, DAY2, '00005', 'CUST2', '002'],
    [line('ORS', 'N', [1, 10.5, 10, 90], [900, 0, 0, 24, 100])],
    { bank: 500, os: 324 },
  ),
  bill(
    ['SL', NEXT, DAY3, '00001', 'CUST1', ''],
    [line('ORG', 'N', [1, 3, 3, 6700], [20100, 0, 0, 603, 0])],
    { os: 20703 },
  ),
];

/** The wholesale day (wholeDayWholesale.ts): all metal, no rate and no amount on a line. */
const metal = (
  it: Line['it'],
  tag: string,
  weights: number[],
  entry: 'I' | 'R',
  touch: number,
  fine: number,
): Line => ({ ...line(it, tag, [...weights, 0], [0, 0, 0, 0, 0]), entry, touch, fine });
const WHOLESALE: Bill[] = [
  bill(
    ['WHS', YEAR, DAY2, '00001', 'WHOL1', ''],
    [metal('ORG', 'DAY2', [1, 6.5, 6], 'I', 92, 5.52), metal('999', 'N', [0, 3, 3], 'R', 100, 3)],
    {},
  ),
  bill(
    ['WHS', YEAR, DAY2, '00002', 'WHOL1', ''],
    [metal('ORS', 'N', [2, 100, 100], 'I', 80, 80)],
    {},
  ),
];

const MODES = [
  'report',
  'report-return',
  'register',
  'register-return',
  'item',
  'item-return',
  'group',
  'employee',
  'with-order',
] as const;
type Mode = (typeof MODES)[number];
type Test = (b: Bill, l: Line) => boolean;
/** RP_ALL.cs: the filters each button writes into its formula; a box the button does not read changes nothing. */
const NO_ITEM = ['report', 'register', 'employee'];
const FILTERS: [param: string, value: string, keep: Test, unread: string[]][] = [
  ['bookCode', 'SL', (b) => b.book === 'SL', []],
  ['books', '346,SL', (b) => b.book !== 'WHS', []],
  ['acCode', 'CUST1', (b) => b.ac === 'CUST1', []],
  ['city', 'RAJKOT', (b) => PARTY[b.ac].city === 'RAJKOT', []],
  ['area', 'NORTH', (b) => PARTY[b.ac].area === 'NORTH', []],
  ['state', 'KERALA', (b) => PARTY[b.ac].state === 'KERALA', ['with-order', 'counter']],
  ['empCode', '002', (b) => b.emp === '002', ['with-order', 'counter']],
  ['itemType', 'S', (_, l) => ITEM[l.it].type === 'S', ['register', 'employee']],
  ['prCode', 'OR', (_, l) => ITEM[l.it].product === 'OR', NO_ITEM],
  ['grCode', 'SL', (_, l) => ITEM[l.it].group === 'SL', NO_ITEM],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2010-01-01', DAY3],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, '2010-01-01', DAY3],
  [NEXT, DAY3, DAY3],
];

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sum = <T>(rows: T[], of: (row: T) => number) => r3(rows.reduce((n, row) => n + of(row), 0));
const net = (l: Line) => l.itm + l.lbr + l.oth;
const billNet = (b: Bill) => sum(b.lines, net);
const billTax = (b: Bill) => sum(b.lines, (l) => l.tax);
const billDisc = (b: Bill) => sum(b.lines, (l) => l.disc);
const billTotal = (b: Bill) => billNet(b) - billDisc(b) + billTax(b);

/** The columns of a bill, of a line and the totals of a band, for each button. */
const billCells = (mode: string, b: Bill): Record<string, unknown> =>
  mode === 'report'
    ? {
        ...{ vchDate: b.date, vchNo: b.vch, itmAmt: billNet(b), taxAmt: billTax(b) },
        ...{ discAmt: billDisc(b), vchAmt: billTotal(b) },
      }
    : mode === 'register-return'
      ? {
          ...{ coBook: b.book, vchNo: b.vch, vchDate: b.date, partyName: PARTY[b.ac].name },
          ...{ rtnTotAmt: billTotal(b), rtnCashAmt: b.cash, rtnBillOs: b.os },
        }
      : mode === 'register'
        ? {
            ...{ vchNo: b.vch, vchDate: b.date, partyName: PARTY[b.ac].name },
            ...{ city: PARTY[b.ac].city, netAmt: billNet(b), totAmt: billTotal(b) },
            ...{ cgstTax: r2(billTax(b) / 2), sgstTax: r2(billTax(b) / 2) },
            ...{ cashAmt: b.cash, chqAmt: b.bank, advAmt: b.adv, oldGlAmt: b.oldGold },
            ...{ oldSlAmt: 0, kasarAmt: b.kasar, billOs: b.os },
          }
        : {
            ...{ vchDate: b.date, vchNo: b.vch },
            // The credit note's amounts are in the RTN columns: Employ Sales prints it with 0.
            totAmt: b.ret ? 0 : billTotal(b),
            kasarAmt: b.kasar,
            vchAmt: b.ret ? 0 : billTotal(b) - b.kasar,
          };
const lineCells = (mode: Mode, b: Bill, l: Line): Record<string, unknown> => {
  const own = { vchDate: b.date, vchNo: b.vch };
  if (mode === 'with-order')
    return { ...own, tagNo: l.tag, pcs: l.pcs, gwt: l.gwt, nwt: l.nwt, lineNetAmt: net(l) };
  if (mode === 'register') return { nwt: l.nwt };
  if (mode.startsWith('report'))
    return {
      // SaleReport Section5 hides the N of a line without a tag.
      ...{ tagNo: l.tag === 'N' ? null : l.tag, pcs: l.pcs, gwt: l.gwt, nwt: l.nwt, rate: l.rate },
      ...{ lbrAmt: l.lbr, lineNetAmt: net(l) },
    };
  return {
    ...own,
    ...{ nwt: l.nwt, rate: l.rate, itmAmtLine: l.itm, lbrAmt: l.lbr, othAmt: l.oth },
    ...{ lineNetAmt: net(l), itmTotAmt: net(l) },
  };
};
type Kept = { b: Bill; lines: Line[] };
const totals = (mode: Mode, kept: Kept[]): Record<string, number> => {
  const bills = kept.map((k) => k.b);
  const lines = kept.flatMap((k) => k.lines);
  const of = (key: string, value: (l: Line) => number) => ({ [key]: sum(lines, value) });
  if (mode.startsWith('report'))
    return {
      ...{ itmAmt: sum(bills, billNet), taxAmt: sum(bills, billTax) },
      ...{ vchAmt: sum(bills, billTotal) },
      ...of('pcs', (l) => l.pcs),
      ...of('gwt', (l) => l.gwt),
      ...of('nwt', (l) => l.nwt),
      ...of('lbrAmt', (l) => l.lbr),
      ...(mode === 'report' ? { discAmt: sum(bills, billDisc) } : {}),
    };
  if (mode === 'register' || mode === 'register-return' || mode === 'employee') {
    const cells = bills.map((b) => billCells(mode, b));
    const numbers = Object.keys(cells[0] ?? {}).filter((k) => typeof cells[0]![k] === 'number');
    return {
      ...Object.fromEntries(numbers.map((k) => [k, sum(cells, (c) => c[k] as number)])),
      ...(mode === 'register' ? of('nwt', (l) => l.nwt) : {}),
    };
  }
  if (mode === 'with-order')
    return {
      ...of('pcs', (l) => l.pcs),
      ...of('gwt', (l) => l.gwt),
      ...of('nwt', (l) => l.nwt),
      ...of('lineNetAmt', net),
    };
  return {
    ...of('nwt', (l) => l.nwt),
    ...of('itmAmtLine', (l) => l.itm),
    ...of('lbrAmt', (l) => l.lbr),
    ...of('othAmt', (l) => l.oth),
    ...of('lineNetAmt', net),
    ...of('itmTotAmt', (l) => (mode === 'group' ? net(l) + l.tax - l.disc : net(l))),
  };
};
/** The bands that carry sums: the key of a bill or line in each. */
const BANDS: Partial<Record<Mode, ((b: Bill, l: Line) => string)[]>> = {
  register: [(b) => b.date],
  'register-return': [(b) => b.date],
  item: [(_, l) => ITEM[l.it].type, (_, l) => ITEM[l.it].product],
  'item-return': [(_, l) => ITEM[l.it].type, (_, l) => ITEM[l.it].product],
  group: [(_, l) => ITEM[l.it].type, (_, l) => ITEM[l.it].group],
  employee: [(b) => b.emp],
};

(enabled ? describe : describe.skip)('Sales Report, every way', () => {
  let shop: Shop;
  const params = (mode: Mode) => ({
    mode: mode.replace('-return', ''),
    ...(mode.endsWith('-return') ? { returns: 'Y' } : {}),
  });
  const get = async (query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/sales-report?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  const open = async (year: string) => {
    if (shop.year !== year) await shop.openYear(year);
  };
  type Ask = { ask: Record<string, string>; keep: (mode: string) => Test };
  const single: Ask[] = FILTERS.map(([param, value, keep, unread]) => ({
    ask: { [param]: value },
    keep: (mode) => (unread.includes(mode) ? () => true : keep),
  }));
  const asks: Ask[] = [
    { ask: {}, keep: () => () => true },
    ...single,
    ...single.flatMap((a, i) =>
      single.slice(i + 1).map((c): Ask => ({
        ask: { ...a.ask, ...c.ask },
        keep: (mode) => (b, l) => a.keep(mode)(b, l) && c.keep(mode)(b, l),
      })),
    ),
  ];
  const wanted = (mode: Mode, [year, from, to]: (typeof PERIODS)[number], keep: Test): Kept[] =>
    BILLS.filter((b) => b.year === year && b.date >= from && b.date <= to)
      // Sale buttons read bills with a sale amount, return ones with a return amount; Employ Sales reads both.
      .filter((b) => mode === 'employee' || b.ret === mode.endsWith('-return'))
      .map((b) => ({ b, lines: b.lines.filter((l) => keep(b, l)) }))
      .filter((k) => k.lines.length > 0);

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-sales');
    for (const [code, p] of Object.entries(PARTY))
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_CITY"=$3,"AC_AREA"=$4,"AC_STATE"=$5 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        ...[code, p.city, p.area, p.state],
      );
    await shop.exec(`UPDATE "ITEM_MAST" SET "PR_CODE"='EW' WHERE tenant_id=$1 AND "IT_CODE"='ORS'`);
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST1', vchDate: DAY2, empCode: '001', ...TAX },
      lines: [
        {
          ...{ itCode: 'ORG', pcs: 1, grossWt: 2.1, netWt: 2, rate: 6600 },
          ...{ labourType: 'per_gram', labourRate: 500, otherAmount: 100 },
        },
        { itCode: 'ORS', pcs: 2, grossWt: 50, netWt: 50, rate: 80 },
      ],
      ...{ cashAmt: 18800, kasarAmount: 49 },
    });
    await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST2', vchDate: DAY2, empCode: '002', ...TAX },
      lines: [{ itCode: 'ORS', pcs: 1, grossWt: 10.5, netWt: 10, rate: 90 }],
      ...{ discountAmount: 100, chequeAmt: 500, bankAc: 'BANK', chequeNo: '77' },
    });
  }, 240_000);
  afterAll(async () => shop?.close());

  for (const [year, mode] of [YEAR, NEXT].flatMap((y) => MODES.map((m) => [y, m] as const)))
    it(`${year} ${mode}: bills, lines, bands and totals of every filter and period`, async () => {
      await open(year);
      const canonical = mode.replace('-return', '');
      let seen = 0;
      for (const period of PERIODS.filter(([y]) => y === year)) {
        const [, fromDate, toDate] = period;
        for (const { ask, keep } of asks) {
          const what = `${mode} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          const want = wanted(mode, period, keep(canonical));
          const report = await get({ ...params(mode), fromDate, toDate, ...ask });
          const cells = (level: string): Record<string, unknown>[] =>
            report.rows
              .filter((r: { level: string }) => r.level === level)
              .map((r: { cells: Record<string, unknown> }) => r.cells);
          const matches = (got: Record<string, unknown>[], list: Record<string, unknown>[]) => {
            const text = (rows: Record<string, unknown>[]) =>
              rows
                .map((row) => JSON.stringify(Object.keys(list[0] ?? {}).map((k) => row[k])))
                .sort();
            expect(got.length, what).toBe(list.length);
            expect(text(got), what).toEqual(text(list));
          };
          const hasBills = /^(report|register|employee)/.test(mode);
          const billMode = mode === 'report-return' ? 'report' : mode;
          matches(cells('voucher'), hasBills ? want.map((k) => billCells(billMode, k.b)) : []);
          const hasLines = !['group', 'employee', 'register-return'].includes(mode);
          matches(
            cells('line'),
            hasLines ? want.flatMap((k) => k.lines.map((l) => lineCells(mode, k.b, l))) : [],
          );
          if (want.length) expect(report.totals, what).toMatchObject(totals(mode, want));
          else
            expect(
              Object.values(report.totals).every((v) => v === 0),
              what,
            ).toBe(true);
          // Every band with sums: the same bills and lines, cut by the band's keys.
          const of = BANDS[mode] ?? [];
          const bands = new Map<string, Kept[]>();
          for (const { b, lines } of want)
            for (const l of lines)
              of.forEach((_, depth) => {
                const key = of
                  .slice(0, depth + 1)
                  .map((f) => f(b, l))
                  .join('|');
                const band = bands.get(key) ?? [];
                const mine = band.find((k) => k.b === b);
                if (mine) mine.lines.push(l);
                else band.push({ b, lines: [l] });
                bands.set(key, band);
              });
          if (of.length) {
            const path: string[] = [];
            const got = report.groups.map(
              (g: { depth: number; key: string; totals: Record<string, number> }) => {
                path.splice(g.depth, path.length, g.key);
                return [path.join('|'), g.totals] as const;
              },
            );
            expect(got.map(([key]: [string]) => key).sort(), what).toEqual(
              [...bands.keys()].sort(),
            );
            for (const [key, sums] of got)
              expect(sums, `${what} ${key}`).toMatchObject(totals(mode, bands.get(key)!));
          }
          seen += want.length;
        }
      }
      // The new year has one bill and no return.
      if (year === YEAR || !mode.endsWith('-return')) expect(seen).toBeGreaterThan(10);
    }, 120_000);

  // The new year first: the shop is open in it, and the sign-ins are counted.
  for (const [year, mode] of [NEXT, YEAR].flatMap((y) =>
    (['wh-sales', 'wh-summ', 'emp-wh-sales', 'counter'] as const).map((m) => [y, m] as const),
  ))
    it(`${year} ${mode}: lines, bands and totals of every filter and period`, async () => {
      const more: Ask[] = [
        { ask: { bookCode: 'WHS' }, keep: () => (b) => b.book === 'WHS' },
        { ask: { acCode: 'WHOL1' }, keep: () => (b) => b.ac === 'WHOL1' },
        { ask: { city: 'KADI' }, keep: () => (b) => PARTY[b.ac].city === 'KADI' },
      ];
      const all = [
        ...asks,
        ...more,
        ...more.flatMap((a) =>
          single
            .filter((c) => !Object.keys(c.ask).some((k) => k in a.ask))
            .map((c): Ask => ({
              ask: { ...a.ask, ...c.ask },
              keep: (m) => (b, l) => a.keep(m)(b, l) && c.keep(m)(b, l),
            })),
        ),
      ];
      let seen = 0;
      await open(year);
      for (const [, fromDate, toDate] of PERIODS.filter(([y]) => y === year)) {
        for (const { ask, keep } of all) {
          const what = `${mode} ${year} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          // Counter Sales: the goods that left on a sale, retail and wholesale. Emp WhSales: only goods given.
          const from =
            mode === 'counter' ? [...BILLS.filter((b) => !b.ret), ...WHOLESALE] : WHOLESALE;
          const want = from
            .filter((b) => b.year === year && b.date >= fromDate && b.date <= toDate)
            .flatMap((b) => b.lines.map((l) => ({ b, l })))
            .filter(({ l }) => mode === 'wh-sales' || mode === 'wh-summ' || l.entry !== 'R')
            .filter(({ b, l }) => keep(mode)(b, l));
          type Row = (typeof want)[number];
          const sums = (rows: Row[]) => ({
            pcs: sum(rows, ({ l }) => l.pcs),
            gwt: sum(rows, ({ l }) => l.gwt),
            nwt: sum(rows, ({ l }) => l.nwt),
            netAmt: sum(rows, ({ l }) => net(l)),
            ...(mode === 'counter'
              ? {
                  itemAmt: sum(rows, ({ l }) => l.itm),
                  lbrAmt: sum(rows, ({ l }) => l.lbr),
                  othAmt: sum(rows, ({ l }) => l.oth),
                }
              : { fine: sum(rows, ({ l }) => l.fine!) }),
          });
          const report = await get({ mode, fromDate, toDate, ...ask });
          const list = ['wh-sales', 'counter'].includes(mode)
            ? want.map(({ b, l }) => ({
                ...{ vchNo: b.vch, vchDate: b.date, pcs: l.pcs, gwt: l.gwt, nwt: l.nwt },
                ...(mode === 'counter'
                  ? { tagNo: l.tag, rate: l.rate, itemAmt: l.itm, netAmt: net(l) }
                  : { touch: l.touch, fine: l.fine, netAmt: 0 }),
              }))
            : [];
          const text = (rows: Record<string, unknown>[]) =>
            rows.map((row) => JSON.stringify(Object.keys(list[0] ?? {}).map((k) => row[k]))).sort();
          const got = report.rows.map((x: { cells: Record<string, unknown> }) => x.cells);
          expect(got.length, what).toBe(list.length);
          expect(text(got), what).toEqual(text(list));
          expect(report.totals, what).toMatchObject(sums(want));
          const keys: ((row: Row) => string)[] =
            mode === 'counter'
              ? [() => '0']
              : mode === 'emp-wh-sales'
                ? [() => 'I', ({ b }) => b.emp, ({ b }) => b.book + b.vch]
                : [
                    ({ l }) => l.entry!,
                    ({ b }) => b.book,
                    ({ l }) => ITEM[l.it].type,
                    ({ b }) => b.ac,
                  ];
          const path: string[] = [];
          const bands = (
            report.groups as { depth: number; key: string; totals: Record<string, number> }[]
          )
            .map((g) => {
              path.splice(g.depth, path.length, g.key);
              return { path: [...path], totals: g.totals };
            })
            .filter((g) => g.path.length <= keys.length);
          const pathOf = (row: Row, length: number) =>
            keys
              .slice(0, length)
              .map((f) => f(row))
              .join('|');
          expect(bands.map((g) => g.path.join('|')).sort(), what).toEqual(
            [...new Set(keys.flatMap((_, i) => want.map((row) => pathOf(row, i + 1))))].sort(),
          );
          for (const band of bands)
            // The book band of the wholesale prints and the first band of Emp WhSales carry no sums.
            if (Object.keys(band.totals).length)
              expect(band.totals, `${what} ${band.path}`).toMatchObject(
                sums(want.filter((row) => pathOf(row, band.path.length) === band.path.join('|'))),
              );
          seen += want.length;
        }
      }
      // The new year has no wholesale voucher.
      if (year === YEAR || mode === 'counter') expect(seen).toBeGreaterThan(10);
      else expect(seen).toBe(0);
    }, 120_000);

  it('the file prints the lines and the totals of the screen', async () => {
    await open(YEAR);
    for (const mode of MODES) {
      const query = { ...params(mode), fromDate: DAY1, toDate: DAY2 };
      const screen = await get(query);
      const csv = await shop.call(
        'GET',
        `/reports/sales-report/export.csv?${new URLSearchParams(query)}`,
      );
      expect(csv.status, mode).toBe(200);
      const money = screen.columns
        .map((c: { key: string; type?: string }) => screen.totals[c.key])
        .filter((v: unknown) => typeof v === 'number' && v !== 0);
      expect(money.length, mode).toBeGreaterThan(0);
      if (mode === 'employee') continue; // its print has no grand total (EmpSaleReport.xml)
      const last = csv.body.trim().split(/\r?\n/).at(-1)!;
      for (const value of money) expect(last, `${mode} ${value}`).toContain(String(value));
    }
  });

  it('a bill opened from the report, changed and saved: every button and the order question show it', async () => {
    await open(YEAR);
    const ask = { fromDate: DAY2, toDate: DAY2, acCode: 'CUST1' };
    const before = await get({ mode: 'report', ...ask });
    const [row] = before.rows;
    expect(row.voucherKey).toContain('00004');
    const at = `coBook=SL&coYear=${YEAR}`;
    const { version } = await shop.ok('GET', `/sales/00004?${at}`);
    // 2 g x 6700 + 1000 + 100 = 14500 and 4000: 18500, tax 555, 19055; less 18800 cash and 55 kasar is 200.
    await shop.ok('PUT', `/sales/00004?${at}`, {
      ...{ coBook: 'SL', acCode: 'CUST1', vchDate: DAY2, empCode: '001', ...TAX },
      expectedVersion: version,
      lines: [
        {
          ...{ itCode: 'ORG', pcs: 1, grossWt: 2.1, netWt: 2, rate: 6700 },
          ...{ labourType: 'per_gram', labourRate: 500, otherAmount: 100 },
          ...{ ordNo: '00001', ordYrcd: YEAR, ordDbcd: 'SOR', ordSrno: 1 },
        },
        { itCode: 'ORS', pcs: 2, grossWt: 50, netWt: 50, rate: 80 },
      ],
      ...{ cashAmt: 18800, kasarAmount: 55 },
    });
    const totalsOf = async (mode: string, more = {}) =>
      (await get({ mode, ...ask, ...more })).totals;
    expect(await totalsOf('report')).toMatchObject({ itmAmt: 18500, taxAmt: 555, vchAmt: 19055 });
    expect(await totalsOf('register')).toMatchObject({ kasarAmt: 55, billOs: 200, nwt: 52 });
    expect(await totalsOf('item')).toMatchObject({ itmAmtLine: 17400, lineNetAmt: 18500 });
    expect(await totalsOf('group')).toMatchObject({ itmTotAmt: 19055 });
    expect(await totalsOf('employee')).toMatchObject({ totAmt: 19055, vchAmt: 19000 });
    expect(await totalsOf('with-order')).toMatchObject({ nwt: 52, lineNetAmt: 18500 });
    // "Only Item Sales With Order", Yes: the line that came from the order.
    const ordered = await get({ mode: 'with-order', ...ask, orderOnly: 'Y' });
    expect(ordered.rows).toHaveLength(1);
    expect(ordered.rows[0].cells).toMatchObject({
      ...{ ordNo: '00001', ordYrcd: YEAR, ordDbcd: 'SOR', nwt: 2, lineNetAmt: 14500 },
    });
    expect(ordered.totals).toMatchObject({ pcs: 1, nwt: 2, lineNetAmt: 14500 });
  });
});
