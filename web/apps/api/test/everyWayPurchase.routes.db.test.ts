import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Purchase Rpt every way: the seven buttons, every filter alone and two together, the year, one day, an
 * empty month and the new year. Every printed line, band and total is worked out from BILLS, the purchases and returns
 * written down by hand from the vouchers, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };

const ITEM = {
  ORG: { name: 'GOLD ORNAMETNS', type: 'G', product: 'OR', group: 'GO' },
  ORS: { name: 'SILVER ORNAMENTS', type: 'S', product: 'EW', group: 'SL' },
  OG: { name: 'OLD GOLD', type: 'G', product: 'OG', group: 'OG' },
};
const TYPE: Record<string, string> = { G: 'GOLD', S: 'SILVER' };
const GROUP: Record<string, string> = {
  GO: 'GOLD ORNAMENTS',
  SL: 'SILVER ORNAMENTS',
  OG: 'OLD GOLD',
};
const PARTY = {
  CUST1: { name: 'Retail One', city: 'SURAT', area: 'NORTH' },
  CUST2: { name: 'Retail Two', city: 'RAJKOT', area: 'NORTH' },
  SUPP1: { name: 'Supplier One', city: 'RAJKOT', area: 'SOUTH' },
};
const BOOK: Record<string, { name: string; out?: true }> = {
  '043': { name: 'Gold URD Purchase' },
  '348': { name: 'Debit Note', out: true },
  PR: { name: 'Purchase' },
  PRT: { name: 'Purchase Return', out: true },
};
interface Line {
  it: keyof typeof ITEM;
  tag: string;
  pcs: number;
  gwt: number;
  nwt: number;
  touch: number;
  fine: number;
  rate: number;
  /** Fine x rate. */
  itm: number;
  lbrRate: number;
  lbr: number;
  oth: number;
}
interface Bill {
  book: string;
  year: string;
  date: string;
  vch: string;
  ac: keyof typeof PARTY;
  billNo: string;
  lines: Line[];
  disc: number;
  tax: number;
  total: number;
  cash: number;
  card: number;
  chq: number;
  kasar: number;
  os: number;
}
const line = (
  it: Line['it'],
  [pcs, gwt, nwt, touch, fine, rate, itm]: number[],
  extra: Partial<Line> = {},
): Line => ({
  ...{ it, tag: '', pcs: pcs!, gwt: gwt!, nwt: nwt!, touch: touch!, fine: fine! },
  ...{ rate: rate!, itm: itm!, lbrRate: 0, lbr: 0, oth: 0 },
  ...extra,
});
const bill = (
  [book, year, date, vch, ac, billNo]: [string, string, string, string, Bill['ac'], string],
  lines: Line[],
  money: Pick<Bill, 'tax' | 'total' | 'os'> & Partial<Bill>,
): Bill => ({
  ...{ book, year, date, vch, ac, billNo, lines, disc: 0, cash: 0, card: 0, chq: 0, kasar: 0 },
  ...money,
});
const BILLS: Bill[] = [
  // The old gold of sale bill 1.
  bill(['043', YEAR, DAY1, '00001', 'CUST2', ''], [line('OG', [0, 2, 2, 80, 1.6, 6000, 9600])], {
    tax: 0,
    total: 9600,
    os: 9600,
  }),
  bill(
    ['348', YEAR, DAY1, '00001', 'SUPP1', ''],
    [line('ORG', [1, 10, 10, 92, 9.2, 6000, 55200], { tag: 'N' })],
    { tax: 1656, total: 56856, os: 56856 },
  ),
  bill(
    ['PR', YEAR, DAY1, '00001', 'SUPP1', 'B-1'],
    [
      line('ORG', [2, 20.5, 20, 92, 18.4, 6000, 110400], { lbrRate: 100, lbr: 2000 }),
      line('ORG', [5, 50, 50, 92, 46, 6000, 276000]),
    ],
    { tax: 11652, total: 400052, cash: 10000, os: 390052 },
  ),
  bill(
    ['PRT', YEAR, DAY1, '00001', 'SUPP1', ''],
    [line('ORG', [1, 10, 10, 0, 10, 6000, 60000], { tag: 'ORG100002' })],
    { tax: 0, total: 60000, os: 60000 },
  ),
  // 80 fine x 90 + 200 + 50 = 7450, 1 fine x 6000: 13450 less 450 is 13000, tax 390.
  bill(
    ['PR', YEAR, DAY2, '00002', 'CUST1', 'B-7'],
    [
      line('ORS', [3, 101.5, 100, 80, 80, 90, 7200], { lbrRate: 2, lbr: 200, oth: 50 }),
      line('ORG', [1, 2, 2, 50, 1, 6000, 6000]),
    ],
    { disc: 450, tax: 390, total: 13390, cash: 1000, card: 500, chq: 700, kasar: 4, os: 11186 },
  ),
  // 11040 and 331.20 tax: 11371.20, rounded to the rupee.
  bill(
    ['PR', NEXT, DAY3, '00001', 'SUPP1', 'N-1'],
    [line('ORG', [1, 2, 2, 92, 1.84, 6000, 11040])],
    { tax: 331.2, total: 11371, os: 11371 },
  ),
];

