import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Order Report every way: the six buttons, every filter alone and two together, the year, one day, an
 * empty month and the new year, with an order whose advance is used in two years. What must come out is worked out from
 * ORDERS, every order and every use of its advance written down by hand from the vouchers, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };

const PARTY = {
  CUST1: { name: 'Retail One', city: 'SURAT', area: 'NORTH' },
  CUST2: { name: 'Retail Two', city: 'RAJKOT', area: 'NORTH' },
};
const ITEM = { ORG: 'GOLD ORNAMETNS', ORS: 'SILVER ORNAMENTS' };
interface Line {
  it: keyof typeof ITEM;
  design: string;
  size: string;
  pcs: number;
  nwt: number;
  rate: number;
  itm: number;
  lbrRate: number;
  lbr: number;
  oth: number;
}
/** A bill or an Order Cancel that took a part of the advance. */
interface Use {
  year: string;
  book: string;
  vch: string;
  date: string;
  amt: number;
  party: string;
  bill: number;
}
interface Order {
  year: string;
  date: string;
  vch: string;
  ac: keyof typeof PARTY;
  name: string;
  total: number;
  cash: number;
  card: number;
  chq: number;
  oldGold: number;
  oldFine: number;
  lines: Line[];
  uses: Use[];
}
const line = (
  it: Line['it'],
  [pcs, nwt, rate, itm]: [number, number, number, number],
  extra: Partial<Line> = {},
): Line => ({
  ...{ it, pcs, nwt, rate, itm, design: '', size: '', lbrRate: 0, lbr: 0, oth: 0 },
  ...extra,
});
const order = (
  [year, date, vch, ac, name]: [string, string, string, Order['ac'], string],
  lines: Line[],
  rest: Partial<Order> & { total: number },
): Order => ({
  ...{ year, date, vch, ac, name, lines, uses: [] },
  ...{ cash: 0, card: 0, chq: 0, oldGold: 0, oldFine: 0 },
  ...rest,
});
const ORDERS: Order[] = [
  order(
    [YEAR, DAY1, '00001', 'CUST1', 'Retail One'],
    [line('ORG', [1, 8, 6600, 52800])],
    // Sale bill 2 took all of it: 52800 and 1584 tax.
    {
      ...{ total: 54384, cash: 20000 },
      uses: [
        {
          ...{ year: YEAR, book: 'SL', vch: '00002', date: DAY1, amt: 20000 },
          ...{ party: 'Retail One', bill: 54384 },
        },
      ],
    },
  ),
  order([YEAR, DAY1, '00002', 'CUST2', 'Retail Two'], [line('ORG', [1, 4, 6600, 26400])], {
    ...{ total: 27192, cash: 3000 },
    uses: [
      {
        ...{ year: YEAR, book: 'ORC', vch: '00001', date: DAY1, amt: 3000 },
        ...{ party: 'ORDER CANCEL', bill: 0 },
      },
    ],
  }),
  // 23475 and 3200 with 3%: 27475.25, to the rupee. The advance is 1000, 700, 300 and 4800 in old gold.
  order(
    [YEAR, DAY2, '00003', 'CUST1', 'Asha'],
    [
      line('ORG', [1, 3.5, 6600, 23100], {
        ...{ design: 'D-1', size: '12', lbrRate: 100, lbr: 350, oth: 25 },
      }),
      line('ORS', [2, 40, 80, 3200]),
    ],
    {
      ...{ total: 27475, cash: 1000, card: 700, chq: 300, oldGold: 4800, oldFine: 0.8 },
      uses: [
        {
          ...{ year: YEAR, book: 'SL', vch: '00004', date: DAY2, amt: 1800 },
          ...{ party: 'Retail One', bill: 6798 },
        },
        {
          ...{ year: NEXT, book: 'SL', vch: '00002', date: DAY3, amt: 5000 },
          ...{ party: 'Retail One', bill: 6901 },
        },
      ],
    },
  ),
  // No advance: it stays in its own year.
  order(
    [YEAR, DAY2, '00004', 'CUST2', 'Retail Two'],
    [line('ORG', [1, 2, 6600, 13200], { design: 'D-1' })],
    { total: 13596 },
  ),
  order([NEXT, DAY3, '00001', 'CUST2', 'Retail Two'], [line('ORG', [1, 5, 6700, 33500])], {
    total: 34505,
    cash: 900,
  }),
];

