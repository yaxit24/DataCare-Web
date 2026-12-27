import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, HuId Report every way: Stock Tag, In Tag and Out Tag, every filter alone and two together, the search
 * box, the year, one day, an empty month and the new year. What must come out is worked out from MOVES, every movement of every
 * tag written down by hand from the vouchers, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';

interface Tag {
  it: 'ORG' | 'ORS';
  gwt: number;
  nwt: number;
  /** HuId, HuId2, HuId3, HuId4 and their weights. */
  hu?: string[];
  wt?: number[];
}
const TAGS: Record<string, Tag> = {
  ORG100001: { it: 'ORG', gwt: 10.5, nwt: 10, hu: ['HUIDP1'] },
  ORG100002: { it: 'ORG', gwt: 10, nwt: 10, hu: ['HUIDP2'] },
  DAY1: { it: 'ORG', gwt: 5.5, nwt: 5, hu: ['HUIDT1'] },
  DAY2: { it: 'ORG', gwt: 6.5, nwt: 6, hu: ['HUIDT2'] },
  DAY3: { it: 'ORG', gwt: 7.5, nwt: 7, hu: ['HUIDT3'] },
  DAY4: { it: 'ORG', gwt: 8.5, nwt: 8, hu: ['HUIDT4'] },
  GEN1: { it: 'ORG', gwt: 5, nwt: 5 },
  // The tags this test adds on the last day of the year: four numbers, none, and a second one alone.
  EWA: {
    ...{ it: 'ORG', gwt: 4.2, nwt: 4 },
    ...{ hu: ['HUEWA1', 'HUEWA2', 'HUEWA3', 'HUEWA4'], wt: [1.125, 1.25, 1, 0.625] },
  },
  EWB: { it: 'ORS', gwt: 20, nwt: 20 },
  EWC: { it: 'ORG', gwt: 3, nwt: 3, hu: ['', 'HUEWC2'], wt: [0, 3] },
};
const ITEM = {
  ORG: { type: 'G', product: 'OR', group: 'GO' },
  ORS: { type: 'S', product: 'OR', group: 'SL' },
};
interface Move {
  year: string;
  date: string;
  book: string;
  vch: string;
  tag: string;
  sign: '+' | '-';
  ac: string;
  makes: boolean;
  /** A tag that comes back on a Sales Return is a new tag of the same number. */
  again: boolean;
}
const move = (
  date: string,
  book: string,
  vch: string,
  tag: string,
  sign: '+' | '-',
  ac = '',
  what = '',
): Move => ({
  ...{ year: date === DAY3 ? NEXT : YEAR, date, book, vch, tag, sign, ac },
  ...{ makes: what !== '', again: what === 'again' },
});
const MOVES: Move[] = [
  move(DAY1, 'PR', '00001', 'ORG100001', '+', 'SUPP1', 'new'),
  move(DAY1, 'PR', '00001', 'ORG100002', '+', 'SUPP1', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY1', '+', '', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY2', '+', '', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY3', '+', '', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY4', '+', '', 'new'),
  move(DAY1, 'SL', '00001', 'DAY1', '-', 'CUST2'),
  move(DAY1, 'TUR', '00001', 'DAY2', '-', 'CUST2'),
  move(DAY1, 'TUR', '00001', 'DAY3', '-', 'CUST2'),
  move(DAY1, 'TRR', '00001', 'DAY2', '+', 'CUST2'),
  move(DAY1, 'SL', '00003', 'DAY3', '+', 'CUST2'),
  move(DAY1, 'SL', '00003', 'DAY3', '-', 'CUST2'),
  move(DAY1, '346', '00001', 'DAY1', '+', 'CUST2', 'again'),
  move(DAY1, 'PRT', '00001', 'ORG100002', '-', 'SUPP1'),
  move(DAY1, 'TGC', '00001', 'DAY4', '-'),
  move(DAY2, 'WHS', '00001', 'DAY2', '-', 'WHOL1'),
  move(DAY2, 'TGN', '00001', 'GEN1', '+', '', 'new'),
  move(DAY2, 'TOP', '00002', 'EWA', '+', '', 'new'),
  move(DAY2, 'TOP', '00002', 'EWB', '+', '', 'new'),
  move(DAY2, 'TOP', '00002', 'EWC', '+', '', 'new'),
  move(DAY2, 'TUR', '00002', 'EWC', '-', 'CUST1'),
  move(DAY3, 'SL', '00002', 'EWA', '-', 'CUST1'),
];
const tagKey = (m: Move) => (m.again ? `${m.tag}/again` : m.tag);