const MODES = ['report', 'register', 'item', 'bill', 'party', 'group', 'party-summary'] as const;
type Mode = (typeof MODES)[number];
type Test = (b: Bill, l: Line) => boolean;
/** Only Item Wise and Group Purc read the item boxes (RP_ALL.cs:8012-8040, :12070-12098). */
const BY_ITEM: Mode[] = ['item', 'group'];
const FILTERS: [param: string, value: string, keep: Test, itemBox?: true][] = [
  ['bookCode', 'PR', (b) => b.book === 'PR'],
  ['acCode', 'SUPP1', (b) => b.ac === 'SUPP1'],
  ['city', 'RAJKOT', (b) => PARTY[b.ac].city === 'RAJKOT'],
  ['area', 'NORTH', (b) => PARTY[b.ac].area === 'NORTH'],
  ['prCode', 'OR', (_, l) => ITEM[l.it].product === 'OR', true],
  ['grCode', 'SL', (_, l) => ITEM[l.it].group === 'SL', true],
  ['itemType', 'G', (_, l) => ITEM[l.it].type === 'G', true],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2010-01-01', DAY3],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, '2010-01-01', DAY3],
  [NEXT, DAY3, DAY3],
];

const sum = <T>(rows: T[], of: (row: T) => number) =>
  Math.round(rows.reduce((n, row) => n + of(row), 0) * 1000) / 1000;
const m = (v: number) => v.toFixed(2);
const w = (v: number) => v.toFixed(3);
const net = (l: Line) => l.itm + l.lbr + l.oth;
const billNet = (b: Bill) => sum(b.lines, net);
const day = (iso: string) => iso.split('-').reverse().join('/');

type Cells = Record<string, string>;
interface Kept {
  b: Bill;
  lines: Line[];
}
/** What a button prints for each bill and line, and for each band and the end. */
interface Printed {
  bills?: (b: Bill) => Cells;
  lines?: (b: Bill, l: Line) => Cells;
  bands: (kept: Kept[]) => Cells[];
}
const flat = (kept: Kept[]) => kept.flatMap(({ b, lines }) => lines.map((l) => ({ b, l })));
type Flat = ReturnType<typeof flat>;
/** One entry for each key, in no order. */
const cut = <T>(rows: T[], key: (row: T) => string): [string, T[]][] =>
  [...new Set(rows.map(key))].map((k) => [k, rows.filter((row) => key(row) === k)]);