const MODES = ['report', 'advance', 'adjust', 'with-bill', 'pending', 'summary', 'only-summary'];
type Test = (o: Order) => boolean;
/**
 * Bill Wise Adjust takes City and Area from the party of the bill, not of the order (OrdAdjBillWise.xml links AC_MAST to
 * SL_DATA): the advance itself and an Order Cancel have no bill and are left out. Both bills here are of CUST1.
 */
const BILL_CITY: Record<string, string> = { city: PARTY.CUST1.city, area: PARTY.CUST1.area };
/** RP_ALL.cs:8313-8336: book, party, city, area and the name on the order. */
const FILTERS: [param: string, value: string, keep: Test][] = [
  ['bookCode', 'SOR', () => true],
  ['bookCode', 'SL', () => false],
  ['acCode', 'CUST1', (o) => o.ac === 'CUST1'],
  ['city', 'RAJKOT', (o) => PARTY[o.ac].city === 'RAJKOT'],
  ['area', 'NORTH', (o) => PARTY[o.ac].area === 'NORTH'],
  ['custName', 'Asha', (o) => o.name === 'Asha'],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [NEXT, '2010-01-01', DAY3],
  [NEXT, DAY3, DAY3],
  [YEAR, '2010-01-01', DAY3],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
];

const sum = <T>(rows: T[], of: (row: T) => number) =>
  Math.round(rows.reduce((n, row) => n + of(row), 0) * 1000) / 1000;
const advance = (o: Order) => o.cash + o.card + o.chq + o.oldGold;
const used = (o: Order, until: (year: string) => boolean) =>
  sum(
    o.uses.filter((u) => until(u.year)),
    (u) => u.amt,
  );
/** The database of a year: its own orders, and earlier ones with advance left when it opened (BtmSchm.cs:2937-3145). */
const inYear = (o: Order, year: string) =>
  o.year === year || (o.year < year && advance(o) - used(o, (y) => y < year) > 0);