const first = (tag: string) => TAGS[tag]!.hu?.[0] ?? '';
const FILTERS: [param: string, value: string, keep: (m: Move) => boolean][] = [
  ['itemType', 'G', (m) => ITEM[TAGS[m.tag]!.it].type === 'G'],
  ['itemType', 'S', (m) => ITEM[TAGS[m.tag]!.it].type === 'S'],
  ['product', 'OR', () => true],
  ['group', 'GO', (m) => ITEM[TAGS[m.tag]!.it].group === 'GO'],
  // Only the first number counts (RP_HUID.cs:1764, :1768): EWC with a second one alone is without.
  ['hallmark', 'with', (m) => first(m.tag) !== ''],
  ['hallmark', 'without', (m) => first(m.tag) === ''],
  ['tagNo', 'DAY1', (m) => m.tag === 'DAY1'],
  ['acCode', 'CUST2', (m) => m.ac === 'CUST2'],
  ['acCode', 'SUPP1', (m) => m.ac === 'SUPP1'],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2025-04-01', DAY2],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, DAY3, DAY3],
];

/** The three lists of RP_HUID.cs:1761, :1799 and :1838-1873, over MOVES. */
function expected(view: string, [year, from, to]: (typeof PERIODS)[number]): Move[] {
  const period = (m: Move) => m.year === year && m.date >= from && m.date <= to;
  if (view === 'in') return MOVES.filter((m) => m.makes && period(m));
  if (view === 'out') return MOVES.filter((m) => m.sign === '-' && period(m));
  // Stock reads no movement date: made up to To, and still in at the end of the open year.
  return MOVES.filter((m) => m.makes && m.date <= to).filter(
    (made) =>
      MOVES.filter((m) => tagKey(m) === tagKey(made) && m.year <= year).reduce(
        (n, m) => n + (m.sign === '+' ? 1 : -1),
        0,
      ) > 0,
  );
}
const r3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const sorted = (rows: unknown[]) => rows.map((x) => JSON.stringify(x)).sort();