const partyLine = ({ l }: Flat[number]) => ({
  ...{ itCode: l.it, itName: ITEM[l.it].name, pcs: String(l.pcs), gwt: w(l.gwt), nwt: w(l.nwt) },
  ...{ touch: m(l.touch), fine: w(l.fine), rate: m(l.rate), lbrOth: m(l.lbr + l.oth) },
  lineNetAmt: m(net(l)),
});
const partySums = (rows: Flat, signed: boolean) => {
  const of = (value: (l: Line) => number) =>
    sum(rows, ({ b, l }) => (signed && BOOK[b.book]!.out ? -value(l) : value(l)));
  return {
    ...{ pcs: String(of((l) => l.pcs)), gwt: w(of((l) => l.gwt)), nwt: w(of((l) => l.nwt)) },
    ...{ fine: w(of((l) => l.fine)), lbrOth: m(of((l) => l.lbr + l.oth)), lineNetAmt: m(of(net)) },
  };
};
const party: Printed = {
  bills: (b) => ({
    ...{ vchNo: b.vch, vchDate: day(b.date).replace(/\d\d(\d\d)$/, '$1') },
    bookParty: BOOK[b.book]!.name,
    ...{ vPcs: String(sum(b.lines, (l) => l.pcs)), vGwt: w(sum(b.lines, (l) => l.gwt)) },
    ...{ vNwt: w(sum(b.lines, (l) => l.nwt)), vFine: w(sum(b.lines, (l) => l.fine)) },
    ...{ vLbrOth: m(sum(b.lines, (l) => l.lbr + l.oth)), totAmt: m(b.total) },
  }),
  lines: (b, l) => partyLine({ b, l }),
  bands: (kept) => [
    ...cut(flat(kept), ({ b }) => b.ac).flatMap(([, rows]) => [
      // Inside its own band a return is plus; the party and the end take it off (RP_ALL.cs:11136-11196, AcPurcRpt).
      ...cut(rows, ({ b }) => String(!!BOOK[b.book]!.out)).map(([, own]) => ({
        _band: 'Total :',
        ...partySums(own, false),
      })),
      { _band: 'Party Total :', ...partySums(rows, true) },
    ]),
    { _band: 'Total :', ...partySums(flat(kept), true) },
  ],
};
const registerSums = (kept: Kept[]) => ({
  totAmt: m(sum(kept, ({ b }) => b.total)),
  cashAmt: m(sum(kept, ({ b }) => b.cash)),
  creditAmt: m(sum(kept, ({ b }) => b.total - b.cash)),
});
const groupSums = (rows: Flat) => ({
  nwt: w(sum(rows, ({ l }) => l.nwt)),
  itmAmtLine: m(sum(rows, ({ l }) => l.itm)),
  lbrAmt: m(sum(rows, ({ l }) => l.lbr)),
  othAmt: m(sum(rows, ({ l }) => l.oth)),
  lineNetAmt: m(sum(rows, ({ l }) => net(l))),
  itmTotAmt: m(sum(rows, ({ l }) => net(l))),
});
const dash = (v: number) => (v ? m(v) : '-');
const PRINTED: Record<Mode, Printed> = {
  report: {
    bills: (b) => ({
      ...{ vchDate: day(b.date), vchNo: b.vch, acName: PARTY[b.ac].name, itmAmt: m(billNet(b)) },
      ...{ discAmt: m(b.disc), taxAmt: m(b.tax), vchAmt: m(b.total) },
    }),
    lines: (_, l) => ({
      // PurcReport Section5 hides the N of a line without a tag.
      ...{ tagNo: l.tag === 'N' ? '' : l.tag, itName: ITEM[l.it].name, pcs: String(l.pcs) },
      ...{ gwt: w(l.gwt), nwt: w(l.nwt), rate: m(l.rate), lbrRate: m(l.lbrRate), lbrAmt: m(l.lbr) },
      lineNetAmt: m(net(l)),
    }),
    bands: (kept) => [
      {
        ...{ _band: 'Total', itmAmt: m(sum(kept, ({ b }) => billNet(b))) },
        discAmt: m(sum(kept, ({ b }) => b.disc)),
        taxAmt: m(sum(kept, ({ b }) => b.tax)),
        vchAmt: m(sum(kept, ({ b }) => b.total)),
        pcs: String(sum(flat(kept), ({ l }) => l.pcs)),
        gwt: w(sum(flat(kept), ({ l }) => l.gwt)),
        nwt: w(sum(flat(kept), ({ l }) => l.nwt)),
        lbrAmt: m(sum(flat(kept), ({ l }) => l.lbr)),
      },
    ],
  },
  register: {
    bills: (b) => ({
      ...{ coBook: b.book, vchNo: b.vch, vchDate: day(b.date), partyName: PARTY[b.ac].name },
      ...{ totAmt: m(b.total), cashAmt: dash(b.cash), cardAmt: dash(b.card) },
      ...{ creditAmt: m(b.total - b.cash), kasarAmt: dash(b.kasar) },
    }),
    bands: (kept) => [
      ...cut(kept, ({ b }) => b.date).map(([, own]) => ({
        ...{ _band: 'DATE TOTAL :', ...registerSums(own) },
      })),
      { _band: 'GRAND TOTAL :', ...registerSums(kept) },
    ],
  },
  item: {
    lines: (b, l) => ({
      ...{ vchNo: b.vch, vchDate: day(b.date), partyName: PARTY[b.ac].name, pcs: String(l.pcs) },
      ...{ nwt: w(l.nwt), touch: m(l.touch), fine: w(l.fine), rate: m(l.rate) },
      ...{ itmAmtLine: m(l.itm), lineNetAmt: m(net(l)) },
    }),
    bands: (kept) => {
      const sums = (rows: Flat) => ({
        ...{ _band: 'Total :', nwt: w(sum(rows, ({ l }) => l.nwt)) },
        fine: w(sum(rows, ({ l }) => l.fine)),
        lineNetAmt: m(sum(rows, ({ l }) => net(l))),
      });
      return [...cut(flat(kept), ({ b }) => b.book).map(([, own]) => sums(own)), sums(flat(kept))];
    },
  },
  bill: {
    bills: (b) => ({
      ...{ vchDate: day(b.date), acName: PARTY[b.ac].name, netAmt: m(billNet(b)) },
      ...{ discAmt: m(b.disc), igstTax: '0.00', cgstTax: m(b.tax / 2), sgstTax: m(b.tax / 2) },
      ...{ totAmt: m(b.total), cashAmt: m(b.cash), cardAmt: m(b.card), chqAmt: m(b.chq) },
      ...{ kasarAmt: m(b.kasar), billOs: m(b.os) },
    }),
    lines: (_, l) => ({
      ...{ itName: ITEM[l.it].name, pcs: String(l.pcs), gwt: w(l.gwt), nwt: w(l.nwt) },
      ...{ rate: m(l.rate), itmAmtLine: m(l.itm), otherChg: m(l.lbr + l.oth) },
      lineNetAmt: m(net(l)),
    }),
    bands: () => [],
  },
  party,
  'party-summary': party,
  group: {
    bands: (kept) => [
      ...cut(flat(kept), ({ l }) => ITEM[l.it].type).flatMap(([type, rows]) => [
        { _band: TYPE[type]!, ...groupSums(rows) },
        ...cut(rows, ({ l }) => ITEM[l.it].group).map(([group, own]) => ({
          ...{ _band: GROUP[group]!, ...groupSums(own) },
        })),
      ]),
      { _band: 'Total:', ...groupSums(flat(kept)) },
    ],
  },
};