(enabled ? describe : describe.skip)('Order Report, every way', () => {
  let shop: Shop;
  const get = async (mode: string, query: Record<string, string>) => {
    const params =
      mode === 'only-summary'
        ? { mode: 'summary', onlySummary: 'Y', ...query }
        : { mode, ...query };
    const r = await shop.call('GET', `/reports/order-report?${new URLSearchParams(params)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  const open = async (year: string) => {
    if (shop.year !== year) await shop.openYear(year);
  };
  const asks: { ask: Record<string, string>; keep: Test }[] = [{ ask: {}, keep: () => true }];
  FILTERS.forEach(([param, value, keep], i) => {
    asks.push({ ask: { [param]: value }, keep });
    for (const [other, with_, also] of FILTERS.slice(i + 1))
      if (other !== param)
        asks.push({
          ask: { [param]: value, [other]: with_ },
          keep: (o) => keep(o) && also(o),
        });
  });

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-order');
    for (const [code, p] of Object.entries(PARTY))
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_CITY"=$3,"AC_AREA"=$4 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        ...[code, p.city, p.area],
      );
    const sale = (vchDate: string, rate: number, from: object) =>
      shop.ok('POST', '/sales', {
        ...{ coBook: 'SL', acCode: 'CUST1', vchDate, ...TAX },
        lines: [{ itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, rate }],
        orders: [{ ordNo: '00003', ordBook: 'SOR', ...from }],
      });
    const enter = (o: Order, more: object = {}) =>
      shop.ok('POST', '/sales-orders?coBook=SOR', {
        ...{ acCode: o.ac, acName: o.name, vchDate: o.date, ...TAX, advanceAmount: o.cash },
        lines: o.lines.map((l) => ({
          ...{ itCode: l.it, designNo: l.design, itmSize: l.size, pcs: l.pcs },
          ...{ grossWt: l.nwt, netWt: l.nwt, touch: 92, rate: l.rate, components: [] },
          ...(l.lbr ? { labourType: 'per_gram', labourRate: l.lbrRate } : {}),
          otherAmount: l.oth,
        })),
        ...more,
      });
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    await enter(ORDERS[2]!, {
      ...{ deliveryDate: '2026-04-20', cardAmount: 700, cardAc: 'BANK' },
      ...{ chequeAmount: 300, bankAc: 'BANK', chequeNo: '5' },
      oldMetalRows: [
        {
          ...{ itCode: 'OG', metal: 'G', grossWt: 1, netWt: 1, touch: 80, fineWt: 0.8 },
          ...{ rate: 6000, amount: 4800 },
        },
      ],
    });
    await enter(ORDERS[3]!);
    await sale(DAY2, 6600, { amount: 1800 });
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    await sale(DAY3, 6700, { ordYear: YEAR, amount: 5000 });
    await enter(ORDERS[4]!);
  }, 240_000);
  afterAll(async () => shop?.close());

  for (const [year, mode] of [NEXT, YEAR].flatMap((y) => MODES.map((x) => [y, x] as const)))
    it(`${year} ${mode}: orders, lines, bands and totals of every filter and period`, async () => {
      await open(year);
      let seen = 0;
      for (const [, fromDate, toDate] of PERIODS.filter(([y]) => y === year))
        for (const { ask, keep } of asks) {
          const what = `${mode} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          const want = ORDERS.filter(
            (o) => inYear(o, year) && o.date >= fromDate && o.date <= toDate && keep(o),
          );
          const report = await get(mode, { fromDate, toDate, ...ask });
          const same = (got: Record<string, unknown>[], list: Record<string, unknown>[]) => {
            const keys = Object.keys(list[0] ?? {});
            const text = (rows: Record<string, unknown>[]) =>
              rows.map((row) => JSON.stringify(keys.map((k) => row[k]))).sort();
            expect(got.length, what).toBe(list.length);
            expect(text(got), what).toEqual(text(list));
          };
          const cells = (level: string): Record<string, unknown>[] =>
            report.rows
              .filter((r: { level: string }) => r.level === level)
              .map((r: { cells: Record<string, unknown> }) => r.cells);
          const bands = (depth: number): Record<string, unknown>[] =>
            report.groups
              .filter((g: { depth: number }) => g.depth === depth)
              .map((g: { key: string; label: string; totals: object }) => ({
                ...{ key: g.key, label: g.label },
                ...g.totals,
              }));
          const ofBill = Object.keys(ask).filter((k) => k in BILL_CITY);
          const lines = want.flatMap((o) => o.lines.map((l) => ({ o, l })));
          const pieces = (rows: typeof lines) => ({
            pcs: sum(rows, ({ l }) => l.pcs),
            nwt: sum(rows, ({ l }) => l.nwt),
          });
          const gone = (o: Order) => used(o, (y) => y <= year);
          if (mode === 'report' || mode === 'pending')
            same(
              cells('voucher'),
              want.map((o) => ({
                ...{ vchNo: o.vch, vchDate: o.date, acName: o.name, advAmt: advance(o) },
                ...(mode === 'pending' ? { oldGl: o.oldFine } : {}),
              })),
            );
          if (mode === 'report')
            same(
              cells('line'),
              lines.map(({ l }) => ({
                ...{ itCode: l.it, itName: ITEM[l.it], designNo: l.design, itmSize: l.size },
                ...{ pcs: l.pcs, nwt: l.nwt, itmRate: l.rate, itmAmt: l.itm },
                ...{ lbrRate: l.lbrRate, lbrAmt: l.lbr, othAmt: l.oth },
                netAmt: l.itm + l.lbr + l.oth,
              })),
            );
          if (mode === 'pending')
            same(
              cells('line'),
              lines.map(({ l }) => ({ itCode: l.it, itmSize: l.size, pcs: l.pcs, nwt: l.nwt })),
            );
          if (mode === 'advance')
            same(
              cells('voucher'),
              want.map((o) => ({
                ...{ vchNo: o.vch, vchDate: o.date, totAmt: o.total, cashAmt: o.cash },
                ...{ cardAmt: o.card, chqAmt: o.chq, oldGlAmt: o.oldGold, oldSlAmt: 0 },
                advAmt: advance(o),
              })),
            );
          if (mode === 'adjust') {
            // An order without an advance has no adjustment row: its band has no name and no amount.
            const sums = (rows: Order[]) => ({
              plusAmt: sum(rows, advance),
              minusAmt: sum(rows, gone),
              balAmt: sum(rows, (o) => advance(o) - gone(o)),
            });
            same(
              bands(0),
              want.map((o) => ({ key: advance(o) ? `01${o.year}SOR${o.vch}` : '', ...sums([o]) })),
            );
            expect(report.totals, what).toMatchObject(sums(want));
          }
          if (mode === 'with-bill') {
            const other = asks.find((x) => {
              const left = Object.entries(ask).filter(([k]) => !(k in BILL_CITY));
              return JSON.stringify(x.ask) === JSON.stringify(Object.fromEntries(left));
            })!;
            const billFits = ofBill.every((k) => ask[k] === BILL_CITY[k]);
            const rows = ORDERS.filter(
              (o) => inYear(o, year) && o.date >= fromDate && o.date <= toDate && other.keep(o),
            )
              .map((o) => ({
                o,
                uses: o.uses.filter(
                  (u) => u.year <= year && (!ofBill.length || (u.bill > 0 && billFits)),
                ),
              }))
              .filter((x) => !ofBill.length || x.uses.length > 0);
            same(
              cells('line'),
              // The advance itself (ORD_SIGN '+') prints no line: OrdAdjBillWise Section5.
              rows.flatMap(({ uses }) => [
                ...uses.map((u) => ({
                  ...{ adjBook: u.book, adjVchNo: u.vch, adjVchDate: u.date },
                  // An Order Cancel line has no SL_DATA row: TOT_AMT is NULL, printed blank (G501, OrdAdjBillWise.xml:725).
                  ...{
                    billParty: u.party,
                    billTotAmt: u.party === 'ORDER CANCEL' ? null : u.bill,
                    adjAmt: u.amt,
                  },
                })),
              ]),
            );
            same(
              bands(1),
              rows.map(({ o, uses }) => {
                const adjAmt = sum(uses, (u) => u.amt);
                return { key: o.vch, advAmt: advance(o), adjAmt, pendingAmt: advance(o) - adjAmt };
              }),
            );
          }
          if (mode === 'summary' || mode === 'only-summary') {
            same(
              cells('line'),
              mode === 'summary'
                ? lines.map(({ o, l }) => ({
                    ...{ itName: ITEM[l.it], vchNo: o.vch, vchDate: o.date, acName: o.name },
                    ...{ itmSize: l.size, pcs: l.pcs, nwt: l.nwt },
                  }))
                : [],
            );
            // The band is the tag (N: none) and the design together.
            const designs = [...new Set(lines.map(({ l }) => l.design))];
            same(
              bands(0),
              designs.map((d) => ({
                ...{ key: `N${d}`, ...pieces(lines.filter(({ l }) => l.design === d)) },
              })),
            );
          }
          if (['report', 'pending', 'summary', 'only-summary'].includes(mode))
            expect(report.totals, what).toMatchObject(pieces(lines));
          seen += want.length;
        }
      expect(seen).toBeGreaterThan(10);
    }, 120_000);

  it('the file prints the orders of the screen and the last line', async () => {
    await open(YEAR);
    const query = new URLSearchParams({ mode: 'report', fromDate: DAY1, toDate: DAY2 });
    const csv = await shop.call('GET', `/reports/order-report/export.csv?${query}`);
    expect(csv.status).toBe(200);
    const rows = csv.body.trim().split(/\r?\n/);
    for (const o of ORDERS.filter((x) => x.year === YEAR)) {
      const head = rows.find((r: string) => r.includes(`,${o.vch},`) && r.includes(o.name))!;
      expect(head, o.vch).toContain(advance(o).toFixed(2));
      for (const l of o.lines)
        expect(
          rows.some((r: string) => r.includes(ITEM[l.it]) && r.includes(l.nwt.toFixed(3))),
          o.vch,
        ).toBe(true);
    }
    expect(rows.at(-1)).toMatch(/^"?Total :.*,6,57\.500/);
  });

  it('the bill of the new year deleted: the advance is pending again', async () => {
    await open(NEXT);
    expect((await shop.remove('/sales/00002', `coBook=SL&coYear=${NEXT}`)).status).toBe(200);
    const { totals } = await get('adjust', { fromDate: DAY2, toDate: DAY2 });
    expect(totals).toMatchObject({ plusAmt: 6800, minusAmt: 1800, balAmt: 5000 });
  });
});