(enabled ? describe : describe.skip)('HuId Report, every way', () => {
  let shop: Shop;
  const get = async (query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/huid?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  const asks: { ask: Record<string, string>; keep: (m: Move) => boolean }[] = [
    { ask: {}, keep: () => true },
  ];
  FILTERS.forEach(([param, value, keep], i) => {
    asks.push({ ask: { [param]: value }, keep });
    for (const [other, with_, also] of FILTERS.slice(i + 1))
      if (other !== param)
        asks.push({ ask: { [param]: value, [other]: with_ }, keep: (m) => keep(m) && also(m) });
  });

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-huid');
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    const line = (tagNo: string) => {
      const t = TAGS[tagNo]!;
      const n = (list: (string | number)[] | undefined, i: number) => list?.[i] || undefined;
      return {
        ...{ tagNo, itCode: t.it, pcs: 1, grossWt: t.gwt, netWt: t.nwt, touch: 92 },
        lessWt: Number(r3(t.gwt - t.nwt)),
        ...{ hallmarkId: n(t.hu, 0), hallmarkId2: n(t.hu, 1) },
        ...{ hallmarkId3: n(t.hu, 2), hallmarkId4: n(t.hu, 3) },
        ...{ hallmarkIdWt: n(t.wt, 0), hallmarkId2Wt: n(t.wt, 1) },
        ...{ hallmarkId3Wt: n(t.wt, 2), hallmarkId4Wt: n(t.wt, 3) },
      };
    };
    await shop.ok('POST', '/stock/tag-opening', {
      ...{ coBook: 'TOP', vchDate: DAY2 },
      lines: ['EWA', 'EWB', 'EWC'].map(line),
    });
    const serial = async (tag: string) =>
      (
        await shop.rows<{ id: number }>(
          `SELECT "VCH_SRNO"::int id FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        )
      )[0]!.id;
    const [ewa, ewc] = [await serial('EWA'), await serial('EWC')];
    await shop.ok('POST', '/tour/issue', {
      ...{ coBook: 'TUR', vchDate: DAY2, partyAc: 'CUST1', empCode: '001' },
      lines: [
        {
          ...{ itCode: 'ORG', tagNo: 'EWC', vchSrno: ewc, pcs: 1, grossWt: 3, netWt: 3 },
          ...{ touch: 92, fineWt: 2.76, karigarNetWt: 3, karigarTouch: 92, karigarFine: 2.76 },
        },
      ],
    });
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST1', vchDate: DAY3 },
      ...{ taxRatePct: 3, taxCode: '10', interState: false },
      lines: [
        {
          ...{ itCode: 'ORG', tagNo: 'EWA', vchSrno: ewa, pcs: 1, grossWt: 4.2, netWt: 4 },
          rate: 6700,
        },
      ],
    });
  }, 240_000);
  afterAll(async () => shop?.close());

  const HU = ['huId', 'huId2', 'huId3', 'huId4'] as const;
  const WT = ['huWt', 'huWt2', 'huWt3', 'huWt4'] as const;
  for (const [open, view] of [YEAR, NEXT].flatMap((y) =>
    ['stock', 'in', 'out'].map((v) => [y, v] as const),
  ))
    it(`${open} ${view}: the tags of every filter and period, their hallmark numbers and the totals`, async () => {
      if (shop.year !== open) await shop.openYear(open);
      let seen = 0;
      for (const period of PERIODS.filter(([year]) => year === open)) {
        const [, from, to] = period;
        for (const { ask, keep } of asks) {
          const what = `${view} ${from} ${to} ${JSON.stringify(ask)}`;
          const want = expected(view, period).filter(keep);
          const report = await get({ view, from, to, ...ask });
          expect(
            sorted(
              report.rows.map((x: Record<string, string | null>) => [
                ...[x.tagNo, x.vchNo, x.book, x.vchDate, x.itCode],
                ...[Number(x.grwt), Number(x.netWt)],
                HU.map((key) => x[key] ?? ''),
                WT.map((key) => Number(x[key] ?? 0)),
              ]),
            ),
            what,
          ).toEqual(
            sorted(
              want.map((m) => {
                const t = TAGS[m.tag]!;
                return [
                  ...[m.tag, m.vch, m.book, m.date, t.it, t.gwt, t.nwt],
                  HU.map((_, i) => t.hu?.[i] ?? ''),
                  WT.map((_, i) => t.wt?.[i] ?? 0),
                ];
              }),
            ),
          );
          expect(
            report.rows.map((x: { tagNo: string }) => x.tagNo),
            what,
          ).toEqual(want.map((m) => m.tag).sort());
          const sum = (of: (t: Tag) => number) =>
            r3(want.reduce((n, m) => n + of(TAGS[m.tag]!), 0));
          expect(report.totals, what).toMatchObject({
            ...{ qty: want.length, pcs: sum(() => 1) },
            ...{ grwt: sum((t) => t.gwt), netWt: sum((t) => t.nwt) },
            ...Object.fromEntries(WT.map((key, i) => [key, sum((t) => t.wt?.[i] ?? 0)])),
          });
          seen += want.length;
        }
        const csv = await shop.call(
          'GET',
          `/reports/huid/export.csv?${new URLSearchParams({ view, from, to })}`,
        );
        expect(csv.status).toBe(200);
        const listed = expected(view, period);
        for (const m of listed) expect(csv.body).toContain(m.tag);
      }
      if (open === YEAR || view === 'stock') expect(seen).toBeGreaterThan(20);
    }, 120_000);

  it('the search box: the first of the four numbers with a hit decides the list', async () => {
    if (shop.year !== YEAR) await shop.openYear(YEAR);
    const found = async (search: string) =>
      (await get({ view: 'in', from: '2025-04-01', to: DAY2, search })).rows.map(
        (x: { tagNo: string }) => x.tagNo,
      );
    // HUEW is in EWA's first number and in EWC's second: the first column has a hit, so EWC stays out.
    expect(await found('huew')).toEqual(['EWA']);
    expect(await found('EWC2')).toEqual(['EWC']);
    expect(await found('HUIDT1')).toEqual(['DAY1', 'DAY1']);
    expect(await found('NONE')).toEqual([]);
  });
});