(enabled ? describe : describe.skip)('Purchase Rpt, every way', () => {
  let shop: Shop;
  const get = async (query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/purchase-report?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  const open = async (year: string) => {
    if (shop.year !== year) await shop.openYear(year);
  };
  type Ask = { ask: Record<string, string>; keep: (mode: Mode) => Test };
  const single: Ask[] = FILTERS.map(([param, value, keep, itemBox]) => ({
    ask: { [param]: value },
    keep: (mode) => (itemBox && !BY_ITEM.includes(mode) ? () => true : keep),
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
  const second = {
    ...{ coBook: 'PR', vchDate: DAY2, acCode: 'CUST1', billNo: 'B-7', ...TAX },
    lines: [
      {
        ...{ itCode: 'ORS', pcs: 3, grossWt: 101.5, netWt: 100, touch: 80, rate: 90 },
        ...{ withStock: 'Y', labourType: 'per_gram', labourRate: 2, otherAmount: 50 },
      },
      {
        ...{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, touch: 50, rate: 6000 },
        withStock: 'Y',
      },
    ],
    ...{ discountAmount: 450, cashAmt: 1000, cardAmt: 500, cardAc: 'BANK' },
    ...{ chequeAmt: 700, bankAc: 'BANK', chequeNo: '9', kasar: 4 },
  };

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-purchase');
    for (const [code, p] of Object.entries(PARTY))
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_CITY"=$3,"AC_AREA"=$4 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        ...[code, p.city, p.area],
      );
    await shop.exec(`UPDATE "ITEM_MAST" SET "PR_CODE"='EW' WHERE tenant_id=$1 AND "IT_CODE"='ORS'`);
    await shop.ok('POST', '/purchases', {
      ...{ coBook: 'PR', vchDate: DAY3, acCode: 'SUPP1', billNo: 'N-1', ...TAX },
      lines: [
        {
          ...{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, touch: 92, rate: 6000 },
          withStock: 'Y',
        },
      ],
    });
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    await shop.ok('POST', '/purchases', second);
  }, 240_000);
  afterAll(async () => shop?.close());

  for (const [year, mode] of [NEXT, YEAR].flatMap((y) => MODES.map((x) => [y, x] as const)))
    it(`${year} ${mode}: printed bills, lines, bands and totals of every filter and period`, async () => {
      await open(year);
      let seen = 0;
      for (const [, fromDate, toDate] of PERIODS.filter(([y]) => y === year))
        for (const { ask, keep } of asks) {
          const what = `${mode} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          const want: Kept[] = BILLS.filter(
            (b) => b.year === year && b.date >= fromDate && b.date <= toDate,
          )
            .map((b) => ({ b, lines: b.lines.filter((l) => keep(mode)(b, l)) }))
            .filter((k) => k.lines.length > 0);
          const { table } = await get({ mode, fromDate, toDate, ...ask });
          const lines: Cells[] = table.lines;
          const same = (got: Cells[], list: Cells[], of: string) => {
            // A band prints more than is worked out here only where its layout says so: compare the cells of the list.
            const text = (row: Cells, keys: string[]) =>
              JSON.stringify(keys.map((k) => (k === '_band' ? row[k]!.trim() : row[k])));
            const keys = Object.keys(list[0] ?? {});
            expect(got.length, `${what} ${of}`).toBe(list.length);
            expect(got.map((r) => text(r, keys)).sort(), `${what} ${of}`).toEqual(
              list.map((r) => text(r, keys)).sort(),
            );
          };
          const printed = PRINTED[mode];
          const kind = (k: string) => lines.filter((l) => l._kind === k);
          same(kind('voucher'), printed.bills ? want.map((k) => printed.bills!(k.b)) : [], 'bills');
          same(
            kind('line'),
            printed.lines ? flat(want).map(({ b, l }) => printed.lines!(b, l)) : [],
            'lines',
          );
          if (want.length)
            same(
              lines.filter((l) => l._kind === 'total' || (mode === 'group' && l._kind === 'group')),
              printed.bands(want),
              'bands',
            );
          seen += want.length;
        }
      expect(seen).toBeGreaterThan(10);
    }, 120_000);

  it('the file prints the lines of the screen', async () => {
    await open(YEAR);
    for (const mode of MODES) {
      const query = { mode, fromDate: DAY1, toDate: DAY2 };
      const { table } = await get(query);
      const csv = await shop.call(
        'GET',
        `/reports/purchase-report/export.csv?${new URLSearchParams(query)}`,
      );
      expect(csv.status, mode).toBe(200);
      const file = csv.body.trim().split(/\r?\n/).slice(1);
      const lines: Cells[] = table.lines.filter((l: Cells) => l._kind !== 'selection');
      expect(lines.length, mode).toBeGreaterThan(4);
      lines.forEach((l, i) => {
        for (const [key, value] of Object.entries(l))
          if (!key.startsWith('_') && value) expect(file[i], `${mode} ${key}`).toContain(value);
      });
    }
  });

  it('a purchase changed and one deleted: every button follows', async () => {
    await open(YEAR);
    const at = `coBook=PR&coYear=${YEAR}`;
    const { version } = await shop.ok('GET', `/purchases/00002?${at}`);
    // The gold line goes: 7450 less 450 is 7000, tax 210, 7210.
    await shop.ok('PUT', `/purchases/00002?${at}`, {
      ...second,
      ...{ expectedVersion: version, lines: [second.lines[0]] },
    });
    const totalsOf = async (mode: Mode) =>
      (await get({ mode, fromDate: DAY2, toDate: DAY2 })).totals;
    expect(await totalsOf('report')).toMatchObject({ itmAmt: 7450, taxAmt: 210, vchAmt: 7210 });
    expect(await totalsOf('register')).toMatchObject({ totAmt: 7210, creditAmt: 6210 });
    expect(await totalsOf('item')).toMatchObject({ nwt: 100, fine: 80, lineNetAmt: 7450 });
    expect(await totalsOf('bill')).toMatchObject({ kasarAmt: 4, billOs: 5006 });
    expect(await totalsOf('party')).toMatchObject({ nwt: 100, lineNetAmt: 7450 });
    expect(await totalsOf('group')).toMatchObject({ itmTotAmt: 7450 });
    expect((await shop.remove('/purchases/00002', at)).status).toBe(200);
    for (const mode of MODES)
      expect(
        Object.values(await totalsOf(mode)).every((v) => v === 0),
        mode,
      ).toBe(true);
  });
});
